import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { ServerAccount } from '@scrawlnotes/core';
import { strFromU8, unzipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocketServer } from 'ws';
import type { Config } from './config';
import { type ChatEvent, linksIn } from './chat';
import { makeServer } from './server';
import type { LinkOptions } from './unfurl';
import { type Probe, type VideoTools, Videos } from './video';

// Messaging (design/chat.md): rooms and direct messages, messages and what is done to them, how
// far each person read, files, what changed after a cursor, and the live channel's events.

const URL = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const OTHER = 'sp-otherrrr';
const PASSWORD = 'a long password';
const KAAN = 'person-kaan-01';
const MERT = 'person-mert';
const ELIF = 'person-elif';
const DENIZ = 'person-deniz';
const closers: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** Kaan owns the server; Mert and Elif are in Acme with him, Deniz only in Other. */
async function start(options: { listen?: boolean; videoTools?: VideoTools; links?: LinkOptions } = {}) {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-chat-'));
  let clock = Date.UTC(2026, 9, 24, 10, 0);
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => clock, ...(options.videoTools && { videoTools: options.videoTools }), ...(options.links && { links: options.links }) });
  closers.push(() => {
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const as = (token: string | null) => new ServerAccount({ url: URL, token: () => token, fetch });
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
  /** A request to the API with a person's key: its status and what it answered. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const response = await server.app.request(`${URL}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined && !(body instanceof Uint8Array) && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
    });
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // A file's bytes.
    }
    return { status: response.status, body: parsed };
  };
  let made = 0;
  const id = () => `m-test-${String(++made).padStart(4, '0')}`;
  /** Writes a message and gives it back as the server keeps it. */
  const say = async (token: string, chat: string, body: string, extra: object = {}) => {
    const sent = await call(token, 'POST', `/chat/${chat}/messages`, { id: id(), body, ...extra });
    expect(sent.status).toBe(200);
    return sent.body;
  };
  const list = async (token: string) => (await call(token, 'GET', '/chat')).body.chats as { id: string; general: boolean; space: string; name: string; [key: string]: unknown }[];
  const general = async (token: string, space = ACME) => (await list(token)).find((chat) => chat.general && chat.space === space)!;
  const room = async (token: string, name: string, kind: 'public' | 'private', members: string[] = []) => {
    const opened = await call(token, 'POST', '/chat/rooms', { space: ACME, name, kind, members });
    expect(opened.status).toBe(200);
    return opened.body;
  };
  return { server, data, as, kaan, mert, elif, deniz, call, id, say, list, general, room, later: (ms: number) => (clock += ms) };
}

describe('rooms', () => {
  it('gives every shared space a general room everyone in it is in, and a personal space none', async () => {
    const s = await start();
    const general = await s.general(s.mert);
    expect(general).toMatchObject({ kind: 'public', name: 'general', spaceName: 'Acme', joined: true, notify: 'all', unread: 0 });
    expect((general.members as { name: string }[]).map((person) => person.name)).toEqual(['Elif', 'Kaan Arslan', 'Mert']);
    expect((await s.list(s.kaan)).filter((chat) => chat.general).map((chat) => chat.space).sort()).toEqual([ACME, OTHER].sort());
    expect((await s.call(s.mert, 'DELETE', `/chat/${general.id}/members/${MERT}`)).body.error.code).toBe('general');
    expect((await s.call(s.kaan, 'PATCH', `/chat/${general.id}`, { archived: true })).body.error.code).toBe('general');

    await s.as(s.mert).openSpace('sp-mertmert', 'Personal', true);
    expect((await s.call(s.mert, 'POST', '/chat/rooms', { space: 'sp-mertmert', name: 'notes', kind: 'public' })).body.error.code).toBe('personal');
    expect((await s.list(s.mert)).some((chat) => chat.space === 'sp-mertmert')).toBe(false);

    // A space from before messaging gets its general room as the server starts.
    s.server.db.prepare("INSERT INTO spaces (id, name, created_by, created_at) VALUES ('sp-oldoldol', 'Old', ?, 0)").run(KAAN);
    s.server.db.prepare("INSERT INTO members (space_id, account_id, role, added_at) VALUES ('sp-oldoldol', ?, 'manager', 0)").run(KAAN);
    s.server.chats.openGenerals();
    expect((await s.general(s.kaan, 'sp-oldoldol')).name).toBe('general');
  });

  it('gives the public rooms someone could join apart from theirs, and tells the whole space of one (design/chat.md 33)', async () => {
    const s = await start();
    const joinable = async (token: string, path = '/chat') => ((await s.call(token, 'GET', path)).body.joinable as { name: string }[]).map((each) => each.name);
    const tell = vi.spyOn(s.server.live, 'tell');
    const heard = () => [...new Set(tell.mock.calls.splice(0).flatMap(([accounts]) => [...accounts]))].sort();

    const design = await s.room(s.kaan, 'design', 'public');
    expect(heard()).toEqual([ELIF, KAAN, MERT]);
    await s.room(s.kaan, 'founders', 'private');
    expect(heard()).toEqual([KAAN]);
    await s.say(s.kaan, design.id, 'Tab bar icons');
    // Not his to read as new: it counts nothing, and its messages do not come to him.
    const { chats, joinable: rooms, messages } = (await s.call(s.mert, 'GET', '/chat/changes?cursor=0')).body;
    expect((chats as { name: string }[]).map((each) => each.name)).toEqual(['general']);
    expect(rooms).toMatchObject([{ name: 'design', joined: false, unread: 0, alerts: 0, createdBy: KAAN }]);
    expect(messages).toEqual([]);
    // Not whoever is in it, nor someone of another space.
    expect(await joinable(s.kaan)).toEqual([]);
    expect(await joinable(s.deniz)).toEqual([]);

    // What was written before he joined is not new to him.
    expect((await s.call(s.mert, 'POST', `/chat/${design.id}/join`)).body).toMatchObject({ joined: true, unread: 0 });
    await s.say(s.kaan, design.id, 'Welcome');
    expect((await s.list(s.mert)).find((chat) => chat.id === design.id)!.unread).toBe(1);
    expect(await joinable(s.mert)).toEqual([]);
    await s.call(s.mert, 'DELETE', `/chat/${design.id}/members/${MERT}`);
    expect(await joinable(s.mert)).toEqual(['design']);

    // Archived or made private, it goes from everyone's, and they hear so.
    tell.mock.calls.splice(0);
    await s.call(s.kaan, 'PATCH', `/chat/${design.id}`, { archived: true });
    expect(heard()).toEqual([ELIF, KAAN, MERT]);
    expect(await joinable(s.mert)).toEqual([]);
    await s.call(s.kaan, 'PATCH', `/chat/${design.id}`, { archived: false });
    expect(await joinable(s.mert)).toEqual(['design']);
    await s.call(s.kaan, 'PATCH', `/chat/${design.id}`, { kind: 'private' });
    expect(await joinable(s.mert)).toEqual([]);
  });

  it('shows a public room to everyone in the space to read and join, and a private one only to those in it', async () => {
    const s = await start();
    const design = await s.room(s.kaan, '# design', 'public');
    expect(design).toMatchObject({ name: 'design', kind: 'public', joined: true, notify: 'all' });
    expect((await s.call(s.mert, 'POST', '/chat/rooms', { space: ACME, name: 'Design', kind: 'private' })).body.error.code).toBe('name-taken');
    await s.say(s.kaan, design.id, 'Tab bar icons, second round');

    // Mert finds it in Browse rooms and reads it, but it is not his until he joins.
    expect((await s.list(s.mert)).some((chat) => chat.id === design.id)).toBe(false);
    const browse = (await s.call(s.mert, 'GET', `/spaces/${ACME}/rooms`)).body as { name: string; joined: boolean }[];
    expect(browse.map((each) => [each.name, each.joined])).toEqual([['design', false], ['general', true]]);
    expect((await s.call(s.mert, 'GET', `/chat/${design.id}/messages`)).body.messages).toHaveLength(1);
    expect((await s.call(s.mert, 'POST', `/chat/${design.id}/messages`, { id: s.id(), body: 'Hi' })).body.error.code).toBe('not-member');
    await s.call(s.mert, 'POST', `/chat/${design.id}/join`);
    expect((await s.list(s.mert)).some((chat) => chat.id === design.id)).toBe(true);
    await s.say(s.mert, design.id, 'Looks good');

    // A private room is not there for anyone else: not in Browse, not by its id.
    const founders = await s.room(s.kaan, 'founders', 'private', [MERT]);
    expect((founders.members as { id: string }[]).map((person) => person.id).sort()).toEqual([KAAN, MERT].sort());
    expect((await s.call(s.elif, 'GET', `/chat/${founders.id}`)).status).toBe(404);
    expect((await s.call(s.elif, 'GET', `/chat/${founders.id}/messages`)).status).toBe(404);
    expect(((await s.call(s.elif, 'GET', `/spaces/${ACME}/rooms`)).body as { name: string }[]).map((each) => each.name)).toEqual(['design', 'general']);
    expect((await s.call(s.elif, 'POST', `/chat/${founders.id}/join`)).status).toBe(404);
    expect((await s.call(s.deniz, 'POST', `/chat/${founders.id}/members`, { accounts: [DENIZ] })).status).toBe(404);
    expect((await s.call(s.mert, 'POST', `/chat/${founders.id}/members`, { accounts: [DENIZ] })).body.error.code).toBe('not-in-space');

    // Someone in it brings Elif in; she leaves again, and it is gone from her list.
    await s.call(s.mert, 'POST', `/chat/${founders.id}/members`, { accounts: [ELIF] });
    expect((await s.list(s.elif)).some((chat) => chat.id === founders.id)).toBe(true);
    expect((await s.call(s.elif, 'DELETE', `/chat/${founders.id}/members/${ELIF}`)).status).toBe(204);
    expect((await s.list(s.elif)).some((chat) => chat.id === founders.id)).toBe(false);
    expect((await s.call(s.elif, 'GET', `/chat/${founders.id}`)).status).toBe(404);
  });

  it('has someone taken out of a room by whoever opened it and the space’s managers', async () => {
    const s = await start();
    // Mert opens it with Elif; Kaan, who manages Acme, is brought in by Elif.
    const founders = await s.room(s.mert, 'founders', 'private', [ELIF]);
    await s.call(s.elif, 'POST', `/chat/${founders.id}/members`, { accounts: [KAAN] });
    const people = async () => ((await s.call(s.mert, 'GET', `/chat/${founders.id}`)).body.members as { id: string }[]).map((person) => person.id).sort();
    // Someone else in it does not take people out.
    expect((await s.call(s.elif, 'DELETE', `/chat/${founders.id}/members/${KAAN}`)).body.error.code).toBe('not-allowed');
    // Whoever opened it does: Elif is out, and it is gone from her list.
    expect((await s.call(s.mert, 'DELETE', `/chat/${founders.id}/members/${ELIF}`)).status).toBe(204);
    expect(await people()).toEqual([KAAN, MERT].sort());
    expect((await s.list(s.elif)).some((chat) => chat.id === founders.id)).toBe(false);
    expect((await s.call(s.elif, 'GET', `/chat/${founders.id}`)).status).toBe(404);
    // A manager of the space does too, and anyone in it brings her back.
    await s.call(s.mert, 'POST', `/chat/${founders.id}/members`, { accounts: [ELIF] });
    expect((await s.call(s.kaan, 'DELETE', `/chat/${founders.id}/members/${ELIF}`)).status).toBe(204);
    expect(await people()).toEqual([KAAN, MERT].sort());
    // Not out of the general room or an archived one.
    const general = (await s.list(s.kaan)).find((chat) => chat.general)!;
    expect((await s.call(s.kaan, 'DELETE', `/chat/${general.id}/members/${MERT}`)).body.error.code).toBe('general');
    await s.call(s.mert, 'PATCH', `/chat/${founders.id}`, { archived: true });
    expect((await s.call(s.mert, 'DELETE', `/chat/${founders.id}/members/${KAAN}`)).body.error.code).toBe('archived');
  });

  it('has people brought into a public room and taken out of it as a private one’s; they start as if they joined, and still find it after', async () => {
    const s = await start();
    const design = await s.room(s.mert, 'design', 'public');
    await s.say(s.mert, design.id, 'First round of icons');
    // Only someone in it brings others, and only those in its space; a direct message takes no one.
    expect((await s.call(s.kaan, 'POST', `/chat/${design.id}/members`, { accounts: [ELIF] })).body.error.code).toBe('not-member');
    expect((await s.call(s.mert, 'POST', `/chat/${design.id}/members`, { accounts: [DENIZ] })).body.error.code).toBe('not-in-space');
    const direct = (await s.call(s.mert, 'POST', '/chat/direct', { people: [ELIF] })).body;
    expect((await s.call(s.mert, 'POST', `/chat/${direct.id}/members`, { accounts: [KAAN] })).body.error.code).toBe('direct');

    await s.call(s.mert, 'POST', `/chat/${design.id}/members`, { accounts: [ELIF, KAAN] });
    const hers = async () => (await s.list(s.elif)).find((chat) => chat.id === design.id);
    expect(await hers()).toMatchObject({ joined: true, unread: 0 });
    await s.say(s.mert, design.id, 'Second round');
    expect((await hers())!.unread).toBe(1);

    // Elif did not open it and manages nothing; Mert opened it, Kaan manages Acme.
    expect((await s.call(s.elif, 'DELETE', `/chat/${design.id}/members/${KAAN}`)).body.error.code).toBe('not-allowed');
    expect((await s.call(s.mert, 'DELETE', `/chat/${design.id}/members/${ELIF}`)).status).toBe(204);
    expect(await hers()).toBeUndefined();
    expect((await s.call(s.elif, 'GET', `/chat/${design.id}`)).body).toMatchObject({ joined: false });
    expect((await s.call(s.elif, 'POST', `/chat/${design.id}/join`)).body).toMatchObject({ joined: true, unread: 0 });
    expect((await s.call(s.kaan, 'DELETE', `/chat/${design.id}/members/${ELIF}`)).status).toBe(204);
  });

  it('is changed and archived by whoever opened it and the space’s managers; an archived room is read, not written', async () => {
    const s = await start();
    const design = await s.room(s.mert, 'design', 'public');
    await s.call(s.elif, 'POST', `/chat/${design.id}/join`);
    expect((await s.call(s.elif, 'PATCH', `/chat/${design.id}`, { topic: 'Mine now' })).body.error.code).toBe('not-allowed');
    expect((await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { name: 'Design', topic: 'Screens and icons' })).body).toMatchObject({ name: 'Design', topic: 'Screens and icons' });
    // Kaan manages Acme, so he archives a room he did not open.
    const archived = await s.call(s.kaan, 'PATCH', `/chat/${design.id}`, { archived: true });
    expect(archived.body.archived).toBe(Date.UTC(2026, 9, 24, 10, 0));
    expect((await s.list(s.mert)).some((chat) => chat.id === design.id)).toBe(false);
    expect(((await s.call(s.mert, 'GET', `/spaces/${ACME}/rooms`)).body as { name: string; archived: number | null }[]).find((each) => each.name === 'Design')!.archived).not.toBeNull();
    expect((await s.call(s.mert, 'POST', `/chat/${design.id}/messages`, { id: s.id(), body: 'Still here?' })).body.error.code).toBe('archived');
  });

  it('is deleted for everyone by whoever opened it and the space’s managers, with its messages and the files nothing else has', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const test = await s.room(s.mert, 'test2', 'private', [ELIF]);
    const blob = (hash: string) => existsSync(join(s.data, 'blobs', hash.slice(0, 2), hash));
    const photo = await s.call(s.elif, 'POST', '/chat/files', new Uint8Array([4, 4, 4]));
    const shared = await s.call(s.elif, 'POST', '/chat/files', new Uint8Array([6, 6]));
    await s.say(s.elif, test.id, 'Trying the reports here', { files: [{ hash: photo.body.hash, name: 'report.png', type: 'image/png' }] });
    await s.say(s.elif, test.id, 'And this one', { files: [{ hash: shared.body.hash, name: 'plan.pdf' }] });
    await s.say(s.elif, general.id, 'Also for everyone', { files: [{ hash: shared.body.hash, name: 'plan.pdf' }] });
    // Elif is in it but did not open it; the general room stays.
    expect((await s.call(s.elif, 'DELETE', `/chat/${test.id}`)).body.error.code).toBe('not-allowed');
    expect((await s.call(s.kaan, 'DELETE', `/chat/${general.id}`)).body.error.code).toBe('general');
    // Archived first, it is deleted all the same.
    await s.call(s.mert, 'PATCH', `/chat/${test.id}`, { archived: true });
    expect((await s.call(s.mert, 'DELETE', `/chat/${test.id}`)).status).toBe(204);
    expect((await s.list(s.elif)).some((chat) => chat.id === test.id)).toBe(false);
    expect((await s.call(s.mert, 'GET', `/spaces/${ACME}/rooms`)).body.some((each: { id: string }) => each.id === test.id)).toBe(false);
    expect((await s.call(s.elif, 'GET', `/chat/${test.id}/messages`)).status).toBe(404);
    expect((await s.call(s.elif, 'GET', '/chat/search?q=reports')).body.messages).toEqual([]);
    // The photo was only here: gone from the disk, and from its sender too. The plan stays, in the general room.
    expect(blob(photo.body.hash)).toBe(false);
    expect((await s.call(s.elif, 'GET', `/chat/files/${photo.body.hash}`)).status).toBe(404);
    expect(blob(shared.body.hash)).toBe(true);
    expect((await s.call(s.mert, 'GET', `/chat/files/${shared.body.hash}`)).status).toBe(200);
    // Its name is free again; a manager deletes a room he did not open.
    const again = await s.room(s.mert, 'test2', 'public');
    expect((await s.call(s.kaan, 'DELETE', `/chat/${again.id}`)).status).toBe(204);
  });

  it('goes with its space, which its managers delete for everyone: its files, rooms, invite link and who was in it (design/spaces.md 10)', async () => {
    const s = await start();
    const blob = (hash: string) => existsSync(join(s.data, 'blobs', hash.slice(0, 2), hash));
    const put = (space: string, path: string, body: string) =>
      s.server.app.request(`${URL}/api/v1/spaces/${space}/files/${path}`, { method: 'PUT', headers: { Authorization: `Bearer ${s.kaan}`, 'Scrawl-Sync': '999', 'If-None-Match': '*' }, body });
    const hashOf = (space: string, path: string) => (s.server.db.prepare('SELECT hash FROM entries WHERE space_id = ? AND path = ?').get(space, path) as { hash: string }).hash;
    expect((await put(ACME, 'Notes/Plan.md', 'only in Acme')).status).toBe(200);
    expect((await put(ACME, 'Notes/Shared.md', 'in both spaces')).status).toBe(200);
    expect((await put(OTHER, 'Shared.md', 'in both spaces')).status).toBe(200);
    const plan = hashOf(ACME, 'Notes/Plan.md');
    const both = hashOf(ACME, 'Notes/Shared.md');
    const test = await s.room(s.mert, 'test2', 'private', [ELIF]);
    const photo = await s.call(s.elif, 'POST', '/chat/files', new Uint8Array([4, 4, 4]));
    await s.say(s.elif, test.id, 'Trying the reports here', { files: [{ hash: photo.body.hash, name: 'report.png', type: 'image/png' }] });
    const { link } = await s.as(s.kaan).setSpaceLink(ACME, 7);
    const idOf = async (email: string) => (await s.as(s.kaan).members(ACME)).find((member) => member.email === email)!.id;
    // A member does not delete it, nor someone not in it, nor the owner of a space he is not in; a personal space is not deleted.
    expect((await s.call(s.mert, 'DELETE', `/spaces/${ACME}`)).body.error.code).toBe('not-allowed');
    expect((await s.call(s.deniz, 'DELETE', `/spaces/${ACME}`)).body.error.code).toBe('not-member');
    await s.as(s.mert).openSpace('sp-mertmert', 'Personal', true);
    expect((await s.call(s.mert, 'DELETE', '/spaces/sp-mertmert')).body.error.code).toBe('personal');
    await s.as(s.kaan).setRole(await idOf('elif@example.com'), 'admin');
    await s.as(s.elif).openSpace('sp-elifelif', 'Elif’s');
    expect((await s.call(s.kaan, 'DELETE', '/spaces/sp-elifelif')).body.error.code).toBe('not-member');
    // Made a manager, Mert deletes it.
    await s.as(s.kaan).setMemberRole(ACME, await idOf('mert@example.com'), 'manager');
    expect((await s.call(s.mert, 'DELETE', `/spaces/${ACME}`)).status).toBe(204);
    // Gone for everyone in it: from their spaces, its files, its rooms and their messages.
    for (const token of [s.kaan, s.mert, s.elif]) expect((await s.call(token, 'GET', '/spaces')).body.some((space: { id: string }) => space.id === ACME)).toBe(false);
    expect((await s.call(s.elif, 'GET', `/spaces/${ACME}/changes`)).body.error.code).toBe('no-space');
    expect((await s.list(s.elif)).some((chat) => chat.space === ACME)).toBe(false);
    expect((await s.call(s.elif, 'GET', '/chat/search?q=reports')).body.messages).toEqual([]);
    // What only it had leaves the disk; a file another space has too stays.
    expect(blob(plan)).toBe(false);
    expect(blob(photo.body.hash)).toBe(false);
    expect(blob(both)).toBe(true);
    expect((await s.call(s.deniz, 'GET', `/spaces/${OTHER}/files/Shared.md`)).status).toBe(200);
    // Its invite link leads nowhere; its id is free again, with no one in it but who opens it.
    expect((await s.call(s.kaan, 'GET', `/invites/${link.split('/').pop()}`)).body.error.code).toBe('no-invite');
    expect((await s.call(s.kaan, 'POST', '/spaces', { id: ACME, name: 'Acme' })).status).toBe(200);
    expect(await s.as(s.kaan).members(ACME)).toHaveLength(1);
  });

  it('is made private or public by whoever opened it and the space’s managers; the general room stays public', async () => {
    const s = await start();
    const design = await s.room(s.mert, 'design', 'public');
    await s.call(s.elif, 'POST', `/chat/${design.id}/join`);
    expect((await s.call(s.elif, 'PATCH', `/chat/${design.id}`, { kind: 'private' })).body.error.code).toBe('not-allowed');
    expect((await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { kind: 'secret' })).body.error.code).toBe('bad-kind');
    // Made private, those in it stay; Kaan, who manages Acme but did not join it, no longer sees it.
    expect((await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { kind: 'private' })).body.kind).toBe('private');
    expect((await s.list(s.elif)).some((chat) => chat.id === design.id)).toBe(true);
    expect((await s.call(s.kaan, 'GET', `/chat/${design.id}`)).status).toBe(404);
    // Made public again, he reads it.
    expect((await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { kind: 'public' })).body.kind).toBe('public');
    expect((await s.call(s.kaan, 'GET', `/chat/${design.id}`)).status).toBe(200);
    const general = (await s.list(s.kaan)).find((chat) => chat.general)!;
    expect((await s.call(s.kaan, 'PATCH', `/chat/${general.id}`, { kind: 'private' })).body.error.code).toBe('general');
    await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { archived: true });
    expect((await s.call(s.mert, 'PATCH', `/chat/${design.id}`, { kind: 'private' })).body.error.code).toBe('archived');
  });

  it('keeps a person’s picture, seen by whoever shares a space or a conversation with them', async () => {
    const s = await start();
    // A WebP's first bytes, and what is not a picture.
    const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20, 1, 2, 3, 4]);
    expect((await s.call(s.mert, 'PUT', '/me/picture', new Uint8Array([1, 2, 3]))).body.error.code).toBe('not-a-picture');
    expect((await s.call(s.mert, 'PUT', '/me/picture', new Uint8Array(300 * 1024).fill(0xff))).body.error.code).toBe('too-large');
    const set = await s.call(s.mert, 'PUT', '/me/picture', webp);
    expect(set.body.picture).toMatch(/^[0-9a-f]{64}$/);
    expect((await s.call(s.mert, 'GET', '/me')).body.picture).toBe(set.body.picture);
    // In Acme's general room and among Acme's people, with its version.
    const general = (await s.list(s.kaan)).find((chat) => chat.general && chat.space === ACME)!;
    expect((general.members as { id: string; picture?: string }[]).find((person) => person.id === MERT)!.picture).toBe(set.body.picture);
    expect(((await s.call(s.kaan, 'GET', `/spaces/${ACME}/members`)).body as { id: string; picture: string | null }[]).find((each) => each.id === MERT)!.picture).toBe(set.body.picture);
    // Kaan reads it; Deniz, in no space or conversation with Mert, does not.
    const read = await s.server.app.request(`${URL}/api/v1/people/${MERT}/picture`, { headers: { Authorization: `Bearer ${s.kaan}` } });
    expect(read.headers.get('content-type')).toBe('image/webp');
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(webp);
    expect((await s.call(s.deniz, 'GET', `/people/${MERT}/picture`)).status).toBe(404);
    // Taken away, there is none.
    expect((await s.call(s.mert, 'DELETE', '/me/picture')).status).toBe(204);
    expect((await s.call(s.mert, 'GET', '/me')).body.picture).toBeNull();
    expect((await s.call(s.kaan, 'GET', `/people/${MERT}/picture`)).status).toBe(404);
  });

  it('shows a person by the name their Profile has now, and leaves their time zone and role', async () => {
    const s = await start();
    await s.call(s.mert, 'PATCH', '/me', { timeZone: 'Europe/Istanbul' });
    const told = await s.call(s.mert, 'PATCH', '/me', { name: '  Mert Kaya  ' });
    expect(told.body).toMatchObject({ id: MERT, name: 'Mert Kaya', role: 'member', timeZone: 'Europe/Istanbul' });
    const general = (await s.list(s.kaan)).find((chat) => chat.general && chat.space === ACME)!;
    expect((general.members as { id: string; name: string }[]).find((person) => person.id === MERT)!.name).toBe('Mert Kaya');
    expect((await s.as(s.kaan).members(ACME)).find((each) => each.id === MERT)!.name).toBe('Mert Kaya');
    expect((await s.call(s.mert, 'PATCH', '/me', { name: ' ' })).body.error.code).toBe('bad-name');
    expect((await s.call(s.mert, 'GET', '/me')).body.name).toBe('Mert Kaya');
  });

  it('changes the email a person signs in with to their Profile’s, the password and keys kept, and not to another account’s', async () => {
    const s = await start();
    const old = (await s.call(s.mert, 'GET', '/me')).body.email as string;
    const kaan = (await s.call(s.kaan, 'GET', '/me')).body.email as string;
    expect((await s.call(s.mert, 'PATCH', '/me', { email: kaan.toUpperCase() })).body.error.code).toBe('email-taken');
    expect((await s.call(s.mert, 'PATCH', '/me', { email: 'mert' })).body.error.code).toBe('bad-email');
    expect((await s.call(s.mert, 'GET', '/me')).body.email).toBe(old);
    // The same one in another case is their own.
    expect((await s.call(s.mert, 'PATCH', '/me', { email: old.toUpperCase() })).body.email).toBe(old.toUpperCase());
    expect((await s.call(s.mert, 'PATCH', '/me', { email: ' mert@new.example.com ' })).body).toMatchObject({ id: MERT, email: 'mert@new.example.com' });
    // The key goes on working, and others see the new one.
    expect((await s.call(s.mert, 'GET', '/me')).body.email).toBe('mert@new.example.com');
    expect((await s.as(s.kaan).members(ACME)).find((each) => each.id === MERT)!.email).toBe('mert@new.example.com');
  });

  it('changes a person’s own password with the current one, and signs out their other devices only when asked', async () => {
    const s = await start();
    const { email } = (await s.call(s.mert, 'GET', '/me')).body as { email: string };
    const signIn = async (password: string) => (await s.server.app.request(`${URL}/api/v1/sessions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, device: 'Phone' }) }));
    const wrong = await s.call(s.mert, 'POST', '/me/password', { current: 'not it at all', password: 'a new password' });
    expect([wrong.status, wrong.body.error.code]).toEqual([403, 'wrong-password']);
    expect((await s.call(s.mert, 'POST', '/me/password', { current: PASSWORD, password: 'short' })).body.error.code).toBe('short-password');
    const phone = ((await (await signIn(PASSWORD)).json()) as { token: string }).token;
    expect((await s.call(s.mert, 'POST', '/me/password', { current: PASSWORD, password: 'a new password' })).status).toBe(204);
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await s.call(phone, 'GET', '/me')).status).toBe(200);
    // Asked for: the others end, this one stays, and nobody else's.
    expect((await s.call(s.mert, 'POST', '/me/password', { current: 'a new password', password: 'a newer password', others: true })).status).toBe(204);
    expect((await s.call(phone, 'GET', '/me')).status).toBe(401);
    expect((await s.call(s.mert, 'GET', '/me')).status).toBe(200);
    expect((await s.call(s.kaan, 'GET', '/me')).status).toBe(200);
    // Five tries a minute.
    await s.call(s.mert, 'POST', '/me/password', { current: 'guess', password: 'a newer password' });
    expect((await s.call(s.mert, 'POST', '/me/password', { current: 'guess', password: 'a newer password' })).status).toBe(429);
  });

  it('takes someone taken out of a space out of its rooms, and does not bring them back when they come back', async () => {
    const s = await start();
    const founders = await s.room(s.kaan, 'founders', 'private', [MERT]);
    await s.as(s.kaan).removeMember(ACME, MERT);
    expect((await s.call(s.mert, 'GET', `/chat/${founders.id}`)).status).toBe(404);
    expect(await s.list(s.mert)).toEqual([]);
    const { link } = await s.as(s.kaan).invite(ACME);
    await s.as(null).accept(link.split('/').pop()!, { name: '', email: 'mert@example.com', password: PASSWORD, person: '', device: 'Laptop' });
    expect((await s.list(s.mert)).map((chat) => chat.name)).toEqual(['general']);
  });
});

describe('direct messages', () => {
  it('is one conversation for the same people, with those who share a space, nine at most', async () => {
    const s = await start();
    const dm = await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] });
    expect(dm.body).toMatchObject({ kind: 'direct', space: null, name: '', notify: 'all' });
    expect((await s.call(s.mert, 'POST', '/chat/direct', { people: [KAAN] })).body.id).toBe(dm.body.id);
    const group = await s.call(s.kaan, 'POST', '/chat/direct', { people: [ELIF, MERT] });
    expect(group.body.id).not.toBe(dm.body.id);
    expect((group.body.members as { id: string }[]).map((person) => person.id).sort()).toEqual([ELIF, KAAN, MERT].sort());
    expect((await s.call(s.mert, 'POST', '/chat/direct', { people: [DENIZ] })).body.error.code).toBe('not-shared');
    expect((await s.call(s.kaan, 'POST', '/chat/direct', { people: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'] })).body.error.code).toBe('too-many-people');
    expect((await s.call(s.kaan, 'DELETE', `/chat/${dm.body.id}/members/${KAAN}`)).body.error.code).toBe('direct');
    expect((await s.call(s.elif, 'GET', `/chat/${dm.body.id}`)).status).toBe(404);
  });

  it('comes back to everyone in it when a message comes, after it was hidden', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    expect((await s.call(s.mert, 'PATCH', `/chat/${dm.id}/me`, { hidden: true })).body.hidden).toBe(true);
    await s.say(s.kaan, dm.id, 'Here: developer.apple.com/account');
    expect((await s.call(s.mert, 'GET', `/chat/${dm.id}`)).body).toMatchObject({ hidden: false, unread: 1, alerts: 1 });
    expect((await s.call(s.kaan, 'PATCH', `/chat/${(await s.general(s.kaan)).id}/me`, { hidden: true })).body.error.code).toBe('not-direct');
  });

  it('is read, not written, once the other one is off the server', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    await s.say(s.mert, dm.id, 'Bye');
    await s.as(s.kaan).removePerson(MERT);
    const after = await s.call(s.kaan, 'GET', `/chat/${dm.id}`);
    expect(after.body.gone).toEqual([MERT]);
    expect((await s.call(s.kaan, 'GET', `/chat/${dm.id}/messages`)).body.messages).toHaveLength(1);
    expect((await s.call(s.kaan, 'POST', `/chat/${dm.id}/messages`, { id: s.id(), body: 'Still there?' })).body.error.code).toBe('gone');
  });
});

describe('messages', () => {
  it('is written once for its id, in order, and answers with a quote', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const first = await s.call(s.mert, 'POST', `/chat/${general.id}/messages`, { id: 'm-from-mert-1', body: 'Pushed 0.2.21' });
    const again = await s.call(s.mert, 'POST', `/chat/${general.id}/messages`, { id: 'm-from-mert-1', body: 'Pushed 0.2.21' });
    expect(again.body).toEqual(first.body);
    expect((await s.call(s.elif, 'POST', `/chat/${general.id}/messages`, { id: 'm-from-mert-1', body: 'Mine' })).body.error.code).toBe('message-exists');
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/messages`, { id: 'short', body: 'x' })).body.error.code).toBe('bad-message');
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/messages`, { id: s.id(), body: '   ' })).body.error.code).toBe('empty');
    const reply = await s.say(s.kaan, general.id, 'Looks good', { replyTo: 'm-from-mert-1' });
    expect(reply).toMatchObject({ seq: 2, author: KAAN, replyTo: { id: 'm-from-mert-1', author: MERT, text: 'Pushed 0.2.21', file: null, deleted: false } });
    expect((await s.call(s.kaan, 'POST', `/chat/${general.id}/messages`, { id: s.id(), body: 'x', replyTo: 'nothing-like-it' })).body.error.code).toBe('no-message');
    const page = await s.call(s.elif, 'GET', `/chat/${general.id}/messages`);
    expect(page.body.messages.map((each: { seq: number }) => each.seq)).toEqual([1, 2]);
    expect(page.body).toMatchObject({ older: false, newer: false });
  });

  it('is changed by whoever wrote it, and deleted by them or a manager, keeping its place', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const mine = await s.say(s.mert, general.id, 'Teh release is out');
    expect((await s.call(s.elif, 'PATCH', `/chat/messages/${mine.id}`, { body: 'Mine now' })).body.error.code).toBe('not-yours');
    s.later(60_000);
    const edited = await s.call(s.mert, 'PATCH', `/chat/messages/${mine.id}`, { body: 'The release is out' });
    expect(edited.body).toMatchObject({ body: 'The release is out', edited: Date.UTC(2026, 9, 24, 10, 1) });
    expect(edited.body.rev).toBeGreaterThan(mine.rev);
    const quoted = await s.say(s.elif, general.id, 'Finally', { replyTo: mine.id });
    expect((await s.call(s.elif, 'DELETE', `/chat/messages/${mine.id}`)).body.error.code).toBe('not-yours');
    // Kaan manages Acme.
    const deleted = await s.call(s.kaan, 'DELETE', `/chat/messages/${mine.id}`);
    expect(deleted.body).toMatchObject({ body: '', seq: mine.seq, files: [] });
    expect(deleted.body.deleted).not.toBeNull();
    expect((await s.call(s.mert, 'PATCH', `/chat/messages/${mine.id}`, { body: 'Back' })).body.error.code).toBe('deleted');
    const page = (await s.call(s.elif, 'GET', `/chat/${general.id}/messages`)).body.messages;
    expect(page.find((each: { id: string }) => each.id === quoted.id).replyTo).toMatchObject({ deleted: true, text: '' });
  });

  it('is forwarded with its words and files and where it came from, to another conversation someone sees', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const file = await s.call(s.elif, 'POST', '/chat/files', new Uint8Array([1, 2, 3, 4]));
    const source = await s.say(s.elif, general.id, 'The drag preview is cut off', { files: [{ hash: file.body.hash, name: 'drag-preview.png', type: 'image/png', width: 600, height: 340 }] });
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    const forwarded = await s.say(s.kaan, dm.id, 'ignored', { forwardOf: source.id });
    expect(forwarded).toMatchObject({
      body: 'The drag preview is cut off',
      files: [{ hash: file.body.hash, name: 'drag-preview.png', type: 'image/png', size: 4, width: 600, height: 340 }],
      forwarded: { chat: general.id, kind: 'public', name: 'general', author: ELIF, authorName: 'Elif' },
    });
    expect((await s.call(s.kaan, 'PATCH', `/chat/messages/${forwarded.id}`, { body: 'Changed' })).body.error.code).toBe('forwarded');
    // Mert sees the file through the forwarded message; Deniz, in no conversation with it, does not.
    expect((await s.call(s.mert, 'GET', `/chat/files/${file.body.hash}`)).status).toBe(200);
    expect((await s.call(s.deniz, 'GET', `/chat/files/${file.body.hash}`)).status).toBe(404);
  });

  it('takes reactions, one of each emoji from each person', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const message = await s.say(s.mert, general.id, 'Deploy done');
    await s.call(s.kaan, 'PUT', `/chat/messages/${message.id}/reactions/${encodeURIComponent('👍')}`);
    await s.call(s.elif, 'PUT', `/chat/messages/${message.id}/reactions/${encodeURIComponent('👍')}`);
    await s.call(s.elif, 'PUT', `/chat/messages/${message.id}/reactions/${encodeURIComponent('👍')}`);
    const reacted = await s.call(s.elif, 'PUT', `/chat/messages/${message.id}/reactions/${encodeURIComponent('🎉')}`);
    expect(reacted.body.reactions).toEqual([{ emoji: '👍', people: [KAAN, ELIF] }, { emoji: '🎉', people: [ELIF] }]);
    const off = await s.call(s.kaan, 'DELETE', `/chat/messages/${message.id}/reactions/${encodeURIComponent('👍')}`);
    expect(off.body.reactions).toEqual([{ emoji: '👍', people: [ELIF] }, { emoji: '🎉', people: [ELIF] }]);
    expect((await s.call(s.kaan, 'PUT', `/chat/messages/${message.id}/reactions/ok`)).body.error.code).toBe('bad-emoji');
  });

  it('keeps the mentions of people in the conversation, and @room only in a room', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const said = await s.say(s.kaan, general.id, `[@Mert](scrawl:person/${MERT}) and [@Deniz](scrawl:person/${DENIZ}), see this. [@room](scrawl:room)`);
    expect(said).toMatchObject({ mentions: [MERT], mentionsRoom: true });
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    expect(await s.say(s.kaan, dm.id, '[@room](scrawl:room)')).toMatchObject({ mentionsRoom: false });
  });

  it('pages a long conversation from its end, before and after a place, and around a message', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const sent = [];
    for (let n = 1; n <= 12; n++) sent.push(await s.say(s.kaan, general.id, `Message ${n}`));
    const seqs = async (query: string) => {
      const page = (await s.call(s.mert, 'GET', `/chat/${general.id}/messages?${query}`)).body;
      return [page.messages.map((each: { seq: number }) => each.seq), page.older, page.newer];
    };
    expect(await seqs('limit=5')).toEqual([[8, 9, 10, 11, 12], true, false]);
    expect(await seqs('limit=5&before=8')).toEqual([[3, 4, 5, 6, 7], true, true]);
    expect(await seqs('limit=5&after=9')).toEqual([[10, 11, 12], true, false]);
    expect(await seqs(`limit=4&around=${sent[5].id}`)).toEqual([[4, 5, 6, 7], true, true]);
  });

  it('is not written faster than thirty in ten seconds by one person', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    for (let n = 0; n < 30; n++) await s.say(s.kaan, general.id, `Line ${n}`);
    expect((await s.call(s.kaan, 'POST', `/chat/${general.id}/messages`, { id: s.id(), body: 'One more' })).status).toBe(429);
    s.later(10_001);
    await s.say(s.kaan, general.id, 'One more');
  });
});

describe('reading', () => {
  it('counts what someone did not read, and what tells them: all, their mentions, or nothing', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    await s.say(s.kaan, general.id, 'Office is closed on Friday');
    await s.say(s.kaan, general.id, `[@Mert](scrawl:person/${MERT}) can you lock up?`);
    // A public room tells of every message until its person chooses otherwise.
    expect(await s.call(s.mert, 'GET', `/chat/${general.id}`).then((each) => each.body)).toMatchObject({ notify: 'all', unread: 2, alerts: 2, readSeq: 0 });
    expect(await s.call(s.kaan, 'GET', `/chat/${general.id}`).then((each) => each.body)).toMatchObject({ unread: 0, readSeq: 2 });
    await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { notify: 'mentions' });
    expect((await s.call(s.mert, 'GET', `/chat/${general.id}`)).body).toMatchObject({ notify: 'mentions', alerts: 1 });
    await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { notify: 'off' });
    expect((await s.call(s.mert, 'GET', `/chat/${general.id}`)).body).toMatchObject({ notify: 'off', unread: 2, alerts: 0 });
    expect((await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { notify: 'loud' })).body.error.code).toBe('bad-notify');
    // Read up to the first, then a stale device says it read nothing: it never goes back.
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/read`, { seq: 1 })).body).toMatchObject({ readSeq: 1, unread: 1 });
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/read`, { seq: 0 })).body.readSeq).toBe(1);
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/read`, { seq: 99 })).body).toMatchObject({ readSeq: 2, unread: 0 });
  });

  it('mutes a conversation for a while, keeping the choice it comes back to', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    await s.say(s.kaan, general.id, 'Office is closed on Friday');
    // The test server's clock.
    const now = Date.UTC(2026, 9, 24, 10, 0);
    const hour = now + 60 * 60 * 1000;
    const muted = (await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { mutedUntil: hour })).body;
    expect(muted).toMatchObject({ notify: 'all', mutedUntil: hour, unread: 1, alerts: 0 });
    const said = await s.say(s.kaan, general.id, 'Lunch at noon?');
    expect(s.server.chats.alertsFor(said.id).map((each) => each.account)).not.toContain(MERT);
    // A choice made ends it; and it is a time ahead, within a week.
    const chosen = (await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { notify: 'mentions' })).body;
    expect(chosen.notify).toBe('mentions');
    expect(chosen.mutedUntil).toBeUndefined();
    for (const bad of [now - 1000, now + 8 * 24 * 60 * 60 * 1000, 'tomorrow']) {
      expect((await s.call(s.mert, 'PATCH', `/chat/${general.id}/me`, { mutedUntil: bad })).body.error.code).toBe('bad-mute');
    }
  });

  it('tells the others in a direct message how far each read, for Seen', async () => {
    const s = await start();
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [ELIF] })).body;
    const asked = await s.say(s.kaan, dm.id, 'Could you send me a voice message?');
    expect((await s.call(s.kaan, 'GET', `/chat/${dm.id}`)).body.reads).toEqual({ [ELIF]: 0 });
    await s.call(s.elif, 'POST', `/chat/${dm.id}/read`, { seq: asked.seq });
    expect((await s.call(s.kaan, 'GET', `/chat/${dm.id}`)).body.reads).toEqual({ [ELIF]: 1 });
    expect((await s.general(s.kaan)).reads).toBeNull();
  });
});

describe('files', () => {
  it('is attached only by whoever uploaded it, and given to those in its conversation', async () => {
    const s = await start();
    const founders = await s.room(s.kaan, 'founders', 'private', [MERT]);
    const photo = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([9, 8, 7]));
    const thumb = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([1]));
    expect(photo.body).toMatchObject({ size: 3 });
    expect((await s.call(s.mert, 'POST', `/chat/${founders.id}/messages`, { id: s.id(), body: 'Mine', files: [{ hash: photo.body.hash, name: 'x.png' }] })).body.error.code).toBe('bad-file');
    // Before it is in a message, only Kaan gets it.
    expect((await s.call(s.mert, 'GET', `/chat/files/${photo.body.hash}`)).status).toBe(404);
    await s.say(s.kaan, founders.id, '', { files: [{ hash: photo.body.hash, name: 'pitch.png', type: 'image/png', thumb: thumb.body.hash }] });
    const got = await s.server.app.request(`${URL}/api/v1/chat/files/${photo.body.hash}`, { headers: { Authorization: `Bearer ${s.mert}` } });
    expect(got.headers.get('Content-Type')).toBe('image/png');
    expect([...new Uint8Array(await got.arrayBuffer())]).toEqual([9, 8, 7]);
    expect((await s.call(s.mert, 'GET', `/chat/files/${thumb.body.hash}`)).status).toBe(200);
    expect((await s.call(s.elif, 'GET', `/chat/files/${photo.body.hash}`)).status).toBe(404);
    expect((await s.call(s.kaan, 'POST', `/chat/${founders.id}/messages`, { id: s.id(), body: 'x', files: Array.from({ length: 11 }, () => ({ hash: photo.body.hash })) })).body.error.code).toBe('too-many-files');
  });

  it('is no longer given once the message that had it is deleted', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const photo = await s.call(s.mert, 'POST', '/chat/files', new Uint8Array([5, 5]));
    const message = await s.say(s.mert, general.id, 'Oops', { files: [{ hash: photo.body.hash, name: 'secret.png' }] });
    expect((await s.call(s.elif, 'GET', `/chat/files/${photo.body.hash}`)).status).toBe(200);
    await s.call(s.mert, 'DELETE', `/chat/messages/${message.id}`);
    expect((await s.call(s.elif, 'GET', `/chat/files/${photo.body.hash}`)).status).toBe(404);
  });
});

/**
 * ffmpeg as a test has it: a file's first byte says what its picture is, 1 HEVC, 2 H.264, 3 not a
 * video it reads; a copy and a first picture are written as words, and each call is counted.
 */
function fakeTools() {
  const calls = { probe: 0, convert: 0, poster: 0 };
  const tools: VideoTools = {
    probe: async (file) => {
      calls.probe++;
      const first = readFileSync(file)[0];
      if (first === 3) throw new Error('Invalid data found when processing input');
      return { codec: first === 1 ? 'hevc' : 'h264', width: 1080, height: 1920, duration: 13, audio: 'aac', hdr: false } satisfies Probe;
    },
    convert: async (file, out) => {
      calls.convert++;
      writeFileSync(out, `copy of ${readFileSync(file).toString('hex')}`);
    },
    poster: async (_file, out) => {
      calls.poster++;
      writeFileSync(out, 'first picture');
    },
  };
  return { tools, calls };
}

describe('videos', () => {
  it('gives a video that is not H.264 a copy, and its size, length and first picture, telling its conversation', async () => {
    const { tools, calls } = fakeTools();
    const s = await start({ videoTools: tools });
    const general = await s.general(s.kaan);
    const video = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([1, 0, 0, 7]));
    const tell = vi.spyOn(s.server.live, 'tell');
    // The iPhone could not measure it: it goes with nothing but its name and type.
    const sent = await s.say(s.kaan, general.id, '', { files: [{ hash: video.body.hash, name: 'ScreenRecording.mp4', type: 'video/mp4' }] });
    expect(sent.files[0]).toMatchObject({ preparing: true });
    expect(sent.files[0].play).toBeUndefined();
    await s.server.chats.videos!.kick();

    const [now] = (await s.call(s.mert, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.files[0]).toMatchObject({ codec: 'hevc', width: 1080, height: 1920, duration: 13 });
    expect(now.files[0].preparing).toBeUndefined();
    expect(now.edited).toBeNull();
    expect(now.rev).toBeGreaterThan(sent.rev);
    expect(calls).toEqual({ probe: 1, convert: 1, poster: 1 });
    const heard = tell.mock.calls.map(([, event]) => event as ChatEvent);
    expect(heard.some((event) => event.type === 'message' && event.message.id === sent.id && event.message.files[0]!.play === now.files[0].play)).toBe(true);

    // The copy is read by those in the conversation, as an MP4; Deniz, not in Acme, cannot.
    const copy = await s.server.app.request(`${URL}/api/v1/chat/files/${now.files[0].play}`, { headers: { Authorization: `Bearer ${s.mert}` } });
    expect(copy.headers.get('Content-Type')).toBe('video/mp4');
    expect(await copy.text()).toBe('copy of 01000007');
    expect(await (await s.server.app.request(`${URL}/api/v1/chat/files/${now.files[0].thumb}`, { headers: { Authorization: `Bearer ${s.mert}` } })).text()).toBe('first picture');
    expect((await s.call(s.deniz, 'GET', `/chat/files/${now.files[0].play}`)).status).toBe(404);

    // Sent again or forwarded, it is not converted again; deleted, its copy goes with it.
    const again = await s.say(s.mert, general.id, '', { files: [{ hash: video.body.hash, name: 'again.mp4', type: 'video/mp4' }] });
    expect(again.files[0]).toMatchObject({ play: now.files[0].play, width: 1080, thumb: now.files[0].thumb });
    const design = await s.room(s.kaan, 'design', 'public');
    const forwarded = await s.say(s.kaan, design.id, '', { forwardOf: sent.id });
    expect(forwarded.files[0].play).toBe(now.files[0].play);
    await s.server.chats.videos!.kick();
    expect(calls.convert).toBe(1);
    for (const message of [sent, again, forwarded]) await s.call(message.author === KAAN ? s.kaan : s.mert, 'DELETE', `/chat/messages/${message.id}`);
    expect((await s.call(s.mert, 'GET', `/chat/files/${now.files[0].play}`)).status).toBe(404);
  });

  it('leaves an H.264 video as it is, and says when one could not be read', async () => {
    const { tools, calls } = fakeTools();
    const s = await start({ videoTools: tools });
    const general = await s.general(s.kaan);
    const h264 = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([2, 1]));
    const thumb = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([9]));
    const broken = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([3, 1]));
    const one = await s.say(s.kaan, general.id, '', { files: [{ hash: h264.body.hash, name: 'a.mp4', type: 'video/mp4', width: 640, height: 360, thumb: thumb.body.hash }] });
    const two = await s.say(s.kaan, general.id, '', { files: [{ hash: broken.body.hash, name: 'b.mov', type: 'video/quicktime' }] });
    await s.server.chats.videos!.kick();
    const messages = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages as { id: string; files: Record<string, unknown>[] }[];
    // What the app measured stays; no first picture is made where there is one.
    expect(messages.find((each) => each.id === one.id)!.files[0]).toEqual({ hash: h264.body.hash, name: 'a.mp4', type: 'video/mp4', size: 2, width: 640, height: 360, duration: 13, thumb: thumb.body.hash, codec: 'h264' });
    expect(messages.find((each) => each.id === two.id)!.files[0]).toEqual({ hash: broken.body.hash, name: 'b.mov', type: 'video/quicktime', size: 2 });
    expect(calls).toEqual({ probe: 2, convert: 0, poster: 0 });
  });

  it('looks at the videos sent while the server could not, once it can', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const video = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([1, 2]));
    const sent = await s.say(s.kaan, general.id, '', { files: [{ hash: video.body.hash, name: 'old.mp4', type: 'video/mp4' }] });
    // Without ffmpeg it is kept as it was sent, and not said to be preparing.
    expect(sent.files[0].preparing).toBeUndefined();

    const { tools, calls } = fakeTools();
    s.server.chats.videos = new Videos(s.server.blobs, tools, (skip) => s.server.chats.nextVideo(skip), (hash, result) => s.server.chats.videoDone(hash, result));
    await s.server.chats.lookAtVideos();
    const [now] = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.files[0]).toMatchObject({ codec: 'hevc', width: 1080 });
    expect(typeof now.files[0].play).toBe('string');
    expect(calls.convert).toBe(1);
  });
});

describe('a conversation’s Info and export', () => {
  it('says who changes a room: whoever opened it and the space’s managers, not the others', async () => {
    const s = await start();
    const design = await s.room(s.mert, 'design', 'public');
    expect(design.manage).toBe(true);
    expect((await s.call(s.kaan, 'GET', `/chat/${design.id}`)).body.manage).toBe(true);
    expect((await s.call(s.elif, 'GET', `/chat/${design.id}`)).body.manage).toBe(false);
    expect((await s.call(s.elif, 'PATCH', `/chat/${design.id}`, { topic: 'Mine now' })).status).toBe(403);
    const dm = (await s.call(s.kaan, 'POST', '/chat/direct', { people: [MERT] })).body;
    expect(dm.manage).toBe(false);
  });

  it('lists the files and the links of the messages not deleted, the latest first', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const photo = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([1, 2]));
    const notes = await s.call(s.mert, 'POST', '/chat/files', new Uint8Array([3]));
    await s.say(s.kaan, general.id, 'The board', { files: [{ hash: photo.body.hash, name: 'board.png', type: 'image/png', width: 800, height: 600 }] });
    s.later(60_000);
    await s.say(s.mert, general.id, 'See [the docs](https://scrawlnotes.com/docs) and https://github.com/scrawlnotes/scrawl.', { files: [{ hash: notes.body.hash, name: 'notes.pdf', type: 'application/pdf' }] });
    const gone = await s.say(s.elif, general.id, 'https://example.com/secret');
    await s.call(s.elif, 'DELETE', `/chat/messages/${gone.id}`);
    const shared = (await s.call(s.elif, 'GET', `/chat/${general.id}/shared`)).body;
    expect(shared.files.map((each: { file: { name: string }; author: string }) => [each.file.name, each.author])).toEqual([
      ['notes.pdf', MERT],
      ['board.png', KAAN],
    ]);
    expect(shared.files[1].file).toMatchObject({ type: 'image/png', width: 800, height: 600 });
    expect(shared.links.map((each: { url: string; text: string }) => [each.url, each.text])).toEqual([
      ['https://scrawlnotes.com/docs', 'the docs'],
      ['https://github.com/scrawlnotes/scrawl', 'https://github.com/scrawlnotes/scrawl'],
    ]);
    const founders = await s.room(s.kaan, 'founders', 'private');
    expect((await s.call(s.elif, 'GET', `/chat/${founders.id}/shared`)).status).toBe(404);
  });

  it('finds a link once in a message, without what ends the sentence', () => {
    expect(linksIn('[a](https://x.dev/a) https://x.dev/a, and (https://y.dev/b?c=1).')).toEqual([
      { url: 'https://x.dev/a', text: 'a' },
      { url: 'https://y.dev/b?c=1', text: 'https://y.dev/b?c=1' },
    ]);
  });

  it('exports a conversation as Markdown, a file a month, with its files', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const first = await s.say(s.mert, general.id, 'Can we freeze **main** at noon, [@Kaan Arslan](scrawl:person/' + KAAN + ')?');
    s.later(5 * 60_000);
    const photo = await s.call(s.kaan, 'POST', '/chat/files', new Uint8Array([7, 7, 7]));
    await s.say(s.kaan, general.id, 'Yes. See [Roadmap](scrawl:item/board/sp-acmeacme/Roadmap.board.json "Acme")', { replyTo: first.id, files: [{ hash: photo.body.hash, name: 'plan.png', type: 'image/png' }] });
    const gone = await s.say(s.elif, general.id, 'Wrong room');
    await s.call(s.elif, 'DELETE', `/chat/messages/${gone.id}`);
    s.later(9 * 24 * 60 * 60_000);
    await s.say(s.mert, general.id, 'Next month');
    const response = await s.server.app.request(`${URL}/api/v1/chat/${general.id}/export?tz=Europe/Istanbul`, { headers: { Authorization: `Bearer ${s.elif}` } });
    expect(response.headers.get('Content-Type')).toBe('application/zip');
    expect(response.headers.get('Content-Disposition')).toContain("filename*=UTF-8''general.zip");
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['2026-10.md', '2026-11.md', `_attachments/${photo.body.hash.slice(0, 8)}-plan.png`]);
    expect([...files[`_attachments/${photo.body.hash.slice(0, 8)}-plan.png`]!]).toEqual([7, 7, 7]);
    const october = strFromU8(files['2026-10.md']!);
    expect(october).toContain('# #general · October 2026');
    expect(october).toContain('## Saturday, October 24, 2026');
    expect(october).toContain('**Mert** 13:00\nCan we freeze **main** at noon, @Kaan Arslan?');
    expect(october).toContain('**Kaan Arslan** 13:05\n> **Mert** Can we freeze main at noon, @Kaan Arslan?\n\nYes. See Roadmap\n![plan.png](_attachments/');
    expect(october).toContain('**Elif** 13:05\n*This message was deleted.*');
    expect(october).not.toContain('Wrong room');
    expect(strFromU8(files['2026-11.md']!)).toContain('## Monday, November 2, 2026\n\n**Mert** 13:05\nNext month');
    expect((await s.call(s.deniz, 'GET', `/chat/${general.id}/export`)).status).toBe(404);
  });
});

describe('webhooks', () => {
  /** #dev, opened by Mert with Kaan in it, and a webhook of his there. */
  async function withHook() {
    const s = await start();
    const room = await s.room(s.mert, 'dev', 'public', [KAAN]);
    const added = await s.call(s.mert, 'POST', `/chat/${room.id}/webhooks`, { name: '  Test  app ' });
    expect(added.status).toBe(200);
    const post = async (body: unknown, url: string = added.body.url) => {
      const response = await s.server.app.request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
      return { status: response.status, text: await response.text() };
    };
    const last = async (token = s.kaan) => (await s.call(token, 'GET', `/chat/${room.id}/messages`)).body.messages.at(-1);
    const info = async (token: string) => (await s.list(token)).find((chat) => chat.id === room.id)!;
    return { ...s, room, hook: added.body.webhook as { id: string }, url: added.body.url as string, post, last, info };
  }

  it('lets another app write in its room under its own name, and tells whoever added it too', async () => {
    const s = await withHook();
    expect(s.url).toMatch(/^https:\/\/kaan\.scrawlnotes\.com\/hook\/[\w-]{43}$/);
    expect(await s.post({ text: '**Tests passed**, @Mert' })).toEqual({ status: 200, text: 'ok' });
    const message = await s.last();
    expect(message).toMatchObject({ webhook: { id: s.hook.id, name: 'Test app' }, agent: null, body: `**Tests passed**, [@Mert](scrawl:person/${MERT})`, mentions: [MERT], mentionsRoom: false });
    expect(await s.info(s.mert)).toMatchObject({ unread: 1, alerts: 1 });
    expect(await s.info(s.kaan)).toMatchObject({ unread: 1, alerts: 1 });
    expect(s.server.chats.alertsFor(message.id)).toEqual(expect.arrayContaining([{ account: MERT, mention: true }, { account: KAAN, mention: false }]));
    expect(s.server.chats.pushContent(message.id, MERT)).toMatchObject({ title: '💬 #dev · Acme · Test app', body: 'Tests passed, @Mert' });

    // Someone who asked for mentions alone hears @room.
    await s.call(s.kaan, 'PATCH', `/chat/${s.room.id}/me`, { notify: 'mentions' });
    await s.post({ text: '@room the build is broken' });
    expect(await s.last()).toMatchObject({ mentionsRoom: true });
    expect(await s.info(s.kaan)).toMatchObject({ unread: 2, alerts: 1 });
  });

  it('gives its address once, and keeps its key as a digest', async () => {
    const s = await withHook();
    const key = s.url.split('/').pop()!;
    const listed = (await s.call(s.mert, 'GET', `/chat/${s.room.id}/webhooks`)).body;
    expect(listed).toEqual([{ id: s.hook.id, name: 'Test app', addedBy: MERT, addedAt: expect.any(Number), usedAt: null }]);
    expect(JSON.stringify(s.server.db.prepare('SELECT * FROM webhooks').all())).not.toContain(key);
    await s.post({ text: 'hi' });
    expect((await s.call(s.mert, 'GET', `/chat/${s.room.id}/webhooks`)).body[0].usedAt).toEqual(expect.any(Number));
  });

  it('is seen and changed by whoever opened the room and the space’s managers; in general by the managers alone', async () => {
    const s = await withHook();
    const general = await s.general(s.mert);
    for (const [method, path, body] of [['GET', ''], ['POST', '', { name: 'Mine' }], ['DELETE', `/${s.hook.id}`]] as [string, string, unknown?][]) {
      expect((await s.call(s.elif, method, `/chat/${s.room.id}/webhooks${path}`, body)).body.error.code).toBe('not-allowed');
      expect((await s.call(s.deniz, method, `/chat/${s.room.id}/webhooks${path}`, body)).status).toBe(404);
    }
    expect((await s.call(s.mert, 'POST', `/chat/${general.id}/webhooks`, { name: 'Mine' })).body.error.code).toBe('not-allowed');
    expect((await s.call(s.kaan, 'POST', `/chat/${general.id}/webhooks`, { name: 'Uptime' })).status).toBe(200);
    const direct = (await s.call(s.mert, 'POST', '/chat/direct', { people: [KAAN] })).body;
    expect((await s.call(s.mert, 'POST', `/chat/${direct.id}/webhooks`, { name: 'Mine' })).body.error.code).toBe('direct');
    expect((await s.call(s.mert, 'POST', `/chat/${s.room.id}/webhooks`, { name: ' ' })).body.error.code).toBe('bad-name');
    // One room's webhook is not removed through another.
    expect((await s.call(s.kaan, 'DELETE', `/chat/${general.id}/webhooks/${s.hook.id}`)).status).toBe(204);
    expect((await s.post({ text: 'still here' })).status).toBe(200);
  });

  it('stops at once when removed, and what it wrote stays under its name', async () => {
    const s = await withHook();
    await s.post({ text: 'Tests passed' });
    expect((await s.call(s.kaan, 'DELETE', `/chat/${s.room.id}/webhooks/${s.hook.id}`)).status).toBe(204);
    expect((await s.post({ text: 'again' })).status).toBe(404);
    expect((await s.call(s.mert, 'GET', `/chat/${s.room.id}/webhooks`)).body).toEqual([]);
    expect(await s.last()).toMatchObject({ body: 'Tests passed', webhook: { name: 'Test app' } });
  });

  it('refuses what is not a message, one too large, too many at once, and an archived or deleted room', async () => {
    const s = await withHook();
    for (const body of ['not JSON', {}, { text: '  ' }, { text: 5 }, { blocks: [] }]) expect((await s.post(body)).status).toBe(400);
    expect((await s.post({ text: 'x'.repeat(40_001) })).status).toBe(422);
    expect((await s.post({ text: 'x'.repeat(300_000) })).status).toBe(413);
    expect((await s.post({ text: 'hi' }, `${URL}/hook/nothing`)).status).toBe(404);
    for (let n = 0; n < 30; n++) expect((await s.post({ text: `${n}` })).status).toBe(200);
    expect((await s.post({ text: 'one more' })).status).toBe(429);
    s.later(11_000);
    await s.call(s.mert, 'PATCH', `/chat/${s.room.id}`, { archived: true });
    expect((await s.post({ text: 'hi' })).status).toBe(410);
    expect((await s.call(s.mert, 'DELETE', `/chat/${s.room.id}`)).status).toBe(204);
    expect((await s.post({ text: 'hi' })).status).toBe(404);
  });

  it('is no one’s own message: not edited, its name in a quote, a forward and the export, apart from its adder’s in search, kept when they go', async () => {
    const s = await withHook();
    await s.post({ text: 'Tests passed https://ci.example.com/7' });
    const message = await s.last();
    expect((await s.call(s.mert, 'PATCH', `/chat/messages/${message.id}`, { body: 'changed' })).body.error.code).toBe('not-yours');
    expect((await s.say(s.kaan, s.room.id, 'nice', { replyTo: message.id })).replyTo).toMatchObject({ webhook: 'Test app', text: 'Tests passed https://ci.example.com/7' });
    const general = await s.general(s.kaan);
    expect((await s.say(s.kaan, general.id, '', { forwardOf: message.id })).forwarded).toMatchObject({ authorName: 'Test app' });
    expect((await s.call(s.kaan, 'GET', `/chat/search?q=passed&from=${MERT}`)).body.messages).toEqual([]);
    expect((await s.call(s.kaan, 'GET', `/chat/${s.room.id}/shared`)).body.links[0]).toMatchObject({ webhook: 'Test app' });
    const { entries } = s.server.chats.exportOf(KAAN, s.room.id, 'UTC');
    expect(entries[0]!.text).toContain('**Test app** 10:00\nTests passed');
    expect(entries[0]!.text).toContain('> **Test app** Tests passed');
    expect((await s.call(s.mert, 'DELETE', '/me', { password: PASSWORD })).status).toBeLessThan(300);
    expect((await s.call(s.kaan, 'GET', `/chat/${s.room.id}/messages`)).body.messages[0]).toMatchObject({ body: 'Tests passed https://ci.example.com/7', deleted: null });
  });
});

describe('what changed', () => {
  it('gives the conversations without a cursor, then what changed after it, edits and reactions too', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    const first = await s.call(s.mert, 'GET', '/chat');
    expect(first.body).toMatchObject({ full: true, messages: [] });
    const cursor = first.body.cursor as number;
    const said = await s.say(s.kaan, general.id, 'Standup in five');
    await s.call(s.elif, 'PUT', `/chat/messages/${said.id}/reactions/${encodeURIComponent('👀')}`);
    const other = await s.say(s.kaan, (await s.general(s.kaan, OTHER)).id, 'Only for Other');
    const changes = (await s.call(s.mert, 'GET', `/chat/changes?cursor=${cursor}`)).body;
    expect(changes.messages.map((each: { id: string }) => each.id)).toEqual([said.id]);
    expect(changes.messages[0].reactions).toEqual([{ emoji: '👀', people: [ELIF] }]);
    expect(changes.chats.find((chat: { id: string }) => chat.id === general.id)).toMatchObject({ unread: 1, last: { id: said.id } });
    expect(changes.messages.some((each: { id: string }) => each.id === other.id)).toBe(false);
    expect((await s.call(s.mert, 'GET', `/chat/changes?cursor=${changes.cursor}`)).body.messages).toEqual([]);
  });

  it('says so on the server’s page', async () => {
    const s = await start();
    expect(await (await s.server.app.request(`${URL}/api/v1/server`)).json()).toMatchObject({ chat: true });
  });
});

describe('the live channel', () => {
  /** A server listening on this computer, and a device of someone's on its live channel, keeping what it hears. */
  async function listening() {
    const s = await start();
    const sockets = new WebSocketServer({ noServer: true });
    const http = serve({ fetch: s.server.app.fetch, port: 0, websocket: { server: sockets } });
    await new Promise<void>((resolve) => http.once('listening', () => resolve()));
    const port = (http.address() as AddressInfo).port;
    closers.unshift(async () => {
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    });
    const device = async (token: string) => {
      const heard: { type: string; [key: string]: unknown }[] = [];
      const socket = new WebSocket(`ws://localhost:${port}/api/v1/live`);
      socket.onmessage = (event) => heard.push(JSON.parse(String(event.data)) as { type: string });
      await new Promise((resolve) => (socket.onopen = resolve));
      socket.send(JSON.stringify({ type: 'hello', token }));
      await until(() => heard.some((each) => each.type === 'ready'));
      closers.unshift(() => socket.close());
      return { heard, say: (what: object) => socket.send(JSON.stringify(what)), of: (type: string) => heard.filter((each) => each.type === type) };
    };
    return { ...s, device };
  }

  async function until(check: () => boolean) {
    for (let waited = 0; !check(); waited += 20) {
      if (waited > 3000) throw new Error('Waited too long');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  it('brings a message to everyone in its conversation, and to no one else', async () => {
    const s = await listening();
    const founders = await s.room(s.kaan, 'founders', 'private', [MERT]);
    const mert = await s.device(s.mert);
    const elif = await s.device(s.elif);
    const said = await s.say(s.kaan, founders.id, 'Two intros came in');
    await until(() => mert.of('message').length === 1);
    expect(mert.of('message')[0]).toMatchObject({ chat: founders.id, message: { id: said.id, body: 'Two intros came in' } });
    await s.say(s.kaan, (await s.general(s.kaan)).id, 'For everyone');
    await until(() => elif.of('message').length === 1);
    expect((elif.of('message')[0]!.message as { body: string }).body).toBe('For everyone');
  });

  it('tells the others that someone is writing, a few seconds apart at most', async () => {
    const s = await listening();
    const general = await s.general(s.kaan);
    const mert = await s.device(s.mert);
    const kaan = await s.device(s.kaan);
    kaan.say({ type: 'typing', chat: general.id });
    kaan.say({ type: 'typing', chat: general.id });
    await until(() => mert.of('typing').length === 1);
    expect(mert.of('typing')[0]).toEqual({ type: 'typing', chat: general.id, account: KAAN });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mert.of('typing')).toHaveLength(1);
    expect(kaan.of('typing')).toHaveLength(0);
  });

  it('tells those who share a space who is using Scrawl now', async () => {
    const s = await listening();
    const mert = await s.device(s.mert);
    const deniz = await s.device(s.deniz);
    expect(mert.of('presence')[0]).toEqual({ type: 'presence', active: [] });
    const kaan = await s.device(s.kaan);
    kaan.say({ type: 'active', active: true, viewing: null });
    await until(() => mert.of('presence').length === 2);
    expect(mert.of('presence')[1]).toEqual({ type: 'presence', account: KAAN, active: true });
    expect(s.server.live.isActive(KAAN)).toBe(true);
    // Deniz shares Other with Kaan, so he hears it too; Mert and Deniz share nothing.
    await until(() => deniz.of('presence').length === 2);
    mert.say({ type: 'active', active: true, viewing: null });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(deniz.of('presence')).toHaveLength(2);
    const late = await s.device(s.elif);
    expect((late.of('presence')[0]!.active as string[]).sort()).toEqual([KAAN, MERT].sort());
  });
});

describe('links', () => {
  /** A site on this computer: a page that says what it is, one that says nothing, a redirect and its picture. */
  async function site() {
    const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
    const seen: string[] = [];
    const server = createServer((request, response) => {
      seen.push(request.url ?? '');
      if (request.url === '/post?utm_source=mail') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return response.end(
          '<html><head><title>Ignored</title><meta property="og:site_name" content="TeamGram">' +
            '<meta property="og:title" content="CRM&#8217;inizle konuşun">' +
            '<meta name="description" content="Asistan ve MCP &amp; daha fazlası"><meta property="og:image" content="/card.png"></head><body>…</body></html>',
        );
      }
      if (request.url === '/plain') {
        response.writeHead(200, { 'Content-Type': 'text/html' });
        return response.end('<html><head></head><body>Nothing said</body></html>');
      }
      if (request.url === '/moved') {
        response.writeHead(301, { Location: '/post?utm_source=mail' });
        return response.end();
      }
      if (request.url === '/card.png') {
        response.writeHead(200, { 'Content-Type': 'image/png' });
        return response.end(PNG);
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    closers.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, PNG };
  }

  it('reads the first link’s page once, puts its card on the message and tells the conversation; its picture is the message’s', async () => {
    const page = await site();
    const s = await start({ links: { loopback: true } });
    const general = await s.general(s.kaan);
    const tell = vi.spyOn(s.server.live, 'tell');
    const sent = await s.say(s.kaan, general.id, `Look: ${page.base}/post?utm_source=mail and ${page.base}/plain`);
    expect(sent.preview).toBeUndefined();
    await s.server.chats.links!.kick();

    const [now] = (await s.call(s.mert, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.preview).toMatchObject({ url: `${page.base}/post?utm_source=mail`, site: 'TeamGram', title: 'CRM’inizle konuşun', description: 'Asistan ve MCP & daha fazlası', image: { type: 'image/png' } });
    expect(now.edited).toBeNull();
    expect(now.rev).toBeGreaterThan(sent.rev);
    expect(tell.mock.calls.some(([, event]) => (event as ChatEvent).type === 'message' && (event as Extract<ChatEvent, { type: 'message' }>).message.preview?.title === 'CRM’inizle konuşun')).toBe(true);
    const picture = await s.server.app.request(`${URL}/api/v1/chat/files/${now.preview.image.hash}`, { headers: { Authorization: `Bearer ${s.mert}` } });
    expect(picture.headers.get('Content-Type')).toBe('image/png');
    expect(Buffer.from(await picture.arrayBuffer())).toEqual(page.PNG);
    expect((await s.call(s.deniz, 'GET', `/chat/files/${now.preview.image.hash}`)).status).toBe(404);

    // The same link again is not read again: what its page said is kept.
    const reads = page.seen.length;
    await s.say(s.mert, general.id, `${page.base}/post?utm_source=mail`);
    await s.server.chats.links!.kick();
    expect(page.seen).toHaveLength(reads);
    const [again] = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(again.preview.title).toBe('CRM’inizle konuşun');
  });

  it('follows a redirect; a page that says nothing has no card', async () => {
    const page = await site();
    const s = await start({ links: { loopback: true } });
    const general = await s.general(s.kaan);
    const moved = await s.say(s.kaan, general.id, `${page.base}/moved`);
    const plain = await s.say(s.kaan, general.id, `${page.base}/plain`);
    await s.server.chats.links!.kick();
    const messages = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages as { id: string; preview?: { title: string; url: string } }[];
    expect(messages.find((each) => each.id === moved.id)!.preview).toMatchObject({ url: `${page.base}/moved`, title: 'CRM’inizle konuşun' });
    expect(messages.find((each) => each.id === plain.id)!.preview).toBeUndefined();
  });

  it('never reads an address of its own network, nor one a page sends it to', async () => {
    const page = await site();
    const s = await start({ links: {} });
    const general = await s.general(s.kaan);
    const sent = await s.say(s.kaan, general.id, `${page.base}/post?utm_source=mail`);
    await s.server.chats.links!.kick();
    expect(page.seen).toEqual([]);
    const [now] = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.id).toBe(sent.id);
    expect(now.preview).toBeUndefined();
  });

  it('reads the new link of an edited message; its writer takes the card off, and it stays off', async () => {
    const page = await site();
    const s = await start({ links: { loopback: true } });
    const general = await s.general(s.kaan);
    const sent = await s.say(s.kaan, general.id, `${page.base}/plain`);
    await s.server.chats.links!.kick();
    await s.call(s.kaan, 'PATCH', `/chat/messages/${sent.id}`, { body: `Better: ${page.base}/post?utm_source=mail` });
    await s.server.chats.links!.kick();
    let [now] = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.preview.title).toBe('CRM’inizle konuşun');

    expect((await s.call(s.mert, 'DELETE', `/chat/messages/${sent.id}/preview`)).status).toBe(403);
    const removed = await s.call(s.kaan, 'DELETE', `/chat/messages/${sent.id}/preview`);
    expect(removed.status).toBe(200);
    expect(removed.body.preview).toBeUndefined();
    // Edited with the same link, the card does not come back.
    await s.call(s.kaan, 'PATCH', `/chat/messages/${sent.id}`, { body: `Best: ${page.base}/post?utm_source=mail` });
    await s.server.chats.links!.kick();
    [now] = (await s.call(s.kaan, 'GET', `/chat/${general.id}/messages`)).body.messages.slice(-1);
    expect(now.preview).toBeUndefined();
    expect(now.body).toContain('Best:');
  });

  it('reads nothing where the server does not read links', async () => {
    const s = await start();
    const general = await s.general(s.kaan);
    await s.say(s.kaan, general.id, 'https://example.com/page');
    expect(s.server.chats.links).toBeNull();
    expect(s.server.db.prepare("SELECT COUNT(*) AS n FROM messages WHERE preview_state IS NOT NULL").get()).toEqual({ n: 0 });
  });
});

describe('report and block (design/chat.md 37)', () => {
  it('holds back what someone blocked writes in the direct message, for good, and tells them nothing of it', async () => {
    const s = await start();
    const dm = (await s.call(s.mert, 'POST', '/chat/direct', { people: [ELIF] })).body;
    const before = await s.say(s.mert, dm.id, 'before');
    const from = (await s.call(s.elif, 'GET', '/chat')).body.cursor;
    expect((await s.call(s.elif, 'PUT', `/me/blocks/${MERT}`)).body).toEqual([{ id: MERT, name: 'Mert' }]);

    const kept = await s.say(s.mert, dm.id, 'you there? https://example.com/bad');
    expect(kept.body).toContain('you there');
    // Hidden by who blocked, it does not come back for it.
    await s.call(s.elif, 'PATCH', `/chat/${dm.id}/me`, { hidden: true });
    await s.say(s.mert, dm.id, 'still here');
    const changes = (await s.call(s.elif, 'GET', `/chat/changes?cursor=${from}`)).body;
    expect(changes.messages).toEqual([]);
    expect(changes.blocked).toEqual([{ id: MERT, name: 'Mert' }]);
    expect(changes.chats.find((chat: { id: string }) => chat.id === dm.id)).toMatchObject({ hidden: true, unread: 0, lastSeq: 1, last: { id: before.id } });
    const seen = async (token: string) => (await s.call(token, 'GET', `/chat/${dm.id}/messages`)).body;
    expect(await seen(s.elif)).toMatchObject({ messages: [{ id: before.id }], newer: false });
    expect((await seen(s.mert)).messages).toHaveLength(3);
    // Nor by any other way in.
    expect((await s.call(s.elif, 'GET', '/chat/search?q=there')).body.messages).toEqual([]);
    expect((await s.call(s.elif, 'GET', `/chat/${dm.id}/shared`)).body.links).toEqual([]);
    expect((await s.call(s.elif, 'GET', `/chat/${dm.id}/messages?around=${kept.id}`)).status).toBe(404);
    expect(s.server.chats.recent(ELIF, dm.id, { limit: 10 }).messages.map((each) => each.id)).toEqual([before.id]);
    expect(s.server.chats.exportOf(ELIF, dm.id, 'UTC').entries.map((each) => each.text).join()).not.toContain('you there');
    expect(s.server.chats.alertsFor(kept.id)).toEqual([]);
    expect(s.server.chats.typing(MERT, dm.id)).toEqual([]);
    // Whoever blocked does not write there either; whoever is blocked is told nothing.
    expect((await s.call(s.elif, 'POST', `/chat/${dm.id}/messages`, { id: s.id(), body: 'hi' })).body.error.code).toBe('blocked');
    const mine = (await s.list(s.mert)).find((chat) => chat.id === dm.id)!;
    expect(mine).toMatchObject({ lastSeq: 3, reads: { [ELIF]: 0 } });
    expect((await s.call(s.mert, 'GET', '/chat')).body.blocked).toEqual([]);

    // Unblocked, what comes next comes; what was held back stays so.
    expect((await s.call(s.elif, 'DELETE', `/me/blocks/${MERT}`)).body).toEqual([]);
    const after = await s.say(s.mert, dm.id, 'after');
    expect((await seen(s.elif)).messages.map((each: { id: string }) => each.id)).toEqual([before.id, after.id]);
    expect(s.server.chats.alertsFor(after.id).map((each) => each.account)).toEqual([ELIF]);
    expect((await s.call(s.elif, 'PUT', `/me/blocks/${ELIF}`)).body.error.code).toBe('yourself');
  });

  it('keeps a new direct message by someone blocked out of the list, and their words in a room from telling', async () => {
    const s = await start();
    await s.call(s.elif, 'PUT', `/me/blocks/${MERT}`);
    const dm = (await s.call(s.mert, 'POST', '/chat/direct', { people: [ELIF] })).body;
    await s.say(s.mert, dm.id, 'hello');
    expect((await s.list(s.elif)).find((chat) => chat.id === dm.id)).toMatchObject({ hidden: true, last: null, unread: 0 });

    const dev = await s.room(s.kaan, 'dev', 'private', [MERT, ELIF]);
    const said = await s.say(s.mert, dev.id, `[@Elif](scrawl:person/${ELIF}) look`);
    // It is in the room, closed by the app, and neither tells nor counts.
    expect((await s.call(s.elif, 'GET', `/chat/${dev.id}/messages`)).body.messages.map((each: { id: string }) => each.id)).toEqual([said.id]);
    expect(s.server.chats.alertsFor(said.id).map((each) => each.account)).toEqual([KAAN]);
    expect((await s.list(s.elif)).find((chat) => chat.id === dev.id)).toMatchObject({ unread: 0, alerts: 0 });
    expect((await s.list(s.kaan)).find((chat) => chat.id === dev.id)).toMatchObject({ unread: 1 });
    const mine = await s.say(s.elif, dev.id, 'morning');
    await s.call(s.mert, 'PUT', `/chat/messages/${mine.id}/reactions/${encodeURIComponent('👍')}`);
    expect(s.server.chats.reactionAlertFor(mine.id, MERT, '👍')).toBeNull();
  });

  it('gives a report with its copy to the owner and admins alone, who delete the message and close it', async () => {
    const s = await start();
    const told: [string, string, string][] = [];
    s.server.chats.onReport = (account, { title, body }) => told.push([account, title, body]);
    const dm = (await s.call(s.mert, 'POST', '/chat/direct', { people: [ELIF] })).body;
    const file = (await s.call(s.mert, 'POST', '/chat/files', new TextEncoder().encode('a photo'))).body;
    const bad = await s.say(s.mert, dm.id, 'stay out of it', { files: [{ hash: file.hash, name: 'party.jpg', type: 'image/jpeg' }] });
    await s.say(s.mert, dm.id, 'not reported');
    const report = (token: string, id: string, input: object) => s.call(token, 'POST', `/chat/messages/${id}/report`, input);

    expect((await s.call(s.elif, 'GET', `/chat/messages/${bad.id}/report`)).body).toEqual([{ id: KAAN, name: 'Kaan Arslan' }]);
    expect((await s.call(s.kaan, 'GET', `/chat/files/${file.hash}`)).status).toBe(404);
    expect((await report(s.elif, bad.id, { reason: 'because' })).body.error.code).toBe('bad-reason');
    expect((await report(s.mert, bad.id, { reason: 'spam' })).body.error.code).toBe('yours');
    // Someone not in the conversation does not reach it.
    expect((await report(s.deniz, bad.id, { reason: 'spam' })).status).toBe(404);
    expect((await report(s.elif, bad.id, { reason: 'harassment', note: ' Second time ' })).status).toBe(204);
    // Said again, it is the same report, and tells no one again.
    await report(s.elif, bad.id, { reason: 'harassment', note: 'Third time' });
    expect(told).toEqual([[KAAN, 'Elif reported a message', 'Mert in a direct message · Harassment or bullying']]);

    const reports = async (token: string) => s.call(token, 'GET', '/server/reports');
    expect((await reports(s.elif)).status).toBe(403);
    const shown = (await reports(s.kaan)).body.reports;
    expect(shown).toMatchObject([{ message: bad.id, author: MERT, authorName: 'Mert', place: null, body: 'stay out of it', files: [{ name: 'party.jpg' }], deleted: false, by: [{ id: ELIF, name: 'Elif', reason: 'harassment', note: 'Third time' }] }]);
    // The copy alone: its file opens, the conversation does not.
    expect((await s.call(s.kaan, 'GET', `/chat/files/${file.hash}`)).status).toBe(200);
    expect((await s.call(s.kaan, 'GET', `/chat/${dm.id}/messages`)).status).toBe(404);

    // An admin who is reported neither hears of it nor finds it.
    await s.call(s.kaan, 'PATCH', `/accounts/${MERT}`, { role: 'admin' });
    expect((await reports(s.mert)).body.reports).toEqual([]);
    expect((await s.call(s.mert, 'DELETE', `/server/reports/${bad.id}`)).status).toBe(404);

    expect((await s.call(s.elif, 'DELETE', `/server/reports/${bad.id}/message`)).status).toBe(403);
    expect((await s.call(s.kaan, 'DELETE', `/server/reports/${bad.id}/message`)).status).toBe(204);
    expect((await s.call(s.elif, 'GET', `/chat/${dm.id}/messages`)).body.messages[0]).toMatchObject({ id: bad.id, body: '', deleted: expect.any(Number) });
    expect((await reports(s.kaan)).body.reports).toMatchObject([{ body: 'stay out of it', deleted: true }]);
    expect((await s.call(s.kaan, 'DELETE', `/server/reports/${bad.id}`)).status).toBe(204);
    expect((await reports(s.kaan)).body.reports).toEqual([]);
    expect((await s.call(s.kaan, 'GET', `/chat/files/${file.hash}`)).status).toBe(404);
  });

  it('does not send a message with a word not allowed, and says which', async () => {
    const s = await start();
    const general = await s.general(s.mert);
    const first = await s.say(s.mert, general.id, 'aptal');
    expect((await s.call(s.mert, 'PUT', '/server/words', { words: ['x'] })).status).toBe(403);
    expect((await s.call(s.kaan, 'PUT', '/server/words', { words: [' Aptal ', 'aptal', 'gift  card', '', '!'] })).body).toEqual(['aptal', 'gift card']);
    const send = async (body: string) => (await s.call(s.mert, 'POST', `/chat/${general.id}/messages`, { id: s.id(), body })).body.error;
    expect(await send('Çok APTAL!')).toEqual({ code: 'word', message: '“aptal” is not allowed on this server' });
    expect((await send('a **gift\ncard** for you'))?.code).toBe('word');
    expect(await send('aptalca giftcard')).toBeUndefined();
    const fine = await s.say(s.mert, general.id, 'fine');
    expect((await s.call(s.mert, 'PATCH', `/chat/messages/${fine.id}`, { body: 'aptal' })).body.error.code).toBe('word');
    // What was sent before stays.
    expect((await s.call(s.mert, 'GET', `/chat/${general.id}/messages`)).body.messages[0]).toMatchObject({ id: first.id, body: 'aptal' });
  });
});
