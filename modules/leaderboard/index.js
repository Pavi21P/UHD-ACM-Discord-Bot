const { SlashCommandBuilder, EmbedBuilder, Events, MessageFlags } = require('discord.js');
const { dataFile } = require('../../core/paths');
const { createGuildStore } = require('../../core/store');
const { every } = require('../../core/every');
const { paginate } = require('../../core/pages');
const store = createGuildStore(dataFile('leaderboard.json'));
const SAVE_EVERY_MS = 60000;

// Counted since the last save, so a busy channel does not rewrite the file on every message.
let pending = {};
function add(guilds, guildId, userId, words, messages) {
  const total = (guilds[guildId] ||= {})[userId] ||= { words: 0, messages: 0 };
  total.words += words;
  total.messages += messages;
}
function count(message) {
  if (message.author.bot || message.webhookId || message.system) return;
  const words = message.content.split(/\s+/).filter(Boolean).length;
  if (words) add(pending, message.guildId, message.author.id, words, 1);
}
function save() {
  if (!Object.keys(pending).length) return;
  store.update(({ guilds }) => {
    for (const [guildId, users] of Object.entries(pending)) for (const [id, t] of Object.entries(users)) add(guilds, guildId, id, t.words, t.messages);
  });
  pending = {};
}

const amount = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
const command = {
  data: new SlashCommandBuilder().setName('leaderboard').setDescription('See who has typed the most in this server')
    .addIntegerOption(o => o.setName('page').setDescription('Page number').setMinValue(1)),
  async execute(interaction) {
    save();
    const ranked = Object.entries(store.read().guilds[interaction.guildId] ?? {}).sort(([, a], [, b]) => b.words - a.words);
    const result = paginate(ranked, interaction.options.getInteger('page') ?? 1, 10);
    if (!result) return interaction.reply({ content: 'That page does not exist.', flags: MessageFlags.Ephemeral });
    const lines = result.items.map(([id, t], i) => `**${result.offset + i + 1}.** <@${id}>: ${amount(t.words, 'word')} in ${amount(t.messages, 'message')}`);
    const place = ranked.findIndex(([id]) => id === interaction.user.id) + 1;
    await interaction.reply({ allowedMentions: { parse: [] }, embeds: [new EmbedBuilder().setTitle('🏆 Who types the most').setColor(0xfee75c)
      .setDescription(lines.join('\n') || 'Nobody has typed anything since I started counting.')
      .setFooter({ text: `Page ${result.page}/${result.pages}${place ? `. You are #${place}` : ''}` })] });
  }
};

module.exports = {
  name: 'leaderboard', description: 'Counts the words members type and ranks them. Only totals are saved.', enabledByDefault: true,
  commands: [command], events: [{ name: Events.MessageCreate, execute: count }],
  start() {
    const stop = every(SAVE_EVERY_MS, 'Leaderboard', save);
    return () => {
      stop();
      try { save(); }
      catch (error) { console.error('[Leaderboard] Could not save the latest counts:', error); }
    };
  }
};
