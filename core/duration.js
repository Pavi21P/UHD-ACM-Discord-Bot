const UNITS = [['week', 604800000], ['day', 86400000], ['hour', 3600000], ['minute', 60000]];
const PART = /(\d{1,6})\s*(weeks?|w|days?|d|hours?|hrs?|h|minutes?|mins?|m)\s*/gi;

/** "45m", "1h30m", "3 days", or a plain number of minutes. Returns milliseconds, or null if it is not a duration. */
function parseDuration(text) {
  const input = String(text ?? '').trim();
  let total = 0;
  if (/^\d{1,8}$/.test(input)) total = Number(input) * 60000;
  else {
    if (input.replace(PART, '') !== '') return null;
    for (const [, amount, unit] of input.matchAll(PART)) total += Number(amount) * UNITS.find(([name]) => name[0] === unit[0].toLowerCase())[1];
  }
  return total > 0 ? total : null;
}

function formatDuration(ms) {
  const parts = [];
  for (const [name, size] of UNITS) {
    const count = Math.floor(ms / size);
    if (count) parts.push(`${count} ${name}${count === 1 ? '' : 's'}`);
    ms -= count * size;
  }
  return parts.join(' ') || 'less than a minute';
}
const DURATION_HINT = 'Use a duration such as 45m, 2h, 1h30m or 3d.';
module.exports = { parseDuration, formatDuration, DURATION_HINT };
