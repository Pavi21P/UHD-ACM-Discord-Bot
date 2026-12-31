const fs = require('node:fs');
const path = require('node:path');
const { root, dataFile } = require('../../core/paths');
const { createStore, isObject } = require('../../core/store');

function createWarningStore(file = dataFile('warnings.json'), legacyGuildId = process.env.LEGACY_WARNINGS_GUILD_ID || process.env.GUILD_ID) {
  function upgrade(raw) {
    // The first format had no servers. Those records wait in `legacy` until a server is configured for them.
    const data = raw.version === 2 ? raw : { version: 2, guilds: {}, legacy: raw };
    if (legacyGuildId && Object.keys(data.legacy || {}).length) {
      const destination = data.guilds[legacyGuildId] ||= {};
      for (const [id, records] of Object.entries(data.legacy)) destination[id] = [...(destination[id] || []), ...records];
      data.legacy = {};
    }
    // Older warnings have no number or points.
    for (const users of Object.values(data.guilds)) for (const records of Object.values(users)) for (const record of records) {
      record.id ??= nextId(records);
      record.points ??= 1;
    }
    return data;
  }
  const nextId = records => Math.max(0, ...records.map(r => r.id ?? 0)) + 1;
  const total = records => records.reduce((sum, r) => sum + r.points, 0);
  const store = createStore(file, () => ({ version: 2, guilds: {}, legacy: {} }), isObject, upgrade);
  const records = (guildId, userId) => {
    if (!guildId) throw new Error('A guild ID is required for warnings');
    return store.read().guilds[guildId]?.[userId] ?? [];
  };
  return {
    /** Returns { warning, before, after }, where before and after are the member's point totals. */
    addWarning(guildId, userId, moderatorId, reason, points = 1) {
      const existing = records(guildId, userId);
      const warning = { id: nextId(existing), points, reason, moderator: moderatorId, timestamp: new Date().toISOString() };
      const before = total(existing);
      store.update(data => { ((data.guilds[guildId] ||= {})[userId] ||= []).push(warning); });
      return { warning, before, after: before + points };
    },
    getWarnings: (guildId, userId) => structuredClone(records(guildId, userId)),
    removeWarning(guildId, userId, id) {
      const warning = records(guildId, userId).find(r => r.id === id);
      if (!warning) return null;
      store.update(({ guilds: { [guildId]: users } }) => {
        users[userId] = users[userId].filter(r => r.id !== id);
        if (!users[userId].length) delete users[userId];
      });
      return { ...warning };
    },
    clearWarnings(guildId, userId) {
      if (!records(guildId, userId).length) return false;
      store.update(data => { delete data.guilds[guildId][userId]; });
      return true;
    }
  };
}

/** Before modules, warnings lived inside the commands folder. Copy them once; the original is left as a backup. */
function importOldFile(file = dataFile('warnings.json'), oldFile = path.join(root, 'commands', 'json-logs', 'warnings.json')) {
  if (fs.existsSync(file) || !fs.existsSync(oldFile)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(oldFile, file, fs.constants.COPYFILE_EXCL);
  return true;
}
module.exports = { ...createWarningStore(), createWarningStore, importOldFile };
