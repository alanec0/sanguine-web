import {
  ActionFunctionArgs,
  Form,
  LoaderFunctionArgs,
  MetaFunction,
  Link,
  ShouldRevalidateFunction,
  data,
  useFetcher,
  useLoaderData,
  useRevalidator,
  useSearchParams,
} from 'react-router';
import { useEffect, useId, useRef, useState } from 'react';

import { Box, Flex, Popover, Table, Text } from '@radix-ui/themes';
import { getBingo } from '~/services/bingo-service.server';
import type {
  IBingo,
  IBingoDrop,
  IBingoStanding,
  IBingoTile,
  IBingoTileStanding,
} from '~/services/bingo-service.server';
import {
  getAdminBingo,
  getLatestAdminBingo,
  submitBingoDrop,
} from '~/services/events-admin-service.server';
import { eventsApiFailure } from '~/services/event-admin.server';
import { allowUpload, getParticipantId } from '~/services/participant.server';
import { audit } from '~/services/audit.server';
import { BingoDropToast } from '~/components/BingoDropToast';
import { DiscordSignIn } from '~/components/DiscordSignIn';
import { LocalDate } from '~/components/LocalDate';
import { Button } from '~/components/button';
import { Input } from '~/components/input';
import { getBingoPeople } from '~/services/member-names.server';
import { bingoPath, bingoRef } from '~/utils/bingo-ref';
import { PageHeader } from '~/components/PageHeader';
import { SectionHeading } from '~/components/SectionHeading';
import { EmptyState } from '~/components/EmptyState';
import { HeaderFact } from '~/components/HeaderFact';
import { LegacyBingoPage } from '~/components/LegacyBingoPage';
import { TileArt } from '~/components/TileArt';
import { TeamImagesProvider, TeamToken } from '~/components/TeamToken';
import {
  headerActionClass,
  PHONE_TABLE_SIZE,
  personNameClass,
  proseLinkClass,
  zebraStripeClass,
} from '~/utils/styles';
import { BINGO_TEAM_COLORS } from '~/utils/tile-race-teams';
import { jumpToSection } from '~/utils/jump-to-section';
import {
  bingoTeamColors,
  bingoTeamImages,
  teamIconPath,
} from '~/utils/bingo-teams';
import { getTileImageUrl } from '~/utils/tile-race-images';
import {
  bingoLeaderLine,
  bingoLineLabel,
  bingoTierByTile,
  bingoTileQueueFull,
  bingoTileState,
  isOpenBingo,
  IViewerDrop,
  latestBingoDrops,
  MAX_SCREENSHOT_BYTES,
  publicBingoEvent,
  SCREENSHOT_TYPES,
  screenshotProblem,
  viewerDrops,
  viewerTeam,
  bingoStars,
  bingoTierFills,
  startsInLabel,
  withAlpha,
} from '~/utils/bingo-view';
import { matchItems } from '~/utils/bingo-drop-sources';
import { useLiveRefresh } from '~/utils/use-live-refresh';
import dayjs, { useHydrated, useLocalDayjs } from '~/utils/dayjs';
import { pageMeta } from '~/utils/seo';
import { BINGO_COMPETITION_ID } from '~/utils/events-config';

export const meta: MetaFunction<typeof loader> = ({ location, data }) =>
  pageMeta({
    title: data?.slug && data.bingo ? data.bingo.event.name : 'Bingo',
    description: 'Team boards and standings for the Sanguine clan bingo.',
    pathname: location.pathname,
  });

interface IDropView {
  tileIndex: number;
  /** What dropped, if the submitter said */
  item: string | null;
  note: string | null;
  approvedAt: string;
  /** Who got the drop, by name; resolved server-side (admin payload only) */
  submittedBy: string | null;
  /** They are from another clan: their name is gray, where a member's is red */
  submittedByGuest: boolean;
}

const toDropView = (
  drop: IBingoDrop,
  submittedBy: string | null = null,
  submittedByGuest = false,
): IDropView => ({
  tileIndex: drop.tileIndex,
  item: drop.item ?? null,
  note: drop.note,
  approvedAt: drop.approvedAt,
  submittedBy,
  submittedByGuest,
});

export async function loader({ params, request }: LoaderFunctionArgs) {
  // /bingo is Sanguine's own bingo; /bingo/<slug> is any bingo by name: another
  // clan event running in its own server, or one from the archive
  const { slug } = params;
  const ref = bingoRef(slug);
  // The admin read has rosters and drop submitters; they are resolved to names
  // here so Discord ids never reach the browser. The public read decides what
  // shows: by slug the admin one also serves a cancelled bingo, which has no page.
  const named = await getAdminBingo(ref).catch(() => null);
  const openBingo = named && isOpenBingo(named.event) ? named : null;
  // The admin read always has the tiles. A draft's board staff have not revealed
  // comes from the public read instead, which holds them back.
  const shownBingo = openBingo?.board.revealed === false ? null : openBingo;
  // "The events service has no bingo" and "the events service did not answer" are
  // different pages: the first is the old page, the second asks the visitor to wait.
  let unavailable = false;
  const bingo: IBingo | null =
    shownBingo ??
    (await getBingo(ref).catch(() => {
      unavailable = true;
      return null;
    }));
  if (!bingo && slug && !unavailable) {
    throw new Response(`No bingo at "${slug}"`, { status: 404 });
  }
  // A draft is served too: the page shows its board, once staff have revealed it,
  // under a "starts at" notice
  if (!bingo) {
    return { bingo: null, unavailable, slug, viewer: null };
  }
  // A visitor who came through a personal link or Discord sign-in
  const viewerId = await getParticipantId(request, bingo.event.id);
  // An ended bingo is no longer the open one, but its final standings still say
  // who got each drop. By slug the admin read already has them; Sanguine's own
  // comes from the latest admin read, when that is the same event.
  const adminBingo =
    openBingo ??
    (await (slug ? Promise.resolve(named) : getLatestAdminBingo())
      .then(latest => (latest?.event.id === bingo.event.id ? latest : null))
      .catch(() => null));
  const adminStandingByTeamId = new Map(
    (adminBingo?.standings ?? []).map(standing => [standing.teamId, standing]),
  );
  const { nameByDiscordId, guestIds } = await getBingoPeople(adminBingo, [
    ...new Set([
      ...[...adminStandingByTeamId.values()].flatMap(standing => [
        ...standing.memberDiscordIds,
        ...standing.approvedDrops.map(drop => drop.submittedByDiscordId),
      ]),
      ...(viewerId ? [viewerId] : []),
    ]),
  ]);
  // Their own name, team and drops are all the page learns about them
  const viewerStanding = viewerId
    ? viewerTeam(adminBingo?.standings ?? [], viewerId)
    : null;
  const viewer = viewerId
    ? {
        name: nameByDiscordId[viewerId] ?? null,
        teamId: viewerStanding?.teamId ?? null,
        drops: viewerDrops(viewerStanding?.submissions ?? [], viewerId),
      }
    : null;

  return {
    unavailable: false,
    slug,
    viewer,
    bingo: {
      event: publicBingoEvent(bingo.event),
      board: {
        size: bingo.board.size,
        // Absent from an events API that predates the switch, which shows every board
        revealed: bingo.board.revealed !== false,
        tierCount: bingo.board.tierCount,
        lineBonuses: bingo.board.lineBonuses,
        maxPoints: bingo.board.maxPoints,
        tiles: bingo.board.tiles,
        lines: bingo.board.lines,
      },
      teams: bingo.standings.map(standing => {
        const admin = adminStandingByTeamId.get(standing.teamId);
        return {
          teamId: standing.teamId,
          name: standing.name,
          rank: standing.rank,
          points: standing.points,
          tilePoints: standing.tilePoints,
          linePoints: standing.linePoints,
          completedTiles: standing.completedTiles,
          pendingSubmissions: standing.pendingSubmissions,
          tiles: standing.tiles,
          lines: standing.lines,
          color: standing.color ?? null,
          icon: teamIconPath(standing),
          roster: (admin?.memberDiscordIds ?? []).map(id => ({
            name: nameByDiscordId[id] ?? 'Unknown',
            guest: guestIds.has(id),
          })),
          // Only the admin payload says who submitted a drop
          drops: admin
            ? admin.approvedDrops.map(drop =>
                toDropView(
                  drop,
                  nameByDiscordId[drop.submittedByDiscordId] ?? null,
                  guestIds.has(drop.submittedByDiscordId),
                ),
              )
            : standing.approvedDrops.map(drop => toDropView(drop)),
        };
      }),
    },
  };
}

// Room for the form's other fields around the screenshot
const MAX_SUBMIT_BYTES = MAX_SCREENSHOT_BYTES + 64 * 1024;

const intent = 'submit';
const refused = (error: string, status: number) =>
  data({ intent, errors: [error] }, { status });

/**
 * A signed-in participant submits a drop. The upload is held in memory on its
 * way through, so everything that can refuse them is settled before it is read:
 * who they are (their cookie alone), that they play in this bingo, how many
 * uploads they have sent lately, and its size. The events API decides the rest
 * (the tile, whether it can take another drop) and words any refusal.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const ref = bingoRef(params.slug);
  const read = await getAdminBingo(ref).then(
    bingo => ({ bingo }),
    (error: unknown) => ({ error }),
  );
  if ('error' in read) {
    return eventsApiFailure(read.error, intent, false);
  }
  const { bingo } = read;
  const discordId = bingo
    ? await getParticipantId(request, bingo.event.id)
    : null;
  if (!bingo || !discordId) {
    return refused('Sign in again to submit.', 401);
  }
  if (!viewerTeam(bingo.standings, discordId)) {
    return refused('You are not on a team in this bingo.', 403);
  }
  if (!(await allowUpload(discordId))) {
    return refused('Too many uploads. Try again in a few minutes.', 429);
  }
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(length) || length <= 0 || length > MAX_SUBMIT_BYTES) {
    return refused('Screenshots can be 10 MB at most.', 413);
  }
  const formData = await request.formData();
  const screenshot = formData.get('screenshot');
  const tile = String(formData.get('tile') ?? '');
  const item = String(formData.get('item') ?? '').trim();
  const note = String(formData.get('note') ?? '').trim();
  const problem =
    screenshot instanceof File
      ? screenshotProblem(screenshot) ?? (item ? null : 'Say what dropped.')
      : 'Attach a screenshot.';
  if (problem || !(screenshot instanceof File)) {
    return data({ intent, errors: [problem] }, { status: 400 });
  }
  audit('participant.submit', {
    discordId,
    bingo: ref,
    tile: tile.slice(0, 100),
  });
  try {
    await submitBingoDrop(ref, discordId, {
      tile,
      item,
      ...(note ? { note } : {}),
      screenshot,
    });
    return { intent, errors: null, submitted: true };
  } catch (e) {
    // Behind a rush of other drops the events service can take the drop and
    // still be queueing its Discord post when this gives up waiting
    if (e instanceof Error && e.name === 'TimeoutError') {
      return refused(
        'That took too long to confirm. Your drop may still have gone through: check Your drops before sending it again.',
        504,
      );
    }
    return eventsApiFailure(e, intent, false);
  }
}

// Switching teams only changes ?team=, which needs no refetch. A form post
// (a drop, signing out) always does, whatever it did to the URL.
export const shouldRevalidate: ShouldRevalidateFunction = ({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}) =>
  !formMethod &&
  currentUrl.pathname === nextUrl.pathname &&
  currentUrl.search !== nextUrl.search
    ? false
    : defaultShouldRevalidate;

interface IRosterName {
  name: string;
  /** From another clan: gray, where a clan member is red */
  guest: boolean;
}

interface ITeamView
  extends Pick<
    IBingoStanding,
    | 'teamId'
    | 'name'
    | 'rank'
    | 'points'
    | 'tilePoints'
    | 'linePoints'
    | 'completedTiles'
    | 'pendingSubmissions'
    | 'tiles'
    | 'lines'
  > {
  roster: IRosterName[];
  drops: IDropView[];
}

interface IBoardView {
  size: number;
  /** False on a draft whose board staff have not put on show: no tiles came */
  revealed: boolean;
  tierCount: number;
  lineBonuses: number[];
  maxPoints: number;
  tiles: IBingoTile[];
  lines: IBingo['board']['lines'];
}

const pts = (points: number) => `${points} pt${points === 1 ? '' : 's'}`;

const ordinal = (n: number): string => {
  const suffix = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
};

const teamHref = (team: ITeamView) => `?team=${encodeURIComponent(team.name)}`;

const gridStyle = (size: number) => ({
  gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
});

export default function BingoRoute() {
  const loaded = useLoaderData<typeof loader>();
  // A refresh the events service did not answer (a deploy, a blip) keeps the
  // board that is already showing; the next one that is answered replaces it
  const [lastBoard, setLastBoard] = useState(loaded);
  if (loaded.bingo && loaded !== lastBoard) {
    setLastBoard(loaded);
  }
  const { bingo, unavailable, slug, viewer } =
    loaded.unavailable && lastBoard.bingo && lastBoard.slug === loaded.slug
      ? lastBoard
      : loaded;
  if (bingo) {
    return <BingoBoards bingo={bingo} slug={slug} viewer={viewer} />;
  }
  if (unavailable) {
    return <BingoUnavailable />;
  }
  // No bingo of Sanguine's in the events service: the old page (external tool +
  // its rules)
  return <LegacyBingoPage />;
}

/** The signed-in visitor: their name where one is known, and their team here if any. */
interface IViewer {
  name: string | null;
  teamId: string | null;
  /** Every drop they sent in on this bingo, newest first */
  drops: IViewerDrop[];
}

/** On a running bingo: how to sign in to submit drops, or who is signed in. */
function ViewerBar({
  viewer,
  teams,
  slug,
}: {
  viewer: IViewer | null;
  teams: ITeamView[];
  slug?: string;
}) {
  if (!viewer) {
    return (
      <Flex align="center" gap="3" wrap="wrap" className="mb-4">
        <Text size="3" className="text-gray-400">
          On a team? Sign in to submit drops.
        </Text>
        <DiscordSignIn returnTo={bingoPath(slug)} size="sm" />
        <Text size="2" className="text-gray-500">
          or use Get my website link in the bingo&apos;s Discord
        </Text>
      </Flex>
    );
  }
  const team = teams.find(other => other.teamId === viewer.teamId);
  return (
    <Flex align="center" gap="3" wrap="wrap" className="mb-4">
      <Text size="3" className="text-gray-400">
        Signed in
        {viewer.name && (
          <>
            {' '}
            as <span className="text-gray-100">{viewer.name}</span>
          </>
        )}
        {team ? (
          <>
            {' '}
            for <span className="text-gray-100">{team.name}</span>. Open a tile
            to submit a drop.
          </>
        ) : (
          <>, not on a team. Join one in the bingo&apos;s Discord.</>
        )}
      </Text>
      <Form method="post" action="/participant/signout">
        <input type="hidden" name="returnTo" value={bingoPath(slug)} />
        <button type="submit" className={proseLinkClass}>
          Sign out
        </button>
      </Form>
    </Flex>
  );
}

// The popover's text size (Radix size 2), so the form reads as part of it
const dropTextClass = 'text-[length:var(--font-size-2)] leading-none';
// The board's own surface: a white tint on the dark ground, never the blue-gray
const dropFieldClass = `h-9 rounded-sm border-white/10 bg-white/[0.03] px-2 text-gray-100 placeholder:text-gray-600 focus-visible:border-sanguine-red focus-visible:ring-0 focus-visible:ring-offset-0 ${dropTextClass}`;

/**
 * What dropped, on a tile that lists what counts: a filter over that list. The
 * item is picked, never typed in, so a drop has one spelling everywhere. The
 * list sits in the form's flow, where the popover's own scroll reaches it.
 */
function DropItemPicker({
  items,
  text,
  picked,
  onText,
}: {
  items: string[];
  text: string;
  picked: string | undefined;
  onText: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const listed = open && !picked;
  const matches = listed ? matchItems(items, text) : [];

  // The popover scrolls on a small screen: bring the list it just grew into view
  useEffect(() => {
    if (listed) {
      listRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [listed]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(i => Math.min(i + 1, matches.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && matches.length) {
      // Enter picks the item; it submits only once one is picked
      e.preventDefault();
      onText(matches[Math.min(activeIndex, matches.length - 1)]);
    }
  };

  return (
    <>
      <input type="hidden" name="item" value={picked ?? ''} />
      <Input
        value={text}
        onChange={e => {
          onText(e.target.value);
          setActiveIndex(0);
        }}
        onFocus={e => {
          setOpen(true);
          // Typing over a picked item starts a new search
          e.currentTarget.select();
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder="Pick what dropped"
        aria-label="What dropped"
        autoComplete="off"
        role="combobox"
        aria-expanded={listed}
        aria-autocomplete="list"
        className={dropFieldClass}
      />
      {listed && (
        <ul
          ref={listRef}
          role="listbox"
          className={`max-h-44 overflow-y-auto rounded-sm border border-white/10 ${dropTextClass}`}
        >
          {matches.map((item, index) => (
            <li key={item} role="option" aria-selected={index === activeIndex}>
              <button
                type="button"
                // mousedown fires before the input's blur, so the pick lands
                onMouseDown={e => {
                  e.preventDefault();
                  onText(item);
                }}
                onMouseEnter={() => setActiveIndex(index)}
                className={`w-full cursor-pointer px-2 py-1.5 text-left ${
                  index === activeIndex
                    ? 'bg-sanguine-red/10 text-white'
                    : 'text-gray-300'
                }`}
              >
                {item}
              </button>
            </li>
          ))}
          {matches.length === 0 && (
            <li className="px-2 py-1.5 text-gray-600">
              Not on this tile&apos;s list
            </li>
          )}
        </ul>
      )}
    </>
  );
}

/**
 * Submit a drop toward one tile, from its popover. Posts to the page's action;
 * staff approve it in Discord as they do one sent with /bingo submit.
 */
function SubmitDropForm({ tile }: { tile: IBingoTile }) {
  const fetcher = useFetcher<typeof action>();
  const formRef = useRef<HTMLFormElement>(null);
  const fileId = useId();
  const [file, setFile] = useState<{ name: string; problem: string | null }>();
  // With a list of what counts the item is picked from it; a lone item is a given
  const items = (tile.items ?? []).map(item => item.name);
  const onlyItem = items.length === 1 ? items[0] : '';
  const [itemText, setItemText] = useState(onlyItem);
  const pickedItem = items.find(
    item => item.toLowerCase() === itemText.trim().toLowerCase(),
  );
  const busy = fetcher.state !== 'idle';
  const result = fetcher.state === 'idle' ? fetcher.data : undefined;
  const submitted = !!result && 'submitted' in result;
  const problem = file?.problem ?? result?.errors?.[0];

  // A drop that went through leaves an empty form for the next one
  useEffect(() => {
    if (submitted) {
      formRef.current?.reset();
      setFile(undefined);
      setItemText(onlyItem);
    }
  }, [submitted, onlyItem]);

  return (
    <fetcher.Form
      ref={formRef}
      method="post"
      encType="multipart/form-data"
      className="mt-1 flex w-72 flex-col gap-1.5 border-t border-gray-800 pt-2"
    >
      <input type="hidden" name="tile" value={tile.id} />
      <Text size="1" className="text-gray-600">
        Submit a drop
      </Text>
      {items.length > 0 ? (
        <DropItemPicker
          items={items}
          text={itemText}
          picked={pickedItem}
          onText={setItemText}
        />
      ) : (
        <Input
          name="item"
          required
          maxLength={100}
          placeholder="Type what dropped"
          aria-label="What dropped"
          className={dropFieldClass}
        />
      )}
      <Input
        name="note"
        maxLength={500}
        placeholder="Note (optional)"
        aria-label="Note"
        className={dropFieldClass}
      />
      <Flex align="center" gap="2">
        {/* The native control stays for the keyboard and the form; the label is what shows */}
        <input
          id={fileId}
          type="file"
          name="screenshot"
          required
          accept={SCREENSHOT_TYPES.join(',')}
          className="peer sr-only"
          // Said here rather than after a 10 MB upload
          onChange={event => {
            const picked = event.currentTarget.files?.[0];
            setFile(
              picked && {
                name: picked.name,
                problem: screenshotProblem(picked),
              },
            );
          }}
        />
        <label
          htmlFor={fileId}
          className={`shrink-0 cursor-pointer rounded-sm border border-white/20 bg-white/[0.06] px-2.5 py-1.5 text-gray-100 transition-colors hover:border-white/40 hover:bg-white/10 peer-focus-visible:border-sanguine-red ${dropTextClass}`}
        >
          Screenshot
        </label>
        <Text
          size="2"
          className={`min-w-0 truncate ${file ? 'text-gray-300' : 'text-gray-600'}`}
        >
          {file?.name ?? 'none chosen'}
        </Text>
      </Flex>
      {(problem || submitted) && (
        <Text
          size="2"
          className={problem ? 'text-sanguine-bright' : 'text-green-400'}
        >
          {problem ?? 'Sent for approval.'}
        </Text>
      )}
      <Button
        variant="primary"
        type="submit"
        loading={busy}
        disabled={!!file?.problem || (items.length > 0 && !pickedItem)}
        className={`self-end px-3 py-1.5 ${dropTextClass}`}
      >
        Submit
      </Button>
    </fetcher.Form>
  );
}

/** How often the "unavailable" page asks again on its own */
const UNAVAILABLE_RETRY_MS = 15_000;

/**
 * The events service did not answer (a deploy, a blip). The board comes back on
 * its own: the page keeps asking while the tab is in view.
 */
function BingoUnavailable() {
  useLiveRefresh(true, UNAVAILABLE_RETRY_MS);
  return (
    <Box>
      <PageHeader title="Bingo" iconSrc="/sanguine_icon_small.png">
        The board is taking a moment to load
      </PageHeader>
      <EmptyState>
        The bingo board could not be loaded just now. Nothing is lost: scores
        and submissions are safe. This page retries on its own every few
        seconds.
      </EmptyState>
    </Box>
  );
}

const START_DATE_FORMAT = 'dddd, MMMM D [at] h:mm A';
/** How often the notice re-reads the clock, and once due, the server */
const START_TICK_MS = 30_000;
// Room the notice takes above the board, which the board's height gives up
const START_NOTICE_REM = 5;

const noticeClass =
  'mb-5 rounded-sm border border-osrs-gold/40 bg-osrs-gold/5 px-4 py-3';

/**
 * Shown above a draft's board: when the bingo starts, in the viewer's own
 * timezone, with a countdown. Once the start time has passed it keeps asking the
 * server, so the page switches to the live bingo on its own when staff press Start.
 */
function StartNotice({ event }: { event: IBingo['event'] }) {
  const plannedStart = event.plannedStart ?? null;
  // A draft planned as a length has no real end until it starts
  const endDate = event.fixedEnd ? event.endDate : null;
  const hydrated = useHydrated();
  const day = useLocalDayjs();
  const revalidator = useRevalidator();
  // The clock is only read after hydration, so the server HTML always matches
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), START_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const msUntilStart =
    plannedStart && now !== null ? dayjs(plannedStart).valueOf() - now : null;
  const due = msUntilStart !== null && msUntilStart <= 0;
  const startsIn = msUntilStart === null ? null : startsInLabel(msUntilStart);
  useEffect(() => {
    if (due && revalidator.state === 'idle') {
      revalidator.revalidate();
    }
    // Once per tick while due, not on every revalidator state change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, now]);
  // UTC until hydrated (see useLocalDayjs), and labelled as whichever it is
  const zone = hydrated
    ? Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')
    : 'UTC';

  return (
    <Flex
      align="baseline"
      wrap="wrap"
      className={`${noticeClass} gap-x-4 gap-y-1`}
    >
      <Text size="2" className="uppercase tracking-widest text-gray-500">
        {!plannedStart
          ? 'Starting soon'
          : due
            ? 'Starting any minute'
            : 'Starts'}
      </Text>
      {plannedStart ? (
        <>
          <Text size="6" className="text-osrs-gold">
            {day(plannedStart).format(START_DATE_FORMAT)}
          </Text>
          <Text size="2" className="text-gray-500">
            {zone} time
            {startsIn && (
              <>
                {' · '}
                <span className="text-gray-100">{startsIn}</span>
              </>
            )}
          </Text>
        </>
      ) : (
        <Text size="3" className="text-gray-100">
          The start time hasn&apos;t been announced yet.
        </Text>
      )}
      {endDate && (
        <Text size="2" className="text-gray-500 sm:ml-auto">
          Ends{' '}
          <span className="text-gray-100">
            {day(endDate).format(START_DATE_FORMAT)}
          </span>
        </Text>
      )}
    </Flex>
  );
}

// Stands in for a team on a draft nobody has been added to yet, so the board
// still has something to draw: every tile untouched.
const NO_TEAM: ITeamView = {
  teamId: '',
  name: 'Board',
  rank: 1,
  points: 0,
  tilePoints: 0,
  linePoints: 0,
  completedTiles: 0,
  pendingSubmissions: 0,
  tiles: [],
  lines: [],
  roster: [],
  drops: [],
};

function BingoBoards({
  bingo,
  slug,
  viewer,
}: {
  bingo: {
    event: IBingo['event'];
    board: IBoardView;
    teams: ITeamView[];
  };
  /** Absent on /bingo, Sanguine's own */
  slug?: string;
  viewer: IViewer | null;
}) {
  const { event, board, teams } = bingo;
  const [searchParams] = useSearchParams();
  const colorByTeamId = bingoTeamColors(teams);
  // Before kickoff the board is on show but nobody has scored
  const isDraft = event.status === 'DRAFT';
  // ?team= picks the board, defaulting to the visitor's own, else the leader's
  const selected =
    teams.find(team => team.name === searchParams.get('team')) ??
    teams.find(team => team.teamId === viewer?.teamId) ??
    teams[0] ??
    NO_TEAM;
  const isRunning = event.status === 'ACTIVE';
  // Past the end of a bingo that ends by itself, nothing more is taken
  const takingDrops = isRunning && !event.timeUp;
  // An open bingo keeps itself up to date: drops as staff approve them, and a
  // draft's reveal and start. One that has ended no longer changes.
  useLiveRefresh(isOpenBingo(event));
  const leaderLine = bingoLeaderLine(teams, {
    over: event.status === 'COMPLETED',
  });
  const latestDrops = latestBingoDrops(teams, 30);
  const hasRules = !!event.rules || !!event.links?.length;
  // The bingo's own competition, or for Sanguine's the one in events-config
  const competitionId =
    event.womCompetitionId ?? (slug ? null : BINGO_COMPETITION_ID);

  return (
    <TeamImagesProvider value={bingoTeamImages(teams)}>
      {/* Same width as the tile race page */}
      <Box className="mx-auto w-full max-w-[1500px] px-4 pb-6 pt-3 sm:px-6">
        <PageHeader
          title={event.name}
          iconSrc="/sanguine_icon_small.png"
          action={
            <Flex gap="2">
              {hasRules && (
                <a
                  href="#rules"
                  className={headerActionClass}
                  onClick={click => {
                    click.preventDefault();
                    jumpToSection('rules');
                  }}
                >
                  Rules ↓
                </a>
              )}
              {/* Once the bingo is running the stats page is where to follow
                  it, and it links on to the competition. A draft has nothing
                  to tally yet, so it still points straight at the competition. */}
              {isDraft ? (
                competitionId !== null && (
                  <Link
                    to={`/events/${competitionId}`}
                    className={headerActionClass}
                  >
                    Competition standings →
                  </Link>
                )
              ) : (
                <Link
                  to={bingoPath(slug, 'stats')}
                  className={headerActionClass}
                >
                  Stats →
                </Link>
              )}
            </Flex>
          }
        >
          <span className="flex flex-wrap gap-x-8 gap-y-1">
            <HeaderFact label="Teams">{teams.length}</HeaderFact>
            <HeaderFact label="Board">
              {board.size}x{board.size}
            </HeaderFact>
            {board.lineBonuses.length > 0 && (
              <HeaderFact
                label="Full line bonus"
                hint={
                  board.lineBonuses.length > 1
                    ? `at tier ${board.lineBonuses.map((_, i) => i + 1).join(' / ')}`
                    : undefined
                }
              >
                <span className="text-osrs-gold">
                  {board.lineBonuses.map(bonus => `+${bonus}`).join(' / ')} pts
                </span>
              </HeaderFact>
            )}
            {isRunning && (
              <HeaderFact label={event.timeUp ? 'Ended' : 'Ends'}>
                <LocalDate date={event.endDate} format="ddd MMM D, h:mm A" />
              </HeaderFact>
            )}
            {leaderLine && <span className="text-gray-100">{leaderLine}</span>}
          </span>
        </PageHeader>

        {takingDrops && <ViewerBar viewer={viewer} teams={teams} slug={slug} />}

        {event.timeUp && (
          <Text as="p" size="3" className={`${noticeClass} text-gray-300`}>
            <span className="text-osrs-gold">Time is up.</span> No more drops
            are being taken. Staff are checking the last ones, and the final
            standings follow.
          </Text>
        )}

        {isDraft && <StartNotice event={event} />}

        {teams.length === 0 && !isDraft ? (
          <EmptyState>No teams yet.</EmptyState>
        ) : (
          <Flex direction="column" gap="6">
            {/* Wide screens: the board fills the left, teams stack down the right.
              Narrow ones: teams first, since that is where a board is picked.
              A draft with no teams yet is the board alone. */}
            <div
              className={
                teams.length > 0
                  ? 'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_22rem]'
                  : undefined
              }
            >
              {teams.length > 0 && (
                <Box className="min-w-0 lg:order-2">
                  <SectionHeading title="Teams" />
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                    {teams.map(team => (
                      <TeamCard
                        key={team.teamId}
                        team={team}
                        board={board}
                        color={colorByTeamId[team.teamId]}
                        selected={team.teamId === selected.teamId}
                        preStart={isDraft}
                      />
                    ))}
                  </div>
                </Box>
              )}

              <Box className="min-w-0 lg:order-1">
                {board.revealed ? (
                  <TeamBoard
                    team={selected}
                    teams={teams}
                    board={board}
                    colorByTeamId={colorByTeamId}
                    preStart={isDraft}
                    canSubmit={
                      takingDrops && viewer?.teamId === selected.teamId
                    }
                  />
                ) : (
                  <EmptyState>The board has not been revealed yet.</EmptyState>
                )}
              </Box>
            </div>

            {!!viewer?.drops.length && (
              <YourDrops drops={viewer.drops} tiles={board.tiles} />
            )}

            {hasRules && (
              // The address to give anyone who asks for the rules: /bingo/<slug>#rules
              <Box id="rules" className="scroll-mt-24">
                <SectionHeading title="Rules" />
                {event.rules && (
                  <Text
                    as="p"
                    size="3"
                    className="mt-3 max-w-4xl whitespace-pre-line text-gray-300"
                  >
                    {event.rules}
                  </Text>
                )}
                {!!event.links?.length && (
                  <Flex gap="5" wrap="wrap" className="mt-3">
                    {event.links.map(link => (
                      <a
                        key={link.url}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={proseLinkClass}
                      >
                        {link.label} ↗
                      </a>
                    ))}
                  </Flex>
                )}
              </Box>
            )}

            {!isDraft && (
              <Box>
                <SectionHeading title="Latest drops" />
                {latestDrops.length === 0 ? (
                  <EmptyState>No drops yet.</EmptyState>
                ) : (
                  <Table.Root size={PHONE_TABLE_SIZE} mt="2">
                    <Table.Header>
                      <Table.Row>
                        <Table.ColumnHeaderCell className="text-osrs-orange">
                          When
                        </Table.ColumnHeaderCell>
                        <Table.ColumnHeaderCell className="text-osrs-orange">
                          Team
                        </Table.ColumnHeaderCell>
                        <Table.ColumnHeaderCell className="text-osrs-orange">
                          Tile
                        </Table.ColumnHeaderCell>
                        <Table.ColumnHeaderCell className="hidden text-osrs-orange sm:table-cell">
                          Item
                        </Table.ColumnHeaderCell>
                        <Table.ColumnHeaderCell className="hidden text-osrs-orange sm:table-cell">
                          By
                        </Table.ColumnHeaderCell>
                        <Table.ColumnHeaderCell className="hidden text-osrs-orange md:table-cell">
                          Note
                        </Table.ColumnHeaderCell>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {latestDrops.map(({ team, drop }, i) => (
                        <Table.Row
                          key={`${team.teamId}-${drop.tileIndex}-${drop.approvedAt}-${i}`}
                          className={zebraStripeClass}
                        >
                          <Table.Cell>
                            <Text
                              size="2"
                              className="whitespace-nowrap text-gray-500"
                            >
                              <LocalDate
                                date={drop.approvedAt}
                                format="MMM D"
                              />
                            </Text>
                          </Table.Cell>
                          <Table.Cell>
                            <Flex align="center" gap="2">
                              <TeamToken
                                name={team.name}
                                color={colorByTeamId[team.teamId]}
                                teamId={team.teamId}
                                size="sm"
                              />
                              <Text size="2" className="text-gray-100">
                                {team.name}
                              </Text>
                            </Flex>
                          </Table.Cell>
                          <Table.Cell>
                            <Text size="2" className="text-gray-300">
                              {board.tiles[drop.tileIndex]?.name ??
                                `Tile ${drop.tileIndex + 1}`}
                            </Text>
                            <PhoneItem item={drop.item} />
                          </Table.Cell>
                          <Table.Cell className="hidden sm:table-cell">
                            <Text size="2" className="text-gray-100">
                              {drop.item ?? ''}
                            </Text>
                          </Table.Cell>
                          <Table.Cell className="hidden sm:table-cell">
                            <Text
                              size="2"
                              className={personNameClass(drop.submittedByGuest)}
                            >
                              {drop.submittedBy ?? ''}
                            </Text>
                          </Table.Cell>
                          <Table.Cell className="hidden md:table-cell">
                            <Text size="2" className="text-gray-400">
                              {drop.note ? `“${drop.note}”` : ''}
                            </Text>
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </Table.Body>
                  </Table.Root>
                )}
              </Box>
            )}
          </Flex>
        )}
        <BingoDropToast
          key={event.id}
          teams={teams}
          tiles={board.tiles}
          colorByTeamId={colorByTeamId}
        />
      </Box>
    </TeamImagesProvider>
  );
}

// A phone has no room for an Item column: the item goes under the tile it was for
function PhoneItem({ item }: { item: string | null }) {
  return item ? (
    <Text as="div" size="2" className="text-gray-100 sm:hidden">
      {item}
    </Text>
  ) : null;
}

// A long bingo is a lot of drops: the latest ones answer "what happened to mine?"
const YOUR_DROPS_SHOWN = 20;

const DROP_STATUS = {
  WAITING: { label: 'Waiting for approval', tone: 'text-gray-400' },
  APPROVED: { label: 'Approved', tone: 'text-green-400' },
  REJECTED: { label: 'Rejected', tone: 'text-sanguine-bright' },
} as const;

/** The signed-in visitor's own drops and what staff made of each, newest first. */
function YourDrops({
  drops,
  tiles,
}: {
  drops: IViewerDrop[];
  tiles: IBingoTile[];
}) {
  const waiting = drops.filter(drop => drop.status === 'WAITING').length;
  return (
    <Box>
      <SectionHeading
        title="Your drops"
        summary={
          <Text size="3" className="text-gray-400">
            {drops.length} sent
            {waiting > 0 && (
              <>
                , <span className="text-gray-100">{waiting}</span> waiting
              </>
            )}
          </Text>
        }
      />
      <Table.Root size={PHONE_TABLE_SIZE} mt="2">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell className="text-osrs-orange">
              Sent
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell className="text-osrs-orange">
              Tile
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell className="hidden text-osrs-orange sm:table-cell">
              Item
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell className="text-osrs-orange">
              Status
            </Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {drops.slice(0, YOUR_DROPS_SHOWN).map((drop, i) => (
            <Table.Row
              key={`${drop.submittedAt}-${drop.tileIndex}-${i}`}
              className={zebraStripeClass}
            >
              <Table.Cell>
                <Text size="2" className="whitespace-nowrap text-gray-500">
                  <LocalDate date={drop.submittedAt} format="MMM D" />
                  {/* A phone has no room for the time beside the status */}
                  <span className="hidden sm:inline">
                    , <LocalDate date={drop.submittedAt} format="h:mm A" />
                  </span>
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Text size="2" className="text-gray-300">
                  {tiles[drop.tileIndex]?.name || `Tile ${drop.tileIndex + 1}`}
                </Text>
                <PhoneItem item={drop.item} />
              </Table.Cell>
              <Table.Cell className="hidden sm:table-cell">
                <Text size="2" className="text-gray-100">
                  {drop.item ?? ''}
                </Text>
              </Table.Cell>
              <Table.Cell>
                <Text size="2" className={DROP_STATUS[drop.status].tone}>
                  {DROP_STATUS[drop.status].label}
                  {drop.reason ? `: ${drop.reason}` : ''}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
      {drops.length > YOUR_DROPS_SHOWN && (
        <Text as="p" size="2" className="mt-2 text-gray-500">
          and {drops.length - YOUR_DROPS_SHOWN} earlier
        </Text>
      )}
    </Box>
  );
}

/** A team's score and a miniature of its board; links to the full board. */
function TeamCard({
  team,
  board,
  color,
  selected,
  preStart = false,
}: {
  team: ITeamView;
  board: IBoardView;
  color: string;
  selected: boolean;
  /** A draft: no rank or score to show yet, so the roster gets the room */
  preStart?: boolean;
}) {
  const bingoTiers = bingoTierByTile(board.lines, team.lines);

  return (
    <Link
      to={teamHref(team)}
      replace
      preventScrollReset
      aria-current={selected ? 'true' : undefined}
      className={`flex gap-3 rounded-sm border bg-sanguine-red/[0.04] p-3 transition-colors hover:bg-sanguine-red/[0.09] ${selected ? 'border-2' : 'border-sanguine-red/[0.18]'}`}
      style={selected ? { borderColor: color } : undefined}
    >
      <div
        // Nothing to draw while the board is not revealed
        className={`grid w-24 shrink-0 gap-px self-start sm:w-28 ${team.tiles.length === 0 ? 'hidden' : ''}`}
        style={gridStyle(board.size)}
        aria-hidden
      >
        {team.tiles.map(tile => {
          const state = bingoTileState(tile);
          return (
            <span
              key={tile.tileId}
              className={`aspect-square rounded-[1px] ${bingoTiers.has(tile.tileIndex) ? 'outline outline-1 -outline-offset-1 outline-osrs-gold' : ''}`}
              style={{
                backgroundColor:
                  state === 'complete'
                    ? color
                    : state === 'progress'
                      ? withAlpha(color, 0.35)
                      : '#ffffff0f',
              }}
            />
          );
        })}
      </div>
      <Flex direction="column" gap="1" className="min-w-0">
        <Flex align="center" gap="2">
          <TeamToken
            name={team.name}
            color={color}
            size="sm"
            teamId={team.teamId}
          />
          <Text size="3" className="truncate text-gray-100">
            {team.name}
          </Text>
        </Flex>
        {!preStart && (
          <>
            <Text size="2" className="text-gray-400">
              {ordinal(team.rank)} ·{' '}
              <span className="text-gray-100">{pts(team.points)}</span>
            </Text>
            <Text size="2" className="text-gray-500">
              {team.completedTiles}/{board.tiles.length} tiles
              {team.lines.length > 0 && (
                <>
                  {' · '}
                  <span className="text-osrs-gold">
                    {team.lines.length} bingo
                    {team.lines.length === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </Text>
          </>
        )}
        {team.pendingSubmissions > 0 && (
          <Text size="1" className="text-gray-500">
            {team.pendingSubmissions} pending
          </Text>
        )}
        {team.roster.length > 0 && (
          <Text
            size="1"
            className={`text-sanguine-bright ${preStart ? 'line-clamp-4' : 'line-clamp-2'}`}
          >
            {team.roster.map(({ name, guest }, i) => (
              <span key={i} className={guest ? 'text-gray-400' : undefined}>
                {i > 0 && ', '}
                {name}
              </span>
            ))}
          </Text>
        )}
      </Flex>
    </Link>
  );
}

function TeamBoard({
  team,
  teams,
  board,
  colorByTeamId,
  preStart = false,
  canSubmit = false,
}: {
  team: ITeamView;
  teams: ITeamView[];
  board: IBoardView;
  colorByTeamId: Record<string, string>;
  /** A draft: nobody has a rank or a score yet, and a notice sits above */
  preStart?: boolean;
  /** This is the visitor's own team in a running bingo: tiles take drops */
  canSubmit?: boolean;
}) {
  const color = colorByTeamId[team.teamId] ?? BINGO_TEAM_COLORS[0];
  const bingoTiers = bingoTierByTile(board.lines, team.lines);
  const surroundRem = BOARD_SURROUND_REM + (preStart ? START_NOTICE_REM : 0);

  return (
    <Box>
      <SectionHeading
        title={team.name}
        summary={
          preStart ? undefined : (
            <Text size="2" className="text-gray-500">
              {ordinal(team.rank)} ·{' '}
              <span className="text-gray-100">{pts(team.points)}</span>
              {team.linePoints > 0 &&
                ` (${team.tilePoints} tiles + ${team.linePoints} bingo)`}
            </Text>
          )
        }
      />
      <Box mt="3" className="overflow-x-auto">
        <div
          // A size container, so the grid below can read this width as 100cqw
          style={{
            containerType: 'inline-size',
            // A 5x5 fits a phone whole; a bigger board scrolls sideways there
            // rather than shrinking its tiles any further
            maxWidth: `${board.size * 14}rem`,
            minWidth: `${board.size * BOARD_MIN_TILE_REM}rem`,
          }}
        >
          <div
            className="grid gap-1 sm:gap-1.5"
            style={{
              ...gridStyle(board.size),
              gridTemplateRows: `repeat(${board.size}, minmax(0, 1fr))`,
              width: '100%',
              // Square when the window is tall enough. Otherwise the board keeps
              // its width and the rows get shorter, so it all stays on screen.
              height: `min(100cqw, max(${board.size * BOARD_MIN_ROW_REM}rem, calc(100dvh - ${surroundRem}rem)))`,
              // Only used where the height above is not understood
              aspectRatio: '1',
            }}
          >
            {board.tiles.map(tile => (
              <TeamTile
                key={tile.id}
                tile={tile}
                team={team}
                teams={teams}
                color={color}
                colorByTeamId={colorByTeamId}
                bingoTier={bingoTiers.get(tile.index) ?? null}
                canSubmit={canSubmit}
              />
            ))}
          </div>
        </div>
      </Box>
      <Flex gap="4" wrap="wrap" align="center" mt="2">
        {team.lines.map(line => (
          <Text
            key={`${line.kind}-${line.index}`}
            size="2"
            className="rounded-sm border border-osrs-gold/50 px-2 py-0.5 text-osrs-gold"
          >
            {bingoLineLabel(line)}
            {board.tierCount > 1 && ` T${line.tier}`}
            {line.points > 0 && ` +${line.points}`}
          </Text>
        ))}
        <LegendSwatch label="not started" backgroundColor="#ffffff0f" />
        <LegendSwatch
          label="started"
          backgroundColor={withAlpha(color, STARTED_FILL)}
        />
        <LegendSwatch
          label="complete"
          backgroundColor={withAlpha(color, COMPLETE_FILL)}
        />
        <Flex align="center" gap="1">
          <TierBar
            tiers={LEGEND_TIERS}
            progress={2}
            color={color}
            className="h-1.5 w-9"
          />
          <Text size="1" className="text-gray-500">
            tiers reached
          </Text>
        </Flex>
        <Text size="1" className="text-gray-500">
          <span className="text-osrs-gold">★</span> bingo, a star per tier
        </Text>
        <Text size="1" className="text-gray-500">
          ⏳ pending
        </Text>
      </Flex>
    </Box>
  );
}

// What sits above and below the board on a desktop window (site nav, page header,
// team heading, legend), which the board's height has to leave room for.
const BOARD_SURROUND_REM = 21;
// Rows never get shorter than this, even on a very short window
const BOARD_MIN_ROW_REM = 5.5;
// Nor a tile narrower than this: five across is a 360px phone, less the page's margins
const BOARD_MIN_TILE_REM = 3.5;

// A tile's fill only says started or complete; the bar along its bottom edge
// carries the tiers.
const STARTED_FILL = 0.16;
const COMPLETE_FILL = 0.55;
const LEGEND_TIERS = [{ quantity: 1 }, { quantity: 2 }, { quantity: 3 }];

/** One segment per tier, filled as the team reaches it. */
function TierBar({
  tiers,
  progress,
  color,
  className,
}: {
  tiers: { quantity: number }[];
  progress: number;
  color: string;
  className: string;
}) {
  return (
    <span aria-hidden className={`flex gap-0.5 ${className}`}>
      {bingoTierFills(tiers, progress).map((fill, index) => (
        <span key={index} className="relative flex-1 bg-white/10">
          <span
            className="absolute inset-y-0 left-0"
            style={{ width: `${fill * 100}%`, backgroundColor: color }}
          />
        </span>
      ))}
    </span>
  );
}

function LegendSwatch({
  label,
  backgroundColor,
}: {
  label: string;
  backgroundColor: string;
}) {
  return (
    <Flex align="center" gap="1">
      <span
        aria-hidden
        className="inline-block h-3 w-3 rounded-[1px] border border-white/10"
        style={{ backgroundColor }}
      />
      <Text size="1" className="text-gray-500">
        {label}
      </Text>
    </Flex>
  );
}

const standingOn = (team: ITeamView, tile: IBingoTile): IBingoTileStanding =>
  team.tiles[tile.index] ?? {
    tileId: tile.id,
    tileIndex: tile.index,
    progress: 0,
    tier: 0,
    points: 0,
    complete: false,
    pendingSubmissions: 0,
  };

function TeamTile({
  tile,
  team,
  teams,
  color,
  colorByTeamId,
  bingoTier,
  canSubmit,
}: {
  tile: IBingoTile;
  team: ITeamView;
  teams: ITeamView[];
  color: string;
  colorByTeamId: Record<string, string>;
  /** The tier of the best bingo line through this tile, or null */
  bingoTier: number | null;
  canSubmit: boolean;
}) {
  const standing = standingOn(team, tile);
  const state = bingoTileState(standing);
  const imageUrl =
    tile.imageUrl ?? getTileImageUrl(tile.name, tile.description ?? undefined);
  const drops = team.drops.filter(drop => drop.tileIndex === tile.index);
  // Other teams with progress on this tile, furthest along first
  const others = teams
    .filter(other => other.teamId !== team.teamId)
    .map(other => ({ other, theirs: standingOn(other, tile) }))
    .filter(
      ({ theirs }) => theirs.progress > 0 || theirs.pendingSubmissions > 0,
    )
    .sort((a, b) => b.theirs.progress - a.theirs.progress);

  return (
    <Popover.Root>
      <Popover.Trigger>
        <button
          type="button"
          title={
            tile.description ? `${tile.name}: ${tile.description}` : tile.name
          }
          className={`relative flex flex-col items-center justify-center overflow-hidden rounded-sm p-1 text-center ${
            bingoTier !== null
              ? 'border-2 border-osrs-gold'
              : 'border border-sanguine-red/[0.18]'
          }`}
          style={{
            backgroundColor:
              state === 'complete'
                ? withAlpha(color, COMPLETE_FILL)
                : state === 'progress'
                  ? withAlpha(color, STARTED_FILL)
                  : '#ffffff08',
          }}
        >
          {imageUrl && <TileArt src={imageUrl} />}
          {/* A phone's tile has room for its name, its count and little else:
              the number and the points are in the popover */}
          <span className="absolute left-1 top-0.5 hidden text-xs text-gray-500 sm:inline xl:left-1.5 xl:top-1 xl:text-sm">
            {tile.index + 1}
          </span>
          <span className="absolute right-1 top-0.5 text-[10px] sm:text-xs xl:right-1.5 xl:top-1 xl:text-sm">
            {standing.pendingSubmissions > 0 && (
              <span title="Pending approval">⏳</span>
            )}
            {bingoTier !== null && (
              <span
                className="text-osrs-gold"
                title={`Bingo at tier ${bingoTier}`}
              >
                {bingoStars(bingoTier)}
              </span>
            )}
          </span>
          {/* relative lifts the label above the absolutely-positioned artwork */}
          <span
            className={`relative mb-2.5 line-clamp-3 text-[11px] leading-[1.15] sm:mb-0 sm:line-clamp-none sm:text-sm sm:leading-tight xl:text-base xl:leading-tight ${state === 'untouched' ? 'text-gray-400' : 'text-gray-100'}`}
          >
            {tile.name}
          </span>
          <span className="absolute bottom-2 left-1 hidden text-xs sm:inline xl:bottom-3 xl:left-1.5 xl:text-sm">
            <span
              className={
                standing.points > 0 ? 'text-gray-100' : 'text-gray-600'
              }
            >
              {standing.points}
            </span>
            <span className="text-gray-600">
              /{tile.tiers[tile.tiers.length - 1]?.points ?? 0}
            </span>
          </span>
          <span className="absolute bottom-1.5 right-1 text-[10px] sm:bottom-2 sm:text-xs xl:bottom-3 xl:right-1.5 xl:text-sm">
            {state === 'complete' ? (
              // Backed by a dark disc: a bare tick was lost against the tile's fill
              <span
                title="Complete"
                className="flex h-4 w-4 items-center justify-center rounded-full border border-white/25 bg-[#111113]/85 text-gray-100 sm:h-5 sm:w-5 xl:h-6 xl:w-6"
              >
                <svg
                  viewBox="0 0 16 16"
                  aria-hidden
                  className="h-3/4 w-3/4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3.5 8.5l3 3 6-7" />
                </svg>
              </span>
            ) : tile.quantity > 1 ? (
              // Backed like the tick on a phone, where a long name reaches it
              <span
                className={`rounded-[1px] bg-[#111113]/80 px-0.5 sm:bg-transparent sm:px-0 ${
                  standing.progress > 0 ? 'text-osrs-gold' : 'text-gray-600'
                }`}
              >
                {standing.progress}/{tile.quantity}
              </span>
            ) : null}
          </span>
          <TierBar
            tiers={tile.tiers}
            progress={standing.progress}
            color={color}
            className="absolute inset-x-0 bottom-0 h-1 sm:h-1.5 xl:h-2"
          />
        </button>
      </Popover.Trigger>
      <Popover.Content
        size="1"
        // Never taller than the room the screen has: the form stays reachable
        className="max-h-[var(--radix-popover-content-available-height)] max-w-80 overflow-y-auto"
        // Looking at a tile must not open the drop form's item list, or a phone's keyboard
        onOpenAutoFocus={event => event.preventDefault()}
      >
        <Flex direction="column" gap="1">
          <Text size="1" className="text-gray-600">
            #{tile.index + 1}
          </Text>
          <Text size="2" className="text-gray-100">
            {tile.name}
          </Text>
          {tile.description && (
            <Text size="2" className="text-gray-400">
              {tile.description}
            </Text>
          )}
          <Flex direction="column" className="pt-1">
            {tile.tiers.map(tier => {
              const reached = standing.tier >= tier.tier;
              return (
                <Text
                  key={tier.tier}
                  size="2"
                  className={reached ? 'text-gray-100' : 'text-gray-500'}
                >
                  <span
                    className={reached ? 'text-green-400' : 'text-gray-700'}
                  >
                    {reached ? '✓' : '○'}
                  </span>{' '}
                  {tier.quantity} drop{tier.quantity === 1 ? '' : 's'},{' '}
                  {pts(tier.points)}
                </Text>
              );
            })}
          </Flex>
          <Flex align="center" gap="2" className="pt-1">
            <TeamToken
              name={team.name}
              color={color}
              size="sm"
              teamId={team.teamId}
            />
            <Text size="2" className="text-gray-100">
              {team.name}
            </Text>
            <Text size="2" className="text-osrs-gold">
              {Math.min(standing.progress, tile.quantity)}/{tile.quantity}
            </Text>
            <Text size="1" className="text-gray-500">
              {pts(standing.points)}
              {standing.pendingSubmissions > 0 &&
                ` · ${standing.pendingSubmissions} pending`}
            </Text>
          </Flex>
          {drops.length > 0 && (
            <Flex direction="column" gap="1" className="pl-1">
              {drops.map((drop, i) => (
                <Text key={`${drop.approvedAt}-${i}`} size="1">
                  <span className="text-green-400">✓</span>
                  {drop.item && (
                    <span className="text-gray-100"> {drop.item}</span>
                  )}
                  {drop.submittedBy && (
                    <span className={personNameClass(drop.submittedByGuest)}>
                      {' '}
                      {drop.submittedBy}
                    </span>
                  )}
                  <span className="text-gray-600">
                    {' '}
                    <LocalDate date={drop.approvedAt} format="MMM D" />
                  </span>
                  {drop.note && (
                    <span className="text-gray-400"> “{drop.note}”</span>
                  )}
                </Text>
              ))}
            </Flex>
          )}
          {canSubmit &&
            !standing.complete &&
            (bingoTileQueueFull(standing, tile.quantity) ? (
              <Text
                size="1"
                className="mt-1 w-72 border-t border-gray-800 pt-2 text-gray-400"
              >
                Waiting for approval. This tile takes no more drops until staff
                approve or reject what your team sent.
              </Text>
            ) : (
              <SubmitDropForm tile={tile} />
            ))}
          {others.length > 0 && (
            <Flex
              direction="column"
              gap="1"
              className="mt-1 border-t border-gray-800 pt-2"
            >
              <Text size="1" className="text-gray-600">
                Other teams
              </Text>
              {others.map(({ other, theirs }) => (
                <Flex key={other.teamId} align="center" gap="2">
                  <TeamToken
                    name={other.name}
                    color={colorByTeamId[other.teamId]}
                    teamId={other.teamId}
                    size="sm"
                  />
                  <Text size="2" className="text-gray-300">
                    {other.name}
                  </Text>
                  <Text size="1" className="text-osrs-gold">
                    {Math.min(theirs.progress, tile.quantity)}/{tile.quantity}
                  </Text>
                  {theirs.complete && (
                    <Text size="1" className="text-green-400">
                      ✓
                    </Text>
                  )}
                </Flex>
              ))}
            </Flex>
          )}
        </Flex>
      </Popover.Content>
    </Popover.Root>
  );
}
