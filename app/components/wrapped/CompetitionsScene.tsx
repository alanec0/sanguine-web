import { ordinal } from '~/utils/bounty';
import { getCompetitionImageUrl } from '~/utils/competition-images';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember, IWrappedRank } from '~/utils/wrapped.server';
import { Pool } from './backdrops';
import {
  Art,
  ClanRank,
  Figure,
  placeClass,
  Say,
  slamClass,
  Tally,
} from './parts';
import { Scene, type ISceneNav } from './Stage';

interface ICompetitionsSceneProps {
  nav: ISceneNav;
  entered: NonNullable<IWrappedMember['entered']>;
  /** How many competitions the clan ran. */
  ran: number;
  rank?: IWrappedRank;
}

/** How many of the clan's competitions the member took part in, and their best finish. */
export function CompetitionsScene({
  nav,
  entered: { count: entries, best },
  ran,
  rank,
}: ICompetitionsSceneProps) {
  return (
    <Scene nav={nav} backdrop={<Pool />}>
      {best && (
        <Art
          src={getCompetitionImageUrl(best.metric)}
          className={`mx-auto h-24 w-24 object-contain ${slamClass}`}
        />
      )}
      <Figure
        caption={`clan ${plural(entries, 'competition')} you took part in`}
      >
        <Tally value={entries} />
      </Figure>
      <Say>
        The clan ran <span className="text-white">{count(ran)}</span> this year.{' '}
        {best && (
          <>
            Your best finish was{' '}
            <span className={placeClass(best.place)}>
              {ordinal(best.place)}
            </span>{' '}
            of {count(best.of)}, in{' '}
            <span className="text-white">{best.title}</span>.{' '}
          </>
        )}
        <ClanRank rank={rank} by="competitions entered" />
      </Say>
    </Scene>
  );
}
