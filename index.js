const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const { Client, GatewayIntentBits, Events, Partials } = require('discord.js');
const settings = require('./core/settings');
const { loadModules, createRegistry } = require('./core/registry');
const { handleInteraction, handleEvent } = require('./core/dispatch');
const { syncGuild, syncAll } = require('./core/commandSync');
const { sendShutdownDm } = require('./core/serverLogger');
if (!process.env.DISCORD_TOKEN) { console.error('Missing DISCORD_TOKEN. Set it in .env or your hosting panel.'); process.exit(1); }

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildMessageReactions],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction],
  allowedMentions: { parse: [], repliedUser: false }
});
const registry = createRegistry(loadModules(), settings);
const ctx = { registry, sync: guildId => syncGuild(client, registry, guildId) };
const stops = [];

for (const mod of registry.modules) {
  mod.beforeLogin?.();
  for (const event of mod.events) client.on(event.name, (...args) => { void handleEvent(event, mod.name, ctx, args); });
}
client.on(Events.InteractionCreate, interaction => { void handleInteraction(interaction, ctx); });
client.once(Events.ClientReady, () => {
  console.log(`Ready! Logged in as ${client.user.tag}`);
  for (const mod of registry.modules) {
    try { if (mod.start) stops.push(mod.start(client, ctx)); }
    catch (error) { console.error(`[Module ${mod.name}] Could not start:`, error); }
  }
  void syncAll(client, registry);
});
client.on(Events.GuildCreate, guild => {
  ctx.sync(guild.id).catch(error => console.error(`[Commands] Could not register commands in ${guild.name}:`, error.message));
});
client.on(Events.Error, error => console.error('[Discord client]', error));
client.on(Events.Warn, message => console.warn('[Discord client]', message));

let shuttingDown = false;
async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Shutting down (' + signal + ')...');
  const deadline = setTimeout(() => process.exit(1), 10000);
  deadline.unref();
  for (const stop of stops) stop();
  try { if (client.isReady()) await sendShutdownDm(client, 'Host sent ' + signal); }
  catch (error) { console.error('Shutdown notification failed:', error); }
  finally { await client.destroy(); process.exit(0); }
}
process.once('SIGINT', () => { void gracefulShutdown('SIGINT'); });
process.once('SIGTERM', () => { void gracefulShutdown('SIGTERM'); });
client.login(process.env.DISCORD_TOKEN).catch(error => { console.error('Discord login failed:', error); process.exit(1); });
