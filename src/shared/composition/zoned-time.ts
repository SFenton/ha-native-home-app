import { daysFromCivil, isCalendarDate, type Clock, type WallTime } from './pipeline/dates';

export const calendarTokens = ['YYYY', 'YY', 'MMMM', 'MMM', 'MM', 'M', 'DD', 'D', 'dddd', 'ddd', 'HH', 'H', 'hh', 'h', 'mm', 'm', 'ss', 's', 'A', 'a'] as const;
const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const formatters = new Map<string, Intl.DateTimeFormat>();
export function formatter(zone: string): Intl.DateTimeFormat {
  let found = formatters.get(zone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    formatters.set(zone, found);
  }
  return found;
}
export function validZone(zone: string): boolean { try { formatter(zone); return true; } catch { return false; } }
export function offset(zone: string, epoch: number): number {
  const parts = Object.fromEntries(formatter(zone).formatToParts(epoch * 1000).map(part => [part.type, part.value]));
  const wall = daysFromCivil(Number(parts.year), Number(parts.month), Number(parts.day)) * 86400 + Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
  return Math.floor((wall - Math.floor(epoch)) / 60);
}
export function civilFromDays(days: number): [number, number, number] {
  const z = days + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365), y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153), d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  return [y + (mp <= 9 ? 0 : 1), mp + (mp < 10 ? 3 : -9), d];
}
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
export function civilText(days: number): string | undefined {
  const [y,m,d] = civilFromDays(days);
  return isCalendarDate(y,m,d) ? `${pad(y,4)}-${pad(m)}-${pad(d)}` : undefined;
}
export function wallAt(epoch: number, zone: string): WallTime {
  const whole = epoch + offset(zone, epoch) * 60;
  return { days: Math.floor(whole / 86400), seconds: whole - Math.floor(whole / 86400) * 86400 };
}
/** The same instant on another IANA zone; `now` always uses its supplied offset, including a repeated hour. */
export function clockInZone(clock: Clock, zone: string): Clock | undefined {
  if (!validZone(zone)) return;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(clock.now);
  if (!match || !isCalendarDate(+match[1], +match[2], +match[3]) || +match[4] > 23 || +match[5] > 59 || +match[6] > 59) return;
  const epoch = daysFromCivil(+match[1], +match[2], +match[3]) * 86400 + +match[4] * 3600 + +match[5] * 60 + +match[6] - clock.utcOffsetMinutes * 60;
  const wall = wallAt(epoch, zone), date = civilText(wall.days);
  if (!date) return;
  return { now: `${date}T${pad(Math.floor(wall.seconds / 3600))}:${pad(Math.floor(wall.seconds / 60) % 60)}:${pad(wall.seconds % 60)}`, utcOffsetMinutes: offset(zone, epoch), timeZone: zone };
}
export function resolve(wall: number, zone: string, preferred?: number): number {
  const before = offset(zone, wall - 86400), after = offset(zone, wall + 86400);
  const valid = [...new Set([before, after])].filter(value => offset(zone, wall - value * 60) === value);
  return wall - (valid.length ? preferred !== undefined && valid.includes(preferred) ? preferred : Math.max(...valid) : before) * 60;
}
export function offsetText(minutes: number): string {
  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}
export function localDate(text: string, clock: Clock): { wall: WallTime; offset?: number; dateOnly: boolean } | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(text);
  if (!match || !isCalendarDate(+match[1], +match[2], +match[3])) return;
  const hour = +(match[4] ?? 0), minute = +(match[5] ?? 0), second = +(match[6] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) return;
  const days = daysFromCivil(+match[1], +match[2], +match[3]), wall = days * 86400 + hour * 3600 + minute * 60 + second;
  const zone = match[7];
  if (zone) {
    const own = zone === 'Z' ? 0 : (zone[0] === '-' ? -1 : 1) * (+zone.slice(1,3) * 60 + +zone.slice(4,6));
    if (Math.abs(own) >= 1440 || (+zone.slice(4,6) > 59 && zone !== 'Z')) return;
    return { wall: wallAt(wall - own * 60, clock.timeZone), offset: own, dateOnly: false };
  }
  return { wall: { days, seconds: hour * 3600 + minute * 60 + second }, dateOnly: match[4] === undefined };
}
export function resolved(text: string, clock: Clock): number | undefined {
  const found = localDate(text, clock);
  if (!found) return;
  if (found.dateOnly) return resolve(found.wall.days * 86400, clock.timeZone);
  const match = /(Z|[+-]\d{2}:\d{2})$/.exec(text);
  if (match) {
    const raw = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(text)!;
    const wall = daysFromCivil(+raw[1], +raw[2], +raw[3]) * 86400 + +raw[4] * 3600 + +raw[5] * 60 + +(raw[6] ?? 0);
    const own = match[1] === 'Z' ? 0 : (match[1][0] === '-' ? -1 : 1) * (+match[1].slice(1,3) * 60 + +match[1].slice(4,6));
    return wall - own * 60;
  }
  return resolve(found.wall.days * 86400 + found.wall.seconds, clock.timeZone, clock.utcOffsetMinutes);
}
export function zonedText(wall: WallTime, zone: string, preferred?: number): string | undefined {
  const date = civilText(wall.days);
  if (!date) return;
  const instant = resolve(wall.days * 86400 + wall.seconds, zone, preferred);
  const local = wallAt(instant, zone), actual = civilText(local.days);
  if (!actual) return;
  return `${actual}T${pad(Math.floor(local.seconds / 3600))}:${pad(Math.floor(local.seconds / 60) % 60)}:${pad(local.seconds % 60)}${offsetText(offset(zone, instant))}`;
}
export function addDays(text: string, days: number, clock: Clock): string | undefined {
  if (!Number.isInteger(days) || Math.abs(days) > 36600) return;
  const found = localDate(text, clock);
  if (!found) return;
  const wall = { days: found.wall.days + days, seconds: found.wall.seconds };
  return found.dateOnly ? civilText(wall.days) : zonedText(wall, clock.timeZone, found.offset);
}
export function parseTime(text: string, on: string | undefined, clock: Clock): string | undefined {
  const match = /^(?:(\d{1,2}):(\d{2})(?::(\d{2}))? ?(AM|PM)|(\d{1,2}):(\d{2})(?::(\d{2}))?)$/i.exec(text.replace(/^[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$/g, ''));
  if (!match) return;
  let hour = +(match[1] ?? match[5]), minute = +(match[2] ?? match[6]), second = +(match[3] ?? match[7] ?? 0);
  if (match[4]) { if (hour < 1 || hour > 12) return; hour = hour % 12 + (match[4].toUpperCase() === 'PM' ? 12 : 0); }
  if (hour > 23 || minute > 59 || second > 59) return;
  const date = localDate(on ?? clock.now, clock);
  return date ? zonedText({ days: date.wall.days, seconds: hour * 3600 + minute * 60 + second }, clock.timeZone) : undefined;
}
export function formatPattern(pattern: string, date: string, clock: Clock): string | undefined {
  const found = localDate(date, clock);
  if (!found) return;
  const civil = civilFromDays(found.wall.days);
  const hour = Math.floor(found.wall.seconds / 3600), minute = Math.floor(found.wall.seconds / 60) % 60, second = found.wall.seconds % 60;
  const tokens: Record<string,string> = { YYYY: pad(civil[0],4), YY: pad(civil[0] % 100), MMMM: months[civil[1]-1], MMM: months[civil[1]-1].slice(0,3), MM: pad(civil[1]), M: String(civil[1]), DD: pad(civil[2]), D: String(civil[2]), dddd: weekdays[((found.wall.days + 4) % 7 + 7) % 7], ddd: weekdays[((found.wall.days + 4) % 7 + 7) % 7].slice(0,3), HH: pad(hour), H: String(hour), hh: pad(hour % 12 || 12), h: String(hour % 12 || 12), mm: pad(minute), m: String(minute), ss: pad(second), s: String(second), A: hour < 12 ? 'AM' : 'PM', a: hour < 12 ? 'am' : 'pm' };
  return tokensFor(pattern)?.map(token => token.literal ? token.text : tokens[token.text] ?? token.text).join('');
}
export function tokensFor(pattern: string): { text: string; literal: boolean }[] | undefined {
  const result: { text: string; literal: boolean }[] = [];
  for (let index = 0; index < pattern.length;) {
    if (pattern[index] === "'") {
      index++; let text = '';
      while (index < pattern.length) {
        if (pattern.charCodeAt(index) < 32) return;
        if (pattern[index] === "'") {
          if (pattern[index + 1] === "'") { text += "'"; index += 2; continue; }
          break;
        }
        text += pattern[index++];
      }
      if (index === pattern.length) return;
      result.push({ text, literal: true }); index++; continue;
    }
    const token = calendarTokens.find(token => pattern.startsWith(token, index));
    if (token) { result.push({ text: token, literal: false }); index += token.length; continue; }
    if (/[ \-/:.,()|·]/.test(pattern[index])) { result.push({ text: pattern[index++], literal: true }); continue; }
    return;
  }
  return result;
}
export const weekday = (days: number): number => ((days + 3) % 7 + 7) % 7 + 1;
