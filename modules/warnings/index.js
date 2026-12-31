const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const store = require('./store');
const { command: warnactions, crossed, runAction, getActions, describe } = require('./actions');
const { logAction, caseLabel } = require('../../core/cases');
const { canModerate, CANNOT_MODERATE, fetchMember } = require('../../core/permissions');
const { paginate } = require('../../core/pages');
const quiet = content => ({ content, allowedMentions: { parse: [] } });
const isAdmin = member => member.permissions.has(P.Administrator);
const plural = n => `${n} point${n === 1 ? '' : 's'}`;

const warn = {
  permission: P.ModerateMembers,
  data: new SlashCommandBuilder().setName('warn').setDescription('Warn a member by DM and record it')
    .addUserOption(o => o.setName('target').setDescription('The member to warn').setRequired(true))
    .addStringOption(o => o.setName('reason').setDescription('Reason for the warning').setMaxLength(512))
    .addIntegerOption(o => o.setName('points').setDescription('How serious it is (1-10, default 1)').setMinValue(1).setMaxValue(10)),
  async execute(interaction) {
    await interaction.deferReply();
    const { guild, user: moderator } = interaction;
    const user = interaction.options.getUser('target', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const points = interaction.options.getInteger('points') ?? 1;
    const actor = await guild.members.fetch(moderator.id);
    const target = await fetchMember(guild, user.id);
    if (!target) return interaction.editReply('That person is not in this server.');
    if ([moderator.id, interaction.client.user.id].includes(user.id)) return interaction.editReply('You cannot warn yourself or me.');
    // Admins can warn anyone, but that must not let them punish people they could not moderate directly.
    const outranks = canModerate(actor, target, guild.ownerId, interaction.client.user.id);
    if (!outranks && !isAdmin(actor)) return interaction.editReply(CANNOT_MODERATE);
    const skips = action => !outranks || (action.action === 'ban' && (isAdmin(actor) || isAdmin(target)));

    const { before, after } = store.addWarning(guild.id, user.id, moderator.id, reason, points);
    let note = '';
    // DM before any automatic kick or ban, while the bot still shares a server with them.
    try {
      await target.send({ embeds: [new EmbedBuilder().setTitle('⚠️ You have been warned').setColor(0xffa500).setTimestamp().addFields(
        { name: 'Server', value: guild.name }, { name: 'Reason', value: reason }, { name: 'Points', value: `${points} (${after} in total)` })] });
    } catch (err) {
      console.warn(`Failed to DM ${user.tag}:`, err.message);
      note = ' I could not DM them.';
    }
    const entry = await logAction(guild, 'warn', user, moderator, reason, { points });
    const lines = [`⚠️ ${user.tag} has been warned: ${reason}\n${plural(points)}, ${after} in total${caseLabel(entry)}.${note}`];
    const actions = getActions(guild.id);
    const skipped = crossed(actions.filter(skips), before, after);
    if (skipped) lines.push(`They reached ${describe(skipped)}. I skipped that because an admin is involved.`);
    const action = crossed(actions.filter(a => !skips(a)), before, after);
    if (action) lines.push(await runAction(guild, target, moderator, action));
    await interaction.editReply(quiet(lines.join('\n')));
  }
};

function listEmbed(user, warnings, result, showModerator) {
  const total = warnings.reduce((sum, w) => sum + w.points, 0);
  return new EmbedBuilder().setTitle(`Warnings for ${user.tag}`).setColor(0xffcc00)
    .setDescription(warnings.length ? `${warnings.length} warning(s), ${plural(total)}` : 'No warnings.')
    .setFooter({ text: `Page ${result.page}/${result.pages}` })
    .addFields(result.items.map(w => ({ name: `#${w.id}, ${plural(w.points)}, ${String(w.timestamp).slice(0, 10)}`,
      value: `Reason: ${String(w.reason).slice(0, 800)}${showModerator ? `\nModerator: <@${w.moderator}>` : ''}` })));
}
const pageOption = o => o.setName('page').setDescription('Page number').setMinValue(1);
const targetOption = o => o.setName('target').setDescription('User').setRequired(true);

const warnings = {
  permission: P.ModerateMembers,
  data: new SlashCommandBuilder().setName('warnings').setDescription('View or remove warnings')
    .addSubcommand(s => s.setName('list').setDescription('Show warnings for a user').addUserOption(targetOption).addIntegerOption(pageOption))
    .addSubcommand(s => s.setName('remove').setDescription('Remove one warning').addUserOption(targetOption)
      .addIntegerOption(o => o.setName('number').setDescription('Warning number from /warnings list').setRequired(true).setMinValue(1)))
    .addSubcommand(s => s.setName('clear').setDescription('Remove every warning for a user').addUserOption(targetOption)),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, guildId } = interaction;
    const target = interaction.options.getUser('target', true);
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const all = store.getWarnings(guildId, target.id);
      const result = paginate(all, interaction.options.getInteger('page') ?? 1, 5);
      return interaction.editReply(result ? { embeds: [listEmbed(target, all, result, true)], allowedMentions: { parse: [] } } : 'That page does not exist.');
    }
    if (target.id === interaction.user.id && target.id !== guild.ownerId) return interaction.editReply('Ask another moderator to remove your own warnings.');
    if (sub === 'clear') {
      if (!store.clearWarnings(guildId, target.id)) return interaction.editReply(quiet(`${target.tag} has no warnings.`));
      const entry = await logAction(guild, 'clear warnings', target, interaction.user, 'All warnings removed');
      return interaction.editReply(quiet(`🧹 Cleared all warnings for ${target.tag}${caseLabel(entry)}.`));
    }
    const number = interaction.options.getInteger('number', true);
    const removed = store.removeWarning(guildId, target.id, number);
    if (!removed) return interaction.editReply(quiet(`${target.tag} has no warning #${number}.`));
    const entry = await logAction(guild, 'remove warning', target, interaction.user, `Removed warning #${number}: ${removed.reason}`.slice(0, 512));
    return interaction.editReply(quiet(`Removed warning #${number} (${removed.reason})${caseLabel(entry)}.`));
  }
};

const mywarnings = {
  data: new SlashCommandBuilder().setName('mywarnings').setDescription('See your own warnings (only you can see the reply)').addIntegerOption(pageOption),
  async execute(interaction) {
    const all = store.getWarnings(interaction.guildId, interaction.user.id);
    const result = paginate(all, interaction.options.getInteger('page') ?? 1, 5);
    await interaction.reply({ flags: MessageFlags.Ephemeral, ...(result ? { embeds: [listEmbed(interaction.user, all, result, false)] } : { content: 'That page does not exist.' }) });
  }
};

module.exports = {
  name: 'warnings', description: 'Warnings with points and optional automatic actions.', enabledByDefault: true,
  commands: [warn, warnings, mywarnings, warnactions], events: [],
  beforeLogin() { if (store.importOldFile()) console.log('[Warnings] Copied existing warnings into the data folder.'); }
};
