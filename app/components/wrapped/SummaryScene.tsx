import { Link } from 'react-router';
import { formatCount as count } from '~/utils/stats-format';
import { proseLinkClass } from '~/utils/styles';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { wrappedRank, wrappedTotals } from '~/utils/wrapped-totals';
import { Tiles } from './backdrops';
import { Art, ShareButton, slamClass, spriteClass } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface ISummarySceneProps {
  nav: ISceneNav;
  year: number;
  name: string;
  member: IWrappedMember;
}

const linkClass = `py-2 ${proseLinkClass}`;
/** The rows are stamped on one at a time, and the rank last. */
const FIRST_ROW_MS = 400;
const ROW_MS = 320;

/** The year on one card: the scene to screenshot. */
export function SummaryScene({ nav, year, name, member }: ISummarySceneProps) {
  const rank = wrappedRank(member);
  const totals = wrappedTotals(member);

  return (
    <Scene nav={nav} backdrop={<Tiles />}>
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center gap-4 border-b-2 border-sanguine-red pb-3">
          {/* On the welcome screen's stone: the Grandmaster icon is black */}
          <img
            src={rank.icon}
            alt=""
            className={`h-16 w-16 border border-wrapped-stone-edge bg-wrapped-stone p-1 ${spriteClass} ${slamClass}`}
            style={{
              animationDelay: `${FIRST_ROW_MS + totals.length * ROW_MS}ms`,
            }}
          />
          <div className="min-w-0">
            <p className="truncate text-4xl leading-tight text-sanguine-bright">
              {name}
            </p>
            <p className="text-xl text-white/60">
              {rank.title}, {year} in Sanguine
            </p>
          </div>
        </div>
        {totals.length > 0 ? (
          <ul className="pt-3 text-2xl">
            {totals.map(({ value, label, gold, icon, sprite }, index) => {
              const style = {
                animationDelay: `${FIRST_ROW_MS + index * ROW_MS}ms`,
              };
              return (
                <li
                  key={label}
                  className="flex animate-appear items-center gap-3 py-0.5 motion-reduce:animate-none"
                  style={style}
                >
                  <span className="flex h-8 w-8 flex-none items-center justify-center">
                    {icon && (
                      <span className="flex" style={{ zoom: sprite }}>
                        <Art
                          src={icon}
                          className={
                            sprite
                              ? spriteClass
                              : 'max-h-8 max-w-8 object-contain'
                          }
                        />
                      </span>
                    )}
                  </span>
                  <span className="text-gray-300 first-letter:uppercase">
                    {label}
                  </span>
                  <span
                    className={`ml-auto origin-right ${gold ? 'text-osrs-gold' : 'text-white'} ${slamClass}`}
                    style={style}
                  >
                    {count(value)}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="pt-3 text-xl text-gray-400">
            Nothing interesting happens.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-lg">
          <ShareButton title={`${name}'s ${year} in Sanguine`} />
          <Link to={`/wrapped/${year}`} className={linkClass}>
            The clan&apos;s year
          </Link>
          <Link to={`/users/${member.discordId}`} className={linkClass}>
            Full profile
          </Link>
        </div>
      </div>
    </Scene>
  );
}
