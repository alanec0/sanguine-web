import { fetchRankImage, rankLabel } from '~/utils/clan-ranks';
import { humanizeMetric } from '~/utils/competition-images';
import { inventorySpriteUrl, WIKI_IMAGES } from '~/utils/osrs-item';
import { getSlayerBossImageUrl, SLAYER_ICON } from '~/utils/slayer';
import { plural } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';

const titled = (rank: string) =>
  rankLabel(rank).replace(/\b[a-z]/g, letter => letter.toUpperCase());

/** A member's rank on the summary scene and the share card: the one held, then the points rank. */
export const wrappedRank = ({ capeRank, heldRank }: IWrappedMember) => ({
  icon: fetchRankImage(heldRank ?? capeRank.end),
  title: [...(heldRank ? [heldRank] : []), capeRank.end]
    .map(titled)
    .join(' and '),
});

export interface IWrappedTotal {
  value: number;
  label: string;
  /** Coins and clan points; every other total is a plain count. */
  gold?: boolean;
  /** The row's picture on the summary scene: the member's own where the year has one. */
  icon?: string;
  /** For one of the game's sprites: how many times its own size it is drawn, pixels square. */
  sprite?: number;
}

const STOPWATCH = `${WIKI_IMAGES}/Giant_stopwatch.png`;
// Each raid's pet, by how the bot's name for the raid begins (a mode follows it in brackets).
// The files were checked against the wiki.
const RAID_PETS: Record<string, string> = {
  'chambers of xeric': 'Olmlet.png',
  'theatre of blood': "Lil'_Zik.png",
  'tombs of amascut': "Tumeken's_guardian.png",
  'the fractured archive': 'Orion.png',
};

const raidPet = (raid = '') => {
  const name = Object.keys(RAID_PETS).find(start =>
    raid.toLowerCase().startsWith(start),
  );
  return name && `${WIKI_IMAGES}/${RAID_PETS[name]}`;
};

const bossPicture = (boss?: { metric: string }) =>
  boss && getSlayerBossImageUrl(boss.metric, humanizeMetric(boss.metric));

/** A member's year as a short list of totals, for the summary scene and the share card. */
export const wrappedTotals = ({
  capeRank,
  drops,
  kills,
  raidKills,
  clanPoints,
  raids,
  slayer,
  personalBests,
}: IWrappedMember): IWrappedTotal[] => {
  // The raids have a row of their own, so the boss killed most is one that is not a raid
  const raidMetrics = new Set(raidKills?.raids.map(({ metric }) => metric));
  const topBoss =
    kills?.bosses.find(({ metric }) => !raidMetrics.has(metric)) ??
    kills?.bosses[0];
  const totals: (IWrappedTotal | undefined)[] = [
    // The member's own most valuable item
    drops && {
      value: drops.count,
      label: plural(drops.count, 'drop'),
      icon: drops.items[0] && inventorySpriteUrl(drops.items[0].icon),
      sprite: 1,
    },
    drops && {
      value: drops.gp,
      label: 'coins of loot',
      gold: true,
      icon: '/coin.png',
      sprite: 2,
    },
    {
      value: capeRank.pointsEnd - capeRank.pointsStart,
      label: 'drop points earned',
      icon: fetchRankImage(capeRank.end),
      sprite: 2,
    },
    clanPoints && {
      value: clanPoints.earned,
      label: 'clan points earned',
      gold: true,
      icon: '/sanguine_icon_small.png',
    },
    kills && {
      value: kills.total,
      label: `boss ${plural(kills.total, 'kill')}`,
      icon: bossPicture(topBoss),
    },
    raidKills && {
      value: raidKills.total,
      label: `${plural(raidKills.total, 'raid')} completed`,
      icon: bossPicture(raidKills.raids[0]),
    },
    raids && {
      value: raids.count,
      label: `team ${plural(raids.count, 'raid')}`,
      icon: raidPet(raids.byRaid[0]?.name),
      sprite: 1,
    },
    slayer && {
      value: slayer.completed,
      label: `Slayer ${plural(slayer.completed, 'task')}`,
      icon: SLAYER_ICON,
      sprite: 1,
    },
    personalBests && {
      value: personalBests.set,
      label: `personal ${plural(personalBests.set, 'best')}`,
      icon: STOPWATCH,
      sprite: 1,
    },
  ];
  return totals.filter(
    (total): total is IWrappedTotal => total !== undefined && total.value > 0,
  );
};
