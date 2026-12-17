import { getBossImageUrl, humanizeMetric } from '~/utils/competition-images';
import { getSlayerBossImageUrl } from '~/utils/slayer';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Ghost } from './backdrops';
import { Bars, ClanRank, Figure, Say, Tally, type IBar } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IKillsSceneProps {
  nav: ISceneNav;
  kills: NonNullable<IWrappedMember['kills']>;
  rank?: IWrappedRank;
}

type Bosses = NonNullable<IWrappedMember['kills']>['bosses'];

/** A boss's kills as the scene's bars; the clan's story draws the same. */
export const killBars = (bosses: Bosses): IBar[] =>
  bosses.map(({ metric, kills }) => ({
    label: humanizeMetric(metric),
    value: kills,
    imageSrc: getSlayerBossImageUrl(metric, humanizeMetric(metric)),
  }));

/** Boss kills over the year, and the bosses that took the most of them. */
export function KillsScene({ nav, kills, rank }: IKillsSceneProps) {
  const [most] = kills.bosses;
  const name = humanizeMetric(most.metric);
  return (
    <Scene nav={nav} backdrop={<Ghost src={getBossImageUrl(name)} />}>
      <Figure caption={`boss ${plural(kills.total, 'kill')} this year`}>
        <Tally value={kills.total} />
      </Figure>
      <Bars bars={killBars(kills.bosses)} />
      <Say>
        You killed <span className="text-white">{name}</span> the most:{' '}
        <span className="text-white">{count(most.kills)}</span>{' '}
        {plural(most.kills, 'time')}.{' '}
        <ClanRank rank={rank} by="total boss kills" />
      </Say>
    </Scene>
  );
}
