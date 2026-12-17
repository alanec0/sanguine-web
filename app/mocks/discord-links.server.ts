import type { IDiscordLinks } from '~/services/discord-links.server';

// MOCK_MODE stand-in: links that go nowhere, so the pages show them.
export const getDiscordLinks = (): IDiscordLinks => ({
  raidSubmissions: 'https://discord.com/channels/0/1',
  pluginGuide: 'https://discord.com/channels/0/2',
});
