import { type CalendarEvent, type CallState, dayIn, type MeetingInfo, type MeetingInput, meetingLink, meetingTimes, parseMeetingLink } from '@scrawlnotes/core';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { store as chats } from '../chatStore';
import { historyChanged } from './callHistory';
import { callIn } from './CallParts';
import { joinMeeting as joinCall } from './callStore';

// Meetings of every server here that has calls (design/calls.md 3): those the person made or is
// invited to, asked as the app opens and again as the live channel says they changed, and the
// meeting whose window is open. Their times are worked out here, as the server works them out.

/** A meeting, with the server it is on. */
export interface Meeting extends MeetingInfo {
  url: string;
}

interface Snapshot {
  meetings: Meeting[];
  /** The meeting whose window is open, by its server and id. */
  open: { url: string; id: string } | null;
  /** Meetings read one by one (a notification's, a call's) that are not in the list. */
  others: Meeting[];
}

let snapshot: Snapshot = { meetings: [], open: null, others: [] };
const listeners = new Set<() => void>();
const lists = new Map<string, Meeting[]>();
const asked = new Set<string>();

function set(change: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const read = () => snapshot;
export const useMeetingsSnapshot = () => useSyncExternalStore(subscribe, read);

/** The servers here where meetings are: calls on. */
const servers = () => chats.read().servers.filter((server) => server.calls);
const clientOf = (url: string) => chats.server(url)?.client;

/** Reads a server's meetings again, or every server's. */
export async function refreshMeetings(url?: string) {
  await Promise.all(
    servers()
      .filter((server) => !url || server.url === url)
      .map(async (server) => {
        const client = clientOf(server.url);
        if (!client) return;
        try {
          lists.set(server.url, (await client.meetings()).map((meeting) => ({ ...meeting, url: server.url })));
        } catch {
          // Out of reach: what was read stays, and the next change asks again.
          return;
        }
        set({ meetings: [...lists.values()].flat() });
      }),
  );
}

/** Follows the meetings of every server here: as one comes into Chat, and as the live channel tells of a change. */
export function startMeetings() {
  chats.onMeetings = (url) => {
    void refreshMeetings(url);
    historyChanged(url);
  };
  const look = () => {
    for (const server of servers())
      if (server.ready && !asked.has(server.url)) {
        asked.add(server.url);
        void refreshMeetings(server.url);
      }
  };
  chats.subscribe(look);
  look();
}

/** The meetings of every server, asked again as a view showing them opens. */
export function useMeetings(): Meeting[] {
  useEffect(() => void refreshMeetings(), []);
  return useMeetingsSnapshot().meetings;
}

/** A meeting known here, from the list or read on its own. */
export const meetingOf = (url: string, id: string): Meeting | undefined => snapshot.meetings.find((each) => each.url === url && each.id === id) ?? snapshot.others.find((each) => each.url === url && each.id === id);

/** Reads one meeting; null when it is gone, with why. */
export async function loadMeeting(url: string, id: string): Promise<Meeting | { gone: true } | null> {
  const client = clientOf(url);
  if (!client) return null;
  try {
    const meeting = { ...(await client.meeting(id)), url };
    set({ others: [...snapshot.others.filter((each) => !(each.url === url && each.id === id)), meeting] });
    return meeting;
  } catch (error) {
    const status = (error as { status?: number }).status;
    return status === 404 || status === 410 ? { gone: true } : null;
  }
}

/** The call going on in a meeting: from its conversation's messages here, as they change, else as it was read. */
export function meetingCall(meeting: Meeting): CallState | null {
  const server = chats.read().servers.find((each) => each.url === meeting.url);
  if (server?.messages[meeting.chat]) return callIn(server, meeting.chat);
  return meeting.call;
}

/** Its next time not over, worked out now: a repeating one moves on as each day passes. */
export const nextOf = (meeting: Meeting, now = Date.now()): number | null => meetingTimes(meeting, now, Infinity, 1)[0] ?? null;

// ---------- the window ----------

export const openMeeting = (url: string, id: string) => set({ open: { url, id } });
export const closeMeeting = () => set({ open: null });

/** Opens a meeting's window from its address (a notification's); false for another address. */
export function openMeetingLink(href: string): boolean {
  const link = parseMeetingLink(href);
  if (!link) return false;
  openMeeting(link.server, link.meeting);
  return true;
}

// ---------- making and changing ----------

/** The server new meetings are made on: the first here with calls. */
// shortcut: no choice of server; one with calls is the case for now, a picker when someone has two.
export const meetingServer = (): string | null => servers()[0]?.url ?? null;

function keep(meeting: Meeting) {
  const list = lists.get(meeting.url) ?? [];
  lists.set(meeting.url, [...list.filter((each) => each.id !== meeting.id), meeting]);
  set({ meetings: [...lists.values()].flat() });
}

export async function createMeeting(url: string, input: MeetingInput): Promise<Meeting> {
  const meeting = { ...(await clientOf(url)!.createMeeting(input)), url };
  keep(meeting);
  return meeting;
}

export async function changeMeeting(meeting: Meeting, input: MeetingInput): Promise<Meeting> {
  const changed = { ...(await clientOf(meeting.url)!.changeMeeting(meeting.id, input)), url: meeting.url };
  keep(changed);
  return changed;
}

export async function deleteMeeting(meeting: Meeting) {
  await clientOf(meeting.url)!.deleteMeeting(meeting.id);
  lists.set(meeting.url, (lists.get(meeting.url) ?? []).filter((each) => each.id !== meeting.id));
  set({ meetings: [...lists.values()].flat() });
}

/** Comes into a meeting's call. */
export const joinMeeting = (meeting: Meeting) => joinCall(meeting.url, meeting);

// ---------- in the calendar ----------

const pad = (n: number) => String(n).padStart(2, '0');
const stampOf = (at: number) => {
  const date = new Date(at);
  return `${dayIn(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/** A meeting's calendar: its events say what it is and where it opens. */
export const MEETING_CALENDAR = 'meeting:';
export const isMeetingEvent = (event: Pick<CalendarEvent, 'calendar'>) => event.calendar.startsWith(MEETING_CALENDAR);

/** The meetings' times from `from` to `to` (both days in), as the calendar's events, on this device's clock. */
export function useMeetingEvents(from: string, to: string): CalendarEvent[] {
  const { meetings } = useMeetingsSnapshot();
  return useMemo(() => {
    const start = new Date(`${from}T00:00`).getTime();
    const end = new Date(`${to}T00:00`).getTime() + 86_400_000;
    return meetings.flatMap((meeting) =>
      meetingTimes(meeting, start, end).map((at) => {
        const ends = stampOf(at + meeting.durationMin * 60_000);
        return { id: `${meeting.id}@${at}`, calendar: `${MEETING_CALENDAR}${meeting.url}`, title: meeting.name, day: dayIn(new Date(at)), lastDay: ends.slice(0, 10), start: stampOf(at), end: ends, link: meetingLink(meeting.url, meeting.id) };
      }),
    );
  }, [meetings, from, to]);
}

/** The meeting a calendar's event is of. */
export function meetingOfEvent(event: CalendarEvent): Meeting | undefined {
  const link = parseMeetingLink(event.link);
  return link ? meetingOf(link.server, link.meeting) : undefined;
}
