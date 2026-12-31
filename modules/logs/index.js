const { Events, ChannelType } = require('discord.js');
const { sendGuildLog, wasRemovedByBot } = require('../../core/serverLogger');
const who = user => `${user.tag} (${user.id})`;
const when = timestamp => (timestamp ? `<t:${Math.floor(timestamp / 1000)}:R>` : 'Unknown');
const channelType = channel => (ChannelType[channel.type] ?? 'Unknown').replace(/^Guild/, '');
const text = (content, fallback) => (content?.trim() || fallback).slice(0, 1024);
const field = (name, value, inline = false) => ({ name, value: String(value), inline });

module.exports = {
  name: 'logs', description: 'Posts joins, leaves, edits, deletions and channel or role changes to the log channel.', enabledByDefault: true,
  commands: [],
  events: [
    { name: Events.GuildMemberAdd, execute: member => sendGuildLog(member.guild, { title: '✅ Member Joined', color: 0x57f287,
      fields: [field('User', who(member.user)), field('Account Created', when(member.user.createdTimestamp))] }) },
    { name: Events.GuildMemberRemove, execute: member => sendGuildLog(member.guild, { title: '🚪 Member Left', color: 0xed4245,
      fields: [field('User', who(member.user)), field('Joined Server', when(member.joinedTimestamp))] }) },
    { name: Events.ChannelCreate, execute: channel => sendGuildLog(channel.guild, { title: '📁 Channel Created', color: 0x3498db,
      fields: [field('Channel', channel, true), field('Type', channelType(channel), true), field('ID', channel.id)] }) },
    { name: Events.ChannelDelete, execute: channel => sendGuildLog(channel.guild, { title: '🧹 Channel Deleted', color: 0xe74c3c,
      fields: [field('Name', channel.name, true), field('Type', channelType(channel), true), field('ID', channel.id)] }) },
    { name: Events.GuildRoleCreate, execute: role => sendGuildLog(role.guild, { title: '🆕 Role Created', color: role.color || 0x2ecc71,
      fields: [field('Role', `<@&${role.id}>`, true), field('ID', role.id, true)] }) },
    { name: Events.GuildRoleDelete, execute: role => sendGuildLog(role.guild, { title: '❌ Role Deleted', color: 0xe74c3c,
      fields: [field('Role Name', role.name, true), field('ID', role.id, true)] }) },
    { name: Events.MessageDelete, async execute(message) {
      if (wasRemovedByBot(message.id) || message.author?.bot) return;
      // Deleted messages cannot be fetched; log the metadata still available.
      await sendGuildLog(message.guild, { title: '🗑️ Message Deleted', color: 0xe67e22, fields: [
        field('Author', message.author ? who(message.author) : 'Unknown (not cached)'), field('Channel', message.channel, true), field('Message ID', message.id, true),
        field('Content', message.partial ? '(content not cached)' : text(message.content, '(no text content)'))] });
    } },
    { name: Events.MessageUpdate, async execute(before, after) {
      if (after.partial) await after.fetch().catch(() => null);
      // Link previews and pins also count as updates; only real edits have an edit time.
      if (after.partial || after.author?.bot || !after.editedTimestamp) return;
      if (!before.partial && before.content === after.content) return;
      await sendGuildLog(after.guild, { title: '✏️ Message Edited', color: 0xf1c40f, fields: [
        field('Author', who(after.author)), field('Channel', after.channel, true), field('Message Link', `[Jump](${after.url})`, true),
        field('Before', before.partial ? '(previous content not cached)' : text(before.content, '(no text content)')), field('After', text(after.content, '(no text content)'))] });
    } }
  ],
  setupHint: () => 'Next, choose a private channel with `/settings logs`.'
};
