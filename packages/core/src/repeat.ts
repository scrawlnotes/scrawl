// Repeating tasks (design/day-planning.md 4): a rule kept in a task's `recurrence` as English words in
// one spelling (`every weekday`, `every 2 weeks on mon`, `every 2nd tue`, `every 3 days after done`),
// read here, and the days it falls on. A rule has no end.

export interface Repeat {
  unit: 'day' | 'week' | 'month' | 'year';
  /** Every how many of the unit. */
  every: number;
  /** A week's days, 0 Sunday to 6 Saturday; without them its task's own day's. */
  days?: number[];
  /** A month's date, 1 to 31 or its last day; without it, nor `nth`, its task's own day's date. */
  date?: number | 'last';
  /** With `weekday`, the month's first to fourth such day, or -1 its last. */
  nth?: number;
  weekday?: number;
  /** The next day counts from the day it is done. */
  afterDone?: boolean;
}

const NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** A week as rules write it: from Monday. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAYS = [1, 2, 3, 4, 5];
const NTH: Record<string, number> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1 };
const UNITS = ['day', 'week', 'month', 'year'] as const;
const MAX_EVERY = 99;

/** A weekday's number from its name, whole (`monday`, `mondays`) or from its first three letters on (`mon`, `tues`). */
function weekdayNamed(word: string): number | null {
  const plain = word.replace(/s$/, '');
  const i = NAMES.findIndex((name) => word.length >= 3 && (name.startsWith(word) || name === plain));
  return i < 0 ? null : i;
}

/** `mon, thu`, `mon and thu`: the days, in the week's order; null when one is not a day. */
function weekdaysIn(text: string): number[] | null {
  if (text === 'weekday' || text === 'weekdays') return WEEKDAYS;
  const days = text.split(/\s*(?:,|\band\b)\s*/).filter(Boolean).map(weekdayNamed);
  if (days.length === 0 || days.some((day) => day === null)) return null;
  return WEEK_ORDER.filter((day) => days.includes(day));
}

/** `15th`, `the last day`: a month's date. */
function dateIn(text: string): number | 'last' | null {
  const words = text.replace(/^the /, '');
  if (words === 'last day') return 'last';
  const match = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(words);
  const date = match ? Number(match[1]) : NaN;
  return date >= 1 && date <= 31 ? date : null;
}

/** `2nd tue`, `the last friday`: a month's nth weekday. */
function nthIn(text: string): { nth: number; weekday: number } | null {
  const match = /^(?:the )?(\S+) (\S+)$/.exec(text);
  const nth = match ? NTH[match[1]!] : undefined;
  const weekday = match ? weekdayNamed(match[2]!) : null;
  return nth !== undefined && weekday !== null ? { nth, weekday } : null;
}

/** A rule from its words, as written or typed (design/day-planning.md 4.1); null when they are not one. */
export function parseRepeat(text: string): Repeat | null {
  let words = text.toLowerCase().trim().replace(/\.$/, '').replace(/\s+/g, ' ');
  const afterDone = / after (?:done|completion|completed)$/.test(words);
  if (afterDone) words = words.replace(/ after \S+$/, '');
  words = ({ daily: 'every day', weekly: 'every week', monthly: 'every month', yearly: 'every year', annually: 'every year' } as Record<string, string>)[words] ?? words;
  if (!words.startsWith('every ')) return null;
  const rest = words.slice(6).replace(/^other /, '2 ');
  const unitMatch = /^(?:(\d+) )?(day|week|month|year)s?(?: on (.+))?$/.exec(rest);
  let rule: Repeat | null = null;
  if (unitMatch) {
    const every = unitMatch[1] ? Number(unitMatch[1]) : 1;
    const unit = unitMatch[2] as Repeat['unit'];
    const on = unitMatch[3];
    if (every < 1 || every > MAX_EVERY) return null;
    if (!on) rule = { unit, every };
    else if (unit === 'week') {
      const days = weekdaysIn(on);
      rule = days && { unit, every, days };
    } else if (unit === 'month') {
      const date = dateIn(on);
      const nth = date === null ? nthIn(on) : null;
      rule = date !== null ? { unit, every, date } : nth && { unit, every, ...nth };
    }
  } else {
    const days = weekdaysIn(rest);
    const date = days ? null : dateIn(rest);
    const nth = days || date !== null ? null : nthIn(rest);
    rule = days ? { unit: 'week', every: 1, days } : date !== null ? { unit: 'month', every: 1, date } : nth && { unit: 'month', every: 1, ...nth };
  }
  if (!rule) return null;
  // After done counts so many from the day it is done: it has no days of its own.
  if (afterDone) return rule.days || rule.date !== undefined || rule.nth !== undefined ? null : { ...rule, afterDone: true };
  return rule;
}

/** `1st`, `22nd`: a month's date as a rule writes it. */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const nthWord = (nth: number) => (nth === -1 ? 'last' : ordinal(nth));

/** A rule in its one spelling, as `recurrence` keeps it. */
export function repeatText(rule: Repeat): string {
  const { unit, every } = rule;
  const many = every === 1 ? '' : `${every} `;
  const units = `${many}${unit}${every === 1 ? '' : 's'}`;
  let on = '';
  if (rule.days) on = every === 1 && rule.days.join() === WEEKDAYS.join() ? 'weekday' : rule.days.map((day) => SHORT[day]).join(', ');
  else if (rule.date !== undefined) on = rule.date === 'last' ? 'last day' : ordinal(rule.date);
  else if (rule.nth !== undefined) on = `${nthWord(rule.nth)} ${SHORT[rule.weekday!]}`;
  const words = !on ? `every ${units}` : every === 1 ? `every ${on}` : `every ${units} on ${rule.days ? '' : 'the '}${on}`;
  return rule.afterDone ? `${words} after done` : words;
}

/** Words as typed, in the one spelling; null when they are not a rule. */
export const repeatOf = (text: string): string | null => {
  const rule = parseRepeat(text);
  return rule ? repeatText(rule) : null;
};

// Days as numbers, one a day, to count between them.
const partsOf = (day: string) => day.split('-').map(Number) as [number, number, number];
const numberOf = (day: string) => {
  const [y, m, d] = partsOf(day);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};
const dayFrom = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
const weekdayOf = (n: number) => (((n + 4) % 7) + 7) % 7;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Whether the rule falls on `day`, counted from its task's own day `from`. */
function fallsOn(rule: Repeat, day: number, from: number): boolean {
  const [y, m, d] = partsOf(dayFrom(day));
  const [fy, fm, fd] = partsOf(dayFrom(from));
  switch (rule.unit) {
    case 'day':
      return mod(day - from, rule.every) === 0;
    case 'week': {
      const days = rule.days ?? [weekdayOf(from)];
      if (!days.includes(weekdayOf(day))) return false;
      const weeks = Math.round((day - mod(weekdayOf(day) - 1, 7) - (from - mod(weekdayOf(from) - 1, 7))) / 7);
      return mod(weeks, rule.every) === 0;
    }
    case 'month': {
      if (mod((y - fy) * 12 + (m - fm), rule.every) !== 0) return false;
      const last = daysIn(y, m);
      if (rule.nth !== undefined) return weekdayOf(day) === rule.weekday && (rule.nth === -1 ? d + 7 > last : Math.ceil(d / 7) === rule.nth);
      // A date the month has not, as the 31st in April, is its last day.
      const date = rule.date ?? fd;
      return d === (date === 'last' ? last : Math.min(date, last));
    }
    case 'year':
      return mod(y - fy, rule.every) === 0 && m === fm && d === Math.min(fd, daysIn(y, m));
  }
}

/** So many units on from `day`, a month's date kept or its last day: after done. */
function unitsOn(rule: Repeat, day: string): string {
  if (rule.unit === 'day' || rule.unit === 'week') return dayFrom(numberOf(day) + rule.every * (rule.unit === 'week' ? 7 : 1));
  const [y, m, d] = partsOf(day);
  const months = rule.every * (rule.unit === 'year' ? 12 : 1);
  const ty = y + Math.floor((m - 1 + months) / 12);
  const tm = ((m - 1 + months) % 12) + 1;
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, daysIn(ty, tm))).padStart(2, '0')}`;
}

// shortcut: a rule is looked for day by day, for 100 years at most; a valid rule falls well before.
const LOOK_DAYS = 36600;

/** The rule's first day on or after `from`, counted from its task's own day. */
export function firstDay(rule: Repeat, from: string, own: string = from): string {
  const start = numberOf(from);
  const anchor = numberOf(own);
  for (let n = start; n < start + LOOK_DAYS; n++) if (fallsOn(rule, n, anchor)) return dayFrom(n);
  return from;
}

/**
 * Where a repeating task goes as it is done on `today` (design/day-planning.md 4.3): the rule's
 * first day after its own day and after today, so missed ones do not pile up and one done early
 * goes on past the day it was for; after done, so many from today.
 */
export function nextDay(rule: Repeat, due: string, today: string): string {
  if (rule.afterDone) return unitsOn(rule, today);
  const after = due > today ? due : today;
  return firstDay(rule, dayFrom(numberOf(after) + 1), due);
}

/** The days after `due`, from `from` to `to`, that the rule brings, to show faintly ahead; none after done. */
export function repeatsBetween(rule: Repeat, due: string, from: string, to: string): string[] {
  if (rule.afterDone) return [];
  const anchor = numberOf(due);
  const out: string[] = [];
  for (let n = Math.max(numberOf(from), anchor + 1); n <= numberOf(to); n++) if (fallsOn(rule, n, anchor)) out.push(dayFrom(n));
  return out;
}
