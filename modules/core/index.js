const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const settings = require('../../core/settings');
const { getLogChannel } = require('../../core/serverLogger');
const { postingProblem, isPublic } = require('../../core/channels');
const qotd = require('../qotd/config');

const switchable = fs.readdirSync(path.join(__dirname, '..'), { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name !== 'core').map(entry => ({ name: entry.name, value: entry.name }));
const nameOption = o => o.setName('name').setDescription('Module').setRequired(true).addChoices(...switchable);

const moduleCommand = {
  permission: PermissionFlagsBits.ManageGuild,
  data: new SlashCommandBuilder().setName('module').setDescription('Choose which features this server uses')
    .addSubcommand(s => s.setName('list').setDescription('Show every module and its commands'))
    .addSubcommand(s => s.setName('enable').setDescription('Turn a module on').addStringOption(nameOption))
    .addSubcommand(s => s.setName('disable').setDescription('Turn a module off').addStringOption(nameOption)),
  async execute(interaction, { registry, sync }) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const lines = registry.modules.map(mod => {
        const on = registry.isEnabled(interaction.guildId, mod.name);
        const commands = mod.commands.map(c => `\`/${c.data.name}\``).join(' ');
        return `${on ? '🟢' : '⚪'} **${mod.name}**: ${mod.description}${commands ? '\n' + commands : ''}`;
      });
      return interaction.editReply({ embeds: [new EmbedBuilder().setTitle('Modules').setColor(0x5865f2)
        .setDescription(lines.join('\n\n')).setFooter({ text: '🟢 on  ⚪ off. Change with /module enable or /module disable' })] });
    }
    const name = interaction.options.getString('name', true);
    const enabled = sub === 'enable';
    registry.setEnabled(interaction.guildId, name, enabled);
    const lines = [`The **${name}** module is now ${enabled ? 'on' : 'off'}.`];
    const hint = enabled && registry.module(name).setupHint?.(interaction.guild);
    if (hint) lines.push(hint);
    try { await sync(interaction.guildId); }
    catch (error) {
      console.error('[Commands]', error);
      lines.push('I saved that but could not update the command menu. It will be tried again when the bot restarts.');
    }
    return interaction.editReply(lines.join('\n'));
  }
};

const channelOption = o => o.setName('channel').setDescription('Channel').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement);
const settingsCommand = {
  permission: PermissionFlagsBits.ManageGuild,
  data: new SlashCommandBuilder().setName('settings').setDescription('Change how the bot works in this server')
    .addSubcommand(s => s.setName('view').setDescription('Show the current settings'))
    .addSubcommand(s => s.setName('logs').setDescription('Where to post server logs and moderation cases').addChannelOption(channelOption))
    .addSubcommand(s => s.setName('qotd').setDescription('Where and when to post the Question of the Day').addChannelOption(channelOption)
      .addStringOption(o => o.setName('time').setDescription('24-hour time, such as 10:00 or 17:30').setMaxLength(5)))
    .addSubcommand(s => s.setName('reports').setDescription('Where to send private member reports').addChannelOption(channelOption)),
  async execute(interaction, { registry }) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, guildId } = interaction;
    const sub = interaction.options.getSubcommand();
    if (sub === 'view') {
      const mention = id => (id ? `<#${id}>` : 'Not set');
      const { channelId, time } = qotd.getConfig(guild);
      return interaction.editReply({ embeds: [new EmbedBuilder().setTitle('Settings').setColor(0x5865f2).addFields(
        { name: 'Logs', value: mention(getLogChannel(guild)?.id) },
        { name: 'Question of the Day', value: `${mention(channelId)} at ${time} (${qotd.timeZone()})` },
        { name: 'Reports', value: mention(settings.get(guildId, 'reports').channelId) },
        { name: 'More', value: '`/module list`, `/filter list`, `/warnactions list`' })] });
    }
    const patch = {};
    if (sub === 'qotd' && interaction.options.getString('time') !== null) {
      patch.time = qotd.parseTime(interaction.options.getString('time'));
      if (!patch.time) return interaction.editReply('Enter a 24-hour time such as 10:00 or 17:30.');
    }
    const channel = interaction.options.getChannel('channel', true);
    const problem = postingProblem(channel, await guild.members.fetchMe());
    if (problem) return interaction.editReply(problem);
    settings.set(guildId, sub, { channelId: channel.id, ...patch });
    const label = { logs: 'Logs', qotd: 'The Question of the Day', reports: 'Reports' }[sub];
    const lines = [`${label} will be posted in ${channel}${sub === 'qotd' ? ` at ${qotd.getConfig(guild).time} (${qotd.timeZone()})` : ''}.`];
    if (sub !== 'qotd' && isPublic(channel)) lines.push('⚠️ Everyone can see that channel. A private officer channel is safer.');
    if (!registry.isEnabled(guildId, sub)) lines.push(`The ${sub} module is off. Turn it on with \`/module enable name:${sub}\`.`);
    return interaction.editReply(lines.join('\n'));
  }
};

module.exports = {
  name: 'core', description: 'Modules and settings. Always on.', enabledByDefault: true, required: true,
  commands: [moduleCommand, settingsCommand], events: []
};
