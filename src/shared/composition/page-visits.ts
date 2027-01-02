export type PageVisits = Readonly<Record<string, string>>;
const SECOND = 1000;
export function recordPageVisit(visits: PageVisits, pageId: string, now: Date | number = Date.now()): PageVisits {
  const time = typeof now === 'number' ? now : now.getTime();
  const whole = Math.floor(time / SECOND) * SECOND;
  const maximum = Math.max(-Infinity, ...Object.values(visits).map(value => Date.parse(value)).filter(Number.isFinite));
  const next = Math.max(whole, maximum + SECOND);
  const entries = Object.entries(visits).filter(([id]) => id !== pageId);
  entries.push([pageId, new Date(next).toISOString()]);
  return Object.fromEntries(entries.sort((a, b) => a[1].localeCompare(b[1])).slice(-256));
}
export function prunePageVisits(visits: PageVisits, validPageIds: readonly string[]): PageVisits {
  const valid = new Set(validPageIds);
  const next = Object.fromEntries(Object.entries(visits).filter(([id]) => valid.has(id)));
  return Object.keys(next).length === Object.keys(visits).length ? visits : next;
}
export const pageVisit = (visits: PageVisits, pageId: string): string | undefined => visits[pageId];
