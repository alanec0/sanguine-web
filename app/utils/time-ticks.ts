import type dayjs from 'dayjs';

const HOUR_MS = 60 * 60 * 1000;
// Gaps a reader takes in at a glance: hours, half days, days, weeks
const STEP_HOURS = [1, 3, 6, 12, 24, 48, 168, 336, 720];
const MOST_TICKS = 8;

export interface ITimeTicks {
  ticks: number[];
  /** A dayjs format that says as much as the gap between ticks needs */
  format: string;
}

/**
 * Evenly spaced marks for a time axis, on round hours and midnights of whichever
 * clock `day` reads (the viewer's own, in a browser).
 */
export const timeTicks = (
  from: number,
  to: number,
  day: (date: number) => dayjs.Dayjs,
): ITimeTicks => {
  const hours =
    STEP_HOURS.find(step => (to - from) / (step * HOUR_MS) <= MOST_TICKS) ??
    STEP_HOURS[STEP_HOURS.length - 1];
  const midnight = day(from).startOf('day');
  const count = Math.ceil((to - midnight.valueOf()) / (hours * HOUR_MS)) + 1;
  return {
    ticks: Array.from({ length: count }, (_, i) =>
      // Whole days are added as days, so a clock change does not shift them
      (hours >= 24
        ? midnight.add((i * hours) / 24, 'day')
        : midnight.add(i * hours, 'hour')
      ).valueOf(),
    ).filter(at => at >= from && at <= to),
    format: hours >= 24 ? 'MMM D' : 'ddd h A',
  };
};
