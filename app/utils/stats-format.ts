import type dayjs from 'dayjs';

// Small formatters the event stats pages (tile race, bingo) share.

/** Reads a date on some clock: `useLocalDayjs()` gives the viewer's own. */
export type DayReader = (date: string) => dayjs.Dayjs;

/** "Dec 5" */
export const formatDate = (day: DayReader, iso: string | null): string =>
  iso ? day(iso).format('MMM D') : '';

/** "Dec 5 to Dec 14, 2026" */
export const formatDateRange = (
  day: DayReader,
  start: string,
  end: string,
): string => `${formatDate(day, start)} to ${day(end).format('MMM D, YYYY')}`;

export const plural = (count: number, noun: string): string =>
  `${noun}${count === 1 ? '' : 's'}`;
