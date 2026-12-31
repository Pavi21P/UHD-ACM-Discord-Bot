const { readJson, writeJson } = require('./jsonStore');

// One JSON file kept in memory. A change is saved to disk before it is remembered,
// so a failed write never leaves the bot believing something that was not saved.
// `upgrade` converts older file formats as they are read; the result is saved with the next change.
function createStore(file, empty, isValid, upgrade = value => value) {
  let cache;
  function read() {
    if (cache === undefined) {
      const value = readJson(file, empty());
      if (!isValid(value)) throw new Error(`${file} has unexpected contents; restore a valid backup.`);
      cache = upgrade(value);
    }
    return cache;
  }
  return {
    read,
    update(change) {
      const next = structuredClone(read());
      const result = change(next);
      writeJson(file, next);
      cache = next;
      return result;
    }
  };
}
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const createGuildStore = file => createStore(file, () => ({ version: 1, guilds: {} }), value => isObject(value) && isObject(value.guilds));
module.exports = { createStore, createGuildStore, isObject };
