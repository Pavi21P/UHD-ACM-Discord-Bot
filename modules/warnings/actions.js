const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const settings = require('../../core/settings');
const { logAction, caseLabel } = require('../../core/cases');
const { parseDuration, formatDuration, DURATION_HINT } = require('../../core/duration');
const MAX_TIMEOUT_MS = 28 * 86400000;
const NEEDS = { timeout: [P.ModerateMembers, 'Timeout Members'], kick: [P.KickMembers, 'Kick Members'], ban: [P.BanMembers, 'Ban Members'] };

const getActions = guildId => settings.get(guildId, 'warnings', { actions: [] }).actions.sort((a, b) => a.points - b.points);
const describe = a => `${a.points} point${a.points === 1 ? '' : 's'}: ${a.action}${a.durationMs ? ` for ${formatDuration(a.durationMs)}` : ''}`;

/** The highest action whose threshold this warning crossed, so one large warning causes one action. */
const crossed = (actions, before, after) => actions.filter(a => a.points > before && a.points <= after).at(-1) ?? null;

/** Carries out an automatic action. Returns a sentence for the moderator. */
async function runAction(guild, target, moderator, action) {
  const reason = `Automatic: reached ${action.points} warning point${action.points === 1 ? '' : 's'}`;
  const able = { timeout: target.moderatable, kick: target.kickable, ban: target.bannable }[action.action];
  if (!able) return `⚠️ They reached ${describe(action)}, but my permissions or role position prevent it.`;
  try {
    if (action.action === 'timeout') await target.timeout(action.durationMs, reason);
    else if (action.action === 'kick') await target.kick(reason);
    else await target.ban({ reason });
  } catch (error) {
    console.error('Automatic warning action failed:', error);
    return `⚠️ They reached ${describe(action)}, but Discord refused it. Check the bot console.`;
  }
  const entry = await logAction(guild, action.action, target.user, moderator, reason, action.durationMs ? { durationMs: action.durationMs } : {});
  return `Automatic action at ${describe(action)}${caseLabel(entry)}.`;
}

const command = {
  permission: P.ManageGuild,
  data: new SlashCommandBuilder().setName('warnactions').setDescription('Choose what happens automatically as warning points add up')
    .addSubcommand(s => s.setName('set').setDescription('Add or replace the action at a number of points')
      .addIntegerOption(o => o.setName('points').setDescription('Points needed').setRequired(true).setMinValue(1).setMaxValue(100))
      .addStringOption(o => o.setName('action').setDescription('What to do').setRequired(true).addChoices(...Object.keys(NEEDS).map(value => ({ name: value, value }))))
      .addStringOption(o => o.setName('duration').setDescription('For a timeout, such as 1h or 2d (up to 28 days)').setMaxLength(40)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove an action')
      .addIntegerOption(o => o.setName('points').setDescription('Points of the action to remove').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('list').setDescription('Show the automatic actions')),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId } = interaction;
    const sub = interaction.options.getSubcommand();
    const actions = getActions(guildId);
    if (sub === 'list') return interaction.editReply(actions.map(a => `• ${describe(a)}`).join('\n') || 'No automatic actions. Warnings are only recorded.');
    const points = interaction.options.getInteger('points', true);
    const others = actions.filter(a => a.points !== points);
    if (sub === 'remove') {
      if (others.length === actions.length) return interaction.editReply(`There is no action at ${points} points.`);
      settings.set(guildId, 'warnings', { actions: others });
      return interaction.editReply(`Removed the action at ${points} points.`);
    }
    const action = interaction.options.getString('action', true);
    const [permission, label] = NEEDS[action];
    // Otherwise someone could ban through warnings without being trusted to ban.
    if (!interaction.memberPermissions.has(permission)) return interaction.editReply(`You need ${label} yourself to set that action.`);
    if (others.length >= 10) return interaction.editReply('You can have up to 10 automatic actions.');
    const entry = { points, action };
    if (action === 'timeout') {
      entry.durationMs = parseDuration(interaction.options.getString('duration'));
      if (!entry.durationMs || entry.durationMs > MAX_TIMEOUT_MS) return interaction.editReply(`${DURATION_HINT} The longest timeout is 28 days.`);
    }
    settings.set(guildId, 'warnings', { actions: [...others, entry] });
    return interaction.editReply(`Saved. At ${describe(entry)}.`);
  }
};
module.exports = { command, crossed, runAction, getActions, describe };
