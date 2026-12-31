const { dataFile } = require('./paths');
const { createGuildStore } = require('./store');

// Per-server settings, grouped by section (usually the module name).
function createSettings(file = dataFile('settings.json')) {
  const store = createGuildStore(file);
  return {
    get(guildId, section, defaults = {}) {
      return structuredClone({ ...defaults, ...store.read().guilds[guildId]?.[section] });
    },
    set(guildId, section, patch) {
      store.update(data => {
        const guild = data.guilds[guildId] ||= {};
        guild[section] = { ...guild[section], ...patch };
      });
    }
  };
}
module.exports = { ...createSettings(), createSettings };
