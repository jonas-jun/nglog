import { describe, expect, it } from 'vitest';
import { edgeResistance, lockAxis, neighbors, swipeTarget } from './image-swipe';

describe('lockAxis', () => {
  it.each([
    [8, 2, null],
    [9, 2, 'x'],
    [-9, 8, 'x'],
    [8, -9, 'y'],
    [9, 9, 'y'],
  ])('이동량 (%s, %s)의 축은 %s', (dx, dy, axis) => {
    expect(lockAxis(dx, dy, 8)).toBe(axis);
  });
});

describe('swipeTarget', () => {
  it.each([
    { name: '75px 바로 아래에서 제자리', index: 1, count: 3, dx: -74, velocity: 0, target: 1 },
    { name: '375px의 20%를 끌면 다음으로', index: 1, count: 3, dx: -75, velocity: 0, target: 2 },
    { name: '오른쪽으로 끌면 이전으로', index: 1, count: 3, dx: 76, velocity: 0, target: 0 },
    { name: '빠르게 튕기면 20% 미만에도 다음으로', index: 1, count: 3, dx: -24, velocity: -0.5, target: 2 },
    { name: '속도 기준 바로 아래에서 제자리', index: 1, count: 3, dx: -24, velocity: -0.49, target: 1 },
    { name: '튕김 거리가 너무 짧으면 제자리', index: 1, count: 3, dx: -23, velocity: -1, target: 1 },
    { name: '마지막 이동 방향이 반대면 제자리', index: 1, count: 3, dx: -50, velocity: 1, target: 1 },
    { name: '첫 사진에서 이전으로 넘기면 제자리', index: 0, count: 3, dx: 100, velocity: 1, target: 0 },
    { name: '끝 사진에서 다음으로 넘기면 제자리', index: 2, count: 3, dx: -100, velocity: -1, target: 2 },
    { name: '한 장이면 제자리', index: 0, count: 1, dx: -100, velocity: -1, target: 0 },
  ])('$name', ({ index, count, dx, velocity, target }) => {
    expect(swipeTarget(index, count, dx, 375, velocity)).toBe(target);
  });
});

describe('edgeResistance', () => {
  it.each([
    [80, 0, 3, 20],
    [-80, 2, 3, -20],
    [-80, 0, 3, -80],
    [80, 2, 3, 80],
    [-80, 1, 3, -80],
  ])('드래그 %s, 인덱스 %s, 사진 %s장일 때 이동량은 %s', (dx, index, count, offset) => {
    expect(edgeResistance(dx, index, count)).toBe(offset);
  });
});

describe('neighbors', () => {
  it.each([
    [0, 1, []],
    [0, 3, [1]],
    [1, 3, [0, 2]],
    [2, 3, [1]],
  ])('인덱스 %s, 사진 %s장의 이웃은 %j', (index, count, expected) => {
    expect(neighbors(index, count)).toEqual(expected);
  });
});
