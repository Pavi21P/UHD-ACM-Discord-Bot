const { member, command, guild } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionFlagsBits: P } = require('discord.js');
const settings = require('../core/settings');
const filter = require('../modules/filter');
const logs = require('../modules/logs');
const onCreate = filter.events[0].execute;
const onUpdate = filter.events[1].execute;
const logged = [];
const logChannel = { name: 'server-logs', isTextBased: () => true, send: async p => { logged.push(p.embeds[0].toJSON().title); return { id: 'x', channelId: 'y' }; } };
let next = 0;
function message(guildId, content, extra = {}) {
  const g = guild(guildId, { channels: { cache: { get: () => undefined, find: f => (f(logChannel) ? logChannel : null) } } });
  const m = { id: String(++next), guildId, guild: g, content, author: { id: 'u', tag: 'u', bot: false }, member: member('u', 1), channel: 'c', attachments: new Map(), embeds: [], deleted: false,
    mentions: { users: new Map(), roles: new Map() }, delete: async () => { m.deleted = true; }, ...extra };
  return m;
}
const send = async (...args) => { const m = message(...args); await onCreate(m); return m.deleted; };

test('blocked words match whole words, including common dodges, edits, embeds and forwards', async () => {
  settings.set('f1', 'filter', { words: ['spam', 'free nitro', 'c++'] });
  assert.equal(await send('f1', 'this is SPAM!'), true);
  assert.equal(await send('f1', 'Free Nitro here'), true);
  assert.equal(await send('f1', 'sp\u200Bam'), true);
  assert.equal(await send('f1', 'ｓｐａｍ'), true);
  assert.equal(await send('f1', 'I like c++'), true);
  assert.equal(await send('f1', 'thor says spam'), true, 'no word excuses a whole message');
  assert.equal(await send('f1', 'spammer antispam'), false);
  assert.equal(await send('f1', '', { embeds: [{ title: 'spam' }] }), true);
  assert.equal(await send('f1', '', { messageSnapshots: new Map([['1', { content: 'spam' }]]) }), true);
  const edited = message('f1', 'spam'); await onUpdate({}, edited);
  assert.equal(edited.deleted, true);
  assert.equal(await send('f2', 'spam'), false, 'other servers are unaffected');
});
test('moderators, bots and webhooks are not filtered', async () => {
  assert.equal(await send('f1', 'spam', { member: member('u', 1, [P.ManageMessages]) }), false);
  assert.equal(await send('f1', 'spam', { author: { id: 'b', bot: true } }), false);
  assert.equal(await send('f1', 'spam', { webhookId: 'w' }), false);
});
test('repeats and mass mentions are off until set', async () => {
  const crowd = { mentions: { users: new Map([['1'], ['2'], ['3']]), roles: new Map() } };
  for (let n = 0; n < 5; n++) assert.equal(await send('f3', 'hello'), false);
  assert.equal(await send('f3', 'hi all', crowd), false);
  settings.set('f3', 'filter', { repeats: 3, mentions: 3 });
  assert.deepEqual([await send('f3', 'hey'), await send('f3', 'hey'), await send('f3', 'HEY '), await send('f3', 'other'), await send('f3', 'hey')], [false, false, true, false, false]);
  for (let n = 0; n < 4; n++) assert.equal(await send('f3', ''), false, 'pictures without text are not repeats');
  assert.equal(await send('f3', 'hi all', crowd), true);
});
test('a filtered message is logged once, with the reason, not again as a plain deletion', async () => {
  logged.length = 0;
  const m = message('f1', 'spam'); await onCreate(m);
  await logs.events.find(e => e.name === 'messageDelete').execute(m);
  assert.deepEqual(logged, ['🚫 Message Filtered']);
  await logs.events.find(e => e.name === 'messageDelete').execute(message('f1', 'by hand'));
  assert.deepEqual(logged, ['🚫 Message Filtered', '🗑️ Message Deleted']);
});
test('link previews are not logged as edits', async () => {
  logged.length = 0;
  const update = logs.events.find(e => e.name === 'messageUpdate').execute;
  await update({ partial: true }, message('f1', 'link', { editedTimestamp: null }));
  await update({ content: 'same' }, message('f1', 'same', { editedTimestamp: 1 }));
  assert.deepEqual(logged, []);
  await update({ content: 'old' }, message('f1', 'new', { editedTimestamp: 1, url: 'https://discord.com' }));
  assert.deepEqual(logged, ['✏️ Message Edited']);
});
test('officers edit the word list; a limit of 1 is refused', async () => {
  const run = async options => { const i = command(options, { guild: guild('f4') }); await filter.commands[0].execute(i); return i.last(); };
  assert.match(await run({ sub: 'add', words: 'Foo, bar baz,, foo' }), /Added 2/);
  assert.match(await run({ sub: 'add', words: 'foo' }), /Added 0/);
  assert.match(await run({ sub: 'remove', words: 'FOO' }), /Removed 1.*now has 1/);
  assert.match(await run({ sub: 'limits', repeats: 1 }), /ordinary messages/);
  assert.match(await run({ sub: 'limits', repeats: 3 }), /3 times in a row/);
  assert.deepEqual(settings.get('f4', 'filter'), { words: ['bar baz'], repeats: 3 });
});
