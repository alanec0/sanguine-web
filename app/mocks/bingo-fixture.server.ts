import type {
  IAdminBingo,
  IAdminBingoStanding,
} from '../services/events-admin-service.server';
import type { IBingoLine, IBingoTile } from '../services/bingo-service.server';
import { MOCK_USERS } from '~/mocks/fixtures.server';
import type { IBingoTileItem } from '~/utils/bingo-board';
import {
  HOME_GUILD_ID,
  MOCK_EVENT_GUILD_ID,
} from '~/mocks/discord-admin-service.server';

// MOCK_MODE bingo: a 5x5 with a mix of all-or-nothing and tiered tiles, and
// three teams at different stages. Scores are derived the same way the events
// API derives them, so the fixture can't drift from its own board.

const SIZE = 5;
const LINE_BONUSES = [10, 20, 30];

type TileSeed = {
  name: string;
  /** What mock drops on this tile claim to be; absent = submitters gave no item */
  drops?: string[];
  description?: string;
  image?: string;
  /** The drops that count; absent = the item is free text */
  items?: IBingoTileItem[];
  tiers: [number, number][];
};

const threeTier: [number, number][] = [
  [1, 1],
  [3, 3],
  [5, 5],
];

const tileSeeds: TileSeed[] = [
  {
    name: 'Gauntlet seeds',
    description: 'Armour, weapon, or enhanced',
    drops: [
      'Crystal armour seed',
      'Crystal weapon seed',
      'Enhanced crystal weapon seed',
    ],
    items: [
      { name: 'Crystal armour seed', itemId: 23956 },
      { name: 'Crystal weapon seed', itemId: 4207 },
      { name: 'Enhanced crystal weapon seed', itemId: 25859 },
    ],
    tiers: threeTier,
  },
  {
    name: 'Any GWD unique',
    drops: ['Bandos tassets'],
    items: [
      { name: 'Bandos chestplate', itemId: 11832 },
      { name: 'Bandos tassets', itemId: 11834 },
      { name: 'Bandos boots', itemId: 11836 },
      { name: 'Bandos hilt', itemId: 11812 },
      { name: 'Armadyl helmet', itemId: 11826 },
      { name: 'Armadyl chestplate', itemId: 11828 },
      { name: 'Armadyl chainskirt', itemId: 11830 },
      { name: 'Armadyl hilt', itemId: 11810 },
      { name: 'Saradomin sword', itemId: 11838 },
      { name: "Saradomin's light", itemId: 13256 },
      { name: 'Armadyl crossbow', itemId: 11785 },
      { name: 'Saradomin hilt', itemId: 11814 },
      { name: 'Steam battlestaff', itemId: 11787 },
      { name: 'Zamorakian spear', itemId: 11824 },
      { name: 'Staff of the dead', itemId: 11791 },
      // Typed by hand in the editor: no item id
      { name: 'Zamorak hilt', itemId: null },
    ],
    tiers: [[1, 3]],
  },
  {
    name: 'KBD heads',
    // One item typed three ways, as a free-text field gets it
    drops: ['Kbd heads', 'KBD heads', 'kbd head'],
    tiers: [
      [2, 1],
      [5, 2],
      [10, 4],
    ],
  },
  {
    name: 'Vorkath unique',
    image: 'Vorkath.png',
    drops: ["Vorkath's head"],
    tiers: [[1, 4]],
  },
  {
    name: 'Barrows uniques',
    // The real name, and the same item with a comment typed after it
    drops: ["Dharok's greataxe", 'dharoks greataxe finally!!'],
    tiers: [
      [2, 1],
      [5, 3],
      [8, 5],
    ],
  },
  {
    name: 'Any raid unique',
    description: 'CoX, ToB, or ToA',
    tiers: [
      [1, 3],
      [2, 6],
      [3, 10],
    ],
  },
  {
    name: 'Zulrah uniques',
    // Shorthand for the only item on the tile it could be
    drops: ['Tanzanite fang', 'fang'],
    tiers: [
      [1, 2],
      [2, 4],
      [3, 6],
    ],
  },
  { name: 'Champion scroll', tiers: [[1, 5]] },
  {
    name: 'Wilderness boss uniques',
    tiers: [
      [1, 2],
      [3, 5],
    ],
  },
  {
    name: 'Dagannoth Kings rings',
    tiers: [
      [1, 1],
      [2, 2],
      [4, 4],
    ],
  },
  { name: 'Fire cape', tiers: [[1, 2]] },
  { name: 'Nightmare unique', tiers: [[1, 6]] },
  {
    name: 'Any boss pet',
    description: 'The centre square. Good luck.',
    tiers: [[1, 15]],
  },
  {
    name: 'Cerberus crystals',
    tiers: [
      [1, 2],
      [2, 4],
      [3, 6],
    ],
  },
  { name: 'Nex unique', tiers: [[1, 6]] },
  {
    name: 'Slayer boss uniques',
    tiers: [
      [1, 1],
      [3, 3],
      [6, 6],
    ],
  },
  {
    name: 'Corrupted Gauntlet completions',
    tiers: [
      [5, 2],
      [15, 5],
      [30, 9],
    ],
  },
  {
    name: 'Moons of Peril uniques',
    tiers: [
      [1, 1],
      [3, 3],
      [6, 5],
    ],
  },
  { name: 'Elite clue unique', tiers: [[1, 3]] },
  { name: "Phosani's Nightmare kill", tiers: [[1, 4]] },
  {
    name: 'Tempoross or Wintertodt unique',
    tiers: [
      [1, 1],
      [3, 3],
    ],
  },
  { name: 'Revenant weapon', tiers: [[1, 5]] },
  { name: 'Sarachnis cudgel', tiers: [[1, 2]] },
  { name: 'Inferno completion', tiers: [[1, 12]] },
  {
    name: 'Colosseum uniques',
    tiers: [
      [1, 3],
      [2, 6],
      [3, 9],
    ],
  },
];

const tiles: IBingoTile[] = tileSeeds.map((seed, index) => ({
  // 24 hex characters, like the ObjectIds the real API serves
  id: `b1a90000000000000000${String(index).padStart(4, '0')}`,
  index,
  row: Math.floor(index / SIZE) + 1,
  column: (index % SIZE) + 1,
  name: seed.name,
  description: seed.description ?? null,
  imageUrl: seed.image
    ? `https://oldschool.runescape.wiki/images/${seed.image}`
    : null,
  items: seed.items ?? [],
  quantity: seed.tiers[seed.tiers.length - 1][0],
  tiers: seed.tiers.map(([quantity, points], t) => ({
    tier: t + 1,
    quantity,
    points,
  })),
}));

const range = Array.from({ length: SIZE }, (_, i) => i);

const lines: IBingoLine[] = [
  ...range.map(row => ({
    kind: 'ROW' as const,
    index: row,
    tileIndexes: range.map(column => row * SIZE + column),
  })),
  ...range.map(column => ({
    kind: 'COLUMN' as const,
    index: column,
    tileIndexes: range.map(row => row * SIZE + column),
  })),
  { kind: 'DIAGONAL', index: 0, tileIndexes: range.map(i => i * SIZE + i) },
  {
    kind: 'DIAGONAL',
    index: 1,
    tileIndexes: range.map(i => i * SIZE + (SIZE - 1 - i)),
  },
];

const tierCount = Math.max(...tiles.map(tile => tile.tiers.length));

const roster = (from: number, to: number) =>
  MOCK_USERS.slice(from, to).map(u => u.discordId);

/** A team from its approved count per grid index (and any drops still waiting). */
const standing = (
  teamId: string,
  name: string,
  memberDiscordIds: string[],
  progressByIndex: Record<number, number>,
  pendingByIndex: Record<number, number> = {},
  roleId: string | null = null,
  memberNames: Record<string, string> = {},
): Omit<IAdminBingoStanding, 'rank'> => {
  const tileStandings = tiles.map(tile => {
    const progress = progressByIndex[tile.index] ?? 0;
    const tier = tile.tiers.filter(t => progress >= t.quantity).length;
    return {
      tileId: tile.id,
      tileIndex: tile.index,
      progress,
      tier,
      points: tier ? tile.tiers[tier - 1].points : 0,
      complete: tier === tile.tiers.length,
      pendingSubmissions: pendingByIndex[tile.index] ?? 0,
    };
  });
  const teamLines = lines.flatMap(line => {
    const tier = Math.min(
      ...line.tileIndexes.map(i =>
        tileStandings[i].complete ? tierCount : tileStandings[i].tier,
      ),
    );
    return tier === 0
      ? []
      : [
          {
            kind: line.kind,
            index: line.index,
            tier,
            points: LINE_BONUSES[Math.min(tier, LINE_BONUSES.length) - 1],
          },
        ];
  });
  const tilePoints = tileStandings.reduce((sum, t) => sum + t.points, 0);
  const linePoints = teamLines.reduce((sum, l) => sum + l.points, 0);
  return {
    teamId,
    name,
    memberDiscordIds,
    memberNames,
    roleId,
    points: tilePoints + linePoints,
    tilePoints,
    linePoints,
    completedTiles: tileStandings.filter(t => t.complete).length,
    pendingSubmissions: tileStandings.reduce(
      (sum, t) => sum + t.pendingSubmissions,
      0,
    ),
    lastProgressAt: Object.keys(progressByIndex).length
      ? '2026-08-12T18:30:00.000Z'
      : null,
    tiles: tileStandings,
    lines: teamLines,
    // What the first member sees under "Your drops": one of each outcome
    submissions: (['WAITING', 'REJECTED', 'APPROVED'] as const).map(
      (status, n) => ({
        tileId: tileStandings[n].tileId,
        tileIndex: tileStandings[n].tileIndex,
        submittedByDiscordId: memberDiscordIds[0],
        item: tileSeeds[n].drops?.[0] ?? null,
        note: null,
        submittedAt: `2026-08-1${9 - n}T17:45:00.000Z`,
        status,
        resolvedAt:
          status === 'WAITING' ? null : `2026-08-1${9 - n}T18:00:00.000Z`,
        reason: status === 'REJECTED' ? 'The passcode is not on screen.' : null,
      }),
    ),
    // One drop per approved count, a day apart, so the drop log has a shape
    approvedDrops: tileStandings.flatMap(t =>
      Array.from({ length: t.progress }, (_, drop) => {
        const day = String(11 + ((t.tileIndex + drop) % 9)).padStart(2, '0');
        return {
          tileId: t.tileId,
          tileIndex: t.tileIndex,
          submittedByDiscordId:
            memberDiscordIds[(t.tileIndex + drop) % memberDiscordIds.length],
          item:
            tileSeeds[t.tileIndex].drops?.[
              drop % (tileSeeds[t.tileIndex].drops?.length ?? 1)
            ] ?? null,
          note: t.tileIndex === 12 ? 'finally' : null,
          submittedAt: `2026-08-${day}T17:45:00.000Z`,
          approvedAt: `2026-08-${day}T18:${String(t.tileIndex).padStart(2, '0')}:00.000Z`,
        };
      }),
    ),
  };
};

type UnrankedStanding = Omit<IAdminBingoStanding, 'rank'>;

export const MOCK_ICON_VERSION = 'mock0000000000001';

// Level teams share a rank, as the API serves it
const ranked = (teams: UnrankedStanding[]): IAdminBingoStanding[] =>
  [...teams]
    .sort((a, b) => b.points - a.points)
    .map((team, _, sorted) => ({
      ...team,
      rank: sorted.findIndex(other => other.points === team.points) + 1,
      // Not replayed from the board as the API does: the score climbs evenly to
      // its total across the team's approvals, enough to give the chart a shape
      timeline: [...new Set(team.approvedDrops.map(drop => drop.approvedAt))]
        .sort()
        .map((at, i, times) => ({
          at,
          points: Math.round((team.points * (i + 1)) / times.length),
        })),
    }));

const standings: IAdminBingoStanding[] = ranked([
  // Top row done at tier 1 or better (a bingo), plus the centre pet
  standing(
    'b1n9team000000000000001',
    'Blood Reapers',
    roster(0, 4),
    { 0: 3, 1: 1, 2: 5, 3: 1, 4: 2, 12: 1, 6: 2 },
    { 0: 1, 5: 1 },
    '300000000000000001',
  ),
  standing(
    'b1n9team000000000000002',
    'Crimson Wraiths',
    roster(4, 8),
    { 5: 2, 10: 1, 15: 3, 20: 1, 7: 1 },
    { 16: 2 },
    '300000000000000002',
  ),
  standing(
    'b1n9team000000000000003',
    'Sanguine Scouts',
    roster(8, 11),
    { 24: 1 },
    {},
    '300000000000000003',
  ),
]);

export const mockAdminBingo: IAdminBingo = {
  event: {
    id: 'b1n9event00000000000001',
    slug: 'sanguine-winter-bingo',
    name: 'Sanguine Winter Bingo',
    guildId: HOME_GUILD_ID,
    approverRoleId: null,
    rosterFromRoles: false,
    status: 'ACTIVE',
    startDate: '2026-08-10T00:00:00.000Z',
    endDate: '2026-08-24T00:00:00.000Z',
  },
  board: {
    size: SIZE,
    tileCount: tiles.length,
    tierCount,
    lineBonuses: LINE_BONUSES,
    maxPoints:
      tiles.reduce(
        (sum, tile) => sum + tile.tiers[tile.tiers.length - 1].points,
        0,
      ) +
      lines.length * LINE_BONUSES[LINE_BONUSES.length - 1],
    tiles,
    lines,
    version: 3,
  },
  standings,
  channels: {
    approvalsChannelId: '200000000000000002',
    announcementsChannelId: '200000000000000001',
    submissionsChannelId: null,
  },
};

/**
 * The fixture as a draft: nobody has scored, and a few tiles are still
 * unnamed so the "finish the board before starting" surfaces render.
 */
export const mockDraftAdminBingo: IAdminBingo = {
  ...mockAdminBingo,
  event: {
    ...mockAdminBingo.event,
    status: 'DRAFT',
    fixedEnd: true,
    endDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
    // MOCK_DRAFT_NO_START=1 previews a draft nobody has given a start time
    plannedStart:
      process.env.MOCK_DRAFT_NO_START === '1'
        ? null
        : new Date(Date.now() + 44.5 * 60 * 60 * 1000).toISOString(),
  },
  board: {
    ...mockAdminBingo.board,
    // Hidden from the public page until staff reveal it: MOCK_BOARD_REVEALED=1
    revealed: process.env.MOCK_BOARD_REVEALED === '1',
    tiles: tiles.map(tile =>
      tile.index >= 22 ? { ...tile, name: '', description: null } : tile,
    ),
  },
  standings: standings.map((team, i) => ({
    ...standing(
      team.teamId,
      team.name,
      team.memberDiscordIds,
      {},
      {},
      team.roleId,
    ),
    rank: i + 1,
  })),
};

// Players from another clan: unknown to the clan's records, so the name each
// typed on the join panel is all there is to show
const guests = (prefix: string, names: string[]): Record<string, string> =>
  Object.fromEntries(names.map((name, i) => [`${prefix}${i + 1}`, name]));

const OBLIVION = guests('91000000000000000', [
  'Zezima Jr',
  'B0aty Fan',
  'Void',
]);
const VALHALLA = guests('92000000000000000', ['Odin', 'Thor 99']);

/**
 * MOCK_MULTI_CLAN_BINGO=1: a second bingo, at /bingo/clan-clash, running in
 * another server alongside Sanguine's own. Each team is a clan and a Discord
 * role; the Sanguine team are clan members, the others are guests. It carries
 * its own rules and links.
 */
export const mockMultiClanAdminBingo: IAdminBingo = {
  ...mockAdminBingo,
  event: {
    ...mockAdminBingo.event,
    id: 'b1n9event00000000000002',
    slug: 'clan-clash',
    name: 'Clan Clash',
    guildId: MOCK_EVENT_GUILD_ID,
    approverRoleId: '310000000000000001',
    rosterFromRoles: true,
    rules:
      'Every screenshot must show the event passcode, through the clan events plugin or the Wise Old Man plugin.\n\nA drop counts for the team of whoever received it. Staff decisions are final.',
    links: [
      { label: 'Event Discord', url: 'https://discord.gg/example' },
      { label: 'Full rules', url: 'https://example.com/clan-clash-rules' },
    ],
  },
  standings: ranked([
    // A clan with its own picture
    {
      ...standing(
        'b1n9team000000000000011',
        'Sanguine',
        roster(0, 3),
        { 0: 2, 6: 1, 12: 1, 18: 2 },
        { 3: 1 },
        '310000000000000002',
        Object.fromEntries(
          MOCK_USERS.slice(0, 3).map(u => [u.discordId, u.nickname]),
        ),
      ),
      iconVersion: MOCK_ICON_VERSION,
    },
    // One with a colour staff picked and no picture
    {
      ...standing(
        'b1n9team000000000000012',
        'Oblivion',
        Object.keys(OBLIVION),
        { 1: 1, 2: 3, 7: 1, 24: 1 },
        {},
        '310000000000000003',
        OBLIVION,
      ),
      color: '#e0913f',
    },
    // A team whose role the events service made; nobody has scored yet
    standing(
      'b1n9team000000000000013',
      'Valhalla',
      Object.keys(VALHALLA),
      {},
      {},
      '310000000000000004',
      VALHALLA,
    ),
  ]),
  channels: {
    approvalsChannelId: '210000000000000002',
    announcementsChannelId: '210000000000000001',
    submissionsChannelId: '210000000000000004',
  },
};
