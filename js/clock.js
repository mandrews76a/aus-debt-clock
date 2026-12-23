// Clock engine: straight-line interpolation between two official figures.
// Pure functions only, so they run unchanged in the browser and in Node tests.

/** Parse an ISO-8601 timestamp that MUST carry an explicit offset (e.g. +10:00). */
export function parseOffsetTime(iso) {
  if (typeof iso !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/.test(iso)) {
    throw new Error(`Timestamp needs an explicit time-zone offset: ${iso}`);
  }
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Invalid timestamp: ${iso}`);
  return ms;
}

/**
 * Interpolate between a start point and an end point.
 * start/end: { value: number, time: ISO string with offset }
 * Returns { value, ratePerSecond, status } where status is
 *   'running'  – between the two dates
 *   'stale'    – the end date has passed; value is held at the end figure
 *   'early'    – before the start date (clock held at the start figure)
 */
export function interpolate(start, end, nowMs) {
  const t0 = parseOffsetTime(start.time);
  const t1 = parseOffsetTime(end.time);
  if (!(t1 > t0)) throw new Error('End time must be after start time');
  const ratePerSecond = (end.value - start.value) / ((t1 - t0) / 1000);
  if (nowMs >= t1) return { value: end.value, ratePerSecond, status: 'stale' };
  if (nowMs <= t0) return { value: start.value, ratePerSecond, status: 'early' };
  return { value: start.value + ratePerSecond * ((nowMs - t0) / 1000), ratePerSecond, status: 'running' };
}

/** Build a clock from a clock definition in data/federal.json. */
export function clockFromFigures(def, figures) {
  const from = figures[def.from];
  const to = figures[def.to];
  if (!from || !to || from.value == null || to.value == null) return null;
  return {
    start: { value: from.value, time: from.asAtTime },
    end: { value: to.value, time: to.asAtTime },
  };
}
