const { dataDir, command, guild } = require('./helpers');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const leaderboard = require('../modules/leaderboard');
const file = path.join(dataDir, 'leaderboard.json');

const say = (guildId, id, content, extra = {}) => leaderboard.events[0].execute({ guildId, content, author: { id, bot: false }, ...extra });
async function show(guildId, options = {}, id = 'me') {
  const i = command(options, { guild: guild(guildId), user: { id } });
  await leaderboard.commands[0].execute(i);
  return i.replies[0];
}

test('ranks people by words typed, per server, and shows your own place', async () => {
  say('l1', 'a', 'hello there  friend\nhow are you');
  say('l1', 'me', 'one two');
  say('l1', 'b', 'word '.repeat(1500));
  say('l1', 'me', 'three');
  say('l2', 'a', 'elsewhere');
  const { data } = (await show('l1')).embeds[0];
  assert.deepEqual(data.description.split('\n'), ['**1.** <@b>: 1,500 words in 1 message', '**2.** <@a>: 6 words in 1 message', '**3.** <@me>: 3 words in 2 messages']);
  assert.match(data.footer.text, /You are #3/);
  assert.equal((await show('l2')).embeds[0].data.description, '**1.** <@a>: 1 word in 1 message');
});
test('bots, webhooks, system messages and messages without text do not count', async () => {
  say('l3', 'x', 'beep', { author: { id: 'x', bot: true } });
  say('l3', 'x', 'beep', { webhookId: '1' });
  say('l3', 'x', 'beep', { system: true });
  say('l3', 'x', '  ');
  assert.match((await show('l3')).embeds[0].data.description, /Nobody has typed/);
});
test('long lists have pages, and a missing page is refused privately', async () => {
  for (let n = 1; n <= 11; n++) say('l4', 'u' + n, 'x '.repeat(n));
  assert.equal((await show('l4', { page: 2 })).embeds[0].data.description, '**11.** <@u1>: 1 word in 1 message');
  const missing = await show('l4', { page: 3 });
  assert.match(missing.content, /does not exist/);
  assert.ok(missing.flags);
});
test('totals are saved on shutdown without the messages, and a failed save loses or repeats nothing', async t => {
  t.mock.method(console, 'error', () => {});
  const stop = leaderboard.start();
  say('l5', 'a', 'secret words');
  const broken = t.mock.method(fs, 'renameSync', () => { throw new Error('disk full'); });
  assert.doesNotThrow(stop, 'a full disk must not block the shutdown');
  broken.mock.restore();
  say('l5', 'a', 'again');
  leaderboard.start()();
  const saved = fs.readFileSync(file, 'utf8');
  assert.deepEqual(JSON.parse(saved).guilds.l5, { a: { words: 3, messages: 2 } });
  assert.doesNotMatch(saved, /secret/);
});
