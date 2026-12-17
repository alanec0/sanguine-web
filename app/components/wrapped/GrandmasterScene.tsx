import { LocalDate } from '~/components/LocalDate';
import { fetchRankImage } from '~/utils/clan-ranks';
import { formatCount as count, plural } from '~/utils/stats-format';
import { Say, slamClass, spriteClass } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IGrandmasterSceneProps {
  nav: ISceneNav;
  /** When the member took the rank. */
  since: string;
  /** How many other members took it this year. */
  others: number;
}

/** The band is drawn across first (`bar-fill`), and the icon lands on it. */
const BAND_MS = 900;

/** The clan's Grandmaster rank, taken this year: its icon on a band of the gold it is worth. */
export function GrandmasterScene({
  nav,
  since,
  others,
}: IGrandmasterSceneProps) {
  return (
    <Scene nav={nav}>
      <div className="relative -mx-4 py-4 sm:-mx-10">
        <div className="absolute inset-0 origin-left animate-bar-fill bg-osrs-gold motion-reduce:animate-none" />
        <img
          src={fetchRankImage('wrath')}
          alt=""
          className={`relative mx-auto h-28 w-28 ${spriteClass} ${slamClass}`}
          style={{ animationDelay: `${BAND_MS}ms` }}
        />
      </div>
      <div className="text-center">
        <p className="text-5xl leading-tight text-osrs-gold sm:text-6xl">
          Grandmaster
        </p>
        <p className="mt-3 text-xl text-white/60 sm:text-2xl">
          combat achievements
        </p>
      </div>
      <Say>
        You took the clan&apos;s Grandmaster rank in{' '}
        <span className="text-white">
          <LocalDate date={since} format="MMMM" />
        </span>
        .{' '}
        {others > 0 && (
          <>
            <span className="text-white">{count(others)}</span> other{' '}
            {plural(others, 'member')} took it this year.
          </>
        )}
      </Say>
    </Scene>
  );
}
