import type { IWrappedYear } from '~/data/wrapped';
import { loadWrappedInputs } from '~/services/wrapped-inputs.server';
import {
  buildWrapped,
  yearWindow,
  type IWrapped,
  type IWrappedMember,
} from '~/utils/wrapped.server';

// MOCK_MODE stand-in for the stored Wrapped: the real aggregator run once over the fixtures.
// MOCK_WRAPPED_HIDDEN=1 leaves the year unpublished (every mock visitor is staff and still sees it).

const window = yearWindow(2026);
const published = process.env.MOCK_WRAPPED_HIDDEN !== '1';

let compiled: Promise<IWrapped> | undefined;
const compile = (): Promise<IWrapped> =>
  (compiled ??= loadWrappedInputs(window, window.to).then(buildWrapped));

export const getWrappedYears = async () => [{ year: window.year, published }];

export const getWrappedYear = async (
  year: number,
): Promise<IWrappedYear | null> =>
  year === window.year
    ? {
        ...window,
        generatedAt: window.to,
        published,
        clan: (await compile()).clan,
      }
    : null;

export const getWrappedMember = async (
  year: number,
  discordId: string,
): Promise<IWrappedMember | null> =>
  (year === window.year &&
    (await compile()).members.find(m => m.discordId === discordId)) ||
  null;

// Share cards are drawn by the compile script, which mock mode never runs
export const getWrappedCard = async (): Promise<Uint8Array | null> => null;

export const getPublishedWrappedYearFor = async (
  discordId: string,
): Promise<number | null> =>
  published && (await getWrappedMember(window.year, discordId))
    ? window.year
    : null;

export const getWrappedRoster = async (year: number): Promise<string[]> =>
  year === window.year ? (await compile()).members.map(m => m.discordId) : [];
