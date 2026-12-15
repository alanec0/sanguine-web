import { describe, expect, it } from 'vitest';
import {
  bingoTeamColors,
  teamColorProblem,
  teamIconPath,
  teamIconProblem,
  bingoTeamImages,
  isPixelArt,
} from './bingo-teams';
import { BINGO_TEAM_COLORS } from './tile-race-teams';

describe('bingoTeamColors', () => {
  it("gives a team its own colour, and the others the palette's by team id", () => {
    const colors = bingoTeamColors([
      { teamId: 'b', color: '#ff8800' },
      { teamId: 'a' },
      { teamId: 'c', color: null },
    ]);

    expect(colors).toEqual({
      a: BINGO_TEAM_COLORS[0],
      b: '#ff8800',
      c: BINGO_TEAM_COLORS[2],
    });
  });
});

describe('team pictures', () => {
  it('addresses a picture by team and version, and nothing when there is none', () => {
    expect(teamIconPath({ teamId: 't1', iconVersion: 'abc' })).toBe(
      '/team-icons/t1?v=abc',
    );
    expect(teamIconPath({ teamId: 't1', iconVersion: null })).toBeNull();
    expect(teamIconPath({ teamId: 't1' })).toBeNull();
  });

  it("stands a team's own picture for it, else the god symbol of its place", () => {
    const images = bingoTeamImages([
      { teamId: 'a', icon: '/team-icons/a?v=1' },
      { teamId: 'b', icon: null },
      { teamId: 'c' },
    ]);

    expect(images).toEqual({
      a: '/team-icons/a?v=1',
      b: '/god-symbols/guthix.png',
      c: '/god-symbols/zamorak.png',
    });
    expect(Object.values(images).map(isPixelArt)).toEqual([false, true, true]);
  });

  it('takes the image types the events service takes, up to 256 KB', () => {
    expect(teamIconProblem({ size: 256 * 1024, type: 'image/png' })).toBeNull();
    expect(
      teamIconProblem({ size: 256 * 1024 + 1, type: 'image/png' }),
    ).toMatch(/256 KB/);
    expect(teamIconProblem({ size: 10, type: 'image/svg+xml' })).toMatch(
      /PNG, JPEG, WebP or GIF/,
    );
  });
});

describe('teamColorProblem', () => {
  it('takes a colour that shows on the dark page', () => {
    expect(teamColorProblem('#4FA69A')).toBeNull();
    expect(teamColorProblem('#ffffff')).toBeNull();
    BINGO_TEAM_COLORS.forEach(color =>
      expect(teamColorProblem(color)).toBeNull(),
    );
  });

  it('refuses one too dark to see, and anything that is not a colour', () => {
    expect(teamColorProblem('#000000')).toMatch(/too dark/);
    expect(teamColorProblem('#3a1010')).toMatch(/too dark/);
    expect(teamColorProblem('teal')).toBe('Pick a colour.');
    expect(teamColorProblem('')).toBe('Pick a colour.');
  });
});
