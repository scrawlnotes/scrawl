import { type ChatInfo, nameMatch } from '@scrawlnotes/core';
import { titleOf } from './ChatFaces';
import { listed } from './chatFilter';
import { notWrittenTo } from './ChatStart';
import type { ChatServer } from './chatStore';

/** Someone or a room found by name from Chat's box (design/chat.md 39): a conversation there is, or a person to write to for the first time. */
export type Found = { server: ChatServer; name: string } & ({ chat: ChatInfo; person?: undefined } | { chat?: undefined; person: { id: string; name: string; space: string } });

/** The people and the rooms with the words typed in their names: those written to last first, then the rest by name. */
export function findByName(servers: ChatServer[], query: string): { people: Found[]; rooms: Found[] } {
  const hit = (each: Found) => nameMatch(each.name, query) !== null;
  const latest = (a: Found, b: Found) => (b.chat?.last?.at ?? 0) - (a.chat?.last?.at ?? 0) || a.name.localeCompare(b.name);
  const people = servers.flatMap((server): Found[] => [
    ...listed(server).filter((chat) => chat.kind === 'direct').map((chat) => ({ server, chat, name: titleOf(chat, server.me) })),
    ...notWrittenTo(server).map((person) => ({ server, person, name: person.name })),
  ]);
  const rooms = servers.flatMap((server): Found[] => [...listed(server).filter((chat) => chat.kind !== 'direct'), ...server.joinable].map((chat) => ({ server, chat, name: chat.name })));
  return { people: people.filter(hit).sort(latest), rooms: rooms.filter(hit).sort(latest) };
}
