const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const settings = require('../../core/settings');
const { createCooldown } = require('../../core/cooldown');
const cooldown = createCooldown(60000);
const MAX_BYTES = 10 * 1024 * 1024;
const getChannel = guild => guild.channels.cache.get(settings.get(guild.id, 'reports').channelId);

const report = {
  data: new SlashCommandBuilder().setName('report').setDescription('Privately tell the officers about a problem')
    .addStringOption(o => o.setName('message').setDescription('What happened').setRequired(true).setMaxLength(1500))
    .addUserOption(o => o.setName('about').setDescription('Who it is about, if anyone'))
    .addAttachmentOption(o => o.setName('screenshot').setDescription('Optional screenshot')),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, user } = interaction;
    const channel = getChannel(guild);
    if (!channel) return interaction.editReply('Reports are not set up yet. Please message an officer directly.');
    const screenshot = interaction.options.getAttachment('screenshot');
    if (screenshot && (!screenshot.contentType?.startsWith('image/') || screenshot.size > MAX_BYTES)) return interaction.editReply('The screenshot must be an image of up to 10 MB.');
    const wait = cooldown.hit(guild.id + ':' + user.id);
    if (wait) return interaction.editReply(`Please wait ${Math.ceil(wait / 1000)} seconds before sending another report.`);
    const about = interaction.options.getUser('about');
    const embed = new EmbedBuilder().setTitle('📨 New Report').setColor(0xfee75c).setTimestamp()
      .setDescription(interaction.options.getString('message', true))
      .addFields({ name: 'From', value: `${user} ${user.tag} (${user.id})` }, { name: 'Sent from', value: `${interaction.channel}`, inline: true });
    if (about) embed.addFields({ name: 'About', value: `${about} ${about.tag} (${about.id})` });
    try {
      await channel.send({ embeds: [embed], files: screenshot ? [{ attachment: screenshot.url, name: screenshot.name || 'screenshot' }] : [], allowedMentions: { parse: [] } });
    } catch (error) {
      console.error('[Reports]', error);
      cooldown.clear(guild.id + ':' + user.id);
      return interaction.editReply('I could not deliver your report. Please message an officer directly.');
    }
    return interaction.editReply('Your report was sent to the officers. They can see your name; other members cannot see this.');
  }
};
module.exports = {
  name: 'reports', description: 'Members privately report problems to an officer channel.', enabledByDefault: false,
  commands: [report], events: [],
  setupHint: guild => (getChannel(guild) ? null : 'Next, choose a private officer channel with `/settings reports`.')
};
