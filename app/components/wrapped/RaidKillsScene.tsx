import { getBossImageUrl, humanizeMetric } from '~/utils/competition-images';
import { getSlayerBossImageUrl } from '~/utils/slayer';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Ghost } from './backdrops';
import { Bars, ClanRank, Figure, Say, Tally, type IBar } from './parts';
import { Scene, type ISceneNav } from './Stage';

type RaidKills = NonNullable<IWrappedMember['raidKills']>;

/** A raid as the clan says it, the mode short and after the name. */
const RAID_NAMES: Record<string, string> = {
  chambers_of_xeric: 'Chambers of Xeric',
  chambers_of_xeric_challenge_mode: 'Chambers of Xeric (CM)',
  theatre_of_blood: 'Theatre of Blood',
  theatre_of_blood_hard_mode: 'Theatre of Blood (HM)',
  tombs_of_amascut: 'Tombs of Amascut',
  tombs_of_amascut_expert: 'Tombs of Amascut (Expert)',
  the_fractured_archive: 'The Fractured Archive',
};

const raidName = (metric: string) =>
  RAID_NAMES[metric] ?? humanizeMetric(metric);

export const raidPicture = (metric: string) =>
  getBossImageUrl(humanizeMetric(metric));

export const raidBars = (raids: RaidKills['raids']): IBar[] =>
  raids.map(({ metric, kills }) => ({
    label: raidName(metric),
    value: kills,
    imageSrc: getSlayerBossImageUrl(metric, humanizeMetric(metric)),
  }));

interface IRaidKillsSceneProps {
  nav: ISceneNav;
  raidKills: RaidKills;
  rank?: IWrappedRank;
}

/** Raids finished over the year on the hiscores, with or without clanmates: how many of each. */
export function RaidKillsScene({ nav, raidKills, rank }: IRaidKillsSceneProps) {
  const [most] = raidKills.raids;
  return (
    <Scene nav={nav} backdrop={<Ghost src={raidPicture(most.metric)} />}>
      <Figure
        caption={`${plural(raidKills.total, 'raid')} completed this year`}
      >
        <Tally value={raidKills.total} />
      </Figure>
      <Bars bars={raidBars(raidKills.raids)} />
      <Say>
        You ran <span className="text-white">{raidName(most.metric)}</span> the
        most: <span className="text-white">{count(most.kills)}</span>{' '}
        {plural(most.kills, 'time')}.{' '}
        <ClanRank rank={rank} by="raids completed" />
      </Say>
    </Scene>
  );
}
