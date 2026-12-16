import type { ReactNode } from 'react';
import { Link, MetaFunction, useLoaderData } from 'react-router';
import { Container, Flex, Text } from '@radix-ui/themes';
import { LocalDate } from '~/components/LocalDate';
import { PageHeader } from '~/components/PageHeader';
import { SectionHeading } from '~/components/SectionHeading';
import { getBingo, getBingos } from '~/services/bingo-service.server';
import { bingoPath } from '~/utils/bingo-ref';
import { isOpenBingo } from '~/utils/bingo-view';
import { pageMeta } from '~/utils/seo';
import { proseLinkClass, zebraStripeClass } from '~/utils/styles';

export const meta: MetaFunction = ({ location }) =>
  pageMeta({
    title: 'Bingos',
    description: 'Every bingo, open and past, each with its own page.',
    pathname: location.pathname,
  });

/** Every bingo, Sanguine's own and the ones between clans, with its address. */
export async function loader() {
  const [bingos, home] = await Promise.all([
    getBingos().catch(() => []),
    getBingo().catch(() => null),
  ]);
  const rows = bingos.map(event => ({
    id: event.id,
    name: event.name,
    // Sanguine's own keeps /bingo, the address that carries its competition
    path: bingoPath(event.id === home?.event.id ? undefined : event.slug),
    status: event.status,
    startDate: event.startDate,
    endDate: event.endDate,
    plannedStart: event.plannedStart ?? null,
  }));
  return {
    open: rows.filter(isOpenBingo),
    // Newest first, as the events API lists them
    past: rows.filter(bingo => bingo.status === 'COMPLETED'),
  };
}

const DATE_FORMAT = 'MMM D';
const PAST_DATE_FORMAT = 'MMM YYYY';

type BingoRow = Awaited<ReturnType<typeof loader>>['open'][number];

function BingoList({
  bingos,
  note,
}: {
  bingos: BingoRow[];
  note: (bingo: BingoRow) => ReactNode;
}) {
  return (
    <ul>
      {bingos.map(bingo => (
        <li key={bingo.id} className={zebraStripeClass}>
          <Flex
            align="baseline"
            justify="between"
            gap="3"
            wrap="wrap"
            className="px-2 py-2"
          >
            <Link to={bingo.path} className={`text-lg ${proseLinkClass}`}>
              {bingo.name}
            </Link>
            <Text size="2" className="text-gray-400">
              {note(bingo)}
            </Text>
          </Flex>
        </li>
      ))}
    </ul>
  );
}

const openNote = (bingo: BingoRow): ReactNode => {
  if (bingo.status === 'ACTIVE') {
    return (
      <>
        Ends <LocalDate date={bingo.endDate} format={DATE_FORMAT} />
      </>
    );
  }
  return bingo.plannedStart ? (
    <>
      Starts <LocalDate date={bingo.plannedStart} format={DATE_FORMAT} />
    </>
  ) : (
    'Not started'
  );
};

export default function Bingos() {
  const { open, past } = useLoaderData<typeof loader>();
  return (
    <Container size="2" mt="3" pb="6" px="4">
      <PageHeader title="Bingos" iconSrc="/sanguine_icon_small.png" />
      {open.length === 0 ? (
        <Text as="p" size="3" className="text-gray-400">
          Nothing interesting happens. No bingo is open right now.
        </Text>
      ) : (
        <div className="border-t-2 border-t-sanguine-red">
          <BingoList bingos={open} note={openNote} />
        </div>
      )}
      {past.length > 0 && (
        <div className="mt-8">
          <SectionHeading title="Past bingos" />
          <BingoList
            bingos={past}
            // When it ran: the stored end is the planned one, not the day staff ended it
            note={bingo => (
              <LocalDate date={bingo.startDate} format={PAST_DATE_FORMAT} />
            )}
          />
        </div>
      )}
    </Container>
  );
}
