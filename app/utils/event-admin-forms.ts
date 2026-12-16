import type {
  ShouldRevalidateFunction,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import dayjs from '~/utils/dayjs';

// Form-field parsing shared by the event admin screens (tile race, bingo).

/** What an optional role or channel Select submits for "none". */
export const ROLE_NONE = 'none';

const DISCORD_ID = /^\d{5,25}$/;

/** A submitted Discord id (role, channel, server), or null for "none" and anything that isn't an id. */
export const parseRoleId = (raw: FormDataEntryValue | null): string | null => {
  const value = String(raw ?? '').trim();
  return DISCORD_ID.test(value) ? value : null;
};

/** The MemberPicker submits its selection as a JSON array of Discord ids. */
export const parseMemberIds = (raw: string): string[] | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) &&
      parsed.every(
        (id): id is string => typeof id === 'string' && DISCORD_ID.test(id),
      )
      ? parsed
      : null;
  } catch {
    return null;
  }
};

// Event dates are stored as UTC instants. Staff type them as wall-clock time in
// their own timezone; the browser converts, so the server never has to guess a
// zone. What a `datetime-local` input holds, with and without seconds:
const LOCAL_DATE_TIME_FORMATS = ['YYYY-MM-DDTHH:mm', 'YYYY-MM-DDTHH:mm:ss'];

/**
 * A stored instant as a `datetime-local` input value ("2026-12-12T23:59") in the
 * viewer's timezone. Only meaningful in the browser: on the server it would be
 * the server's timezone.
 */
export const toLocalDateTimeInput = (iso: string): string => {
  const instant = dayjs(iso);
  return instant.isValid() ? instant.format(LOCAL_DATE_TIME_FORMATS[0]) : '';
};

/**
 * The UTC instant a `datetime-local` value means in the viewer's timezone, as
 * ISO. Empty when the field holds no complete date.
 */
export const localDateTimeInputToIso = (value: string): string => {
  // Strict, so a half-typed value is not guessed at
  const local = dayjs(value, LOCAL_DATE_TIME_FORMATS, true);
  return local.isValid() ? local.toISOString() : '';
};

export const SHOWN_ON = 'shown-on';
export const SHOWN_OFF = 'shown-off';

/**
 * What an on/off field was changed to (`OnOffField` posts how it was shown, then
 * "on" when ticked). Undefined when it was left as shown, or the form did not
 * carry the field: a page loaded a while ago must not write its old state back.
 */
export const parseOnOff = (
  values: FormDataEntryValue[],
): boolean | undefined => {
  const [shown, ...ticked] = values;
  const on = ticked.includes('on');
  return shown === undefined || on === (shown === SHOWN_ON) ? undefined : on;
};

/** What a clearable date field posts once its date has been deleted. */
export const CLEARED_DATE = 'clear';

export type PlannedStartField =
  | { kind: 'unchanged' }
  | { kind: 'clear' }
  | { kind: 'set'; iso: string }
  | { kind: 'invalid' };

/**
 * What the optional "Starts" field posted. It posts nothing while untouched,
 * `CLEARED_DATE` once emptied, and otherwise an instant that has to be ahead.
 */
export const parsePlannedStart = (
  raw: FormDataEntryValue | null,
  now: number = Date.now(),
): PlannedStartField => {
  if (typeof raw !== 'string' || !raw) {
    return { kind: 'unchanged' };
  }
  if (raw === CLEARED_DATE) {
    return { kind: 'clear' };
  }
  const iso = parseEndDate(raw, now);
  return iso ? { kind: 'set', iso } : { kind: 'invalid' };
};

/**
 * The end date a form posted: a UTC ISO instant that is still ahead. Null when
 * it is missing, unreadable, or already past.
 */
export const parseEndDate = (
  raw: FormDataEntryValue | null,
  now: number = Date.now(),
): string | null => {
  if (typeof raw !== 'string' || !raw) {
    return null;
  }
  const end = dayjs(raw);
  return end.isValid() && end.isAfter(now) ? end.toISOString() : null;
};

// The events API names members as Discord mentions (`<@id>`), which Discord renders
// as a name but a web page shows raw.
/** The events service's limits on what a bingo says about itself */
export const MAX_BINGO_RULES_LENGTH = 4000;
export const MAX_BINGO_LINKS = 5;
export const MAX_BINGO_LINK_LABEL_LENGTH = 80;

/** A Wise Old Man competition, by id or pasted as its address; null when neither. */
export const parseCompetitionId = (raw: string): number | null => {
  const id = raw
    .trim()
    .match(
      /^(?:https:\/\/(?:www\.)?wiseoldman\.net\/competitions\/)?(\d{1,9})(?:[/?#].*)?$/,
    )?.[1];
  return id ? Number(id) : null;
};

export interface IBingoPageInput {
  rules: string | null;
  links: { label: string; url: string }[];
  womCompetitionId: number | null;
}

/**
 * The "Rules and links" form. All of it is sent every time, so an emptied field
 * clears what was stored. Link rows left blank are skipped.
 */
export const parseBingoPage = (form: {
  rules: string;
  linkLabels: string[];
  linkUrls: string[];
  competition: string;
}): { page: IBingoPageInput } | { errors: string[] } => {
  const rules = form.rules.trim();
  const links = form.linkLabels
    .map((label, row) => ({
      label: label.trim(),
      url: (form.linkUrls[row] ?? '').trim(),
    }))
    .filter(link => link.label || link.url);
  const competition = form.competition.trim();
  const womCompetitionId = parseCompetitionId(competition);
  const errors = [
    ...(rules.length > MAX_BINGO_RULES_LENGTH
      ? [`Keep the rules under ${MAX_BINGO_RULES_LENGTH} characters.`]
      : []),
    ...(links.length > MAX_BINGO_LINKS
      ? [`A bingo takes ${MAX_BINGO_LINKS} links at most.`]
      : []),
    ...(links.some(link => !link.label || !link.url)
      ? ['Give every link a name and an address.']
      : []),
    ...(links.some(
      link =>
        link.url &&
        !(link.url.startsWith('https://') && URL.canParse(link.url)),
    )
      ? ['A link has to be an https:// address.']
      : []),
    ...(competition && womCompetitionId === null
      ? ['Give the competition as its id, or paste its Wise Old Man link.']
      : []),
  ];
  return errors.length > 0
    ? { errors }
    : { page: { rules: rules || null, links, womCompetitionId } };
};

const MEMBER_MENTION = /<@(\d+)>/g;

/** The Discord ids an API message mentions. */
export const mentionedMemberIds = (message: string): string[] => [
  ...new Set([...message.matchAll(MEMBER_MENTION)].map(match => match[1])),
];

/** The message with each mention swapped for the member's name, where known. */
export const nameMemberMentions = (
  message: string,
  nameByDiscordId: Record<string, string>,
): string =>
  message.replace(
    MEMBER_MENTION,
    (_, id: string) => nameByDiscordId[id] ?? `member ${id}`,
  );

/**
 * React Router 7 skips revalidation after an action that returns 4xx/5xx; Remix v2
 * reloaded anyway. The admin screens depend on that reload: a rejected save (409
 * when another staff member moved the board version, or the API refusing an
 * override) must still pick up fresh loader data, or every retry repeats the
 * stale request.
 */
export const revalidateAfterFailedActions: ShouldRevalidateFunction = ({
  actionStatus,
  defaultShouldRevalidate,
}) =>
  (actionStatus !== undefined && actionStatus >= 400) ||
  defaultShouldRevalidate;

const withoutTab = ({ pathname, search }: URL) => {
  const params = new URLSearchParams(search);
  params.delete('tab');
  return `${pathname}?${params}`;
};

/**
 * A navigation that changed ?tab= and nothing else: another view of what is
 * already loaded, so a route's shouldRevalidate can skip its loader.
 */
export const isTabChange = ({
  currentUrl,
  nextUrl,
  formMethod,
}: ShouldRevalidateFunctionArgs): boolean =>
  !formMethod &&
  currentUrl.search !== nextUrl.search &&
  withoutTab(currentUrl) === withoutTab(nextUrl);

/** Admin screens are working tools: wider than the public pages' reading width. */
export const ADMIN_MAX_WIDTH = '1536px';

/** How the admin screens write an event's start and end. */
export const EVENT_DATE_FORMAT = 'ddd MMM D, YYYY [at] h:mm A';
