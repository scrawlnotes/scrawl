import { type CallState, type ChatInfo, type ChatPerson, meetingTimes } from '@scrawlnotes/core';
import { namesOf, others } from '../ChatFaces';
import { spacesOf } from '../ChatRooms';
import type { ChatServer } from '../chatStore';
import { callIn, isRinging, lastCallIn } from './callStore';
import type { Meeting } from './meetingStore';

// What the Calls screen, the sidebar's live rows and the phone's strip show (design/calls.md 18):
// who can be called, what goes on now, and the meetings to come.

/** A meeting can be come into from anywhere this long before it, and this long after its start with no one in it. */
const SOON_MS = 5 * 60_000;
const LATE_MS = 10 * 60_000;
/** A session opened up to this long before a meeting's time is that time's. */
const EARLY_MS = 15 * 60_000;

/** Someone a space is shared with, on the server that has them. */
export interface Mate extends ChatPerson {
  url: string;
  /** The server has calls: they can be called. */
  calls: boolean;
  /** Uses Scrawl now. */
  online: boolean;
  /** The spaces shared with them, by name. */
  spaces: string[];
}

/** Everyone a space is shared with: those using Scrawl now first, then the last written to, then by name. Someone on two servers is on the one with calls. */
export function matesOf(servers: ChatServer[]): Mate[] {
  const people = new Map<string, Mate & { at: number }>();
  for (const server of [...servers].sort((a, b) => Number(b.calls) - Number(a.calls))) {
    const written = new Map(server.chats.flatMap((chat) => (chat.kind === 'direct' && others(chat, server.me).length === 1 ? [[others(chat, server.me)[0]!.id, chat.last?.at ?? 0] as const] : [])));
    for (const space of spacesOf(server))
      for (const person of space.people) {
        if (person.id === server.me) continue;
        const known = people.get(person.id);
        if (known) known.spaces.push(space.name);
        else people.set(person.id, { ...person, url: server.url, calls: server.calls, online: server.active.includes(person.id), spaces: [space.name], at: written.get(person.id) ?? 0 });
      }
  }
  return [...people.values()].sort((a, b) => Number(b.online) - Number(a.online) || b.at - a.at || a.name.localeCompare(b.name));
}

/** A call or a meeting going on in a conversation here. */
export interface Going {
  url: string;
  chat: string;
  call: CallState;
  name: string;
  kind: 'meeting' | 'room' | 'private' | 'direct';
  /** Its meeting's id. */
  meeting: string | null;
  /** The room's space, or who made the meeting. */
  sub: string;
  /** Who is in it. */
  people: ChatPerson[];
  /** Its conversation is muted: it is listed, and shown nowhere else. */
  muted: boolean;
}

const kindOf = (chat: ChatInfo): Going['kind'] => (chat.kind === 'direct' ? 'direct' : chat.kind === 'private' ? 'private' : 'room');

/** What goes on now, the first started first; a call still ringing is its own card, not here. */
export function goingOn(servers: ChatServer[], meetings: Meeting[], now = Date.now()): Going[] {
  const going: Going[] = [];
  for (const server of servers) {
    if (!server.calls) continue;
    const nameOf = namesOf(server);
    const mine = meetings.filter((meeting) => meeting.url === server.url);
    const add = (chat: ChatInfo | undefined, meeting: Meeting | undefined, call: CallState | null) => {
      if (!call || isRinging(call)) return;
      going.push({
        url: server.url,
        chat: call.chat,
        call,
        name: meeting?.name ?? (chat!.kind === 'direct' ? others(chat!, server.me).map((person) => person.name).join(', ') : chat!.name),
        kind: meeting || chat!.meeting ? 'meeting' : kindOf(chat!),
        meeting: meeting?.id ?? chat?.meeting ?? null,
        sub: meeting ? (meeting.people.find((person) => person.id === meeting.by)?.name ?? '') : chat!.kind === 'direct' ? '' : chat!.spaceName,
        people: call.in.map((id) => ({ id, name: call.guests?.find((guest) => guest.id === id)?.name ?? nameOf(id) })),
        muted: !!chat && (chat.notify === 'off' || (chat.mutedUntil ?? 0) > now),
      });
    };
    // A meeting's call is known with it, before its conversation is read here.
    for (const meeting of mine) add(server.chats.find((chat) => chat.id === meeting.chat), meeting, server.messages[meeting.chat] ? callIn(server, meeting.chat) : meeting.call);
    for (const chat of server.chats) if (!mine.some((meeting) => meeting.chat === chat.id)) add(chat, undefined, callIn(server, chat.id));
  }
  return going.sort((a, b) => a.call.startedAt - b.call.startedAt);
}

/** A meeting to come: its next time, null for a link for later. */
export interface Coming {
  meeting: Meeting;
  at: number | null;
}

/** The meetings to come, the next first, then the links for later. One held already goes on to its next time. */
export function comingUp(servers: ChatServer[], meetings: Meeting[], going: Going[], now = Date.now()): Coming[] {
  return meetings
    .filter((meeting) => !going.some((each) => each.url === meeting.url && each.meeting === meeting.id))
    .flatMap((meeting): Coming[] => {
      if (meeting.startsAt === null) return [{ meeting, at: null }];
      const next = (from: number) => meetingTimes(meeting, from, Infinity, 1)[0] ?? null;
      let at = next(now);
      const server = servers.find((each) => each.url === meeting.url);
      const last = server && lastCallIn(server, meeting.chat);
      if (at !== null && last && last.startedAt >= at - EARLY_MS) at = next(at + meeting.durationMin * 60_000);
      return at === null ? [] : [{ meeting, at }];
    })
    .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || a.meeting.name.localeCompare(b.meeting.name));
}

/** Whether a meeting is about to start, or has started with no one in it yet. */
export const isSoon = ({ at }: Coming, now = Date.now()) => at !== null && at - now <= SOON_MS && now - at <= LATE_MS;
