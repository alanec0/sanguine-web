import type { IWrappedMember } from '~/utils/wrapped.server';

// Kept apart from the aggregator, which the browser must not load: the podium scene runs this.

/** The places that count as a podium finish. */
export const PODIUM_PLACES = 3;

export interface IPlacing {
  label: string;
  placement: number;
  /** How many were in it, where that is known. */
  of?: number;
  at: string;
}

/**
 * A member's podium finishes, best first. The bot records a place for everyone it pays for
 * taking part, so only the top three count: by its own awards where it paid a competition, by
 * the Wise Old Man standings where it did not, then bounties and clan firsts.
 */
export const placingsOf = ({
  competitions,
  entered,
  bounties,
  clanFirsts,
}: Pick<
  IWrappedMember,
  'competitions' | 'entered' | 'bounties' | 'clanFirsts'
>): IPlacing[] =>
  [
    ...(competitions?.placements ?? []).map(({ title, placement, at }) => ({
      label: title,
      placement,
      at,
    })),
    ...(entered?.podium ?? []).map(({ title, place, of, endsAt }) => ({
      label: title,
      placement: place,
      of,
      at: endsAt,
    })),
    ...(bounties ?? []).map(({ boss, placement, at }) => ({
      label: `${boss} bounty`,
      placement,
      at,
    })),
    ...(clanFirsts ?? []).map(({ title, placement, at }) => ({
      label: title,
      placement,
      at,
    })),
  ]
    .filter(
      (placing): placing is IPlacing =>
        placing.placement !== null && placing.placement <= PODIUM_PLACES,
    )
    .sort((a, b) => a.placement - b.placement || b.at.localeCompare(a.at));
