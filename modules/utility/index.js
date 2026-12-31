module.exports = {
  name: 'utility', description: 'Post as the bot, and look up members, roles and the server.', enabledByDefault: true,
  commands: [require('./say'), require('./userinfo'), require('./serverinfo'), require('./roleinfo')], events: []
};
