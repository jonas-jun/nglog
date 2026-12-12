import { describe, expect, it } from 'vitest';
import { slideLabel, slidePosition } from './slide-position';

describe('slidePosition', () => {
  const offsets = [0, 220, 430, 600, 730];

  it('길이가 다른 슬라이드 중 시작점에 가장 가까운 장을 표시한다', () => {
    expect(slidePosition(offsets, -10, 650)).toBe(1);
    expect(slidePosition(offsets, 220, 650)).toBe(2);
    expect(slidePosition(offsets, 460, 650)).toBe(3);
    expect(slidePosition(offsets, 600, 650)).toBe(4);
  });

  it('시작점에 닿지 않는 마지막 장도 가로 스크롤 끝에서 표시한다', () => {
    expect(slidePosition(offsets, 649.5, 650)).toBe(5);
  });

  it('모든 슬라이드가 한 화면에 보이면 첫 장을 표시한다', () => {
    expect(slidePosition(offsets, 0, 0)).toBe(1);
  });
});

describe('slideLabel', () => {
  it('모든 슬라이드가 한 화면에 보이면 전체 장수만 표시한다', () => {
    expect(slideLabel([0, 244], 0, 0)).toBe('2장');
  });

  it('넘길 수 있으면 현재 위치와 전체 장수를 표시한다', () => {
    const offsets = [0, 220, 430];

    expect(slideLabel(offsets, 0, 300)).toBe('1 / 3');
    expect(slideLabel(offsets, 220, 300)).toBe('2 / 3');
    expect(slideLabel(offsets, 300, 300)).toBe('3 / 3');
  });
});
