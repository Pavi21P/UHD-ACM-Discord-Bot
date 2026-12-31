const { command, guild } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const settings = require('../core/settings');
const { createRegistry, loadModules } = require('../core/registry');
const { ChannelType } = require('discord.js');
const core = require('../modules/core');
const registry = createRegistry(loadModules(), settings);
const get = name => core.commands.find(c => c.data.name === name);
const channel = (id, { can = true, open = false } = {}) => ({ id, type: ChannelType.GuildText, toString: () => `<#${id}>`,
  guild: { roles: { everyone: 'everyone' } }, permissionsFor: who => ({ has: () => (who === 'everyone' ? open : can) }) });
const inGuild = id => guild(id, { members: { fetchMe: async () => 'me' } });

test('officers can switch a module off and the command menu is updated', async () => {
  const synced = [];
  const ctx = { registry, sync: async id => synced.push([id, registry.commandsFor(id).some(c => c.name === 'uni')]) };
  const i = command({ sub: 'disable', name: 'fun' }, { guild: inGuild('m1') });
  await get('module').execute(i, ctx);
  assert.match(i.last(), /fun.*off/);
  assert.deepEqual(synced, [['m1', false]]);
});
test('a failed menu update is reported but the choice is kept', async t => {
  t.mock.method(console, 'error', () => {});
  const i = command({ sub: 'enable', name: 'reports' }, { guild: inGuild('m2') });
  await get('module').execute(i, { registry, sync: async () => { throw new Error('Missing Access'); } });
  assert.equal(settings.get('m2', 'modules').reports, true);
  assert.match(i.last(), /could not update/);
  assert.match(i.last(), /\/settings reports/, 'explains the next setup step');
});
test('core is not offered as a module to switch, every other module is', () => {
  const choices = get('module').data.toJSON().options.find(o => o.name === 'disable').options[0].choices.map(c => c.value);
  assert.deepEqual([...choices].sort(), registry.modules.filter(m => !m.required).map(m => m.name).sort());
});
test('settings refuse a channel the bot cannot use and warn about public report channels', async () => {
  const run = async options => { const i = command(options, { guild: inGuild('m3') }); await get('settings').execute(i, { registry }); return i.last(); };
  assert.match(await run({ sub: 'logs', channel: channel('c1', { can: false }) }), /I need View Channel/);
  assert.equal(settings.get('m3', 'logs').channelId, undefined);
  assert.match(await run({ sub: 'reports', channel: channel('c2', { open: true }) }), /everyone can see/i);
  assert.equal(settings.get('m3', 'reports').channelId, 'c2');
  assert.doesNotMatch(await run({ sub: 'logs', channel: channel('c3') }), /everyone can see/i);
});
test('QOTD time is validated and normalised', async () => {
  const run = async time => { const i = command({ sub: 'qotd', channel: channel('q'), time }, { guild: inGuild('m4') }); await get('settings').execute(i, { registry }); return i.last(); };
  for (const bad of ['25:00', '10', 'noon', '9:60']) assert.match(await run(bad), /24-hour/);
  assert.equal(settings.get('m4', 'qotd').channelId, undefined);
  await run('9:05');
  assert.deepEqual(settings.get('m4', 'qotd'), { channelId: 'q', time: '09:05' });
});
