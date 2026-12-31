const { dataDir, member, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
const { createQotdStore } = require('../modules/qotd/store');
const { nextPostTime, postNext, isDue, runDue } = require('../modules/qotd/scheduler');
let files = 0;
const temp = () => path.join(dataDir, 'test-' + (++files) + '.json');
for (const [input, expected] of [
  ['2026-07-01T14:00:00Z', '2026-07-01T15:00:00.000Z'],
  ['2026-12-01T14:00:00Z', '2026-12-01T16:00:00.000Z'],
  ['2026-03-07T17:00:00Z', '2026-03-08T15:00:00.000Z'],
  ['2026-10-31T17:00:00Z', '2026-11-01T16:00:00.000Z']
]) test('QOTD local 10am schedule from ' + input, () => {
  assert.equal(nextPostTime(new Date(input), 'America/Chicago').toISOString(), expected);
});
test('QOTD failure preserves queue across reload', async t => {
  const file = temp(t); const store = createQotdStore(file);
  store.add({ question: 'Keep me', submittedBy: 'user' });
  const client = { channels: { fetch: async () => ({ guildId: 'g', isTextBased: () => true, isSendable: () => true, send: async () => { throw new Error('Missing permissions'); } }) } };
  await assert.rejects(postNext(client, 'channel', store));
  assert.equal(createQotdStore(file).load()[0].question, 'Keep me');
});
test('successful QOTD preserves concurrent additions and suppresses mentions', async t => {
  const store = createQotdStore(temp(t)); store.add({ question: '@everyone', submittedBy: 'user' });
  const client = { channels: { fetch: async () => ({ guildId: 'g', isTextBased: () => true, isSendable: () => true, send: async payload => {
    assert.deepEqual(payload.allowedMentions.parse, []);
    store.add({ question: 'New question', submittedBy: 'other' });
  } }) } };
  await postNext(client, 'channel', store);
  assert.deepEqual(store.load().map(q => q.question), ['New question']);
});
test('QOTD refuses to send another guild question', async t => {
  const store = createQotdStore(temp(t)); store.add({ question: 'Private', guildId: 'one' });
  const sent = [];
  assert.equal(await postNext({ channels: { fetch: async () => ({ guildId: 'two', isTextBased: () => true, isSendable: () => true, send: async p => sent.push(p) }) } }, 'c', store), false);
  assert.deepEqual(sent, []);
  assert.equal(store.load().length, 1);
});
test('QOTD delete protects other users and allows moderators', async t => {
  t.mock.method(require('../modules/qotd/store'), 'load', () => [{ id: 'entry', userId: 'author', question: 'Question' }]);
  let removed;
  t.mock.method(require('../modules/qotd/store'), 'remove', id => { removed = id; });
  const previous = process.env.QOTD_CHANNEL_ID;
  process.env.QOTD_CHANNEL_ID = 'channel';
  t.after(() => { if (previous === undefined) delete process.env.QOTD_CHANNEL_ID; else process.env.QOTD_CHANNEL_ID = previous; });
  let moderator = false;
  const i = { guildId: 'g', guild: guild('g', { channels: { cache: { has: () => true } } }), user: { id: 'someoneElse' },
    memberPermissions: { has: () => moderator }, options: { getSubcommand: () => 'delete', getInteger: () => 1 },
    deferReply: async () => {}, editReply: async () => {} };
  const command = require('../modules/qotd/command');
  await command.execute(i); assert.equal(removed, undefined);
  moderator = true; await command.execute(i); assert.equal(removed, 'entry');
});
test('QOTD listing stays below Discord message limits', async t => {
  t.mock.method(require('../modules/qotd/store'), 'load', () => Array.from({ length: 30 }, () => ({ question: 'x'.repeat(1500), submittedBy: 'user' })));
  const previous = process.env.QOTD_CHANNEL_ID; process.env.QOTD_CHANNEL_ID = 'channel';
  t.after(() => { if (previous === undefined) delete process.env.QOTD_CHANNEL_ID; else process.env.QOTD_CHANNEL_ID = previous; });
  let response;
  await require('../modules/qotd/command').execute({ guildId: 'g', guild: guild('g', { channels: { cache: { has: () => true } } }),
    options: { getSubcommand: () => 'list', getInteger: () => 2 }, deferReply: async () => {}, editReply: async r => { response = r; } });
  assert.ok(response.content.length <= 2000);
  assert.match(response.content, /page 2\/6/);
  assert.match(response.content, /#6/);
});
const settings = require('../core/settings');
const at = iso => new Date(iso);

test('QOTD is due once a day, within an hour of the chosen local time', () => {
  const zone = 'America/Chicago';
  const due = (iso, config = {}) => isDue(at(iso), { time: '10:00', ...config }, zone);
  assert.equal(due('2026-07-01T14:59:59Z'), null);
  assert.equal(due('2026-07-01T15:00:00Z'), '2026-07-01');
  assert.equal(due('2026-07-01T15:59:00Z'), '2026-07-01');
  assert.equal(due('2026-07-01T16:00:00Z'), null, 'too late to backfill');
  assert.equal(due('2026-07-01T15:10:00Z', { lastPosted: '2026-07-01' }), null);
  assert.equal(due('2026-12-01T16:00:00Z', { lastPosted: '2026-11-30' }), '2026-12-01', 'winter time');
  assert.equal(due('2026-07-02T04:30:00Z', { time: '23:30' }), '2026-07-01', 'uses the local date');
});
function qotdWorld(send) {
  const store = createQotdStore(temp());
  const guilds = ['a', 'b'].map(id => guild(id, { name: id }));
  const client = { guilds: { cache: new Map(guilds.map(g => [g.id, g])) }, channels: { fetch: async id => ({ guildId: id.slice(-1), isTextBased: () => true, isSendable: () => true, send: p => send(id, p) }) } };
  return { store, client };
}
test('each server posts its own question at its own time, once', async () => {
  const sent = [];
  const { store, client } = qotdWorld(async (id, p) => sent.push([id, /❓ (.*)/.exec(p.content)[1]]));
  settings.set('a', 'qotd', { channelId: 'ch-a', time: '10:00' });
  settings.set('b', 'qotd', { channelId: 'ch-b', time: '10:30' });
  store.add({ question: 'for b', guildId: 'b' }); store.add({ question: 'for a', guildId: 'a' }); store.add({ question: 'a tomorrow', guildId: 'a' });
  const registry = { isEnabled: () => true };
  for (const iso of ['2026-07-01T15:00:00Z', '2026-07-01T15:00:20Z', '2026-07-01T15:31:00Z']) await runDue(client, registry, at(iso), store);
  assert.deepEqual(sent, [['ch-a', 'for a'], ['ch-b', 'for b']]);
  assert.deepEqual(store.load().map(q => q.question), ['a tomorrow']);
  await runDue(client, { isEnabled: () => false }, at('2026-07-02T15:00:00Z'), store);
  assert.equal(sent.length, 2, 'nothing is posted while the module is off');
});
test('a failed post waits five minutes, then tries the same question again', async t => {
  t.mock.method(console, 'error', () => {});
  let attempts = 0;
  const { store, client } = qotdWorld(async () => { if (++attempts === 1) throw new Error('Missing Permissions'); });
  client.guilds.cache.delete('b');
  settings.set('a', 'qotd', { channelId: 'ch-a', time: '10:00', lastPosted: null });
  store.add({ question: 'q', guildId: 'a' });
  for (const iso of ['2026-08-01T15:00:00Z', '2026-08-01T15:01:00Z', '2026-08-01T15:06:00Z', '2026-08-01T15:12:00Z']) await runDue(client, { isEnabled: () => true }, at(iso), store);
  assert.equal(attempts, 2);
  assert.equal(store.load().length, 0);
});
test('a question submitted just after an empty posting time waits for the next day', async () => {
  const sent = [];
  const { store, client } = qotdWorld(async (id, p) => sent.push(p));
  client.guilds.cache.delete('b');
  settings.set('a', 'qotd', { channelId: 'ch-a', time: '10:00', lastPosted: null });
  await runDue(client, { isEnabled: () => true }, at('2026-09-01T15:00:00Z'), store);
  store.add({ question: 'late', guildId: 'a' });
  await runDue(client, { isEnabled: () => true }, at('2026-09-01T15:10:00Z'), store);
  assert.equal(sent.length, 0);
  await runDue(client, { isEnabled: () => true }, at('2026-09-02T15:00:00Z'), store);
  assert.equal(sent.length, 1);
});
