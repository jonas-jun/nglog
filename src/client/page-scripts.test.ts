import { describe, expect, it } from 'vitest';
import { canCreateEntry } from './unattached-page';

describe('canCreateEntry', () => {
  it('하나 이상, 모두 완료된 파일일 때만', () => {
    expect(canCreateEntry([])).toBe(false);
    expect(canCreateEntry([true, true])).toBe(true);
    expect(canCreateEntry([true, false])).toBe(false);
  });
});
