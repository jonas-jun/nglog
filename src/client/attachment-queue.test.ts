import { describe, expect, it, vi } from 'vitest';
import { earliestTakenDate } from '../shared/upload-protocol';
import { fitAttachments, uploadAttachment, type AttachmentState, type AttachmentUpload } from './attachment-queue';
import type { PreparedMedia } from './prepare-media';

describe('여러 파일 첨부', () => {
  it('남은 자리만큼 선택 순서대로 받는다', () => {
    expect(fitAttachments(['첫째', '둘째', '셋째'], 18)).toEqual(['첫째', '둘째']);
    expect(fitAttachments(['사진'], 20)).toEqual([]);
  });

  it('촬영 순서와 관계없이 가장 이른 서울 촬영 날짜를 제안한다', () => {
    expect(earliestTakenDate([null, '2026-09-03T01:00:00+09:00', '2026-09-02T23:59:59+09:00'])).toBe('2026-09-02');
    expect(earliestTakenDate([null, undefined, '2026-02-29T01:00:00+09:00'])).toBeUndefined();
  });

  it('실패 후 재시도할 때 같은 날짜, 업로드 ID와 끝난 조각을 사용한다', async () => {
    const file = new File(['test'], 'fixture.mov');
    const job: AttachmentUpload = {
      file, id: 'test-upload', completed: new Map(), state: { status: 'waiting' },
    };
    const preview = new Blob(['poster']);
    const prepared: PreparedMedia = {
      file, extension: 'mov', previews: [preview], width: 320, height: 240, durationSec: 2, takenAt: null,
    };
    const media = { id: job.id, kind: 'video' as const, width: 320, height: 240 };
    const prepare = vi.fn(async () => prepared);
    const getDate = vi.fn().mockReturnValue('2026-09-02');
    const steps = {
      prepare,
      getDate,
      send: async (_media: PreparedMedia, date: string, id: string, completed: Map<string, string>, progress: (sent: number, total: number) => void) => {
        expect(id).toBe(job.id);
        expect(date).toBe('2026-09-02');
        if (!completed.has('part-1')) {
          completed.set('part-1', 'etag');
          progress(1, 2);
          throw new TypeError('offline');
        }
        expect(completed.get('part-1')).toBe('etag');
        progress(2, 2);
        return media;
      },
    };
    const states: AttachmentState[] = [];
    await uploadAttachment(job, steps, (state) => states.push(state));
    expect(states).toEqual([
      { status: 'preparing' }, { status: 'uploading', percent: 0 }, { status: 'uploading', percent: 50 },
      { status: 'failed', message: '연결을 확인한 뒤 다시 시도해 주세요.' },
    ]);
    getDate.mockReturnValue('2026-10-01');
    states.length = 0;
    await uploadAttachment(job, steps, (state) => states.push(state));
    expect(states).toEqual([
      { status: 'uploading', percent: 0 }, { status: 'uploading', percent: 100 }, { status: 'complete', media },
    ]);
    expect(prepare).toHaveBeenCalledOnce();
  });
});
