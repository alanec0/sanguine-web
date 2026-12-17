import {
  capeClimbPoints,
  capeRankForPoints,
  capeRanksReached,
  fetchRankImage,
  rankLabel,
} from '~/utils/clan-ranks';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { Tiles } from './backdrops';
import { Figure, Say, slamClass, spriteClass, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';
import { useProgress } from './tally';

interface IRankSceneProps {
  nav: ISceneNav;
  capeRank: IWrappedMember['capeRank'];
  /** The rank they hold when it is not their points rank. */
  heldRank?: string;
}

/** How long the count stays in each rank it passes, and the least the whole climb takes. */
const RANK_MS = 350;
const SHORTEST_CLIMB_MS = 1400;

/**
 * A year that crossed ranks: the points count up from where it began, and the icon is the
 * rank they had reached, changing each time the count crosses a rank's line.
 */
function Climb({ capeRank }: Pick<IRankSceneProps, 'capeRank'>) {
  const { start, end, pointsStart, pointsEnd } = capeRank;
  const passed = capeRanksReached(pointsStart, pointsEnd);
  const share = useProgress(
    Math.max(SHORTEST_CLIMB_MS, (passed.length + 1) * RANK_MS),
  );
  const points = capeClimbPoints(pointsStart, pointsEnd, share);
  const reached = capeRankForPoints(points);

  return (
    <>
      <div className="flex items-center justify-center gap-5">
        <img
          src={fetchRankImage(start)}
          alt={rankLabel(start)}
          className={`h-12 w-12 ${spriteClass}`}
        />
        <span aria-hidden className="text-3xl text-sanguine-red">
          &gt;
        </span>
        <div className="text-center">
          <img
            key={reached}
            src={fetchRankImage(reached)}
            alt={rankLabel(reached)}
            className={`h-28 w-28 ${spriteClass} ${reached === end ? slamClass : ''}`}
          />
          <p className="mt-1 text-xl capitalize text-white">
            {rankLabel(reached)}
          </p>
        </div>
        {/* Loaded ahead of the count, which shows each for a moment */}
        {passed.map(rank => (
          <img
            key={rank}
            src={fetchRankImage(rank)}
            alt=""
            className="hidden"
          />
        ))}
      </div>
      <Figure caption="drop points">{count(points)}</Figure>
    </>
  );
}

/** The drop points earned this year and the rank they carried the member to. */
export function RankScene({ nav, capeRank, heldRank }: IRankSceneProps) {
  const { start, end, pointsStart, pointsEnd } = capeRank;
  const earned = pointsEnd - pointsStart;
  const rank = <span className="capitalize text-white">{rankLabel(end)}</span>;

  return (
    <Scene
      nav={nav}
      backdrop={<Tiles src={fetchRankImage(end)} className="opacity-10" />}
    >
      {start === end ? (
        <>
          <img
            src={fetchRankImage(end)}
            alt={rankLabel(end)}
            className={`mx-auto h-28 w-28 ${spriteClass} ${slamClass}`}
          />
          <Figure caption="drop points">
            <Tally value={pointsEnd} from={pointsStart} />
          </Figure>
        </>
      ) : (
        <Climb capeRank={capeRank} />
      )}
      <Say>
        You earned <span className="text-white">{count(earned)}</span> drop{' '}
        {plural(earned, 'point')} this year
        {heldRank ? (
          <>
            .{' '}
            {start === end ? (
              <>That keeps you at {rank} by points</>
            ) : (
              <>
                That took you from{' '}
                <span className="capitalize">{rankLabel(start)}</span> to {rank}{' '}
                by points
              </>
            )}
            , and you hold the rank of{' '}
            <span className="capitalize text-white">{rankLabel(heldRank)}</span>
            .
          </>
        ) : start === end ? (
          <> and hold the rank of {rank}.</>
        ) : (
          <>
            , and rose from{' '}
            <span className="capitalize">{rankLabel(start)}</span> to {rank}.
          </>
        )}
      </Say>
    </Scene>
  );
}
