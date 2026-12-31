const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');

const gifs = [
  'https://nekos.best/api/v2/handshake/1a0e87f1-f975-4859-a537-cb94c9b9ebcb.gif', // Fullmetal Alchemist
  'https://nekos.best/api/v2/handshake/ff6bf8e2-a566-4683-b2d3-a8aeeed218d2.gif', // Nichijou
  'https://nekos.best/api/v2/handshake/a66a2f58-f141-49c2-a0d7-d879125ad65e.gif' // Persona Q
];

module.exports = {
  data: new SlashCommandBuilder().setName('handshake').setDescription('Shake hands with someone')
    .addUserOption(o => o.setName('user').setDescription('Who to shake hands with. They will be pinged')),
  async execute(interaction) {
    const gif = gifs[Math.floor(Math.random() * gifs.length)];
    const embeds = [new EmbedBuilder().setTitle('🤝').setImage(gif).setColor(0xffaec9)];
    const from = interaction.user.id;
    const to = interaction.options.getUser('user')?.id;
    if (!to) return interaction.reply({ embeds });
    // Mentions only ping from the message text, not from inside an embed.
    await interaction.reply({ content: `<@${from}> handshaked <@${to}>`, embeds, allowedMentions: { users: [...new Set([from, to])] } });
  }
};
