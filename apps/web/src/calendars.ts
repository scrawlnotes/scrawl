import { type CalendarChoice, type CalendarEvent, type CalendarPart, eventsOn, WORKDAY, type Workday } from '@scrawlnotes/core';
import { useSyncExternalStore } from 'react';
import type { CalendarState } from './calendarAccount';
import { isMeetingEvent, openMeetingLink, useMeetingEvents } from './calls/meetingStore';
import { google } from './google';
import { outlook } from './outlook';
import { isTauri, openUrlOnDesktop } from './storage';

// The calendar accounts together, Google's and Outlook's (design/outlook-calendar.md 11.1): their
// events in one list wherever Scrawl shows a day, each in its calendar's color, opening where it is;
// with them the person's meetings (design/calls.md 3.4), which open their window.

/** In Settings' order: Google, then Outlook. */
export const CALENDAR_ACCOUNTS = [google, outlook] as const;

/** Both accounts as they stand, redrawn when either changes. */
export function useCalendarAccounts(): CalendarState[] {
  return [google.use(), outlook.use()];
}

/** The events of both accounts and the meetings from `from` to `to`, both days included. */
export function useCalendarEvents(from: string, to: string): CalendarEvent[] {
  const fromGoogle = google.useEvents(from, to);
  const fromOutlook = outlook.useEvents(from, to);
  const meetings = useMeetingEvents(from, to);
  const accounts = fromGoogle.length === 0 ? fromOutlook : fromOutlook.length === 0 ? fromGoogle : [...fromOutlook, ...fromGoogle];
  return meetings.length === 0 ? accounts : [...accounts, ...meetings];
}

/** Whether either account's events from `from` to `to` are still to come for the first time. */
export function useCalendarReading(from: string, to: string): boolean {
  const fromGoogle = google.useReading(from, to);
  const fromOutlook = outlook.useReading(from, to);
  return fromGoogle || fromOutlook;
}

/** Those of them Calendar shows: its Filter can turn the events or the meetings off. */
export const eventsShown = (events: CalendarEvent[], hidden: readonly CalendarPart[]): CalendarEvent[] =>
  hidden.length === 0 ? events : events.filter((event) => !hidden.includes(isMeetingEvent(event) ? 'meetings' : 'events'));

/** A day's events of both, in their order: all day first, then by their start. */
export const useCalendarDay = (day: string): CalendarEvent[] => eventsOn(useCalendarEvents(day, day), day);

/** The account an event is of. */
export const accountOf = (event: Pick<CalendarEvent, 'calendar'>) => (google.colorOf(event.calendar) ? google : outlook);

/** The color of an event's calendar. */
export const calendarColor = (event: Pick<CalendarEvent, 'calendar'>) => (isMeetingEvent(event) ? 'var(--sl-accent)' : (google.colorOf(event.calendar) ?? outlook.colorOf(event.calendar) ?? '#4f8ff7'));

/** Opens an event where it is, in Outlook or in Google Calendar; a meeting, its window. */
export function openCalendarEvent(event: CalendarEvent) {
  if (!event.link || openMeetingLink(event.link)) return;
  if (isTauri) void openUrlOnDesktop(event.link);
  else window.open(event.link, '_blank', 'noopener');
}

/** The person's choice, from the personal space: which calendars show, of both accounts. */
export function setCalendarChoice(choice: CalendarChoice) {
  for (const account of CALENDAR_ACCOUNTS) account.setChoice(choice);
  const next = choice.workday ?? WORKDAY;
  if (JSON.stringify(next) === JSON.stringify(workday)) return;
  workday = next;
  for (const redraw of workdayWatchers) redraw();
}

let workday: Workday = WORKDAY;
const workdayWatchers = new Set<() => void>();

/** The person's workday, as Settings › Calendars has it (design/day-planning.md 3.2). */
export const useWorkday = (): Workday =>
  useSyncExternalStore(
    (redraw) => {
      workdayWatchers.add(redraw);
      return () => workdayWatchers.delete(redraw);
    },
    () => workday,
  );

/**
 * Before the app is drawn, in the browser: a sign-in of either that came back is finished, or
 * Outlook's key renewed. False when the page is leaving.
 */
export async function prepareCalendars(): Promise<boolean> {
  return (await outlook.prepare()) && (await google.prepare());
}
