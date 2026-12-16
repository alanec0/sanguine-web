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
import { AlertDialog, Button, Container, Flex, Text } from '@radix-ui/themes';
import { PageHeader } from '~/components/PageHeader';
import { DiscordSignIn } from '~/components/DiscordSignIn';
import { audit } from '~/services/audit.server';
import { getAdminBingo } from '~/services/events-admin-service.server';
import { getBingoPeople } from '~/services/member-names.server';
import {
  getParticipantId,
  participantCookie,
  verifyParticipantLink,
} from '~/services/participant.server';
import { bingoPath, bingoRef } from '~/utils/bingo-ref';
import { isOpenBingo, viewerTeam } from '~/utils/bingo-view';
import { proseLinkClass } from '~/utils/styles';

export const meta: MetaFunction = () => [
  { title: 'Bingo sign-in' },
  { name: 'robots', content: 'noindex' },
];

/**
 * Where a personal link from the events bot lands: /bingo/<slug>/link#t=<token>.
 * The token is in the fragment, which a browser never sends, so it stays out of
 * request logs; the page posts it here. A good one is answered with whose it is,
 * and signs the visitor in once they have said that is them: a link passed to a
 * team mate would otherwise put that team mate's drops under the wrong name.
 * Nothing is asked of a browser already signed in as that account.
 * A link is good for the bingo it was issued for and only while that bingo is
 * open, so ending a bingo ends every link (and every link's sign-in) with it.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const form = await request.formData();
  const link = verifyParticipantLink(String(form.get('t') ?? ''));
  const bingo = link
    ? await getAdminBingo(bingoRef(params.slug)).catch(() => null)
    : null;
  if (
    !link ||
    !bingo ||
    bingo.event.id !== link.eventId ||
    !isOpenBingo(bingo.event)
  ) {
    // One answer for every bad link: nothing about why, or whose it was
    return data({ refused: true as const }, { status: 400 });
  }
  const { discordId, eventId } = link;
  const knownHere = (await getParticipantId(request, eventId)) === discordId;
  if (!knownHere && form.get('confirmed') !== 'yes') {
    const { nameByDiscordId } = await getBingoPeople(bingo, [discordId]);
    return {
      refused: false as const,
      who: {
        name: nameByDiscordId[discordId] ?? null,
        team: viewerTeam(bingo.standings, discordId)?.name ?? null,
      },
    };
  }
  audit('participant.signin', { discordId, via: 'link', bingo: params.slug });
  return redirect(bingoPath(params.slug), {
    headers: { 'Set-Cookie': await participantCookie(discordId, eventId) },
  });
}

export default function BingoLink() {
  const { slug } = useParams();
  const fetcher = useFetcher<typeof action>();
  const { submit } = fetcher;
  // Until the fragment has been read, the page cannot say whether there is a link.
  // The token is kept in memory only, for the "yes, that's me" that follows.
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [declined, setDeclined] = useState(false);

  useEffect(() => {
    const found = new URLSearchParams(window.location.hash.slice(1)).get('t');
    // Out of the address bar and the history before anything else happens
    window.history.replaceState(null, '', window.location.pathname);
    // React's development build runs this twice, and the second pass finds the
    // fragment already gone: what the first one read stands
    setToken(read => read ?? found);
    if (found) {
      submit({ t: found }, { method: 'post' });
    }
  }, [submit]);

  const refused = token === null || fetcher.data?.refused === true;
  const who = fetcher.data?.refused === false ? fetcher.data.who : null;
  const signingIn = fetcher.state !== 'idle';

  return (
    <Container size="2" mt="3" pb="6" px="4">
      <PageHeader title="Bingo sign-in" iconSrc="/sanguine_icon_small.png" />
      <AlertDialog.Root
        open={!!who && !declined}
        onOpenChange={open => !open && setDeclined(true)}
      >
        <AlertDialog.Content size="2" className="max-w-[420px]">
          <AlertDialog.Title>Is this you?</AlertDialog.Title>
          <AlertDialog.Description size="3" className="text-gray-300">
            {who?.name ? (
              <>
                This link signs you in as{' '}
                <span className="text-gray-100">{who.name}</span>
                {who.team && (
                  <>
                    {' '}
                    on team <span className="text-gray-100">{who.team}</span>
                  </>
                )}
                . Any drop you submit will go in under that name.
              </>
            ) : (
              <>
                This link was made for one Discord account, and any drop you
                submit with it goes in under that account. Only carry on if you
                got it from the bot yourself.
              </>
            )}
          </AlertDialog.Description>
          <Flex gap="3" mt="4" justify="end" wrap="wrap">
            <Button
              variant="soft"
              color="gray"
              disabled={signingIn}
              onClick={() => setDeclined(true)}
            >
              No, that&apos;s not me
            </Button>
            <Button
              disabled={signingIn}
              onClick={() =>
                token &&
                submit({ t: token, confirmed: 'yes' }, { method: 'post' })
              }
            >
              {signingIn ? 'Signing you in…' : 'Yes, that\u2019s me'}
            </Button>
          </Flex>
        </AlertDialog.Content>
      </AlertDialog.Root>
      {refused || declined ? (
        <>
          <Text as="p" size="3" className="text-gray-300">
            {declined
              ? 'You have not been signed in. That link is someone else\u2019s, so get your own with '
              : 'That link didn\u2019t work. Get a new one with '}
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
          {who ? 'Waiting for your answer.' : 'Checking your link…'}
        </Text>
      )}
    </Container>
  );
}
