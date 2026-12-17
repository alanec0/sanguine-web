import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ordinal } from '~/utils/bounty';
import { formatCount } from '~/utils/stats-format';
import { proseLinkClass } from '~/utils/styles';
import { Bars, Figure, Say, Tally, type IBar } from './parts';
import { Scene, type ISceneNav } from './Stage';

export interface ILeader {
  discordId: string;
  name: string;
  value: number;
  /** Their place on the whole board, which may name fewer members than it ranks. */
  place: number;
}

interface IClanSceneProps {
  nav: ISceneNav;
  year: number;
  value: number;
  /** What the number counts, said under it. */
  caption: string;
  /** For gp and clan points, which are gold wherever they appear. */
  gold?: boolean;
  format?: (value: number) => string;
  bars?: IBar[];
  /** The members with the most of it, each linking to their own year. */
  leaders?: ILeader[];
  backdrop?: ReactNode;
  floor?: number;
  children?: ReactNode;
}

/** One of the clan's totals for the year, over what it was made of or who led it. */
export function ClanScene({
  nav,
  year,
  value,
  caption,
  gold,
  format = formatCount,
  bars = [],
  leaders = [],
  backdrop,
  floor,
  children,
}: IClanSceneProps) {
  const valueClass = gold ? 'text-osrs-gold' : 'text-white';
  return (
    <Scene nav={nav} backdrop={backdrop} floor={floor}>
      <Figure caption={caption} className={valueClass}>
        <Tally value={value} format={format} />
      </Figure>
      {bars.length > 0 && <Bars bars={bars} />}
      {leaders.length > 0 && (
        <ol className="mx-auto w-full max-w-sm text-xl">
          {leaders.map(leader => (
            <li
              key={leader.discordId}
              className="flex items-baseline gap-3 py-1"
            >
              <span className="w-10 text-white/50">
                {ordinal(leader.place)}
              </span>
              <Link
                to={`/wrapped/${year}/${leader.discordId}`}
                className={`min-w-0 flex-1 truncate ${proseLinkClass}`}
              >
                {leader.name}
              </Link>
              <span className={valueClass}>{format(leader.value)}</span>
            </li>
          ))}
        </ol>
      )}
      {children && <Say>{children}</Say>}
    </Scene>
  );
}
