const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const store = require('./store');
const { getConfig, timeZone } = require('./config');
const { nextPostTime } = require('./scheduler');
const { paginate } = require('../../core/pages');
module.exports = {
  data: new SlashCommandBuilder().setName('qotd').setDescription('Question of the Day commands')
    .addSubcommand(s => s.setName('submit').setDescription('Submit a question')
      .addStringOption(o => o.setName('question').setDescription('Your question').setRequired(true).setMinLength(1).setMaxLength(1500)))
    .addSubcommand(s => s.setName('delete').setDescription('Delete your question (moderators can delete any)')
      .addIntegerOption(o => o.setName('number').setDescription('Question number from the list').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('list').setDescription('View queued questions')
      .addIntegerOption(o => o.setName('page').setDescription('Page number').setMinValue(1))),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { channelId, time } = getConfig(interaction.guild);
    if (!channelId) return interaction.editReply('The Question of the Day is not set up yet. An officer can choose a channel with /settings qotd.');
    const sub = interaction.options.getSubcommand();
    const queue = () => store.load().filter(q => store.belongsTo(q, interaction.guildId));
    if (sub === 'submit') {
      const question = interaction.options.getString('question', true).trim();
      if (!question || question.length > 1500) return interaction.editReply('Enter a question between 1 and 1500 characters.');
      store.add({ question, submittedBy: interaction.user.tag, userId: interaction.user.id, guildId: interaction.guildId });
      return interaction.editReply('Your question was added at position #' + queue().length + '.');
    }
    if (sub === 'list') {
      const result = paginate(queue(), interaction.options.getInteger('page') || 1, 5);
      if (!result) return interaction.editReply('That page does not exist.');
      const list = result.items.map((q, i) => '#' + (result.offset + i + 1) + ' — ' + q.question.replace(/\s+/g, ' ').slice(0, 220) + ' (by ' + String(q.submittedBy).slice(0, 40) + ')').join('\n');
      const next = Math.floor(nextPostTime(new Date(), timeZone(), time).getTime() / 1000);
      return interaction.editReply({ content: `**QOTD Queue — page ${result.page}/${result.pages}**\n${list || 'The queue is empty.'}\nNext post: <t:${next}:F>`, allowedMentions: { parse: [] } });
    }
    const num = interaction.options.getInteger('number');
    const entry = queue()[num - 1];
    if (!entry) return interaction.editReply('Invalid number. Use /qotd list first.');
    if (entry.userId !== interaction.user.id && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) return interaction.editReply('You can only delete your own questions. Moderators with Manage Messages can delete any.');
    store.remove(entry.id);
    await interaction.editReply({ content: 'Removed question #' + num + ': ' + entry.question.replace(/\s+/g, ' ').slice(0, 200), allowedMentions: { parse: [] } });
  }
};
