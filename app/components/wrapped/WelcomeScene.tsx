import type { ReactNode } from 'react';
import { fetchRankImage, rankLabel } from '~/utils/clan-ranks';
import { formatCount as count, listOf, plural } from '~/utils/stats-format';
import type { IWrappedMember } from '~/utils/wrapped.server';
import { COINS_SRC, spriteClass } from './parts';
import { Scene, type ISceneNav } from './Stage';

const frameClass = 'border-2 border-wrapped-stone-edge';
const scrollClass = 'bg-wrapped-parchment text-center text-black';
const wayClass =
  'flex items-center justify-center border-2 border-wrapped-blood-edge bg-wrapped-blood px-3 py-4 text-center text-xl uppercase text-white [text-shadow:1px_1px_0_#000] hover:bg-sanguine-red';
const newsClass = `flex items-center gap-2 bg-wrapped-stone px-2 py-3 sm:gap-3 sm:px-3 text-lg leading-tight text-osrs-orange ${frameClass}`;

interface INews {
  imageSrc: string;
  text: ReactNode;
}

interface IWelcomeProps {
  nav: ISceneNav;
  year: number;
  greeting: ReactNode;
  /** The two tiles beside the way on. */
  news?: [INews, INews];
  /** What the way on says. */
  play?: string;
  /** A second way, as large as the way on, in place of the tiles. */
  door?: { href: string; label: string };
  teaser: string;
}

/**
 * The door in, and the story's one scene borrowed whole from the game: the welcome screen a
 * player meets on logging in.
 */
function Welcome({
  nav,
  year,
  greeting,
  news,
  play = 'Click here to play',
  door,
  teaser,
}: IWelcomeProps) {
  const [left, right] = (news ?? []).map(({ imageSrc, text }, index) => (
    <div key={index} className={newsClass}>
      <img
        src={imageSrc}
        alt=""
        className={`h-9 w-9 shrink-0 ${spriteClass}`}
      />
      <p>{text}</p>
    </div>
  ));

  return (
    <Scene nav={nav} ownWayOn>
      <div className={`px-3 py-2 sm:mx-16 ${scrollClass}`}>
        <h1 className="text-xl sm:text-2xl">
          Welcome to Sanguine Wrapped {year}
        </h1>
        <p className="text-lg">{greeting}</p>
      </div>

      <img
        src="/SanguinePersonalBanner.png"
        alt="Sanguine"
        width={600}
        height={240}
        className={`h-auto w-full ${frameClass}`}
      />

      <div className={`grid grid-cols-2 gap-3 ${news ? 'sm:grid-cols-3' : ''}`}>
        {left}
        <a
          href={`#${nav.next}`}
          data-continue
          className={`${wayClass} ${news ? 'order-last col-span-2 sm:order-none sm:col-span-1' : ''}`}
        >
          {play}
        </a>
        {right}
        {door && (
          <a href={door.href} className={wayClass}>
            {door.label}
          </a>
        )}
      </div>

      <p className={`px-4 py-3 text-lg leading-snug ${scrollClass}`}>
        {teaser}
      </p>
    </Scene>
  );
}

interface IWelcomeSceneProps {
  nav: ISceneNav;
  year: number;
  name: string;
  /** Whole days since the member joined, when the date they joined is known. */
  daysInClan: number | null;
  capeRank: IWrappedMember['capeRank'];
  /** The rank they hold when it is not their points rank. */
  heldRank?: string;
  /** The accounts the year is added up over, when there is more than one. */
  accounts?: string[];
}

/** A member's welcome: when they joined, the rank they hold and their drop points. */
export function WelcomeScene({
  nav,
  year,
  name,
  daysInClan,
  capeRank,
  heldRank,
  accounts,
}: IWelcomeSceneProps) {
  const earned = capeRank.pointsEnd - capeRank.pointsStart;

  return (
    <Welcome
      nav={nav}
      year={year}
      greeting={
        <>
          <span className="text-wrapped-ink">{name}</span>
          {daysInClan === null
            ? ', this was your year in the clan.'
            : `, you joined the clan ${count(daysInClan)} ${plural(daysInClan, 'day')} ago.`}
        </>
      }
      news={[
        {
          imageSrc: fetchRankImage(heldRank ?? capeRank.end),
          text: heldRank ? (
            <>
              You hold the rank of{' '}
              <span className="capitalize text-white">
                {rankLabel(heldRank)}
              </span>
              , and{' '}
              <span className="capitalize text-white">
                {rankLabel(capeRank.end)}
              </span>{' '}
              by drop points.
            </>
          ) : (
            <>
              You hold the rank of{' '}
              <span className="capitalize text-white">
                {rankLabel(capeRank.end)}
              </span>
              .
            </>
          ),
        },
        {
          imageSrc: COINS_SRC,
          text: (
            <>
              You have{' '}
              <span className="text-white">{count(capeRank.pointsEnd)}</span>{' '}
              drop {plural(capeRank.pointsEnd, 'point')}
              {earned > 0 && (
                <>
                  , <span className="text-white">{count(earned)}</span> from
                  this year
                </>
              )}
              .
            </>
          ),
        },
      ]}
      teaser={
        accounts
          ? `Here is your ${year} in Sanguine, across your ${accounts.length} accounts: ${listOf(accounts)}.`
          : `Here is your ${year} in Sanguine.`
      }
    />
  );
}

interface IClanWelcomeSceneProps {
  nav: ISceneNav;
  year: number;
  members: number;
  /** The scene that finds a member's own year. */
  finderId: string;
}

/** The clan's welcome: how many members the year is told for, and the way to one's own. */
export function ClanWelcomeScene({
  nav,
  year,
  members,
  finderId,
}: IClanWelcomeSceneProps) {
  return (
    <Welcome
      nav={nav}
      year={year}
      greeting={
        <>
          The year of the whole clan, all {count(members)} members of{' '}
          <span className="text-wrapped-ink">Sanguine</span> together.
        </>
      }
      play="See the clan's year"
      door={{ href: `#${finderId}`, label: 'Find your year' }}
      teaser={`Here is Sanguine's ${year}.`}
    />
  );
}
