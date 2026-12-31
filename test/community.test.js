const { member, command, guild } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits: P, PermissionsBitField } = require('discord.js');
const settings = require('../core/settings');
const { createRegistry, loadModules } = require('../core/registry');
const registry = createRegistry(loadModules(), settings);
const get = (mod, name) => registry.module(mod).commands.find(c => c.data.name === name);

// ---- Self roles
function role(id, position, permissions = [], extra = {}) {
  return { id, name: id, position, permissions: new PermissionsBitField(permissions), managed: false, editable: true, guild: { id: 'g' }, toString: () => `<@&${id}>`, ...extra };
}
const roleGuild = (id, roles, actor) => guild(id, { roles: { cache: new Map(roles.map(r => [r.id, r])) }, members: { fetch: async () => actor } });
test('only harmless roles below the officer can be offered', async () => {
  const actor = member('mod', 5);
  const add = async (r, who = actor) => { const i = command({ sub: 'add', role: r }, { user: { id: who.id }, guild: roleGuild('s1', [r], who) }); await get('selfroles', 'selfroles').execute(i); return i.last(); };
  assert.match(await add(role('admin', 1, [P.Administrator])), /moderation permissions/);
  assert.match(await add(role('pinger', 1, [P.MentionEveryone])), /MentionEveryone/);
  assert.match(await add(role('bot', 1, [], { managed: true })), /controlled by an app/);
  assert.match(await add(role('high', 1, [], { editable: false })), /cannot give/);
  assert.match(await add(role('g', 0)), /Everyone already/);
  assert.match(await add(role('above', 5)), /below your own/);
  assert.match(await add(role('events', 1, [P.SendMessages])), /can now pick/);
  assert.deepEqual(settings.get('s1', 'selfroles').roles, ['events']);
});
test('picking roles changes only offered roles that are still safe', async () => {
  const roles = [role('a', 1), role('b', 1), role('c', 1), role('turnedAdmin', 1, [P.Administrator]), role('addedLater', 1)];
  settings.set('s2', 'selfroles', { roles: roles.map(r => r.id) });
  const added = []; const removed = [];
  const who = member('u', 1);
  who.roles = { cache: new Map([['b', 1], ['c', 1], ['addedLater', 1]]), add: async r => added.push(...r.map(x => x.id)), remove: async r => removed.push(...r.map(x => x.id)) };
  const i = command({}, { customId: 'selfroles:pick', values: ['a', 'b', 'turnedAdmin'], guild: roleGuild('s2', roles, who), deferUpdate: async () => {},
    component: { options: ['a', 'b', 'c', 'turnedAdmin'].map(value => ({ value })) } });
  await registry.module('selfroles').component(i);
  assert.deepEqual(added, ['a']);
  assert.deepEqual(removed, ['c'], 'a role that was not in the menu is left alone');
  assert.match(i.last(), /no longer available/);
});
test('/roles hides risky roles and marks the ones a member has', async () => {
  const who = member('u', 1); who.roles = { cache: new Map([['a', 1]]) };
  settings.set('s3', 'selfroles', { roles: ['a', 'bad', 'deleted'] });
  const i = command({}, { guild: roleGuild('s3', [role('a', 1), role('bad', 1, [P.BanMembers])], who) });
  await get('selfroles', 'roles').execute(i);
  const menu = i.replies[0].components[0].toJSON().components[0];
  assert.deepEqual(menu.options.map(o => [o.value, o.default]), [['a', true]]);
});

// ---- Custom commands
test('custom commands become real commands and cannot replace built-in ones', async () => {
  registry.setEnabled('c1', 'customcommands', true);
  let syncs = 0;
  const run = async options => { const i = command(options, { guild: guild('c1') }); await get('customcommands', 'customcommand').execute(i, { registry, sync: async () => { syncs++; } }); return i.last(); };
  assert.match(await run({ sub: 'set', name: 'ban', response: 'x' }), /my own commands/);
  assert.match(await run({ sub: 'set', name: 'trivia', response: 'x' }), /my own commands/, 'even when that module is off');
  assert.match(await run({ sub: 'set', name: 'two words', response: 'x' }), /no spaces/);
  assert.match(await run({ sub: 'set', name: '__proto__', response: 'x' }), /Names can use/);
  assert.equal(syncs, 0);
  assert.match(await run({ sub: 'set', name: '/Rules', response: 'Be kind\\n@everyone' }), /Saved \/rules/);
  assert.ok(registry.commandsFor('c1').some(c => c.name === 'rules'));
  assert.equal(registry.find('c2', 'rules'), null);
  const i = command({}, { guild: guild('c1') });
  await registry.find('c1', 'rules').command.execute(i);
  assert.deepEqual(i.replies[0], { content: 'Be kind\n@everyone', allowedMentions: { parse: [] } });
  assert.match(await run({ sub: 'remove', name: 'constructor' }), /no custom command/);
  assert.match(await run({ sub: 'remove', name: 'rules' }), /Removed/);
  assert.equal(registry.find('c1', 'rules'), null);
});

// ---- Reports
test('reports need a channel, reach it privately, and are limited to one a minute', async t => {
  t.mock.method(console, 'error', () => {});
  const sent = []; let fail = true;
  const channel = { id: 'r', send: async p => { if (fail) throw new Error('Missing Access'); sent.push(p); } };
  const g = guild('r1', { channels: { cache: { get: id => (id === 'r' ? channel : undefined) } } });
  const run = async (options = {}) => { const i = command({ message: 'help', ...options }, { guild: g, channel: '<#1>' }); await get('reports', 'report').execute(i); return i.last(); };
  assert.match(await run(), /not set up/);
  settings.set('r1', 'reports', { channelId: 'r' });
  assert.match(await run({ screenshot: { contentType: 'application/zip', size: 1, url: 'x' } }), /must be an image/);
  assert.match(await run(), /could not deliver/);
  fail = false;
  assert.match(await run(), /was sent/, 'a failed report does not start the wait');
  assert.match(await run(), /Please wait/);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].allowedMentions, { parse: [] });
});

// ---- Trivia
const { play, answer, games } = require('../modules/trivia/game');
const bank = require('../modules/trivia/questions.json');
test('every trivia question has four different answers that fit on a button', () => {
  const seen = new Set();
  for (const [text, ...answers] of Object.values(bank).flat()) {
    assert.equal(new Set(answers).size, 4, text);
    assert.ok(answers.every(a => typeof a === 'string' && a.length > 0 && a.length <= 80), text);
    assert.ok(!seen.has(text), text); seen.add(text);
  }
});
function triviaRun(questions, onQuestion) {
  const game = { id: 'game', seconds: 20 }; games.set('ch', game);
  const sent = [];
  const channel = { send: async p => { sent.push(p); return { edit: async e => sent.push(e) }; } };
  const press = async (userId, text, override) => {
    const index = game.current?.answers.indexOf(text);
    const i = command({}, { user: { id: userId }, channelId: 'ch', customId: override ?? `trivia:game:${game.current.index}:${index}` });
    await answer(i); return i.last();
  };
  const sleep = async (g, ms) => { if (ms === 20000) await onQuestion(press, g.current.index); };
  return { game, sent, press, result: play(game, channel, { questions, sleep }) };
}
test('trivia gives one answer per person, a point for each correct one, and refuses late clicks', async () => {
  const q = [['Q1', 'yes', 'no', 'maybe', 'never'], ['Q2', 'a', 'b', 'c', 'd']];
  const { result, press } = triviaRun(q, async (click, index) => {
    if (index === 0) {
      assert.match(await click('ann', 'yes'), /Your answer: yes/);
      assert.match(await click('bob', 'no'), /Your answer/);
      assert.match(await click('bob', 'yes'), /already answered: no/);
    } else {
      assert.match(await click('bob', null, 'trivia:game:0:0'), /over/);
      assert.match(await click('bob', null, 'trivia:game:1:9'), /not available/);
      await click('ann', 'a'); await click('cat', 'a');
    }
  });
  assert.deepEqual([...await result], [['ann', 2], ['cat', 1]]);
  assert.match(await press('ann', null, 'trivia:game:1:0'), /over/);
});
test('trivia stops when nobody plays', async () => {
  const { result, sent } = triviaRun(Array.from({ length: 10 }, (_, n) => ['Q' + n, 'a', 'b', 'c', 'd']), async () => {});
  assert.equal((await result).size, 0);
  assert.equal(sent.filter(p => p.components?.length).length, 3);
});
test('two starts cannot overlap, only the starter or a moderator can stop, and stopping ends it at once', async () => {
  const channel = { isThread: () => false, send: async () => ({ edit: async () => {} }) };
  registry.setEnabled('t1', 'trivia', true);
  const run = async (options, user = 'ann', mod = false) => { const i = command(options, { id: 'one', guild: guild('t1'), channelId: 't', channel, user: { id: user }, appPermissions: { has: () => true }, memberPermissions: { has: () => mod } }); await get('trivia', 'trivia').execute(i, { registry }); return i.last(); };
  await run({ sub: 'start' });
  const { finished } = games.get('t');
  assert.match(await run({ sub: 'start' }), /already running/);
  assert.match(await run({ sub: 'stop' }, 'bob'), /Only the person/);
  assert.match(await run({ sub: 'stop' }, 'bob', true), /Stopping/);
  await finished;
  assert.equal(games.has('t'), false);
});
