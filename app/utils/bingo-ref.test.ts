import { describe, expect, it } from 'vitest';
import {
  adminBingoPath,
  bingoPath,
  bingoRef,
  bingoReturnPath,
} from './bingo-ref';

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

describe('bingoReturnPath', () => {
  it("lets a sign-in return to a bingo page, or to one bingo's admin page", () => {
    expect(bingoReturnPath('/bingo')).toBe('/bingo');
    expect(bingoReturnPath('/bingo/clan-clash')).toBe('/bingo/clan-clash');
    expect(bingoReturnPath('/admin/bingo/clan-clash')).toBe(
      '/admin/bingo/clan-clash',
    );
  });

  it('refuses anywhere else, including other sites dressed as a path', () => {
    for (const raw of [
      '//evil.example/bingo',
      'https://evil.example/bingo',
      '/bingo/../admin',
      '/bingo/clan-clash/link',
      '/admin',
      '/admin/bingo',
      '/admin/tile-race',
      '/admin/bingo/clan-clash/board',
      '/bingo?next=https://evil.example',
      '',
      null,
      undefined,
    ]) {
      expect(bingoReturnPath(raw)).toBeNull();
    }
  });
});
