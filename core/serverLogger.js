const { EmbedBuilder } = require('discord.js');
const settings = require('./settings');

/** The channel chosen with /settings logs, or one named audit-logs or server-logs. */
function getLogChannel(guild) {
  const chosen = guild.channels.cache.get(settings.get(guild.id, 'logs').channelId);
  return chosen ?? guild.channels.cache.find(
    ch => (ch.name === 'audit-logs' || ch.name === 'server-logs') && ch.isTextBased()
  );
}

function buildLogEmbed({ title, color = 0x5865f2, fields = [], timestamp = new Date() }) {
  const embed = new EmbedBuilder().setTitle(title).setColor(color).setTimestamp(timestamp);
  if (fields.length) embed.addFields(fields);
  return embed;
}

/** Returns the message, or null when the server has no log channel. */
async function sendGuildLog(guild, entry) {
  const channel = getLogChannel(guild);
  if (!channel) return null;
  return channel.send({ embeds: [buildLogEmbed(entry)], allowedMentions: { parse: [] } });
}

// Messages the bot removed itself are already logged with a reason, so the plain "deleted" log skips them.
const removedByBot = new Set();
function markRemoved(messageId) {
  removedByBot.add(messageId);
  if (removedByBot.size > 1000) removedByBot.delete(removedByBot.values().next().value);
}
const wasRemovedByBot = messageId => removedByBot.delete(messageId);

/** DM one user when the bot shuts down gracefully (SIGINT/SIGTERM). Set SHUTDOWN_NOTIFY_USER_ID in .env */
async function sendShutdownDm(client, reason) {
  const userId = process.env.SHUTDOWN_NOTIFY_USER_ID || process.env.OWNER_USER_ID;
  if (!userId) return;
  try {
    const user = await client.users.fetch(userId);
    await user.send({ embeds: [buildLogEmbed({ title: 'Bot is going offline', color: 0xed4245 })
      .setDescription(`**${client.user?.tag ?? 'Bot'}** is shutting down.\n**Reason:** ${reason}`)] });
  } catch (err) {
    console.error('Could not send shutdown DM (check SHUTDOWN_NOTIFY_USER_ID and DM privacy):', err.message);
  }
}

module.exports = { getLogChannel, buildLogEmbed, sendGuildLog, sendShutdownDm, markRemoved, wasRemovedByBot };
