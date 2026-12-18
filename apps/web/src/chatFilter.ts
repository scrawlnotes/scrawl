import type { ChatInfo } from '@scrawlnotes/core';
import type { ChatServer } from './chatStore';

// What Chat's list shows (design/chat.md 30): the chips' kind, and one space chosen over them. A
// space's rooms are its own; a direct message is in a space when everyone else in it is.

/** Which conversations the list shows: all, the ones with something unread, the rooms, the direct messages. */
export type Chip = 'all' | 'unread' | 'rooms' | 'direct';
export const CHIPS: Chip[] = ['all', 'unread', 'rooms', 'direct'];

/** A space chosen over the list, on its server. */
export interface Where {
  url: string;
  space: string;
}

/** A space to choose: its name, what is unread and tells in it, its rooms in the list and its people. */
export interface SpaceChoice extends Where {
  name: string;
  alerts: number;
  rooms: number;
  people: number;
}

/** The conversations a list shows of a server: neither hidden nor archived, nor a meeting's (design/calls.md 3.7). */
export const listed = (server: ChatServer) => server.chats.filter((chat) => !chat.hidden && chat.archived === null && !chat.meeting);

/** A space's people, those still in its general room; none known when that room is not on this device. */
function peopleIn(server: ChatServer, space: string): Set<string> | null {
  const general = server.chats.find((chat) => chat.general && chat.space === space);
  return general ? new Set(general.members.filter((person) => !general.gone.includes(person.id)).map((person) => person.id)) : null;
}

/**
 * Whether a conversation is in a space: a room is in its own; a direct message when everyone else
 * in it is in the space, so a two-person one is in every space shared with that person. One with
 * this person's own agent is in every space, as is one whose space's people are not known yet.
 */
export function inSpace(server: ChatServer, chat: ChatInfo, space: string): boolean {
  if (chat.kind !== 'direct') return chat.space === space;
  if (chat.agent) return true;
  const people = peopleIn(server, space);
  return !people || chat.members.every((person) => person.id === server.me || people.has(person.id));
}

/** Whether a conversation is of the chip's kind. */
export function fits(chat: ChatInfo, chip: Chip): boolean {
  return chip === 'unread' ? chat.unread > 0 : chip === 'rooms' ? chat.kind !== 'direct' : chip === 'direct' ? chat.kind === 'direct' : true;
}

/** Whether a conversation is shown with a space chosen: on its server and in it; with none, all are. */
export const within = (where: Where | null, server: ChatServer, chat: ChatInfo) => !where || (where.url === server.url && inSpace(server, chat, where.space));

/** The spaces to choose, by server and then by name. */
export function spaceChoices(servers: ChatServer[]): SpaceChoice[] {
  return servers.flatMap((server) => {
    const shown = listed(server);
    return server.chats
      .filter((chat) => chat.general && chat.space)
      .map((general) => {
        const space = general.space!;
        const mine = shown.filter((chat) => inSpace(server, chat, space));
        return {
          url: server.url,
          space,
          name: general.spaceName || space,
          alerts: mine.reduce((sum, chat) => sum + chat.alerts, 0),
          rooms: mine.filter((chat) => chat.kind !== 'direct').length,
          people: general.members.filter((person) => person.id !== server.me && !general.gone.includes(person.id)).length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

// The faces' colours (hue.ts) in the order spaces take them; the last, a teal, is close to the green.
const SPACE_HUES = [0, 3, 2, 1, 4, 5];

/**
 * Each space's colour, by `url space`: handed out in turn, the oldest space first, so that no two
 * are alike up to six and every device of a person has the same.
 */
export function spaceHues(servers: ChatServer[]): Map<string, number> {
  const generals = servers.flatMap((server) => server.chats.filter((chat) => chat.general && chat.space).map((chat) => ({ key: `${server.url} ${chat.space}`, at: chat.createdAt })));
  generals.sort((a, b) => a.at - b.at || (a.key < b.key ? -1 : 1));
  return new Map(generals.map(({ key }, index) => [key, SPACE_HUES[index % SPACE_HUES.length]!]));
}

/** A space's two letters: its first two words' first, or its only word's first two. */
export function spaceLetters(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [name];
  const [first, second] = words.map((word) => [...word]);
  return (second ? [first![0], second[0]] : first!.slice(0, 2)).join('').toUpperCase();
}

/** Whether something unread that tells is outside the space chosen: the chip says so with a dot. */
export function alertsElsewhere(servers: ChatServer[], where: Where | null): boolean {
  return !!where && servers.some((server) => listed(server).some((chat) => chat.alerts > 0 && !within(where, server, chat)));
}

const CHIP = 'scrawl.chatChip';
const SPACE = 'scrawl.chatSpace';
const FOLDED = 'scrawl.chatFolded';

/** The headings folded on this device: `url space`, or `url direct` for Direct messages. */
export function loadFolded(): Set<string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(FOLDED) ?? '[]');
    return new Set(Array.isArray(kept) ? kept.filter((each): each is string => typeof each === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveFolded(folded: Set<string>) {
  try {
    localStorage.setItem(FOLDED, JSON.stringify([...folded]));
  } catch {
    // Not kept; every heading is open next time.
  }
}

/** The chip chosen on this device, one of those offered, else All. */
export function loadChip(offered: Chip[] = CHIPS): Chip {
  try {
    const kept = localStorage.getItem(CHIP) as Chip | null;
    return kept && offered.includes(kept) ? kept : 'all';
  } catch {
    return 'all';
  }
}

export function saveChip(chip: Chip) {
  try {
    localStorage.setItem(CHIP, chip);
  } catch {
    // Not kept; the list opens on All next time.
  }
}

/** The space chosen on this device, as `url space`; none when nothing is kept. */
export function loadSpace(): Where | null {
  try {
    const kept = localStorage.getItem(SPACE);
    const at = kept?.lastIndexOf(' ') ?? -1;
    return kept && at > 0 ? { url: kept.slice(0, at), space: kept.slice(at + 1) } : null;
  } catch {
    return null;
  }
}

export function saveSpace(where: Where | null) {
  try {
    if (where) localStorage.setItem(SPACE, `${where.url} ${where.space}`);
    else localStorage.removeItem(SPACE);
  } catch {
    // Not kept; the list opens on All spaces next time.
  }
}

/**
 * The space a list uses: the one kept, while it is still one to choose and there are two or more;
 * otherwise none, All spaces.
 */
export function chosen(where: Where | null, choices: SpaceChoice[]): Where | null {
  if (!where || choices.length < 2) return null;
  return choices.some((each) => each.url === where.url && each.space === where.space) ? where : null;
}
