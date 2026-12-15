import { describe, expect, it } from 'vitest';
import dayjs from './dayjs';
import { timeTicks } from './time-ticks';

const at = (iso: string) => Date.parse(iso);
const iso = (ticks: number[]) =>
  ticks.map(tick => new Date(tick).toISOString());

describe('timeTicks', () => {
  it('marks midnights across a bingo of several days', () => {
    const { ticks, format } = timeTicks(
      at('2026-12-14T18:40:00Z'),
      at('2026-12-20T09:00:00Z'),
      dayjs.utc,
    );

    expect(iso(ticks)).toEqual([
      '2026-12-15T00:00:00.000Z',
      '2026-12-16T00:00:00.000Z',
      '2026-12-17T00:00:00.000Z',
      '2026-12-18T00:00:00.000Z',
      '2026-12-19T00:00:00.000Z',
      '2026-12-20T00:00:00.000Z',
    ]);
    expect(format).toBe('MMM D');
  });

  it('marks round hours within a day, and names the day', () => {
    const { ticks, format } = timeTicks(
      at('2026-12-14T18:40:00Z'),
      at('2026-12-15T03:30:00Z'),
      dayjs.utc,
    );

    expect(iso(ticks)).toEqual([
      '2026-12-14T21:00:00.000Z',
      '2026-12-15T00:00:00.000Z',
      '2026-12-15T03:00:00.000Z',
    ]);
    expect(format).toBe('ddd h A');
  });

  it('keeps to a handful of marks however long the span', () => {
    const { ticks } = timeTicks(
      at('2026-08-10T00:00:00Z'),
      at('2026-12-14T00:00:00Z'),
      dayjs.utc,
    );

    expect(ticks.length).toBeGreaterThan(2);
    expect(ticks.length).toBeLessThanOrEqual(9);
  });
});
