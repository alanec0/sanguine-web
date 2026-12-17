import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useHydrated } from '~/utils/dayjs';
import { proseLinkClass } from '~/utils/styles';
import { wayOutClass } from './parts';
import { PlayingContext } from './tally';

const ActiveSceneContext = createContext('');

const subscribeToHash = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

/** What a tap on is meant for itself, not for stepping the story. */
const INTERACTIVE = 'a, button, input, select, textarea, label, summary';
/** Where a key is typing, not stepping. */
const TYPING = 'input, select, textarea, [contenteditable="true"]';
/** The share of the stage's width, from its left, where a tap goes back. */
const BACK_EDGE = 0.25;

interface IStageProps {
  year: number;
  /** Whose year it is: a member's name, or the clan. */
  name: string;
  /** Where "Close" leads; the clan's own story has nowhere to close to. */
  closeTo?: string;
  /** The scene, on the clan's story, that finds a member's own year. */
  findId?: string;
  /** In order: the first is shown when the address names none of them. */
  sceneIds: string[];
  children: ReactNode;
}

/**
 * One scene at a time. Which one is the address's hash (`#coins`), so a step is a plain link
 * and the back button works. tailwind.css (`.wrapped-stage`) shows it: by `:target` until the
 * page's script runs, then by the scene marked here, since a browser coming back to a story
 * from another page marks no target.
 */
function Stage({
  year,
  name,
  closeTo,
  findId,
  sceneIds,
  children,
}: IStageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const hash = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash.slice(1),
    () => '',
  );

  const live = useHydrated();
  const onScreen = sceneIds.includes(hash) ? hash : sceneIds[0];

  // Space and the right arrow continue; the left arrow goes back. So does a tap: on the left
  // edge of the stage for back, anywhere else for on, as a story is stepped on a phone.
  useEffect(() => {
    const sceneOnScreen = () =>
      stage.current?.querySelector('section[data-on-screen]');
    const onClick = (event: MouseEvent) => {
      const scene = sceneOnScreen();
      const tapped = event.target instanceof Element ? event.target : null;
      if (
        !scene ||
        tapped?.closest(INTERACTIVE) ||
        window.getSelection()?.toString()
      ) {
        return;
      }
      const { left, width } = scene.getBoundingClientRect();
      if (event.clientX - left < width * BACK_EDGE) {
        scene.querySelector<HTMLAnchorElement>('[data-back]')?.click();
        // The last scene's way on starts the story over, which no stray tap should do
      } else if (scene.nextElementSibling) {
        scene.querySelector<HTMLAnchorElement>('[data-continue]')?.click();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const scene = sceneOnScreen();
      const on = event.target instanceof Element ? event.target : null;
      const box = stage.current?.getBoundingClientRect();
      // A key something else took (the navbar's menu), one held down, or one pressed with
      // the stage scrolled out of sight, is not a step
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.repeat ||
        !scene ||
        !box ||
        box.bottom <= 0 ||
        box.top >= window.innerHeight ||
        on?.closest(TYPING)
      ) {
        return;
      }
      // Space on a button presses it
      const way =
        (event.key === ' ' && !on?.closest('button')) ||
        event.key === 'ArrowRight'
          ? '[data-continue]'
          : event.key === 'ArrowLeft' && '[data-back]';
      if (way) {
        event.preventDefault();
        scene.querySelector<HTMLAnchorElement>(way)?.click();
      }
    };
    const stageNow = stage.current;
    stageNow?.addEventListener('click', onClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      stageNow?.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // The stage fills a phone's screen under the navbar, so the way on sits at the thumb. On a
  // large screen it is drawn larger whole (`.wrapped-scale` in tailwind.css).
  return (
    <div className="flex min-h-[calc(100dvh-73px)] flex-col justify-center py-4">
      <div className="wrapped-scale w-full max-w-3xl self-center">
        <div
          ref={stage}
          data-live={live || undefined}
          className="wrapped-stage flex min-h-[calc(100dvh-73px-2rem)] flex-col border-2 border-sanguine-red bg-black sm:min-h-[42rem]"
        >
          <header className="flex items-center gap-2 border-b-2 border-sanguine-red px-3 py-1.5 text-base text-gray-300">
            <img src="/sanguine_icon_small.png" alt="" className="h-5 w-5" />
            <span className="truncate">
              Sanguine Wrapped {year}:{' '}
              <span className="text-sanguine-bright">{name}</span>
            </span>
            {findId && onScreen !== findId && (
              <a
                href={`#${findId}`}
                className={`-my-1.5 -mr-3 ml-auto whitespace-nowrap px-3 py-1.5 ${proseLinkClass}`}
              >
                Find your year
              </a>
            )}
            {closeTo && (
              <Link
                to={closeTo}
                className="-my-1.5 -mr-3 ml-auto px-3 py-1.5 text-gray-400 hover:text-white"
              >
                Close
              </Link>
            )}
          </header>
          <ActiveSceneContext.Provider value={onScreen}>
            {children}
          </ActiveSceneContext.Provider>
        </div>
      </div>
    </div>
  );
}

export interface IScene {
  id: string;
  render: (nav: ISceneNav) => ReactNode;
}

interface IStoryProps extends Omit<IStageProps, 'sceneIds' | 'children'> {
  /** In order. A scene with nothing to show is passed as false and left out. */
  scenes: (IScene | false | undefined)[];
}

/** A stage and its scenes, each told where it stands among those that have something to say. */
export function Story({ scenes: candidates, ...stage }: IStoryProps) {
  const scenes = candidates.filter((scene): scene is IScene => Boolean(scene));
  return (
    <Stage {...stage} sceneIds={scenes.map(({ id }) => id)}>
      {scenes.map((scene, index) => {
        const last = index === scenes.length - 1;
        return (
          <Fragment key={scene.id}>
            {scene.render({
              id: scene.id,
              prev: scenes[index - 1]?.id,
              next: scenes[last ? 0 : index + 1].id,
              nextLabel: last ? 'Start again' : 'Continue',
              position: `${index + 1} / ${scenes.length}`,
              index,
            })}
          </Fragment>
        );
      })}
    </Stage>
  );
}

/** What every scene is told about its place in the story. */
export interface ISceneNav {
  id: string;
  prev?: string;
  next: string;
  /** "Continue", or what the last scene offers instead. */
  nextLabel: string;
  /** "3 / 12" */
  position: string;
  /** Where the scene stands, from 0. */
  index: number;
}

/** The way on is this tall, for a backdrop that stands on it instead of behind it. */
export const aboveNavClass = 'bottom-[4.5rem]';

const FIELDS = { black: 'bg-black', blood: 'bg-wrapped-blood' };

const curtainClass = 'absolute bg-wrapped-blood';
const fringeClass = 'absolute bg-dither-50 bg-[length:8px_8px]';
const BANDS = 6;

/**
 * The ways a scene's curtain of blood comes off it. Scenes take them in turn, so no two in a
 * row open alike.
 */
const CURTAINS: ReactNode[] = [
  <div key="lift" className={`${curtainClass} inset-0 animate-wipe`}>
    <div className={`${fringeClass} inset-x-0 top-full h-4`} />
  </div>,
  <Fragment key="part">
    <div className={`${curtainClass} inset-y-0 left-0 w-1/2 animate-wipe-left`}>
      <div className={`${fringeClass} inset-y-0 left-full w-4`} />
    </div>
    <div
      className={`${curtainClass} inset-y-0 right-0 w-1/2 animate-wipe-right`}
    >
      <div className={`${fringeClass} inset-y-0 right-full w-4`} />
    </div>
  </Fragment>,
  <div
    key="dissolve"
    className="absolute inset-0 animate-dissolve bg-[length:8px_8px]"
  />,
  <div key="drain" className={`${curtainClass} inset-0 animate-wipe-down`}>
    <div className={`${fringeClass} inset-x-0 bottom-full h-4`} />
  </div>,
  <Fragment key="bands">
    {Array.from({ length: BANDS }, (_, band) => (
      <div
        key={band}
        className={`${curtainClass} inset-x-0 origin-top animate-shut`}
        style={{
          top: `${(band * 100) / BANDS}%`,
          // A pixel over, so no line of the scene shows between two bands
          height: `calc(${100 / BANDS}% + 1px)`,
          animationDelay: `${band * 40}ms`,
        }}
      />
    ))}
  </Fragment>,
];

interface ISceneProps {
  nav: ISceneNav;
  /** The ground: black, but for the one or two scenes that are about people. */
  field?: keyof typeof FIELDS;
  /** What is drawn behind the scene's words: see backdrops.tsx. */
  backdrop?: ReactNode;
  /** The height in pixels of a backdrop that stands on the scene's floor, kept clear of words. */
  floor?: number;
  /** For a scene that carries its own way on. */
  ownWayOn?: boolean;
  children: ReactNode;
}

export function Scene({
  nav,
  field = 'black',
  backdrop,
  floor = 0,
  ownWayOn,
  children,
}: ISceneProps) {
  const playing = useContext(ActiveSceneContext) === nav.id;
  return (
    <section
      data-on-screen={playing || undefined}
      className={`relative flex-1 flex-col overflow-hidden ${FIELDS[field]}`}
    >
      {/* What the address names: a browser scrolls to the scene it is sent to, and never to a
          thing fixed to the window, so a step leaves the page where the visitor had it. */}
      <span id={nav.id} className="fixed left-0 top-0" />
      <PlayingContext.Provider value={playing}>
        {backdrop && (
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {backdrop}
          </div>
        )}
        <div
          className="relative flex flex-1 flex-col justify-center gap-6 p-4 sm:px-10"
          style={floor ? { paddingBottom: floor + 16 } : undefined}
        >
          {children}
        </div>
        {!ownWayOn && (
          <nav className="relative grid h-[4.5rem] grid-cols-3 items-center px-3 text-lg">
            {nav.prev ? (
              <a
                href={`#${nav.prev}`}
                data-back
                className="justify-self-start p-2 text-white/60 hover:text-white"
              >
                Back
              </a>
            ) : (
              <span />
            )}
            <span className="justify-self-center text-white/60">
              {nav.position}
            </span>
            <a
              href={`#${nav.next}`}
              data-continue
              className={`justify-self-end whitespace-nowrap ${wayOutClass}`}
            >
              {nav.nextLabel}
            </a>
          </nav>
        )}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 motion-reduce:hidden"
        >
          {CURTAINS[nav.index % CURTAINS.length]}
        </div>
      </PlayingContext.Provider>
    </section>
  );
}
