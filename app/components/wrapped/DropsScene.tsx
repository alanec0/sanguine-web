import dayjs from '~/utils/dayjs';
import { formatCount as count, plural } from '~/utils/stats-format';
import type { IWrappedDrops, IWrappedRank } from '~/utils/wrapped.server';
import { Drips } from './backdrops';
import { ClanRank, Figure, Say, Tally } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IDropsSceneProps {
  nav: ISceneNav;
  drops: IWrappedDrops;
  rank?: IWrappedRank;
}

/** How many drops, over the shape of the year month by month. */
export function DropsScene({ nav, drops, rank }: IDropsSceneProps) {
  const { byMonth, bestDay } = drops;
  const busiest = Math.max(...byMonth.map(month => month.count));

  return (
    <Scene nav={nav} backdrop={<Drips />}>
      <Figure caption={`${plural(drops.count, 'drop')} logged this year`}>
        <Tally value={drops.count} />
      </Figure>

      <ol
        aria-hidden
        className="mx-auto flex h-36 w-full max-w-lg items-end gap-1"
      >
        {byMonth.map(({ month, count: inMonth }, index) => (
          <li
            key={month}
            className="flex h-full flex-1 flex-col justify-end text-center text-sm text-white/50"
          >
            <div
              className={`origin-bottom animate-bar-rise motion-reduce:animate-none ${inMonth === busiest ? 'bg-white' : 'bg-sanguine-red'}`}
              style={{
                height: `${(inMonth / busiest) * 100}%`,
                minHeight: 2,
                animationDelay: `${index * 70}ms`,
              }}
            />
            {dayjs(month).format('MMM').charAt(0)}
          </li>
        ))}
      </ol>

      <Say>
        They earned you{' '}
        <span className="text-white">{count(drops.points)}</span> drop{' '}
        {plural(drops.points, 'point')}.{' '}
        {bestDay.count > 1 && (
          <>
            Your best day was {dayjs(bestDay.date).format('MMMM Do')}, with{' '}
            <span className="text-white">{count(bestDay.count)}</span> drops.{' '}
          </>
        )}
        <ClanRank rank={rank} by="drop points" />
      </Say>
    </Scene>
  );
}
