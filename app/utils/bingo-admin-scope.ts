import type { IPickerMember } from '~/components/MemberPicker';
import type {
  IBotGuild,
  IGuildRole,
  IGuildTextChannel,
} from '~/services/discord-admin-service.server';
import type { IAdminBingo } from '~/services/events-admin-service.server';
import type { IDropSource } from '~/utils/bingo-drop-sources';

/** What the bingo admin page is built from. */
export interface IBingoAdminPage {
  bingo: IAdminBingo | null;
  /** Of the server the page is about */
  channels: IGuildTextChannel[];
  roles: IGuildRole[];
  /** The clan's roster, for the member typeahead */
  members: IPickerMember[];
  dropSources: IDropSource[];
  /** Every server the bot is in */
  guilds: IBotGuild[];
  guildId: string;
  maySetUpServer: boolean;
  /** Who a bingo's approvers are is for staff to say */
  mayPickApprovers: boolean;
  /** In a server other than Sanguine's the approver role opens this page too */
  approversManageBingo: boolean;
  publicPath: string;
  apiError: string | null;
}

/**
 * The page as someone of the bingo's own server gets it, an Administrator or a
 * holder of its approver role (see requireBingoAdmin): the bingo and that server. Every field is named, so a new
 * one does not compile until someone decides whether they get it.
 */
export const outsideAdminPage = ({
  bingo,
  channels,
  roles,
  dropSources,
  guilds,
  approversManageBingo,
  publicPath,
  apiError,
}: IBingoAdminPage): IBingoAdminPage => {
  const guildId = bingo?.event.guildId ?? '';
  return {
    bingo,
    channels,
    roles,
    dropSources,
    approversManageBingo,
    publicPath,
    apiError,
    guildId,
    guilds: guilds.filter(guild => guild.id === guildId),
    members: [],
    maySetUpServer: false,
    mayPickApprovers: false,
  };
};

// Everything that acts on the bingo in the address. A new intent is staff's
// alone until it is listed here.
const OUTSIDE_ADMIN_INTENTS = [
  'updateboard',
  'addteam',
  'editteam',
  'removeteam',
  'teamchannels',
  'teamlook',
  'clearteamcolor',
  'removeteamicon',
  'updatesettings',
  'updatepage',
  'reveal',
  'start',
  'setprogress',
  'end',
  'cancel',
];

export const isOutsideAdminIntent = (intent: string): boolean =>
  OUTSIDE_ADMIN_INTENTS.includes(intent);
