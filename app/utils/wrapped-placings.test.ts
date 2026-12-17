import { describe, expect, it } from 'vitest';
import { placingsOf } from './wrapped-placings';

const at = '2026-06-11T17:05:00.000Z';

describe('placingsOf', () => {
  it('keeps the top three of every kind, best first and then newest', () => {
    expect(
      placingsOf({
        competitions: {
          placements: [
            { title: 'Boss of the Week: Zulrah', placement: 3, points: 10, at },
            { title: 'Boss of the Week: Nex', placement: 37, points: 3, at },
            // Paid for taking part, with no place
            { title: 'Maggot King Release', placement: null, points: 3, at },
          ],
        },
        entered: {
          count: 9,
          podium: [
            {
              title: 'Sanguine August EHB',
              metric: 'ehb',
              place: 1,
              of: 161,
              endsAt: '2026-09-01T03:59:00.000Z',
            },
          ],
        },
        bounties: [
          {
            boss: 'Sol Heredit',
            placement: 2,
            itemName: '',
            clanPoints: 5,
            at,
          },
          { boss: 'Zulrah', placement: 4, itemName: '', clanPoints: 5, at },
        ],
        clanFirsts: [{ title: 'Clan First: Orion', placement: 5, at }],
      }),
    ).toEqual([
      {
        label: 'Sanguine August EHB',
        placement: 1,
        of: 161,
        at: '2026-09-01T03:59:00.000Z',
      },
      { label: 'Sol Heredit bounty', placement: 2, at },
      { label: 'Boss of the Week: Zulrah', placement: 3, at },
    ]);
  });

  it('is empty for a member with nothing on a podium', () => {
    expect(placingsOf({})).toEqual([]);
  });
});
