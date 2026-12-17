import { gameCase, getBossImageUrl } from '~/utils/competition-images';
import {
  formatCategoryLabel,
  formatPbTimeDisplay,
  pbOnTheWay,
} from '~/utils/personal-bests';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { Ghost } from './backdrops';
import { Figure, Say, slamClass, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';
import { useProgress } from './tally';

interface IBestsSceneProps {
  nav: ISceneNav;
  personalBests: NonNullable<IWrappedMember['personalBests']>;
}

const MOST_BESTS = 5;
/** When the first stopwatch starts, how long each runs, and how long after one the next starts. */
const FIRST_RUN_MS = 300;
const RUN_MS = 700;
const NEXT_RUN_MS = 350;

type Best = IBestsSceneProps['personalBests']['bests'][number];

/** One best: a stopwatch runs up to the time and stops on it, and its place on the board lands. */
function BestRow({ best, order }: { best: Best; order: number }) {
  const share = useProgress(RUN_MS, FIRST_RUN_MS + order * NEXT_RUN_MS);
  return (
    <li className="flex justify-between gap-3 py-0.5">
      <span className="truncate text-gray-200">
        {gameCase(
          formatCategoryLabel(best.bossName, best.scale, best.raidLevel),
        )}
      </span>
      <span
        className={`whitespace-nowrap ${share > 0 ? 'text-white' : 'text-white/30'}`}
      >
        {pbOnTheWay(formatPbTimeDisplay(best.timeDisplay), share)}{' '}
        <span
          className={`inline-block ${best.rank === 1 ? 'text-osrs-gold' : 'text-white/50'} ${share < 1 ? 'invisible' : slamClass}`}
        >
          #{best.rank}
        </span>
      </span>
    </li>
  );
}

/** Personal bests set this year, and where the best of them stand on their boards. */
export function BestsScene({ nav, personalBests }: IBestsSceneProps) {
  const { set, bests } = personalBests;
  // By place on each one's own board; times are never compared across boards.
  const highest = [...bests]
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MOST_BESTS);
  const records = bests.filter(best => best.rank === 1).length;

  return (
    <Scene
      nav={nav}
      backdrop={
        highest[0] && <Ghost src={getBossImageUrl(highest[0].bossName)} />
      }
    >
      <Figure caption={`personal ${plural(set, 'best')} set`}>
        <Tally value={set} />
      </Figure>
      <ul className="mx-auto w-full max-w-lg text-lg">
        {highest.map((best, order) => (
          <BestRow key={best.categoryKey} best={best} order={order} />
        ))}
      </ul>
      {records > 0 && (
        <Say>
          <span className="text-osrs-gold">{count(records)}</span> of them{' '}
          {records === 1 ? 'is a clan record' : 'are clan records'} right now.
        </Say>
      )}
    </Scene>
  );
}
