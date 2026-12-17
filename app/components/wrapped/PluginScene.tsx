import { formatCount as count, plural } from '~/utils/stats-format';
import { Tiles } from './backdrops';
import { ChannelLink, Say, slamClass, Title } from './parts';
import { Scene, type ISceneNav } from './Stage';

interface IPluginSceneProps {
  nav: ISceneNav;
  /** Whether the year's subject holds a plugin token; the clan's own story passes false. */
  uses: boolean;
  /** Members holding one. */
  users: number;
  /** The Discord channel that explains the setup. */
  guideUrl: string | null;
}

const shows =
  "It shows your points and rank, your Slayer task and the clan's open bounties in a side panel.";

/** The clan's RuneLite plugin: a nod to a member who uses it, and the way in for one who does not. */
export function PluginScene({ nav, uses, users, guideUrl }: IPluginSceneProps) {
  const others = users - 1;
  return (
    <Scene nav={nav} backdrop={<Tiles />}>
      <div className="text-center">
        <div className="flex items-center justify-center gap-6">
          <img
            src="/sanguine_icon_small.png"
            alt=""
            className={`h-24 w-24 ${slamClass}`}
          />
          <img
            src="/runelite_icon.png"
            alt="RuneLite"
            className={`h-24 w-24 ${slamClass}`}
            style={{ animationDelay: '250ms' }}
          />
        </div>
        <Title className="mt-2">Sanguine Clan</Title>
        <p className="mt-1 text-xl text-white/60">
          the clan&apos;s RuneLite plugin
        </p>
      </div>
      {uses ? (
        <Say>
          You use it
          {others > 0 && (
            <>
              , and so {others === 1 ? 'does' : 'do'}{' '}
              <span className="text-white">{count(others)}</span> other{' '}
              {plural(others, 'member')}
            </>
          )}
          . {shows}
        </Say>
      ) : (
        <>
          <Say>
            {users > 0 && (
              <>
                <span className="text-white">{count(users)}</span>{' '}
                {plural(users, 'member')} {users === 1 ? 'uses' : 'use'} it.{' '}
              </>
            )}
            {shows} Install it from the Plugin Hub, then run{' '}
            <span className="text-white">/apitoken create</span> in Discord.
          </Say>
          {guideUrl && (
            <ChannelLink href={guideUrl}>How to set it up</ChannelLink>
          )}
        </>
      )}
    </Scene>
  );
}
