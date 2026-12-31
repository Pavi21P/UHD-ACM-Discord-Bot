const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags } = require('discord.js');
const { logAction, caseLabel } = require('../../core/cases');
const { canModerate, CANNOT_MODERATE, fetchMember } = require('../../core/permissions');
const { parseDuration, formatDuration, DURATION_HINT } = require('../../core/duration');
const tempbans = require('./tempbans');

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;
const ACTIONS = {
  ban: { permission: P.BanMembers, done: 'banned', description: 'Ban someone, even if they already left', ban: true },
  tempban: { permission: P.BanMembers, done: 'banned', description: 'Ban someone and unban them automatically later', ban: true, maxMs: 365 * DAY, max: '365 days' },
  kick: { permission: P.KickMembers, done: 'kicked', description: 'Kick a server member' },
  mute: { permission: P.ModerateMembers, done: 'timed out', description: 'Time out a server member', maxMs: 28 * DAY, max: '28 days' },
  unmute: { permission: P.ModerateMembers, done: 'unmuted', description: 'Remove a timeout or the old Muted role' }
};
const say = content => ({ content, allowedMentions: { parse: [] } });

function createModerationCommand(action) {
  const { permission, done, description, maxMs, max, ban } = ACTIONS[action];
  const data = new SlashCommandBuilder().setName(action).setDescription(description)
    .addUserOption(o => o.setName('target').setDescription(ban ? 'Person to ban (you can paste a user ID)' : 'Member to moderate').setRequired(true));
  if (maxMs) data.addStringOption(o => o.setName('duration').setDescription(`Such as 45m, 2h or 3d (up to ${max})`).setRequired(true).setMaxLength(40));
  data.addStringOption(o => o.setName('reason').setDescription('Reason').setMaxLength(512));
  if (ban) data.addIntegerOption(o => o.setName('delete_days').setDescription('Also delete their messages from the last few days (0-7)').setMinValue(0).setMaxValue(7));

  return { data, permission, async execute(interaction) {
    if (!interaction.memberPermissions?.has(permission)) {
      return interaction.reply({ content: 'You do not have permission to use this command here.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply();
    const { guild } = interaction;
    const durationMs = maxMs ? parseDuration(interaction.options.getString('duration')) : null;
    if (maxMs && (!durationMs || durationMs > maxMs)) return interaction.editReply(`${DURATION_HINT} The longest is ${max}.`);

    const user = interaction.options.getUser('target', true);
    const actor = await guild.members.fetch(interaction.user.id);
    const target = await fetchMember(guild, user.id);
    if (!target && !ban) return interaction.editReply('That person is not in this server.');
    if (!actor.permissions.has(permission) || (target && !canModerate(actor, target, guild.ownerId, interaction.client.user.id))) {
      return interaction.editReply(CANNOT_MODERATE);
    }
    const reason = interaction.options.getString('reason') || 'No reason provided';
    let note = '';

    if (ban) {
      if (target ? !target.bannable : !interaction.appPermissions?.has(P.BanMembers)) return interaction.editReply('My permissions or role position prevent this action.');
      const days = interaction.options.getInteger('delete_days');
      const options = days ? { reason, deleteMessageSeconds: days * 86400 } : { reason };
      if (target) await target.ban(options);
      else await guild.members.ban(user.id, options);
      // The ban has happened. A permanent ban also cancels any earlier timer.
      try {
        if (action === 'tempban') tempbans.set(guild.id, user.id, Date.now() + durationMs);
        else tempbans.remove(guild.id, user.id);
      } catch (error) {
        console.error('Failed to save the temporary ban:', error);
        note = ' ⚠️ I could not save the end time, so check on this ban by hand with /unban.';
      }
    } else if (action === 'kick') {
      if (!target.kickable) return interaction.editReply('My permissions or role position prevent this action.');
      await target.kick(reason);
    } else if (action === 'mute') {
      if (!target.moderatable) return interaction.editReply('My permissions or role position prevent timing out this member.');
      await target.timeout(durationMs, reason);
    } else {
      const problem = await release(guild, target, reason);
      if (problem) return interaction.editReply(problem);
    }
    const entry = await logAction(guild, action, user, interaction.user, reason, durationMs ? { durationMs } : {});
    const length = durationMs ? ` for ${formatDuration(durationMs)}` : '';
    await interaction.editReply(say(`${user.tag} has been ${done}${length}${caseLabel(entry)}.${note}`));
  } };
}

/** Removes a timeout, and the Muted role used by older versions of this bot. Returns a problem to show, or null. */
async function release(guild, target, reason) {
  const legacyRole = target.roles.cache.find(role => role.name === 'Muted');
  const timedOut = target.isCommunicationDisabled();
  if (!timedOut && !legacyRole) return 'That member is not muted.';
  if (timedOut && !target.moderatable) return 'I cannot remove this timeout.';
  const me = await guild.members.fetchMe();
  if (legacyRole && (!target.manageable || !legacyRole.editable || !me.permissions.has(P.ManageRoles))) {
    return 'I need Manage Roles and a higher role to remove the old Muted role.';
  }
  if (legacyRole) await target.roles.remove(legacyRole, reason);
  if (timedOut) await target.timeout(null, reason);
  return null;
}

module.exports = { createModerationCommand };
