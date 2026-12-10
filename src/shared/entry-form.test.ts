import { describe, expect, it } from 'vitest';
import { authorChoiceFor, MAX_ATTACHMENTS, readAttachmentIds, readEntryForm, validateEntry } from './entry-form';
import { renderEntryMarkdown } from '../server/markdown';
import { readForm, readJsonObject } from '../server/request-body';

const valid = { recordedDate: '2028-02-29', title: '첫 걸음', content: '', milestoneLabel: '', author: '엄마' };

describe('기록 입력 검증', () => {
  it('윤년 날짜와 80자 제목을 받고 잘못된 날짜와 긴 제목을 거부한다', () => {
    expect(validateEntry({ ...valid, title: '가'.repeat(80) })).toBeNull();
    expect(validateEntry({ ...valid, recordedDate: '2026-02-29' })).toBeTruthy();
    expect(validateEntry({ ...valid, title: '가'.repeat(81) })).toBeTruthy();
    expect(validateEntry({ ...valid, title: '첫\n걸음' })).toBeTruthy();
  });

  it('앞뒤 공백이 있는 제목을 정리하고 마크다운 공백은 보존한다', () => {
    const form = new URLSearchParams({
      ...valid, author: '', authorChoice: '엄마', title: ' 첫 걸음 ', content: '    예시\r\n    기록\n',
    });
    expect(readEntryForm(form)).toEqual({ ...valid, content: '    예시\n    기록\n' });
  });

  it('작성자는 아빠·엄마를 고르거나 기타를 골라 직접 적는다', () => {
    const author = (fields: Record<string, string>) => readEntryForm(new URLSearchParams(fields)).author;
    expect(author({ authorChoice: '아빠' })).toBe('아빠');
    // 숨은 직접 입력칸에 남은 값은 무시한다.
    expect(author({ authorChoice: '엄마', authorCustom: '외할머니' })).toBe('엄마');
    expect(author({ authorChoice: '기타', authorCustom: ' 외할머니 ' })).toBe('외할머니');
    expect(author({ authorChoice: '기타', authorCustom: '  ' })).toBe('');
    // 목록에 없는 선택값이나 예전 화면의 author 필드는 받지 않는다.
    expect(author({ authorChoice: '외할머니' })).toBe('');
    expect(author({ author: '아빠' })).toBe('');
  });

  it('작성자는 1~30자 한 줄이어야 한다', () => {
    expect(validateEntry({ ...valid, author: '가'.repeat(30) })).toBeNull();
    expect(validateEntry({ ...valid, author: '' })).toBe('작성자 이름을 적어 주세요.');
    expect(validateEntry({ ...valid, author: '가'.repeat(31) })).toBeTruthy();
    expect(validateEntry({ ...valid, author: '외할\n머니' })).toBeTruthy();
  });

  it('저장된 작성자를 선택 상자 값으로 바꾼다', () => {
    expect(authorChoiceFor('아빠')).toBe('아빠');
    expect(authorChoiceFor('엄마')).toBe('엄마');
    expect(authorChoiceFor('외할머니')).toBe('기타');
    expect(authorChoiceFor('')).toBe('기타');
  });

  it('첨부 순서를 보존하고 중복, 잘못된 ID, 한도 초과를 거부한다', () => {
    const ids = Array.from({ length: MAX_ATTACHMENTS + 1 }, (_, i) => `b910d1e5-e01f-4d4a-a414-${String(i).padStart(12, '0')}`);
    const form = (...values: string[]) => new URLSearchParams(values.map((value) => ['mediaId', value]));
    const ordered = ids.slice(1).reverse();
    expect(readAttachmentIds(form(...ordered))).toEqual(ordered);
    expect(readAttachmentIds(form(ids[0], ids[0]))).toBeNull();
    expect(readAttachmentIds(form('없는 파일'))).toBeNull();
    expect(readAttachmentIds(form(...ids))).toBeNull();
  });

  it('폼과 JSON 본문을 형식과 크기 제한에 맞춰 읽는다', async () => {
    const url = new URL('https://example.test/entries/new');
    const post = (origin: string, content: string) => new Request(url, {
      method: 'POST', headers: { Origin: origin }, body: new URLSearchParams({ content }),
    });
    const content = '가'.repeat(20_000);
    // 출처 검사는 미들웨어(access-policy.test.ts)가 한다.
    expect((await readForm(post(url.origin, content)))?.get('content')).toBe(content);
    expect(await readForm(post(url.origin, '가'.repeat(40_000)))).toBeNull();
    const json = (body: string, type = 'application/json') => new Request(url, { method: 'POST', body, headers: { 'Content-Type': type } });
    expect(await readJsonObject(json('{"id":1}'), 1024)).toEqual({ id: 1 });
    expect(await readJsonObject(json('[1]'), 1024)).toBeNull();
    expect(await readJsonObject(json('{"id":1}', 'text/plain'), 1024)).toBeNull();
    expect(await readJsonObject(json(`{"a":"${'x'.repeat(2000)}"}`), 1024)).toBeNull();
  });
});

it('일기 서식을 표시하고 본문의 HTML과 외부 이미지를 실행하지 않는다', () => {
  const html = renderEntryMarkdown('**첫 걸음**\n\n<mark>오늘</mark>\n\n![사진](https://example.test/photo.jpg)');
  expect(html).toContain('<strong>첫 걸음</strong>');
  expect(html).toContain('&lt;mark&gt;오늘&lt;/mark&gt;');
  expect(html).not.toContain('<img');
});
