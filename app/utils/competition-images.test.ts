import { describe, expect, it } from 'vitest';
import { gameCase } from './competition-images';

describe('gameCase', () => {
  it('lowers the small words inside a name', () => {
    expect(gameCase('Theatre Of Blood (HM)')).toBe('Theatre of Blood (HM)');
    expect(gameCase('Guardians Of The Rift')).toBe('Guardians of the Rift');
  });

  it('leaves a leading word and every other word alone', () => {
    expect(gameCase('The Whisperer')).toBe('The Whisperer');
    expect(gameCase("Phosani's Nightmare")).toBe("Phosani's Nightmare");
  });
});
