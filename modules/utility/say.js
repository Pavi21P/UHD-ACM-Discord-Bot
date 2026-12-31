const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
module.exports = {
  data: new SlashCommandBuilder().setName('say').setDescription('Send a message through the bot')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(o => o.setName('message').setDescription('Message').setRequired(true).setMaxLength(2000))
    .addChannelOption(o => o.setName('in').setDescription('Channel to send in (defaults to this channel)').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addAttachmentOption(o => o.setName('image').setDescription('Optional image to attach to the message')),
  async execute(interaction) {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) return interaction.reply({ content: 'You need Manage Messages permission.', flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = interaction.options.getChannel('in') || interaction.channel;
    if (!channel?.isTextBased() || !channel.isSendable() || channel.guildId !== interaction.guildId) return interaction.editReply('Choose a sendable channel in this server.');
    const image = interaction.options.getAttachment('image');
    if (image && !(image.contentType ? image.contentType.startsWith('image/') : /\.(png|jpe?g|gif|webp|avif|bmp|tiff?)$/i.test(image.name || ''))) {
      return interaction.editReply('Please attach an image file, such as PNG, JPG, GIF, or WebP.');
    }
    const actor = await interaction.guild.members.fetch(interaction.user.id);
    const me = await interaction.guild.members.fetchMe();
    const required = [PermissionFlagsBits.ViewChannel, channel.isThread() ? PermissionFlagsBits.SendMessagesInThreads : PermissionFlagsBits.SendMessages];
    if (!actor.permissions.has(PermissionFlagsBits.ManageMessages) || !channel.permissionsFor(actor)?.has(required) || !channel.permissionsFor(me)?.has(required)) return interaction.editReply('Both you and the bot must be allowed to view and send messages in that channel.');
    if (image && (!channel.permissionsFor(actor)?.has(PermissionFlagsBits.AttachFiles) || !channel.permissionsFor(me)?.has(PermissionFlagsBits.AttachFiles))) {
      return interaction.editReply('Both you and the bot need Attach Files permission in that channel to send an image.');
    }
    const content = interaction.options.getString('message', true);
    const mentionsEveryone = /@(everyone|here)\b/.test(content);
    if (mentionsEveryone && (!channel.permissionsFor(actor)?.has(PermissionFlagsBits.MentionEveryone) || !channel.permissionsFor(me)?.has(PermissionFlagsBits.MentionEveryone))) {
      return interaction.editReply('Both you and the bot need Mention @everyone, @here, and All Roles permission in that channel to send this ping.');
    }
    const payload = { content, allowedMentions: { parse: ['users', 'everyone'] } };
    if (image) payload.files = [{ attachment: image.url, name: image.name || 'image' }];
    await channel.send(payload);
    await interaction.editReply('Sent!');
  }
};
