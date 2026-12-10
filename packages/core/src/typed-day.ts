// A day written in words, as Todoist reads it: in a task's name as it is typed ("Dentist fri"), and
// in a date picker's box ("dec 3"). In English, and in Turkish as a name is often dictated ("yarın
// saat 3'te"); the app itself is English. A task's name says its time, its length, its repeat and its
// priority too (design/day-planning.md 5): `readTyped`.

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

const weekend = (today: string) => {
  const weekday = weekdayOf(today);
  return weekday === 0 ? today : addDays(today, 6 - weekday);
};
const nextMonthStart = (today: string) => `${addMonths(today, 1).slice(0, 8)}01`;

// Turkish words, with the endings they are said with ("cumaya", "12 Aralık'ta", "3'te"). "İ" is no
// "i" to a regex, so "İki" at a sentence's start is written out.
const TR_WEEKDAYS = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];
const TR_MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const TR_WORDS = ['bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz', 'on', 'on bir', 'on iki'];
const TR_NUMBER_WORDS = 'bir|[iİ]ki|üç|dört|beş|altı|yedi|sekiz|dokuz|on';
const TR_NUMBER = `\\d{1,3}|${TR_NUMBER_WORDS}`;
const TR_NEXT = '(?:haftaya|gelecek hafta|önümüzdeki hafta)';
const TR_WEEKDAY = "(pazartesi|salı|çarşamba|perşembe|cumartesi|cuma|pazar)(?:['’]?y?[ae])?(?: günü)?";
const lowerTr = (words: string) => words.toLocaleLowerCase('tr');
const trCount = (word: string) => (/^\d/.test(word) ? Number(word) : TR_WORDS.indexOf(lowerTr(word)) + 1);
const trWeekday = (word: string) => TR_WEEKDAYS.indexOf(lowerTr(word));

// Each way of writing a day; "on" before a weekday or a date goes with it, as "Call Ana on fri".
const RULES: [string, Read][] = [
  ['today', (_, today) => today],
  ['tomorrow', (_, today) => addDays(today, 1)],
  ['next week', (_, today) => nextMonday(today)],
  ['(?:this )?weekend', (_, today) => weekend(today)],
  ['next month', (_, today) => nextMonthStart(today)],
  ['bugün', (_, today) => today],
  ['yarın(?:a)?', (_, today) => addDays(today, 1)],
  [TR_NEXT, (_, today) => nextMonday(today)],
  ['(?:bu )?hafta ?sonu(?:na)?', (_, today) => weekend(today)],
  ['(?:gelecek|önümüzdeki) ay', (_, today) => nextMonthStart(today)],
  [`(${TR_NUMBER}) (gün|hafta|ay) sonra`, (m, today) => {
    const n = trCount(m[1]!);
    const unit = lowerTr(m[2]!);
    return unit === 'gün' ? addDays(today, n) : unit === 'hafta' ? addDays(today, 7 * n) : addMonths(today, n);
  }],
  [`${TR_NEXT} ${TR_WEEKDAY}`, (m, today) => addDays(nextMonday(today), (trWeekday(m[1]!) + 6) % 7)],
  [`(?:bu )?${TR_WEEKDAY}`, (m, today) => addDays(today, (trWeekday(m[1]!) - weekdayOf(today) + 7) % 7 || 7)],
  [`(\\d{1,2}) (${TR_MONTHS.join('|')})(?: (\\d{4}))?(?:['’]?[dt][ae])?`, (m, today) => onCalendar(TR_MONTHS.indexOf(lowerTr(m[2]!)) + 1, Number(m[1]), m[3], today)],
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

// In Turkish a time has its "saat" or its ending ("saat 3", "3'te", "saat üçte", "akşam 7'de"):
// a bare "15.00" is a price as often. A length has its word ("2 saat", "45 dk", "yarım saat").
const TR_PART = 'sabah|öğleden sonra|öğlen|akşam|gece';
const TR_HOUR = 'on bir|on iki|bir|[iİ]ki|üç|dört|beş|altı|yedi|sekiz|dokuz|on';
const TR_TIME = alone(`(?:(?:${TR_PART}) )?(?:saat \\d{1,2}(?:[:.]\\d{2})?(?: buçuk)?(?:['’]?[dt][ae])?|\\d{1,2}(?:[:.]\\d{2})?(?: buçuk)?['’][dt][ae]|saat (?:${TR_HOUR})(?: buçuk)?(?:[dt][ae])?)`);
const TR_LENGTH = alone(`(?:\\d{1,2}(?:[.,]\\d)?|${TR_NUMBER_WORDS})(?: buçuk)? saat(?: \\d{1,2} (?:dakika|dk))?|yarım saat|\\d{1,3} (?:dakika|dk)`);
const EN_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TR_DAYS = 'pazartesi|salı|çarşamba|perşembe|cumartesi|cuma|pazar';
// Each Turkish repeat, as the English words of its rule.
const TR_REPEATS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [alone('her gün'), () => 'every day'],
  [alone('her hafta'), () => 'every week'],
  [alone('her ay'), () => 'every month'],
  [alone('her (?:yıl|sene)'), () => 'every year'],
  [alone('(?:her )?hafta içi(?: her gün)?'), () => 'every weekday'],
  [alone(`her ((?:${TR_DAYS})(?:(?:,| ve) (?:${TR_DAYS}))*)`), (m) => `every ${lowerTr(m[1]!).split(/,? (?:ve )?/).map((name) => EN_DAYS[TR_WEEKDAYS.indexOf(name)]).join(', ')}`],
  [alone(`(${TR_NUMBER}) (günde|haftada|ayda) bir`), (m) => `every ${trCount(m[1]!)} ${({ günde: 'days', haftada: 'weeks', ayda: 'months' } as Record<string, string>)[lowerTr(m[2]!)]}`],
  [alone("her ayın (\\d{1,2})(?:['’]\\p{L}{1,2})?"), (m) => `every ${m[1]}`],
];

/** A Turkish time as `TR_TIME` finds it, `HH:MM`; morning, afternoon and night as am and pm are. */
function clockOfTurkish(words: string): string | null {
  const said = lowerTr(words);
  const part = new RegExp(`^(${TR_PART}) `).exec(said)?.[1];
  const number = /(\d{1,2})(?:[:.](\d{2}))?/.exec(said);
  let hour = number ? Number(number[1]) : TR_WORDS.indexOf(new RegExp(`saat (${TR_HOUR})`).exec(said)![1]!) + 1;
  const minute = number?.[2] ? Number(number[2]) : said.includes('buçuk') ? 30 : 0;
  if (hour > 23 || minute > 59) return null;
  if (part === 'sabah') {
    if (hour > 12) return null;
    if (hour === 12) hour = 0;
  } else if (part === 'gece') {
    if (hour === 12) hour = 0;
    else if (hour >= 6 && hour < 12) hour += 12;
  } else if (part ? hour < 12 : hour >= 1 && hour <= 6) hour += 12;
  // Unsaid, 1 to 6 is the afternoon: "saat 3'te" is 15:00 (decision 25).
  return `${pad(hour)}:${pad(minute)}`;
}

/** How many minutes a Turkish length as `TR_LENGTH` finds it is. */
function minutesOfTurkish(words: string): number | null {
  const said = lowerTr(words);
  if (said === 'yarım saat') return 30;
  const match = /^(?:(\S+)( buçuk)? saat)? ?(?:(\d{1,3}) (?:dakika|dk))?$/.exec(said);
  if (!match) return null;
  const hours = match[1] ? (/^\d/.test(match[1]) ? Number(match[1].replace(',', '.')) : trCount(match[1])) + (match[2] ? 0.5 : 0) : 0;
  return Math.round(hours * 60) + (match[3] ? Number(match[3]) : 0);
}

const inLength = (minutes: number | null) => (minutes !== null && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? minutes : null);
/** The first first, the longest first where two start together. */
const inOrder = <T>(found: TypedWords<T>[]) => found.sort((a, b) => a.from - b.from || b.to - a.to);
/** At most how many words a repeat is: "every 2 weeks on mon, wed and fri after done". */
const REPEAT_WORDS = 12;

const each = <T>(pattern: RegExp, text: string, read: (words: string) => T | null): TypedWords<T>[] =>
  [...text.matchAll(pattern)].flatMap((match) => {
    const value = read(match[0]);
    return value === null ? [] : [{ value, from: match.index, to: match.index + match[0].length }];
  });

/** Every repeat written in `text`: from `every` or `daily`, the most words that are a rule; and each Turkish one. */
function repeatsIn(text: string): TypedWords<string>[] {
  const english = [...text.matchAll(REPEAT_START)].flatMap((start) => {
    const words = [...text.slice(start.index).matchAll(/\S+/g)].slice(0, REPEAT_WORDS);
    for (let n = words.length; n > 0; n--) {
      const to = start.index + words[n - 1]!.index + words[n - 1]![0].length;
      const said = text.slice(start.index, to);
      const rule = said.endsWith(',') ? null : repeatOf(said);
      if (rule) return [{ value: rule, from: start.index, to }];
    }
    return [];
  });
  const turkish = TR_REPEATS.flatMap(([pattern, rule]) =>
    [...text.matchAll(pattern)].flatMap((match) => {
      const value = repeatOf(rule(match));
      return value ? [{ value, from: match.index, to: match.index + match[0].length }] : [];
    }),
  );
  return inOrder([...english, ...turkish]);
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
  const time = take(inOrder([...each(TIME, text, (words) => clockOfWords(words.replace(/^at /i, ''))), ...each(TR_TIME, text, clockOfTurkish)]));
  const duration = take(
    inOrder([...each(LENGTH, text, (words) => inLength(minutesOfWords(words.replace(/^for /i, '')))), ...each(TR_LENGTH, text, (words) => inLength(minutesOfTurkish(words)))]),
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
