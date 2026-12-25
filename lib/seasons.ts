/** Seasonal windows use Lagos calendar dates. End dates are inclusive. */
export const SEASONS = {
  snow: { start: '12-01', end: '01-06' },
  newYear: { start: '01-01', end: '01-03' },
} as const;

export function lagosDateParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return { year: get('year'), month: get('month'), day: get('day'), date: `${get('month')}-${get('day')}` };
}

export function inSeason(date: string, start: string, end: string) {
  return start <= end ? date >= start && date <= end : date >= start || date <= end;
}
