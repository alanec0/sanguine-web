import { ordinal } from '~/utils/bounty';
import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedRank } from '~/utils/wrapped.server';
import { Pool } from './backdrops';
import { boardOf, Figure, placeClass, slamClass } from './parts';
import { Scene, type ISceneNav } from './Stage';

export interface IStanding {
  /** "drop points" */
  board: string;
  rank: IWrappedRank;
}

interface IStandingSceneProps {
  nav: ISceneNav;
  /** Every board the member placed on, in the story's order. */
  standings: IStanding[];
}

/** The member's best place in the clan this year, over the rest of their places. */
export function StandingScene({ nav, standings }: IStandingSceneProps) {
  const [best] = [...standings].sort((a, b) => a.rank.rank - b.rank.rank);

  return (
    <Scene nav={nav} backdrop={<Pool className="h-1/6" />}>
      <Figure
        caption={boardOf(best.rank, best.board)}
        className={`${placeClass(best.rank.rank)} ${slamClass}`}
      >
        {ordinal(best.rank.rank)}
      </Figure>
      <ul className="mx-auto w-full max-w-sm text-lg">
        {standings.map(({ board, rank }) => (
          <li key={board} className="flex justify-between gap-3">
            <span className="text-gray-200 first-letter:uppercase">
              {board}
            </span>
            <span className="whitespace-nowrap text-white/50">
              <span className={placeClass(rank.rank)}>
                {ordinal(rank.rank)}
              </span>{' '}
              of {count(rank.of)}
            </span>
          </li>
        ))}
      </ul>
    </Scene>
  );
}
