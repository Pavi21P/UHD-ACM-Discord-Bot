const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const settings = require('../../core/settings');
const { paginate } = require('../../core/pages');
const MAX_COMMANDS = 50; // Discord allows 100 commands per server, and the bot's own need room.
const getAll = guildId => settings.get(guildId, 'customcommands', { commands: {} }).commands;

const dynamicCommands = guildId => Object.entries(getAll(guildId)).map(([name, { description, response }]) => ({
  data: new SlashCommandBuilder().setName(name).setDescription(description),
  execute: interaction => interaction.reply({ content: response, allowedMentions: { parse: [] } })
}));

const nameOption = o => o.setName('name').setDescription('Command name').setRequired(true).setMaxLength(32);
const customcommand = {
  permission: P.ManageGuild,
  data: new SlashCommandBuilder().setName('customcommand').setDescription('Create your own commands that reply with text')
    .addSubcommand(s => s.setName('set').setDescription('Create or change a command').addStringOption(nameOption)
      .addStringOption(o => o.setName('response').setDescription('What the bot replies. Write \\n for a new line').setRequired(true).setMaxLength(1900))
      .addStringOption(o => o.setName('description').setDescription('Shown in the command menu').setMaxLength(100)))
    .addSubcommand(s => s.setName('remove').setDescription('Delete a command').addStringOption(nameOption))
    .addSubcommand(s => s.setName('list').setDescription('Show your commands')
      .addIntegerOption(o => o.setName('page').setDescription('Page number').setMinValue(1))),
  async execute(interaction, { registry, sync }) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId } = interaction;
    const all = getAll(guildId);
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const result = paginate(Object.entries(all), interaction.options.getInteger('page') ?? 1, 10);
      if (!result) return interaction.editReply('That page does not exist.');
      const lines = result.items.map(([name, c]) => `\`/${name}\` ${c.response.replace(/\s+/g, ' ').slice(0, 100)}`);
      return interaction.editReply({ content: `${lines.join('\n') || 'No commands yet. Create one with `/customcommand set`.'}\nPage ${result.page}/${result.pages}`, allowedMentions: { parse: [] } });
    }
    const name = interaction.options.getString('name', true).trim().replace(/^\//, '').toLowerCase();
    const exists = Object.hasOwn(all, name);
    if (sub === 'remove') {
      if (!exists) return interaction.editReply({ content: `There is no custom command called ${name}.`, allowedMentions: { parse: [] } });
      delete all[name];
    } else {
      if (!/^[a-z0-9_-]{1,32}$/.test(name) || name === '__proto__') return interaction.editReply('Names can use a-z, 0-9, - and _, with no spaces.');
      if (registry.isBuiltIn(name)) return interaction.editReply(`/${name} is one of my own commands. Pick another name.`);
      if (!exists && Object.keys(all).length >= MAX_COMMANDS) return interaction.editReply(`You can have up to ${MAX_COMMANDS} custom commands.`);
      const response = interaction.options.getString('response', true).replaceAll('\\n', '\n').trim();
      if (!response) return interaction.editReply('The response cannot be empty.');
      all[name] = { response, description: interaction.options.getString('description')?.trim() || all[name]?.description || 'Custom command' };
    }
    settings.set(guildId, 'customcommands', { commands: all });
    try { await sync(guildId); }
    catch (error) {
      console.error('[Commands]', error);
      return interaction.editReply('I saved that but could not update the command menu. It will be tried again when the bot restarts.');
    }
    return interaction.editReply(sub === 'remove' ? `Removed /${name}.` : `Saved /${name}. It is in the command menu now.`);
  }
};

module.exports = {
  name: 'customcommands', description: 'Officers create commands that reply with text, such as /rules.', enabledByDefault: false,
  commands: [customcommand], events: [], dynamicCommands,
  setupHint: () => 'Next, create one with `/customcommand set`.'
};
