import { useEffect, useState } from 'react';
import {
  ActionFunctionArgs,
  Link,
  MetaFunction,
  data,
  redirect,
  useFetcher,
  useParams,
} from 'react-router';
import { Container, Text } from '@radix-ui/themes';
import { PageHeader } from '~/components/PageHeader';
import { DiscordSignIn } from '~/components/DiscordSignIn';
import { audit } from '~/services/audit.server';
import { getBingo } from '~/services/bingo-service.server';
import {
  participantCookie,
  verifyParticipantLink,
} from '~/services/participant.server';
import { bingoPath, bingoRef } from '~/utils/bingo-ref';
import { isOpenBingo } from '~/utils/bingo-view';
import { proseLinkClass } from '~/utils/styles';

export const meta: MetaFunction = () => [
  { title: 'Bingo sign-in' },
  { name: 'robots', content: 'noindex' },
];

/**
 * Where a personal link from the events bot lands: /bingo/<slug>/link#t=<token>.
 * The token is in the fragment, which a browser never sends, so it stays out of
 * request logs; the page posts it here, and a good one signs the visitor in.
 * A link is good for the bingo it was issued for and only while that bingo is
 * open, so ending a bingo ends every link (and every link's sign-in) with it.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = String((await request.formData()).get('t') ?? '');
  const link = verifyParticipantLink(token);
  const bingo = link
    ? await getBingo(bingoRef(params.slug)).catch(() => null)
    : null;
  if (
    !link ||
    !bingo ||
    bingo.event.id !== link.eventId ||
    !isOpenBingo(bingo.event)
  ) {
    // One answer for every bad link: nothing about why, or whose it was
    return data({ refused: true }, { status: 400 });
  }
  const { discordId, eventId } = link;
  audit('participant.signin', { discordId, via: 'link', bingo: params.slug });
  return redirect(bingoPath(params.slug), {
    headers: { 'Set-Cookie': await participantCookie(discordId, eventId) },
  });
}

export default function BingoLink() {
  const { slug } = useParams();
  const fetcher = useFetcher<typeof action>();
  const { submit } = fetcher;
  // Until the fragment has been read, the page cannot say whether there is a link
  const [tokenFound, setTokenFound] = useState<boolean | null>(null);

  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('t');
    // Out of the address bar and the history before anything else happens
    window.history.replaceState(null, '', window.location.pathname);
    setTokenFound(!!token);
    if (token) {
      submit({ t: token }, { method: 'post' });
    }
  }, [submit]);

  const refused = tokenFound === false || fetcher.data?.refused === true;

  return (
    <Container size="2" mt="3" pb="6" px="4">
      <PageHeader title="Bingo sign-in" iconSrc="/sanguine_icon_small.png" />
      {refused ? (
        <>
          <Text as="p" size="3" className="text-gray-300">
            That link didn&apos;t work. Get a new one with{' '}
            <span className="text-gray-100">/bingo web</span> in the
            bingo&apos;s Discord, or sign in here.
          </Text>
          <div className="mt-4">
            <DiscordSignIn returnTo={bingoPath(slug)} />
          </div>
          <Text as="p" size="3" className="mt-4">
            <Link to={bingoPath(slug)} className={proseLinkClass}>
              Back to the bingo
            </Link>
          </Text>
        </>
      ) : (
        <Text as="p" size="3" className="text-gray-400">
          Signing you in…
        </Text>
      )}
    </Container>
  );
}
