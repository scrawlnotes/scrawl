import type { ChatInfo } from '@scrawlnotes/core';
import { describe, expect, it, vi } from 'vitest';
import { findByName } from './chatFind';
import type { ChatServer } from './chatStore';

// What the faces bring needs a browser as it loads; finding needs none of it.
vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis, addEventListener: () => undefined });
});

const person = (id: string, name: string) => ({ id, name });
const me = person('me', 'Kaan');
const elif = person('elif', 'Elif Demir');
const deniz = person('deniz', 'Deniz Aydın');
const ozturk = person('can', 'Can Öztürk');

function chat(id: string, over: Partial<ChatInfo>): ChatInfo {
  return {
    id, kind: 'public', space: 's', spaceName: 'Scrawl', name: id, topic: '', general: false, createdBy: 'me', createdAt: 0, archived: null,
    members: [], gone: [], lastSeq: 0, last: null, joined: true, readSeq: 0, notify: 'all', hidden: false, unread: 0, alerts: 0, reads: null, ...over,
  };
}

const server = {
  url: 'https://a.test',
  me: 'me',
  chats: [
    chat('general', { general: true, members: [me, elif, deniz, ozturk] }),
    chat('design', {}),
    chat('demo-old', { archived: 1 }),
    chat('standup-demo', { meeting: 'm' } as Partial<ChatInfo>),
    chat('d-elif', { kind: 'direct', space: null, name: '', members: [me, elif], last: { at: 5 } as ChatInfo['last'] }),
  ],
  joinable: [chat('dev', { joined: false })],
} as unknown as ChatServer;

const names = (query: string) => {
  const { people, rooms } = findByName([server], query);
  return [people.map((each) => each.name), rooms.map((each) => each.name)];
};

describe('finding someone or a room from the box', () => {
  it('has the one written to first, then someone never written to, and the rooms, those not joined too', () => {
    expect(names('de')).toEqual([['Elif Demir', 'Deniz Aydın'], ['design', 'dev']]);
    const { people } = findByName([server], 'de');
    expect([people[0]!.chat?.id, people[1]!.person?.id]).toEqual(['d-elif', 'deniz']);
  });

  it('finds without the accents, by a surname, and nothing by what only messages have', () => {
    expect(names('ozturk')).toEqual([['Can Öztürk'], []]);
    expect(names('atlas')).toEqual([[], []]);
    expect(names(' ')).toEqual([[], []]);
  });
});
