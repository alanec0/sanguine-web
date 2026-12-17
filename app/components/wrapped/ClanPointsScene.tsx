import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Tiles } from './backdrops';
import { Bars, ClanRank, Figure, isHighRank, Say, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IClanPointsSceneProps {
  nav: ISceneNav;
  clanPoints: NonNullable<IWrappedMember['clanPoints']>;
  rank?: IWrappedRank;
}

/** Clan points earned this year, by what paid them. */
export function ClanPointsScene({
  nav,
  clanPoints,
  rank,
}: IClanPointsSceneProps) {
  const sources = [
    { label: 'Team raids', value: clanPoints.raids },
    { label: 'Sanguine Slayer', value: clanPoints.slayer },
    { label: 'Bounties', value: clanPoints.bounties },
    { label: 'Competitions', value: clanPoints.competitions },
    { label: 'Clan firsts', value: clanPoints.firsts },
    { label: 'Everything else', value: clanPoints.other },
  ]
    .filter(source => source.value > 0)
    .sort((a, b) => b.value - a.value);

  return (
    <Scene nav={nav} backdrop={<Tiles />}>
      <Figure caption="clan points earned" className="text-osrs-gold">
        <Tally value={clanPoints.earned} />
      </Figure>
      {sources.length > 1 && <Bars bars={sources} />}
      {(clanPoints.spentOnSkips > 0 || (rank && isHighRank(rank))) && (
        <Say>
          {clanPoints.spentOnSkips > 0 && (
            <>
              You spent{' '}
              <span className="text-osrs-gold">
                {count(clanPoints.spentOnSkips)}
              </span>{' '}
              of them on Slayer skips.{' '}
            </>
          )}
          <ClanRank rank={rank} by="clan points earned" />
        </Say>
      )}
    </Scene>
  );
}
