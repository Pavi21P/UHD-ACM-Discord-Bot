// The bot registers its commands by itself at startup. This does the same for GUILD_ID by hand,
// which is only useful when the command menu looks wrong and you do not want to restart the bot.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { REST, Routes } = require('discord.js');
const settings = require('./core/settings');
const { loadModules, createRegistry } = require('./core/registry');
const { DISCORD_TOKEN: token, CLIENT_ID: clientId, GUILD_ID: guildId } = process.env;
const registry = createRegistry(loadModules(), settings);

if (process.argv.includes('--check')) {
  console.log('Validated ' + registry.modules.flatMap(mod => mod.commands).length + ' slash commands (no Discord requests sent).');
} else if (!token || !clientId || !guildId) {
  console.error('Set DISCORD_TOKEN, CLIENT_ID and GUILD_ID in .env or your hosting panel. Or just start the bot: it registers commands itself.');
  process.exitCode = 1;
} else {
  const body = registry.commandsFor(guildId);
  new REST({ version: '10' }).setToken(token).put(Routes.applicationGuildCommands(clientId, guildId), { body })
    .then(() => console.log('Registered ' + body.length + ' commands for the configured server.'))
    .catch(error => { console.error(error); process.exitCode = 1; });
}
