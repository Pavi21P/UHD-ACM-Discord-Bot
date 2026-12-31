const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const { sendGuildLog, markRemoved } = require('../../core/serverLogger');
// Discord refuses to bulk-delete messages older than two weeks; stay a minute inside that.
const MAX_AGE_MS = 14 * 86400000 - 60000;

/** Newest matching messages, looking back at most 500. Pinned messages are kept. */
async function collect(channel, { count, matches, now = Date.now() }) {
  const found = [];
  let before;
  for (let page = 0; page < 5; page++) {
    const batch = [...(await channel.messages.fetch({ limit: 100, cache: false, ...(before && { before }) })).values()];
    for (const message of batch) {
      if (now - message.createdTimestamp > MAX_AGE_MS) return found;
      if (!message.pinned && matches(message)) found.push(message);
      if (found.length === count) return found;
    }
    if (batch.length < 100) break;
    before = batch.at(-1).id;
  }
  return found;
}

module.exports = {
  collect,
  permission: P.ManageMessages,
  data: new SlashCommandBuilder().setName('cleanup').setDescription('Delete recent messages in this channel (pinned messages are kept)')
    .addIntegerOption(o => o.setName('count').setDescription('How many to delete (1-100)').setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption(o => o.setName('from').setDescription('Only messages from this person'))
    .addStringOption(o => o.setName('containing').setDescription('Only messages containing this text').setMaxLength(100)),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (!interaction.appPermissions.has([P.ManageMessages, P.ReadMessageHistory])) return interaction.editReply('I need Manage Messages and Read Message History in this channel.');
    const from = interaction.options.getUser('from');
    const text = interaction.options.getString('containing')?.toLowerCase();
    const messages = await collect(interaction.channel, {
      count: interaction.options.getInteger('count', true),
      matches: m => (!from || m.author.id === from.id) && (!text || m.content.toLowerCase().includes(text))
    });
    if (!messages.length) return interaction.editReply('No matching messages from the last two weeks.');
    messages.forEach(m => markRemoved(m.id));
    // collect() already left out messages that are too old, so all of these are deleted.
    await interaction.channel.bulkDelete(messages.map(m => m.id));
    await interaction.editReply(`Deleted ${messages.length} message${messages.length === 1 ? '' : 's'}.`);
    await sendGuildLog(interaction.guild, { title: '🧹 Messages Cleaned Up', color: 0xe67e22, fields: [
      { name: 'Moderator', value: interaction.user.tag, inline: true },
      { name: 'Channel', value: `${interaction.channel}`, inline: true },
      { name: 'Deleted', value: `${messages.length}`, inline: true },
      ...(from ? [{ name: 'From', value: `${from.tag} (${from.id})`, inline: false }] : []),
      ...(text ? [{ name: 'Containing', value: text, inline: false }] : [])
    ] });
  }
};
