import { todayInSeoul } from '../../shared/age';
import { readCapsuleForm, validateCapsule } from '../../shared/capsule-form';
import { isUuid } from '../../shared/ids';
import { createCapsule } from '../capsules';
import { readForm } from '../request-body';
import { redirect, render, type PageResult } from './page-result';

// 편지 쓰기. 화면 스크립트는 JSON으로 받고(오류가 나도 서버가 편지 본문을 돌려보내지 않도록),
// 스크립트 없이 제출하면 일반 폼처럼 이동한다.

type CapsuleNewResult =
  | PageResult<{ id: string; today: string; error: string | null }>
  | { kind: 'json'; status: number; body: { saved: true } | { error: string } };

export async function capsuleNewPage(db: D1Database, request: Request, now = new Date()): Promise<CapsuleNewResult> {
  const today = todayInSeoul(now);
  if (request.method !== 'POST') return render({ id: crypto.randomUUID(), today, error: null });

  const wantsJson = request.headers.get('Accept') === 'application/json';
  const form = await readForm(request);
  const submittedId = form?.get('capsuleId');
  let id: string = crypto.randomUUID();
  let error: string;
  let status = 400;
  if (!form || !isUuid(submittedId)) {
    error = '편지 쓰기 화면을 다시 열고 보내 주세요.';
  } else {
    id = submittedId;
    const fields = readCapsuleForm(form);
    const invalid = validateCapsule(fields, today);
    status = 422;
    error = invalid ?? '';
    if (!invalid) {
      try {
        if (await createCapsule(db, id, fields)) {
          return wantsJson ? { kind: 'json', status: 201, body: { saved: true } } : redirect('/capsules?sent=1');
        }
        error = '이 화면에서 보낸 편지가 이미 있어요. 타임캡슐 목록에서 확인해 주세요.';
        status = 409;
      } catch (cause) {
        console.error('타임캡슐 저장 실패', { id, error: cause instanceof Error ? cause.name : 'D1' });
        error = '편지를 보내지 못했어요. 잠시 후 다시 시도해 주세요.';
        status = 503;
      }
    }
  }
  return wantsJson ? { kind: 'json', status, body: { error } } : render({ id, today, error }, status);
}
