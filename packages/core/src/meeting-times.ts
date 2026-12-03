// A meeting's times (design/calls.md 3.2): its one time, or its repeat's days at its first time's
// hour on the clock of whoever made it, the same hour over a change of summer time. The server
// reminds by them; the app lists them, in Meetings, Tasks and the calendar.

const MINUTE = 60_000;
const DAY = 86_400_000;
const clocks = new Map<string, Intl.DateTimeFormat>();

/** The clock on the wall of a zone at an instant, written as if it were UTC. */
function wall(at: number, zone: string): number {
  let clock = clocks.get(zone);
  if (!clock) {
    clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    clocks.set(zone, clock);
  }
  const part = Object.fromEntries(clock.formatToParts(new Date(at)).map((each) => [each.type, Number(each.value)]));
  return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!);
}

/** The instant a zone's clock shows a time (written as UTC); in the hour a clock skips, the hour after. */
function instant(local: number, zone: string): number {
  const guess = local - (wall(local, zone) - local);
  return local - (wall(guess, zone) - guess);
}

/**
 * A meeting's times that are not over by `from` and start before `to`: every weekday is Monday to
 * Friday on its zone's clock; every week, its first time's weekday.
 */
export function meetingTimes(meeting: { startsAt: number | null; durationMin: number; repeat: 'weekdays' | 'weekly' | null; tz: string }, from: number, to: number, max = 400): number[] {
  const { startsAt: first, repeat, tz } = meeting;
  const length = meeting.durationMin * MINUTE;
  if (first === null) return [];
  if (!repeat) return first + length > from && first < to ? [first] : [];
  const local = wall(first, tz);
  const hour = ((local % DAY) + DAY) % DAY;
  const firstDay = local - hour;
  const step = repeat === 'weekly' ? 7 * DAY : DAY;
  // Straight to the days around `from`: a day before it, for a zone ahead of UTC.
  const near = wall(from - length, tz) - DAY;
  let day = near > firstDay ? firstDay + Math.floor((near - firstDay) / step) * step : firstDay;
  const out: number[] = [];
  for (let guard = 0; out.length < max && guard < 10_000; guard++, day += step) {
    const at = instant(day + hour, tz);
    if (at >= to) break;
    const weekday = new Date(day).getUTCDay();
    if (repeat === 'weekdays' && (weekday === 0 || weekday === 6)) continue;
    if (at + length > from && at >= first) out.push(at);
  }
  return out;
}
