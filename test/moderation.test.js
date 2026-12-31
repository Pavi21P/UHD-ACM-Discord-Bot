const { dataDir, member, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
const { createModerationCommand } = require('../modules/moderation/actions');
const { canModerate } = require('../core/permissions');
let files = 0;
const temp = () => path.join(dataDir, 'test-' + (++files) + '.json');
function interaction(actor, target, permission, duration = '10') {
  const responses = [];
  return { responses, user: { id: actor.id, tag: actor.id }, client: { user: { id: 'bot' } }, guildId: 'g',
    memberPermissions: { has: p => p === permission },
    guild: guild('g', { members: { fetch: async id => id === actor.id ? actor : target } }),
    options: { getUser: () => ({ id: target.id, tag: target.id }), getString: name => (name === 'duration' ? String(duration) : 'Test reason'), getInteger: () => null },
    deferReply: async () => {}, reply: async r => responses.push(r), editReply: async r => responses.push(r) };
}
test('moderation rejects equal/higher roles, self, owner and bot', () => {
  const actor = member('mod', 5);
  for (const target of [member('high', 6), member('equal', 5), member('mod', 1), member('owner', 1), member('bot', 1)]) assert.equal(canModerate(actor, target, 'owner', 'bot'), false);
  assert.equal(canModerate(actor, member('low', 1), 'owner', 'bot'), true);
  assert.equal(canModerate(member('owner', 0), member('high', 10), 'owner', 'bot'), true);
});
for (const [action, permission] of [['ban', P.BanMembers], ['kick', P.KickMembers]]) {
  test(action + ' rejects timeout-only permission', async () => {
    const actor = member('mod', 5, [P.ModerateMembers]);
    const i = interaction(actor, member('target', 1), P.ModerateMembers);
    await createModerationCommand(action).execute(i);
    assert.match(i.responses[0].content, /do not have permission/);
  });
  test(action + ' passes the correct reason argument', async () => {
    const actor = member('mod', 5, [permission]); const target = member('target', 1);
    target.bannable = target.kickable = true;
    let received; target[action] = async reason => { received = reason; };
    await createModerationCommand(action).execute(interaction(actor, target, permission));
    assert.deepEqual(received, action === 'ban' ? { reason: 'Test reason' } : 'Test reason');
  });
}
test('mute uses Discord timeout and validates duration', async () => {
  const actor = member('mod', 5, [P.ModerateMembers]); const target = member('target', 1);
  target.moderatable = true;
  const durations = []; target.timeout = async duration => durations.push(duration);
  for (const duration of [0, -1, 40321, 10]) await createModerationCommand('mute').execute(interaction(actor, target, P.ModerateMembers, duration));
  assert.deepEqual(durations, [600000]);
});
test('unmute removes an existing Discord timeout', async () => {
  const actor = member('mod', 5, [P.ModerateMembers]); const target = member('target', 1);
  target.roles.cache.find = () => undefined; target.isCommunicationDisabled = () => true; target.moderatable = true;
  let received; target.timeout = async duration => { received = duration; };
  const i = interaction(actor, target, P.ModerateMembers); i.guild.members.fetchMe = async () => member('bot', 10);
  await createModerationCommand('unmute').execute(i); assert.equal(received, null);
});
test('legacy unmute removes the Muted role', async () => {
  const actor = member('mod', 5, [P.ModerateMembers]); const target = member('target', 1);
  const role = { id: 'muted', name: 'Muted', editable: true };
  target.roles.cache.find = () => role; target.isCommunicationDisabled = () => false; target.manageable = true;
  let removed; target.roles.remove = async r => { removed = r; };
  const i = interaction(actor, target, P.ModerateMembers);
  i.guild.members.fetchMe = async () => member('bot', 10, [P.ManageRoles]);
  await createModerationCommand('unmute').execute(i); assert.equal(removed, role);
});
const { createTempbanStore, releaseExpired } = require('../modules/moderation/tempbans');
const tempbans = require('../modules/moderation/tempbans');
const moderation = require('../modules/moderation');
const cases = require('../core/cases');
const { EventEmitter } = require('node:events');

function banInteraction(name, fetchTarget, options = {}) {
  const actor = member('mod', 5, [P.BanMembers]);
  const banned = [];
  const g = guild('ban-' + name, { members: { fetch: async id => (id === 'mod' ? actor : fetchTarget()), ban: async (id, o) => banned.push([id, o]) } });
  return Object.assign(command({ target: { id: 'gone', tag: 'gone' }, ...options }, { guild: g, appPermissions: { has: () => true } }), { banned });
}
test('ban works on someone who already left, and records a case', async () => {
  const i = banInteraction('left', async () => { throw discordError(10007); }, { reason: 'spam', delete_days: 2 });
  await createModerationCommand('ban').execute(i);
  assert.deepEqual(i.banned, [['gone', { reason: 'spam', deleteMessageSeconds: 172800 }]]);
  assert.match(i.last(), /case #1/);
  assert.equal(cases.get(i.guildId, 1).reason, 'spam');
});
test('ban stops when Discord cannot say whether the person is a member', async () => {
  const i = banInteraction('outage', async () => { throw discordError(500); });
  await assert.rejects(createModerationCommand('ban').execute(i));
  assert.deepEqual(i.banned, []);
});
test('tempban is saved, and a later permanent ban cancels the timer', async () => {
  const missing = async () => { throw discordError(10007); };
  const i = banInteraction('temp', missing, { duration: '3d' });
  await createModerationCommand('tempban').execute(i);
  assert.match(i.last(), /banned for 3 days/);
  const saved = tempbans.list().find(b => b.guildId === i.guildId);
  assert.ok(Math.abs(saved.until - Date.now() - 3 * 86400000) < 5000);
  await createModerationCommand('ban').execute(banInteraction('temp', missing));
  assert.equal(tempbans.list().some(b => b.guildId === i.guildId), false);
});
test('unbanning by hand cancels the timer', t => {
  const client = Object.assign(new EventEmitter(), { guilds: { cache: new Map() } });
  t.after(moderation.start(client));
  tempbans.set('hand', 'u', Date.now() + 1e6);
  client.emit('guildBanRemove', { guild: { id: 'hand' }, user: { id: 'u' } });
  assert.equal(tempbans.list().some(b => b.guildId === 'hand'), false);
});
test('expired temporary bans end once, survive failures and leave the rest alone', async t => {
  t.mock.method(console, 'error', () => {});
  const file = temp(); const store = createTempbanStore(file);
  store.set('g', 'due', 100); store.set('g', 'later', 900); store.set('g', 'fails', 100); store.set('g', 'already', 100); store.set('left', 'x', 100);
  const calls = [];
  const g = guild('g', { members: { unban: async id => { calls.push(id); if (id === 'fails') throw discordError(50013); if (id === 'already') throw discordError(10026); } } });
  const client = { user: { id: 'bot', tag: 'bot' }, users: { fetch: async id => ({ id, tag: id }) }, guilds: { cache: new Map([['g', g]]) } };
  await releaseExpired(client, store, 200);
  await releaseExpired(client, store, 201);
  assert.deepEqual(calls, ['due', 'fails', 'already'], 'a failure waits before trying again');
  assert.deepEqual(createTempbanStore(file).list().map(b => b.userId), ['later', 'fails', 'x']);
});
test('a temporary ban extended while the old one is ending keeps its new end time', async () => {
  const store = createTempbanStore(temp()); store.set('g2', 'u', 100);
  const g = guild('g2', { members: { unban: async () => store.set('g2', 'u', 5000) } });
  await releaseExpired({ user: { id: 'bot', tag: 'bot' }, users: { fetch: async id => ({ id, tag: id }) }, guilds: { cache: new Map([['g2', g]]) } }, store, 200);
  assert.equal(store.list()[0].until, 5000);
});
test('cleanup skips pinned and old messages and honours the filters', async () => {
  const { collect } = require('../modules/moderation/cleanup');
  const now = Date.now();
  const all = Array.from({ length: 250 }, (_, n) => ({ id: String(n), pinned: n === 1, createdTimestamp: now - n * 1000, author: { id: n % 2 ? 'a' : 'b' } }));
  const channel = list => ({ messages: { fetch: async ({ limit, before }) => { const s = before ? list.findIndex(m => m.id === before) + 1 : 0; return new Map(list.slice(s, s + limit).map(m => [m.id, m])); } } });
  assert.deepEqual((await collect(channel(all), { count: 3, matches: () => true, now })).map(m => m.id), ['0', '2', '3']);
  assert.equal((await collect(channel(all), { count: 100, matches: m => m.author.id === 'a', now })).length, 100);
  const old = [...all.slice(0, 2), { ...all[2], createdTimestamp: now - 15 * 86400000 }];
  assert.deepEqual((await collect(channel(old), { count: 10, matches: () => true, now })).map(m => m.id), ['0']);
});
test('editing a case reason updates the log message', async () => {
  let edited;
  const channel = { id: 'log', name: 'server-logs', isTextBased: () => true, messages: { fetch: async () => ({ edit: async p => { edited = p.embeds[0].toJSON(); } }) }, send: async () => ({ id: 'm1', channelId: 'log' }) };
  const g = guild('edit', { channels: { cache: { get: id => (id === 'log' ? channel : undefined), find: f => (f(channel) ? channel : null) } } });
  await cases.logAction(g, 'ban', { id: 'u', tag: 'u' }, { id: 'm', tag: 'm' }, 'old');
  const i = command({ sub: 'reason', number: 1, reason: 'new' }, { guild: g });
  await require('../modules/moderation/case').execute(i);
  assert.equal(edited.fields.find(f => f.name === 'Reason').value, 'new');
  const none = command({ sub: 'view', number: 7 }, { guild: g });
  await require('../modules/moderation/case').execute(none);
  assert.match(none.last(), /no case #7/);
});
test('cleanup reports the right number even for a single message', async () => {
  // discord.js returns an empty collection when it deletes one message it had not cached.
  const only = { id: '1', pinned: false, createdTimestamp: Date.now(), author: { id: 'a' }, content: 'x' };
  const deleted = [];
  const channel = { messages: { fetch: async () => new Map([['1', only]]) }, bulkDelete: async ids => { deleted.push(...ids); return new Map(); } };
  const i = command({ count: 1 }, { guild: guild('cl'), channel, appPermissions: { has: () => true } });
  await require('../modules/moderation/cleanup').execute(i);
  assert.deepEqual(deleted, ['1']);
  assert.match(i.last(), /Deleted 1 message\./);
});
