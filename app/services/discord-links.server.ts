const channelUrl = (channelId: string | undefined): string | null => {
  const serverId = process.env.DISCORD_SERVER_ID;
  return serverId && channelId
    ? `https://discord.com/channels/${serverId}/${channelId}`
    : null;
};

export interface IDiscordLinks {
  /** Where `/submitraid` is run. */
  raidSubmissions: string | null;
  /** Where the plugin's setup is explained. */
  pluginGuide: string | null;
}

/** Channels of the clan's Discord a page sends members to; null where the id is not set. */
export const getDiscordLinks = (): IDiscordLinks => ({
  raidSubmissions: channelUrl(process.env.RAID_SUBMISSIONS_CHANNEL_ID),
  pluginGuide: channelUrl(process.env.PLUGIN_GUIDE_CHANNEL_ID),
});
