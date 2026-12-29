import type { ChatInfo, ChatMessage } from '@scrawlnotes/core';
import type { ChatServer } from './chatStore';

// The public rooms of a space (design/chat.md 33): those someone is not in are faint in the list,
// with a dot while new, and the space's general room says of each who opened it and when. That line
// is not a message: it is drawn from the room itself, so it makes nothing unread, tells no one, and
// goes with the room.

/** How long a room is new, unless it is opened before. */
const NEW_MS = 7 * 24 * 60 * 60 * 1000;
const SEEN = 'scrawl.chatSeenRooms';

// shortcut: which rooms were looked at is kept on each device, so a dot goes on each by itself; keep it on the server if that is met.
let seen: Map<string, number> | null = null;
function seenRooms(): Map<string, number> {
  if (seen) return seen;
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SEEN) ?? '{}');
    seen = new Map(kept && typeof kept === 'object' ? Object.entries(kept).filter((each): each is [string, number] => typeof each[1] === 'number') : []);
  } catch {
    seen = new Map();
  }
  return seen;
}

/** A room looked at on this device, or left: it is not new here any more. */
export function seeRoom(url: string, room: string) {
  const rooms = seenRooms();
  rooms.set(`${url} ${room}`, Date.now());
  // Seen longer ago than a room is new, it is not new anyway.
  for (const [key, at] of rooms) if (Date.now() - at > NEW_MS) rooms.delete(key);
  try {
    localStorage.setItem(SEEN, JSON.stringify(Object.fromEntries(rooms)));
  } catch {
    // Not kept: the dot is back when the app opens again.
  }
}

/** Whether a room someone is not in has the dot: opened this week, and not looked at here. */
export const isNewRoom = (url: string, room: ChatInfo) => !room.joined && Date.now() - room.createdAt < NEW_MS && !seenRooms().has(`${url} ${room.id}`);

/** The rooms a general room tells of: its space's other public ones, joined or not. */
export function roomsTold(server: ChatServer, chat: ChatInfo): ChatInfo[] {
  if (!chat.general) return [];
  return [...server.chats, ...server.joinable].filter((room) => room.kind === 'public' && !room.general && room.archived === null && room.space === chat.space).sort((a, b) => a.createdAt - b.createdAt);
}

export type Told = { at: number; message: ChatMessage; room?: undefined } | { at: number; room: ChatInfo; message?: undefined };

/**
 * The messages drawn with the rooms opened among them, by time. `whole`: nothing is before the
 * first message drawn, `toEnd`: nothing after the last; else a room opened out there waits for them.
 */
export function withRooms(messages: ChatMessage[], rooms: ChatInfo[], whole: boolean, toEnd: boolean): Told[] {
  const first = messages[0]?.at ?? 0;
  const last = messages.at(-1)?.at ?? 0;
  const told: Told[] = [];
  const waiting = rooms.filter((room) => (whole || room.createdAt >= first) && (toEnd || room.createdAt < last));
  for (const message of messages) {
    while (waiting.length && waiting[0]!.createdAt < message.at) told.push({ at: waiting[0]!.createdAt, room: waiting.shift()! });
    told.push({ at: message.at, message });
  }
  return [...told, ...waiting.map((room) => ({ at: room.createdAt, room }))];
}
