import { Link } from 'react-router';
import { LocalDate } from '~/components/LocalDate';
import { wikiItemIconUrl } from '~/utils/osrs-item';
import { formatCount as count, plural } from '~/utils/stats-format';
import type {
  IWrappedClan,
  IWrappedMember,
  IWrappedRank,
} from '~/utils/wrapped.server';
import { Ghost, Tiles } from './backdrops';
import {
  Figure,
  wayOutClass,
  isHighRank,
  placeClass,
  Say,
  Tally,
} from './parts';
import { Scene, type ISceneNav } from './Stage';

const LOG_ICON = wikiItemIconUrl('Collection log');

/** The newest slots named under the shelf: what the stage's height holds beside it. */
const NEWEST = 3;
const SHELF_CELLS = 34 * 5;
const SHELF_STARTS_MS = 300;
const SHELF_MS = 1400;

/**
 * The log as a shelf of cells, each standing for the same number of slots: dim where it was
 * filled before the year, bright where the year filled it, lit one at a time. A log with no
 * dates lights every filled cell alike.
 */
function Shelf({
  slots,
  of,
  gained,
}: {
  slots: number;
  of: number;
  gained: number;
}) {
  const filled = Math.round((slots / of) * SHELF_CELLS);
  const thisYear =
    gained > 0
      ? Math.min(filled, Math.max(1, Math.round((gained / of) * SHELF_CELLS)))
      : 0;
  const lit = thisYear || filled;
  const firstLit = filled - lit;
  return (
    <div
      aria-hidden
      className="mx-auto grid w-full max-w-md grid-cols-[repeat(34,minmax(0,1fr))] gap-0.5"
    >
      {Array.from({ length: SHELF_CELLS }, (_, cell) => (
        <span
          key={cell}
          className={`aspect-square ${cell < firstLit ? 'bg-white/40' : 'bg-white/15'}`}
        >
          {cell >= firstLit && cell < filled && (
            <span
              className={`block h-full animate-appear motion-reduce:animate-none ${thisYear ? 'bg-sanguine-bright' : 'bg-white/40'}`}
              style={{
                animationDelay: `${SHELF_STARTS_MS + Math.round(((cell - firstLit) * SHELF_MS) / lit)}ms`,
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
}

interface ICollectionLogSceneProps {
  nav: ISceneNav;
  /** Absent for a member none of whose accounts syncs a log. */
  log?: NonNullable<IWrappedMember['collectionLog']>;
  clan: NonNullable<IWrappedClan['collectionLog']>;
  rank?: IWrappedRank;
}

/**
 * The collection log: the slots filled this year where the account's log is dated, over the
 * newest of them, or else just where the log stands. Temple's dates often put many slots on one
 * day (it seems to date a slot when the account next synced), so they count a year but are
 * not printed beside an item. Most members sync no log, so one of them is told how instead of
 * being skipped.
 */
export function CollectionLogScene({
  nav,
  log,
  clan,
  rank,
}: ICollectionLogSceneProps) {
  if (!log) {
    return (
      <Scene
        nav={nav}
        backdrop={<Tiles src={LOG_ICON} className="opacity-15" />}
      >
        <Figure caption={`of ${count(clan.of)} collection log slots filled`}>
          ?
        </Figure>
        <Shelf slots={0} of={clan.of} gained={0} />
        <Say>
          Want your log in next year&apos;s Wrapped?{' '}
          <span className="text-white">{count(clan.members)}</span>{' '}
          {plural(clan.members, 'member')}{' '}
          {clan.members === 1 ? 'syncs' : 'sync'} theirs. Install the{' '}
          <span className="text-white">TempleOSRS</span> plugin from the Plugin
          Hub, open your collection log in game and press the sync button at its
          top right.
        </Say>
        <Link to="/collection-log" className={`mx-auto ${wayOutClass}`}>
          See the clan&apos;s collection log
        </Link>
      </Scene>
    );
  }
  const gained = log.gained ?? 0;
  const high = rank !== undefined && isHighRank(rank);
  const standing = (
    <>
      <span className="text-white">{count(log.slots)}</span> of {count(log.of)}
    </>
  );
  return (
    <Scene
      nav={nav}
      backdrop={
        log.latest[0] ? (
          <Ghost src={log.latest[0].icon} />
        ) : (
          <Tiles src={LOG_ICON} className="opacity-15" />
        )
      }
    >
      {gained > 0 ? (
        <Figure
          caption={
            <>
              collection log {plural(gained, 'slot')} filled{' '}
              {log.since ? (
                <>
                  since you began syncing in{' '}
                  <LocalDate date={log.since} format="MMMM" />
                </>
              ) : (
                'this year'
              )}
            </>
          }
        >
          <Tally value={gained} />
        </Figure>
      ) : (
        <Figure caption={`of ${count(log.of)} collection log slots filled`}>
          <Tally value={log.slots} />
        </Figure>
      )}
      {log.of > 0 && <Shelf slots={log.slots} of={log.of} gained={gained} />}
      {log.latest.length > 0 && (
        <ul className="mx-auto w-full max-w-lg text-lg">
          {log.latest.slice(0, NEWEST).map((item, index) => (
            <li
              key={item.itemId}
              className="flex animate-appear items-center gap-3 py-1 motion-reduce:animate-none"
              style={{ animationDelay: `${400 + index * 180}ms` }}
            >
              <img
                src={item.icon}
                alt=""
                className="h-8 w-8 shrink-0 object-contain"
              />
              <span className="min-w-0 flex-1 truncate text-gray-200">
                {item.name}
              </span>
            </li>
          ))}
        </ul>
      )}
      {(gained > 0 || high) && (
        <Say>
          {gained > 0 && <>Your log now stands at {standing}. </>}
          {rank && high && (
            <>
              That is{' '}
              <span className={placeClass(rank.rank)}>
                rank {count(rank.rank)}
              </span>{' '}
              of the {count(rank.of)} members who sync a log.
            </>
          )}
        </Say>
      )}
    </Scene>
  );
}
