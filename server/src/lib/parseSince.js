// "since" is the last ball a fan has seen. Missing means none. Returns null if invalid.
export function parseSince(value) {
  if (value === undefined || value === null || value === '') return 0;
  if (!/^\d+$/.test(value)) return null;
  const since = Number(value);
  return Number.isSafeInteger(since) ? since : null;
}
