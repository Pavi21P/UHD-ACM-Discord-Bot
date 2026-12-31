const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const cases = require('../../core/cases');
const { buildLogEmbed } = require('../../core/serverLogger');
const { paginate } = require('../../core/pages');
const numberOption = o => o.setName('number').setDescription('Case number').setRequired(true).setMinValue(1);

async function updateLogMessage(guild, entry) {
  if (!entry.logMessageId) return;
  try {
    const channel = guild.channels.cache.get(entry.logChannelId);
    const message = await channel?.messages.fetch(entry.logMessageId);
    await message?.edit({ embeds: [buildLogEmbed(cases.describeCase(entry))] });
  } catch (error) { console.error(`Could not update the log message for case #${entry.number}:`, error.message); }
}

module.exports = {
  permission: P.ModerateMembers,
  data: new SlashCommandBuilder().setName('case').setDescription('Look up past moderation actions')
    .addSubcommand(s => s.setName('view').setDescription('Show one case').addIntegerOption(numberOption))
    .addSubcommand(s => s.setName('list').setDescription('Show every case for a person')
      .addUserOption(o => o.setName('target').setDescription('Person').setRequired(true))
      .addIntegerOption(o => o.setName('page').setDescription('Page number').setMinValue(1)))
    .addSubcommand(s => s.setName('reason').setDescription('Change the reason on a case').addIntegerOption(numberOption)
      .addStringOption(o => o.setName('reason').setDescription('New reason').setRequired(true).setMaxLength(512))),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, guildId } = interaction;
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const target = interaction.options.getUser('target', true);
      const all = cases.list(guildId, target.id);
      const result = paginate(all, interaction.options.getInteger('page') ?? 1, 8);
      if (!result) return interaction.editReply('That page does not exist.');
      const lines = result.items.map(c => `**#${c.number} ${c.action}** <t:${Math.floor(Date.parse(c.createdAt) / 1000)}:d> by ${c.moderatorTag}\n${(c.reason || 'No reason provided').slice(0, 200)}`);
      return interaction.editReply({ embeds: [new EmbedBuilder().setTitle(`Cases for ${target.tag}`).setColor(0xffcc00)
        .setDescription(lines.join('\n\n') || 'No cases.').setFooter({ text: `Page ${result.page}/${result.pages}, ${all.length} in total` })] });
    }
    const number = interaction.options.getInteger('number', true);
    const entry = sub === 'view' ? cases.get(guildId, number)
      : cases.update(guildId, number, { reason: interaction.options.getString('reason', true), editedBy: interaction.user.tag });
    if (!entry) return interaction.editReply(`There is no case #${number}.`);
    if (sub === 'reason') await updateLogMessage(guild, entry);
    await interaction.editReply({ content: sub === 'reason' ? 'Updated.' : '', embeds: [buildLogEmbed(cases.describeCase(entry))] });
  }
};
