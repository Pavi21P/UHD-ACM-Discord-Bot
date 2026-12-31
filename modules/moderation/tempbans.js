const { Events, RESTJSONErrorCodes } = require('discord.js');
const { dataFile } = require('../../core/paths');
const { createStore, isObject } = require('../../core/store');
const { every } = require('../../core/every');
const { logAction } = require('../../core/cases');
const RETRY_MS = 10 * 60000;

function createTempbanStore(file = dataFile('tempbans.json')) {
  const store = createStore(file, () => ({ version: 1, bans: [] }), value => isObject(value) && Array.isArray(value.bans));
  const same = (guildId, userId) => ban => ban.guildId === guildId && ban.userId === userId;
  return {
    list: () => structuredClone(store.read().bans),
    set(guildId, userId, until) {
      store.update(data => { data.bans = [...data.bans.filter(ban => !same(guildId, userId)(ban)), { guildId, userId, until }]; });
    },
    /** Pass `until` to remove the ban only if it has not been changed since it was read. */
    remove(guildId, userId, until) {
      const matches = ban => same(guildId, userId)(ban) && (until === undefined || ban.until === until);
      if (store.read().bans.some(matches)) store.update(data => { data.bans = data.bans.filter(ban => !matches(ban)); });
    }
  };
}
const store = createTempbanStore();

const retryAt = new Map();
async function releaseExpired(client, bans = store, now = Date.now()) {
  for (const { guildId, userId, until } of bans.list()) {
    const key = guildId + ':' + userId;
    const guild = client.guilds.cache.get(guildId);
    if (until > now || !guild || retryAt.get(key) > now) continue;
    let released = true;
    try { await guild.members.unban(userId, 'Temporary ban ended'); }
    catch (error) {
      if (error.code !== RESTJSONErrorCodes.UnknownBan) {
        console.error(`[Temporary bans] Could not unban ${userId} in ${guild.name}; trying again later:`, error.message);
        retryAt.set(key, now + RETRY_MS);
        continue;
      }
      released = false; // Someone already unbanned them.
    }
    retryAt.delete(key);
    bans.remove(guildId, userId, until);
    if (released) {
      const user = await client.users.fetch(userId).catch(() => ({ id: userId, tag: 'Unknown user' }));
      await logAction(guild, 'unban', user, client.user, 'Temporary ban ended');
    }
  }
}

/** Runs even where the module is off: a ban that was promised to end should end. */
function start(client) {
  // If someone is unbanned by hand, forget the timer, or it could undo a later permanent ban.
  const forget = ban => { try { store.remove(ban.guild.id, ban.user.id); } catch (error) { console.error('[Temporary bans]', error); } };
  client.on(Events.GuildBanRemove, forget);
  const stop = every(60000, 'Temporary bans', () => releaseExpired(client));
  return () => { stop(); client.off(Events.GuildBanRemove, forget); };
}
module.exports = { ...store, createTempbanStore, releaseExpired, start };
