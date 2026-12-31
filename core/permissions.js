const { PermissionFlagsBits: P, RESTJSONErrorCodes } = require('discord.js');

function canModerate(actor, target, ownerId, botId) {
  return Boolean(target) && target.id !== actor.id && target.id !== botId && target.id !== ownerId &&
    (actor.id === ownerId || actor.roles.highest.comparePositionTo(target.roles.highest) > 0);
}
const CANNOT_MODERATE = 'You cannot moderate yourself, the bot, the server owner, or a member with an equal or higher role.';

/** Returns null only when Discord says the user is not in the server. Any other failure is thrown,
 *  so an outage is never mistaken for "not a member" (which would skip the rank check). */
async function fetchMember(guild, userId) {
  try { return await guild.members.fetch(userId); }
  catch (error) {
    if (error.code === RESTJSONErrorCodes.UnknownMember) return null;
    throw error;
  }
}

// Roles with any of these must never be self-assignable.
const RISKY = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageMessages', 'ManageWebhooks', 'ManageNicknames',
  'ManageThreads', 'ManageEvents', 'ManageGuildExpressions', 'KickMembers', 'BanMembers', 'ModerateMembers', 'MentionEveryone', 'ViewAuditLog',
  'MoveMembers', 'MuteMembers', 'DeafenMembers', 'PinMessages', 'BypassSlowmode'];
const riskyPermissions = role => RISKY.filter(name => role.permissions.has(P[name], false));

module.exports = { canModerate, CANNOT_MODERATE, fetchMember, riskyPermissions };
