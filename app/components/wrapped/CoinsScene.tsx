import { formatGp } from '~/utils/slayer';
import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedRank } from '~/utils/wrapped.server';
import { Heap, heapHeight } from './backdrops';
import { ClanRank, Figure, Say, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface ICoinsSceneProps {
  nav: ISceneNav;
  gp: number;
  rank?: IWrappedRank;
}

/** What the year's drops were worth, over a heap of it. */
export function CoinsScene({ nav, gp, rank }: ICoinsSceneProps) {
  return (
    <Scene nav={nav} backdrop={<Heap gp={gp} />} floor={heapHeight(gp)}>
      <Figure caption={`${count(gp)} coins`} className="text-osrs-gold">
        <Tally value={gp} format={formatGp} />
      </Figure>
      <Say>
        Your drops, valued at Grand Exchange prices.{' '}
        <ClanRank rank={rank} by="loot value" />
      </Say>
    </Scene>
  );
}
