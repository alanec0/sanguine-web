import type { CSSProperties, ReactNode } from 'react';
import { LocalDate } from '~/components/LocalDate';
import { formatCount as count } from '~/utils/stats-format';
import type { IWrappedDrop } from '~/utils/wrapped.server';
import { Say } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IBiggestSceneProps {
  nav: ISceneNav;
  drop: IWrappedDrop;
  /** On the clan's story: who it went to, in place of the member's own sentence. */
  children?: ReactNode;
}

/** Where each droplet thrown by the landing peaks, in pixels from the middle of the band. */
const SPRAY = [
  [-150, -64],
  [-96, -112],
  [-44, -58],
  [52, -72],
  [100, -118],
  [156, -60],
];

/** The name and the price are there once it has landed. */
const LANDED = '1s';

/** The single most valuable drop of the year, dropped onto the scene. */
export function BiggestScene({ nav, drop, children }: IBiggestSceneProps) {
  return (
    <Scene nav={nav}>
      <div className="relative -mx-4 sm:-mx-10">
        <div className="absolute inset-x-0 top-1/2 h-28 -translate-y-1/2">
          <div className="h-full animate-burst bg-wrapped-blood motion-reduce:animate-none" />
        </div>
        {SPRAY.map(([dx, dy]) => (
          <span
            key={dx}
            className="absolute left-1/2 top-1/2 h-2 w-2 animate-spray bg-sanguine-red motion-reduce:hidden"
            style={{ '--dx': `${dx}px`, '--dy': `${dy}px` } as CSSProperties}
          />
        ))}
        <img
          src={drop.icon}
          alt=""
          className="relative mx-auto h-44 w-44 animate-fall object-contain motion-reduce:animate-none sm:h-48 sm:w-48"
        />
      </div>
      <div
        className="animate-appear text-center motion-reduce:animate-none"
        style={{ animationDelay: LANDED }}
      >
        <p className="text-4xl leading-tight text-white sm:text-5xl">
          {drop.name}
        </p>
        <p className="mt-2 text-2xl text-osrs-gold">{count(drop.gp)} coins</p>
      </div>
      <Say>
        {children ?? (
          <>
            Your biggest drop of the year
            {drop.bossName && (
              <>
                , from <span className="text-white">{drop.bossName}</span>
              </>
            )}{' '}
            on <LocalDate date={drop.at} format="MMMM Do" />.
          </>
        )}
      </Say>
    </Scene>
  );
}
