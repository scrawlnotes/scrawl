import { describe, expect, it } from 'vitest';
import { dayLoad, isOver } from './day-load';
import { mergeCalendarChoice, NO_CHOICE, parseCalendarChoice, serializeCalendarChoice } from './outlook';
import type { CalendarEvent } from './outlook';
import type { Task } from './tasks';

const task = (id: string, due: string | null, duration?: number, done = false): Task =>
  ({ id, title: id, done, due, priority: 4, parent: null, order: 0, created: '', updated: '', completed: done ? '2026-12-07T10:00:00Z' : null, ...(duration && { duration }) }) as Task;
const event = (id: string, day: string, start?: string, end?: string, lastDay = day): CalendarEvent => ({ id, calendar: 'c', title: id, day, lastDay, link: '', ...(start && { start: `${day}T${start}` }), ...(end && { end }) });

// Monday 7 December 2026 and the Saturday after.
const MON = '2026-12-07';
const SAT = '2026-12-12';

describe('how full a day is', () => {
  it('adds the day’s tasks, done ones too, and its timed events, and says how many tasks have no duration', () => {
    const tasks = [task('a', MON, 90), task('b', MON, 30, true), task('c', MON), task('d', MON), task('late', '2026-12-04', 60), task('later', '2026-12-08', 45)];
    const events = [event('standup', MON, '09:30', `${MON}T09:45`), event('offsite', MON), event('night', MON, '23:00', '2026-12-08T01:00', '2026-12-08')];
    expect(dayLoad(tasks, events, MON)).toEqual({ minutes: 90 + 30 + 15 + 60, none: 2, limit: 480 });
    // The night's event counts on the day it starts only.
    expect(dayLoad(tasks, events, '2026-12-08')).toEqual({ minutes: 45, none: 0, limit: 480 });
  });

  it('counts a repeating task done on the day it was done for, gone on to its next', () => {
    const repeat = { ...task('r', '2026-12-08', 30), recurrence: 'every day', timeline: [{ id: 'e', at: '2026-12-07T09:00:00Z', kind: 'done', was: MON }] } as Task;
    expect(dayLoad([repeat], [], MON)).toEqual({ minutes: 30, none: 0, limit: 480 });
    expect(dayLoad([repeat], [], '2026-12-08')).toEqual({ minutes: 30, none: 0, limit: 480 });
  });

  it('is nothing on a day with no duration and no timed event', () => {
    expect(dayLoad([task('a', MON), task('b', MON)], [event('offsite', MON)], MON)).toBeNull();
  });

  it('has no limit on a day that is not a workday, and goes over it', () => {
    expect(dayLoad([task('a', SAT, 150)], [], SAT)).toEqual({ minutes: 150, none: 0, limit: null });
    const long = dayLoad([task('a', MON, 300), task('b', MON, 240)], [], MON)!;
    expect(isOver(long)).toBe(true);
    expect(dayLoad([task('a', MON, 300)], [], MON, { hours: 4, days: [1] })).toEqual({ minutes: 300, none: 0, limit: 240 });
    expect(dayLoad([task('a', SAT, 60)], [], SAT, { hours: 6, days: [6] })!.limit).toBe(360);
  });
});

describe('the workday in the calendars’ file', () => {
  it('is written only when it is not 8 hours Monday to Friday, and read back', () => {
    expect(serializeCalendarChoice({ ...NO_CHOICE, workday: undefined })).not.toContain('workday');
    const chosen = { ...NO_CHOICE, workday: { hours: 6, days: [1, 2, 3, 4] } };
    expect(parseCalendarChoice(serializeCalendarChoice(chosen))).toEqual(chosen);
    expect(parseCalendarChoice('{"workday":{"hours":8,"days":[5,4,3,2,1]}}').workday).toBeUndefined();
    expect(parseCalendarChoice('{"workday":{"hours":30,"days":[1]}}').workday).toBeUndefined();
    expect(parseCalendarChoice('{"workday":{"hours":7,"days":[1,9]}}').workday).toBeUndefined();
  });

  it('merges as one value: the side that changed it wins', () => {
    const base = serializeCalendarChoice(NO_CHOICE);
    const local = serializeCalendarChoice({ ...NO_CHOICE, workday: { hours: 6, days: [1, 2, 3] } });
    const remote = serializeCalendarChoice({ ...NO_CHOICE, sync: true });
    expect(parseCalendarChoice(mergeCalendarChoice(base, local, remote))).toEqual({ ...NO_CHOICE, sync: true, workday: { hours: 6, days: [1, 2, 3] } });
  });
});
