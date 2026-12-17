import type { DayjsFactory } from './dayjs';

// Small formatters the event stats pages (tile race, bingo) share.

/** "Dec 5" */
export const formatDate = (day: DayjsFactory, iso: string | null): string =>
  iso ? day(iso).format('MMM D') : '';

/** "Dec 5 to Dec 14, 2026" */
export const formatDateRange = (
  day: DayjsFactory,
  start: string,
  end: string,
): string => `${formatDate(day, start)} to ${day(end).format('MMM D, YYYY')}`;

/** "1,234" */
export const formatCount = (value: number): string =>
  value.toLocaleString('en-US');

/** "A", "A and B", "A, B, and C". */
export const listOf = (names: string[]): string =>
  new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(
    names,
  );

export const plural = (count: number, noun: string): string =>
  `${noun}${count === 1 ? '' : 's'}`;
