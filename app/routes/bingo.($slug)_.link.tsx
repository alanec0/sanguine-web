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
import {
  participantCookie,
  verifyParticipantLink,
} from '~/services/participant.server';
import { bingoPath } from '~/utils/bingo-ref';
import { proseLinkClass } from '~/utils/styles';

export const meta: MetaFunction = () => [
  { title: 'Bingo sign-in' },
  { name: 'robots', content: 'noindex' },
];

/**
 * Where a personal link from the events bot lands: /bingo/<slug>/link#t=<token>.
 * The token is in the fragment, which a browser never sends, so it stays out of
 * request logs; the page posts it here, and a good one signs the visitor in.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = String((await request.formData()).get('t') ?? '');
  const discordId = verifyParticipantLink(token);
  if (!discordId) {
    // One answer for every bad link: nothing about why, or whose it was
    return data({ refused: true }, { status: 400 });
  }
  audit('participant.signin', { discordId, via: 'link', bingo: params.slug });
  return redirect(bingoPath(params.slug), {
    headers: { 'Set-Cookie': await participantCookie(discordId) },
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
            That link did not work. A link lasts about a month, and all of it
            has to be opened.
          </Text>
          <Text as="p" size="3" className="mt-3 text-gray-400">
            Get a new one in the bingo&apos;s Discord server: press{' '}
            <span className="text-gray-100">Get my website link</span>, or type{' '}
            <span className="text-gray-100">/bingo web</span>. Or sign in with
            Discord here.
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
