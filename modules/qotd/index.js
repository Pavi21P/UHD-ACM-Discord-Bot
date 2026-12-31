const { getConfig } = require('./config');
module.exports = {
  name: 'qotd', description: 'Members submit questions; one is posted each day.', enabledByDefault: true,
  commands: [require('./command')], events: [],
  start: require('./scheduler').start,
  setupHint: guild => (getConfig(guild).channelId ? null : 'Next, choose where to post with `/settings qotd`.')
};
