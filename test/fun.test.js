const { dataDir, member, command, guild, discordError } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PermissionFlagsBits: P } = require('discord.js');
test('sharp can create a GIF with the installed native dependency', async () => {
  const sharp = require('sharp');
  const output = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff0000' } }).gif().toBuffer();
  assert.equal(output.subarray(0, 3).toString(), 'GIF');
});
const fun = require('../modules/fun');
test('three tomatoes get one reply, other emoji none, and a failed reply can be retried', async () => {
  const replies = []; let fail = true;
  const react = (name, count) => fun.events[0].execute({ emoji: { name }, count, message: { id: 'm', reply: async p => { if (fail) throw new Error('no'); replies.push(p); } } }, { bot: false });
  await react('🍅', 2); await react('constructor', 99);
  await assert.rejects(react('🍅', 3));
  fail = false;
  await react('🍅', 4); await react('🍅', 5);
  assert.equal(replies.length, 1);
});
test('handshake posts one of three different GIFs', async t => {
  const run = async roll => {
    t.mock.method(Math, 'random', () => roll);
    const i = command(); await fun.commands.find(c => c.data.name === 'handshake').execute(i);
    assert.equal(i.replies.length, 1);
    return i.replies[0].embeds[0].data.image.url;
  };
  const urls = [await run(0), await run(0.5), await run(0.999)];
  assert.equal(new Set(urls).size, 3);
  for (const url of urls) assert.match(url, /^https:\/\/.+\.gif$/);
});
test('handshake with someone names and pings both people, and nobody else', async () => {
  const run = async options => { const i = command(options, { user: { id: 'eliseo' } }); await fun.commands.find(c => c.data.name === 'handshake').execute(i); return i.replies[0]; };
  const reply = await run({ user: { id: 'pavi' } });
  assert.equal(reply.content, '<@eliseo> handshaked <@pavi>');
  assert.deepEqual(reply.allowedMentions, { users: ['eliseo', 'pavi'] });
  assert.match(reply.embeds[0].data.image.url, /\.gif$/);
  // Discord rejects the message if the same person is listed twice.
  assert.deepEqual((await run({ user: { id: 'eliseo' } })).allowedMentions, { users: ['eliseo'] });
  assert.equal((await run({})).content, undefined);
});
test('img2gif refuses oversized files before downloading', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('should not download'); });
  const i = command({ image: { name: 'a.png', contentType: 'image/png', size: 11 * 1024 * 1024 } });
  await fun.commands.find(c => c.data.name === 'img2gif').execute(i);
  assert.match(i.last(), /10 MB/);
});
