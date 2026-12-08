import { isUuid } from '../../shared/ids';
import { readForm } from '../request-body';
import {
  deleteUnattachedUpload, listUnattachedUploads, type DeleteResult, type UnattachedUpload,
} from '../unattached-uploads';
import { empty, render, type PageResult } from './page-result';

// 기록에 연결되지 않은 업로드 정리 (#13). 자동으로 지우지 않고 관리자가 직접 고른다.

interface State {
  uploads: UnattachedUpload[];
  /** 화면에 다 싣지 못한 개수 */
  more: number;
  notice: string | null;
  error: string | null;
}

export async function unattachedPage(db: D1Database, bucket: R2Bucket, request: Request, now = new Date()): Promise<PageResult<State>> {
  let notice: string | null = null;
  let error: string | null = null;
  let status = 200;

  if (request.method === 'POST') {
    const form = await readForm(request);
    if (!form || form.get('action') !== 'delete') return empty(400);
    const ids = [...new Set(form.getAll('media'))].filter(isUuid);
    if (!ids.length) {
      error = '지울 파일을 골라 주세요.';
      status = 422;
    } else if (form.get('confirm') !== 'yes') {
      error = '지운 파일은 되돌릴 수 없어요. 확인란을 체크한 뒤 다시 눌러 주세요.';
      status = 422;
    } else {
      const counts: Record<DeleteResult, number> = { deleted: 0, attached: 0, recent: 0, missing: 0 };
      try {
        for (const id of ids) counts[await deleteUnattachedUpload(db, bucket, id, now)]++;
        const skipped = counts.attached + counts.recent;
        notice = `파일 ${counts.deleted}개를 지웠어요.` +
          (skipped ? ` 그사이 기록에 연결됐거나 올린 지 하루가 안 된 ${skipped}개는 남겨 두었어요.` : '');
      } catch (cause) {
        console.error('연결되지 않은 업로드 삭제 실패', { error: cause instanceof Error ? cause.name : 'D1 또는 R2' });
        error = `일부 파일을 지우지 못했어요(${counts.deleted}개 삭제됨). 잠시 후 다시 시도해 주세요.`;
        status = 503;
      }
    }
  }

  let uploads: UnattachedUpload[] = [];
  let more = 0;
  try {
    ({ uploads, more } = await listUnattachedUploads(db, bucket, now));
  } catch (cause) {
    console.error('연결되지 않은 업로드 조회 실패', { error: cause instanceof Error ? cause.name : 'D1 또는 R2' });
    error ??= '파일 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
    status = 503;
  }
  return render({ uploads, more, notice, error }, status);
}
