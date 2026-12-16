import type {
  IBotGuild,
  IGuildMember,
  IGuildRole,
  IGuildTextChannel,
} from '../services/discord-admin-service.server';

export const getGuildMember = async (): Promise<IGuildMember | null> => ({
  roles: ['mock-admin-role'],
  nick: 'MockAdmin',
});

export const getGuildMemberNames = async (): Promise<
  Record<string, string>
> => ({});

export const HOME_GUILD_ID = '100000000000000001';
/** A second server the mock bot is in, laid out by the events repo's setup script. */
export const MOCK_EVENT_GUILD_ID = '100000000000000002';

export const forgetGuildStructure = (): void => {};

export const getBotGuilds = async (): Promise<IBotGuild[]> => [
  { id: HOME_GUILD_ID, name: 'Sanguine' },
  { id: MOCK_EVENT_GUILD_ID, name: 'Clan Clash' },
];

export const getGuildTextChannels = async (
  guild = HOME_GUILD_ID,
): Promise<IGuildTextChannel[]> =>
  guild === MOCK_EVENT_GUILD_ID
    ? [
        { id: '210000000000000001', name: 'announcements' },
        { id: '210000000000000002', name: 'approvals' },
        { id: '210000000000000003', name: 'general' },
        { id: '210000000000000004', name: 'submissions' },
      ]
    : [
        { id: '200000000000000001', name: 'event-announcements' },
        { id: '200000000000000002', name: 'event-approvals' },
        { id: '200000000000000003', name: 'general' },
      ];

export const getGuildRoles = async (
  guild = HOME_GUILD_ID,
): Promise<IGuildRole[]> =>
  guild === MOCK_EVENT_GUILD_ID
    ? [
        { id: '310000000000000001', name: 'Approver' },
        { id: '310000000000000002', name: 'Sanguine' },
        { id: '310000000000000003', name: 'Oblivion' },
        { id: '310000000000000004', name: 'Valhalla' },
      ]
    : [
        { id: '300000000000000001', name: 'Team Red' },
        { id: '300000000000000002', name: 'Team Blue' },
        { id: '300000000000000003', name: 'Events' },
      ];
