import { useEffect, useRef } from 'react';
import { useRevalidator } from 'react-router';

/** How often a page that follows something live asks the server again */
export const LIVE_REFRESH_MS = 30_000;

/**
 * Re-runs the route's loaders on a timer while `active`, so a page left open
 * keeps up on its own. A tab out of view asks for nothing, and catches up as
 * soon as it is back in view if it missed a turn.
 */
export function useLiveRefresh(active: boolean, everyMs = LIVE_REFRESH_MS) {
  const revalidator = useRevalidator();
  const missed = useRef(false);
  useEffect(() => {
    if (!active) {
      return;
    }
    const refresh = () => {
      if (document.hidden) {
        missed.current = true;
      } else if (revalidator.state === 'idle') {
        missed.current = false;
        revalidator.revalidate();
      }
    };
    const catchUp = () => {
      if (missed.current) {
        refresh();
      }
    };
    // The revalidator changes when a refresh settles, which restarts the timer:
    // the next one is a full interval after the last, whatever caused it
    const timer = setInterval(refresh, everyMs);
    document.addEventListener('visibilitychange', catchUp);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', catchUp);
    };
  }, [active, everyMs, revalidator]);
}
