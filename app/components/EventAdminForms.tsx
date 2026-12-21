import { useState } from 'react';
import { Form, useNavigation } from 'react-router';
import { Box, Flex, Select, Text } from '@radix-ui/themes';
import { Button } from '~/components/button';
import { Input } from '~/components/input';
import { Label } from '~/components/label';
import { IPickerMember, MemberPicker } from '~/components/MemberPicker';
import { SectionHeading } from '~/components/SectionHeading';
import type {
  IGuildRole,
  IGuildTextChannel,
} from '~/services/discord-admin-service.server';
import {
  CLEARED_DATE,
  localDateTimeInputToIso,
  ROLE_NONE,
  SHOWN_OFF,
  SHOWN_ON,
  toLocalDateTimeInput,
} from '~/utils/event-admin-forms';
import { useHydrated } from '~/utils/dayjs';

// Form pieces shared by the event admin screens (tile race, bingo). Each posts
// to the page's own action with an `intent`, so the two screens differ only in
// what their actions call.

export const fieldClass = 'flex flex-col gap-1.5';

/**
 * Which page-level form action is in flight, if any. Covers the whole round
 * trip — action POST *and* the loader revalidation after it — so buttons stay
 * busy until the fresh data is actually on screen (navigation.state ===
 * 'submitting' alone re-enables them while the page is still refetching).
 * Per-row fetcher actions track their own fetcher instead.
 */
export const usePendingIntent = (): string | null => {
  const navigation = useNavigation();
  return navigation.state !== 'idle' && navigation.formData
    ? String(navigation.formData.get('intent') ?? '') || null
    : null;
};

export function ActionErrors({ errors }: { errors: string[] }) {
  return (
    <Box mt="2">
      {errors.map(error => (
        <Text key={error} as="p" size="4" className="text-red-400">
          {error}
        </Text>
      ))}
    </Box>
  );
}

/** The line a form's action leaves behind when it went through. */
export function SavedNote({
  show,
  children = 'Saved.',
}: {
  show: boolean;
  children?: string;
}) {
  return show ? (
    <Text as="p" size="3" role="status" className="mt-2 text-green-400">
      {children}
    </Text>
  ) : null;
}

/** A channel is required unless `noneLabel` names the choice of none. */
export function ChannelSelect({
  name,
  channels,
  defaultValue,
  noneLabel,
}: {
  name: string;
  channels: IGuildTextChannel[];
  defaultValue?: string;
  noneLabel?: string;
}) {
  return (
    <Select.Root
      name={name}
      required={!noneLabel}
      defaultValue={defaultValue ?? (noneLabel ? ROLE_NONE : undefined)}
    >
      <Select.Trigger placeholder="Pick a channel" className="min-w-56" />
      <Select.Content>
        {noneLabel && <Select.Item value={ROLE_NONE}>{noneLabel}</Select.Item>}
        {channels.map(channel => (
          <Select.Item key={channel.id} value={channel.id}>
            #{channel.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select.Root>
  );
}

/**
 * Discord role for a team: announcements tag the role instead of pinging every
 * member. Sourced like the channel pickers (bot token, guild roles minus
 * @everyone and bot roles). Optional on a tile race, where "No role" falls
 * back to member pings; `required` (bingo) drops that choice. `name` and
 * `noneLabel` let the same picker ask for any other role.
 */
export function RoleSelect({
  roles,
  defaultValue,
  id,
  required = false,
  name = 'teamRole',
  noneLabel = 'No role — tag members individually',
}: {
  roles: IGuildRole[];
  defaultValue?: string;
  id?: string;
  required?: boolean;
  name?: string;
  noneLabel?: string;
}) {
  return (
    <Select.Root
      name={name}
      required={required}
      defaultValue={defaultValue ?? (required ? undefined : ROLE_NONE)}
    >
      <Select.Trigger id={id} placeholder="Pick a role" className="min-w-56" />
      <Select.Content>
        {!required && <Select.Item value={ROLE_NONE}>{noneLabel}</Select.Item>}
        {roles.map(role => (
          <Select.Item key={role.id} value={role.id}>
            @{role.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select.Root>
  );
}

/**
 * The approvals + announcements channel pickers, side by side. A bingo also
 * passes `submissionsChannelId` (null for none) to get the optional picker of
 * the channel each submitted drop is posted in.
 */
export function ChannelFields({
  channels,
  approvalsChannelId,
  announcementsChannelId,
  submissionsChannelId,
}: {
  channels: IGuildTextChannel[];
  approvalsChannelId?: string;
  announcementsChannelId?: string;
  submissionsChannelId?: string | null;
}) {
  return (
    <>
      <div className={fieldClass}>
        <Label className="text-lg" htmlFor="approvalsChannelId">
          Approvals channel (private)
        </Label>
        <ChannelSelect
          name="approvalsChannelId"
          channels={channels}
          defaultValue={approvalsChannelId}
        />
      </div>
      <div className={fieldClass}>
        <Label className="text-lg" htmlFor="announcementsChannelId">
          Announcements channel (public)
        </Label>
        <ChannelSelect
          name="announcementsChannelId"
          channels={channels}
          defaultValue={announcementsChannelId}
        />
      </div>
      {submissionsChannelId !== undefined && (
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="submissionsChannelId">
            Submissions channel (public)
          </Label>
          <ChannelSelect
            name="submissionsChannelId"
            channels={channels}
            defaultValue={submissionsChannelId ?? undefined}
            noneLabel="None: submitted drops are not posted"
          />
        </div>
      )}
    </>
  );
}

/**
 * A date and time typed in the viewer's own timezone and posted as an exact
 * instant (ISO) under `name`. The conversion needs the browser's timezone, so
 * the field fills in after hydration and posts nothing until it holds a date.
 * With `onlyWhenChanged`, an untouched field posts nothing, so saving other
 * settings never moves the date. With `clearable`, emptying a field that held a
 * date posts `CLEARED_DATE`, which is how an optional date is removed.
 */
export function LocalDateTimeField({
  id,
  name,
  label,
  defaultIso,
  required = false,
  onlyWhenChanged = false,
  clearable = false,
}: {
  id: string;
  name: string;
  label: string;
  /** The current value, if there is one to show */
  defaultIso?: string;
  required?: boolean;
  onlyWhenChanged?: boolean;
  clearable?: boolean;
}) {
  const hydrated = useHydrated();
  // null until the viewer edits the field
  const [edited, setEdited] = useState<string | null>(null);
  const shown =
    edited ?? (hydrated && defaultIso ? toLocalDateTimeInput(defaultIso) : '');
  const posted =
    edited === null
      ? onlyWhenChanged
        ? ''
        : defaultIso ?? ''
      : clearable && edited === '' && defaultIso
        ? CLEARED_DATE
        : localDateTimeInputToIso(edited);
  const zone = hydrated
    ? Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, ' ')
    : null;

  return (
    <div className={fieldClass}>
      <Label className="text-lg" htmlFor={id}>
        {label}
        {zone && <span className="text-sm text-gray-500"> ({zone} time)</span>}
      </Label>
      <Input
        id={id}
        type="datetime-local"
        required={required}
        value={shown}
        onChange={event => setEdited(event.target.value)}
        className="w-64 text-lg"
      />
      <input type="hidden" name={name} value={posted} />
    </div>
  );
}

/**
 * A yes or no setting. It posts how it was shown and then, when ticked, "on"
 * under `name`, so the action can tell a change from a box left alone
 * (`parseOnOff`).
 */
function OnOffField({
  name,
  label,
  defaultChecked,
}: {
  name: string;
  label: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-center gap-2 pb-1 text-lg text-gray-300">
      <input
        type="hidden"
        name={name}
        value={defaultChecked ? SHOWN_ON : SHOWN_OFF}
      />
      <input
        type="checkbox"
        name={name}
        value="on"
        defaultChecked={defaultChecked}
      />
      {label}
    </label>
  );
}

/** When the event ends, posted under `endDate`. */
export function EndDateTimeField(
  props: Omit<
    Parameters<typeof LocalDateTimeField>[0],
    'name' | 'label' | 'clearable'
  >,
) {
  return <LocalDateTimeField {...props} name="endDate" label="Ends" />;
}

/**
 * End date and Discord channels for an open event (intent `updatesettings`).
 * No channel list (Discord API hiccup) degrades to the end date only — the
 * action leaves channels untouched when they aren't submitted. A draft whose
 * public page announces its start also gets a "Starts" field (`plannedStart`).
 * An event that can start and end by itself gets a tick box for each
 * (`autoStart`, `autoEnd`), and a bingo whose approver role this visitor may
 * choose gets its picker (`approverRole`).
 */
export function EventSettingsForm({
  endDate,
  plannedStart,
  channels,
  approvalsChannelId,
  announcementsChannelId,
  submissionsChannelId,
  autoStart,
  autoEnd,
  approverRole,
  errors,
}: {
  /** The end to show in the field; omit when the event has no real one yet */
  endDate?: string;
  /**
   * When the draft is expected to start, null for "not set yet". Omit to leave
   * the field out (a running event, or one whose page doesn't announce it).
   */
  plannedStart?: string | null;
  channels: IGuildTextChannel[];
  approvalsChannelId: string;
  announcementsChannelId: string;
  /** A bingo's submissions channel, null for none. Omit to leave the picker out. */
  submissionsChannelId?: string | null;
  /** Whether it starts / ends by itself. Omit either to leave its box out. */
  autoStart?: boolean;
  autoEnd?: boolean;
  /**
   * The role that approves drops besides staff, null for none, among the
   * server's roles. `managesBingo`: in a server other than Sanguine's its
   * holders manage the bingo on this site too.
   */
  approverRole?: {
    roles: IGuildRole[];
    roleId: string | null;
    managesBingo: boolean;
  };
  errors?: string[] | null;
}) {
  const pendingIntent = usePendingIntent();
  return (
    <>
      <Form method="post" className="flex flex-col gap-4">
        <input type="hidden" name="intent" value="updatesettings" />
        <SectionHeading title="When it runs" />
        <Flex gap="4" wrap="wrap" align="end">
          {plannedStart !== undefined && (
            <LocalDateTimeField
              id="settingsPlannedStart"
              name="plannedStart"
              label="Starts"
              defaultIso={plannedStart ?? undefined}
              onlyWhenChanged
              clearable
            />
          )}
          <EndDateTimeField
            id="settingsEndDate"
            defaultIso={endDate}
            onlyWhenChanged
          />
        </Flex>
        {(autoStart !== undefined || autoEnd !== undefined) && (
          <Flex direction="column" gap="1">
            {autoStart !== undefined && (
              <OnOffField
                name="autoStart"
                label="Start by itself at the start time"
                defaultChecked={autoStart}
              />
            )}
            {autoEnd !== undefined && (
              <>
                <OnOffField
                  name="autoEnd"
                  label="End by itself at the end time"
                  defaultChecked={autoEnd}
                />
                <Text as="p" size="2" className="max-w-3xl text-gray-500">
                  Ending by itself: at the end time no more drops are taken, and
                  it closes with its final standings once staff have approved or
                  rejected the ones still waiting.
                </Text>
              </>
            )}
          </Flex>
        )}
        {channels.length > 0 && (
          <>
            <SectionHeading title="Discord channels" />
            <Flex gap="4" wrap="wrap" align="end">
              <ChannelFields
                channels={channels}
                approvalsChannelId={approvalsChannelId}
                announcementsChannelId={announcementsChannelId}
                submissionsChannelId={submissionsChannelId}
              />
            </Flex>
          </>
        )}
        {approverRole && approverRole.roles.length > 0 && (
          <>
            <SectionHeading title="Approvers" />
            <Flex>
              <div className={fieldClass}>
                <Label className="text-lg" htmlFor="settingsApproverRole">
                  Approver role
                </Label>
                <RoleSelect
                  id="settingsApproverRole"
                  name="approverRoleId"
                  roles={approverRole.roles}
                  defaultValue={approverRole.roleId ?? undefined}
                  noneLabel="Staff only"
                />
              </div>
            </Flex>
            <Text as="p" size="2" className="max-w-3xl text-gray-500">
              {approverRole.managesBingo
                ? "Whoever holds it may approve and reject drops in Discord, and manage this bingo on this page after signing in with Discord. The server's Administrators always can."
                : 'Whoever holds it may approve and reject drops, besides staff.'}
            </Text>
          </>
        )}
        <Button
          type="submit"
          variant="primary"
          className="w-fit"
          disabled={pendingIntent !== null}
          loading={pendingIntent === 'updatesettings'}
        >
          Save settings
        </Button>
      </Form>
      {errors && <ActionErrors errors={errors} />}
    </>
  );
}

/** Name, roster, and role inputs for one team — the body of the edit form. */
export function TeamEditFields({
  teamId,
  name,
  memberDiscordIds,
  roleId,
  roles,
  members,
  roleRequired = false,
  fromRoles = false,
}: {
  teamId: string;
  name: string;
  memberDiscordIds: string[];
  roleId: string | null;
  roles: IGuildRole[];
  members: IPickerMember[];
  roleRequired?: boolean;
  /** The roster is whoever holds the team's role, so there is nobody to pick */
  fromRoles?: boolean;
}) {
  return (
    <>
      <div className={fieldClass}>
        <Label className="text-lg" htmlFor={`editName-${teamId}`}>
          Team name
        </Label>
        <Input
          id={`editName-${teamId}`}
          name="name"
          required
          maxLength={50}
          defaultValue={name}
          className="text-lg"
        />
      </div>
      {fromRoles ? (
        <input type="hidden" name="fromRoles" value="1" />
      ) : (
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor={`editMembers-${teamId}`}>
            Members
          </Label>
          <MemberPicker
            id={`editMembers-${teamId}`}
            members={members}
            inputName="members"
            defaultSelectedIds={memberDiscordIds}
          />
        </div>
      )}
      <div className={fieldClass}>
        <Label className="text-lg" htmlFor={`editRole-${teamId}`}>
          Team role
        </Label>
        <RoleSelect
          id={`editRole-${teamId}`}
          roles={roles}
          defaultValue={roleId ?? undefined}
          required={roleRequired}
        />
      </div>
    </>
  );
}

/** Add-a-team form (intent `addteam`), under the teams table. */
export function AddTeamForm({
  roles,
  members,
  errors,
  roleRequired = false,
  fromRoles = false,
}: {
  roles: IGuildRole[];
  members: IPickerMember[];
  errors?: string[] | null;
  roleRequired?: boolean;
  /**
   * The roster is whoever holds the team's role: there is nobody to pick, and
   * with no role chosen the events service makes one, plus the team's channels
   */
  fromRoles?: boolean;
}) {
  const submitting = usePendingIntent() === 'addteam';

  return (
    <Box mt="4" className="max-w-xl">
      <Text as="p" size="4" className="text-osrs-orange">
        Add a team
      </Text>
      <Form method="post" className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="intent" value="addteam" />
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="teamName">
            Team name
          </Label>
          <Input
            id="teamName"
            name="name"
            required
            maxLength={50}
            className="text-lg"
            placeholder="Blood Reapers"
          />
        </div>
        {fromRoles ? (
          <input type="hidden" name="fromRoles" value="1" />
        ) : (
          <div className={fieldClass}>
            <Label className="text-lg" htmlFor="members">
              Members
            </Label>
            <MemberPicker id="members" members={members} inputName="members" />
          </div>
        )}
        <div className={fieldClass}>
          <Label className="text-lg" htmlFor="teamRole">
            Team role
          </Label>
          <RoleSelect
            id="teamRole"
            roles={roles}
            required={roleRequired && !fromRoles}
            noneLabel={
              fromRoles ? 'Make a new role and team channels' : undefined
            }
          />
          {fromRoles && (
            <Text size="3" className="text-gray-500">
              Whoever holds the role is on the team. Players pick theirs on the
              join panel; move someone by changing their role in Discord.
            </Text>
          )}
        </div>
        {errors && <ActionErrors errors={errors} />}
        <Button
          variant="primary"
          type="submit"
          loading={submitting}
          className="w-fit"
        >
          {submitting ? 'Adding…' : 'Add team'}
        </Button>
      </Form>
    </Box>
  );
}

/**
 * End / cancel an open event (intents `end` and `cancel`), each behind a
 * confirm. `noun` is the event in a sentence: "race", "bingo".
 */
export function DangerZone({
  noun,
  errors,
  pendingSubmissions = 0,
}: {
  noun: string;
  errors?: string[] | null;
  /** Submissions still awaiting approval: ending closes the door on them */
  pendingSubmissions?: number;
}) {
  const pendingIntent = usePendingIntent();
  const submitting = pendingIntent !== null;
  return (
    <Box>
      <SectionHeading title="Danger zone" />
      <Flex gap="3" mt="3">
        <Form
          method="post"
          onSubmit={e => {
            const pending =
              pendingSubmissions > 0
                ? `${pendingSubmissions} submission${pendingSubmissions === 1 ? ' is' : 's are'} still awaiting approval and can no longer be approved once the ${noun} ends. `
                : '';
            if (!confirm(`${pending}End the ${noun} and post final standings?`))
              e.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="end" />
          <Button
            variant="gold"
            type="submit"
            disabled={submitting}
            loading={pendingIntent === 'end'}
          >
            {pendingIntent === 'end' ? 'Ending…' : `End ${noun}`}
          </Button>
        </Form>
        <Form
          method="post"
          onSubmit={e => {
            if (
              !confirm(
                `Cancel the ${noun}? Progress stays in the database but the ${noun} is over.`,
              )
            )
              e.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="cancel" />
          <Button
            variant="danger"
            type="submit"
            disabled={submitting}
            loading={pendingIntent === 'cancel'}
          >
            {pendingIntent === 'cancel' ? 'Cancelling…' : `Cancel ${noun}`}
          </Button>
        </Form>
      </Flex>
      {errors && <ActionErrors errors={errors} />}
    </Box>
  );
}
