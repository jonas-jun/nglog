import { isUuid } from '../../shared/ids';
import { listTrash, restoreEntry, type TrashItem } from '../entries';
import { readForm } from '../request-body';
import { empty, redirect, render, type PageResult } from './page-result';

export async function trashPage(db: D1Database, request: Request): Promise<PageResult<{ entries: TrashItem[]; error: string | null }>> {
  let error: string | null = null;
  let status = 200;
  if (request.method === 'POST') {
    const form = await readForm(request);
    const id = form?.get('id');
    const version = form?.get('version');
    if (!isUuid(id) || typeof version !== 'string' || !Number.isFinite(Date.parse(version))) return empty(400);
    try {
      if (await restoreEntry(db, id, version)) return redirect(`/#entry-${id}`);
      error = '기록 상태가 바뀌었어요. 휴지통 목록을 다시 확인해 주세요.';
      status = 409;
    } catch (cause) {
      console.error('기록 복구 실패', { id, error: cause instanceof Error ? cause.name : 'D1' });
      error = '기록을 복구하지 못했어요. 잠시 후 다시 시도해 주세요.';
      status = 503;
    }
  }
  return render({ entries: await listTrash(db), error }, status);
}
