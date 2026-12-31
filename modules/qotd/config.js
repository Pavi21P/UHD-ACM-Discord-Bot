const settings = require('../../core/settings');
const timeZone = () => process.env.QOTD_TIMEZONE || 'America/Chicago';

/** "9:05" -> "09:05", or null if it is not a 24-hour time. */
function parseTime(text) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(text).trim());
  return match ? match[1].padStart(2, '0') + ':' + match[2] : null;
}
/** The server's own settings, falling back to QOTD_CHANNEL_ID in the server that channel belongs to. */
function getConfig(guild) {
  const saved = settings.get(guild.id, 'qotd');
  const fallback = process.env.QOTD_CHANNEL_ID;
  return { time: '10:00', ...saved, channelId: saved.channelId ?? (fallback && guild.channels.cache.has(fallback) ? fallback : null) };
}
module.exports = { timeZone, parseTime, getConfig };
