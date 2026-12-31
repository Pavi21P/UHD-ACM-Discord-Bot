const { SlashCommandBuilder, PermissionFlagsBits: P, MessageFlags, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const settings = require('../../core/settings');
const { riskyPermissions } = require('../../core/permissions');
const MAX_ROLES = 25; // The most Discord allows in one menu.
const getIds = guildId => settings.get(guildId, 'selfroles', { roles: [] }).roles;

/** Why a role must not be self-assignable, or null. Checked again whenever someone picks roles, because roles change. */
function roleProblem(role) {
  if (role.id === role.guild.id) return 'Everyone already has that role.';
  if (role.managed) return 'That role is controlled by an app or by Discord.';
  const risky = riskyPermissions(role);
  if (risky.length) return `That role has moderation permissions (${risky.join(', ')}), so members cannot be allowed to take it.`;
  if (!role.editable) return 'I cannot give that role. I need Manage Roles, and my own role must be above it.';
  return null;
}
const available = guild => getIds(guild.id).map(id => guild.roles.cache.get(id)).filter(role => role && !roleProblem(role));

const roleOption = o => o.setName('role').setDescription('Role').setRequired(true);
const selfroles = {
  permission: P.ManageRoles,
  data: new SlashCommandBuilder().setName('selfroles').setDescription('Choose which roles members can give themselves')
    .addSubcommand(s => s.setName('add').setDescription('Let members pick a role').addRoleOption(roleOption))
    .addSubcommand(s => s.setName('remove').setDescription('Stop members picking a role').addRoleOption(roleOption))
    .addSubcommand(s => s.setName('list').setDescription('Show the roles members can pick')),
  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, guildId } = interaction;
    const ids = getIds(guildId);
    const sub = interaction.options.getSubcommand();
    if (sub === 'list') {
      const lines = ids.map(id => {
        const role = guild.roles.cache.get(id);
        const problem = role ? roleProblem(role) : 'Deleted.';
        return `• ${role ?? id}${problem ? ` ⚠️ Hidden from members: ${problem}` : ''}`;
      });
      return interaction.editReply({ content: (lines.join('\n') || 'No roles yet. Add one with `/selfroles add`.').slice(0, 2000), allowedMentions: { parse: [] } });
    }
    const role = interaction.options.getRole('role', true);
    if (sub === 'remove') {
      if (!ids.includes(role.id)) return interaction.editReply('Members cannot pick that role already.');
      settings.set(guildId, 'selfroles', { roles: ids.filter(id => id !== role.id) });
      return interaction.editReply({ content: `Members can no longer pick ${role}. People who have it keep it.`, allowedMentions: { parse: [] } });
    }
    const problem = roleProblem(role);
    if (problem) return interaction.editReply(problem);
    const actor = await guild.members.fetch(interaction.user.id);
    if (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(role) <= 0) return interaction.editReply('You can only add roles below your own highest role.');
    if (ids.includes(role.id)) return interaction.editReply('Members can already pick that role.');
    // Deleted roles do not count towards the limit.
    const kept = ids.filter(id => guild.roles.cache.has(id));
    if (kept.length >= MAX_ROLES) return interaction.editReply(`Members can choose from up to ${MAX_ROLES} roles.`);
    settings.set(guildId, 'selfroles', { roles: [...kept, role.id] });
    return interaction.editReply({ content: `Members can now pick ${role} with \`/roles\`.`, allowedMentions: { parse: [] } });
  }
};

const roles = {
  data: new SlashCommandBuilder().setName('roles').setDescription('Pick your own roles'),
  async execute(interaction) {
    const choices = available(interaction.guild);
    if (!choices.length) return interaction.reply({ content: 'There are no roles to pick yet.', flags: MessageFlags.Ephemeral });
    const member = await interaction.guild.members.fetch(interaction.user.id);
    const menu = new StringSelectMenuBuilder().setCustomId('selfroles:pick').setPlaceholder('Choose your roles').setMinValues(0).setMaxValues(choices.length)
      .addOptions(choices.map(role => ({ label: role.name.slice(0, 100), value: role.id, default: member.roles.cache.has(role.id) })));
    await interaction.reply({ content: 'Select the roles you want. Unselect one to remove it.', components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral });
  }
};

async function component(interaction) {
  if (interaction.customId !== 'selfroles:pick') return;
  await interaction.deferUpdate();
  const { guild } = interaction;
  const offered = new Set(interaction.component.options.map(o => o.value));
  const wanted = new Set(interaction.values);
  const member = await guild.members.fetch(interaction.user.id);
  // Only roles that were in this menu and are still allowed can change.
  const roles = available(guild).filter(role => offered.has(role.id));
  const add = roles.filter(role => wanted.has(role.id) && !member.roles.cache.has(role.id));
  const remove = roles.filter(role => !wanted.has(role.id) && member.roles.cache.has(role.id));
  if (add.length) await member.roles.add(add, 'Self-assigned');
  if (remove.length) await member.roles.remove(remove, 'Self-assigned');
  const names = list => list.map(role => role.name).join(', ');
  const parts = [add.length && `Added: ${names(add)}.`, remove.length && `Removed: ${names(remove)}.`].filter(Boolean);
  const skipped = interaction.values.length - roles.filter(role => wanted.has(role.id)).length;
  if (skipped) parts.push('Some roles are no longer available.');
  await interaction.editReply({ content: parts.join('\n') || 'Nothing changed.', components: [], allowedMentions: { parse: [] } });
}

module.exports = {
  name: 'selfroles', description: 'Members pick their own roles from a list officers choose.', enabledByDefault: false,
  commands: [selfroles, roles], events: [], component,
  setupHint: () => 'Next, choose the roles with `/selfroles add`.'
};
