const { MessageFlags } = require('discord.js');
const { runEvent } = require('./eventRunner');
const privately = content => ({ content, flags: MessageFlags.Ephemeral });

async function route(interaction, ctx) {
  if (!interaction.inGuild() || !interaction.guild) return interaction.reply(privately('Use this command in a server.'));
  const { registry } = ctx;
  if (interaction.isChatInputCommand()) {
    const found = registry.find(interaction.guildId, interaction.commandName);
    if (!found) return interaction.reply(privately('This command is unavailable. It may have been removed; try restarting Discord.'));
    if (!registry.isEnabled(interaction.guildId, found.module.name)) return interaction.reply(privately(`The ${found.module.name} module is turned off in this server.`));
    if (found.command.permission && !interaction.memberPermissions?.has(found.command.permission)) return interaction.reply(privately('You do not have permission to use this command here.'));
    return found.command.execute(interaction, ctx);
  }
  // Buttons and menus: the custom ID starts with the module name.
  const mod = registry.module(interaction.customId.split(':')[0]);
  if (!mod?.component) return;
  if (!registry.isEnabled(interaction.guildId, mod.name)) return interaction.reply(privately(`The ${mod.name} module is turned off in this server.`));
  return mod.component(interaction, ctx);
}

async function handleInteraction(interaction, ctx) {
  if (!interaction.isChatInputCommand() && !interaction.isMessageComponent()) return;
  try { await route(interaction, ctx); }
  catch (error) {
    console.error('[' + (interaction.commandName || interaction.customId) + ']', error);
    try {
      const content = 'Something went wrong running this. Check the bot console.';
      if (interaction.deferred && !interaction.replied) await interaction.editReply({ content });
      else if (interaction.replied) await interaction.followUp(privately(content));
      else await interaction.reply(privately(content));
    } catch (replyError) { console.error('Unable to send command error response:', replyError.message); }
  }
}

function guildIdOf(subject) {
  return subject?.guild?.id ?? subject?.guildId ?? subject?.message?.guildId ?? null;
}

/** Runs a module's event handler only in servers where that module is on. DMs are ignored. */
function handleEvent(event, moduleName, ctx, args) {
  return runEvent({ name: `${moduleName}/${event.name}`, async execute() {
    const guildId = guildIdOf(args[0]);
    if (guildId && ctx.registry.isEnabled(guildId, moduleName)) await event.execute(...args);
  } });
}
module.exports = { handleInteraction, handleEvent };
