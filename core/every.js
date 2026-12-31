/** Runs fn now and then every `ms`, never overlapping itself. Returns a function that stops it. */
function every(ms, name, fn) {
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try { await fn(); }
    catch (error) { console.error(`[${name}]`, error); }
    finally { running = false; }
  }
  void tick();
  const timer = setInterval(tick, ms);
  return () => clearInterval(timer);
}
module.exports = { every };
