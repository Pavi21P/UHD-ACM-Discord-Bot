const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } = require('discord.js');
const MAX_SILENT = 3;
const PAUSE_MS = 4000;
const games = new Map(); // One per channel.

function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
/** Sleeps, but stopGame() can end the sleep early. */
const wait = (game, ms) => new Promise(resolve => {
  const timer = setTimeout(done, ms);
  function done() { clearTimeout(timer); game.wake = null; resolve(); }
  game.wake = done;
});
function stopGame(game) { game.stopped = true; game.wake?.(); }
const standings = scores => [...scores].sort((a, b) => b[1] - a[1]).map(([id, points], i) => `${i + 1}. <@${id}>: ${points}`);

function questionMessage(game, index, total) {
  const { text, answers } = game.current;
  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle(`Question ${index + 1} of ${total}`).setDescription(text).setFooter({ text: `${game.seconds} seconds. You get one answer.` });
  const row = new ActionRowBuilder().addComponents(answers.map((answer, n) => new ButtonBuilder().setCustomId(`trivia:${game.id}:${index}:${n}`).setLabel(answer).setStyle(ButtonStyle.Secondary)));
  return { embeds: [embed], components: [row] };
}

/** Runs a whole game. Returns a Map of user ID to points. */
async function play(game, channel, { questions, isOn = () => true, sleep = wait, random }) {
  const scores = new Map();
  let silent = 0;
  for (const [index, [text, correct, ...wrong]] of questions.entries()) {
    if (game.stopped || !isOn()) break;
    const answers = shuffle([correct, ...wrong], random);
    game.current = { index, text, answers, picks: new Map() };
    const message = await channel.send(questionMessage(game, index, questions.length));
    await sleep(game, game.seconds * 1000);
    const { picks } = game.current;
    game.current = null; // Late clicks are refused from here on.
    const winners = [...picks].filter(([, pick]) => answers[pick] === correct).map(([id]) => id);
    for (const id of winners) scores.set(id, (scores.get(id) ?? 0) + 1);
    const result = winners.length ? `Correct: ${winners.slice(0, 20).map(id => `<@${id}>`).join(', ')}${winners.length > 20 ? ' and more' : ''}` : 'Nobody got it.';
    await message.edit({ embeds: [new EmbedBuilder().setColor(winners.length ? 0x57f287 : 0xed4245).setTitle(`Question ${index + 1} of ${questions.length}`)
      .setDescription(`${text}\n\n**${correct}**\n${result}`)], components: [], allowedMentions: { parse: [] } });
    silent = picks.size ? 0 : silent + 1;
    if (silent >= MAX_SILENT) { await channel.send(`Stopping, since nobody answered ${MAX_SILENT} in a row.`); break; }
    if (index < questions.length - 1 && !game.stopped) await sleep(game, PAUSE_MS);
  }
  await channel.send({ allowedMentions: { parse: [] }, embeds: [new EmbedBuilder().setColor(0xfee75c).setTitle('🏆 Trivia results').setDescription(standings(scores).slice(0, 10).join('\n') || 'Nobody scored this time.')] });
  return scores;
}

async function answer(interaction) {
  const privately = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  const [, id, index, pick] = interaction.customId.split(':');
  const game = games.get(interaction.channelId);
  if (game?.id !== id || game.current?.index !== Number(index)) return privately('That question is over.');
  const { picks, answers } = game.current;
  if (picks.has(interaction.user.id)) return privately(`You already answered: ${answers[picks.get(interaction.user.id)]}`);
  if (answers[Number(pick)] === undefined) return privately('That answer is not available.');
  picks.set(interaction.user.id, Number(pick));
  return privately(`Your answer: ${answers[Number(pick)]}`);
}
module.exports = { games, play, answer, stopGame, shuffle, standings };
