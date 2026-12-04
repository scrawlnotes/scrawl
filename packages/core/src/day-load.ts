import { type CalendarEvent, timedOn, WORKDAY, type Workday } from './outlook';
import type { Task } from './tasks';

// How full a day is (design/day-planning.md 3): the durations of the day's tasks, open and done,
// and of its timed events and meetings, against the person's workday.

export interface DayLoad {
  /** Its tasks' durations and its timed events' lengths, in minutes. */
  minutes: number;
  /** How many of its tasks have no duration: they count 0. */
  none: number;
  /** The workday's minutes; null on a day that is not one, which shows only its total. */
  limit: number | null;
}

/** An event's minutes on the day it starts, up to its end or the day's. */
function eventMinutes(event: CalendarEvent, day: string): number {
  const from = Number(event.start!.slice(11, 13)) * 60 + Number(event.start!.slice(14, 16));
  const to = !event.end || event.end.slice(0, 10) > day ? 1440 : Number(event.end.slice(11, 13)) * 60 + Number(event.end.slice(14, 16));
  return Math.max(0, to - from);
}

/**
 * The load of `day` from the tasks shown and the events: null when none of its tasks has a duration
 * and it has no timed event, as its header is then as it was. Late tasks are not of the day; all-day
 * events do not count.
 */
export function dayLoad(tasks: readonly Task[], events: readonly CalendarEvent[], day: string, workday: Workday = WORKDAY): DayLoad | null {
  // A repeating task done is on its next day now; it still counts on the day it was done for.
  const on = tasks.filter((task) => task.due === day || (task.recurrence && task.timeline?.some((entry) => entry.kind === 'done' && entry.was === day)));
  const timed = events.filter((event) => timedOn(event, day));
  if (timed.length === 0 && !on.some((task) => task.duration)) return null;
  const minutes = on.reduce((sum, task) => sum + (task.duration ?? 0), 0) + timed.reduce((sum, event) => sum + eventMinutes(event, day), 0);
  const weekday = new Date(`${day}T12:00:00`).getDay();
  return { minutes, none: on.filter((task) => !task.duration).length, limit: workday.days.includes(weekday) ? workday.hours * 60 : null };
}

/** Whether a day is past its workday. */
export const isOver = (load: DayLoad) => load.limit !== null && load.minutes > load.limit;

