const store = require('./store');
const settings = require('../../core/settings');
const { every } = require('../../core/every');
const { getConfig, timeZone } = require('./config');
const RETRY_MS = 5 * 60000;
// A restart shortly after the posting time still posts; a longer outage skips the day.
const WINDOW_MINUTES = 60;

function nextPostTime(now = new Date(), zone = timeZone(), time = '10:00') {
  const formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
  // Search absolute minutes, so DST changes cannot shift the local posting hour.
  const start = Math.floor(now.getTime() / 60000) * 60000 + 60000;
  for (let t = start; t < start + 49 * 3600000; t += 60000) {
    if (formatter.format(new Date(t)) === time) return new Date(t);
  }
  throw new Error('Could not determine the next QOTD time');
}

function localClock(now, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(now).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}
/** Returns today's date in the server's time zone when a post is due, otherwise null. */
function isDue(now, { time, lastPosted }, zone = timeZone()) {
  const { date, minutes } = localClock(now, zone);
  const [hour, minute] = time.split(':').map(Number);
  const late = minutes - (hour * 60 + minute);
  return date !== lastPosted && late >= 0 && late < WINDOW_MINUTES ? date : null;
}

async function postNext(client, channelId, queueStore = store) {
  if (!queueStore.load().length) return false;
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.isSendable() || !channel.guildId) throw new Error('The QOTD channel must be a server channel I can post in');
  const entry = queueStore.load().find(q => store.belongsTo(q, channel.guildId));
  if (!entry) return false;
  await channel.send({ content: '🌅 **Question of the Day**\n\n❓ ' + entry.question.slice(0, 1500) + '\n\n*Submitted by ' + String(entry.submittedBy).slice(0, 100) + '*', allowedMentions: { parse: [] } });
  // Remove by ID after the await: questions submitted or deleted while sending are preserved.
  queueStore.remove(entry.id);
  return true;
}

const retryAt = new Map();
async function runDue(client, registry, now = new Date(), queueStore = store) {
  for (const guild of client.guilds.cache.values()) {
    if (!registry.isEnabled(guild.id, 'qotd') || retryAt.get(guild.id) > now.getTime()) continue;
    const config = getConfig(guild);
    const today = config.channelId && isDue(now, config);
    if (!today) continue;
    try {
      await postNext(client, config.channelId, queueStore);
      retryAt.delete(guild.id);
      // Also recorded when the queue is empty, so a question submitted minutes later waits for tomorrow.
      settings.set(guild.id, 'qotd', { lastPosted: today });
    } catch (error) {
      retryAt.set(guild.id, now.getTime() + RETRY_MS);
      console.error(`[QOTD] ${guild.name}:`, error);
    }
  }
}
function start(client, { registry }) {
  try { localClock(new Date(), timeZone()); }
  catch { throw new Error(`QOTD_TIMEZONE "${timeZone()}" is not a time zone. Use a name such as America/Chicago.`); }
  return every(20000, 'QOTD', () => runDue(client, registry));
}
module.exports = { start, runDue, isDue, nextPostTime, postNext };
