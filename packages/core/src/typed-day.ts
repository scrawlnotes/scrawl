// A day written in words, as Todoist reads it: in a task's name as it is typed ("Dentist fri"), and
// in a date picker's box ("dec 3"). English only, as the app is. A task's name says its time, its
// length, its repeat and its priority too (design/day-planning.md 5): `readTyped`.

import { isDay } from './day';
import { firstDay, parseRepeat, repeatOf } from './repeat';
import { addDays, MAX_MINUTES, MIN_MINUTES } from './tasks';

/** A day found in a text: the day it means and where its words are, `from` to `to`. */
export interface TypedDay {
  day: string;
  from: number;
  to: number;
}

const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const WEEKDAY = 'mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const NUMBER = '\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten';
const WORDS = ['a', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const pad = (n: number) => String(n).padStart(2, '0');
const weekdayOf = (day: string) => new Date(`${day}T12:00:00`).getDay();
const monthOf = (word: string) => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(word.slice(0, 3).toLowerCase()) + 1;
const weekdayIndex = (word: string) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(word.slice(0, 3).toLowerCase());
const count = (word: string) => (/^\d/.test(word) ? Number(word) : Math.max(1, WORDS.indexOf(word.toLowerCase())));

/** The Monday after this week. */
const nextMonday = (today: string) => addDays(today, (8 - weekdayOf(today)) % 7 || 7);

/** `months` on from `day`, on the same day of the month, or the month's last when it has fewer. */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const first = new Date(y, m - 1 + months, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${pad(first.getMonth() + 1)}-${pad(Math.min(d, last))}`;
}

/** A month and a day, in the year given, or else the next time it comes: this year's once it went by is next year's, Feb 29 the next leap year's. */
function onCalendar(month: number, date: number, year: string | undefined, today: string): string | null {
  const from = year ? Number(year) : Number(today.slice(0, 4));
  for (let y = from; y <= from + (year ? 0 : 4); y++) {
    const day = `${y}-${pad(month)}-${pad(date)}`;
    if (isDay(day) && (year || day >= today)) return day;
  }
  return null;
}

type Read = (match: RegExpExecArray, today: string) => string | null;

// Each way of writing a day; "on" before a weekday or a date goes with it, as "Call Ana on fri".
const RULES: [string, Read][] = [
  ['today', (_, today) => today],
  ['tomorrow', (_, today) => addDays(today, 1)],
  ['next week', (_, today) => nextMonday(today)],
  ['(?:this )?weekend', (_, today) => {
    const weekday = weekdayOf(today);
    return weekday === 0 ? today : addDays(today, 6 - weekday);
  }],
  ['next month', (_, today) => `${addMonths(today, 1).slice(0, 8)}01`],
  [`in (${NUMBER}) (days?|weeks?|months?)`, (m, today) => {
    const n = count(m[1]!);
    const unit = m[2]!.toLowerCase();
    return unit.startsWith('day') ? addDays(today, n) : unit.startsWith('week') ? addDays(today, 7 * n) : addMonths(today, n);
  }],
  [`next (${WEEKDAY})`, (m, today) => addDays(nextMonday(today), (weekdayIndex(m[1]!) + 6) % 7)],
  [`(?:on )?(${WEEKDAY})`, (m, today) => addDays(today, (weekdayIndex(m[1]!) - weekdayOf(today) + 7) % 7 || 7)],
  [`(?:on )?(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, (m, today) => onCalendar(monthOf(m[1]!), Number(m[2]), m[3], today)],
  [`(?:on )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTH})(?:,? (\\d{4}))?`, (m, today) => onCalendar(monthOf(m[2]!), Number(m[1]), m[3], today)],
  ['(\\d{4}-\\d{2}-\\d{2})', (m) => (isDay(m[1]!) ? m[1]! : null)],
];

// A rule's words stand alone: not inside a word ("Sunday" in "Sundays", "fri" in "fried"), nor before an apostrophe ("today's").
const PATTERNS = RULES.map(([words, read]) => [new RegExp(`(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}'’])`, 'giu'), read] as const);

/** Every day written in `text`, the first first, the longest first where two start at the same place. */
function daysIn(text: string, today: string): TypedDay[] {
  const found: TypedDay[] = [];
  for (const [pattern, read] of PATTERNS) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const day = read(match, today);
      if (day) found.push({ day, from: match.index, to: match.index + match[0].length });
    }
  }
  return found.sort((a, b) => a.from - b.from || b.to - a.to);
}

/** The first day written in `text`, the longest where two start at the same place; null when there is none. */
export const dayInText = (text: string, today: string): TypedDay | null => daysIn(text, today)[0] ?? null;

/** The day `text` is, all of it: what a date box takes. */
export function dayOfWords(text: string, today: string): string | null {
  const typed = text.trim();
  const found = dayInText(typed, today);
  return found && found.from === 0 && found.to === typed.length ? found.day : null;
}


/**
 * The time of day `text` is, all of it, as a time box takes it: `10`, `9:30`, `930`, `15:00`,
 * `10am`, `3:30 pm`, `noon`; `HH:MM`, or null.
 */
export function clockOfWords(text: string): string | null {
  const typed = text.trim().toLowerCase().replace(/\./g, '');
  if (typed === 'noon') return '12:00';
  if (typed === 'midnight') return '00:00';
  const match = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?$/.exec(typed);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  const half = match[3]?.[0];
  if (minute > 59 || (half ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (half === 'p' && hour < 12) hour += 12;
  if (half === 'a' && hour === 12) hour = 0;
  return `${pad(hour)}:${pad(minute)}`;
}

/** How many minutes `text` is, all of it: `45`, `45m`, `45 min`, `1h`, `1h30`, `1h 30m`, `1.5h`, `2 hours`; null when it is none. */
export function minutesOfWords(text: string): number | null {
  const typed = text.trim().toLowerCase();
  const match = /^(?:(\d+(?:[.,]\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*(?:m|mins?|minutes?)?)?$/.exec(typed);
  if (!typed || !match || (!match[1] && !match[2])) return null;
  const hours = match[1] ? Number(match[1].replace(',', '.')) : 0;
  const total = Math.round(hours * 60) + (match[2] ? Number(match[2]) : 0);
  return total > 0 ? total : null;
}

/** Words of a task's name read as one of its fields: what they mean, and where they are, `from` to `to`. */
export interface TypedWords<T> {
  value: T;
  from: number;
  to: number;
}

/** What a task's name says besides its name, as it is typed (design/day-planning.md 5.1). */
export interface TypedTask {
  day?: TypedWords<string>;
  time?: TypedWords<string>;
  duration?: TypedWords<number>;
  repeat?: TypedWords<string>;
  priority?: TypedWords<1 | 2 | 3>;
}

// A time's and a length's words stand alone too, and are not part of a time or a number ("10:30", "1.5").
const alone = (words: string) => new RegExp(String.raw`(?<![\p{L}\p{N}:.,])(?:${words})(?![\p{L}\p{N}'’:])`, 'giu');
// A bare number is no time (decision 19): `10am`, `10:30` or `at 10`.
const TIME = alone(String.raw`(?:at )?\d{1,2}(?::\d{2})? ?(?:am|pm|a\.m\.|p\.m\.)|(?:at )?\d{1,2}:\d{2}|at \d{1,2}`);
const HOURS = String.raw`\d{1,2}(?:[.,]\d)?(?:h| ?hrs?| ?hours?)(?: ?\d{1,2}(?:m| ?mins?| ?minutes?)|\d{2})?`;
const MINUTES = String.raw`\d{1,3}(?:m| ?mins?| ?minutes?)`;
// Minutes alone need their word ("45 min"): "100m" is a distance as often.
const LENGTH = alone(String.raw`(?:for )?${HOURS}|for ${MINUTES}|\d{1,3} ?(?:mins?|minutes?)`);
const PRIORITY = alone('p[1-3]');
const REPEAT_START = alone('every|daily');
/** At most how many words a repeat is: "every 2 weeks on mon, wed and fri after done". */
const REPEAT_WORDS = 12;

const each = <T>(pattern: RegExp, text: string, read: (words: string) => T | null): TypedWords<T>[] =>
  [...text.matchAll(pattern)].flatMap((match) => {
    const value = read(match[0]);
    return value === null ? [] : [{ value, from: match.index, to: match.index + match[0].length }];
  });

/** Every repeat written in `text`: from `every` or `daily`, the most words that are a rule. */
function repeatsIn(text: string): TypedWords<string>[] {
  return [...text.matchAll(REPEAT_START)].flatMap((start) => {
    const words = [...text.slice(start.index).matchAll(/\S+/g)].slice(0, REPEAT_WORDS);
    for (let n = words.length; n > 0; n--) {
      const to = start.index + words[n - 1]!.index + words[n - 1]![0].length;
      const said = text.slice(start.index, to);
      const rule = said.endsWith(',') ? null : repeatOf(said);
      if (rule) return [{ value: rule, from: start.index, to }];
    }
    return [];
  });
}

/**
 * What a task's name says, as it is typed: a day, a time, a length, a repeat and a priority, each
 * the first of its kind whose words are not another's (design/day-planning.md 5). Words in `kept`,
 * small letters, are not read: their reading was taken back.
 */
export function readTyped(text: string, today: string, kept: readonly string[] = []): TypedTask {
  const taken: TypedWords<unknown>[] = [];
  const take = <T>(found: TypedWords<T>[]): TypedWords<T> | undefined => {
    const one = found.find((w) => !kept.includes(text.slice(w.from, w.to).toLowerCase()) && taken.every((o) => w.to <= o.from || w.from >= o.to));
    if (one) taken.push(one);
    return one;
  };
  // A repeat first: its weekday is no day of its own ("every mon").
  const repeat = take(repeatsIn(text));
  const day = take(daysIn(text, today).map(({ day: value, from, to }) => ({ value, from, to })));
  const time = take(each(TIME, text, (words) => clockOfWords(words.replace(/^at /i, ''))));
  const duration = take(
    each(LENGTH, text, (words) => {
      const minutes = minutesOfWords(words.replace(/^for /i, ''));
      return minutes !== null && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? minutes : null;
    }),
  );
  const priority = take(each(PRIORITY, text, (words) => Number(words[1]) as 1 | 2 | 3));
  return { ...(day && { day }), ...(time && { time }), ...(duration && { duration }), ...(repeat && { repeat }), ...(priority && { priority }) };
}

/** `text` without the words read in it, as a task's name is added. */
export function withoutTyped(text: string, typed: TypedTask): string {
  let name = text;
  for (const { from, to } of Object.values(typed).sort((a, b) => b.from - a.from)) name = `${name.slice(0, from)} ${name.slice(to)}`;
  return name.replace(/\s+/g, ' ').trim();
}

/**
 * The day a task typed so goes on (design/day-planning.md 5.2): the one written, else `chosen`; a
 * repeat's first from it, or from today; with neither, a time alone is today's, or tomorrow's once it
 * went by. `now` is the time of day, `HH:MM`.
 */
export function typedDue(typed: TypedTask, chosen: string | null, today: string, now: string): string | null {
  const day = typed.day?.value ?? chosen;
  const rule = typed.repeat && parseRepeat(typed.repeat.value);
  if (rule) return firstDay(rule, day ?? today);
  if (day || !typed.time) return day;
  return typed.time.value > now ? today : addDays(today, 1);
}
