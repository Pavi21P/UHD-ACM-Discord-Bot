const { SlashCommandBuilder, PermissionFlagsBits: P, ChannelType, RESTJSONErrorCodes } = require('discord.js');
const { createModerationCommand } = require('./actions');
const { logAction, caseLabel } = require('../../core/cases');
const tempbans = require('./tempbans');

const unban = {
  permission: P.BanMembers,
  data: new SlashCommandBuilder().setName('unban').setDescription('Lift a ban')
    .addUserOption(o => o.setName('target').setDescription('Person to unban (paste their user ID)').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setMaxLength(512)),
  async execute(interaction) {
    await interaction.deferReply();
    if (!interaction.appPermissions.has(P.BanMembers)) return interaction.editReply('I need the Ban Members permission.');
    const user = interaction.options.getUser('target', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    try { await interaction.guild.members.unban(user.id, reason); }
    catch (error) {
      if (error.code === RESTJSONErrorCodes.UnknownBan) return interaction.editReply('That person is not banned.');
      throw error;
    }
    tempbans.remove(interaction.guildId, user.id);
    const entry = await logAction(interaction.guild, 'unban', user, interaction.user, reason);
    await interaction.editReply({ content: `${user.tag} has been unbanned${caseLabel(entry)}.`, allowedMentions: { parse: [] } });
  }
};

const slowmode = {
  permission: P.ManageChannels,
  data: new SlashCommandBuilder().setName('slowmode').setDescription('Limit how often members can post')
    .addIntegerOption(o => o.setName('seconds').setDescription('Seconds between messages, up to 21600 (6 hours). 0 turns it off').setRequired(true).setMinValue(0).setMaxValue(21600))
    .addChannelOption(o => o.setName('in').setDescription('Channel (defaults to this one)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum)),
  async execute(interaction) {
    await interaction.deferReply();
    const channel = interaction.options.getChannel('in') || interaction.channel;
    const actor = await interaction.guild.members.fetch(interaction.user.id);
    const me = await interaction.guild.members.fetchMe();
    if (![actor, me].every(who => channel.permissionsFor(who)?.has([P.ViewChannel, P.ManageChannels]))) return interaction.editReply('Both you and the bot need Manage Channels in that channel.');
    const seconds = interaction.options.getInteger('seconds', true);
    await channel.setRateLimitPerUser(seconds, `Set by ${interaction.user.tag}`);
    await interaction.editReply(seconds ? `Members can now post every ${seconds} second${seconds === 1 ? '' : 's'} in ${channel}.` : `Slowmode is off in ${channel}.`);
  }
};

module.exports = {
  name: 'moderation', description: 'Bans, kicks, timeouts, cleanup and case history.', enabledByDefault: true,
  commands: [...['ban', 'tempban', 'kick', 'mute', 'unmute'].map(createModerationCommand), unban, slowmode, require('./cleanup'), require('./case')],
  events: [],
  start: tempbans.start
};
