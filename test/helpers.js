// Every test file runs in its own process, so each gets its own empty data folder.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { after } = require('node:test');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acmuhd-data-'));
process.env.BOT_DATA_DIR = dataDir;
for (const name of ['GUILD_ID', 'LEGACY_WARNINGS_GUILD_ID', 'QOTD_CHANNEL_ID', 'QOTD_TIMEZONE']) delete process.env[name];
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

function member(id, position, permissions = [], extra = {}) {
  return { id, user: { id, tag: id, username: id }, permissions: { has: p => [].concat(p).every(x => permissions.includes(x)) },
    roles: { highest: { position, comparePositionTo: role => position - role.position }, cache: new Map() }, ...extra };
}

// A slash command interaction that records every reply in `replies`.
function command(options = {}, extra = {}) {
  const replies = [];
  const record = async payload => { replies.push(typeof payload === 'string' ? { content: payload } : payload); };
  const get = name => options[name] ?? null;
  return { replies, last: () => replies.at(-1)?.content, guildId: extra.guild?.id ?? 'g', commandName: 'test',
    user: { id: 'mod', tag: 'mod' }, client: { user: { id: 'bot' } }, inGuild: () => true, isChatInputCommand: () => true,
    memberPermissions: { has: () => true },
    options: { getUser: get, getString: get, getInteger: get, getChannel: get, getRole: get, getAttachment: get, getSubcommand: () => options.sub },
    deferReply: async () => {}, reply: record, editReply: record, followUp: record, ...extra };
}

function guild(id = 'g', extra = {}) {
  return { id, name: id, ownerId: 'owner', channels: { cache: { find: () => null, get: () => undefined, has: () => false } }, ...extra };
}
const discordError = code => Object.assign(new Error('Discord error ' + code), { code });
module.exports = { dataDir, member, command, guild, discordError };
