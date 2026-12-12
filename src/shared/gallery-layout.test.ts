import { describe, expect, it } from 'vitest';
import { galleryLayout } from './gallery-layout';

describe('galleryLayout', () => {
  it('첨부가 없으면 갤러리를 표시하지 않는다', () => {
    expect(galleryLayout(0)).toBe('none');
  });

  it('한 장이면 전체 폭으로 표시한다', () => {
    expect(galleryLayout(1)).toBe('single');
  });

  it.each([2, 3, 4, 5, 20])('%i장이면 가로 스와이프로 표시한다', (count) => {
    expect(galleryLayout(count)).toBe('slider');
  });
});
