import type { Config } from 'tailwindcss';

const BLOOD = '#4E0200';

/** One 2x2 dither tile of the blood red, as a background image; `cells` are the lit pixels. */
const dither = (...cells: [number, number][]) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='2' height='2' shape-rendering='crispEdges'>${cells
      .map(
        ([x, y]) =>
          `<rect x='${x}' y='${y}' width='1' height='1' fill='${BLOOD}'/>`,
      )
      .join('')}</svg>`,
  )}")`;

const DITHER_25 = dither([0, 0]);
const DITHER_50 = dither([0, 0], [1, 1]);
const DITHER_75 = dither([0, 0], [1, 1], [1, 0]);

export default {
  content: ['./app/**/*.{js,jsx,ts,tsx}'],
  theme: {
    fontFamily: {
      runescape: ['runescape', 'sans-serif'],
    },
    extend: {
      colors: {
        'sanguine-red': '#BB2C23',
        // Brighter red for text/hover accents where the base red is too dark to read.
        'sanguine-bright': '#E2564A',
        // The muted orange OSRS uses for interface labels; table chrome, not content.
        'osrs-orange': '#C98A45',
        // In-game gold for clan point values.
        'osrs-gold': '#D9A13C',
        // Sanguine Wrapped. Stone, parchment and ink are the welcome screen's alone.
        'wrapped-blood': BLOOD, // the deep red field, and the welcome screen's button
        'wrapped-blood-edge': '#8C2A22',
        'wrapped-stone': '#1F1616',
        'wrapped-stone-edge': '#5A2620',
        'wrapped-parchment': '#D6BD84',
        'wrapped-ink': '#7C1A0D',
      },
      // Sanguine Wrapped's blood thins out in pixels, never in a gradient.
      backgroundImage: {
        'dither-25': DITHER_25,
        'dither-50': DITHER_50,
        'dither-75': DITHER_75,
      },
      // Sanguine Wrapped's motion is stepped, not eased, but for the loot's items fading in and
      // the coins and pets falling. The steps are `jump-none`, and a held keyframe is repeated
      // before the end, because a delayed animation can finish a hair short of 1 and
      // `steps(n, end)` would then rest one step from where it should.
      keyframes: {
        // A scene's curtain of blood coming off it, in the ways scenes take in turn: lifted,
        // drained, parted to either side, drawn up in bands (shut), or thinned out through the
        // dither (dissolve). The rem is the curtain's dithered edge.
        wipe: { '100%': { transform: 'translateY(calc(-100% - 1rem))' } },
        'wipe-down': { '100%': { transform: 'translateY(calc(100% + 1rem))' } },
        'wipe-left': {
          '100%': { transform: 'translateX(calc(-100% - 1rem))' },
        },
        'wipe-right': {
          '100%': { transform: 'translateX(calc(100% + 1rem))' },
        },
        shut: { '100%': { transform: 'scaleY(0)' } },
        dissolve: {
          '0%': { backgroundColor: BLOOD },
          '25%': { backgroundColor: 'transparent', backgroundImage: DITHER_75 },
          '50%': { backgroundColor: 'transparent', backgroundImage: DITHER_50 },
          '75%': { backgroundColor: 'transparent', backgroundImage: DITHER_25 },
          '100%': { backgroundColor: 'transparent', backgroundImage: 'none' },
        },
        // Filling from the floor up.
        // Both ends are named: an inset cannot be stepped towards no clip at all, it only flips.
        rise: {
          '0%': { clipPath: 'inset(100% 0 0 0)' },
          '100%': { clipPath: 'inset(0)' },
        },
        drip: { '0%': { transform: 'scaleY(0)' } },
        // Not there, then there: give it an animation-delay.
        appear: { '0%': { visibility: 'hidden' } },
        blink: {
          '0%, 40%, 80%': { visibility: 'hidden' },
          '20%, 60%, 90%, 100%': { visibility: 'visible' },
        },
        fade: { '0%': { opacity: '0' } },
        // The biggest drop: it falls faster and faster onto a line of blood and lands with a
        // squash (fall), the line bursts open under it with one white frame (burst), and
        // droplets are thrown from the landing (spray; --dx and --dy are where one peaks).
        // The three share one clock, and each frame holds until the next.
        fall: {
          '0%': { transform: 'translateY(-170%)' },
          '14%': { transform: 'translateY(-150%)' },
          '28%': { transform: 'translateY(-115%)' },
          '42%': { transform: 'translateY(-70%)' },
          '54%': { transform: 'translateY(-25%)' },
          '64%': { transform: 'translateY(5%) scale(1.2, 0.75)' },
          '76%': { transform: 'translateY(-6%) scale(0.94, 1.08)' },
          '88%, 100%': { transform: 'none' },
        },
        burst: {
          '0%, 54%': { transform: 'scaleY(0.04)' },
          '64%': { transform: 'scaleY(1.6)', backgroundColor: '#fff' },
          // The colour is named again so the white is one frame, not the rest of the run
          '76%': { transform: 'scaleY(1.2)', backgroundColor: BLOOD },
          '88%, 100%': { transform: 'scaleY(1)' },
        },
        spray: {
          '0%, 54%': { visibility: 'hidden', transform: 'translate(0, 0)' },
          '64%': {
            visibility: 'visible',
            transform:
              'translate(calc(var(--dx) * 0.5), calc(var(--dy) * 0.7))',
          },
          '76%': { transform: 'translate(calc(var(--dx) * 0.8), var(--dy))' },
          '88%': {
            transform: 'translate(var(--dx), calc(var(--dy) * 0.4))',
          },
          '96%, 100%': {
            visibility: 'hidden',
            transform: 'translate(calc(var(--dx) * 1.1), 0)',
          },
        },
        // The coin hoard: a coin falls the height of the scene, which its layer measures, onto
        // the place it keeps, and hops once. Eased, and a transform alone, which a browser runs
        // off the main thread for a few hundred coins at once.
        land: {
          '0%': {
            transform: 'translateY(-100cqh)',
            animationTimingFunction: 'cubic-bezier(0.5, 0, 1, 1)',
          },
          '82%': { transform: 'none', animationTimingFunction: 'ease-out' },
          '91%': {
            transform: 'translateY(-3px)',
            animationTimingFunction: 'ease-in',
          },
          '100%': { transform: 'none' },
        },
        // A pet arriving: a short drop onto its place and one hop, eased like the coins.
        // Opacity hides it until its turn; visibility would put the run on the main thread.
        'drop-in': {
          '0%': {
            opacity: '0',
            transform: 'translateY(-56px)',
            animationTimingFunction: 'cubic-bezier(0.5, 0, 1, 1)',
          },
          '15%': { opacity: '1' },
          '65%': { transform: 'none', animationTimingFunction: 'ease-out' },
          '82%': {
            transform: 'translateY(-8px)',
            animationTimingFunction: 'ease-in',
          },
          '100%': { transform: 'none' },
        },
        // A strip of pictures run past a window; --reel-end is where it stops.
        reel: { '100%': { transform: 'translateY(var(--reel-end))' } },
        'slide-in': { '0%': { transform: 'translateX(60%)' } },
        slam: {
          '0%': { transform: 'scale(2.5)', opacity: '0' },
          '1%': { opacity: '1' },
          '100%': { transform: 'scale(1)' },
        },
        'bar-fill': { '0%': { transform: 'scaleX(0)' } },
        'bar-rise': { '0%': { transform: 'scaleY(0)' } },
      },
      animation: {
        wipe: 'wipe 0.35s steps(8, jump-none) both',
        'wipe-down': 'wipe-down 0.35s steps(8, jump-none) both',
        'wipe-left': 'wipe-left 0.35s steps(8, jump-none) both',
        'wipe-right': 'wipe-right 0.35s steps(8, jump-none) both',
        shut: 'shut 0.3s steps(6, jump-none) both',
        dissolve: 'dissolve 0.4s steps(1, end) both',
        rise: 'rise 0.7s steps(10, jump-none) both',
        drip: 'drip 0.8s steps(6, jump-none) both',
        appear: 'appear 1ms linear both',
        blink: 'blink 0.8s steps(1, end) both',
        fade: 'fade 0.45s ease-out both',
        fall: 'fall 0.9s steps(1, end) 0.3s both',
        burst: 'burst 0.9s steps(1, end) 0.3s both',
        spray: 'spray 0.9s steps(1, end) 0.3s both',
        land: 'land 0.65s both',
        'drop-in': 'drop-in 0.5s both',
        reel: 'reel 1.4s both',
        'slide-in': 'slide-in 0.4s steps(5, jump-none) both',
        slam: 'slam 0.25s steps(5, jump-none) both',
        'bar-fill': 'bar-fill 0.9s steps(18, jump-none) both',
        'bar-rise': 'bar-rise 0.9s steps(12, jump-none) both',
      },
    },
  },
  plugins: [],
} satisfies Config;
