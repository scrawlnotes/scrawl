import type { ChatInfo, ChatMessage } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';
import { isNewRoom, roomsTold, seeRoom, withRooms } from './chatOpened';
import type { ChatServer } from './chatStore';

const room = (id: string, over: Partial<ChatInfo> = {}) => ({ id, kind: 'public', space: 'acme', general: false, archived: null, joined: false, createdAt: 0, ...over }) as ChatInfo;
const message = (id: string, at: number) => ({ id, at }) as ChatMessage;
const ids = (told: ReturnType<typeof withRooms>) => told.map((each) => each.room?.id ?? each.message!.id);

describe('a public room opened in a space', () => {
  it('is new for a week, until it is looked at here or joined', () => {
    const url = 'https://a.test';
    const day = 86_400_000;
    expect(isNewRoom(url, room('mobile', { createdAt: Date.now() - day }))).toBe(true);
    expect(isNewRoom(url, room('mobile', { createdAt: Date.now() - 8 * day }))).toBe(false);
    expect(isNewRoom(url, room('mobile', { createdAt: Date.now(), joined: true }))).toBe(false);
    seeRoom(url, 'mobile');
    expect(isNewRoom(url, room('mobile', { createdAt: Date.now() - day }))).toBe(false);
    expect(isNewRoom('https://b.test', room('mobile', { createdAt: Date.now() - day }))).toBe(true);
  });

  it('is told of in its own space’s general room, joined or not, and nowhere else', () => {
    const general = room('general', { general: true, joined: true });
    const server = {
      chats: [general, room('dev', { joined: true, createdAt: 2 }), room('founders', { kind: 'private', joined: true }), room('other', { space: 'ozbi', joined: true })],
      joinable: [room('mobile', { createdAt: 1 }), room('events', { space: 'ozbi' })],
    } as unknown as ChatServer;
    expect(roomsTold(server, general).map((each) => each.id)).toEqual(['mobile', 'dev']);
    expect(roomsTold(server, server.chats[1]!)).toEqual([]);
  });

  it('is put among the messages by its time; one outside those drawn waits for them', () => {
    const messages = [message('m1', 10), message('m2', 20)];
    const rooms = [room('before', { createdAt: 5 }), room('among', { createdAt: 15 }), room('after', { createdAt: 25 })];
    expect(ids(withRooms(messages, rooms, true, true))).toEqual(['before', 'm1', 'among', 'm2', 'after']);
    expect(ids(withRooms(messages, rooms, false, false))).toEqual(['m1', 'among', 'm2']);
    expect(ids(withRooms([], rooms, true, true))).toEqual(['before', 'among', 'after']);
  });
});
