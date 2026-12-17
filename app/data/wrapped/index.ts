import type { Prisma } from '@prisma/client';
import { prisma } from '~/utils/db.server';
import type {
  IWrapped,
  IWrappedClan,
  IWrappedMember,
  IWrappedWindow,
} from '~/utils/wrapped.server';

// Sanguine Wrapped documents: the only collections this site writes. One per year (the clan's
// totals and whether the year is public) and one per member, compiled by `wrapped:build`.

export interface IWrappedYear extends IWrappedWindow {
  /** When it was last compiled: the version of everything stored for the year. */
  generatedAt: string;
  published: boolean;
  clan: IWrappedClan;
}

/** Every compiled year and whether it is public yet. */
export const getWrappedYears = async (): Promise<
  Pick<IWrappedYear, 'year' | 'published'>[]
> => {
  const rows = await prisma.wrappedYears.findMany({
    select: { id: true, published: true },
  });
  return rows.map(row => ({ year: Number(row.id), published: row.published }));
};

export const getWrappedYear = async (
  year: number,
): Promise<IWrappedYear | null> => {
  const row = await prisma.wrappedYears.findUnique({
    where: { id: String(year) },
  });
  return (
    row && {
      year,
      from: row.from,
      to: row.to,
      generatedAt: row.generatedAt,
      published: row.published,
      clan: row.payload as unknown as IWrappedClan,
    }
  );
};

export const getWrappedMember = async (
  year: number,
  discordId: string,
): Promise<IWrappedMember | null> => {
  const row = await prisma.wrappedMembers.findUnique({
    where: { id: `${year}:${discordId}` },
    select: { payload: true },
  });
  return row && (row.payload as unknown as IWrappedMember);
};

/** A member's share card, as PNG bytes. */
export const getWrappedCard = async (
  year: number,
  discordId: string,
): Promise<Uint8Array | null> => {
  const row = await prisma.wrappedMembers.findUnique({
    where: { id: `${year}:${discordId}` },
    select: { card: true },
  });
  return row?.card ?? null;
};

/** The members a year was compiled for. Answered from the ids alone, so no card is read. */
export const getWrappedRoster = async (year: number): Promise<string[]> => {
  const prefix = `${year}:`;
  const rows = await prisma.wrappedMembers.findMany({
    where: { id: { startsWith: prefix } },
    select: { id: true },
  });
  return rows.map(row => row.id.slice(prefix.length));
};

/** The newest public year a member has a Wrapped in, for the link on their profile. */
export const getPublishedWrappedYearFor = async (
  discordId: string,
): Promise<number | null> => {
  const [newest] = (await getWrappedYears())
    .filter(({ published }) => published)
    .map(({ year }) => year)
    .sort((a, b) => b - a);
  const row =
    newest === undefined
      ? null
      : await prisma.wrappedMembers.findUnique({
          where: { id: `${newest}:${discordId}` },
          select: { year: true },
        });
  return row?.year ?? null;
};

const toJson = (payload: object) => payload as Prisma.InputJsonObject;

/**
 * Stores a compiled year: the clan's document and every member's given, each with its share
 * card, in one transaction. Compiling again replaces them and leaves the year as public or as
 * hidden as it was.
 */
export const saveWrapped = (
  { year, from, to }: IWrappedWindow,
  { clan, members }: IWrapped,
  generatedAt: string,
  cards: ReadonlyMap<string, Buffer>,
) =>
  prisma.$transaction([
    prisma.wrappedYears.upsert({
      where: { id: String(year) },
      create: {
        id: String(year),
        from,
        to,
        generatedAt,
        published: false,
        payload: toJson(clan),
      },
      update: { from, to, generatedAt, payload: toJson(clan) },
    }),
    ...members.map(member => {
      const id = `${year}:${member.discordId}`;
      const payload = toJson(member);
      const card = cards.get(member.discordId) ?? null;
      return prisma.wrappedMembers.upsert({
        where: { id },
        create: {
          id,
          year,
          discordId: member.discordId,
          generatedAt,
          payload,
          card,
        },
        update: { generatedAt, payload, card },
      });
    }),
  ]);

/** Opens a compiled year to the public, or hides it again. */
export const setWrappedPublished = (year: number, published: boolean) =>
  prisma.wrappedYears.update({
    where: { id: String(year) },
    data: { published },
  });
