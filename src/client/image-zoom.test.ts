import { describe, expect, it } from 'vitest';
import { clampOffset, clampScale, fitSize, imageSize, maxScale, pinchScale, toggleScale, zoomAround } from './image-zoom';

const container = { width: 400, height: 800 };

describe('fitSize', () => {
  it('가로 사진은 폭에 맞춘다', () => {
    expect(fitSize(container, { width: 1600, height: 1200 })).toEqual({ width: 400, height: 300 });
  });
  it('세로 사진은 높이에 맞춘다', () => {
    expect(fitSize(container, { width: 600, height: 1600 })).toEqual({ width: 300, height: 800 });
  });
  it('정사각 사진은 짧은 쪽에 맞춘다', () => {
    expect(fitSize(container, { width: 1000, height: 1000 })).toEqual({ width: 400, height: 400 });
  });
});

describe('maxScale', () => {
  it('최소 2배, 최대 4배', () => {
    expect(maxScale(300, 400, 3)).toBe(2);
    expect(maxScale(1600, 400, 1)).toBe(4);
  });
  it('해상도가 낮으면 배율도 낮다', () => {
    expect(maxScale(1600, 400, 2)).toBe(4);
    expect(maxScale(1600, 400, 3)).toBeCloseTo(2.67, 1);
  });
});

describe('clampScale', () => {
  it('1배 이상 최대 배율 이하', () => {
    expect(clampScale(0.5, 3)).toBe(1);
    expect(clampScale(5, 3)).toBe(3);
    expect(clampScale(2, 3)).toBe(2);
  });
});

describe('clampOffset', () => {
  const fitted = { width: 400, height: 300 };
  it('1배에서는 항상 0', () => {
    expect(clampOffset({ x: 50, y: -50 }, 1, container, fitted)).toEqual({ x: 0, y: 0 });
  });
  it('확대하면 넘친 만큼만 이동할 수 있다', () => {
    // 폭 400*2=800 → 좌우 200, 높이 300*2=600 < 800 → 상하 0
    expect(clampOffset({ x: 999, y: 999 }, 2, container, fitted)).toEqual({ x: 200, y: 0 });
    expect(clampOffset({ x: -999, y: 10 }, 2, container, fitted)).toEqual({ x: -200, y: 0 });
  });
});

describe('zoomAround', () => {
  const fitted = { width: 400, height: 800 };
  it('중심점은 확대해도 제자리다', () => {
    const point = { x: 100, y: 200 };
    const next = zoomAround(point, 2, { scale: 1, offset: { x: 0, y: 0 } }, 4, container, fitted);
    expect(next.scale).toBe(2);
    // 화면 위치 = point 기준 사진 좌표 * scale + offset
    expect(next.offset).toEqual({ x: -100, y: -200 });
  });
  it('1배로 돌아오면 오프셋은 0', () => {
    const next = zoomAround({ x: 50, y: 50 }, 1, { scale: 3, offset: { x: 120, y: -80 } }, 4, container, fitted);
    expect(next).toEqual({ scale: 1, offset: { x: 0, y: 0 } });
  });
  it('최대 배율을 넘지 않는다', () => {
    expect(zoomAround({ x: 0, y: 0 }, 9, { scale: 1, offset: { x: 0, y: 0 } }, 3, container, fitted).scale).toBe(3);
  });
});

describe('pinchScale', () => {
  it('손가락 간격 비율만큼 배율이 바뀐다', () => {
    expect(pinchScale(100, 200, 1.5)).toBe(3);
    expect(pinchScale(0, 200, 1.5)).toBe(1.5);
  });
});

describe('toggleScale', () => {
  it('확대 상태면 1배, 아니면 2배(최대 이내)', () => {
    expect(toggleScale(2.5, 4)).toBe(1);
    expect(toggleScale(1, 4)).toBe(2);
    expect(toggleScale(1, 1.5)).toBe(1.5);
  });
});

describe('imageSize', () => {
  it('width/height 속성을 먼저 쓴다 (그려진 박스 크기가 아님)', () => {
    expect(imageSize('1600', '1200', 800, 600)).toEqual({ width: 1600, height: 1200 });
  });
  it('속성이 없거나 잘못되면 natural 크기를 쓴다', () => {
    expect(imageSize(null, null, 800, 1067)).toEqual({ width: 800, height: 1067 });
    expect(imageSize('0', 'abc', 800, 1067)).toEqual({ width: 800, height: 1067 });
  });
  it('아무 정보도 없으면 1×1', () => {
    expect(imageSize(null, null, 0, 0)).toEqual({ width: 1, height: 1 });
  });
});
