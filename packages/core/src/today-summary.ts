import type { DayLoad } from './day-load';

/** Something ahead the summary can name as next: a timed task or meeting today, or what is due after today. */
export interface Ahead<T> {
  day: string;
  /** `HH:MM`; none for what is due on a day only. */
  time?: string;
  title: string;
  ref: T;
}

/** What Today's summary is made from, of one's own work (design/day-planning.md 7). */
export interface TodayFacts<T, M> {
  today: string;
  /** The time now, `HH:MM`. */
  now: string;
  /** What is due today and still open: as many as Today's section counts. */
  open: number;
  /** What was completed today. */
  done: number;
  /** What is late: as many as Overdue counts. */
  late: number;
  /** Today's timed meetings. */
  meetings: number;
  load: DayLoad | null;
  ahead: readonly Ahead<T>[];
  /** The mentions not read yet. */
  mentions: readonly M[];
}

export type SummaryPart<T, M> =
  | { kind: 'day'; tasks: number; meetings: number; load: DayLoad | null }
  | { kind: 'nothing' }
  | { kind: 'allDone'; count: number }
  | { kind: 'next'; item: Ahead<T> }
  | { kind: 'late'; count: number }
  | { kind: 'mention'; mention: M }
  | { kind: 'mentions'; count: number };

/**
 * Today's summary, in the order it is said: the day, what is next, what is late, the mentions not
 * read. Worked out by rules on the device; its words are the app's.
 */
export function todaySummary<T, M>(facts: TodayFacts<T, M>): SummaryPart<T, M>[] {
  const { today, now, open, done, meetings, late, mentions } = facts;
  const nothing = open === 0 && meetings === 0 && done === 0;
  const parts: SummaryPart<T, M>[] = [
    open === 0 && done > 0 ? { kind: 'allDone', count: done } : nothing ? { kind: 'nothing' } : { kind: 'day', tasks: open, meetings, load: facts.load },
  ];
  // Today's next is what has a time still to come; a day with nothing names the first thing after it.
  const coming = facts.ahead
    .filter((each) => (each.day === today ? !!each.time && each.time >= now : each.day > today && nothing))
    .sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '99').localeCompare(b.time ?? '99'));
  if (coming[0]) parts.push({ kind: 'next', item: coming[0] });
  if (late > 0) parts.push({ kind: 'late', count: late });
  if (mentions.length === 1) parts.push({ kind: 'mention', mention: mentions[0]! });
  else if (mentions.length > 1) parts.push({ kind: 'mentions', count: mentions.length });
  return parts;
}
