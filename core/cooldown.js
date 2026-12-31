function createCooldown(ms) {
  const last = new Map();
  return {
    /** Returns 0 and starts the cooldown, or the milliseconds left if it is still running. */
    hit(key, now = Date.now()) {
      const left = (last.get(key) ?? -Infinity) + ms - now;
      if (left > 0) return left;
      if (last.size >= 1000) for (const [k, at] of last) if (at + ms <= now) last.delete(k);
      last.set(key, now);
      return 0;
    },
    clear: key => last.delete(key)
  };
}
module.exports = { createCooldown };
