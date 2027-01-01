import { createHash, createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { meetingTimes, ServerAccount } from '@scrawlnotes/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { type CallState, RING_AGAIN_MS, RING_MS } from './calls';
import { callLine } from './chat';
import { type Config, configFromEnv } from './config';
import type { LiveSocket } from './live';
import { type CallServer, isLiveKitNews, LiveKit, liveKitConfig, type LiveKitKeys, liveKitToken } from './livekit';
import type { PushPayload, Sender } from './push';
import { makeServer } from './server';

// Calls (design/calls.md 11): who may come in, ringing and what stops it, a missed call, the
// call's message, LiveKit's news, people taken out, a restart, the signal passing through, and
// LiveKit as a process. LiveKit itself is a fake here; the e2e tests run the real one.

const URL = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const OTHER = 'sp-otherrrr';
const PASSWORD = 'a long password';
const KAAN = 'person-kaan-01';
const MERT = 'person-mert';
const ELIF = 'person-elif';
const DENIZ = 'person-deniz';
const KEYS: LiveKitKeys = { key: 'scrawl-test', secret: 'a-secret-of-forty-three-characters-or-so-xx' };
const closers: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** LiveKit as the calls see it: up, with the server's key, and what it was asked. */
function fakeLiveKit() {
  return { up: true as boolean, keys: KEYS, removed: [] as string[], deleted: [] as string[], removeParticipant: async function (room: string, identity: string) { this.removed.push(`${room} ${identity}`); }, deleteRoom: async function (room: string) { this.deleted.push(room); } } satisfies CallServer & { removed: string[]; deleted: string[] };
}

/** Kaan owns the server; Mert and Elif are in Acme with him; Deniz only in Other. */
async function start(options: { livekit?: ReturnType<typeof fakeLiveKit> | null } = {}) {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-calls-'));
  let clock = Date.UTC(2026, 11, 3, 10, 0);
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: true, callsIp: null };
  const pushes: { endpoint: string; payload: PushPayload; ttl: number }[] = [];
  const sender: Sender = async (subscription, payload, sent) => {
    pushes.push({ endpoint: subscription.endpoint, payload: JSON.parse(payload) as PushPayload, ttl: sent.TTL });
    return { statusCode: 201 };
  };
  const waits: { run: () => void; ms: number }[] = [];
  const livekit = options.livekit === undefined ? fakeLiveKit() : options.livekit;
  const server = makeServer(config, { now: () => clock, sender, callServer: livekit, later: (run, ms) => (waits.push({ run, ms }), setTimeout(() => undefined, 0)) });
  closers.push(() => {
    server.calls.stop();
    server.push.stop();
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const as = (token: string | null) => new ServerAccount({ url: URL, token: () => token, fetch });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const response = await server.app.request(`${URL}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  const { token: kaan } = await as(null).setUp({ name: 'Kaan Arslan', email: 'kaan@example.com', password: PASSWORD, person: KAAN, device: 'Laptop' });
  await as(kaan).openSpace(ACME, 'Acme');
  await as(kaan).openSpace(OTHER, 'Other');
  const invited = async (space: string, name: string) => {
    const { link } = await as(kaan).invite(space);
    return (await as(null).accept(link.split('/').pop()!, { name, email: `${name.toLowerCase()}@example.com`, password: PASSWORD, person: `person-${name.toLowerCase()}`, device: 'Phone' })).token;
  };
  const mert = await invited(ACME, 'Mert');
  const elif = await invited(ACME, 'Elif');
  const deniz = await invited(OTHER, 'Deniz');
  // Everyone has a phone that takes pushes, and a computer on the live channel that hears.
  const events = new Map<string, { type: string; [key: string]: unknown }[]>();
  for (const [token, account] of [[kaan, KAAN], [mert, MERT], [elif, ELIF]] as const) {
    await call(token, 'POST', '/push/subscriptions', { endpoint: `https://push.example.com/${account}`, keys: { p256dh: 'BKey', auth: 'auth' } });
    const socket: LiveSocket = { account, device: `computer-of-${account}`, send: (text) => events.get(account)!.push(JSON.parse(text)), close: () => undefined };
    events.set(account, []);
    server.live.add(socket);
  }
  /** What someone's computer heard of calls. */
  const heard = (account: string) => events.get(account)!.filter((event) => ['ring', 'ring-stop', 'call'].includes(event.type));
  /** LiveKit's news, signed as LiveKit signs it, from this computer. */
  const hook = async (news: object, options: { key?: LiveKitKeys; from?: string } = {}) => {
    const body = JSON.stringify(news);
    const response = await server.app.request(
      `${URL}/api/v1/calls/hook`,
      { method: 'POST', headers: { Authorization: newsToken(options.key ?? KEYS, body, clock), 'Content-Type': 'application/webhook+json' }, body },
      { incoming: { socket: { remoteAddress: options.from ?? '127.0.0.1' } } },
    );
    return response.status;
  };
  /** What someone's computer was told of cards, tasks and meetings. */
  const notices = (account: string) => events.get(account)!.filter((event) => event.type === 'notice');
  return { server, data, livekit, pushes, waits, call, kaan, mert, elif, deniz, heard, hook, notices, events: (account: string) => events.get(account)!, now: () => clock, later: (ms: number) => (clock += ms) };
}

/** LiveKit's webhook token: its key, signed with its secret, with the body's SHA-256. */
function newsToken(keys: LiveKitKeys, body: string, now: number): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const head = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: keys.key, nbf: Math.floor(now / 1000) - 5, exp: Math.floor(now / 1000) + 300, sha256: createHash('sha256').update(body).digest('base64') })}`;
  return `${head}.${createHmac('sha256', keys.secret).update(head).digest('base64url')}`;
}

const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { iss: string; sub: string; name: string; exp: number; nbf: number; video: { room: string; roomJoin: boolean } };

/** Lets the 45 seconds of every ringing call run out now. */
const ringRunsOut = (s: { waits: { run: () => void; ms: number }[] }) => {
  for (const { run } of s.waits.splice(0).filter((wait) => wait.ms === RING_MS)) run();
};

describe('who comes into a call', () => {
  it('gives a token to those in the direct message only, and in a room to those in its space', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const started = await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, { video: true });
    expect(started.status).toBe(200);
    expect(started.body.url).toBe('wss://kaan.scrawlnotes.com/api/v1/calls');
    expect(started.body.call).toMatchObject({ chat: dm.id, video: true, by: KAAN, rung: [MERT], in: [], endedAt: null });
    const claims = claimsOf(started.body.token);
    expect(claims).toMatchObject({ iss: KEYS.key, sub: KAAN, name: 'Kaan Arslan', video: { room: started.body.call.id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true } });
    expect(claims.exp - claims.nbf).toBe(610);
    const id = started.body.call.id as string;
    expect(id).toMatch(/^ca-[0-9a-f]{20}$/);

    expect(claimsOf((await s.call(s.mert, 'POST', `/calls/${id}/join`)).body.token).sub).toBe(MERT);
    // Elif is not in it: the call is not there for her.
    expect((await s.call(s.elif, 'POST', `/calls/${id}/join`)).body.error.code).toBe('no-call');
    expect((await s.call(s.elif, 'GET', `/calls/${id}`)).status).toBe(404);

    // A public room's call: everyone in its space comes in, without joining the room; no one else.
    const design = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: 'design', kind: 'public' })).body;
    const roomCall = (await s.call(s.kaan, 'POST', `/chat/${design.id}/calls`, {})).body.call;
    expect(roomCall).toMatchObject({ video: false, rung: [] });
    expect((await s.call(s.elif, 'POST', `/calls/${roomCall.id}/join`)).status).toBe(200);
    expect((await s.call(s.deniz, 'POST', `/calls/${roomCall.id}/join`)).status).toBe(404);
    // Starting one is as writing there: not in a room one has not joined.
    const other = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: 'other', kind: 'public' })).body;
    expect((await s.call(s.mert, 'POST', `/chat/${other.id}/calls`, {})).body.error.code).toBe('not-member');
  });

  it('starts one call a conversation, takes twenty people, and is off without LiveKit', async () => {
    const s = await start();
    const general = ((await s.call(s.kaan, 'GET', '/chat')).body.chats as { id: string; general: boolean; space: string }[]).find((chat) => chat.general && chat.space === ACME)!;
    const first = (await s.call(s.kaan, 'POST', `/chat/${general.id}/calls`, {})).body.call;
    // Starting again comes into the one going on.
    const again = await s.call(s.mert, 'POST', `/chat/${general.id}/calls`, { video: true });
    expect(again.body.call.id).toBe(first.id);
    expect(claimsOf(again.body.token).sub).toBe(MERT);

    for (const identity of [KAAN, MERT, 'person-stranger']) expect(await s.hook({ event: 'participant_joined', room: { name: first.id }, participant: { identity } })).toBe(204);
    // Someone not in the space is taken out as they come.
    expect(s.livekit!.removed).toEqual([`${first.id} person-stranger`]);
    expect((await s.call(s.kaan, 'GET', `/calls/${first.id}`)).body.in).toEqual([KAAN, MERT]);
    // Twenty in: the twenty-first is told it is full.
    for (let n = 0; n < 18; n++) s.server.db.prepare('INSERT INTO call_people (call_id, identity, joined_at) VALUES (?, ?, 1)').run(first.id, `person-${n}`);
    expect((await s.call(s.elif, 'POST', `/calls/${first.id}/join`)).body.error.code).toBe('full');
    // One already in comes in again, as from another device.
    expect((await s.call(s.mert, 'POST', `/calls/${first.id}/join`)).status).toBe(200);

    // Ten calls a minute, each person: the general room's and nine more.
    for (let n = 0; n < 9; n++) {
      const room = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: `room-${n}`, kind: 'public' })).body;
      expect((await s.call(s.kaan, 'POST', `/chat/${room.id}/calls`, {})).status).toBe(200);
    }
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT, ELIF] })).body;
    expect((await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body.error.code).toBe('too-many');
    s.later(60_000);
    expect((await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).status).toBe(200);

    s.livekit!.up = false;
    expect((await s.call(s.mert, 'POST', `/chat/${dm.id}/calls`, {})).body.error.code).toBe('calls-off');
    expect(await (await s.server.app.request(`${URL}/api/v1/server`)).json()).toMatchObject({ calls: false });
    s.livekit!.up = true;
    expect(await (await s.server.app.request(`${URL}/api/v1/server`)).json()).toMatchObject({ calls: true });
  });
});

describe('ringing', () => {
  it('rings the other in a direct message on every device, and stops when one answers', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, { video: true })).body;
    expect(s.heard(MERT).filter((event) => event.type === 'ring')).toEqual([{ type: 'ring', call: call.id, chat: dm.id, from: KAAN, video: true }]);
    expect(s.heard(KAAN).some((event) => event.type === 'ring')).toBe(false);
    // His phone, not in use, gets a push that waits no longer than the call rings.
    expect(s.pushes).toEqual([
      { endpoint: `https://push.example.com/${MERT}`, ttl: 45, payload: expect.objectContaining({ title: '📞 Kaan Arslan', body: 'Incoming video call', tag: `call:${call.id}`, call: call.id, chat: dm.id, href: `scrawl:chat/${encodeURIComponent(URL)}/${dm.id}/` }) },
    ]);

    // He answers on his phone: his computer stops ringing; the call is answered and stays after 45 seconds.
    await s.call(s.mert, 'POST', `/calls/${call.id}/join`);
    expect(s.heard(MERT).filter((event) => event.type === 'ring-stop')).toEqual([{ type: 'ring-stop', call: call.id, why: 'answered' }]);
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: KAAN } });
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: MERT } });
    ringRunsOut(s);
    const now = (await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body;
    expect(now).toMatchObject({ in: [KAAN, MERT], joined: [KAAN, MERT], endedAt: null });
    expect(now.answeredAt).not.toBeNull();
    // A call of two ends as one of them goes.
    s.later(60_000);
    await s.hook({ event: 'participant_left', room: { name: call.id }, participant: { identity: MERT } });
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body).toMatchObject({ in: [], joined: [KAAN, MERT] });
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.endedAt).not.toBeNull();
    expect(s.livekit!.deleted).toEqual([call.id]);
    expect(s.heard(KAAN).at(-1)).toMatchObject({ type: 'call', call: { id: call.id, in: [] } });
    // No missed call: one push only, the ring.
    expect(s.pushes).toHaveLength(1);
    // Its export says it in a line (design/calls.md 9).
    expect(s.server.chats.exportOf(KAAN, dm.id, 'UTC').entries[0]!.text).toContain('*Call · 1 min · Kaan Arslan, Mert*');
  });

  it('makes a call no one answers in 45 seconds a missed call, which tells', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body;
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: KAAN } });
    s.pushes.length = 0;
    s.later(RING_MS);
    ringRunsOut(s);
    expect(s.heard(MERT).filter((event) => event.type === 'ring-stop')).toEqual([{ type: 'ring-stop', call: call.id, why: 'missed' }]);
    expect(s.livekit!.deleted).toEqual([call.id]);
    const message = (await s.call(s.mert, 'GET', `/chat/${dm.id}/messages`)).body.messages.at(-1);
    expect(message).toMatchObject({ body: '', author: KAAN, call: { id: call.id, answeredAt: null, rung: [MERT], in: [] } });
    expect(message.call.endedAt).not.toBeNull();
    expect(s.pushes).toEqual([{ endpoint: `https://push.example.com/${MERT}`, ttl: 86400, payload: expect.objectContaining({ title: '💬 Kaan Arslan', body: 'Missed call', chat: dm.id, count: 1 }) }]);
    // Not unread, and it stays as the call made it.
    expect(((await s.call(s.mert, 'GET', '/chat')).body.chats as { id: string; unread: number }[]).find((chat) => chat.id === dm.id)!.unread).toBe(0);
    expect((await s.call(s.kaan, 'PATCH', `/chat/messages/${message.id}`, { body: 'Hi' })).body.error.code).toBe('call');
    expect((await s.call(s.kaan, 'DELETE', `/chat/messages/${message.id}`)).body.error.code).toBe('call');
    expect((await s.call(s.mert, 'PUT', `/chat/messages/${message.id}/reactions/${encodeURIComponent('👍')}`)).body.error.code).toBe('call');
    expect((await s.call(s.mert, 'POST', `/chat/${dm.id}/messages`, { id: 'm-reply-001', body: 'Sorry', replyTo: message.id })).body.error.code).toBe('call');
    // Ended, it takes no one in.
    expect((await s.call(s.mert, 'POST', `/calls/${call.id}/join`)).body.error.code).toBe('ended');
    expect(s.server.chats.exportOf(MERT, dm.id, 'UTC').entries[0]!.text).toContain('*Missed call*');
  });

  it('ends a call the other declines, and tells no one of a missed call', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body;
    s.pushes.length = 0;
    expect((await s.call(s.mert, 'POST', `/calls/${call.id}/decline`)).status).toBe(204);
    expect(s.heard(MERT).filter((event) => event.type === 'ring-stop')).toEqual([{ type: 'ring-stop', call: call.id, why: 'declined' }]);
    const after = (await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body;
    expect(after).toMatchObject({ declined: [MERT], answeredAt: null });
    expect(after.endedAt).not.toBeNull();
    expect(s.heard(KAAN).at(-1)).toMatchObject({ type: 'call', call: { id: call.id, declined: [MERT] } });
    expect(s.pushes).toEqual([]);
  });

  it('pushes its ring again every 10 seconds to those it still rings, for as long as it rings', async () => {
    const s = await start();
    const group = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT, ELIF] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${group.id}/calls`, { video: true })).body;
    /** The next 10 seconds: whose phones its push rang again, and how long it waits for them. */
    const again = () => {
      const at = s.waits.findIndex((wait) => wait.ms === RING_AGAIN_MS);
      expect(at).toBeGreaterThanOrEqual(0);
      s.pushes.length = 0;
      s.waits.splice(at, 1)[0]!.run();
      return s.pushes.map((each) => `${each.endpoint.split('/').pop()} ${each.ttl}`).sort();
    };
    expect(again()).toEqual([`${ELIF} 35`, `${MERT} 35`]);
    expect(s.pushes[0]!.payload).toMatchObject({ title: '📞 Kaan Arslan', body: 'Incoming video call', tag: `call:${call.id}`, call: call.id });
    // Mert says yes: before LiveKit says he is in, his phone rings no more.
    await s.call(s.mert, 'POST', `/calls/${call.id}/join`);
    expect(again()).toEqual([`${ELIF} 25`]);
    expect(again()).toEqual([`${ELIF} 15`]);
    expect(again()).toEqual([`${ELIF} 5`]);
    // Its 45 seconds are up before another 10.
    expect(s.waits.some((wait) => wait.ms === RING_AGAIN_MS)).toBe(false);
  });

  it('rings an iPhone with the app once, in place of its notification, and tells it when to stop', async () => {
    const s = await start();
    expect((await s.call(s.mert, 'POST', '/push/calls', { endpoint: 'https://push.example.com/voip', keys: { p256dh: 'BKey', auth: 'auth' } })).status).toBe(204);
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, { video: true })).body;
    expect(s.pushes).toEqual([{ endpoint: 'https://push.example.com/voip', ttl: 45, payload: { caller: 'Kaan Arslan', from: KAAN, call: call.id, server: URL, chat: dm.id, video: true } }]);
    // It rings on its own: neither it nor its notification is sent again.
    s.pushes.length = 0;
    s.waits.splice(s.waits.findIndex((wait) => wait.ms === RING_AGAIN_MS), 1)[0]!.run();
    expect(s.pushes).toEqual([]);
    const ring = async (token: string, id = call.id) => (await s.call(token, 'GET', `/calls/${id}`)).body.ring;
    expect(await ring(s.mert)).toBe('on');
    expect(await ring(s.kaan)).toBe('over');
    // Answered on his computer, before LiveKit says he came in.
    await s.call(s.mert, 'POST', `/calls/${call.id}/join`);
    expect(await ring(s.mert)).toBe('answered');
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: MERT } });
    await s.hook({ event: 'participant_left', room: { name: call.id }, participant: { identity: MERT } });

    const second = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body.call.id;
    await s.call(s.mert, 'POST', `/calls/${second}/decline`);
    expect(await ring(s.mert, second)).toBe('declined');

    // The caller gives up: over, and the missed call comes as a message does, not to the address that rings.
    const third = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body.call.id;
    await s.hook({ event: 'participant_joined', room: { name: third }, participant: { identity: KAAN } });
    s.pushes.length = 0;
    await s.hook({ event: 'participant_left', room: { name: third }, participant: { identity: KAAN } });
    expect(await ring(s.mert, third)).toBe('over');
    expect(s.pushes).toMatchObject([{ endpoint: `https://push.example.com/${MERT}`, payload: { body: 'Missed call' } }]);
  });

  it("is said no to from its notification, by the browser's push subscription", async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body;
    const decline = async (body: object) => (await s.server.app.request(`${URL}/api/v1/push/decline`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).status;
    expect(await decline({ call: call.id, endpoint: `https://push.example.com/${MERT}`, auth: 'wrong' })).toBe(401);
    expect(await decline({ call: call.id, endpoint: 'https://push.example.com/nobody', auth: 'auth' })).toBe(401);
    // Elif's phone: the call is not hers.
    expect(await decline({ call: call.id, endpoint: `https://push.example.com/${ELIF}`, auth: 'auth' })).toBe(404);
    expect(await decline({ call: call.id, endpoint: `https://push.example.com/${MERT}`, auth: 'auth' })).toBe(204);
    expect(s.heard(MERT).filter((event) => event.type === 'ring-stop')).toEqual([{ type: 'ring-stop', call: call.id, why: 'declined' }]);
    const after = (await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body;
    expect(after).toMatchObject({ declined: [MERT], answeredAt: null });
    expect(after.endedAt).not.toBeNull();
    // Over, it rings no more.
    s.pushes.length = 0;
    for (const { run } of s.waits.splice(0).filter((wait) => wait.ms === RING_AGAIN_MS)) run();
    expect(s.pushes).toEqual([]);
  });

  it('rings everyone in a group, and those who did not answer stop ringing at 45 seconds while it goes on', async () => {
    const s = await start();
    const group = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT, ELIF] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${group.id}/calls`, {})).body;
    expect(call.rung.sort()).toEqual([ELIF, MERT]);
    expect(s.heard(ELIF).filter((event) => event.type === 'ring')).toHaveLength(1);
    // Elif says no for herself only; Mert answers.
    await s.call(s.elif, 'POST', `/calls/${call.id}/decline`);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.endedAt).toBeNull();
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: KAAN } });
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: MERT } });
    ringRunsOut(s);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.endedAt).toBeNull();
    // A group's call goes on as one leaves; it ends with the last.
    await s.hook({ event: 'participant_left', room: { name: call.id }, participant: { identity: KAAN } });
    expect((await s.call(s.mert, 'GET', `/calls/${call.id}`)).body).toMatchObject({ in: [MERT], endedAt: null });
    await s.hook({ event: 'participant_left', room: { name: call.id }, participant: { identity: MERT } });
    expect((await s.call(s.mert, 'GET', `/calls/${call.id}`)).body.endedAt).not.toBeNull();
  });

  it('rings no one in a room, and tells its people as a message does', async () => {
    const s = await start();
    const design = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: 'design', kind: 'private', members: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${design.id}/calls`, {})).body;
    expect(s.heard(MERT).some((event) => event.type === 'ring')).toBe(false);
    expect(s.pushes).toEqual([{ endpoint: `https://push.example.com/${MERT}`, ttl: 86400, payload: expect.objectContaining({ title: '💬 #design · Acme · Kaan Arslan', body: 'Started a call' }) }]);
    // No one came in within 45 seconds: it ends, missed by no one.
    ringRunsOut(s);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.endedAt).not.toBeNull();
    expect(s.pushes).toHaveLength(1);
  });
});

describe('LiveKit’s news', () => {
  it('takes only news signed with the server’s key, from this computer', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body;
    const news = { event: 'participant_joined', room: { name: call.id }, participant: { identity: KAAN } };
    expect(await s.hook(news, { key: { key: KEYS.key, secret: 'another-secret-of-forty-three-characters-x' } })).toBe(401);
    expect(await s.hook(news, { key: { key: 'another-key', secret: KEYS.secret } })).toBe(401);
    expect(await s.hook(news, { from: '203.0.113.7' })).toBe(403);
    const body = JSON.stringify(news);
    // A body changed after it was signed.
    const forged = await s.server.app.request(`${URL}/api/v1/calls/hook`, { method: 'POST', headers: { Authorization: newsToken(KEYS, body, Date.UTC(2026, 11, 3, 10, 0)) }, body: body.replace(KAAN, MERT) }, { incoming: { socket: { remoteAddress: '127.0.0.1' } } });
    expect(forged.status).toBe(401);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.in).toEqual([]);
    expect(await s.hook(news)).toBe(204);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.in).toEqual([KAAN]);
    // A room LiveKit says it finished.
    expect(await s.hook({ event: 'room_finished', room: { name: call.id } })).toBe(204);
    expect((await s.call(s.kaan, 'GET', `/calls/${call.id}`)).body.endedAt).not.toBeNull();
  });

  it('checks its token itself', () => {
    const body = '{"event":"room_finished"}';
    const now = Date.UTC(2026, 11, 3, 10, 0);
    expect(isLiveKitNews(KEYS, body, newsToken(KEYS, body, now), now)).toBe(true);
    expect(isLiveKitNews(KEYS, body, `Bearer ${newsToken(KEYS, body, now)}`, now)).toBe(true);
    expect(isLiveKitNews(KEYS, body, newsToken(KEYS, body, now), now + 10 * 60_000)).toBe(false);
    expect(isLiveKitNews(KEYS, body, liveKitToken(KEYS, { video: {} }, now), now)).toBe(false);
    expect(isLiveKitNews(KEYS, body, 'nonsense', now)).toBe(false);
  });
});

describe('taken out', () => {
  it('takes someone out of a space out of its calls going on, and ends the calls of a room deleted', async () => {
    const s = await start();
    const design = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: 'design', kind: 'public' })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${design.id}/calls`, {})).body;
    for (const identity of [KAAN, MERT, ELIF]) await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity } });
    expect(s.livekit!.removed).toEqual([]);
    expect((await s.call(s.kaan, 'DELETE', `/spaces/${ACME}/members/${MERT}`)).status).toBe(204);
    expect(s.livekit!.removed).toEqual([`${call.id} ${MERT}`]);
    // Out, he gets no token, and coming back by LiveKit he is taken out again.
    expect((await s.call(s.mert, 'POST', `/calls/${call.id}/join`)).status).toBe(404);

    expect((await s.call(s.kaan, 'DELETE', `/chat/${design.id}`)).status).toBe(204);
    expect(s.livekit!.deleted).toEqual([call.id]);
    expect(s.server.db.prepare('SELECT COUNT(*) AS n FROM calls').get()).toEqual({ n: 0 });
    expect(s.server.db.prepare('SELECT COUNT(*) AS n FROM call_people').get()).toEqual({ n: 0 });
  });

  it('leaves the call one is in as one comes into another', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const first = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body.call;
    await s.hook({ event: 'participant_joined', room: { name: first.id }, participant: { identity: KAAN } });
    const design = (await s.call(s.mert, 'POST', '/chat/rooms', { space: ACME, name: 'design', kind: 'public' })).body;
    await s.call(s.kaan, 'POST', `/chat/${design.id}/join`);
    const second = (await s.call(s.kaan, 'POST', `/chat/${design.id}/calls`, {})).body.call;
    expect(s.livekit!.removed).toEqual([`${first.id} ${KAAN}`]);
    expect(second.id).not.toBe(first.id);
  });
});

describe('a restart', () => {
  it('ends the calls left going', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const { call } = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body;
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: KAAN } });
    // The same data, opened again.
    const again = makeServer({ url: URL, port: 0, data: s.data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: true, callsIp: null }, { callServer: fakeLiveKit() });
    closers.unshift(() => {
      again.live.stop();
      again.db.close();
    });
    expect((again.db.prepare('SELECT ended_at FROM calls WHERE id = ?').get(call.id) as { ended_at: number | null }).ended_at).not.toBeNull();
    expect((again.db.prepare('SELECT left_at FROM call_people WHERE call_id = ? AND identity = ?').get(call.id, KAAN) as { left_at: number | null }).left_at).not.toBeNull();
  });
});

describe('LiveKit', () => {
  it('is configured on this computer only, with its ports, its key and the server’s hook', () => {
    const text = liveKitConfig(KEYS, { ip: null, local: false, hook: 'http://127.0.0.1:8080/api/v1/calls/hook' });
    expect(text).toContain('bind_addresses:\n  - 127.0.0.1');
    expect(text).toContain('  tcp_port: 7881\n  udp_port: 7882\n  use_external_ip: true');
    expect(text).toContain(`keys:\n  ${KEYS.key}: ${KEYS.secret}`);
    expect(text).toContain('  max_participants: 20');
    expect(text).toContain(`webhook:\n  api_key: ${KEYS.key}\n  urls:\n    - http://127.0.0.1:8080/api/v1/calls/hook`);
    expect(liveKitConfig(KEYS, { ip: '203.0.113.7', local: false, hook: '' })).toContain('  node_ip: 203.0.113.7');
    expect(liveKitConfig(KEYS, { ip: null, local: true, hook: '' })).toContain('  node_ip: 127.0.0.1');
  });

  it('is on unless SCRAWL_CALLS is off', () => {
    expect(configFromEnv({}).calls).toBe(true);
    expect(configFromEnv({ SCRAWL_CALLS: 'off' }).calls).toBe(false);
    expect(configFromEnv({ SCRAWL_CALLS: 'OFF ', SCRAWL_CALLS_IP: ' 203.0.113.7 ' })).toMatchObject({ calls: false, callsIp: '203.0.113.7' });
  });

  it('starts again when it stops, and not once stopped', async () => {
    const data = mkdtempSync(join(tmpdir(), 'scrawl-livekit-'));
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    // Node takes --config for a file of its own and stops at once: a LiveKit that keeps falling over.
    const livekit = new LiveKit(KEYS, { data, ip: null, local: true, port: 8080, program: process.execPath });
    closers.push(() => {
      livekit.stop();
      vi.restoreAllMocks();
      rmSync(data, { recursive: true, force: true });
    });
    livekit.start();
    await vi.waitFor(() => expect(said.mock.calls.filter(([text]) => String(text).includes('starting again in 2 s'))).toHaveLength(1), { timeout: 5000 });
    expect(livekit.up).toBe(false);
    expect(said.mock.calls.some(([text]) => String(text).includes('starting again in 1 s'))).toBe(true);
    livekit.stop();
    const count = said.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2500));
    expect(said.mock.calls.filter(([text]) => String(text).includes('starting again')).length).toBe(said.mock.calls.slice(0, count).filter(([text]) => String(text).includes('starting again')).length);
  });
});

describe('the signal', () => {
  /** The server on a port of its own, and a LiveKit to pass to, which answers each connection as `answer` does; null where something else has LiveKit's port. */
  async function passing(answer: (socket: WebSocket, request: IncomingMessage) => void) {
    // Compression as LiveKit takes it.
    const upstream = new WebSocketServer({ host: '127.0.0.1', port: 7880, perMessageDeflate: { serverNoContextTakeover: true, clientNoContextTakeover: true } });
    const listening = await new Promise<boolean>((resolve) => {
      upstream.once('listening', () => resolve(true));
      upstream.once('error', () => resolve(false));
    });
    if (!listening) return null;
    closers.push(() => new Promise<void>((resolve) => upstream.close(() => resolve())));
    upstream.on('connection', answer);
    const s = await start();
    const sockets = new WebSocketServer({ noServer: true });
    const http = serve({ fetch: s.server.app.fetch, port: 0, websocket: { server: sockets } });
    await new Promise<void>((resolve) => http.once('listening', () => resolve()));
    closers.unshift(() => {
      for (const each of sockets.clients) each.terminate();
      return new Promise<void>((resolve) => http.close(() => resolve()));
    });
    return { s, upstream, port: (http.address() as AddressInfo).port };
  }

  it('passes a call’s signal through to LiveKit on this computer, frames as they are', async () => {
    const asked: string[] = [];
    const through = await passing((socket, request) => {
      asked.push(`${request.url ?? ''} ${request.headers.authorization ?? '-'}`);
      socket.on('message', (data, binary) => socket.send(binary ? Buffer.concat([Buffer.from([0]), data as Buffer]) : `echo ${String(data)}`));
    });
    if (!through) return;
    const { s, upstream, port } = through;
    const client = new WebSocket(`ws://127.0.0.1:${port}/api/v1/calls/rtc?access_token=abc&protocol=16`);
    const got: (string | number[])[] = [];
    client.on('message', (data, binary) => got.push(binary ? [...(data as Buffer)] : String(data)));
    await new Promise((resolve) => client.once('open', resolve));
    client.send(Buffer.from([1, 2, 3]));
    client.send('hello');
    await vi.waitFor(() => expect(got).toEqual([[0, 1, 2, 3], 'echo hello']));
    expect(asked).toEqual(['/rtc?access_token=abc&protocol=16 -']);
    // LiveKit's own clients outside a browser give the token as a header.
    const sdk = new WebSocket(`ws://127.0.0.1:${port}/api/v1/calls/rtc?protocol=16`, { headers: { Authorization: 'Bearer abc' } });
    await new Promise((resolve) => sdk.once('open', resolve));
    await vi.waitFor(() => expect(asked).toEqual(['/rtc?access_token=abc&protocol=16 -', '/rtc?protocol=16 Bearer abc']));
    sdk.close();
    // LiveKit closes: the device's end closes too.
    const closed = new Promise<number>((resolve) => client.once('close', (code) => resolve(code)));
    for (const each of upstream.clients) each.close(4000, 'bye');
    expect(await closed).toBe(4000);
    // Calls off: no signal.
    s.livekit!.up = false;
    expect((await s.server.app.request(`${URL}/api/v1/calls/rtc/validate?access_token=abc`)).status).toBe(503);
  });

  it('a device that says it leaves and closes at once is heard by LiveKit, also right behind a long message', async () => {
    const got: string[] = [];
    const closed = vi.fn();
    const through = await passing((socket) => {
      socket.on('message', (data) => got.push(String(data).slice(0, 6)));
      socket.on('close', closed);
    });
    if (!through) return;
    const client = new WebSocket(`ws://127.0.0.1:${through.port}/api/v1/calls/rtc?access_token=abc`);
    await new Promise((resolve) => client.once('open', resolve));
    // Long enough that it is still being compressed on its way to LiveKit as the device closes.
    client.send(`answer ${'a=candidate '.repeat(200_000)}`);
    client.send('leave');
    client.close();
    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
    expect(got).toEqual(['answer', 'leave']);
  });
});

const iso = (at: number) => new Date(at).toISOString().slice(0, 16);
const HOUR = 3_600_000;

describe('a meeting’s times', () => {
  it('repeats on the clock of whoever made it: weekdays, weeks, over summer time', () => {
    // Every weekday at 10:00 in Istanbul, from Thursday: Thursday, Friday, Monday, Tuesday.
    const first = Date.UTC(2026, 11, 3, 7, 0);
    const daily = { startsAt: first, durationMin: 30, repeat: 'weekdays' as const, tz: 'Europe/Istanbul' };
    expect(meetingTimes(daily, first, first + 144 * HOUR).map(iso)).toEqual(['2026-12-03T07:00', '2026-12-04T07:00', '2026-12-07T07:00', '2026-12-08T07:00']);
    // One going on is not over.
    expect(meetingTimes(daily, first + 20 * 60_000, first + HOUR).map(iso)).toEqual(['2026-12-03T07:00']);
    // A weekday on New York's clock: Friday 20:00 there is Saturday in UTC, and still a weekday.
    const evening = { startsAt: Date.UTC(2026, 11, 5, 1, 0), durationMin: 30, repeat: 'weekdays' as const, tz: 'America/New_York' };
    expect(meetingTimes(evening, Date.UTC(2026, 11, 5), Date.UTC(2026, 11, 9, 1, 0)).map(iso)).toEqual(['2026-12-05T01:00', '2026-12-08T01:00']);
    // Every Monday at 10:00 in Berlin: an hour earlier in UTC once summer time starts.
    const weekly = { startsAt: Date.UTC(2026, 2, 23, 9, 0), durationMin: 60, repeat: 'weekly' as const, tz: 'Europe/Berlin' };
    expect(meetingTimes(weekly, Date.UTC(2026, 2, 20), Date.UTC(2026, 3, 7)).map(iso)).toEqual(['2026-03-23T09:00', '2026-03-30T08:00', '2026-04-06T08:00']);
    // Months on, straight to the days asked for; back to winter time.
    expect(meetingTimes(weekly, Date.UTC(2026, 9, 26), Date.UTC(2026, 9, 27)).map(iso)).toEqual(['2026-10-26T09:00']);
    // Once: only when it is in the stretch; a link for later never.
    const once = { startsAt: first, durationMin: 30, repeat: null, tz: 'UTC' };
    expect(meetingTimes(once, first - HOUR, first + HOUR)).toEqual([first]);
    expect(meetingTimes(once, first + HOUR, first + 2 * HOUR)).toEqual([]);
    expect(meetingTimes({ ...once, startsAt: null }, 0, Infinity)).toEqual([]);
  });
});

describe('meetings', () => {
  it('is made with a link, invites those who share a space, tells them, and reminds five minutes before', async () => {
    const s = await start();
    s.server.db.prepare("UPDATE accounts SET time_zone = 'Europe/Istanbul'").run();
    // Every weekday at 10:00 in Istanbul, from Friday.
    const startsAt = Date.UTC(2026, 11, 4, 7, 0);
    const made = await s.call(s.kaan, 'POST', '/meetings', { name: 'Daily standup', startsAt, durationMin: 15, repeat: 'weekdays', tz: 'Europe/Istanbul', invite: [MERT], password: '123456' });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ name: 'Daily standup', by: KAAN, startsAt, durationMin: 15, repeat: 'weekdays', tz: 'Europe/Istanbul', password: '123456', invited: [MERT], next: startsAt, times: [], call: null });
    expect(made.body.people).toEqual([{ id: KAAN, name: 'Kaan Arslan' }, { id: MERT, name: 'Mert' }]);
    expect(made.body.link).toMatch(/^https:\/\/kaan\.scrawlnotes\.com\/m\/[a-z]{10}$/);
    const id = made.body.id as string;
    expect(id).toMatch(/^me-[0-9a-f]{20}$/);
    // Mert hears of it on his clock; whoever made it does not.
    expect(s.notices(MERT)).toEqual([expect.objectContaining({ title: 'Kaan Arslan invited you to Daily standup', body: 'Every weekday · 10:00', href: `scrawl:meeting/${encodeURIComponent(URL)}/${id}` })]);
    expect(s.notices(KAAN)).toEqual([]);
    expect(s.events(MERT)).toContainEqual({ type: 'meetings' });
    // Mert's list has it, with its times asked for; Elif's has not.
    const listed = (await s.call(s.mert, 'GET', `/meetings?from=${Date.UTC(2026, 11, 4)}&to=${Date.UTC(2026, 11, 8)}`)).body;
    expect(listed.map((each: { id: string }) => each.id)).toEqual([id]);
    expect(listed[0].times).toEqual([startsAt, Date.UTC(2026, 11, 7, 7, 0)]);
    expect((await s.call(s.elif, 'GET', '/meetings')).body).toEqual([]);
    // Its conversation: Kaan and Mert in it, a meeting's, in no space.
    const chat = (await s.call(s.mert, 'GET', `/chat/${made.body.chat}`)).body;
    expect(chat).toMatchObject({ name: 'Daily standup', meeting: id, manage: false });
    // Mert invites only those he shares a space with: not Deniz.
    expect((await s.call(s.mert, 'POST', '/meetings', { invite: ['person-deniz'] })).body.error.code).toBe('not-shared');
    expect((await s.call(s.kaan, 'POST', '/meetings', { durationMin: 20 })).body.error.code).toBe('bad-duration');
    expect((await s.call(s.kaan, 'POST', '/meetings', { startsAt, tz: 'Mars/Olympus' })).body.error.code).toBe('bad-zone');

    // Five minutes before: Kaan and Mert are reminded, once.
    s.later(startsAt - 5 * 60_000 - s.now());
    s.server.meetings.tick();
    s.later(60_000);
    s.server.meetings.tick();
    expect(s.notices(MERT).slice(1)).toEqual([expect.objectContaining({ title: 'Daily standup starts in 5 minutes', body: '10:00–10:15' })]);
    expect(s.notices(KAAN)).toHaveLength(1);
    // Not over the weekend; again on Monday.
    s.later(2 * 24 * HOUR);
    s.server.meetings.tick();
    expect(s.notices(MERT)).toHaveLength(2);
    s.later(Date.UTC(2026, 11, 7, 6, 55) - s.now());
    s.server.meetings.tick();
    expect(s.notices(MERT)).toHaveLength(3);
  });

  it('has a link for later; anyone on the server comes into its call, and into its conversation', async () => {
    const s = await start();
    const later = (await s.call(s.kaan, 'POST', '/meetings', {})).body;
    expect(later).toMatchObject({ name: 'Meeting with Kaan Arslan', startsAt: null, repeat: null, next: null, invited: [], password: null });
    // Elif was not invited: she comes in all the same, and starts its call; it rings no one.
    const joined = await s.call(s.elif, 'POST', `/meetings/${later.id}/join`);
    expect(joined.status).toBe(200);
    expect(joined.body.call).toMatchObject({ chat: later.chat, video: true, by: ELIF, rung: [] });
    expect(claimsOf(joined.body.token).video.room).toBe(joined.body.call.id);
    expect((await s.call(s.elif, 'GET', `/chat/${later.chat}`)).body.meeting).toBe(later.id);
    // Kaan comes into the same call; it is in his list with it.
    expect((await s.call(s.kaan, 'POST', `/meetings/${later.id}/join`)).body.call.id).toBe(joined.body.call.id);
    expect((await s.call(s.kaan, 'GET', '/meetings')).body[0].call.id).toBe(joined.body.call.id);
    // Deniz is on the server too.
    expect((await s.call(s.deniz, 'POST', `/meetings/${later.id}/join`)).status).toBe(200);
    // What is written there is never unread and tells no one.
    s.pushes.length = 0;
    await s.call(s.elif, 'POST', `/chat/${later.chat}/messages`, { body: 'Notes in the doc' });
    expect((await s.call(s.kaan, 'GET', `/chat/${later.chat}`)).body).toMatchObject({ unread: 0, alerts: 0 });
    expect(s.pushes).toEqual([]);
    // It changes with its meeting only.
    expect((await s.call(s.kaan, 'PATCH', `/chat/${later.chat}`, { name: 'x' })).body.error.code).toBe('meeting');
    expect((await s.call(s.kaan, 'DELETE', `/chat/${later.chat}/members/${KAAN}`)).body.error.code).toBe('meeting');
    // Its call ends with its last one out; a call starts there from the meeting only.
    await s.hook({ event: 'room_finished', room: { name: joined.body.call.id } });
    expect((await s.call(s.kaan, 'POST', `/chat/${later.chat}/calls`, {})).body.error.code).toBe('meeting');
  });

  it('is changed and deleted by whoever made it only; those invited hear, its link stops, its conversation stays', async () => {
    const s = await start();
    s.server.db.prepare("UPDATE accounts SET time_zone = 'Europe/Istanbul'").run();
    const startsAt = Date.UTC(2026, 11, 4, 7, 0);
    const made = (await s.call(s.kaan, 'POST', '/meetings', { name: 'Review', startsAt, tz: 'Europe/Istanbul', invite: [MERT] })).body;
    expect((await s.call(s.mert, 'PATCH', `/meetings/${made.id}`, { name: 'Mine' })).body.error.code).toBe('not-yours');
    expect((await s.call(s.mert, 'DELETE', `/meetings/${made.id}`)).body.error.code).toBe('not-yours');
    // An hour later, with Elif.
    const changed = (await s.call(s.kaan, 'PATCH', `/meetings/${made.id}`, { startsAt: startsAt + HOUR, invite: [MERT, ELIF] })).body;
    expect(changed).toMatchObject({ startsAt: startsAt + HOUR, invited: [MERT, ELIF], name: 'Review' });
    expect(s.notices(MERT).at(-1)).toMatchObject({ title: 'Kaan Arslan changed Review', body: 'Fri 11:00' });
    expect(s.notices(ELIF)).toEqual([expect.objectContaining({ title: 'Kaan Arslan invited you to Review', body: 'Fri 11:00' })]);
    expect((await s.call(s.elif, 'GET', `/chat/${made.chat}`)).status).toBe(200);
    // A password only: no one hears.
    await s.call(s.kaan, 'PATCH', `/meetings/${made.id}`, { password: '654321' });
    expect(s.notices(MERT)).toHaveLength(2);

    // Deleted while its call goes on: the call ends, the link stops.
    const call = (await s.call(s.mert, 'POST', `/meetings/${made.id}/join`)).body.call.id;
    expect((await s.call(s.kaan, 'DELETE', `/meetings/${made.id}`)).status).toBe(204);
    expect(s.livekit!.deleted).toContain(call);
    expect(s.notices(MERT).at(-1)).toMatchObject({ title: 'Kaan Arslan deleted Review' });
    expect((await s.call(s.mert, 'GET', `/meetings/${made.id}`)).body.error.code).toBe('deleted');
    expect((await s.call(s.mert, 'POST', `/meetings/${made.id}/join`)).status).toBe(410);
    expect((await s.call(s.mert, 'GET', '/meetings')).body).toEqual([]);
    // Its conversation stays, to read.
    expect((await s.call(s.mert, 'GET', `/chat/${made.chat}/messages`)).status).toBe(200);
  });
});

describe('those over', () => {
  it('are listed for whoever started, was rung for, was in or made them, the latest first, with their people by name', async () => {
    const s = await start();
    const past = async (token: string, before = '') => (await s.call(token, 'GET', `/calls${before}`)).body as { calls: { call: CallState; name: string; direct: boolean; deleted: boolean; people: { id: string; name: string }[] }[]; more: boolean };
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const missed = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, { video: true })).body.call.id as string;
    // Still going on: not among them yet.
    expect(await past(s.kaan)).toEqual({ calls: [], more: false });
    await s.hook({ event: 'room_finished', room: { name: missed } });

    // A room's call Elif came into; Mert, in the same space, had no part in it.
    s.later(60_000);
    const design = (await s.call(s.kaan, 'POST', '/chat/rooms', { space: ACME, name: 'design', kind: 'public' })).body;
    const room = (await s.call(s.kaan, 'POST', `/chat/${design.id}/calls`, {})).body.call.id as string;
    for (const identity of [KAAN, ELIF]) await s.hook({ event: 'participant_joined', room: { name: room }, participant: { identity } });
    await s.hook({ event: 'room_finished', room: { name: room } });

    // Kaan's meeting, held by Deniz, who came by its link; then deleted.
    s.later(60_000);
    const meeting = (await s.call(s.kaan, 'POST', '/meetings', { name: 'Review' })).body;
    const held = (await s.call(s.deniz, 'POST', `/meetings/${meeting.id}/join`)).body.call.id as string;
    await s.hook({ event: 'participant_joined', room: { name: held }, participant: { identity: DENIZ } });
    await s.hook({ event: 'room_finished', room: { name: held } });
    expect((await past(s.deniz)).calls.map((each) => [each.call.id, each.name, each.deleted])).toEqual([[held, 'Review', false]]);
    await s.call(s.kaan, 'DELETE', `/meetings/${meeting.id}`);

    const kaans = await past(s.kaan);
    expect(kaans.calls.map((each) => [each.call.id, each.name, each.direct, each.deleted])).toEqual([
      [held, 'Review', false, true],
      [room, 'design', false, false],
      [missed, '', true, false],
    ]);
    // Deniz shares no space with Mert or Elif, but whoever sees the call sees who was in it.
    expect(kaans.calls[0]!.people).toEqual([{ id: DENIZ, name: 'Deniz' }]);
    expect(kaans.calls[2]!.people).toEqual([{ id: KAAN, name: 'Kaan Arslan' }, { id: MERT, name: 'Mert' }]);
    expect(kaans.calls[2]!.call).toMatchObject({ video: true, by: KAAN, answeredAt: null, rung: [MERT] });
    expect((await past(s.mert)).calls.map((each) => each.call.id)).toEqual([missed]);
    expect((await past(s.elif)).calls.map((each) => each.call.id)).toEqual([room]);

    // The room deleted: its call goes with it.
    await s.call(s.kaan, 'DELETE', `/chat/${design.id}`);
    expect((await past(s.elif)).calls).toEqual([]);
  });

  it('come twenty at a time, those before the last one next', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const ids: string[] = [];
    for (let n = 0; n < 23; n++) {
      s.later(61_000);
      const id = (await s.call(s.kaan, 'POST', `/chat/${dm.id}/calls`, {})).body.call.id as string;
      await s.hook({ event: 'room_finished', room: { name: id } });
      ids.unshift(id);
    }
    const first = (await s.call(s.mert, 'GET', '/calls')).body;
    expect(first.calls.map((each: { call: CallState }) => each.call.id)).toEqual(ids.slice(0, 20));
    expect(first.more).toBe(true);
    const next = (await s.call(s.mert, 'GET', `/calls?before=${first.calls.at(-1).call.startedAt}`)).body;
    expect(next.calls.map((each: { call: CallState }) => each.call.id)).toEqual(ids.slice(20));
    expect(next.more).toBe(false);
  });
});

describe('guests', () => {
  /** A request without a device's key, from an address. */
  const open = async (s: Awaited<ReturnType<typeof start>>, method: string, path: string, body?: unknown, options: { from?: string; key?: string } = {}) => {
    const response = await s.server.app.request(`${URL}${path}`, {
      method,
      headers: { 'X-Forwarded-For': options.from ?? '203.0.113.7', ...(options.key && { Authorization: `Bearer ${options.key}` }), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: (text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text) as any };
  };
  /** A guest's page, as its socket hears. */
  const page = () => {
    const heard: { type: string; [key: string]: unknown }[] = [];
    return { heard, socket: { send: (text: string) => heard.push(JSON.parse(text)), close: () => undefined } };
  };
  const runWaits = (s: { waits: { run: () => void; ms: number }[] }, ms: number) => {
    for (const { run } of s.waits.splice(0).filter((wait) => wait.ms === ms)) run();
  };

  it('knock with a name and the password, wait, are let in by whoever is in the call, and write in its chat while it goes on', async () => {
    const s = await start();
    const meeting = (await s.call(s.kaan, 'POST', '/meetings', { name: 'Daily standup', startsAt: Date.UTC(2026, 11, 4, 7, 0), durationMin: 15, repeat: 'weekdays', tz: 'Europe/Istanbul', password: '482915' })).body;
    const code = meeting.link.split('/').pop() as string;

    // Its link's page: its name and when; Open in Scrawl opens its window in the web app; Join as a guest, the guest page.
    const html = (await open(s, 'GET', `/m/${code}`)).body as string;
    expect(html).toContain('<h1>Daily standup</h1>');
    expect(html).toContain('Kaan Arslan’s meeting on kaan.scrawlnotes.com, every weekday at 10:00 (GMT+3).');
    expect(html).toContain(`https://app.scrawlnotes.com/?chat=${encodeURIComponent(`scrawl:meeting/${encodeURIComponent(URL)}/${meeting.id}`)}`);
    expect(html).toContain(`https://app.scrawlnotes.com/meet#kaan.scrawlnotes.com/${code}`);
    expect((await open(s, 'GET', '/m/nosuchcode')).body).toContain('This link leads nowhere');
    expect((await open(s, 'GET', `/api/v1/m/${code}`)).body).toEqual({ name: 'Daily standup', by: 'Kaan Arslan', when: 'every weekday at 10:00 (GMT+3)', password: true, team: false });

    // A name, and the right password.
    expect((await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: '  ', password: '482915' })).body.error.code).toBe('no-name');
    expect((await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: 'Ayşe Demir', password: '000000' })).body.error.code).toBe('wrong-password');
    const asked = (await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: 'Ayşe Demir', password: '482915' })).body;
    expect(asked.guest).toMatch(/^gu-[0-9a-f]{20}$/);
    const ayse = page();
    expect(s.server.guests.hello(code, asked.token, ayse.socket)).toBe(asked.guest);
    expect(s.server.guests.hello(code, 'not-her-key', page().socket)).toBeNull();
    // No one of the team is in it yet.
    expect(ayse.heard).toEqual([{ type: 'waiting', team: false }]);
    // Her key opens nothing of the team's.
    expect((await open(s, 'GET', '/api/v1/chat', undefined, { key: asked.token })).status).toBe(401);
    expect((await open(s, 'POST', `/api/v1/m/${code}/messages`, { body: 'hi' }, { key: asked.token })).body.error.code).toBe('ended');

    // Kaan comes in: she hears someone can let her in; his call shows her at the door.
    const joined = (await s.call(s.kaan, 'POST', `/meetings/${meeting.id}/join`)).body;
    expect(joined.call.knocking).toEqual([{ id: asked.guest, name: 'Ayşe Demir' }]);
    await s.hook({ event: 'participant_joined', room: { name: joined.call.id }, participant: { identity: KAAN } });
    expect(ayse.heard.at(-1)).toEqual({ type: 'waiting', team: true });
    // Mert is not in the call: he does not answer.
    expect((await s.call(s.mert, 'POST', `/guests/${asked.guest}/admit`)).body.error.code).toBe('not-in-call');
    expect((await s.call(s.kaan, 'POST', `/guests/${asked.guest}/admit`)).status).toBe(204);
    expect((await s.call(s.kaan, 'POST', `/guests/${asked.guest}/deny`)).body.error.code).toBe('answered');
    const admitted = ayse.heard.at(-1)!;
    expect(admitted).toMatchObject({ type: 'admitted', url: 'wss://kaan.scrawlnotes.com/api/v1/calls', startedAt: joined.call.startedAt });
    expect(claimsOf(admitted.token as string)).toMatchObject({ sub: `guest:${asked.guest}`, name: 'Ayşe Demir (guest)', video: { room: joined.call.id, roomJoin: true, canPublishData: false, canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'] } });
    await s.hook({ event: 'participant_joined', room: { name: joined.call.id }, participant: { identity: `guest:${asked.guest}` } });
    expect(s.livekit!.removed).toEqual([]);
    const call = (await s.call(s.kaan, 'GET', `/calls/${joined.call.id}`)).body;
    expect(call).toMatchObject({ in: [KAAN, `guest:${asked.guest}`], guests: [{ id: `guest:${asked.guest}`, name: 'Ayşe Demir' }], knocking: [] });

    // Her words in the meeting's chat, under her name; Kaan's reach her page.
    const said = await open(s, 'POST', `/api/v1/m/${code}/messages`, { body: 'Hello all' }, { key: asked.token });
    expect(said.body).toMatchObject({ name: 'Ayşe Demir (guest)', mine: true, body: 'Hello all' });
    const told = s.events(KAAN).filter((event) => event.type === 'message').at(-1) as unknown as { message: { author: string; guest: unknown; body: string } };
    expect(told.message).toMatchObject({ author: KAAN, guest: { id: asked.guest, name: 'Ayşe Demir' }, body: 'Hello all' });
    // Kaan cannot change her words.
    expect((await s.call(s.kaan, 'PATCH', `/chat/messages/${said.body.id}`, { body: 'x' })).body.error.code).toBe('not-yours');
    await s.call(s.kaan, 'POST', `/chat/${meeting.chat}/messages`, { id: 'kaan-message-1', body: 'Welcome' });
    expect(ayse.heard.at(-1)).toMatchObject({ type: 'message', message: { name: 'Kaan Arslan', mine: false, body: 'Welcome' } });
    expect((await open(s, 'GET', `/api/v1/m/${code}/messages?after=0`, undefined, { key: asked.token })).body.map((each: { body: string }) => each.body)).toEqual(['Hello all', 'Welcome']);

    // Kaan leaves: no one of the team is in it, and it ends; she writes no more.
    await s.hook({ event: 'participant_left', room: { name: joined.call.id }, participant: { identity: KAAN } });
    expect(s.livekit!.deleted).toEqual([joined.call.id]);
    expect((await open(s, 'POST', `/api/v1/m/${code}/messages`, { body: 'Still here?' }, { key: asked.token })).body.error.code).toBe('ended');
  });

  it('are told no, or wait five minutes for nothing; leave the door, and five tries a minute come from one address', async () => {
    const s = await start();
    const meeting = (await s.call(s.kaan, 'POST', '/meetings', {})).body;
    const code = meeting.link.split('/').pop() as string;
    const joined = (await s.call(s.kaan, 'POST', `/meetings/${meeting.id}/join`)).body;
    await s.hook({ event: 'participant_joined', room: { name: joined.call.id }, participant: { identity: KAAN } });
    const knock = async (name: string, from: string) => (await open(s, 'POST', `/api/v1/m/${code}/ask`, { name }, { from })).body as { guest: string; token: string };

    const first = await knock('Ali', '198.51.100.1');
    const ali = page();
    s.server.guests.hello(code, first.token, ali.socket);
    expect((await s.call(s.kaan, 'POST', `/guests/${first.guest}/deny`)).status).toBe(204);
    expect(ali.heard.at(-1)).toEqual({ type: 'denied' });

    // No answer in five minutes is a no.
    const second = await knock('Bora', '198.51.100.2');
    const bora = page();
    s.server.guests.hello(code, second.token, bora.socket);
    runWaits(s, 5 * 60_000);
    expect(bora.heard.at(-1)).toEqual({ type: 'denied' });

    // A page that goes and does not come back leaves the door; Cancel at once.
    const third = await knock('Can', '198.51.100.3');
    const can = page();
    s.server.guests.hello(code, third.token, can.socket);
    expect((await s.call(s.kaan, 'GET', `/calls/${joined.call.id}`)).body.knocking).toEqual([{ id: third.guest, name: 'Can' }]);
    s.server.guests.bye(third.guest, can.socket);
    runWaits(s, 20_000);
    expect((await s.call(s.kaan, 'GET', `/calls/${joined.call.id}`)).body.knocking).toEqual([]);

    // Five tries a minute from one address.
    for (let i = 0; i < 5; i++) await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: 'Deniz' }, { from: '198.51.100.9' });
    expect((await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: 'Deniz' }, { from: '198.51.100.9' })).body.error.code).toBe('too-many');

    // Its meeting deleted: those waiting hear it is gone; its link's page says so.
    const fourth = await knock('Ece', '198.51.100.4');
    const ece = page();
    s.server.guests.hello(code, fourth.token, ece.socket);
    expect((await s.call(s.kaan, 'DELETE', `/meetings/${meeting.id}`)).status).toBe(204);
    expect(ece.heard.at(-1)).toEqual({ type: 'gone' });
    expect((await open(s, 'GET', `/m/${code}`)).body).toContain('This meeting no longer exists');
    expect((await open(s, 'POST', `/api/v1/m/${code}/ask`, { name: 'Fikret' }, { from: '198.51.100.5' })).body.error.code).toBe('deleted');
  });
});

describe('a call as a line', () => {
  it('says each call as an agent reads it and an export writes it', () => {
    const at = Date.UTC(2026, 11, 3, 10, 0);
    const base: CallState = { id: 'ca-1', chat: 'c-1', video: false, by: KAAN, startedAt: at, answeredAt: null, endedAt: null, in: [KAAN], joined: [KAAN], rung: [MERT], declined: [], meeting: null, guests: [], knocking: [] };
    const names = (id: string) => ({ [KAAN]: 'Kaan Arslan', [MERT]: 'Mert Kaya' })[id] ?? 'Someone';
    expect(callLine(base, names)).toBe('Calling…');
    expect(callLine({ ...base, answeredAt: at + 5000, in: [KAAN, MERT], joined: [KAAN, MERT] }, names)).toBe('Call in progress · Kaan Arslan, Mert Kaya');
    expect(callLine({ ...base, answeredAt: at + 5000, endedAt: at + 5000 + 12 * 60_000, in: [], joined: [KAAN, MERT] }, names)).toBe('Call · 12 min · Kaan Arslan, Mert Kaya');
    expect(callLine({ ...base, answeredAt: at, endedAt: at + 40_000, in: [], joined: [KAAN, MERT] }, names)).toBe('Call · 40 sec · Kaan Arslan, Mert Kaya');
    expect(callLine({ ...base, video: true, endedAt: at + 45_000, in: [] }, names)).toBe('Missed video call');
    expect(callLine({ ...base, rung: [], endedAt: at + 60_000, in: [] }, names)).toBe('Call ended · nobody joined');
    const meeting = { ...base, rung: [], meeting: 'mt-1', in: [KAAN, MERT, 'guest:gu-1'], joined: [KAAN, MERT, 'guest:gu-1'] };
    expect(callLine(meeting, names)).toBe('Meeting in progress');
    expect(callLine({ ...meeting, endedAt: at + 32 * 60_000, in: [] }, names)).toBe('Meeting · 32 min · 3 people');
  });
});

describe('someone blocked (design/chat.md 37)', () => {
  it('calls on as if no one answered, and whoever blocked them hears nothing and finds no missed call', async () => {
    const s = await start();
    const dm = (await s.call(s.mert, 'POST', '/chat/direct', { people: [ELIF] })).body;
    await s.call(s.elif, 'PUT', `/me/blocks/${MERT}`);
    const { call } = (await s.call(s.mert, 'POST', `/chat/${dm.id}/calls`, {})).body;
    expect(call.rung).toEqual([ELIF]);
    await s.hook({ event: 'participant_joined', room: { name: call.id }, participant: { identity: MERT } });
    for (const { run } of s.waits.filter((wait) => wait.ms === RING_AGAIN_MS)) run();
    ringRunsOut(s);
    expect(s.heard(ELIF)).toEqual([]);
    expect(s.pushes).toEqual([]);
    expect(s.events(ELIF).filter((event) => event.type === 'message')).toEqual([]);
    expect((await s.call(s.elif, 'GET', '/calls')).body.calls).toEqual([]);
    expect((await s.call(s.mert, 'GET', '/calls')).body.calls).toHaveLength(1);
  });
});
