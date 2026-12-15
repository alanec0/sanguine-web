import {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  MetaFunction,
  Form,
  Link,
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigate,
  data,
  redirect,
} from 'react-router';

import { useEffect, useMemo, useState } from 'react';
import dayjs from '~/utils/dayjs';
import { Box, Flex, Select, Table, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { requireStaff } from '~/services/auth.server';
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
import { adminBingoPath, bingoPath, bingoRef } from '~/utils/bingo-ref';
import { isOpenBingo, SCREENSHOT_TYPES } from '~/utils/bingo-view';
import {
  bingoTeamColors,
  MAX_TEAM_ICON_BYTES,
  teamColorProblem,
  teamIconPath,
  teamIconProblem,
} from '~/utils/bingo-teams';
import { eventsApiFailure, getRoster } from '~/services/event-admin.server';
import {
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
  TeamEditFields,
  usePendingIntent,
} from '~/components/EventAdminForms';
import { SectionHeading } from '~/components/SectionHeading';
import { BingoPageForm } from '~/components/BingoPageForm';
import { EmptyState } from '~/components/EmptyState';
import { zebraStripeClass } from '~/utils/styles';
import { LocalDate } from '~/components/LocalDate';

export const meta: MetaFunction = () => [{ title: 'Bingo | Events Admin' }];

export const shouldRevalidate = revalidateAfterFailedActions;

/**
 * /admin/bingo/<slug> manages that bingo. /admin/bingo is one server's bingo
 * desk: its open bingo, or the form to create one. The server is Sanguine's own
 * unless ?guild= names another the bot is in (where a multi-clan bingo runs).
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const user = await requireStaff(request);
  const { slug } = params;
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
      throw redirect('/admin');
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
    const [channels, roles, members, sources] = await Promise.all([
      getGuildTextChannels(server).catch(() => [] as IGuildTextChannel[]),
      getGuildRoles(server).catch(() => [] as IGuildRole[]),
      getRoster().catch(() => [] as IPickerMember[]),
      // The collection log, already cached for a day by its own pages. Without
      // it the editor still takes item names typed by hand.
      Promise.all([getClogCategories(), getClogItemNames()])
        .then(([categories, names]) => dropSources(categories, names))
        .catch(() => [] as IDropSource[]),
    ]);
    return {
      bingo,
      channels,
      roles,
      members,
      dropSources: sources,
      guilds,
      guildId: server,
      // Setting a server up is for whoever the events service names, not for
      // staff at large; asked only where there is a server to set up
      maySetUpServer:
        !bingo && server !== HOME_GUILD_ID
          ? await getAdminCapabilities(user.discordId)
              .then(capabilities => capabilities.serverSetup)
              .catch(() => false)
          : false,
      // Sanguine's own bingo is the one at /bingo while it is open
      publicPath: bingoPath(
        bingo && server !== HOME_GUILD_ID ? bingo.event.slug : undefined,
      ),
      apiError: null as string | null,
    };
  } catch (e) {
    if (e instanceof Response) {
      throw e;
    }
    const message =
      e instanceof EventsApiError ? e.message : 'Events API is unreachable';
    return {
      bingo: null as IAdminBingo | null,
      channels: [] as IGuildTextChannel[],
      roles: [] as IGuildRole[],
      members: [] as IPickerMember[],
      dropSources: [] as IDropSource[],
      guilds: [] as IBotGuild[],
      guildId: HOME_GUILD_ID,
      maySetUpServer: false,
      publicPath: bingoPath(),
      apiError: message,
    };
  }
}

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
  const user = await requireStaff(request);
  const formData = await request.formData();
  const intent = String(formData.get('intent'));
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
      case 'teamlook': {
        const color = String(formData.get('color') ?? '').toLowerCase();
        // A colour input always sends one: only a changed one is the team's own
        const picked = color !== formData.get('shownColor');
        const upload = formData.get('icon');
        const icon = upload instanceof File && upload.size > 0 ? upload : null;
        const problems = [
          picked ? teamColorProblem(color) : null,
          icon ? teamIconProblem(icon) : null,
        ].flatMap(problem => (problem ? [problem] : []));
        if (problems.length > 0 || (!picked && !icon)) {
          return data(
            {
              intent,
              errors: problems.length
                ? problems
                : ['Pick another colour or a picture first.'],
            },
            { status: 400 },
          );
        }
        if (picked) {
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
    return eventsApiFailure(e, intent);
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
 * the grid size is fixed and every tile needs a name.
 */
const useBoardDraft = (
  initial: IBingoBoardInput,
  { live }: { live: boolean },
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
  };

  return {
    board,
    tierCount,
    unnamed: unnamedBingoTiles(tiles),
    problems: bingoBoardProblems(board, { requireNames: live }),
    setTiles,
    setLineBonuses,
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
        <Select.Trigger id="boardSize" className="min-w-28" />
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
          unnamed.{' '}
        </>
      )}
      Click a tile to edit it.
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
    <Box className="mb-8">
      <SectionHeading title="Server setup" summary={serverName} />
      <Text as="p" size="3" className="mt-2 text-gray-400">
        Gets this server ready for a bingo between clans: newcomers see only
        #welcome, the shared channels and the Staff role are made, and anything
        already there is left as it is. Safe to run again.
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
        <ServerSetup guildId={guildId} serverName={serverName} />
      )}
      <SectionHeading
        title="New bingo"
        summary={`no bingo is open in ${serverName ?? 'this server'}`}
      />
      <Form method="post" className="mt-4 flex flex-col gap-4">
        <input type="hidden" name="intent" value="create" />
        <input type="hidden" name="guildId" value={guildId} />
        <input type="hidden" name="board" value={JSON.stringify(draft.board)} />
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="name">
            Event name
          </Label>
          <Input
            id="name"
            name="name"
            required
            maxLength={100}
            className="text-lg"
            placeholder="Sanguine Winter Bingo"
          />
        </div>
        <Flex gap="4" wrap="wrap">
          <BoardSizeSelect size={draft.board.size} onChange={draft.resize} />
          <EndDateTimeField id="endDate" required />
        </Flex>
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
          from every clan approve drops.
        </Text>
        <BingoLineBonusFields
          tierCount={draft.tierCount}
          lineBonuses={draft.board.lineBonuses}
          onChange={draft.setLineBonuses}
        />
        <div className={fieldClass}>
          <Label>Board</Label>
          <BoardSummary board={draft.board} unnamed={draft.unnamed} />
          <Text size="3" className="text-gray-500">
            The draft can be saved with tiles still unnamed and finished later.
            The public bingo page shows the draft board and teams as soon as
            they are saved; nothing can be submitted until you start it.
          </Text>
          <BingoBoardBuilder
            size={draft.board.size}
            tiles={draft.board.tiles}
            onChange={draft.setTiles}
            dropSources={dropSources}
          />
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

function BingoDashboard({
  bingo,
  channels,
  roles,
  members,
  serverName,
  publicPath,
}: {
  bingo: IAdminBingo;
  channels: IGuildTextChannel[];
  roles: IGuildRole[];
  members: IPickerMember[];
  /** The Discord server it runs in, when the bot could say */
  serverName: string | null;
  publicPath: string;
}) {
  const actionData = useActionData<typeof action>();
  const pendingIntent = usePendingIntent();
  const submitting = pendingIntent !== null;
  const { event, board, standings } = bingo;
  const colorByTeamId = bingoTeamColors(standings);
  const channelName = (id: string) =>
    `#${channels.find(channel => channel.id === id)?.name ?? id}`;
  const approverRole = roles.find(role => role.id === event.approverRoleId);
  const plannedDays = Math.max(
    1,
    Math.round(dayjs(event.endDate).diff(dayjs(event.startDate), 'day', true)),
  );
  // A running event's end is real; a draft's is only real once staff pinned it
  const hasRealEnd = event.status !== 'DRAFT' || event.fixedEnd === true;
  const unnamed = unnamedBingoTiles(board.tiles);
  const pending = standings.reduce(
    (sum, standing) => sum + standing.pendingSubmissions,
    0,
  );

  return (
    <Flex direction="column" gap="6">
      <Box>
        <SectionHeading
          title={event.name}
          summary={`${event.status} · ${standings.length} team${standings.length === 1 ? '' : 's'}${pending ? ` · ${pending} awaiting approval` : ''}`}
        />
        <Text as="p" size="4" className="mt-2 text-gray-400">
          <span className="text-gray-100">
            {board.size}x{board.size}
          </span>{' '}
          board, up to{' '}
          <span className="text-gray-100">{pts(board.maxPoints)}</span> per
          team. Bingo bonus:{' '}
          <span className="text-gray-100">
            {board.lineBonuses.length
              ? board.lineBonuses
                  .map((bonus, t) =>
                    board.lineBonuses.length > 1
                      ? `tier ${t + 1} ${pts(bonus)}`
                      : pts(bonus),
                  )
                  .join(', ')
              : 'none'}
          </span>
          . Approvals in{' '}
          <span className="text-gray-100">
            {channelName(bingo.channels.approvalsChannelId)}
          </span>
          , announcements in{' '}
          <span className="text-gray-100">
            {channelName(bingo.channels.announcementsChannelId)}
          </span>
          {bingo.channels.submissionsChannelId && (
            <>
              , submitted drops in{' '}
              <span className="text-gray-100">
                {channelName(bingo.channels.submissionsChannelId)}
              </span>
            </>
          )}
          .{' '}
          {event.status === 'DRAFT' &&
            (event.plannedStart ? (
              <>
                Starts{' '}
                <span className="text-gray-100">
                  <LocalDate
                    date={event.plannedStart}
                    format="ddd MMM D, YYYY [at] h:mm A"
                  />
                </span>{' '}
                on the public page
                {event.autoStart ? ', and starts by itself then' : ''}.{' '}
              </>
            ) : (
              <>No start time on the public page yet. </>
            ))}
          {hasRealEnd ? (
            <>
              Ends{' '}
              <span className="text-gray-100">
                <LocalDate
                  date={event.endDate}
                  format="ddd MMM D, YYYY [at] h:mm A"
                />
              </span>
              {event.autoEnd ? ', by itself' : ''}.
            </>
          ) : (
            // A draft planned as a length: its stored dates are stale (pinned
            // at creation) until it starts, so show the plan, not the dates.
            <>
              Runs for <span className="text-gray-100">{plannedDays}</span> days
              once started.
            </>
          )}
        </Text>
        <Text as="p" size="4" className="mt-1 text-gray-400">
          {serverName && (
            <>
              Runs in <span className="text-gray-100">{serverName}</span>.{' '}
            </>
          )}
          {event.rosterFromRoles && <>Teams are Discord roles. </>}
          {event.approverRoleId && (
            <>
              <span className="text-gray-100">
                @{approverRole?.name ?? event.approverRoleId}
              </span>{' '}
              can approve drops, besides staff.{' '}
            </>
          )}
          <Link
            to={publicPath}
            className="text-sanguine-bright hover:text-white"
          >
            Public page →
          </Link>
        </Text>
        <EventSettingsForm
          endDate={hasRealEnd ? event.endDate : undefined}
          plannedStart={
            event.status === 'DRAFT' ? event.plannedStart ?? null : undefined
          }
          channels={channels}
          approvalsChannelId={bingo.channels.approvalsChannelId}
          announcementsChannelId={bingo.channels.announcementsChannelId}
          submissionsChannelId={bingo.channels.submissionsChannelId ?? null}
          autoStart={event.status === 'DRAFT' ? !!event.autoStart : undefined}
          autoEnd={!!event.autoEnd}
          errors={
            actionData?.intent === 'updatesettings' ? actionData.errors : null
          }
        />
        {event.status === 'DRAFT' && (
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
                type="submit"
                disabled={submitting || unnamed.length > 0}
                loading={pendingIntent === 'start'}
              >
                {pendingIntent === 'start'
                  ? 'Starting bingo…'
                  : 'Start bingo and open submissions'}
              </Button>
              {unnamed.length > 0 && (
                <Text size="3" className="text-gray-500">
                  Name every tile first. Still unnamed on the saved board:{' '}
                  {unnamed.map(n => `#${n}`).join(', ')}.
                </Text>
              )}
            </Flex>
          </Form>
        )}
        {actionData?.intent === 'start' && actionData.errors && (
          <ActionErrors errors={actionData.errors} />
        )}
        {event.status === 'DRAFT' && (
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
                disabled={submitting}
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
        )}
        {actionData?.intent === 'reveal' && actionData.errors && (
          <ActionErrors errors={actionData.errors} />
        )}
      </Box>

      {isOpenBingo(event) && (
        <Box>
          <SectionHeading title="Rules and links" />
          <BingoPageForm
            rules={event.rules ?? null}
            links={event.links ?? []}
            womCompetitionId={event.womCompetitionId ?? null}
            errors={
              actionData?.intent === 'updatepage' ? actionData.errors : null
            }
          />
        </Box>
      )}

      {(event.status === 'DRAFT' || event.status === 'ACTIVE') && (
        // Keyed by version: a clean save bumps it and re-seeds the builder from
        // the saved board, so tiles that were new pick up their ids before the
        // next edit (on a running bingo an id-less tile reads as a replacement).
        <EditBoardSection
          key={board.version}
          board={board}
          live={event.status === 'ACTIVE'}
          lockedTileIds={bingoTilesInPlay(standings)}
        />
      )}

      <Box>
        <SectionHeading
          title="Teams"
          summary={`${standings.length} team${standings.length === 1 ? '' : 's'}`}
        />
        {standings.length === 0 ? (
          <EmptyState>No teams yet. Add the first one below.</EmptyState>
        ) : (
          <Table.Root size="3" mt="2">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeaderCell className="text-osrs-orange">
                  Team
                </Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell
                  justify="end"
                  className="text-osrs-orange"
                >
                  Points
                </Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="hidden text-osrs-orange md:table-cell">
                  Progress
                </Table.ColumnHeaderCell>
                <Table.ColumnHeaderCell className="text-osrs-orange">
                  Overrides
                </Table.ColumnHeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {standings.map(standing => (
                <TeamRow
                  key={standing.teamId}
                  standing={standing}
                  board={board}
                  running={event.status === 'ACTIVE'}
                  roles={roles}
                  members={members}
                  fromRoles={event.rosterFromRoles}
                  color={colorByTeamId[standing.teamId]}
                />
              ))}
            </Table.Body>
          </Table.Root>
        )}
        <AddTeamForm
          roles={roles}
          members={members}
          roleRequired
          fromRoles={event.rosterFromRoles}
          errors={actionData?.intent === 'addteam' ? actionData.errors : null}
        />
      </Box>

      <DangerZone
        noun="bingo"
        pendingSubmissions={pending}
        errors={
          actionData?.intent === 'end' || actionData?.intent === 'cancel'
            ? actionData.errors
            : null
        }
      />
    </Flex>
  );
}

function TeamRow({
  standing,
  board,
  running,
  roles,
  members,
  fromRoles,
  color,
}: {
  standing: IAdminBingo['standings'][number];
  board: IAdminBingo['board'];
  running: boolean;
  roles: IGuildRole[];
  members: IPickerMember[];
  /** The roster follows the team's Discord role */
  fromRoles: boolean;
  /** The colour the public pages draw the team in */
  color: string;
}) {
  const fetcher = useFetcher<typeof action>();
  const busy = fetcher.state !== 'idle';
  // Which of this row's actions is in flight — the clicked button gets the
  // spinner while its siblings just disable.
  const rowIntent = busy
    ? String(fetcher.formData?.get('intent') ?? '') || null
    : null;
  const [editing, setEditing] = useState(false);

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

  // Close the editor once its save lands cleanly
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data && !fetcher.data.errors) {
      setEditing(false);
    }
  }, [fetcher.state, fetcher.data]);

  return (
    <>
      <Table.Row className={zebraStripeClass}>
        <Table.Cell>
          <Text size="3" className="mr-2 text-gray-600">
            {standing.rank}.
          </Text>
          <Text size="4" className="text-gray-100">
            {standing.name}
          </Text>
          {standing.roleId && (
            <Text size="3" className="ml-2 text-osrs-orange">
              @
              {roles.find(role => role.id === standing.roleId)?.name ??
                standing.roleId}
            </Text>
          )}
          {roster.length > 0 && (
            <Text as="p" size="3" className="text-sanguine-bright">
              {roster.map(({ id, name, guest }, i) => (
                <span key={id} className={guest ? 'text-gray-400' : undefined}>
                  {i > 0 && ', '}
                  {name}
                </span>
              ))}
            </Text>
          )}
        </Table.Cell>
        <Table.Cell justify="end">
          <Text size="4" className="whitespace-nowrap text-gray-100">
            {standing.points}
          </Text>
          {standing.linePoints > 0 && (
            <Text as="p" size="2" className="whitespace-nowrap text-gray-500">
              {standing.tilePoints} tiles + {standing.linePoints} bingo
            </Text>
          )}
        </Table.Cell>
        <Table.Cell className="hidden md:table-cell">
          <Text size="4" className="text-gray-400">
            <span className="text-gray-100">{standing.completedTiles}</span> /{' '}
            {board.tileCount} tiles complete
            {standing.lines.length > 0 && (
              <>
                ,{' '}
                <span className="text-osrs-gold">{standing.lines.length}</span>{' '}
                bingo{standing.lines.length === 1 ? '' : 's'}
              </>
            )}
          </Text>
          {standing.pendingSubmissions > 0 && (
            <Text as="p" size="3" className="text-gray-500">
              {standing.pendingSubmissions} awaiting approval
            </Text>
          )}
        </Table.Cell>
        <Table.Cell>
          <Flex gap="2" align="center" wrap="wrap">
            {running && (
              <SetProgressForm
                fetcher={fetcher}
                standing={standing}
                board={board}
                busy={busy}
                loading={rowIntent === 'setprogress'}
              />
            )}
            <Button
              variant={editing ? 'primary' : 'default'}
              type="button"
              disabled={busy}
              onClick={() => setEditing(current => !current)}
            >
              {editing ? 'Close' : 'Edit'}
            </Button>
            <fetcher.Form
              method="post"
              onSubmit={e => {
                if (
                  !confirm(`Remove ${standing.name} and all of its progress?`)
                )
                  e.preventDefault();
              }}
            >
              <input type="hidden" name="intent" value="removeteam" />
              <input type="hidden" name="team" value={standing.name} />
              <Button
                variant="danger"
                type="submit"
                disabled={busy}
                loading={rowIntent === 'removeteam'}
              >
                Remove
              </Button>
            </fetcher.Form>
          </Flex>
          {fetcher.data?.errors && (
            <ActionErrors errors={fetcher.data.errors} />
          )}
        </Table.Cell>
      </Table.Row>
      {editing && (
        <Table.Row>
          <Table.Cell colSpan={4} className="bg-sanguine-red/[0.04]">
            <fetcher.Form
              method="post"
              className="flex max-w-xl flex-col gap-3 py-2"
            >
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
              fetcher={fetcher}
              standing={standing}
              color={color}
              busy={busy}
              rowIntent={rowIntent}
            />
          </Table.Cell>
        </Table.Row>
      )}
    </>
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
  const colorId = `color-${standing.teamId}`;
  const iconId = `icon-${standing.teamId}`;

  return (
    <fetcher.Form
      method="post"
      encType="multipart/form-data"
      className="mt-2 flex max-w-xl flex-col gap-3 border-t border-gray-800 py-3"
    >
      <input type="hidden" name="team" value={standing.name} />
      <input type="hidden" name="shownColor" value={color.toLowerCase()} />
      <Text size="3" className="text-osrs-orange">
        Colour and picture
      </Text>
      <Flex gap="4" wrap="wrap" align="end">
        <div className={fieldClass}>
          <Label htmlFor={colorId}>Colour</Label>
          <input
            id={colorId}
            type="color"
            name="color"
            defaultValue={color.toLowerCase()}
            className="h-10 w-16 cursor-pointer rounded-sm border border-gray-600 bg-gray-900 p-1"
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor={iconId}>Picture</Label>
          <Flex align="center" gap="2">
            {icon && (
              <img
                src={icon}
                alt={`${standing.name}'s crest`}
                className="h-10 w-10 rounded-sm border border-gray-600 bg-[#111113] object-contain p-0.5"
              />
            )}
            <input
              id={iconId}
              type="file"
              name="icon"
              accept={SCREENSHOT_TYPES.join(',')}
              className="max-w-full text-base text-gray-300 file:mr-3 file:cursor-pointer file:rounded-sm file:border file:border-gray-600 file:bg-gray-800 file:px-3 file:py-1.5 file:text-gray-100"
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

/**
 * The staff override: pick a tile, set how many approved drops the team has on
 * it. Credits a drop the bot never saw, undoes a wrong approval, or clears the
 * tile (0). The events API announces the change in the bingo's channel.
 */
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
}: {
  board: IAdminBingo['board'];
  /** The bingo is ACTIVE: no resize, no unnamed tiles, in-play tiles can't be cleared */
  live: boolean;
  lockedTileIds: Set<string>;
}) {
  const actionData = useActionData<typeof action>();
  const { dropSources } = useLoaderData<typeof loader>();
  const submitting = usePendingIntent() === 'updateboard';
  const draft = useBoardDraft(
    {
      size: board.size,
      lineBonuses: board.lineBonuses,
      tiles: toBingoTileInputs(board.tiles),
    },
    { live },
  );

  return (
    <Box>
      <SectionHeading
        title="Board"
        summary={
          live
            ? 'live — every team is re-scored on save'
            : 'editable until the bingo starts'
        }
      />
      {live && (
        <Text size="3" className="mt-1 block text-gray-500">
          Rename tiles, change artwork, re-shape or re-price tiers, change the
          bingo bonus, or move tiles around at any time. Teams keep their drops
          and are re-scored on the spot. Tiles marked 📍 have drops approved or
          waiting — edit those in place, they can’t be cleared.
        </Text>
      )}
      <Form method="post" className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="intent" value="updateboard" />
        <input type="hidden" name="board" value={JSON.stringify(draft.board)} />
        {/* Version the board was loaded at — a concurrent save 409s instead of clobbering */}
        <input type="hidden" name="version" value={board.version} />
        <Flex gap="4" wrap="wrap" align="end">
          {!live && (
            <BoardSizeSelect size={draft.board.size} onChange={draft.resize} />
          )}
          <BingoLineBonusFields
            tierCount={draft.tierCount}
            lineBonuses={draft.board.lineBonuses}
            onChange={draft.setLineBonuses}
          />
        </Flex>
        <BoardSummary board={draft.board} unnamed={draft.unnamed} />
        <BingoBoardBuilder
          size={draft.board.size}
          tiles={draft.board.tiles}
          onChange={draft.setTiles}
          lockedTileIds={live ? lockedTileIds : undefined}
          dropSources={dropSources}
        />
        {draft.problems.length > 0 && <ActionErrors errors={draft.problems} />}
        {actionData?.intent === 'updateboard' && actionData.errors && (
          <ActionErrors errors={actionData.errors} />
        )}
        <Button
          variant="primary"
          type="submit"
          loading={submitting}
          disabled={draft.problems.length > 0}
          className="w-fit"
        >
          {submitting ? 'Saving…' : 'Save board'}
        </Button>
      </Form>
    </Box>
  );
}
