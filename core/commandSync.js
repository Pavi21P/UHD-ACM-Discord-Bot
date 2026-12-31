const { ApplicationCommandType } = require('discord.js');
// Commands that existed before modules and may still be registered globally.
const RETIRED = ['avatar', 'clearwarnings'];

async function syncGuild(client, registry, guildId) {
  await client.application.commands.set(registry.commandsFor(guildId), guildId);
}

async function syncAll(client, registry) {
  for (const guild of client.guilds.cache.values()) {
    try { await syncGuild(client, registry, guild.id); }
    catch (error) { console.error(`[Commands] Could not register commands in ${guild.name}:`, error.message); }
  }
  console.log(`[Commands] Checked ${client.guilds.cache.size} server(s).`);
  // Older versions could register globally, which would now show every command twice.
  try {
    for (const command of (await client.application.commands.fetch()).values()) {
      if (command.type === ApplicationCommandType.ChatInput && (registry.isBuiltIn(command.name) || RETIRED.includes(command.name))) {
        await client.application.commands.delete(command.id);
      }
    }
  } catch (error) { console.error('[Commands] Could not check for old global commands:', error.message); }
}
module.exports = { syncGuild, syncAll };
