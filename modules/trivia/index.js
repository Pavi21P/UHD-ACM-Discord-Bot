const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const { dataFile } = require('../../core/paths');
const { createGuildStore } = require('../../core/store');
const { games, play, answer, stopGame, shuffle, standings } = require('./game');
const bank = require('./questions.json');
const scoresStore = createGuildStore(dataFile('trivia.json'));

function saveScores(guildId, scores) {
  if (!scores.size) return;
  scoresStore.update(data => {
    const totals = data.guilds[guildId] ||= {};
    for (const [id, points] of scores) totals[id] = (totals[id] ?? 0) + points;
  });
}
const pickQuestions = (category, count) => shuffle(category ? bank[category] : Object.values(bank).flat()).slice(0, count);

const trivia = {
  data: new SlashCommandBuilder().setName('trivia').setDescription('Computer science trivia')
    .addSubcommand(s => s.setName('start').setDescription('Start a game in this channel')
      .addStringOption(o => o.setName('category').setDescription('Defaults to a mix').addChoices(...Object.keys(bank).map(value => ({ name: value, value }))))
      .addIntegerOption(o => o.setName('questions').setDescription('How many (default 10)').setMinValue(1).setMaxValue(20))
      .addIntegerOption(o => o.setName('seconds').setDescription('Time for each question (default 20)').setMinValue(10).setMaxValue(60)))
    .addSubcommand(s => s.setName('stop').setDescription('End the game in this channel'))
    .addSubcommand(s => s.setName('scores').setDescription('Show the all-time top 10')),
  async execute(interaction, { registry }) {
    const { guildId, channelId, channel, user } = interaction;
    const privately = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    if (sub === 'scores') {
      const lines = standings(Object.entries(scoresStore.read().guilds[guildId] ?? {})).slice(0, 10);
      return interaction.reply({ allowedMentions: { parse: [] }, embeds: [new EmbedBuilder().setTitle('🏆 Trivia top 10').setColor(0xfee75c).setDescription(lines.join('\n') || 'No scores yet.')] });
    }
    const running = games.get(channelId);
    if (sub === 'stop') {
      if (!running) return privately('There is no game in this channel.');
      if (running.starter !== user.id && !interaction.memberPermissions?.has(P.ManageMessages)) return privately('Only the person who started the game or a moderator can stop it.');
      stopGame(running);
      return interaction.reply('Stopping the game.');
    }
    if (running) return privately('A game is already running in this channel.');
    const send = channel.isThread() ? P.SendMessagesInThreads : P.SendMessages;
    if (!interaction.appPermissions.has([P.ViewChannel, send, P.EmbedLinks])) return privately('I need View Channel, Send Messages and Embed Links here.');
    const questions = pickQuestions(interaction.options.getString('category'), interaction.options.getInteger('questions') ?? 10);
    const game = { id: interaction.id, starter: user.id, seconds: interaction.options.getInteger('seconds') ?? 20 };
    games.set(channelId, game); // Reserved before the first await, so two starts cannot both win.
    try {
      await interaction.reply(`Trivia time! ${questions.length} question${questions.length === 1 ? '' : 's'}, ${game.seconds} seconds each.`);
    } catch (error) { games.delete(channelId); throw error; }
    // Runs on after this command finishes.
    game.finished = play(game, channel, { questions, isOn: () => registry.isEnabled(guildId, 'trivia') })
      .then(scores => saveScores(guildId, scores))
      .catch(error => console.error('[Trivia]', error))
      .finally(() => games.delete(channelId));
  }
};
module.exports = {
  name: 'trivia', description: 'Computer science trivia games with a leaderboard.', enabledByDefault: false,
  commands: [trivia], events: [], component: answer
};
