import type { ChatInfo } from '@scrawlnotes/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What Chat does on a connection that fails it: a question that did not reach the server is asked
// again, what came meanwhile is told, and a file that stops coming is asked for again.

const URL_ = 'https://scrawl.example.com';

vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = globalThis;
  const heard = new EventTarget();
  g.addEventListener = heard.addEventListener.bind(heard);
  g.removeEventListener = heard.removeEventListener.bind(heard);
  g.document = { visibilityState: 'visible', hasFocus: () => true, addEventListener: () => undefined };
  const kept = new Map<string, string>([
    ['scrawl.servers', JSON.stringify([{ url: 'https://scrawl.example.com', id: 'me', email: 'me@example.com', name: 'Me', role: 'member' }])],
    ['scrawl.serverKey:https://scrawl.example.com', 'key'],
  ]);
  g.localStorage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) };
  g.caches = { open: () => Promise.reject(new Error('no cache')) };
  // The live channel never opens, as behind an office's proxy.
  g.WebSocket = class {
    onclose: (() => void) | null = null;
    readyState = 0;
    close() {}
    send() {}
  };
});

const { store } = await import('./chatStore');
const { isNewRoom } = await import('./chatOpened');

const chat = (lastSeq: number) => ({ id: 'ch-1', kind: 'direct', name: '', members: [], joined: true, lastSeq, readSeq: 0, unread: lastSeq, alerts: lastSeq });
const message = (seq: number) => ({ id: `m-${seq}`, chat: 'ch-1', seq, author: 'mert', body: `Message ${seq}`, files: [], reactions: [], mentions: [], rev: seq, at: seq });
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });

/** What the server answers to what changed, one after another; the last one stays. */
let changes: ((signal: AbortSignal) => Promise<Response>)[];
let file: ((signal: AbortSignal) => Promise<Response>)[];
/** What a room not joined has. */
let room: object[] = [];
const told: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  told.length = 0;
  file = [];
  vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
    const path = String(input).slice(`${URL_}/api/v1`.length);
    if (path === '/server') return Promise.resolve(json({ version: '1', chat: true, push: true }));
    if (path === '/me') return Promise.resolve(json({ id: 'me' }));
    if (path === '/chat') return Promise.resolve(json({ chats: [chat(1)], messages: [], cursor: 1, full: true }));
    if (path.startsWith('/chat/changes')) return (changes.length > 1 ? changes.shift()! : changes[0]!)(init.signal!);
    if (path.startsWith('/chat/ch-2/messages')) return Promise.resolve(json({ messages: room, older: false, newer: false }));
    if (path.startsWith('/chat/files/')) return file.shift()!(init.signal!);
    return Promise.reject(new Error(`Not asked for: ${path}`));
  });
  store.onNew = (_url, each) => (told.push(each.id), true);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Chat on a connection that fails it', () => {
  it('asks again what changed when the question did not reach the server, and tells the latest of what came', async () => {
    changes = [() => Promise.resolve(json({ chats: [chat(1)], messages: [], cursor: 1 }))];
    store.start();
    await vi.advanceTimersByTimeAsync(100);
    expect(store.read().servers[0]!.chats[0]!.lastSeq).toBe(1);
    expect(told).toEqual([]);

    changes = [() => Promise.reject(new TypeError('network')), () => Promise.resolve(json({ chats: [chat(3)], messages: [message(2), message(3)], cursor: 3 }))];
    void store.server(URL_)!.turn();
    await vi.advanceTimersByTimeAsync(100);
    expect(store.read().servers[0]!.chats[0]!.lastSeq).toBe(1);
    // No new message, no click: it comes by itself.
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.read().servers[0]!.messages['ch-1']!.map((each) => each.seq)).toEqual([2, 3]);
    expect(told).toEqual(['m-3']);

    // Asked again: what was told is not told twice, a message changed neither.
    changes = [() => Promise.resolve(json({ chats: [chat(3)], messages: [{ ...message(2), body: 'Edited', rev: 4 }], cursor: 4 }))];
    await store.server(URL_)!.turn();
    expect(told).toEqual(['m-3']);
  });

  it('asks afresh as the app comes back, not behind a question its sleep left unanswered', async () => {
    const never = (signal: AbortSignal) => new Promise<Response>((_, reject) => signal.addEventListener('abort', () => reject(new Error('stopped'))));
    changes = [never, () => Promise.resolve(json({ chats: [chat(4)], messages: [message(4)], cursor: 5 }))];
    void store.server(URL_)!.turn();
    await vi.advanceTimersByTimeAsync(6000);
    expect(store.read().servers[0]!.chats[0]!.lastSeq).toBe(3);
    store.server(URL_)!.wake();
    await vi.advanceTimersByTimeAsync(50);
    expect(store.read().servers[0]!.messages['ch-1']!.at(-1)!.seq).toBe(4);
  });

  it('asks again for a file that stopped coming, not for one refused', async () => {
    const stalls = (signal: AbortSignal) =>
      Promise.resolve(new Response(new ReadableStream({ start: (body) => (body.enqueue(new Uint8Array(3)), signal.addEventListener('abort', () => body.error(new Error('stopped')))) })));
    file = [stalls, () => Promise.resolve(new Response('whole', { headers: { 'Content-Type': 'image/png' } }))];
    const read = store.server(URL_)!.fileBlob('abc', 'image/png');
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await (await read).text()).toBe('whole');
    expect(file).toHaveLength(0);

    file = [() => Promise.resolve(new Response('', { status: 404 }))];
    await expect(store.server(URL_)!.fileBlob('gone')).rejects.toThrow('404');
  });
});

describe('a room read without being in it', () => {
  it('gets its new messages while it is read, asks for them again when opened, and goes when it is not public any more', async () => {
    const open = (lastSeq: number) => ({ ...chat(lastSeq), id: 'ch-2', kind: 'public', joined: false, archived: null });
    const said = (seq: number) => ({ ...message(seq), id: `r-${seq}`, chat: 'ch-2' });
    const one = store.server(URL_)!;
    const seqs = () => one.state.messages['ch-2']?.map((each) => each.seq);
    const turn = async (joinable: object[]) => {
      changes = [() => Promise.resolve(json({ chats: [chat(4)], joinable, messages: [], cursor: 6 }))];
      await one.turn();
      await vi.advanceTimersByTimeAsync(10);
    };
    room = [said(1)];
    await turn([open(1)]);
    one.visit(one.state.joinable[0]!);
    await one.open('ch-2');
    expect(seqs()).toEqual([1]);

    // Something changes elsewhere: they stay, and what was written in it meanwhile comes.
    room = [said(1), said(2)];
    await turn([open(2)]);
    expect(seqs()).toEqual([1, 2]);

    // Opened again with one missing between: nothing is left out unseen.
    room = [said(4), said(5)];
    await one.open('ch-2');
    expect(seqs()).toEqual([4, 5]);

    await turn([]);
    expect(one.state.visiting).toBeNull();
    expect(seqs()).toBeUndefined();
  });

  it('is not new to someone taken out of it', async () => {
    const room = { ...chat(1), id: 'ch-3', kind: 'public', joined: true, archived: null, createdAt: Date.now() } as unknown as ChatInfo;
    const one = store.server(URL_)!;
    const turn = async (chats: object[], joinable: object[]) => {
      changes = [() => Promise.resolve(json({ chats, joinable, messages: [], cursor: 7 }))];
      await one.turn();
    };
    const out = { ...room, joined: false };
    expect(isNewRoom(URL_, out)).toBe(true);
    await turn([chat(4), room], []);
    await turn([chat(4)], [out]);
    expect(isNewRoom(URL_, out)).toBe(false);
  });
});
