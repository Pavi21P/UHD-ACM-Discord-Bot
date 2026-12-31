const { Events, SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const settings = require('../../core/settings');
const { sendGuildLog, markRemoved, wasRemovedByBot } = require('../../core/serverLogger');
const { fetchMember } = require('../../core/permissions');
const MAX_WORDS = 200;
const REPEAT_WINDOW_MS = 5 * 60000;
const getConfig = guildId => settings.get(guildId, 'filter', { words: [], repeats: 0, mentions: 0 });

// Look-alike letters and invisible characters are a common way around word filters.
const normalise = text => String(text ?? '').normalize('NFKC').replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '').toLowerCase().trim();

const patterns = new Map();
/** Matches whole words only, so blocking "ass" does not block "class". */
function findWord(guildId, words, text) {
  if (!words.length) return null;
  const key = words.join('\n');
  if (patterns.get(guildId)?.key !== key) {
    const escaped = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    patterns.set(guildId, { key, regex: new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped})(?![\\p{L}\\p{N}])`, 'u') });
  }
  return patterns.get(guildId).regex.exec(text)?.[0] ?? null;
}

function searchableText(message) {
  const parts = [message];
  for (const forwarded of message.messageSnapshots?.values() ?? []) parts.push(forwarded);
  return normalise(parts.flatMap(m => [m.content, ...[...(m.attachments?.values() ?? [])].map(a => a.url), ...(m.embeds ?? []).flatMap(e => [e.url, e.title])]).join('\n'));
}

const recent = new Map();
function countRepeats(message, now = Date.now()) {
  const text = normalise(message.content);
  if (!text) return 0;
  const key = message.guildId + ':' + message.author.id;
  const last = recent.get(key);
  const count = last?.text === text && now - last.at < REPEAT_WINDOW_MS ? last.count + 1 : 1;
  recent.delete(key); // Re-insert, so the oldest entry is always first.
  recent.set(key, { text, count, at: now });
  if (recent.size > 5000) recent.delete(recent.keys().next().value);
  return count;
}

/** Returns why a message should be removed, or null. */
function violation(message, config, isNew) {
  const word = findWord(message.guildId, config.words, searchableText(message));
  if (word) return `Blocked word: ${word}`;
  const mentioned = config.mentions ? (message.mentions?.users?.size ?? 0) + (message.mentions?.roles?.size ?? 0) : 0;
  if (config.mentions && mentioned >= config.mentions) return `Mentioned ${mentioned} people or roles`;
  if (config.repeats && isNew) {
    const count = countRepeats(message);
    if (count >= config.repeats) return `Same message ${count} times`;
  }
  return null;
}

async function check(message, isNew) {
  if (message.author?.bot || message.webhookId) return;
  const config = getConfig(message.guildId);
  if (!config.words.length && !config.repeats && !config.mentions) return;
  if (message.partial) await message.fetch();
  if (message.author?.bot) return;
  const reason = violation(message, config, isNew);
  if (!reason) return;
  const member = message.member ?? await fetchMember(message.guild, message.author.id);
  if (member?.permissions.has(P.ManageMessages)) return;
  markRemoved(message.id);
  try { await message.delete(); }
  catch (error) {
    wasRemovedByBot(message.id); // It is still there, so forget it.
    console.error('Failed to delete a filtered message:', error.message);
    return;
  }
  await sendGuildLog(message.guild, { title: '🚫 Message Filtered', color: 0xe67e22, fields: [
    { name: 'Author', value: `${message.author.tag} (${message.author.id})`, inline: false },
    { name: 'Channel', value: `${message.channel}`, inline: true },
    { name: 'Why', value: reason.slice(0, 1024), inline: true },
    { name: 'Content', value: (message.content?.trim() || '(no text content)').slice(0, 1024), inline: false }
  ] });
}

const wordOption = o => o.setName('words').setDescription('A word or phrase. Separate several with commas').setRequired(true).setMaxLength(1000);
const command = {
  permission: P.ManageGuild,
  data: new SlashCommandBuilder().setName('filter').setDescription('Remove unwanted messages automatically')
    .addSubcommand(s => s.setName('add').setDescription('Block words or phrases').addStringOption(wordOption))
    .addSubcommand(s => s.setName('remove').setDescription('Stop blocking words or phrases').addStringOption(wordOption))
    .addSubcommand(s => s.setName('list').setDescription('Show blocked words and limits'))
    .addSubcommand(s => s.setName('limits').setDescription('Limit repeated messages and mass mentions')
      .addIntegerOption(o => o.setName('repeats').setDescription('Remove a message sent this many times in a row (2-20). 0 turns it off').setMinValue(0).setMaxValue(20))
      .addIntegerOption(o => o.setName('mentions').setDescription('Remove a message mentioning this many people or roles (2-50). 0 turns it off').setMinValue(0).setMaxValue(50))),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId } = interaction;
    const config = getConfig(guildId);
    const sub = interaction.options.getSubcommand();
    if (sub === 'limits') {
      const patch = {};
      for (const name of ['repeats', 'mentions']) {
        const value = interaction.options.getInteger(name);
        if (value === 1) return interaction.editReply('Use 0 to turn a limit off, or 2 and up. A limit of 1 would remove ordinary messages.');
        if (value !== null) patch[name] = value;
      }
      settings.set(guildId, 'filter', patch);
      Object.assign(config, patch);
    } else if (sub !== 'list') {
      const given = [...new Set(interaction.options.getString('words', true).split(',').map(normalise).filter(Boolean))];
      if (!given.length || given.some(word => word.length > 100)) return interaction.editReply('Enter words or phrases of up to 100 characters.');
      const changed = given.filter(word => config.words.includes(word) === (sub === 'remove'));
      const words = sub === 'add' ? [...config.words, ...changed] : config.words.filter(word => !changed.includes(word));
      if (words.length > MAX_WORDS) return interaction.editReply(`The filter can hold ${MAX_WORDS} words or phrases.`);
      if (changed.length) settings.set(guildId, 'filter', { words });
      return interaction.editReply(`${sub === 'add' ? 'Added' : 'Removed'} ${changed.length}. The filter now has ${words.length}.`);
    }
    const shown = config.words.join(', ');
    return interaction.editReply({ allowedMentions: { parse: [] }, content: [
      `**Blocked words (${config.words.length}):** ${shown ? `||${shown.slice(0, 1500)}||${shown.length > 1500 ? ' and more' : ''}` : 'none'}`,
      `**Repeated messages:** ${config.repeats ? `removed once someone sends the same thing ${config.repeats} times in a row` : 'off'}`,
      `**Mass mentions:** ${config.mentions ? `removed at ${config.mentions} or more` : 'off'}`,
      'Members with Manage Messages are never filtered.'
    ].join('\n') });
  }
};

module.exports = {
  name: 'filter', description: 'Removes blocked words, repeated messages and mass mentions.', enabledByDefault: true,
  commands: [command],
  events: [
    { name: Events.MessageCreate, execute: message => check(message, true) },
    { name: Events.MessageUpdate, execute: (before, message) => check(message, false) }
  ],
  setupHint: () => 'Next, choose what to remove with `/filter add` or `/filter limits`.'
};
