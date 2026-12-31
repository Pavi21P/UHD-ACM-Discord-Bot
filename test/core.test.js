const { dataDir, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder } = require('discord.js');
const { createSettings } = require('../core/settings');
const { createRegistry, loadModules } = require('../core/registry');
const { parseDuration, formatDuration } = require('../core/duration');
const { createCaseStore, logAction } = require('../core/cases');
const { createCooldown } = require('../core/cooldown');
const { fetchMember } = require('../core/permissions');
const { handleInteraction, handleEvent } = require('../core/dispatch');
const { syncAll } = require('../core/commandSync');

const file = name => path.join(dataDir, name + '.json');
const cmd = (name, execute = async () => {}) => ({ data: new SlashCommandBuilder().setName(name).setDescription(name), execute });
const mod = (name, extra = {}) => ({ name, description: name, enabledByDefault: true, commands: [cmd(name + '-cmd')], events: [], ...extra });

test('settings are separate per server, survive a reload and cannot be changed by callers', () => {
  const settings = createSettings(file('settings-a'));
  settings.set('one', 'filter', { words: ['x'] });
  assert.deepEqual(settings.get('two', 'filter', { words: [] }), { words: [] });
  settings.get('one', 'filter').words.push('leak');
  assert.deepEqual(createSettings(file('settings-a')).get('one', 'filter', { limit: 0 }), { limit: 0, words: ['x'] });
});
test('a corrupt settings file is reported and left alone', () => {
  fs.writeFileSync(file('settings-b'), '{broken');
  assert.throws(() => createSettings(file('settings-b')).set('g', 'x', { a: 1 }));
  assert.equal(fs.readFileSync(file('settings-b'), 'utf8'), '{broken');
});
test('a failed save does not change what the bot remembers', t => {
  const settings = createSettings(file('settings-c'));
  settings.set('g', 'x', { a: 1 });
  t.mock.method(fs, 'renameSync', () => { throw new Error('disk full'); });
  assert.throws(() => settings.set('g', 'x', { a: 2 }), /disk full/);
  assert.equal(settings.get('g', 'x').a, 1);
});
test('turning a module off hides its commands in that server only', () => {
  const settings = createSettings(file('settings-d'));
  const registry = createRegistry([mod('core', { required: true }), mod('fun'), mod('extra', { enabledByDefault: false })], settings);
  const names = id => registry.commandsFor(id).map(c => c.name);
  assert.deepEqual(names('one'), ['core-cmd', 'fun-cmd']);
  registry.setEnabled('one', 'fun', false);
  registry.setEnabled('one', 'extra', true);
  assert.deepEqual(names('one'), ['core-cmd', 'extra-cmd']);
  assert.deepEqual(names('two'), ['core-cmd', 'fun-cmd']);
  assert.throws(() => registry.setEnabled('one', 'core', false), /cannot be turned off/);
  assert.throws(() => registry.setEnabled('one', 'nope', true), /No module/);
});
test('every module is on in a new server', () => {
  const registry = createRegistry(loadModules(), createSettings(file('settings-new')));
  assert.deepEqual(registry.modules.filter(m => !registry.isEnabled('new', m.name)).map(m => m.name), []);
});
test('a custom command with the same name as a newer built-in one does not break the command menu', () => {
  const registry = createRegistry([mod('fun'), mod('custom', { dynamicCommands: () => [cmd('fun-cmd'), cmd('rules')] })], createSettings(file('settings-clash')));
  assert.deepEqual(registry.commandsFor('g').map(c => c.name), ['fun-cmd', 'custom-cmd', 'rules']);
});
test('duplicate command names are rejected at startup', () => {
  assert.throws(() => createRegistry([mod('a', { commands: [cmd('same')] }), mod('b', { commands: [cmd('same')] })], createSettings(file('settings-e'))), /Duplicate/);
});
test('commands of a disabled module, missing permission and DMs are refused before running', async () => {
  let runs = 0;
  const settings = createSettings(file('settings-f'));
  const registry = createRegistry([mod('fun', { commands: [{ ...cmd('go', async () => { runs++; }), permission: 32n }] })], settings);
  const run = async extra => { const i = command({}, { commandName: 'go', guild: guild(), ...extra }); await handleInteraction(i, { registry }); return i.last(); };
  assert.equal(await run({}), undefined);
  assert.equal(runs, 1);
  assert.match(await run({ memberPermissions: { has: () => false } }), /permission/);
  assert.match(await run({ inGuild: () => false, guild: null }), /in a server/);
  registry.setEnabled('g', 'fun', false);
  assert.match(await run({}), /turned off/);
  assert.match(await run({ commandName: 'gone' }), /unavailable/);
  assert.equal(runs, 1);
});
test('events stop for servers where the module is off, and ignore DMs', async () => {
  const seen = [];
  const registry = createRegistry([mod('logs')], createSettings(file('settings-g')));
  const run = (...args) => handleEvent({ name: 'x', execute: async a => { seen.push(a.id); } }, 'logs', { registry }, args);
  registry.setEnabled('off', 'logs', false);
  await run({ id: 1, guild: { id: 'on' } });
  await run({ id: 2, guild: { id: 'off' } });
  await run({ id: 3, message: { guildId: 'on' } });
  await run({ id: 4, guild: null });
  assert.deepEqual(seen, [1, 3]);
});
test('buttons go to their own module and respect the on/off switch', async () => {
  const seen = [];
  const registry = createRegistry([mod('trivia', { component: async i => seen.push(i.customId) })], createSettings(file('settings-h')));
  const press = customId => command({}, { customId, guild: guild(), isChatInputCommand: () => false, isMessageComponent: () => true });
  await handleInteraction(press('trivia:1'), { registry });
  await handleInteraction(press('unknown:1'), { registry });
  registry.setEnabled('g', 'trivia', false);
  const off = press('trivia:2'); await handleInteraction(off, { registry });
  assert.deepEqual(seen, ['trivia:1']);
  assert.match(off.last(), /turned off/);
});
test('durations', () => {
  const m = 60000;
  for (const [text, ms] of [['90', 90 * m], ['45m', 45 * m], ['1h30m', 90 * m], ['2 hours', 120 * m], ['1d 12h', 36 * 60 * m], ['1W', 7 * 24 * 60 * m]]) assert.equal(parseDuration(text), ms, text);
  for (const text of ['', '0', '-5', 'soon', '5x', '1.5h', 'h', '3d please', '9'.repeat(400)]) assert.equal(parseDuration(text), null, text);
  assert.equal(formatDuration(36 * 60 * m), '1 day 12 hours');
  assert.equal(formatDuration(m), '1 minute');
});
test('case numbers count up per server and reasons can be edited', () => {
  const cases = createCaseStore(file('cases'));
  assert.equal(cases.add('one', { action: 'ban', userId: 'u', reason: 'a' }).number, 1);
  assert.equal(cases.add('one', { action: 'kick', userId: 'v', reason: 'b' }).number, 2);
  assert.equal(cases.add('two', { action: 'ban', userId: 'u', reason: 'c' }).number, 1);
  assert.equal(cases.update('one', 1, { reason: 'new' }).reason, 'new');
  assert.equal(cases.update('one', 9, { reason: 'new' }), null);
  assert.deepEqual(createCaseStore(file('cases')).list('one', 'u').map(c => c.reason), ['new']);
});
test('a case is still recorded when the log channel rejects the message', async t => {
  t.mock.method(console, 'error', () => {});
  const channel = { name: 'server-logs', isTextBased: () => true, send: async () => { throw new Error('Missing Access'); } };
  const g = guild('logfail', { channels: { cache: { get: () => undefined, find: f => (f(channel) ? channel : null) } } });
  const entry = await logAction(g, 'ban', { id: 'u', tag: 'u' }, { id: 'm', tag: 'm' }, 'why');
  assert.equal(entry.number, 1);
});
test('only "unknown member" counts as not being in the server', async () => {
  const g = code => ({ members: { fetch: async () => { throw discordError(code); } } });
  assert.equal(await fetchMember(g(10007), 'u'), null);
  await assert.rejects(fetchMember(g(500), 'u'));
});
test('cooldown', () => {
  const cooldown = createCooldown(1000);
  assert.equal(cooldown.hit('a', 0), 0);
  assert.equal(cooldown.hit('a', 400), 600);
  assert.equal(cooldown.hit('b', 400), 0);
  assert.equal(cooldown.hit('a', 1000), 0);
});
test('startup registers every server, and old global copies are removed without touching others', async t => {
  t.mock.method(console, 'error', () => {}); t.mock.method(console, 'log', () => {});
  const registry = createRegistry([mod('fun')], createSettings(file('settings-i')));
  const set = []; const deleted = [];
  const globals = [{ id: '1', name: 'fun-cmd', type: 1 }, { id: '2', name: 'other', type: 1 }, { id: '3', name: 'fun-cmd', type: 2 }];
  await syncAll({ guilds: { cache: new Map([['bad', { id: 'bad', name: 'bad' }], ['ok', { id: 'ok', name: 'ok' }]]) },
    application: { commands: { set: async (body, id) => { if (id === 'bad') throw new Error('Missing Access'); set.push([id, body.length]); },
      fetch: async () => new Map(globals.map(c => [c.id, c])), delete: async id => deleted.push(id) } } }, registry);
  assert.deepEqual(set, [['ok', 1]]);
  assert.deepEqual(deleted, ['1']);
});
test('the real modules load, and the full command set fits Discord limits', () => {
  const registry = createRegistry(loadModules(), createSettings(file('settings-j')));
  for (const m of registry.modules) if (!m.required) registry.setEnabled('g', m.name, true);
  const all = registry.commandsFor('g');
  assert.ok(all.length <= 50, 'leave room for 50 custom commands');
  for (const c of all) assert.deepEqual(c.contexts, [0], c.name + ' must be server-only');
});
test('expired error replies do not cause another unhandled rejection', async t => {
  t.mock.method(console, 'error', () => {});
  await require('../core/dispatch').handleInteraction({ commandName: 'test', isChatInputCommand: () => true, inGuild: () => true, guildId: 'g', guild: guild(),
    reply: async () => { throw new Error('Unknown interaction'); } },
  { registry: { isEnabled: () => true, find: () => ({ module: { name: 'x' }, command: { execute: async () => { throw new Error('failure'); } } }) } });
});
