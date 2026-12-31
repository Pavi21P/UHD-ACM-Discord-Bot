const { PermissionFlagsBits: P } = require('discord.js');

/** Explains why the bot cannot post in a channel, or returns null when it can. */
function postingProblem(channel, me) {
  const allowed = channel.permissionsFor(me);
  const missing = [[P.ViewChannel, 'View Channel'], [P.SendMessages, 'Send Messages'], [P.EmbedLinks, 'Embed Links']].filter(([flag]) => !allowed?.has(flag)).map(([, name]) => name);
  return missing.length ? `I need ${missing.join(', ')} in that channel first.` : null;
}
const isPublic = channel => Boolean(channel.permissionsFor(channel.guild.roles.everyone)?.has(P.ViewChannel));
module.exports = { postingProblem, isPublic };
