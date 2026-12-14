import { describe, expect, it } from 'vitest';
import { adminBingoPath, bingoPath, bingoRef } from './bingo-ref';

describe('bingo addresses', () => {
  it("calls Sanguine's own bingo current and any other by its slug", () => {
    expect(bingoRef(undefined)).toBe('current');
    expect(bingoRef('clan-clash')).toBe('clan-clash');
  });

  it('builds page paths with and without a slug', () => {
    expect(bingoPath()).toBe('/bingo');
    expect(bingoPath(undefined, 'stats')).toBe('/bingo/stats');
    expect(bingoPath('clan-clash')).toBe('/bingo/clan-clash');
    expect(bingoPath('clan-clash', 'stats')).toBe('/bingo/clan-clash/stats');
    expect(adminBingoPath()).toBe('/admin/bingo');
    expect(adminBingoPath('clan-clash')).toBe('/admin/bingo/clan-clash');
  });
});
