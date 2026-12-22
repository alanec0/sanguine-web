import { describe, expect, it, vi } from 'vitest';
import { EventsApiError } from '~/services/events-admin-service.server';
import { getMemberNameMap } from '~/services/member-names.server';
import { eventsApiFailure } from './event-admin.server';

vi.mock('~/services/member-names.server', () => ({
  getMemberNameMap: vi.fn(async () => ({ '900000000000000001': 'Clan Nick' })),
}));
vi.mock('~/services/sanguine-service.server', () => ({
  getUsersWithNicknames: vi.fn(),
}));

const REFUSAL = new EventsApiError(
  'Already on another: <@900000000000000001> (Reapers).',
  409,
);

const errorsOf = async (forStaff: boolean): Promise<string[]> =>
  (await eventsApiFailure(REFUSAL, 'addteam', forStaff)).data.errors;

describe('eventsApiFailure', () => {
  it('names a member in the message for staff', async () => {
    expect(await errorsOf(true)).toEqual([
      'Already on another: Clan Nick (Reapers).',
    ]);
  });

  it("looks nobody up among the clan's members for anyone else", async () => {
    vi.mocked(getMemberNameMap).mockClear();
    expect(await errorsOf(false)).toEqual([
      'Already on another: member 900000000000000001 (Reapers).',
    ]);
    expect(getMemberNameMap).not.toHaveBeenCalled();
  });
});
