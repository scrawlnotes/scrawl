import { type DayLoad, isOver } from './day-load';
import { daysApart } from './tasks';

/** Something of a day the summary counts and can name: a task, a card, a record or a subtask. */
export interface DayThing<T> {
  title: string;
  ref: T;
  /** The list, board or collection it is in: `key` to open it, `name` as the summary says it. */
  place: { key: string; name: string };
  /** `HH:MM`, for one with a time. */
  time?: string;
  p1?: boolean;
}

/** A meeting with its times, `YYYY-MM-DDTHH:MM`: Outlook's, Google's or Scrawl's own. */
export interface DayMeeting<T> {
  title: string;
  ref: T;
  start: string;
  end?: string;
}

/** What Today's summary is made from, of one's own work (design/day-planning.md 7). */
export interface TodayFacts<T, M> {
  today: string;
  /** The time now, `HH:MM`. */
  now: string;
  /** What is due today and still open: as many as Today's section counts. */
  open: readonly DayThing<T>[];
  /** What was completed today. */
  done: number;
  /** What is late, with the day it was due: as many as Overdue counts. */
  late: readonly (Omit<DayThing<T>, 'place'> & { day: string })[];
  /** Today's meetings with a time. */
  meetings: readonly DayMeeting<T>[];
  /** What is on today all day: a holiday, a day off. */
  allDay: readonly { title: string; ref: T }[];
  /** Tomorrow's, said once today's are over. */
  tomorrow: { open: readonly DayThing<T>[]; meetings: readonly DayMeeting<T>[] };
  load: DayLoad | null;
  /** The mentions not read yet. */
  mentions: readonly M[];
  /** How many cards wait on the person (design/agent-tickets.md 3.4). */
  waiting?: number;
  /** How many lists it names; the rest are counted. */
  names: number;
}

/** Where the open ones are: the lists with most of them, by name, then how many lists more. */
export interface Where {
  places: { key: string; name: string; count: number }[];
  more: number;
}

type Named<T> = { title: string; ref: T };
type Item<T> = Named<T> & { p1?: boolean; time?: string };

/** Up to how many tasks a day says by name: more would be the list again, so it says their lists. */
export const NAMED_TASKS = 5;

/** The things by name, with their P1 and their time, when they are few enough. */
const namedOf = <T>(things: readonly DayThing<T>[]): Item<T>[] | undefined =>
  things.length > 0 && things.length <= NAMED_TASKS ? things.map(({ title, ref, p1, time }) => ({ title, ref, ...(p1 && { p1 }), ...(time && { time }) })) : undefined;

export type SummaryPart<T, M> =
  /** Today's work: `open` and `done` tasks, `meetings` in all and `left` not over yet; the open ones `named` when few, else `where` they are. */
  | { kind: 'day'; open: number; done: number; meetings: number; left: number; where: Where; named?: Item<T>[] }
  | { kind: 'allDone'; count: number }
  | { kind: 'noMore' }
  | { kind: 'nothing' }
  /** What is planned is longer than the day. */
  | { kind: 'over'; load: DayLoad }
  | { kind: 'next'; title: string; time: string; ref: T }
  | { kind: 'allDay'; items: Named<T>[]; more: number }
  /** The P1s due today, when the day does not name its tasks: named when one or two. */
  | { kind: 'p1'; items: Named<T>[]; count: number }
  /** What is late: the one by name with how many days, or how many. */
  | { kind: 'late'; count: number; one?: Named<T> & { days: number } }
  | { kind: 'mention'; mention: M }
  | { kind: 'mentions'; count: number }
  /** The cards that wait on the person, in Waiting on you. */
  | { kind: 'waiting'; count: number }
  | { kind: 'tomorrow'; open: number; where: Where; named?: Item<T>[]; meetings: number; first?: string };

/** The lists the things are in, most first, `names` of them by name. */
export function whereOf(things: readonly Pick<DayThing<unknown>, 'place'>[], names: number): Where {
  const counts = new Map<string, { key: string; name: string; count: number }>();
  for (const { place } of things) {
    const seen = counts.get(place.key);
    if (seen) seen.count++;
    else counts.set(place.key, { ...place, count: 1 });
  }
  // Sorting is stable: lists with as many keep the order they came in.
  const all = [...counts.values()].sort((a, b) => b.count - a.count);
  return { places: all.slice(0, names), more: Math.max(0, all.length - names) };
}

/**
 * Today's summary, in the order it is said: the day and where its work is, or its few tasks by name, how long it is, what is
 * next, what is on all day, the P1s, what is late, the mentions not read and the cards that wait; once the day's work is
 * over, tomorrow. Worked out by rules on the device; its words are the app's.
 */
export function todaySummary<T, M>(facts: TodayFacts<T, M>): SummaryPart<T, M>[] {
  const { today, now, open, done, meetings, mentions } = facts;
  const at = `${today}T${now}`;
  const left = meetings.filter((each) => (each.end ?? each.start) > at).length;
  const over = open.length === 0 && left === 0;
  const parts: SummaryPart<T, M>[] = [];
  if (!over) {
    const named = namedOf(open);
    parts.push({ kind: 'day', open: open.length, done, meetings: meetings.length, left, where: whereOf(open, facts.names), ...(named && { named }) });
    if (facts.load && isOver(facts.load)) parts.push({ kind: 'over', load: facts.load });
    const next = [
      ...open.flatMap((each) => (each.time && each.time >= now ? [{ title: each.title, time: each.time, ref: each.ref, task: true }] : [])),
      ...meetings.flatMap((each) => (each.start.slice(0, 10) === today && each.start >= at ? [{ title: each.title, time: each.start.slice(11, 16), ref: each.ref, task: false }] : [])),
    ].sort((a, b) => a.time.localeCompare(b.time))[0];
    // A task said by name already says its time.
    if (next && !(next.task && named)) parts.push({ kind: 'next', title: next.title, time: next.time, ref: next.ref });
    else if (meetings.length > 0 && left === 0) parts.push({ kind: 'noMore' });
  } else parts.push(done > 0 ? { kind: 'allDone', count: done } : meetings.length > 0 ? { kind: 'noMore' } : { kind: 'nothing' });
  if (facts.allDay.length > 0) parts.push({ kind: 'allDay', items: facts.allDay.slice(0, 2), more: Math.max(0, facts.allDay.length - 2) });
  const p1 = open.filter((each) => each.p1);
  // Named tasks say their P1 beside them.
  if (p1.length > 0 && !namedOf(open)) parts.push({ kind: 'p1', items: p1.length <= 2 ? p1.map(({ title, ref }) => ({ title, ref })) : [], count: p1.length });
  const [first] = facts.late;
  if (facts.late.length === 1 && first) parts.push({ kind: 'late', count: 1, one: { title: first.title, ref: first.ref, days: daysApart(first.day, today) } });
  else if (facts.late.length > 1) parts.push({ kind: 'late', count: facts.late.length });
  if (mentions.length === 1) parts.push({ kind: 'mention', mention: mentions[0]! });
  else if (mentions.length > 1) parts.push({ kind: 'mentions', count: mentions.length });
  if (facts.waiting) parts.push({ kind: 'waiting', count: facts.waiting });
  if (over) {
    const { open: next, meetings: theirs } = facts.tomorrow;
    const first = theirs.map((each) => each.start).sort()[0];
    const named = namedOf(next);
    parts.push({ kind: 'tomorrow', open: next.length, where: whereOf(next, facts.names), ...(named && { named }), meetings: theirs.length, ...(first && { first: first.slice(11, 16) }) });
  }
  return parts;
}
