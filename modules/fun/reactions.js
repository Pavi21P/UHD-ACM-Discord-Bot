const path = require('node:path');
const { Events } = require('discord.js');
const { root } = require('../../core/paths');
const REPLIES = {
  '🍅': { count: 3, payload: { content: '🍅 Tomato! https://ibb.co/RpRQ5xCM' } },
  true: { count: 5, payload: { files: [path.join(root, 'images', 'truth nuke.png')] } }
};
// Messages already answered. Bounded for long-running hosts; resets on restart.
const answered = new Set();

module.exports = {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    const emoji = reaction.emoji.name;
    if (user.bot || !Object.hasOwn(REPLIES, emoji)) return;
    if (reaction.partial) await reaction.fetch();
    const { count, payload } = REPLIES[emoji];
    const key = reaction.message.id + ':' + emoji;
    if (reaction.count < count || answered.has(key)) return;
    answered.add(key);
    if (answered.size > 10000) answered.delete(answered.values().next().value);
    try {
      if (reaction.message.partial) await reaction.message.fetch();
      await reaction.message.reply(payload);
    } catch (error) { answered.delete(key); throw error; }
  }
};
