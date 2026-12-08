import { describe, expect, it } from 'vitest';
import { todayInSeoul } from '../shared/age';
import { createCapsule, getOpenedCapsule, listCapsules } from './capsules';
import { readCapsuleForm, validateCapsule } from '../shared/capsule-form';
import { createTestD1 } from '../test/fake-d1';

const id = '10000000-0000-4000-8000-000000000001';
const fields = {
  senderName: '엄마가',
  title: '생일에 읽을 편지',
  content: '아직 열리지 않은 편지',
  unlockDate: '2036-04-27',
};

describe('타임캡슐', () => {
  it('서울 자정 전에는 요약만 읽고, 개봉일부터 상세 본문을 읽는다', async () => {
    const { db, sqlite } = createTestD1();
    try {
      expect(await createCapsule(db, id, fields)).toBe(true);
      const before = todayInSeoul(new Date('2036-04-26T14:59:59Z'));
      const due = todayInSeoul(new Date('2036-04-26T15:00:00Z'));

      expect(await listCapsules(db, before)).toEqual([{
        id, title: fields.title, senderName: fields.senderName, unlockDate: fields.unlockDate,
        opened: false, daysUntilOpen: 1,
      }]);
      expect(await getOpenedCapsule(db, id, before)).toBeNull();
      expect(await listCapsules(db, due)).toEqual([{
        id, title: fields.title, senderName: fields.senderName, unlockDate: fields.unlockDate,
        opened: true, daysUntilOpen: 0,
      }]);
      expect(await getOpenedCapsule(db, id, due)).toMatchObject({ content: fields.content });
    } finally {
      sqlite.close();
    }
  });

  it('중복 제출은 기존 편지를 바꾸지 않고 삭제된 편지는 조회하지 않는다', async () => {
    const { db, sqlite } = createTestD1();
    try {
      expect(await createCapsule(db, id, fields)).toBe(true);
      expect(await createCapsule(db, id, { ...fields, content: '바뀐 편지' })).toBe(false);
      expect(await getOpenedCapsule(db, id, fields.unlockDate)).toMatchObject({ content: fields.content });

      sqlite.prepare('UPDATE time_capsules SET deleted_at = ? WHERE id = ?').run('2036-04-27T01:00:00Z', id);
      expect(await listCapsules(db, fields.unlockDate)).toEqual([]);
      expect(await getOpenedCapsule(db, id, fields.unlockDate)).toBeNull();
    } finally {
      sqlite.close();
    }
  });

  it('날짜 형식, 지난 날짜, 빈 내용과 길이 제한을 검사한다', () => {
    const today = '2026-12-08';
    expect(validateCapsule({ ...fields, unlockDate: today }, today)).toBeNull();
    for (const unlockDate of ['2026-12-07', '2026-2-01', '2027-02-29', '']) {
      expect(validateCapsule({ ...fields, unlockDate }, today)).toContain('개봉일');
    }
    expect(validateCapsule({ ...fields, title: '가'.repeat(81) }, today)).toContain('제목');
    expect(validateCapsule({ ...fields, senderName: '앞줄\n뒷줄' }, today)).toContain('작성자');
    expect(validateCapsule({ ...fields, content: ' \n' }, today)).toContain('편지');
    expect(validateCapsule({ ...fields, content: '가'.repeat(20_001) }, today)).toContain('편지');
    const form = new URLSearchParams({ ...fields, senderName: ' 엄마가 ', content: '첫 줄\r\n둘째 줄' });
    expect(readCapsuleForm(form)).toMatchObject({ senderName: '엄마가', content: '첫 줄\n둘째 줄' });
  });
});
