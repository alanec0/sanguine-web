import { Art } from './parts';
import { aboveNavClass } from './Stage';

const ditherClass = 'h-4 bg-[length:8px_8px]';

/** Blood standing in the bottom of the scene, thinning out in pixels at its surface. */
export function Pool({ className = 'h-1/4' }: { className?: string }) {
  return (
    <div
      className={`absolute inset-x-0 bottom-0 flex animate-rise flex-col motion-reduce:animate-none ${className}`}
    >
      <div className={`bg-dither-25 ${ditherClass}`} />
      <div className={`bg-dither-50 ${ditherClass}`} />
      <div className={`bg-dither-75 ${ditherClass}`} />
      <div className="flex-1 bg-wrapped-blood" />
    </div>
  );
}

/** A number from 0 to 15 for each place in a row: the same scatter on the server and here. */
const scatter = (index: number) =>
  (Math.imul(index + 7, 2654435761) >>> 20) % 16;

/** How many 8px cells each drip runs: mostly a ragged edge, now and then a long one. */
const DRIP_CELLS = [1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 5, 6, 9, 12];
const DRIPS = Array.from(
  { length: 96 },
  (_, index) => DRIP_CELLS[scatter(index)],
);

/** The stage's red rule running down into the scene. */
export function Drips() {
  return (
    <div className="absolute inset-x-0 top-0 flex items-start">
      {DRIPS.map((cells, index) => (
        <div
          key={index}
          className="w-2 shrink-0 origin-top animate-drip bg-sanguine-red motion-reduce:animate-none"
          style={{
            height: cells * 8,
            animationDuration: `${200 + cells * 110}ms`,
          }}
        />
      ))}
    </div>
  );
}

interface ITilesProps {
  src?: string;
  /** The side of one tile, in pixels. */
  size?: number;
  className?: string;
}

/** Shows every other tile of a grid, like the dark squares of a board. */
const everyOther = (size: number) => {
  const mask = {
    maskImage: 'repeating-conic-gradient(#000 0 25%, transparent 0 50%)',
    maskSize: `${size * 2}px ${size * 2}px`,
  };
  return {
    ...mask,
    WebkitMaskImage: mask.maskImage,
    WebkitMaskSize: mask.maskSize,
  };
};

/** One picture repeated across the scene, every other row set a tile over. */
export function Tiles({
  src = '/sanguine_icon_small.png',
  size = 56,
  className = 'opacity-[0.09]',
}: ITilesProps) {
  return (
    <div
      className={`absolute inset-0 [image-rendering:pixelated] ${className}`}
      style={{
        backgroundImage: `url(${src})`,
        backgroundSize: `${size}px ${size}px`,
        ...everyOther(size),
      }}
    />
  );
}

/** The game's coin at twice its size; a row of the hoard lies half over the row under it. */
const COIN = { width: 24, height: 16, lift: 8 };
const coinClass =
  'absolute h-4 w-6 bg-[url(/coin.png)] bg-contain [image-rendering:pixelated]';
/** When the first coins are let go, how long the hoard takes to gain a row, and a coin to land. */
const HOARD_STARTS_MS = 350;
const ROW_MS = 80;
const FALL_MS = 650;
/** Where the far slope steps into shade, as shares of the way out from the middle. */
const SHADE = [0.05, 0.4];

/** Rows of coins in the hoard, three more for every power of ten: a bigger year heaps higher. */
const hoardRows = (gp: number) =>
  Math.min(19, Math.max(2, Math.round((Math.log10(gp) - 4) * 3)));

/** How tall the hoard for that many coins stands: the `floor` its scene keeps clear. */
export const heapHeight = (gp: number) => (hoardRows(gp) + 1) * COIN.lift;

/**
 * Every coin of the hoard, the floor first. A row holds one coin fewer than the row under it,
 * give or take one, so the pile keeps a slope and a ragged edge; `out` is how many coins from
 * the middle one lies, and `step` the height the growing pile has reached when it lands.
 */
const hoardCoins = (gp: number) => {
  const rows = hoardRows(gp);
  const pile = Array.from({ length: rows }, (_, row) => {
    const across = Math.max(1, rows - row + (scatter(row) % 3) - 1);
    return Array.from({ length: across }, (_, at) => {
      const out = at - (across - 1) / 2;
      return { row, out, step: row + Math.ceil(Math.abs(out) * 2) };
    });
  }).flat();
  // Loose coins on the floor around it
  const loose = [-2.4, -1.1, 1.4, 3.1].map(past => ({
    row: 0,
    out: past + Math.sign(past) * (rows / 2),
    step: rows,
  }));
  return [...pile, ...loose];
};

/**
 * A hoard of the game's coins on the scene's floor. Every coin falls the height of the scene
 * onto the place it keeps, the middle of the floor first, so the pile grows as it would.
 */
export function Heap({ gp }: { gp: number }) {
  const rows = hoardRows(gp);
  const width = rows * COIN.width;
  const coins = hoardCoins(gp).map((coin, index) => ({
    ...coin,
    // A row is set a little to one side of the next
    left: (coin.out - 0.5) * COIN.width + ((scatter(coin.row + 5) % 3) - 1) * 4,
    bottom: coin.row * COIN.lift,
    lands: HOARD_STARTS_MS + coin.step * ROW_MS + scatter(index) * 5,
  }));
  const settled = Math.max(...coins.map(coin => coin.lands)) + FALL_MS;
  return (
    <div
      className={`absolute inset-x-0 top-0 [container-type:size] ${aboveNavClass}`}
    >
      {coins.map(({ left, bottom, lands }, index) => (
        <div
          key={index}
          className={`${coinClass} animate-land motion-reduce:animate-none`}
          style={{
            left: `calc(50% + ${left}px)`,
            bottom,
            animationDelay: `${lands}ms`,
            animationDuration: `${FALL_MS}ms`,
          }}
        />
      ))}
      {SHADE.map(from => (
        <div
          key={from}
          className="absolute bottom-0 right-0 bg-black/[0.12]"
          style={{
            left: `calc(50% + ${Math.round((width / 2) * from)}px)`,
            height: heapHeight(gp),
          }}
        />
      ))}
      {/* A glint on the top coin and on the end of every fourth row down, one side then the other */}
      {coins
        .filter(({ row }, index) => {
          const down = rows - 1 - row;
          const end = coins[index + (down % 8 ? -1 : 1)]?.row !== row;
          return row > 0 && down % 4 === 0 && end;
        })
        .map(({ left, bottom }) => (
          <span
            key={bottom}
            className="absolute h-1 w-1 animate-blink bg-white shadow-[4px_0_#fff,-4px_0_#fff,0_4px_#fff,0_-4px_#fff] motion-reduce:animate-none"
            style={{
              left: `calc(50% + ${left + 14}px)`,
              bottom: bottom + 8,
              animationDelay: `${settled + scatter(bottom) * 40}ms`,
            }}
          />
        ))}
    </div>
  );
}

interface IGhostProps {
  src: string;
  /** Where it sits and how large; it is meant to run off the scene's edge. */
  className?: string;
  /** How far back it stands. */
  dim?: string;
}

/** One piece of the scene's own art, large and dim behind it. */
export function Ghost({
  src,
  className = '-bottom-4 -right-20 h-80 w-80',
  dim = 'opacity-30',
}: IGhostProps) {
  return (
    <Art
      src={src}
      className={`absolute animate-slide-in object-contain motion-reduce:animate-none ${dim} ${className}`}
    />
  );
}
