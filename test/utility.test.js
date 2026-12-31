const { dataDir, member, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
test('say blocks users lacking permission without sending a message', async () => {
  let response;
  await require('../modules/utility/say').execute({ memberPermissions: { has: () => false }, reply: async r => { response = r; } });
  assert.match(response.content, /Manage Messages/);
});
test('say verifies destination access and allows user, everyone and here mentions', async () => {
  const actor = member('mod', 5, [P.ManageMessages]);
  const sent = []; const replies = [];
  let access = false;
  const channel = { guildId: 'g', isTextBased: () => true, isSendable: () => true, isThread: () => false,
    permissionsFor: () => ({ has: () => access }), send: async payload => sent.push(payload) };
  const i = { user: actor, guildId: 'g', memberPermissions: actor.permissions,
    guild: { members: { fetch: async () => actor, fetchMe: async () => member('bot', 10) } },
    options: { getAttachment: () => null, getChannel: () => channel, getString: () => '<@123456789012345678> @everyone @here test' },
    deferReply: async () => {}, editReply: async r => replies.push(r) };
  const command = require('../modules/utility/say');
  await command.execute(i); assert.equal(sent.length, 0);
  access = true; await command.execute(i);
  assert.deepEqual(sent, [{ content: '<@123456789012345678> @everyone @here test', allowedMentions: { parse: ['users', 'everyone'] } }]);
});
test('say requires both actor and bot permission for mass pings but not user pings', async () => {
  const actor = member('mod', 5, [P.ManageMessages]);
  const bot = member('bot', 10);
  const sent = []; const replies = [];
  let actorCanMention = false; let botCanMention = true;
  let content = '@everyone test';
  const channel = { guildId: 'g', isTextBased: () => true, isSendable: () => true, isThread: () => false,
    permissionsFor: who => ({ has: permission => permission !== P.MentionEveryone || (who.id === actor.id ? actorCanMention : botCanMention) }),
    send: async payload => sent.push(payload) };
  const i = { user: actor, guildId: 'g', memberPermissions: actor.permissions,
    guild: { members: { fetch: async () => actor, fetchMe: async () => bot } },
    options: { getAttachment: () => null, getChannel: () => channel, getString: () => content },
    deferReply: async () => {}, editReply: async r => replies.push(r) };
  const command = require('../modules/utility/say');
  await command.execute(i);
  assert.equal(sent.length, 0);
  assert.match(replies.at(-1), /Both you and the bot need Mention/);
  actorCanMention = true; botCanMention = false; content = '@here test';
  await command.execute(i);
  assert.equal(sent.length, 0);
  assert.match(replies.at(-1), /Both you and the bot need Mention/);
  actorCanMention = false; content = '<@123456789012345678> hello';
  await command.execute(i);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].allowedMentions.parse, ['users', 'everyone']);
});
test('say in option sends to the selected channel and defaults to the current channel', async () => {
  const command = require('../modules/utility/say');
  const option = command.data.toJSON().options.find(o => o.name === 'in');
  assert.ok(option);
  assert.equal(Boolean(option.required), false);
  const actor = member('mod', 5, [P.ManageMessages]);
  const sent = [];
  const makeChannel = id => ({ id, guildId: 'g', isTextBased: () => true, isSendable: () => true,
    isThread: () => false, permissionsFor: () => ({ has: () => true }),
    send: async payload => sent.push({ channel: id, content: payload.content }) });
  const general = makeChannel('general');
  let destination = makeChannel('announcements');
  const i = { user: actor, guildId: 'g', channel: general, memberPermissions: actor.permissions,
    guild: { members: { fetch: async () => actor, fetchMe: async () => member('bot', 10) } },
    options: { getAttachment: () => null, getChannel: name => { assert.equal(name, 'in'); return destination; }, getString: () => 'Meeting tonight!' },
    deferReply: async () => {}, editReply: async () => {} };
  await command.execute(i);
  destination = null;
  await command.execute(i);
  assert.deepEqual(sent, [
    { channel: 'announcements', content: 'Meeting tonight!' },
    { channel: 'general', content: 'Meeting tonight!' }
  ]);
});
test('say attaches an optional image to the selected channel and rejects invalid uploads', async () => {
  const command = require('../modules/utility/say');
  const option = command.data.toJSON().options.find(o => o.name === 'image');
  assert.equal(option.type, 11);
  assert.equal(Boolean(option.required), false);
  const actor = member('mod', 5, [P.ManageMessages]);
  const bot = member('bot', 10);
  const sent = []; const replies = [];
  let actorCanAttach = true; let botCanAttach = true;
  let image = { url: 'https://cdn.discordapp.com/attachments/test/poster.png', name: 'poster.png', contentType: 'image/png' };
  const channel = { guildId: 'g', isTextBased: () => true, isSendable: () => true, isThread: () => false,
    permissionsFor: who => ({ has: p => p !== P.AttachFiles || (who.id === actor.id ? actorCanAttach : botCanAttach) }),
    send: async payload => sent.push(payload) };
  const i = { user: actor, guildId: 'g', memberPermissions: actor.permissions,
    guild: { members: { fetch: async () => actor, fetchMe: async () => bot } },
    options: { getAttachment: name => { assert.equal(name, 'image'); return image; }, getChannel: () => channel, getString: () => 'Meeting tonight!' },
    deferReply: async () => {}, editReply: async r => replies.push(r) };
  await command.execute(i);
  assert.deepEqual(sent, [{ content: 'Meeting tonight!', allowedMentions: { parse: ['users', 'everyone'] },
    files: [{ attachment: image.url, name: 'poster.png' }] }]);
  actorCanAttach = false;
  await command.execute(i);
  assert.equal(sent.length, 1);
  assert.match(replies.at(-1), /Attach Files/);
  actorCanAttach = true; botCanAttach = false;
  await command.execute(i);
  assert.equal(sent.length, 1);
  assert.match(replies.at(-1), /Attach Files/);
  botCanAttach = true;
  image = { ...image, name: 'fake.png', contentType: 'application/pdf' };
  await command.execute(i);
  assert.equal(sent.length, 1);
  assert.match(replies.at(-1), /image file/);
  image = { ...image, name: 'poster.png', contentType: null };
  await command.execute(i);
  assert.equal(sent.length, 2);
});
const { Collection } = require('discord.js');
test('roleinfo counts everyone, or says when it could not', async t => {
  t.mock.method(console, 'error', () => {});
  const role = { id: 'r', name: 'Officers', color: 0, createdTimestamp: 0, members: new Map([['a', 1]]), mentionable: false, hoist: false, position: 1 };
  const run = async fetchAll => {
    const cache = new Collection([['a', 1]]);
    const i = command({ role }, { guild: guild('ri', { memberCount: 2, members: { cache, fetch: async () => fetchAll(cache) } }) });
    await require('../modules/utility/roleinfo').execute(i);
    return i.replies[0].embeds[0].toJSON().fields.find(f => f.name === 'Members').value;
  };
  assert.equal(await run(cache => { cache.set('b', 1); role.members.set('b', 1); }), '2');
  assert.equal(await run(() => { throw new Error('rate limited'); }), 'At least 2');
});
test('userinfo shows the avatar and works for people outside the server', async () => {
  const target = { id: 'x', tag: 'x', bot: false, createdTimestamp: 0, displayAvatarURL: () => 'https://cdn.discordapp.com/a.png' };
  const i = command({ target }, { guild: guild('ui', { members: { fetch: async () => { throw discordError(10007); } } }) });
  await require('../modules/utility/userinfo').execute(i);
  assert.equal(i.replies[0].embeds[0].toJSON().image.url, 'https://cdn.discordapp.com/a.png');
});
