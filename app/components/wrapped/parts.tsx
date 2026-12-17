import { useState, type ReactNode } from 'react';
import { WIKI_IMAGES } from '~/utils/osrs-item';
import { formatCount } from '~/utils/stats-format';
import type { IWrappedRank } from '~/utils/wrapped.server';
import { useTally } from './tally';

/** A sprite drawn large keeps its pixels square. */
export const spriteClass = 'object-contain [image-rendering:pixelated]';

export const COINS_SRC = `${WIKI_IMAGES}/Coins_10000.png`;

/** The motion an image or a name arrives with. */
export const slamClass = 'animate-slam motion-reduce:animate-none';

/** A picture whose address is a guess at a wiki file name: one that is not there leaves no gap. */
export function Art({
  src,
  alt = '',
  className,
}: {
  src: string;
  alt?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? null : (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
      // One that failed before the page woke up fires no event.
      ref={img => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
    />
  );
}

interface ITallyProps {
  value: number;
  from?: number;
  format?: (value: number) => string;
}

/** A count that runs up to its value when its scene comes on screen. */
export function Tally({ value, from, format = formatCount }: ITallyProps) {
  return <>{format(useTally(value, from))}</>;
}

interface IFigureProps {
  /** What the number counts, said under it. */
  caption: ReactNode;
  className?: string;
  children: ReactNode;
}

/** The scene's one number, as large as the stage allows. */
export function Figure({
  caption,
  className = 'text-white',
  children,
}: IFigureProps) {
  return (
    <div className="text-center">
      <p className={`text-7xl leading-none sm:text-9xl ${className}`}>
        {children}
      </p>
      <p className="mt-3 text-xl text-white/60 sm:text-2xl">{caption}</p>
    </div>
  );
}

/** The scene's sentence. */
export function Say({ children }: { children: ReactNode }) {
  return (
    <p className="mx-auto max-w-lg text-center text-xl leading-snug text-gray-300 sm:text-2xl">
      {children}
    </p>
  );
}

interface ITitleProps {
  className?: string;
  children: ReactNode;
}

/** A scene's name, where it has one in place of a number. */
export function Title({ className = '', children }: ITitleProps) {
  return (
    <h2 className={`text-5xl leading-tight text-sanguine-bright ${className}`}>
      {children}
    </h2>
  );
}

/** A way out of the story, or on through it. */
export const wayOutClass =
  'border-2 border-sanguine-red bg-black px-4 py-2 text-lg text-white hover:bg-sanguine-red';

/** The way from a scene into a channel of the clan's Discord. */
export function ChannelLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={`mx-auto ${wayOutClass}`}
    >
      {children}
    </a>
  );
}

/**
 * Hands the page's address (the story from its start, not the scene on screen) to the phone's
 * share sheet, or copies it where there is none.
 */
export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href.split('#')[0];
    if (navigator.share) {
      // Closing the sheet without sharing rejects, and is nothing to report
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    // No clipboard in some in-app browsers: the address bar still has it
    await navigator.clipboard?.writeText(url).then(
      () => setCopied(true),
      () => undefined,
    );
  };
  return (
    <button type="button" onClick={share} className={wayOutClass}>
      {copied ? 'Link copied' : 'Share'}
    </button>
  );
}

/** First place is gold, as a record is. */
export const placeClass = (place: number) =>
  place === 1 ? 'text-osrs-gold' : 'text-white';

/** A place worth telling someone about: the top half of its board. */
export const isHighRank = (rank: IWrappedRank) => rank.rank * 2 <= rank.of;

/** The board a place is on. A guest is on none: theirs is the place they would have. */
export const boardOf = (rank: IWrappedRank, by: string) =>
  rank.guest
    ? `for ${by} (if you were still in the clan)`
    : `in the clan for ${by}`;

/** Where the member stands in the clan on one board, when that is high; first place is gold. */
export function ClanRank({ rank, by }: { rank?: IWrappedRank; by: string }) {
  return rank && isHighRank(rank) ? (
    <>
      Rank{' '}
      <span className={placeClass(rank.rank)}>{formatCount(rank.rank)}</span> of{' '}
      {formatCount(rank.of)} {boardOf(rank, by)}.
    </>
  ) : null;
}

/** Skill icons are near black, so they sit on a red square that shows on either field. */
export const skillIconClass = `bg-sanguine-red/30 p-1 ${spriteClass}`;

export interface IBar {
  label: string;
  value: number;
  imageSrc?: string;
  imageClassName?: string;
}

/** More bars than this are drawn smaller: five is what the stage's height holds at full size. */
const MOST_FULL_BARS = 5;

/** A short ranked list, each row's red bar stepping out to its share of the longest. */
export function Bars({ bars }: { bars: IBar[] }) {
  const longest = Math.max(...bars.map(bar => bar.value));
  const dense = bars.length > MOST_FULL_BARS;
  return (
    <ul
      className={`mx-auto flex w-full max-w-lg flex-col ${dense ? 'gap-0.5 text-base' : 'gap-2 text-lg'}`}
    >
      {bars.map((bar, index) => (
        <li key={bar.label} className="flex items-center gap-3">
          {bar.imageSrc && (
            <Art
              src={bar.imageSrc}
              className={`shrink-0 object-contain ${dense ? 'h-7 w-7' : 'h-9 w-9'} ${bar.imageClassName ?? ''}`}
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-3">
              <span className="truncate text-gray-200">{bar.label}</span>
              <span className="text-white">{formatCount(bar.value)}</span>
            </div>
            <div className="h-2 bg-black/40">
              <div
                className="h-full origin-left animate-bar-fill bg-sanguine-red motion-reduce:animate-none"
                style={{
                  width: `${(bar.value / longest) * 100}%`,
                  animationDelay: `${index * 120}ms`,
                }}
              />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
