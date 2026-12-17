import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedItem } from '~/utils/wrapped.server';
import { Say } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface ILootSceneProps {
  nav: ISceneNav;
  items: IWrappedItem[];
}

/** Four rows on a wide screen, seven on a phone. */
const MOST_ITEMS = 28;

/** The year's items, the ones that came to the most coins first. */
export function LootScene({ nav, items }: ILootSceneProps) {
  const best = items.slice(0, MOST_ITEMS);
  return (
    <Scene nav={nav}>
      <ul className="grid grid-cols-4 gap-y-2 sm:grid-cols-7">
        {best.map((item, index) => (
          <li
            key={item.name}
            className="relative flex h-16 animate-fade items-center justify-center overflow-hidden text-xs leading-none text-gray-500 motion-reduce:animate-none sm:h-20"
            style={{ animationDelay: `${300 + index * 130}ms` }}
            title={`${item.name} x ${count(item.count)}`}
          >
            <img
              src={item.icon}
              alt={item.name}
              className="h-12 w-12 object-contain sm:h-16 sm:w-16"
            />
            {item.count > 1 && (
              <span className="absolute right-1 top-0 text-base leading-none text-white">
                x{count(item.count)}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Say>
        Your <span className="text-white">{count(best.length)}</span> most
        valuable {plural(best.length, 'item')} of the year.
      </Say>
    </Scene>
  );
}
