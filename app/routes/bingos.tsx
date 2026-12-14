import { Link, MetaFunction, useLoaderData } from 'react-router';
import { Container, Flex, Text } from '@radix-ui/themes';
import { LocalDate } from '~/components/LocalDate';
import { PageHeader } from '~/components/PageHeader';
import { getBingo, getBingos } from '~/services/bingo-service.server';
import { bingoPath } from '~/utils/bingo-ref';
import { isOpenBingo } from '~/utils/bingo-view';
import { pageMeta } from '~/utils/seo';
import { proseLinkClass, zebraStripeClass } from '~/utils/styles';

export const meta: MetaFunction = ({ location }) =>
  pageMeta({
    title: 'Bingos',
    description: 'Every bingo open right now, each with its own page.',
    pathname: location.pathname,
  });

/** Every open bingo, Sanguine's own and the ones between clans, with its address. */
export async function loader() {
  const [bingos, home] = await Promise.all([
    getBingos().catch(() => []),
    getBingo().catch(() => null),
  ]);
  return {
    bingos: bingos.filter(isOpenBingo).map(event => ({
      id: event.id,
      name: event.name,
      // Sanguine's own keeps /bingo, the address that carries its competition
      path: bingoPath(event.id === home?.event.id ? undefined : event.slug),
      running: event.status === 'ACTIVE',
      endDate: event.endDate,
      plannedStart: event.plannedStart ?? null,
    })),
  };
}

const DATE_FORMAT = 'MMM D';

export default function Bingos() {
  const { bingos } = useLoaderData<typeof loader>();
  return (
    <Container size="2" mt="3" pb="6" px="4">
      <PageHeader title="Bingos" iconSrc="/sanguine_icon_small.png" />
      {bingos.length === 0 ? (
        <Text as="p" size="3" className="text-gray-400">
          Nothing interesting happens. No bingo is open right now.
        </Text>
      ) : (
        <ul className="border-t-2 border-t-sanguine-red">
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
                  {bingo.running ? (
                    <>
                      Ends{' '}
                      <LocalDate date={bingo.endDate} format={DATE_FORMAT} />
                    </>
                  ) : bingo.plannedStart ? (
                    <>
                      Starts{' '}
                      <LocalDate
                        date={bingo.plannedStart}
                        format={DATE_FORMAT}
                      />
                    </>
                  ) : (
                    'Not started'
                  )}
                </Text>
              </Flex>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
