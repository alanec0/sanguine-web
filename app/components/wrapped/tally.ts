import { createContext, useContext, useEffect, useState } from 'react';

/** Whether the scene a component sits in is the one on screen. */
export const PlayingContext = createContext(false);

const prefersReducedMotion = () =>
  typeof window === 'undefined' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const TALLY_MS = 1400;

/**
 * How far along a run of `ms` is, from 0 to 1, each time its scene comes on screen, after
 * `delay`. It is 1, the finished state, wherever nothing can run it: on the server, without
 * script, and for a visitor who asked for less motion.
 */
export const useProgress = (ms: number, delay = 0): number => {
  const playing = useContext(PlayingContext);
  const [run, setRun] = useState({ playing: false, progress: 1 });
  // Reset while rendering, so the finished state is never painted ahead of its own run.
  if (run.playing !== playing) {
    const runs = playing && !prefersReducedMotion();
    setRun({ playing, progress: runs ? 0 : 1 });
  }

  useEffect(() => {
    if (!playing || prefersReducedMotion()) return;
    const startsAt = performance.now() + delay;
    const frame = { id: 0 };
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startsAt) / ms));
      setRun(was =>
        was.progress === progress ? was : { playing: true, progress },
      );
      if (progress < 1) frame.id = requestAnimationFrame(tick);
    };
    frame.id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.id);
  }, [playing, ms, delay]);

  return run.progress;
};

/** A number that counts up to `value`, fast and then slowing, each time its scene comes on screen. */
export const useTally = (value: number, from = 0): number =>
  Math.round(from + (value - from) * (1 - (1 - useProgress(TALLY_MS)) ** 3));
