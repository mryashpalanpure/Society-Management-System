const DAY_MS = 24 * 60 * 60 * 1000;

/** 'YYYY-MM' -> [start, endExclusive) in UTC. Returns null for invalid input. */
function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) return null;
  const [y, m] = month.split('-').map(Number);
  return { start: new Date(Date.UTC(y, m - 1, 1)), end: new Date(Date.UTC(y, m, 1)) };
}

const currentMonth = (now = new Date()) => now.toISOString().slice(0, 7);
const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);
const daysBetween = (a, b) => Math.floor((b.getTime() - a.getTime()) / DAY_MS);

module.exports = { monthRange, currentMonth, addDays, daysBetween, DAY_MS };
