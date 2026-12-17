import { ordinal } from '~/utils/bounty';
import { formatCount as count } from '~/utils/stats-format';
import type { IPlacing } from '~/utils/wrapped-placings';
import { Drips } from './backdrops';
import { Figure, placeClass, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IPodiumSceneProps {
  nav: ISceneNav;
  placings: IPlacing[];
}

const MOST_PLACINGS = 6;

/** How often the member finished in the top three this year, over the best of those. */
export function PodiumScene({ nav, placings }: IPodiumSceneProps) {
  return (
    <Scene nav={nav} backdrop={<Drips />}>
      <Figure
        caption={
          placings.length === 1
            ? 'top-three finish in a clan event'
            : 'top-three finishes in clan events'
        }
      >
        <Tally value={placings.length} />
      </Figure>
      <ul className="mx-auto w-full max-w-lg text-lg">
        {placings.slice(0, MOST_PLACINGS).map(placing => (
          <li
            key={`${placing.label}:${placing.at}`}
            className="flex justify-between gap-3 py-0.5"
          >
            <span className="truncate text-gray-200">{placing.label}</span>
            <span
              className={`whitespace-nowrap ${placeClass(placing.placement)}`}
            >
              {ordinal(placing.placement)}
              {placing.of !== undefined && (
                <span className="text-sm text-gray-400">
                  {' '}
                  of {count(placing.of)}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Scene>
  );
}
