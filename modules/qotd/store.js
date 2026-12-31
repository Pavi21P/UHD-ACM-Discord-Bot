const { randomUUID } = require('node:crypto');
const { dataFile } = require('../../core/paths');
const { createStore } = require('../../core/store');

function createQotdStore(file = dataFile('qotdQueue.json')) {
  const isQueue = queue => Array.isArray(queue) && queue.every(q => q && typeof q.question === 'string');
  const store = createStore(file, () => [], isQueue, queue => queue.map(entry => ({ ...entry, id: entry.id || randomUUID() })));
  return {
    load: () => structuredClone(store.read()),
    add: entry => store.update(queue => { queue.push({ ...entry, id: randomUUID() }); }),
    remove: id => store.update(queue => {
      const index = queue.findIndex(q => q.id === id);
      if (index >= 0) queue.splice(index, 1);
      return index >= 0;
    })
  };
}
/** Questions from before servers were recorded belong to the configured GUILD_ID. */
function belongsTo(entry, guildId) {
  const home = entry.guildId ?? process.env.GUILD_ID;
  return !home || home === guildId;
}
module.exports = { ...createQotdStore(), createQotdStore, belongsTo };
