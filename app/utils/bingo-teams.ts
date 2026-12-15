import { SCREENSHOT_TYPES } from './bingo-view';
import {
  assignTeamColors,
  BINGO_TEAM_COLORS,
  godSymbolSrc,
} from './tile-race-teams';

/** The events service's own cap on a team's picture */
export const MAX_TEAM_ICON_BYTES = 256 * 1024;

/**
 * Where a team's picture is served, or null when it has none. The version is
 * part of the address, so a browser keeps each picture for good and a new one
 * is a new address.
 */
export const teamIconPath = (team: {
  teamId: string;
  iconVersion?: string | null;
}): string | null =>
  team.iconVersion ? `/team-icons/${team.teamId}?v=${team.iconVersion}` : null;

/**
 * Each bingo team's colour: the one staff gave it, else its place in the site's
 * palette (by team id, so it is the same on every page).
 */
export const bingoTeamColors = (
  teams: { teamId: string; color?: string | null }[],
): Record<string, string> => ({
  ...assignTeamColors(teams, BINGO_TEAM_COLORS),
  ...Object.fromEntries(
    teams.flatMap(team => (team.color ? [[team.teamId, team.color]] : [])),
  ),
});

/**
 * What stands for each team beside its name: its own picture, else the god
 * symbol of its place in the palette, whatever colour staff gave it.
 */
export const bingoTeamImages = (
  teams: { teamId: string; icon?: string | null }[],
): Record<string, string> => {
  const palette = assignTeamColors(teams, BINGO_TEAM_COLORS);
  return Object.fromEntries(
    teams.map(team => [
      team.teamId,
      team.icon ?? godSymbolSrc(palette[team.teamId]),
    ]),
  );
};

/** The god symbols are pixel art; a picture staff uploaded may be anything. */
export const isPixelArt = (src: string): boolean =>
  src.startsWith('/god-symbols/');

// The page a team's colour is drawn on (borders, tile fills, chart lines)
const PAGE = '#111113';
// 3:1, what WCAG asks of a graphic against its background
const LEAST_CONTRAST = 3;

const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5]
    .map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** What is wrong with a colour picked for a team, or null when it will do. */
export const teamColorProblem = (color: string): string | null => {
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    return 'Pick a colour.';
  }
  return (luminance(color) + 0.05) / (luminance(PAGE) + 0.05) < LEAST_CONTRAST
    ? 'That colour is too dark to show on the page. Pick a lighter one.'
    : null;
};

/** What is wrong with a picture picked for a team, or null when it will do. */
export const teamIconProblem = (file: {
  size: number;
  type: string;
}): string | null => {
  if (!SCREENSHOT_TYPES.includes(file.type)) {
    return 'The picture must be a PNG, JPEG, WebP or GIF.';
  }
  return file.size > MAX_TEAM_ICON_BYTES
    ? `A team picture can be ${MAX_TEAM_ICON_BYTES / 1024} KB at most.`
    : null;
};
