const { dataFile } = require('./paths');
const { createGuildStore } = require('./store');
const { sendGuildLog } = require('./serverLogger');
const { formatDuration } = require('./duration');

function createCaseStore(file = dataFile('cases.json')) {
  const store = createGuildStore(file);
  const inGuild = guildId => store.read().guilds[guildId]?.cases ?? [];
  return {
    add(guildId, details) {
      return store.update(data => {
        const guild = data.guilds[guildId] ||= { next: 1, cases: [] };
        const entry = { ...details, number: guild.next++, createdAt: new Date().toISOString() };
        guild.cases.push(entry);
        return { ...entry };
      });
    },
    get: (guildId, number) => structuredClone(inGuild(guildId).find(c => c.number === number) ?? null),
    /** Newest first. */
    list: (guildId, userId) => structuredClone(inGuild(guildId).filter(c => c.userId === userId).reverse()),
    update(guildId, number, patch) {
      if (!inGuild(guildId).some(c => c.number === number)) return null;
      return store.update(data => ({ ...Object.assign(data.guilds[guildId].cases.find(c => c.number === number), patch) }));
    }
  };
}
const store = createCaseStore();

function describeCase(entry) {
  const fields = [
    { name: 'User', value: `${entry.userTag} (${entry.userId})`, inline: true },
    { name: 'Moderator', value: entry.moderatorTag, inline: true }
  ];
  if (entry.durationMs) fields.push({ name: 'Duration', value: formatDuration(entry.durationMs), inline: true });
  fields.push({ name: 'Reason', value: entry.reason || 'No reason provided', inline: false });
  if (entry.editedBy) fields.push({ name: 'Reason edited by', value: entry.editedBy, inline: true });
  return { title: `🔧 Case #${entry.number}: ${entry.action}`, color: 0xff0000, fields, timestamp: new Date(entry.createdAt) };
}

/** Records a moderation action and posts it to the log channel. The action has already happened by now,
 *  so problems here are logged rather than thrown. Returns the case, or null if it could not be saved. */
async function logAction(guild, action, user, moderator, reason, extra = {}) {
  let entry;
  try {
    entry = store.add(guild.id, { action, userId: user.id, userTag: user.tag, moderatorId: moderator.id, moderatorTag: moderator.tag, reason, ...extra });
  } catch (error) { console.error('Failed to save the case:', error); return null; }
  try {
    const message = await sendGuildLog(guild, describeCase(entry));
    if (message) store.update(guild.id, entry.number, { logChannelId: message.channelId, logMessageId: message.id });
  } catch (error) { console.error('Failed to send mod log:', error); }
  return entry;
}
const caseLabel = entry => (entry ? ` (case #${entry.number})` : ' (the case could not be saved; check the console)');

module.exports = { ...store, createCaseStore, describeCase, logAction, caseLabel };
