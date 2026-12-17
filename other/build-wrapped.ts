import * as path from 'node:path';
import { parseArgs } from 'node:util';
import fsExtra from 'fs-extra';
import { saveWrapped, setWrappedPublished } from '~/data/wrapped';
import { loadWrappedInputs } from '~/services/wrapped-inputs.server';
import { getUsersWithNicknames } from '~/services/sanguine-service.server';
import { buildWrapped, yearWindow } from '~/utils/wrapped.server';
import { renderCard } from './wrapped-card';

/**
 * Compiles Sanguine Wrapped: `npm run wrapped:build -- --year 2026`.
 *
 * A dry run by default: it reads the database and writes what it would store to `.wrapped/`,
 * each member's share card beside their document.
 * `--write` stores it. `--members a,b` keeps only those members' documents (the clan's totals
 * and every rank are still worked out over the whole roster). `--from` / `--to` (ISO instants)
 * replace the calendar year in clan time. `--refresh` asks Wise Old Man and TempleOSRS again
 * in place of the answers kept in `.wrapped/cache/`. `--log-dates` also asks Temple for the dated
 * collection log of each member being compiled, one request an account: Temple asks that this
 * is not done for many players, so it is off unless said. `--competitions` asks Wise Old Man for
 * the standings of each finished competition it does not hold yet, one request each; without
 * it the competitions are left out unless every one is already kept. `--publish` / `--unpublish` open or
 * hide a stored year and do nothing else.
 */
const { values: args } = parseArgs({
  options: {
    year: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    members: { type: 'string' },
    refresh: { type: 'boolean', default: false },
    'log-dates': { type: 'boolean', default: false },
    competitions: { type: 'boolean', default: false },
    write: { type: 'boolean', default: false },
    publish: { type: 'boolean', default: false },
    unpublish: { type: 'boolean', default: false },
  },
});

const year = Number(args.year);
if (!Number.isInteger(year)) {
  throw new Error('Say which year: --year 2026');
}
const window = {
  ...yearWindow(year),
  ...(args.from && { from: new Date(args.from).toISOString() }),
  ...(args.to && { to: new Date(args.to).toISOString() }),
};
if (window.from >= window.to) {
  throw new Error('--from has to come before --to');
}

// Picked out of the address, never parsed: a failed parse prints all of it, password included
const [, host = '?', database = '?'] =
  /@([^/]+)\/([^?]*)/.exec(process.env.DATABASE_URL ?? '') ?? [];
console.log(`Database: ${database} on ${host}`);

if (args.publish && args.unpublish) {
  throw new Error('--publish or --unpublish, not both');
}
if ((args.publish || args.unpublish) && args.write) {
  throw new Error('Publishing is its own step: --write first, then --publish');
}
if (args.publish || args.unpublish) {
  await setWrappedPublished(year, args.publish);
  console.log(`Wrapped ${year} is now ${args.publish ? 'public' : 'hidden'}.`);
  process.exit(0);
}

console.log(`Wrapped ${year}: ${window.from} up to ${window.to}`);

const generatedAt = new Date().toISOString();
const only = args.members?.split(',').map(id => id.trim());
const [users, inputs] = await Promise.all([
  getUsersWithNicknames(),
  loadWrappedInputs(window, generatedAt, {
    refresh: args.refresh,
    competitions: args.competitions,
    ...(args['log-dates'] && {
      askFor: discordId => !only || only.includes(discordId),
    }),
  }),
]);
const wrapped = buildWrapped(inputs);

const members = only
  ? wrapped.members.filter(member => only.includes(member.discordId))
  : wrapped.members;
const nicknameOf = new Map(users.map(user => [user.discordId, user.nickname]));

console.table(
  members.slice(0, 25).map(member => ({
    member: nicknameOf.get(member.discordId),
    drops: member.drops?.count ?? 0,
    points: member.drops?.points ?? 0,
    gp: member.drops?.gp ?? 0,
    clanPoints: member.clanPoints?.earned ?? 0,
    raids: member.raids?.count ?? 0,
    slayer: member.slayer?.completed ?? 0,
    kills: member.kills?.total ?? 0,
    xp: member.xp?.total ?? 0,
    log: member.collectionLog
      ? `${member.collectionLog.gained ?? '?'} of ${member.collectionLog.slots}`
      : '',
    pbs: member.personalBests?.set ?? 0,
    comps: member.entered?.count ?? 0,
    events: member.teamEvents?.length ?? 0,
    plugin: member.usesPlugin ? 'yes' : '',
    gm: member.grandmasterSince?.slice(0, 10) ?? '',
    cape: `${member.capeRank.start} > ${member.capeRank.end}`,
  })),
);
const guests = wrapped.members.filter(member =>
  inputs.guests.includes(member.discordId),
);
console.log(
  `${members.length} of ${wrapped.members.length} members, ` +
    `${guests.length} of them guests and off the boards, ` +
    `${wrapped.clan.drops?.count ?? 0} clan drops in the period.`,
);

const cards = new Map(
  await Promise.all(
    members.map(async member => {
      const name = nicknameOf.get(member.discordId) ?? '';
      const card = await renderCard({ year, name, member });
      return [member.discordId, card] as const;
    }),
  ),
);

if (args.write) {
  const [stored] = await saveWrapped(
    window,
    { clan: wrapped.clan, members },
    generatedAt,
    cards,
  );
  console.log(
    `Stored. Wrapped ${year} is ${stored.published ? 'public' : 'hidden until --publish'}.`,
  );
} else {
  const outDir = path.join(process.cwd(), '.wrapped', String(year));
  await fsExtra.emptyDir(outDir);
  await fsExtra.writeJson(path.join(outDir, 'clan.json'), wrapped.clan, {
    spaces: 2,
  });
  await Promise.all(
    members.flatMap(member => [
      fsExtra.writeJson(path.join(outDir, `${member.discordId}.json`), member, {
        spaces: 2,
      }),
      fsExtra.writeFile(
        path.join(outDir, `${member.discordId}.png`),
        cards.get(member.discordId) ?? '',
      ),
    ]),
  );
  console.log(`Dry run: nothing stored. Read it in ${outDir}`);
}
process.exit(0);
