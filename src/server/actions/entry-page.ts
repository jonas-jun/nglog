import { todayInSeoul } from '../../shared/age';
import {
  entryAuthors, MAX_ATTACHMENTS, readAttachmentIds, readEntryForm, validateEntry, type EntryFields,
} from '../../shared/entry-form';
import { isUuid } from '../../shared/ids';
import type { Media } from '../../shared/types';
import { earliestTakenDate } from '../../shared/upload-protocol';
import { createEntry, getEntry, resolveAttachments, trashEntry, updateEntry } from '../entries';
import { readForm } from '../request-body';
import { empty, redirect, render, type PageResult } from './page-result';

// /entries/new, /entries/{id} 화면의 조회·저장·휴지통 처리 (#11에서 페이지에서 옮김).

export interface EntryPageState {
  isNew: boolean;
  id: string;
  /** 저장된 기록의 updated_at. 수정할 때 다른 화면의 변경을 감지하는 데 쓴다. */
  version: string;
  fields: EntryFields;
  /** 화면에 다시 그릴 첨부 순서. 확인하지 못한 ID도 그대로 유지한다. */
  attachmentIds: string[];
  mediaById: Map<string, Media>;
  error: string | null;
  stale: boolean;
  /** 저장된 기록이면 그 기록 위치로 돌아간다. */
  backHref: string;
}

interface Input {
  db: D1Database;
  bucket: R2Bucket;
  routeId: string | undefined;
  request: Request;
  url: URL;
  now?: Date;
}

const STALE_MESSAGE = '다른 화면에서 이 기록을 바꿨어요. 최신 기록을 확인한 뒤 다시 수정해 주세요.';

export async function entryPage({ db, bucket, routeId, request, url, now = new Date() }: Input): Promise<PageResult<EntryPageState>> {
  const isNew = routeId === 'new';
  const saved = isUuid(routeId) ? await getEntry(db, routeId) : null;
  if (!isNew && !saved) return empty(404);

  let id = saved?.entry.id ?? crypto.randomUUID();
  let version = saved?.version ?? '';
  const current = saved?.entry.media ?? [];
  let media = current;
  let uncheckedIds: string[] | undefined;
  let error: string | null = null;
  let stale = false;
  let status = 200;
  let fields: EntryFields = {
    recordedDate: saved?.entry.recordedDate ?? todayInSeoul(now),
    title: saved?.entry.title ?? '',
    content: saved?.entry.content ?? '',
    milestoneLabel: saved?.entry.milestoneLabel ?? '',
    author: saved?.entry.author ?? entryAuthors[0],
  };

  if (request.method === 'POST') {
    const form = await readForm(request);
    if (!form) return empty(400);
    const submittedVersion = form.get('version');
    const action = form.get('action');
    if (action !== 'save' && action !== 'trash') return empty(400);
    if (isNew) {
      const submittedId = form.get('entryId');
      if (action !== 'save' || !isUuid(submittedId)) return empty(400);
      id = submittedId;
      // 같은 화면을 두 번 제출해도 기록을 하나만 만든다.
      if (await getEntry(db, id)) return redirect(`/#entry-${id}`);
    } else if (typeof submittedVersion !== 'string') {
      return empty(400);
    } else {
      stale = submittedVersion !== version;
      version = submittedVersion;
    }

    if (action === 'save') fields = readEntryForm(form);
    const ids = action === 'save' ? readAttachmentIds(form) : [];
    if (action === 'save' && ids) uncheckedIds = ids;
    try {
      const resolved = ids && action === 'save' ? await resolveAttachments(db, bucket, ids, current) : [];
      uncheckedIds = undefined;
      const attachments = resolved.filter((attachment) => attachment !== null);
      if (ids && action === 'save') media = attachments.map((attachment) => attachment.media);
      if (!stale && action === 'trash') {
        if (await trashEntry(db, id, version)) return redirect('/entries/trash');
        stale = true;
      }
      if (!stale && action === 'save') {
        error = validateEntry(fields);
        if (!ids) error ??= '첨부 파일 목록을 다시 확인해 주세요.';
        else if (resolved.includes(null)) error ??= '연결할 수 없는 파일이 있어요. 첨부 목록을 확인해 주세요.';
        if (!error) {
          if (isNew) await createEntry(db, id, fields, attachments);
          else stale = !await updateEntry(db, id, version, fields, attachments);
          if (!stale) return redirect(`/#entry-${id}`);
        }
      }
      if (stale) error = STALE_MESSAGE;
      status = stale ? 409 : 422;
    } catch (cause) {
      // 저장은 됐는데 응답 직전에 실패한 경우, 다시 제출하지 않도록 저장된 기록으로 보낸다.
      if (isNew && await getEntry(db, id).catch(() => null)) return redirect(`/#entry-${id}`);
      console.error('기록 변경 실패', { id, action, error: cause instanceof Error ? cause.name : 'D1 또는 R2' });
      error = '기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
      status = 503;
    }
  } else {
    // "올린 파일 정리"(/entries/unattached)에서 고른 파일로 새 기록을 시작한다.
    const requested = [...new Set(url.searchParams.getAll('media').filter(isUuid))];
    if (isNew && requested.length) {
      const seeds = requested.slice(0, MAX_ATTACHMENTS);
      const resolved = await resolveAttachments(db, bucket, seeds, []);
      const attachments = resolved.filter((attachment) => attachment !== null);
      media = attachments.map(({ media: file }, position) => ({ ...file, position }));
      const manifests = attachments.flatMap(({ manifest }) => manifest ? [manifest] : []);
      fields.recordedDate = earliestTakenDate(manifests.map(({ takenAt }) => takenAt))
        ?? manifests[0]?.recordedDate ?? fields.recordedDate;
      if (attachments.length < seeds.length) error = '이미 다른 기록에 연결됐거나 업로드가 끝나지 않은 파일은 빼고 열었어요.';
      else if (requested.length > seeds.length) error = `한 기록에는 ${MAX_ATTACHMENTS}개까지 첨부할 수 있어서 앞의 ${MAX_ATTACHMENTS}개만 열었어요.`;
    }
  }

  return render({
    isNew, id, version, fields, error, stale,
    attachmentIds: uncheckedIds ?? media.map((attachment) => attachment.id),
    mediaById: new Map(media.map((attachment) => [attachment.id, attachment])),
    backHref: saved ? `/#entry-${saved.entry.id}` : '/',
  }, status);
}
