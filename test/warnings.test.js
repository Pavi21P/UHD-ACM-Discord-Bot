const { dataDir, member, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
const { createWarningStore, importOldFile } = require('../modules/warnings/store');
let files = 0;
const temp = () => path.join(dataDir, 'test-' + (++files) + '.json');
test('warning history is isolated by guild and clear does not affect another server', t => {
  const store = createWarningStore(temp(t), '');
  store.addWarning('one', 'user', 'mod', 'first');
  store.addWarning('two', 'user', 'mod', 'second');
  store.clearWarnings('one', 'user');
  assert.equal(store.getWarnings('one', 'user').length, 0);
  assert.equal(store.getWarnings('two', 'user')[0].reason, 'second');
});
test('legacy warnings migrate only to the explicitly assigned guild', t => {
  const file = temp(t);
  const legacy = { user: [{ reason: 'old', moderator: 'mod', timestamp: '2026-01-01' }] };
  fs.writeFileSync(file, JSON.stringify(legacy));
  const unassigned = createWarningStore(file, '');
  assert.deepEqual(unassigned.getWarnings('other', 'user'), []);
  unassigned.addWarning('other', 'newUser', 'mod', 'new');
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).legacy, legacy);
  const assigned = createWarningStore(file, 'original');
  assert.equal(assigned.getWarnings('original', 'user')[0].reason, 'old');
  assert.deepEqual(assigned.getWarnings('other', 'user'), []);
  assigned.addWarning('original', 'user', 'mod', 'later');
  assert.equal(assigned.getWarnings('original', 'user').length, 2);
});
test('corrupt warning JSON is not overwritten', t => {
  const file = temp(t); fs.writeFileSync(file, '{broken');
  assert.throws(() => createWarningStore(file, '').addWarning('g', 'u', 'm', 'r'));
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});
const warnings = require('../modules/warnings');
const { crossed } = require('../modules/warnings/actions');
const settings = require('../core/settings');
const get = name => warnings.commands.find(c => c.data.name === name);

test('old warnings gain stable numbers and points; removing one keeps the others', () => {
  const file = temp();
  fs.writeFileSync(file, JSON.stringify({ version: 2, guilds: { g: { u: ['a', 'b', 'c'].map(reason => ({ reason, moderator: 'm', timestamp: '2025-05-30' })) } }, legacy: {} }));
  const store = createWarningStore(file, '');
  assert.equal(store.removeWarning('g', 'u', 2).reason, 'b');
  assert.equal(store.removeWarning('g', 'u', 2), null);
  assert.deepEqual(createWarningStore(file, '').getWarnings('g', 'u').map(w => [w.id, w.reason, w.points]), [[1, 'a', 1], [3, 'c', 1]]);
  const added = store.addWarning('g', 'u', 'm', 'd', 3);
  assert.deepEqual([added.warning.id, added.before, added.after], [4, 2, 5]);
});
test('the old warnings file is copied once and never overwrites newer data', () => {
  const file = temp(); const old = temp();
  assert.equal(importOldFile(file, old), false);
  fs.writeFileSync(old, '{"u":[]}');
  assert.equal(importOldFile(file, old), true);
  fs.writeFileSync(file, '{"newer":[]}');
  assert.equal(importOldFile(file, old), false);
  assert.equal(fs.readFileSync(file, 'utf8'), '{"newer":[]}');
  assert.equal(fs.existsSync(old), true);
});
test('one warning triggers at most one action: the highest threshold it crosses', () => {
  const actions = [{ points: 3, action: 'timeout' }, { points: 5, action: 'kick' }, { points: 9, action: 'ban' }];
  assert.equal(crossed(actions, 0, 2), null);
  assert.equal(crossed(actions, 2, 3).action, 'timeout');
  assert.equal(crossed(actions, 1, 6).action, 'kick');
  assert.equal(crossed(actions, 3, 4), null, 'does not repeat an action already passed');
});
function warnInteraction(guildId, target, options = {}, actor = member('mod', 5)) {
  return command({ target: { id: target.id, tag: target.id }, reason: 'rude', ...options }, { guild: guild(guildId, { members: { fetch: async id => (id === 'mod' ? actor : target) } }) });
}
test('warn refuses the owner and higher or equal roles', async () => {
  const { getWarnings } = require('../modules/warnings/store');
  for (const target of [member('owner', 1), member('high', 6), member('equal', 5)]) {
    const i = warnInteraction('w1', target); await get('warn').execute(i);
    assert.match(i.last(), /cannot moderate/);
    assert.equal(getWarnings('w1', target.id).length, 0);
  }
});
const admin = (id, position, extra = {}) => member(id, position, [P.Administrator], { bannable: true, kickable: true, moderatable: true, send: async () => {}, ...extra });
test('admins can warn other admins, the owner and members whatever their roles, but not themselves or the bot', async () => {
  const { getWarnings } = require('../modules/warnings/store');
  const warnAs = async target => { const i = warnInteraction('a1', target, {}, admin('mod', 5)); await get('warn').execute(i); return i.last(); };
  for (const target of [admin('equal', 5), admin('higher', 6), admin('owner', 9), member('m', 7, [], { send: async () => {} })]) {
    assert.match(await warnAs(target), /has been warned/);
    assert.equal(getWarnings('a1', target.id).length, 1);
  }
  for (const id of ['mod', 'bot']) {
    assert.match(await warnAs(admin(id, 1)), /cannot warn yourself or me/);
    assert.equal(getWarnings('a1', id).length, 0);
  }
});
test('a warning an admin gives or gets never bans automatically', async () => {
  settings.set('a2', 'warnings', { actions: [{ points: 3, action: 'timeout', durationMs: 3600000 }, { points: 5, action: 'ban' }] });
  const run = async (actor, target) => {
    const done = [];
    Object.assign(target, { ban: async () => done.push('ban'), timeout: async () => done.push('timeout'), kick: async () => done.push('kick'), send: async () => {}, bannable: true, moderatable: true });
    const i = warnInteraction('a2', target, { points: 5 }, actor); await get('warn').execute(i);
    return [done, i.last()];
  };
  let [done, reply] = await run(admin('mod', 5), member('member', 1));
  assert.deepEqual(done, ['timeout'], 'the lower action still runs');
  assert.match(reply, /5 points: ban.*skipped/);
  [done, reply] = await run(admin('mod', 5), admin('peer', 5));
  assert.deepEqual(done, []);
  assert.match(reply, /skipped/);
  [done] = await run(member('mod', 5), admin('lower-admin', 1));
  assert.ok(!done.includes('ban'));
  [done] = await run(member('mod', 5), member('other', 1));
  assert.deepEqual(done, ['ban'], 'other moderators still trigger the ban that was set up');
});
test('an admin cannot use warnings to kick someone they do not outrank', async () => {
  settings.set('a3', 'warnings', { actions: [{ points: 1, action: 'kick' }] });
  const kicked = [];
  const target = (id, position) => admin(id, position, { kick: async () => kicked.push(id) });
  for (const t of [target('equal', 5), target('higher', 6), target('lower', 1)]) await get('warn').execute(warnInteraction('a3', t, {}, admin('mod', 5)));
  assert.deepEqual(kicked, ['lower']);
  const { getWarnings } = require('../modules/warnings/store');
  assert.equal(getWarnings('a3', 'equal').length + getWarnings('a3', 'higher').length, 2, 'the warnings themselves are kept');
});
test('warn records even if the DM fails, and runs the configured action after the DM', async t => {
  t.mock.method(console, 'warn', () => {});
  const order = [];
  const target = member('t', 1, [], { moderatable: true, send: async () => { order.push('dm'); throw new Error('DMs closed'); }, timeout: async ms => order.push(ms) });
  let i = warnInteraction('w2', target); await get('warn').execute(i);
  assert.deepEqual(order, ['dm'], 'nothing automatic until it is configured');
  settings.set('w2', 'warnings', { actions: [{ points: 3, action: 'timeout', durationMs: 3600000 }] });
  i = warnInteraction('w2', target, { points: 2 }); await get('warn').execute(i);
  assert.deepEqual(order, ['dm', 'dm', 3600000]);
  assert.match(i.last(), /3 in total[\s\S]*Automatic action at 3 points: timeout for 1 hour/);
});
test('an automatic action the bot cannot perform is reported, not thrown', async () => {
  settings.set('w3', 'warnings', { actions: [{ points: 1, action: 'ban' }] });
  const i = warnInteraction('w3', member('t', 1, [], { bannable: false, send: async () => {} }));
  await get('warn').execute(i);
  assert.match(i.last(), /prevent it/);
});
test('officers cannot set an automatic ban without Ban Members themselves', async () => {
  const run = async (has, options) => { const i = command({ sub: 'set', points: 3, ...options }, { guild: guild('w4'), memberPermissions: { has } }); await get('warnactions').execute(i); return i.last(); };
  assert.match(await run(p => p !== P.BanMembers, { action: 'ban' }), /Ban Members yourself/);
  assert.match(await run(() => true, { action: 'timeout', duration: '29d' }), /28 days/);
  assert.match(await run(() => true, { action: 'timeout' }), /45m/);
  assert.match(await run(() => true, { action: 'timeout', duration: '1h' }), /Saved/);
  assert.deepEqual(settings.get('w4', 'warnings').actions, [{ points: 3, action: 'timeout', durationMs: 3600000 }]);
});
test('moderators cannot erase their own warnings', async () => {
  const { addWarning, getWarnings } = require('../modules/warnings/store');
  addWarning('w5', 'mod', 'other', 'reason');
  const i = command({ sub: 'clear', target: { id: 'mod', tag: 'mod' } }, { guild: guild('w5') });
  await get('warnings').execute(i);
  assert.match(i.last(), /another moderator/);
  assert.equal(getWarnings('w5', 'mod').length, 1);
});
