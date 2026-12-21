import {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
  ShouldRevalidateFunction,
  Form,
  Link,
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigate,
  useSearchParams,
  data,
  redirect,
} from 'react-router';

import { Fragment, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import dayjs from '~/utils/dayjs';
import { Box, Flex, Select, Table, Tabs, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { ISessionUser, requireBingoAdmin } from '~/services/auth.server';
import { audit } from '~/services/audit.server';
import {
  addBingoTeam,
  cancelBingo,
  createBingo,
  endBingo,
  EventsApiError,
  getAdminBingo,
  getAdminBingos,
  getAdminCapabilities,
  setUpBingoTeamChannels,
  setUpEventServer,
  IAdminBingo,
  removeBingoTeam,
  removeBingoTeamIcon,
  setBingoTeamIcon,
  setBingoTileProgress,
  startBingo,
  updateBingoBoard,
  updateBingoSettings,
  updateBingoTeam,
} from '~/services/events-admin-service.server';
import {
  forgetGuildStructure,
  getBotGuilds,
  getGuildRoles,
  getGuildTextChannels,
  HOME_GUILD_ID,
  IBotGuild,
  IGuildRole,
  IGuildTextChannel,
} from '~/services/discord-admin-service.server';
import {
  getClogCategories,
  getClogItemNames,
} from '~/services/temple-api-service.server';
import { dropSources, IDropSource } from '~/utils/bingo-drop-sources';
import {
  IBingoAdminPage,
  isOutsideAdminIntent,
  outsideAdminPage,
} from '~/utils/bingo-admin-scope';
import { adminBingoPath, bingoPath, bingoRef } from '~/utils/bingo-ref';
import { isOpenBingo, SCREENSHOT_TYPES } from '~/utils/bingo-view';
import {
  bingoTeamColors,
  bingoTeamImages,
  MAX_TEAM_ICON_BYTES,
  parseTeamLook,
  teamIconPath,
} from '~/utils/bingo-teams';
import { eventsApiFailure, getRoster } from '~/services/event-admin.server';
import {
  EVENT_DATE_FORMAT,
  isTabChange,
  parseBingoPage,
  parseMemberIds,
  parseEndDate,
  parseOnOff,
  parsePlannedStart,
  parseRoleId,
  revalidateAfterFailedActions,
} from '~/utils/event-admin-forms';
import {
  BINGO_DEFAULT_SIZE,
  BINGO_SIZES,
  bingoBoardProblems,
  bingoMaxPoints,
  bingoTierCount,
  bingoTilesInPlay,
  emptyBingoTiles,
  fitLineBonuses,
  IBingoBoardInput,
  IBingoTileInput,
  parseBingoBoardPayload,
  resizeBingoTiles,
  tilesLostToResize,
  toBingoTileInputs,
  unnamedBingoTiles,
} from '~/utils/bingo-board';
import { getTileImageUrl } from '~/utils/tile-race-images';
import { Input } from '~/components/input';
import { Label } from '~/components/label';
import type { IPickerMember } from '~/components/MemberPicker';
import {
  BingoBoardBuilder,
  BingoLineBonusFields,
} from '~/components/BingoBoardBuilder';
import {
  ActionErrors,
  AddTeamForm,
  ChannelFields,
  DangerZone,
  EndDateTimeField,
  EventSettingsForm,
  fieldClass,
  RoleSelect,
  SavedNote,
  TeamEditFields,
  usePendingIntent,
} from '~/components/EventAdminForms';
import { SectionHeading, SubsectionHeading } from '~/components/SectionHeading';
import { TeamImagesProvider, TeamToken } from '~/components/TeamToken';
import { BingoPageForm } from '~/components/BingoPageForm';
import { EmptyState } from '~/components/EmptyState';
import {
  proseLinkClass,
  tabContentClass,
  tabTriggerClass,
  zebraStripeClass,
} from '~/utils/styles';
import { LocalDate } from '~/components/LocalDate';
import { plural } from '~/utils/stats-format';

export const meta: MetaFunction<typeof loader> = ({ data }) => [
  { title: `${data?.bingo?.event.name ?? 'Bingo'} | Events Admin` },
];

// A tab is another view of the bingo already loaded
export const shouldRevalidate: ShouldRevalidateFunction = args =>
  !isTabChange(args) && revalidateAfterFailedActions(args);

/**
 * /admin/bingo/<slug> manages that bingo. /admin/bingo is one server's bingo
 * desk: its open bingo, or the form to create one. The server is Sanguine's own
 * unless ?guild= names another the bot is in (where a multi-clan bingo runs).
 */
export async function loader({
  request,
  params,
}: LoaderFunctionArgs): Promise<IBingoAdminPage> {
  const user = await requireBingoAdmin(request, params.slug);
  const page = await readPage(request, params.slug, user);
  return user.isStaff ? page : outsideAdminPage(page);
}

const readPage = async (
  request: Request,
  slug: string | undefined,
  user: ISessionUser,
): Promise<IBingoAdminPage> => {
  try {
    const guilds = await getBotGuilds().catch(() => [] as IBotGuild[]);
    const asked = new URL(request.url).searchParams.get('guild');
    const guildId =
      guilds.find(guild => guild.id === asked)?.id ?? HOME_GUILD_ID;

    const named = slug ? await getAdminBingo(slug) : null;
    if (slug && !named) {
      throw new Response(`No bingo at "${slug}"`, { status: 404 });
    }
    // An ended or cancelled bingo has nothing left to manage
    if (named && !isOpenBingo(named.event)) {
      throw redirect(user.isStaff ? '/admin' : bingoPath(slug));
    }
    // Another server's open bingo lives at its own address
    const elsewhere =
      !slug && guildId !== HOME_GUILD_ID
        ? (await getAdminBingos()).find(
            event => event.guildId === guildId && isOpenBingo(event),
          )
        : undefined;
    if (elsewhere) {
      throw redirect(adminBingoPath(elsewhere.slug));
    }
    const bingo =
      named ?? (guildId === HOME_GUILD_ID ? await getAdminBingo() : null);

    // Same degradation as the tile race screen: a Discord API hiccup leaves raw
    // ids instead of failing the page, and no roster just means the member
    // typeahead only takes raw ids.
    const server = bingo?.event.guildId ?? guildId;
    const [channels, roles, members, sources, maySetUpServer] =
      await Promise.all([
        getGuildTextChannels(server).catch(() => [] as IGuildTextChannel[]),
        getGuildRoles(server).catch(() => [] as IGuildRole[]),
        // The clan's own roster is not read for anyone else
        user.isStaff ? getRoster().catch(() => [] as IPickerMember[]) : [],
        // The collection log, already cached for a day by its own pages. Without
        // it the editor still takes item names typed by hand.
        Promise.all([getClogCategories(), getClogItemNames()])
          .then(([categories, names]) => dropSources(categories, names))
          .catch(() => [] as IDropSource[]),
        // Setting a server up is for whoever the events service names, not for
        // staff at large; asked only where there is a server to set up
        user.isStaff && server !== HOME_GUILD_ID
          ? getAdminCapabilities(user.discordId)
              .then(capabilities => capabilities.serverSetup)
              .catch(() => false)
          : false,
      ]);
    return {
      bingo,
      channels,
      roles,
      members,
      dropSources: sources,
      guilds,
      guildId: server,
      maySetUpServer,
      mayPickApprovers: user.isStaff,
      approversManageBingo: server !== HOME_GUILD_ID,
      // Sanguine's own bingo is the one at /bingo while it is open
      publicPath: bingoPath(
        bingo && server !== HOME_GUILD_ID ? bingo.event.slug : undefined,
      ),
      apiError: null,
    };
  } catch (e) {
    if (e instanceof Response) {
      throw e;
    }
    const message =
      e instanceof EventsApiError ? e.message : 'Events API is unreachable';
    return {
      bingo: null,
      channels: [],
      roles: [],
      members: [],
      dropSources: [],
      guilds: [],
      guildId: HOME_GUILD_ID,
      maySetUpServer: false,
      mayPickApprovers: false,
      approversManageBingo: false,
      publicPath: bingoPath(),
      apiError: message,
    };
  }
};

// A named tile the admin left imageless gets the keyword-guessed artwork
// persisted at save time, as on the tile race board — the Discord bot only
// renders explicit images.
const withGuessedImage = (tile: IBingoTileInput): IBingoTileInput =>
  tile.name && !tile.imageUrl
    ? {
        ...tile,
        imageUrl: getTileImageUrl(tile.name, tile.description) ?? undefined,
      }
    : tile;

// The board builder submits the whole board as JSON in a hidden input. Only its
// shape is checked here; whether it is a legal board is the events API's call.
const parseBoardInput = (formData: FormData): IBingoBoardInput | null => {
  const board = parseBingoBoardPayload(String(formData.get('board') ?? ''));
  return board ? { ...board, tiles: board.tiles.map(withGuessedImage) } : null;
};

const MALFORMED_BOARD = ['The board payload was malformed.'];

export async function action({ request, params }: ActionFunctionArgs) {
  const user = await requireBingoAdmin(request, params.slug);
  const formData = await request.formData();
  const intent = String(formData.get('intent'));
  if (!user.isStaff && !isOutsideAdminIntent(intent)) {
    return data({ intent, errors: ['Not allowed.'] }, { status: 403 });
  }
  const teamName = String(formData.get('team') ?? '').trim();
  // Which bingo every intent but `create` acts on
  const ref = bingoRef(params.slug);
  // Where teams are Discord roles the form has no members to send; the events
  // API is what decides whether this bingo allows that
  const fromRoles = formData.get('fromRoles') === '1';

  // Attempts are audited, not just successes — a rejected override is still an
  // action someone took. The events API logs its own side under the same actor.
  audit('admin.action', {
    area: 'bingo',
    intent,
    ...(params.slug ? { bingo: params.slug } : {}),
    ...(teamName ? { team: teamName } : {}),
    discordId: user.discordId,
    username: user.username,
  });

  try {
    switch (intent) {
      case 'create': {
        const board = parseBoardInput(formData);
        if (!board) {
          return data({ intent, errors: MALFORMED_BOARD }, { status: 400 });
        }
        const endDate = parseEndDate(formData.get('endDate'));
        if (endDate === null) {
          return data(
            {
              intent,
              errors: ['Pick an end date and time that is still ahead.'],
            },
            { status: 400 },
          );
        }
        const guildId = parseRoleId(formData.get('guildId')) ?? HOME_GUILD_ID;
        if (
          guildId !== HOME_GUILD_ID &&
          !(await getBotGuilds()).some(guild => guild.id === guildId)
        ) {
          return data(
            { intent, errors: ['Pick a server the bot is in.'] },
            { status: 400 },
          );
        }
        const approverRoleId = parseRoleId(formData.get('approverRoleId'));
        const submissionsChannelId = parseRoleId(
          formData.get('submissionsChannelId'),
        );
        const created = await createBingo(
          {
            name: String(formData.get('name') ?? '').trim(),
            board,
            approvalsChannelId: String(
              formData.get('approvalsChannelId') ?? '',
            ),
            announcementsChannelId: String(
              formData.get('announcementsChannelId') ?? '',
            ),
            endDate,
            guildId,
            ...(approverRoleId ? { approverRoleId } : {}),
            ...(submissionsChannelId ? { submissionsChannelId } : {}),
            rosterFromRoles: formData.get('rosterFromRoles') === '1',
          },
          user.discordId,
        );
        // Sanguine's own bingo is managed right here; any other at its address
        return guildId === HOME_GUILD_ID
          ? { intent, errors: null }
          : redirect(adminBingoPath(created.slug));
      }
      case 'setupserver': {
        // The events service decides who may, and refuses Sanguine's own server
        const guildId = parseRoleId(formData.get('guildId'));
        if (!guildId) {
          return data({ intent, errors: ['Pick a server.'] }, { status: 400 });
        }
        const setup = await setUpEventServer(guildId, user.discordId);
        // The form below picks from this server's channels and roles
        forgetGuildStructure(guildId);
        return { intent, errors: null, setup };
      }
      case 'updateboard': {
        const board = parseBoardInput(formData);
        if (!board) {
          return data({ intent, errors: MALFORMED_BOARD }, { status: 400 });
        }
        await updateBingoBoard(
          ref,
          { board, version: Number(formData.get('version') ?? 0) },
          user.discordId,
        );
        return { intent, errors: null };
      }
      case 'addteam': {
        const ids = fromRoles
          ? []
          : parseMemberIds(String(formData.get('members') ?? ''));
        if (!fromRoles && !ids?.length) {
          return data(
            { intent, errors: ['Pick at least one member.'] },
            { status: 400 },
          );
        }
        // Bingo teams always have a role: announcements tag it. Where teams
        // are roles, leaving it out asks the events service to make one.
        const roleId = parseRoleId(formData.get('teamRole'));
        if (!fromRoles && !roleId) {
          return data(
            { intent, errors: ['Pick a team role.'] },
            { status: 400 },
          );
        }
        await addBingoTeam(
          ref,
          {
            name: String(formData.get('name') ?? '').trim(),
            memberDiscordIds: ids ?? [],
            ...(roleId ? { roleId } : {}),
          },
          user.discordId,
        );
        return { intent, errors: null };
      }
      case 'editteam': {
        const ids = fromRoles
          ? undefined
          : parseMemberIds(String(formData.get('members') ?? ''));
        const newName = String(formData.get('name') ?? '').trim();
        if (!fromRoles && !ids?.length) {
          return data(
            { intent, errors: ['Pick at least one member.'] },
            { status: 400 },
          );
        }
        if (!newName) {
          return data(
            { intent, errors: ['Team name is required.'] },
            { status: 400 },
          );
        }
        const roleId = parseRoleId(formData.get('teamRole'));
        if (!roleId) {
          return data(
            { intent, errors: ['Pick a team role.'] },
            { status: 400 },
          );
        }
        await updateBingoTeam(
          ref,
          teamName,
          { name: newName, ...(ids ? { memberDiscordIds: ids } : {}), roleId },
          user.discordId,
        );
        return { intent, errors: null };
      }
      case 'removeteam':
        await removeBingoTeam(ref, teamName, user.discordId);
        return { intent, errors: null };
      case 'teamchannels': {
        const { teams } = await setUpBingoTeamChannels(ref, user.discordId);
        return { intent, errors: null, teams };
      }
      case 'teamlook': {
        const { color, icon, errors } = parseTeamLook(formData);
        if (errors.length > 0) {
          return data({ intent, errors }, { status: 400 });
        }
        if (color) {
          await updateBingoTeam(ref, teamName, { color }, user.discordId);
        }
        if (icon) {
          await setBingoTeamIcon(ref, teamName, icon, user.discordId);
        }
        return { intent, errors: null };
      }
      case 'clearteamcolor':
        await updateBingoTeam(ref, teamName, { color: null }, user.discordId);
        return { intent, errors: null };
      case 'removeteamicon':
        await removeBingoTeamIcon(ref, teamName, user.discordId);
        return { intent, errors: null };
      case 'updatesettings': {
        // The end is posted only when its field was changed
        const rawEndDate = formData.get('endDate');
        const endDate = rawEndDate ? parseEndDate(rawEndDate) : undefined;
        if (endDate === null) {
          return data(
            {
              intent,
              errors: ['Pick an end date and time that is still ahead.'],
            },
            { status: 400 },
          );
        }
        // Likewise the start, which can also be cleared
        const start = parsePlannedStart(formData.get('plannedStart'));
        if (start.kind === 'invalid') {
          return data(
            {
              intent,
              errors: ['Pick a start date and time that is still ahead.'],
            },
            { status: 400 },
          );
        }
        // Channels are absent when the Discord channel list failed to load —
        // omit them rather than blanking them.
        const approvalsChannelId = String(
          formData.get('approvalsChannelId') ?? '',
        );
        const announcementsChannelId = String(
          formData.get('announcementsChannelId') ?? '',
        );
        const submissions = formData.get('submissionsChannelId');
        const approvers = formData.get('approverRoleId');
        const autoStart = parseOnOff(formData.getAll('autoStart'));
        const autoEnd = parseOnOff(formData.getAll('autoEnd'));
        const settings = {
          ...(endDate ? { endDate } : {}),
          ...(start.kind === 'set' ? { plannedStart: start.iso } : {}),
          ...(start.kind === 'clear' ? { plannedStart: null } : {}),
          ...(approvalsChannelId ? { approvalsChannelId } : {}),
          ...(announcementsChannelId ? { announcementsChannelId } : {}),
          // "None" posts no id, which clears it
          ...(submissions !== null
            ? { submissionsChannelId: parseRoleId(submissions) }
            : {}),
          // Likewise "Staff only". Who the approvers are is for staff to say.
          ...(user.isStaff && approvers !== null
            ? { approverRoleId: parseRoleId(approvers) }
            : {}),
          // Sent only when the box was changed, like the dates
          ...(autoStart !== undefined ? { autoStart } : {}),
          ...(autoEnd !== undefined ? { autoEnd } : {}),
        };
        if (Object.keys(settings).length > 0) {
          await updateBingoSettings(ref, settings, user.discordId);
        }
        return { intent, errors: null };
      }
      case 'updatepage': {
        const parsed = parseBingoPage({
          rules: String(formData.get('rules') ?? ''),
          linkLabels: formData.getAll('linkLabel').map(String),
          linkUrls: formData.getAll('linkUrl').map(String),
          competition: String(formData.get('competition') ?? ''),
        });
        if ('errors' in parsed) {
          return data({ intent, errors: parsed.errors }, { status: 400 });
        }
        await updateBingoSettings(ref, parsed.page, user.discordId);
        return { intent, errors: null };
      }
      case 'reveal':
        await updateBingoSettings(
          ref,
          { boardRevealed: formData.get('revealed') === '1' },
          user.discordId,
        );
        return { intent, errors: null };
      case 'start':
        await startBingo(ref, user.discordId);
        return { intent, errors: null };
      case 'setprogress': {
        const tileId = String(formData.get('tileId') ?? '');
        const progress = Number(formData.get('progress'));
        if (!/^[0-9a-f]{24}$/i.test(tileId)) {
          return data({ intent, errors: ['Pick a tile.'] }, { status: 400 });
        }
        if (!Number.isInteger(progress) || progress < 0) {
          return data(
            { intent, errors: ['Drops must be a whole number, 0 or more.'] },
            { status: 400 },
          );
        }
        await setBingoTileProgress(
          ref,
          teamName,
          tileId,
          progress,
          user.discordId,
        );
        return { intent, errors: null };
      }
      case 'end':
        await endBingo(ref, user.discordId);
        return { intent, errors: null };
      case 'cancel':
        await cancelBingo(ref, user.discordId);
        return { intent, errors: null };
      default:
        return data({ intent, errors: ['Unknown action'] }, { status: 400 });
    }
  } catch (e) {
    return eventsApiFailure(e, intent, user.isStaff);
  }
}

export default function AdminBingo() {
  const {
    bingo,
    channels,
    roles,
    members,
    guilds,
    guildId,
    maySetUpServer,
    mayPickApprovers,
    approversManageBingo,
    publicPath,
    apiError,
  } = useLoaderData<typeof loader>();

  if (apiError) {
    return (
      <Box>
        <SectionHeading title="Bingo" />
        <Text as="p" size="4" className="mt-4 text-red-400">
          {apiError}. Is the events API running?
        </Text>
      </Box>
    );
  }

  return bingo ? (
    <BingoDashboard
      bingo={bingo}
      channels={channels}
      roles={roles}
      members={members}
      serverName={guilds.find(guild => guild.id === guildId)?.name ?? null}
      maySetUpServer={maySetUpServer}
      approverRole={
        mayPickApprovers
          ? {
              roles,
              roleId: bingo.event.approverRoleId,
              managesBingo: approversManageBingo,
            }
          : undefined
      }
      publicPath={publicPath}
    />
  ) : (
    // Keyed by server: its channels and roles are another server's entirely
    <CreateBingoForm
      key={guildId}
      maySetUpServer={maySetUpServer}
      channels={channels}
      roles={roles}
      guilds={guilds}
      guildId={guildId}
    />
  );
}

const pts = (points: number) => `${points} pt${points === 1 ? '' : 's'}`;

/**
 * The board under construction: grid size, tiles, and bingo bonuses, plus the
 * payload and the problems derived from them. `live` is a running bingo, where
 * the grid size is fixed and every tile needs a name. `onEdit` hears each change.
 */
const useBoardDraft = (
  initial: IBingoBoardInput,
  { live, onEdit }: { live: boolean; onEdit?: () => void },
) => {
  const [size, setSize] = useState(initial.size);
  const [tiles, setTiles] = useState(initial.tiles);
  const [lineBonuses, setLineBonuses] = useState(initial.lineBonuses);

  const tierCount = bingoTierCount(tiles);
  const board: IBingoBoardInput = {
    size,
    // Always one bonus per reachable tier, so deepening or flattening the
    // board never leaves a bonus the API would refuse
    lineBonuses: fitLineBonuses(lineBonuses, tierCount),
    tiles,
  };

  const resize = (nextSize: number) => {
    const lost = tilesLostToResize(tiles, size, nextSize);
    if (
      lost.length &&
      !confirm(
        `Shrinking to ${nextSize}x${nextSize} drops ${lost.length} named tile${lost.length === 1 ? '' : 's'}: ${lost.map(tile => tile.name).join(', ')}. Continue?`,
      )
    ) {
      return;
    }
    setTiles(resizeBingoTiles(tiles, size, nextSize));
    setSize(nextSize);
    onEdit?.();
  };

  return {
    board,
    tierCount,
    unnamed: unnamedBingoTiles(tiles),
    problems: bingoBoardProblems(board, { requireNames: live }),
    setTiles: (next: IBingoTileInput[]) => {
      setTiles(next);
      onEdit?.();
    },
    setLineBonuses: (next: number[]) => {
      setLineBonuses(next);
      onEdit?.();
    },
    resize,
  };
};

function BoardSizeSelect({
  size,
  onChange,
}: {
  size: number;
  onChange: (size: number) => void;
}) {
  return (
    <div className={fieldClass}>
      <Label className="text-lg" htmlFor="boardSize">
        Grid
      </Label>
      <Select.Root
        value={String(size)}
        onValueChange={value => onChange(Number(value))}
      >
        <Select.Trigger id="boardSize" className="w-fit min-w-28" />
        <Select.Content>
          {BINGO_SIZES.map(option => (
            <Select.Item key={option} value={String(option)}>
              {option} x {option}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </div>
  );
}

function BoardSummary({
  board,
  unnamed,
}: {
  board: IBingoBoardInput;
  unnamed: number[];
}) {
  return (
    <Text size="3" className="text-gray-500">
      {board.tiles.length} tiles, up to{' '}
      <span className="text-gray-300">{pts(bingoMaxPoints(board))}</span> per
      team.{' '}
      {unnamed.length > 0 && (
        <>
          <span className="text-osrs-gold">{unnamed.length}</span> still
          unnamed.
        </>
      )}
    </Text>
  );
}

/**
 * Which server the bingo runs in. Sanguine's own by default; another one the
 * bot was invited to is where a multi-clan bingo lives. Changing it reloads the
 * form, since the channels and roles below belong to the server.
 */
function ServerSelect({
  guilds,
  guildId,
}: {
  guilds: IBotGuild[];
  guildId: string;
}) {
  const navigate = useNavigate();
  return (
    <div className={fieldClass}>
      <Label className="text-lg" htmlFor="server">
        Discord server
      </Label>
      <Select.Root
        value={guildId}
        onValueChange={id => navigate(`?guild=${id}`, { replace: true })}
      >
        <Select.Trigger id="server" className="min-w-56" />
        <Select.Content>
          {guilds.map(guild => (
            <Select.Item key={guild.id} value={guild.id}>
              {guild.name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Root>
    </div>
  );
}

/**
 * Makes a server the bot was invited to ready for a bingo between clans. Shown
 * only to whoever the events service lets do it.
 */
function ServerSetup({
  guildId,
  serverName,
}: {
  guildId: string;
  serverName: string;
}) {
  const actionData = useActionData<typeof action>();
  const pending = usePendingIntent() === 'setupserver';
  const mine = actionData?.intent === 'setupserver' ? actionData : null;
  const setup = mine && 'setup' in mine ? mine.setup : null;
  const state = (created: boolean) => (created ? 'created' : 'already there');

  return (
    <Box>
      <SectionHeading title="Server setup" summary={serverName} />
      <Text as="p" size="3" className="mt-2 text-gray-400">
        Gets this server ready for a bingo between clans: newcomers see only
        #welcome, and the Staff role and the shared channels are made, each
        under its category. A channel already there is kept as it is and moved
        under its category. Safe to run again.
      </Text>
      <Form
        method="post"
        className="mt-3"
        onSubmit={event => {
          if (
            !confirm(
              `Set up ${serverName}? Everyone without a team role will see only #welcome.`,
            )
          ) {
            event.preventDefault();
          }
        }}
      >
        <input type="hidden" name="intent" value="setupserver" />
        <input type="hidden" name="guildId" value={guildId} />
        <Button type="submit" loading={pending}>
          Set up this server
        </Button>
      </Form>
      {mine?.errors && <ActionErrors errors={mine.errors} />}
      {setup && (
        <Text as="p" size="3" className="mt-3 text-gray-300">
          @everyone:{' '}
          {setup.everyoneHidden
            ? 'View Channels switched off'
            : 'already without View Channels'}
          . Staff role: {state(setup.staffRole.created)}.{' '}
          {setup.channels
            .map(channel => `${channel.name}: ${state(channel.created)}`)
            .join(', ')}
          . The bot adds its bingo commands by itself.
        </Text>
      )}
    </Box>
  );
}

/**
 * Gives every team its private category of channels in the bingo's server: for
 * a team added with a role of its own, or before teams had them.
 */
function TeamChannels() {
  const actionData = useActionData<typeof action>();
  const pending = usePendingIntent() === 'teamchannels';
  const mine = actionData?.intent === 'teamchannels' ? actionData : null;
  const teams = mine && 'teams' in mine ? mine.teams : null;

  return (
    <Box mt="6" className="max-w-xl">
      <Text as="p" size="4" className="text-osrs-orange">
        Team channels
      </Text>
      <Text as="p" size="3" className="mt-1 text-gray-400">
        A team has a private category in Discord with #team-chat, #planning,
        #groups and a voice channel. A team added without a role gets them by
        itself. This makes whatever a team is missing and leaves the rest alone.
      </Text>
      <Form method="post" className="mt-3">
        <input type="hidden" name="intent" value="teamchannels" />
        <Button type="submit" loading={pending}>
          Make team channels
        </Button>
      </Form>
      {mine?.errors && <ActionErrors errors={mine.errors} />}
      {teams && (
        <Text as="p" size="3" className="mt-3 text-gray-300">
          {teams
            .map(team => {
              const made = team.channels
                .filter(channel => channel.created)
                .map(channel => channel.name);
              return `${team.name}: ${
                made.length > 0 ? `made ${made.join(', ')}` : 'nothing missing'
              }`;
            })
            .join('. ')}
          .
        </Text>
      )}
    </Box>
  );
}

function CreateBingoForm({
  channels,
  roles,
  guilds,
  guildId,
  maySetUpServer,
}: {
  channels: IGuildTextChannel[];
  roles: IGuildRole[];
  guilds: IBotGuild[];
  guildId: string;
  maySetUpServer: boolean;
}) {
  const actionData = useActionData<typeof action>();
  const { dropSources } = useLoaderData<typeof loader>();
  const submitting = usePendingIntent() === 'create';
  const serverName = guilds.find(guild => guild.id === guildId)?.name;
  const draft = useBoardDraft(
    {
      size: BINGO_DEFAULT_SIZE,
      lineBonuses: [],
      tiles: emptyBingoTiles(BINGO_DEFAULT_SIZE),
    },
    { live: false },
  );

  return (
    <Box>
      {maySetUpServer && serverName && (
        <Box className="mb-8">
          <ServerSetup guildId={guildId} serverName={serverName} />
        </Box>
      )}
      <SectionHeading
        title="New bingo"
        summary={`no bingo is open in ${serverName ?? 'this server'}`}
      />
      <Form method="post" className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="intent" value="create" />
        <input type="hidden" name="guildId" value={guildId} />
        <input type="hidden" name="board" value={JSON.stringify(draft.board)} />
        <SubsectionHeading title="The event" />
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="name">
            Event name
          </Label>
          <Input
            id="name"
            name="name"
            required
            maxLength={100}
            className="max-w-xl text-lg"
            placeholder="Sanguine Winter Bingo"
          />
        </div>
        <EndDateTimeField id="endDate" required />
        <SubsectionHeading title="Discord" />
        <Flex gap="4" wrap="wrap">
          {guilds.length > 1 && (
            <ServerSelect guilds={guilds} guildId={guildId} />
          )}
          <ChannelFields channels={channels} submissionsChannelId={null} />
        </Flex>
        <Flex gap="4" wrap="wrap" align="end">
          <div className={fieldClass}>
            <Label className="text-lg" htmlFor="approverRoleId">
              Approver role
            </Label>
            <RoleSelect
              id="approverRoleId"
              name="approverRoleId"
              roles={roles}
              noneLabel="Staff only"
            />
          </div>
          <label className="flex items-center gap-2 pb-1 text-lg text-gray-300">
            <input type="checkbox" name="rosterFromRoles" value="1" />
            Teams are Discord roles
          </label>
        </Flex>
        <Text size="3" className="text-gray-500">
          For a bingo between clans: each team is a role in the server, players
          join from a panel the bot posts, and the approver role lets people
          from every clan approve drops and manage the bingo on this site.
        </Text>
        <SubsectionHeading title="Board" />
        <div className={fieldClass}>
          <BoardSummary board={draft.board} unnamed={draft.unnamed} />
          <Text size="3" className="text-gray-500">
            The draft can be saved with tiles still unnamed and finished later.
            The public page shows no tiles until you reveal the board, and
            nothing can be submitted until you start the bingo.
          </Text>
          <BingoBoardBuilder
            size={draft.board.size}
            tiles={draft.board.tiles}
            onChange={draft.setTiles}
            dropSources={dropSources}
          >
            <BoardSizeSelect size={draft.board.size} onChange={draft.resize} />
            <BingoLineBonusFields
              tierCount={draft.tierCount}
              lineBonuses={draft.board.lineBonuses}
              onChange={draft.setLineBonuses}
            />
          </BingoBoardBuilder>
        </div>
        {draft.problems.length > 0 && <ActionErrors errors={draft.problems} />}
        {actionData?.intent === 'create' && actionData.errors && (
          <ActionErrors errors={actionData.errors} />
        )}
        <Button
          variant="primary"
          size="md"
          type="submit"
          loading={submitting}
          disabled={draft.problems.length > 0}
          className="w-fit"
        >
          {submitting ? 'Creating…' : 'Create bingo (draft)'}
        </Button>
      </Form>
    </Box>
  );
}

const TAB_LABELS = {
  overview: 'Overview',
  teams: 'Teams',
  board: 'Board',
  rules: 'Rules and links',
  settings: 'Settings',
} as const;

type DashboardTab = keyof typeof TAB_LABELS;

const DASHBOARD_TABS = Object.keys(TAB_LABELS) as DashboardTab[];

/** A link to another tab of the dashboard. */
function TabLink({
  tab,
  children,
}: {
  tab: DashboardTab;
  children: ReactNode;
}) {
  return (
    <Link
      to={`?tab=${tab}`}
      replace
      preventScrollReset
      className={`${proseLinkClass} shrink-0 text-base`}
    >
      {children}
    </Link>
  );
}

function BingoDashboard({
  bingo,
  channels,
  roles,
  members,
  serverName,
  maySetUpServer,
  approverRole,
  publicPath,
}: {
  bingo: IAdminBingo;
  channels: IGuildTextChannel[];
  roles: IGuildRole[];
  members: IPickerMember[];
  /** The Discord server it runs in, when the bot could say */
  serverName: string | null;
  maySetUpServer: boolean;
  /** The settings form's approver role picker, for those who may choose it */
  approverRole: Parameters<typeof EventSettingsForm>[0]['approverRole'];
  publicPath: string;
}) {
  const actionData = useActionData<typeof action>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { event, board, standings } = bingo;
  // The board version holding unsaved edits: a save moves the version on
  const [editedVersion, setEditedVersion] = useState<number | null>(null);
  const boardEdited = editedVersion === board.version;
  const draft = event.status === 'DRAFT';
  const running = event.status === 'ACTIVE';
  const tab =
    DASHBOARD_TABS.find(key => key === searchParams.get('tab')) ?? 'overview';
  // The tab is part of the address, so a save or a reload comes back to it
  const openTab = (next: string) =>
    setSearchParams(
      params => {
        params.set('tab', next);
        return params;
      },
      { replace: true, preventScrollReset: true },
    );
  // A running event's end is real; a draft's is only real once staff pinned it
  const hasRealEnd = !draft || event.fixedEnd === true;
  const pending = standings.reduce(
    (sum, standing) => sum + standing.pendingSubmissions,
    0,
  );
  const errorsOf = (...intents: string[]) =>
    actionData && intents.includes(actionData.intent)
      ? actionData.errors
      : null;
  const saved = (intent: string) =>
    actionData?.intent === intent && !actionData.errors;
  const colorByTeamId = bingoTeamColors(standings);
  const tabSuffix: Partial<Record<DashboardTab, string>> = {
    teams: ` (${standings.length})`,
    board: boardEdited ? ' (unsaved)' : '',
  };

  return (
    <TeamImagesProvider
      value={bingoTeamImages(
        standings.map(standing => ({
          teamId: standing.teamId,
          icon: teamIconPath(standing),
        })),
      )}
    >
      <SectionHeading
        title={event.name}
        summary={
          <Flex gap="4" wrap="wrap">
            <Link to={publicPath} className={proseLinkClass}>
              Public page →
            </Link>
            {!draft && (
              <Link to={`${publicPath}/stats`} className={proseLinkClass}>
                Stats →
              </Link>
            )}
          </Flex>
        }
      />
      <Text as="p" size="3" className="mb-4 mt-2 text-gray-400">
        {draft ? (
          <>
            <span className="text-gray-100">Draft.</span> Players cannot send in
            drops until it starts.
          </>
        ) : event.timeUp ? (
          <>
            <span className="text-osrs-gold">Time is up.</span> No more drops
            are taken, and it ends once staff have resolved the{' '}
            <span className="text-gray-100">{pending}</span> still waiting.
          </>
        ) : (
          <>
            <span className="text-green-400">Running.</span> Ends{' '}
            <span className="text-gray-100">
              <LocalDate date={event.endDate} format={EVENT_DATE_FORMAT} />
            </span>
            {event.autoEnd ? ', by itself' : ''}.{' '}
            {pending > 0 ? (
              <>
                <span className="text-gray-100">{pending}</span> drop
                {pending === 1 ? ' is' : 's are'} waiting for approval.
              </>
            ) : (
              'Nothing is waiting on staff.'
            )}
          </>
        )}
      </Text>

      {/* Manual: a click also focuses the tab, and activating on focus would
          navigate to the same address a second time, which is a reload */}
      <Tabs.Root value={tab} onValueChange={openTab} activationMode="manual">
        <Tabs.List
          size="2"
          className="mb-5 flex-wrap border-b border-gray-700 shadow-none"
        >
          {DASHBOARD_TABS.map(key => (
            <Tabs.Trigger key={key} value={key} className={tabTriggerClass}>
              {TAB_LABELS[key]}
              {tabSuffix[key]}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        {/* Every panel stays mounted, so a half-edited board or form survives
            a look at another tab */}
        <Tabs.Content value="overview" forceMount className={tabContentClass}>
          <Flex direction="column" gap="6">
            {draft && (
              <StartChecklist
                bingo={bingo}
                hasRealEnd={hasRealEnd}
                errors={errorsOf('start', 'reveal')}
              />
            )}
            {standings.length > 0 && !draft && (
              <StandingsSummary bingo={bingo} colorByTeamId={colorByTeamId} />
            )}
            <BingoFacts
              bingo={bingo}
              channels={channels}
              roles={roles}
              serverName={serverName}
              hasRealEnd={hasRealEnd}
            />
          </Flex>
        </Tabs.Content>

        <Tabs.Content value="teams" forceMount className={tabContentClass}>
          {standings.length === 0 ? (
            <EmptyState>No teams yet. Add the first one below.</EmptyState>
          ) : (
            <Box className="border-t border-gray-800">
              {standings.map(standing => (
                <TeamRow
                  key={standing.teamId}
                  standing={standing}
                  color={colorByTeamId[standing.teamId]}
                  board={board}
                  running={running}
                  roles={roles}
                  members={members}
                  fromRoles={event.rosterFromRoles}
                />
              ))}
            </Box>
          )}
          <AddTeamForm
            roles={roles}
            members={members}
            roleRequired
            fromRoles={event.rosterFromRoles}
            errors={errorsOf('addteam')}
          />
          {event.rosterFromRoles && standings.length > 0 && <TeamChannels />}
        </Tabs.Content>

        <Tabs.Content value="board" forceMount className={tabContentClass}>
          {/* Keyed by version: a clean save bumps it and re-seeds the builder
              from the saved board, so tiles that were new pick up their ids
              before the next edit (on a running bingo an id-less tile reads as
              a replacement). */}
          <EditBoardSection
            key={board.version}
            board={board}
            live={running}
            lockedTileIds={bingoTilesInPlay(standings)}
            edited={boardEdited}
            onEdit={() => setEditedVersion(board.version)}
            saved={saved('updateboard')}
            errors={errorsOf('updateboard')}
          />
        </Tabs.Content>

        <Tabs.Content value="rules" forceMount className={tabContentClass}>
          <BingoPageForm
            rules={event.rules ?? null}
            links={event.links ?? []}
            womCompetitionId={event.womCompetitionId ?? null}
            errors={errorsOf('updatepage')}
          />
          <SavedNote show={saved('updatepage')} />
        </Tabs.Content>

        <Tabs.Content value="settings" forceMount className={tabContentClass}>
          <Flex direction="column" gap="6">
            <Box>
              <EventSettingsForm
                endDate={hasRealEnd ? event.endDate : undefined}
                plannedStart={draft ? event.plannedStart ?? null : undefined}
                channels={channels}
                approvalsChannelId={bingo.channels.approvalsChannelId}
                announcementsChannelId={bingo.channels.announcementsChannelId}
                submissionsChannelId={
                  bingo.channels.submissionsChannelId ?? null
                }
                autoStart={draft ? !!event.autoStart : undefined}
                autoEnd={!!event.autoEnd}
                approverRole={approverRole}
                errors={errorsOf('updatesettings')}
              />
              <SavedNote show={saved('updatesettings')} />
            </Box>
            {maySetUpServer && serverName && (
              <ServerSetup guildId={event.guildId} serverName={serverName} />
            )}
            <DangerZone
              noun="bingo"
              pendingSubmissions={pending}
              errors={errorsOf('end', 'cancel')}
            />
          </Flex>
        </Tabs.Content>
      </Tabs.Root>
    </TeamImagesProvider>
  );
}

const STEP_STATE = {
  ready: { label: 'Ready', tone: 'text-green-400' },
  todo: { label: 'To do', tone: 'text-sanguine-bright' },
  optional: { label: 'Optional', tone: 'text-gray-500' },
} as const;

interface IStartStep {
  state: keyof typeof STEP_STATE;
  text: ReactNode;
  /** Where it is fixed */
  tab: DashboardTab;
}

/**
 * What a draft still needs before it can start, each with the tab that fixes
 * it, over the Start button. "To do" is what the events service would refuse
 * the start for.
 */
function StartChecklist({
  bingo,
  hasRealEnd,
  errors,
}: {
  bingo: IAdminBingo;
  hasRealEnd: boolean;
  errors: string[] | null;
}) {
  const pendingIntent = usePendingIntent();
  const { event, board, standings } = bingo;
  const unnamed = unnamedBingoTiles(board.tiles);
  const endPassed = hasRealEnd && !dayjs(event.endDate).isAfter(dayjs());
  const steps: IStartStep[] = [
    {
      state: unnamed.length ? 'todo' : 'ready',
      text: unnamed.length
        ? `${unnamed.length} ${plural(unnamed.length, 'tile')} still unnamed: ${unnamed
            .slice(0, 8)
            .map(n => `#${n}`)
            .join(', ')}${unnamed.length > 8 ? '…' : ''}`
        : 'Every tile has a name',
      tab: 'board',
    },
    {
      state: standings.length ? 'ready' : 'todo',
      text: standings.length
        ? `${standings.length} ${plural(standings.length, 'team')}`
        : 'No teams yet',
      tab: 'teams',
    },
    {
      state: endPassed ? 'todo' : 'ready',
      text: endPassed ? (
        'The end time has already passed'
      ) : hasRealEnd ? (
        <>
          Ends <LocalDate date={event.endDate} format={EVENT_DATE_FORMAT} />
        </>
      ) : (
        'Runs for its planned length once started'
      ),
      tab: 'settings',
    },
    {
      state: 'optional',
      text: event.plannedStart ? (
        <>
          Start time on the public page:{' '}
          <LocalDate date={event.plannedStart} format={EVENT_DATE_FORMAT} />
          {event.autoStart ? ', and it starts by itself then' : ''}
        </>
      ) : (
        'No start time on the public page'
      ),
      tab: 'settings',
    },
    {
      state: 'optional',
      text:
        event.rules || event.links?.length
          ? 'Rules and links are written'
          : 'No rules or links written',
      tab: 'rules',
    },
  ];
  const ready = steps.every(step => step.state !== 'todo');

  return (
    <Box>
      <SectionHeading
        title="Before it can start"
        summary={
          <Text size="3" className="text-gray-400">
            {ready ? 'ready to start' : 'not ready yet'}
          </Text>
        }
      />
      {steps.map((step, index) => (
        <Flex
          key={index}
          gap="3"
          align="baseline"
          className="border-b border-gray-800 py-2"
        >
          <Text
            size="2"
            className={`w-16 shrink-0 ${STEP_STATE[step.state].tone}`}
          >
            {STEP_STATE[step.state].label}
          </Text>
          <Text size="3" className="min-w-0 flex-1 text-gray-200">
            {step.text}
          </Text>
          <TabLink tab={step.tab}>{TAB_LABELS[step.tab]} →</TabLink>
        </Flex>
      ))}
      <Form method="post" className="mt-3">
        <input type="hidden" name="intent" value="reveal" />
        <input
          type="hidden"
          name="revealed"
          value={board.revealed ? '0' : '1'}
        />
        <Flex align="center" gap="3" wrap="wrap">
          <Button
            type="submit"
            disabled={pendingIntent !== null}
            loading={pendingIntent === 'reveal'}
          >
            {board.revealed ? 'Hide the board' : 'Reveal the board'}
          </Button>
          <Text size="3" className="text-gray-500">
            {board.revealed
              ? 'The public page shows the board.'
              : 'The public page shows no tiles until you reveal the board or start the bingo.'}
          </Text>
        </Flex>
      </Form>
      <Form
        method="post"
        className="mt-3"
        onSubmit={e => {
          if (
            !confirm(
              'Start the bingo now? The kickoff is announced in Discord and submissions open. This uses the board as last saved: unsaved board edits are not included.',
            )
          )
            e.preventDefault();
        }}
      >
        <input type="hidden" name="intent" value="start" />
        <Flex align="center" gap="3" wrap="wrap">
          <Button
            variant="primary"
            size="md"
            type="submit"
            disabled={pendingIntent !== null || !ready}
            loading={pendingIntent === 'start'}
          >
            {pendingIntent === 'start'
              ? 'Starting bingo…'
              : 'Start bingo and open submissions'}
          </Button>
          {!ready && (
            <Text size="3" className="text-gray-500">
              Finish what is marked To do first.
            </Text>
          )}
        </Flex>
      </Form>
      {errors && <ActionErrors errors={errors} />}
    </Box>
  );
}

/** How the bingo is set up, read at a glance. Changed under Board and Settings. */
function BingoFacts({
  bingo,
  channels,
  roles,
  serverName,
  hasRealEnd,
}: {
  bingo: IAdminBingo;
  channels: IGuildTextChannel[];
  roles: IGuildRole[];
  serverName: string | null;
  hasRealEnd: boolean;
}) {
  const { event, board } = bingo;
  const channelName = (id: string) =>
    `#${channels.find(channel => channel.id === id)?.name ?? id}`;
  const approverRole = roles.find(role => role.id === event.approverRoleId);
  const plannedDays = Math.max(
    1,
    Math.round(dayjs(event.endDate).diff(dayjs(event.startDate), 'day', true)),
  );
  const facts: [string, ReactNode][] = [
    ['Discord server', serverName],
    [
      'Board',
      `${board.size}x${board.size}, up to ${pts(board.maxPoints)} per team`,
    ],
    [
      'Bingo bonus',
      board.lineBonuses.length
        ? board.lineBonuses
            .map((bonus, tier) =>
              board.lineBonuses.length > 1
                ? `tier ${tier + 1} ${pts(bonus)}`
                : pts(bonus),
            )
            .join(', ')
        : 'none',
    ],
    [
      'Ends',
      hasRealEnd ? (
        <>
          <LocalDate date={event.endDate} format={EVENT_DATE_FORMAT} />
          {event.autoEnd ? ', by itself' : ', when staff end it'}
        </>
      ) : (
        // A draft planned as a length: its stored dates are stale (pinned at
        // creation) until it starts, so show the plan, not the dates.
        `${plannedDays} ${plural(plannedDays, 'day')} after it starts`
      ),
    ],
    ['Approvals', channelName(bingo.channels.approvalsChannelId)],
    ['Announcements', channelName(bingo.channels.announcementsChannelId)],
    [
      'Submitted drops',
      bingo.channels.submissionsChannelId
        ? channelName(bingo.channels.submissionsChannelId)
        : 'not posted anywhere',
    ],
    [
      'Who approves',
      event.approverRoleId
        ? `staff and @${approverRole?.name ?? event.approverRoleId}`
        : 'staff',
    ],
    [
      'Teams',
      event.rosterFromRoles
        ? 'Discord roles: players join from the panel'
        : 'picked by staff',
    ],
  ];

  return (
    <Box>
      <SectionHeading title="Setup" />
      <dl className="mt-2 grid grid-cols-[8.5rem_1fr] gap-x-4 gap-y-1.5 text-base">
        {facts.map(
          ([label, value]) =>
            value && (
              <Fragment key={label}>
                <dt className="text-gray-500">{label}</dt>
                <dd className="min-w-0 break-words text-gray-100">{value}</dd>
              </Fragment>
            ),
        )}
      </dl>
    </Box>
  );
}

/** Where every team stands, read only: managing them is the Teams tab. */
function StandingsSummary({
  bingo,
  colorByTeamId,
}: {
  bingo: IAdminBingo;
  colorByTeamId: Record<string, string>;
}) {
  const { board, standings } = bingo;
  const headerClass = 'text-osrs-orange';
  // A zero is dimmed, as in every table on the site
  const count = (value: number) => (value ? 'text-gray-100' : 'text-gray-600');
  return (
    <Box>
      <SectionHeading
        title="Standings"
        summary={<TabLink tab="teams">Manage teams →</TabLink>}
      />
      <Table.Root size="2" mt="1">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeaderCell className={headerClass}>
              Team
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell justify="end" className={headerClass}>
              Points
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell
              justify="end"
              className={`hidden sm:table-cell ${headerClass}`}
            >
              Tiles
            </Table.ColumnHeaderCell>
            <Table.ColumnHeaderCell justify="end" className={headerClass}>
              Waiting
            </Table.ColumnHeaderCell>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {standings.map(standing => (
            <Table.Row key={standing.teamId} className={zebraStripeClass}>
              <Table.Cell>
                <Flex align="center" gap="2">
                  <Text size="2" className="w-5 text-gray-600">
                    {standing.rank}.
                  </Text>
                  <TeamToken
                    name={standing.name}
                    color={colorByTeamId[standing.teamId]}
                    size="sm"
                    teamId={standing.teamId}
                  />
                  <Text size="2" className="text-gray-100">
                    {standing.name}
                  </Text>
                </Flex>
              </Table.Cell>
              <Table.Cell justify="end">
                <Text size="2" className={count(standing.points)}>
                  {standing.points}
                </Text>
              </Table.Cell>
              <Table.Cell justify="end" className="hidden sm:table-cell">
                <Text size="2" className="whitespace-nowrap text-gray-400">
                  <span className={count(standing.completedTiles)}>
                    {standing.completedTiles}
                  </span>{' '}
                  / {board.tileCount}
                </Text>
              </Table.Cell>
              <Table.Cell justify="end">
                <Text size="2" className={count(standing.pendingSubmissions)}>
                  {standing.pendingSubmissions}
                </Text>
              </Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

/** What the Manage panel says once one of its forms went through */
const TEAM_SAVED: Record<string, string> = {
  editteam: 'Team saved.',
  teamlook: 'Colour and picture saved.',
  clearteamcolor: 'Back to the colour the site picked.',
  removeteamicon: 'Picture removed.',
  setprogress: 'Tile corrected.',
};

/**
 * One team: who it is and where it stands, with everything staff can do to it
 * behind Manage. The panel's forms share one fetcher, so one of them runs at a
 * time and the panel says what came of it.
 */
function TeamRow({
  standing,
  color,
  board,
  running,
  roles,
  members,
  fromRoles,
}: {
  standing: IAdminBingo['standings'][number];
  /** The colour the public pages draw the team in */
  color: string;
  board: IAdminBingo['board'];
  running: boolean;
  roles: IGuildRole[];
  members: IPickerMember[];
  /** The roster follows the team's Discord role */
  fromRoles: boolean;
}) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== 'idle';
  // Which of this row's actions is in flight: the clicked button gets the
  // spinner while its siblings just disable.
  const rowIntent = busy
    ? String(fetcher.formData?.get('intent') ?? '') || null
    : null;
  const [managing, setManaging] = useState(false);

  const nicknameById = useMemo(
    () => new Map(members.map(m => [m.discordId, m.nickname])),
    [members],
  );
  // Where teams are roles, the name each player joined with comes first: most
  // of them are from other clans and not in the roster at all
  const roster = standing.memberDiscordIds.map(id => ({
    id,
    name: standing.memberNames?.[id] ?? nicknameById.get(id) ?? id,
    // Red is for the clan's own; a player from another clan reads gray
    guest: fromRoles && !nicknameById.has(id),
  }));

  return (
    <Box className={`border-b border-gray-800 px-2 py-3 ${zebraStripeClass}`}>
      <Flex align="start" justify="between" gap="3">
        <Flex align="start" gap="3" className="min-w-0">
          <TeamToken
            name={standing.name}
            color={color}
            teamId={standing.teamId}
          />
          <Box className="min-w-0">
            <Text as="div" size="4" className="text-gray-100">
              <span className="mr-2 text-gray-600">{standing.rank}.</span>
              {standing.name}
              {standing.roleId && (
                <span className="ml-2 text-base text-gray-400">
                  @
                  {roles.find(role => role.id === standing.roleId)?.name ??
                    standing.roleId}
                </span>
              )}
            </Text>
            <Text as="div" size="3" className="text-gray-400">
              <span className="text-gray-100">{pts(standing.points)}</span>
              {standing.linePoints > 0 &&
                ` (${standing.tilePoints} tiles + ${standing.linePoints} bingo)`}
              , <span className="text-gray-100">{standing.completedTiles}</span>{' '}
              / {board.tileCount} tiles
              {standing.lines.length > 0 && (
                <>
                  ,{' '}
                  <span className="text-osrs-gold">
                    {standing.lines.length}
                  </span>{' '}
                  {plural(standing.lines.length, 'bingo')}
                </>
              )}
              {standing.pendingSubmissions > 0 && (
                <>
                  ,{' '}
                  <span className="text-gray-100">
                    {standing.pendingSubmissions}
                  </span>{' '}
                  waiting
                </>
              )}
            </Text>
            <Text as="div" size="3" className="text-sanguine-bright">
              {roster.length === 0 ? (
                <span className="text-gray-600">Nobody on the team yet</span>
              ) : (
                roster.map(({ id, name, guest }, i) => (
                  <span
                    key={id}
                    className={guest ? 'text-gray-400' : undefined}
                  >
                    {i > 0 && ', '}
                    {name}
                  </span>
                ))
              )}
            </Text>
          </Box>
        </Flex>
        <Button
          variant={managing ? 'primary' : 'default'}
          type="button"
          aria-expanded={managing}
          onClick={() => setManaging(current => !current)}
        >
          {managing ? 'Close' : 'Manage'}
        </Button>
      </Flex>
      {managing && (
        <Box className="mt-3 border-t border-gray-800 pt-3">
          <Box className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
            <fetcher.Form method="post" className="flex flex-col gap-3">
              <SubsectionHeading
                title={fromRoles ? 'Name and role' : 'Name, members and role'}
              />
              <input type="hidden" name="intent" value="editteam" />
              <input type="hidden" name="team" value={standing.name} />
              <TeamEditFields
                teamId={standing.teamId}
                name={standing.name}
                memberDiscordIds={standing.memberDiscordIds}
                roleId={standing.roleId}
                roles={roles}
                members={members}
                roleRequired
                fromRoles={fromRoles}
              />
              <Button
                variant="primary"
                type="submit"
                disabled={busy}
                loading={rowIntent === 'editteam'}
                className="w-fit"
              >
                {rowIntent === 'editteam' ? 'Saving…' : 'Save team'}
              </Button>
            </fetcher.Form>
            <TeamLookForm
              // Fresh inputs once the look changes, so a picture or colour
              // already dealt with is not sent again by the next save
              key={`${standing.color}:${standing.iconVersion}`}
              fetcher={fetcher}
              standing={standing}
              color={color}
              busy={busy}
              rowIntent={rowIntent}
            />
            {running && (
              <Flex direction="column" gap="2">
                <SubsectionHeading title="Correct a tile" />
                <SetProgressForm
                  fetcher={fetcher}
                  standing={standing}
                  board={board}
                  busy={busy}
                  loading={rowIntent === 'setprogress'}
                />
                <Text size="2" className="text-gray-500">
                  Sets how many approved drops the team has on a tile: credit
                  one the bot never saw, undo a wrong approval, or clear the
                  tile with 0. The change is announced in Discord.
                </Text>
              </Flex>
            )}
            <fetcher.Form
              method="post"
              className="flex flex-col items-start gap-2"
              onSubmit={e => {
                if (
                  !confirm(`Remove ${standing.name} and all of its progress?`)
                )
                  e.preventDefault();
              }}
            >
              <SubsectionHeading title="Remove the team" />
              <input type="hidden" name="intent" value="removeteam" />
              <input type="hidden" name="team" value={standing.name} />
              <Button
                variant="danger"
                type="submit"
                disabled={busy}
                loading={rowIntent === 'removeteam'}
              >
                Remove {standing.name}
              </Button>
              <Text size="2" className="text-gray-500">
                Its drops and progress go with it.
              </Text>
            </fetcher.Form>
          </Box>
          {fetcher.data?.errors && (
            <ActionErrors errors={fetcher.data.errors} />
          )}
          <SavedNote show={!busy && !!fetcher.data && !fetcher.data.errors}>
            {TEAM_SAVED[fetcher.data?.intent ?? '']}
          </SavedNote>
        </Box>
      )}
    </Box>
  );
}

/**
 * How the public pages draw a team: its colour, and a picture (a clan's crest)
 * that stands in for the god symbol the site would otherwise give it.
 */
function TeamLookForm({
  fetcher,
  standing,
  color,
  busy,
  rowIntent,
}: {
  fetcher: ReturnType<typeof useFetcher<typeof action>>;
  standing: IAdminBingo['standings'][number];
  color: string;
  busy: boolean;
  rowIntent: string | null;
}) {
  const icon = teamIconPath(standing);
  const shownColor = color.toLowerCase();
  const colorId = `color-${standing.teamId}`;
  const iconId = `icon-${standing.teamId}`;

  return (
    <fetcher.Form
      method="post"
      encType="multipart/form-data"
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="team" value={standing.name} />
      <input type="hidden" name="shownColor" value={shownColor} />
      <SubsectionHeading title="Colour and picture" />
      <Flex gap="4" wrap="wrap" align="end">
        <div className={fieldClass}>
          <Label htmlFor={colorId}>Colour</Label>
          <input
            id={colorId}
            type="color"
            name="color"
            defaultValue={shownColor}
            className="h-10 w-16 cursor-pointer rounded-sm border border-gray-600 bg-gray-900 p-1"
          />
        </div>
        <div className={`${fieldClass} min-w-0`}>
          <Label htmlFor={iconId}>Picture</Label>
          <Flex align="center" gap="2">
            {icon && (
              <img
                src={icon}
                alt={`${standing.name}'s crest`}
                className="h-10 w-10 shrink-0 rounded-sm border border-gray-600 bg-[#111113] object-contain p-0.5"
              />
            )}
            <input
              id={iconId}
              type="file"
              name="icon"
              accept={SCREENSHOT_TYPES.join(',')}
              className="min-w-0 max-w-full text-base text-gray-300 file:mr-3 file:cursor-pointer file:rounded-sm file:border file:border-gray-600 file:bg-gray-800 file:px-3 file:py-1.5 file:text-gray-100"
            />
          </Flex>
        </div>
      </Flex>
      <Text as="p" size="2" className="text-gray-500">
        The picture stands in for the team&apos;s symbol on the board, the stats
        and the score chart: a square PNG, JPEG, WebP or GIF,{' '}
        {MAX_TEAM_ICON_BYTES / 1024} KB at most.
        {!standing.color && ' The colour shown is the one the site picked.'}
      </Text>
      <Flex gap="2" wrap="wrap">
        <Button
          variant="primary"
          type="submit"
          name="intent"
          value="teamlook"
          disabled={busy}
          loading={rowIntent === 'teamlook'}
        >
          Save colour and picture
        </Button>
        {standing.color && (
          <Button
            type="submit"
            name="intent"
            value="clearteamcolor"
            disabled={busy}
            loading={rowIntent === 'clearteamcolor'}
          >
            Use the site&apos;s colour
          </Button>
        )}
        {icon && (
          <Button
            type="submit"
            name="intent"
            value="removeteamicon"
            disabled={busy}
            loading={rowIntent === 'removeteamicon'}
          >
            Remove picture
          </Button>
        )}
      </Flex>
    </fetcher.Form>
  );
}

/** The staff override: pick a tile, set how many approved drops the team has on it. */
function SetProgressForm({
  fetcher,
  standing,
  board,
  busy,
  loading,
}: {
  fetcher: ReturnType<typeof useFetcher<typeof action>>;
  standing: IAdminBingo['standings'][number];
  board: IAdminBingo['board'];
  busy: boolean;
  loading: boolean;
}) {
  const [tileId, setTileId] = useState('');
  const tile = board.tiles.find(candidate => candidate.id === tileId);
  const current =
    standing.tiles.find(candidate => candidate.tileId === tileId)?.progress ??
    0;

  return (
    <fetcher.Form method="post" className="flex flex-wrap items-center gap-1">
      <input type="hidden" name="intent" value="setprogress" />
      <input type="hidden" name="team" value={standing.name} />
      <Select.Root name="tileId" value={tileId} onValueChange={setTileId}>
        <Select.Trigger
          placeholder="Tile…"
          aria-label={`Tile to adjust for ${standing.name}`}
          className="max-w-48"
        />
        <Select.Content>
          {board.tiles.map(option => {
            const progress =
              standing.tiles.find(t => t.tileId === option.id)?.progress ?? 0;
            return (
              <Select.Item key={option.id} value={option.id}>
                #{option.index + 1} {option.name} ({progress}/{option.quantity})
              </Select.Item>
            );
          })}
        </Select.Content>
      </Select.Root>
      <Input
        // Re-mounts on a tile change so the default tracks the picked tile
        key={tileId}
        name="progress"
        type="number"
        min={0}
        max={tile?.quantity}
        required
        defaultValue={tile ? current : undefined}
        placeholder="drops"
        aria-label="Approved drops"
        title={
          tile
            ? `Approved drops on this tile, 0 to ${tile.quantity}. Currently ${current}.`
            : 'Pick a tile first'
        }
        disabled={!tile}
        className="h-9 w-20 px-2 py-0 text-base"
      />
      <Button type="submit" disabled={busy || !tile} loading={loading}>
        Set drops
      </Button>
    </fetcher.Form>
  );
}

// Draft and running bingos alike. Tiles loaded from the saved board carry their
// id, and team progress follows the id — so on a running bingo tiles can be
// renamed, re-tiered, re-priced, and moved around under live teams. A tile a
// team has drops on can't be cleared, and the grid size is fixed once started.
function EditBoardSection({
  board,
  live,
  lockedTileIds,
  edited,
  onEdit,
  saved,
  errors,
}: {
  board: IAdminBingo['board'];
  /** The bingo is ACTIVE: no resize, no unnamed tiles, in-play tiles can't be cleared */
  live: boolean;
  lockedTileIds: Set<string>;
  /** The board holds edits that are not saved yet */
  edited: boolean;
  onEdit: () => void;
  /** The last save went through */
  saved: boolean;
  errors: string[] | null;
}) {
  const { dropSources } = useLoaderData<typeof loader>();
  const submitting = usePendingIntent() === 'updateboard';
  const draft = useBoardDraft(
    {
      size: board.size,
      lineBonuses: board.lineBonuses,
      tiles: toBingoTileInputs(board.tiles),
    },
    { live, onEdit },
  );

  return (
    <Form method="post" className="flex flex-col gap-3">
      <input type="hidden" name="intent" value="updateboard" />
      <input type="hidden" name="board" value={JSON.stringify(draft.board)} />
      {/* Version the board was loaded at — a concurrent save 409s instead of clobbering */}
      <input type="hidden" name="version" value={board.version} />
      <Flex align="center" justify="between" gap="3" wrap="wrap">
        <BoardSummary board={draft.board} unnamed={draft.unnamed} />
        <Flex align="center" gap="3" wrap="wrap">
          {edited ? (
            <Text size="3" className="text-osrs-gold">
              Unsaved changes
            </Text>
          ) : (
            saved && (
              <Text size="3" role="status" className="text-green-400">
                Board saved.
              </Text>
            )
          )}
          <Button
            variant="primary"
            type="submit"
            loading={submitting}
            disabled={draft.problems.length > 0}
          >
            {submitting ? 'Saving…' : 'Save board'}
          </Button>
        </Flex>
      </Flex>
      <Text as="p" size="3" className="text-gray-500">
        {live
          ? 'The bingo is running: every team is re-scored when you save. Tiles marked 📍 have drops approved or waiting, so they can be edited or moved but not cleared.'
          : 'Change anything until the bingo starts. A draft can be saved with tiles still unnamed.'}
      </Text>
      {draft.problems.length > 0 && <ActionErrors errors={draft.problems} />}
      {errors && <ActionErrors errors={errors} />}
      <BingoBoardBuilder
        size={draft.board.size}
        tiles={draft.board.tiles}
        onChange={draft.setTiles}
        lockedTileIds={live ? lockedTileIds : undefined}
        dropSources={dropSources}
      >
        {!live && (
          <BoardSizeSelect size={draft.board.size} onChange={draft.resize} />
        )}
        <BingoLineBonusFields
          tierCount={draft.tierCount}
          lineBonuses={draft.board.lineBonuses}
          onChange={draft.setLineBonuses}
        />
      </BingoBoardBuilder>
    </Form>
  );
}
