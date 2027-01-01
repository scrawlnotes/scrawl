import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServerAccount } from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from './config';
import { makeServer } from './server';

// Apps that post in rooms under their own name (design/chat.md 36): letting one in on the server's
// page, what its key opens, its messages, private rooms, and taking it out.

const URL_ = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const OTHER = 'sp-otherrrr';
const PASSWORD = 'a long password';
const BACK = 'https://reports.example.com/back';
const VERIFIER = 'v'.repeat(43);
const CHALLENGE = createHash('sha256').update(VERIFIER).digest('base64url');
const LOGO = `data:image/png;base64,${Buffer.from('a small picture').toString('base64')}`;
const closers: (() => void)[] = [];

afterEach(() => closers.splice(0).forEach((close) => close()));

/** Kaan owns the server and manages both spaces; Mert is in both and manages Other only; Elif is in Acme. */
async function start() {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-connections-'));
  let clock = Date.UTC(2027, 0, 1, 9, 0);
  const config: Config = { url: URL_, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => clock });
  closers.push(() => {
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const ask = async (path: string, init: RequestInit = {}) => server.app.request(`${URL_}${path}`, init);
  const as = (token: string | null) => new ServerAccount({ url: URL_, token: () => token, fetch: (input, init) => Promise.resolve(server.app.request(String(input), init)) });
  const { token: kaan } = await as(null).setUp({ name: 'Kaan Arslan', email: 'kaan@example.com', password: PASSWORD, person: 'person-kaan-01', device: 'Laptop' });
  await as(kaan).openSpace(ACME, 'Acme');
  await as(kaan).openSpace(OTHER, 'Other');
  const invited = async (name: string) => {
    const { link } = await as(kaan).invite(ACME);
    return (await as(null).accept(link.split('/').pop()!, { name, email: `${name.toLowerCase()}@example.com`, password: PASSWORD, person: `person-${name.toLowerCase()}`, device: 'Phone' })).token;
  };
  const mert = await invited('Mert');
  const elif = await invited('Elif');
  server.db.prepare("INSERT INTO members (space_id, account_id, role, added_at) VALUES (?, 'person-mert', 'manager', 0)").run(OTHER);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> => {
    const raw = body instanceof Uint8Array;
    const response = await ask(path.startsWith('/app/') ? path : `/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(body !== undefined && { body: raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }),
    });
    const text = await response.text();
    return { status: response.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
  };
  const room = async (token: string, name: string, kind: 'public' | 'private', space = ACME) => (await call(token, 'POST', '/chat/rooms', { space, name, kind, members: [] })).body as { id: string };

  // ---------- the app's side of the sign-in ----------

  const register = async (extra: object = {}) =>
    ((await (await ask('/oauth/register', { method: 'POST', body: JSON.stringify({ client_name: 'Weekly reports', redirect_uris: [BACK], logo_uri: LOGO, ...extra }) })).json()) as { client_id: string }).client_id;
  const request = (client: string, extra: object = {}) => ({ client_id: client, redirect_uri: BACK, response_type: 'code', code_challenge: CHALLENGE, code_challenge_method: 'S256', state: 'st', scope: 'rooms', ...extra });
  const page = async (fields: [string, string][]) => {
    const response = await ask('/oauth/authorize', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString() });
    return { status: response.status, html: await response.text(), to: response.headers.get('location') };
  };
  const signIn = (client: string, email: string, password = PASSWORD) => page([...Object.entries(request(client)), ['email', email], ['password', password], ['decision', 'allow']]);
  const ticketIn = (html: string) => /name="ticket" value="([^"]+)"/.exec(html)![1]!;
  const exchange = async (code: string, client: string) => {
    const response = await ask('/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: client, redirect_uri: BACK, code_verifier: VERIFIER }).toString(),
    });
    return { status: response.status, body: (await response.json()) as { access_token: string; [key: string]: unknown } };
  };
  /** Signs in, chooses the spaces, and gives the app's key. */
  const connect = async (client: string, email: string, spaces: string[]) => {
    const picking = await signIn(client, email);
    const done = await page([...Object.entries(request(client)), ['ticket', ticketIn(picking.html)], ...spaces.map((id): [string, string] => ['space', id]), ['decision', 'allow']]);
    expect(done.status).toBe(302);
    const code = new URL(done.to!).searchParams.get('code')!;
    return { code, key: (await exchange(code, client)).body.access_token };
  };
  return { server, kaan, mert, elif, call, ask, room, register, request, page, signIn, ticketIn, exchange, connect, later: (ms: number) => (clock += ms) };
}

describe('letting an app in', () => {
  it('asks for the sign-in, then for the spaces the person manages, and gives a key that opens only the app’s door', async () => {
    const s = await start();
    const client = await s.register();
    const first = await s.ask(`/oauth/authorize?${new URLSearchParams(s.request(client)).toString()}`);
    const html = await first.text();
    expect(html).toContain('Add Weekly reports to your rooms?');
    expect(html).toContain(`<img class="logo" src="${LOGO.replace(/["&]/g, '')}"`);
    expect((await s.signIn(client, 'mert@example.com', 'not his')).status).toBe(401);

    // Mert is a member of Acme and a manager of Other.
    const picking = await s.signIn(client, 'mert@example.com');
    expect(picking.html).toMatch(/value="sp-otherrrr" checked><b>Other<\/b><small>1 room · 2 people/);
    expect(picking.html).not.toContain('value="sp-acmeacme"');
    expect(picking.html).toMatch(/<p class="note">Only the shared spaces you manage on [\w.:-]+ are listed\. You are in Acme too; its managers can add Weekly reports there\.<\/p>/);
    // Kaan manages all he is in: only why the list has these is said.
    expect((await s.signIn(client, 'kaan@example.com')).html).toMatch(/<p class="note">Only the shared spaces you manage on [\w.:-]+ are listed\.<\/p>/);
    expect(picking.html).not.toContain(PASSWORD);
    // A space he does not manage is not taken from the form, and nothing chosen is asked again.
    const wrong = await s.page([...Object.entries(s.request(client)), ['ticket', s.ticketIn(picking.html)], ['space', ACME], ['decision', 'allow']]);
    expect(wrong).toMatchObject({ status: 400, to: null });
    expect(wrong.html).toContain('Choose at least one space');

    const { key, code } = await s.connect(client, 'mert@example.com', [OTHER]);
    expect((await s.call(key, 'GET', '/app/v1/connection')).body).toEqual({ name: 'Weekly reports', spaces: [{ id: OTHER, name: 'Other' }] });
    expect((await s.call(key, 'GET', '/chat')).status).toBe(401);
    expect((await s.ask('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: '{}' })).status).toBe(401);
    expect((await s.call(s.mert, 'GET', '/app/v1/rooms')).status).toBe(401);
    expect(JSON.stringify(s.server.db.prepare('SELECT * FROM connections').all())).not.toContain(key);

    // The code used again was taken by someone: the key it gave ends.
    expect((await s.exchange(code, client)).status).toBe(400);
    expect((await s.call(key, 'GET', '/app/v1/rooms')).status).toBe(401);
  });

  it('says whom to ask when the person manages no space, and goes back to the app on Cancel', async () => {
    const s = await start();
    const client = await s.register();
    const none = await s.signIn(client, 'elif@example.com');
    expect(none.html).toContain('Only a manager can add Weekly reports');
    expect(none.html).toContain('Kaan Arslan in Acme');
    expect(none.html).not.toContain('name="ticket"');
    const back = await s.page([...Object.entries(s.request(client)), ['decision', 'deny']]);
    expect(new URL(back.to!).searchParams.get('error')).toBe('access_denied');
  });

  it('refuses a ticket that ran out or is another app’s, rooms asked with the account, and rooms for a client that did not register', async () => {
    const s = await start();
    const client = await s.register();
    const ticket = s.ticketIn((await s.signIn(client, 'kaan@example.com')).html);
    const other = await s.register({ client_name: 'Another' });
    expect((await s.page([...Object.entries(s.request(other)), ['ticket', ticket], ['space', ACME], ['decision', 'allow']])).status).toBe(401);
    s.later(11 * 60_000);
    expect((await s.page([...Object.entries(s.request(client)), ['ticket', ticket], ['space', ACME], ['decision', 'allow']])).status).toBe(401);
    const asked = await s.ask(`/oauth/authorize?${new URLSearchParams(s.request(client, { scope: 'rooms scrawl' })).toString()}`);
    expect(new URL(asked.headers.get('location')!).searchParams.get('error')).toBe('invalid_scope');
  });

  it('keeps no logo that is an address to fetch, too large or not a picture', async () => {
    const s = await start();
    for (const logo_uri of ['https://reports.example.com/logo.png', `data:image/png;base64,${'A'.repeat(100_000)}`, 'data:image/svg+xml;base64,PHN2Zy8+', 'data:image/png;base64,"><script>']) {
      const client = await s.register({ logo_uri });
      expect(await (await s.ask(`/oauth/authorize?${new URLSearchParams(s.request(client)).toString()}`)).text()).not.toContain('<img');
    }
  });

  it('changes only the spaces of whoever lets it in again, and gives a new key', async () => {
    const s = await start();
    const client = await s.register();
    const first = await s.connect(client, 'kaan@example.com', [ACME, OTHER]);
    const again = await s.connect(client, 'mert@example.com', [OTHER]);
    expect((await s.call(again.key, 'GET', '/app/v1/connection')).body.spaces.map((space: { id: string }) => space.id)).toEqual([ACME, OTHER]);
    expect((await s.call(first.key, 'GET', '/app/v1/connection')).status).toBe(401);
    const less = await s.connect(client, 'kaan@example.com', [ACME]);
    expect((await s.call(less.key, 'GET', '/app/v1/connection')).body.spaces.map((space: { id: string }) => space.id)).toEqual([ACME]);
  });
});

describe('an app in the rooms', () => {
  async function connected() {
    const s = await start();
    const sales = await s.room(s.kaan, 'sales', 'public');
    const founders = await s.room(s.kaan, 'founders', 'private');
    const client = await s.register();
    const { key } = await s.connect(client, 'kaan@example.com', [ACME]);
    const post = (room: string, body: object, by = key) => s.call(by, 'POST', `/app/v1/rooms/${room}/messages`, body);
    const last = async (token: string, room: string) => (await s.call(token, 'GET', `/chat/${room}/messages`)).body.messages.at(-1);
    const rooms = async () => ((await s.call(key, 'GET', '/app/v1/rooms')).body as { name: string }[]).map((each) => each.name);
    const app = (await s.call(s.elif, 'GET', `/spaces/${ACME}/connections`)).body[0] as { id: string };
    return { ...s, sales, founders, client, key, post, last, rooms, app };
  }

  it('sees the public rooms, and posts words and files in them under its name and logo', async () => {
    const s = await connected();
    expect((await s.call(s.key, 'GET', '/app/v1/rooms')).body).toEqual([
      { id: expect.any(String), name: 'general', kind: 'public', space: { id: ACME, name: 'Acme' }, people: 3 },
      { id: s.sales.id, name: 'sales', kind: 'public', space: { id: ACME, name: 'Acme' }, people: 1 },
    ]);
    const file = (await s.call(s.key, 'POST', '/app/v1/files', new TextEncoder().encode('a pdf'))).body as { hash: string };
    const text = '**Sales**\n\n| Region | Net |\n| --- | ---: |\n| Ege | 12 |';
    expect((await s.post(s.sales.id, { text, files: [{ hash: file.hash, name: 'Sales.pdf', type: 'application/pdf' }] })).status).toBe(200);
    const message = await s.last(s.kaan, s.sales.id);
    expect(message).toMatchObject({ body: text, webhook: { name: 'Weekly reports', app: { id: s.app.id, picture: true } }, files: [{ name: 'Sales.pdf', size: 5 }] });
    // Told of it as anyone is, whoever let it in too; and not listed among the room's webhooks.
    expect(((await s.call(s.kaan, 'GET', '/chat')).body.chats as { name: string; unread: number }[]).find((chat) => chat.name === 'sales')!.unread).toBe(1);
    expect((await s.call(s.kaan, 'GET', `/chat/${s.sales.id}/webhooks`)).body).toEqual([]);
    expect((await s.call(s.kaan, 'GET', `/spaces/${ACME}/connections`)).body).toEqual([{ id: s.app.id, name: 'Weekly reports', picture: true, addedBy: 'Kaan Arslan', addedAt: expect.any(Number), usedAt: expect.any(Number) }]);
    const logo = await s.ask(`/api/v1/connections/${s.app.id}/picture`, { headers: { Authorization: `Bearer ${s.elif}` } });
    expect([logo.headers.get('content-type'), await logo.text()]).toEqual(['image/png', 'a small picture']);
  });

  it('refuses an empty message, a room it cannot post in, an archived one, a file not its own, and too many at once', async () => {
    const s = await connected();
    expect((await s.post(s.sales.id, { text: ' ' })).status).toBe(400);
    expect((await s.post(s.founders.id, { text: 'x' })).status).toBe(404);
    const others = ((await s.call(s.kaan, 'GET', '/chat')).body.chats as { id: string; space: string }[]).find((chat) => chat.space === OTHER)!;
    expect((await s.post(others.id, { text: 'x' })).status).toBe(404);
    const theirs = (await s.call(s.kaan, 'POST', '/chat/files', new TextEncoder().encode('private'))).body as { hash: string };
    expect((await s.post(s.sales.id, { text: 'x', files: [{ hash: theirs.hash, name: 'a', type: 'text/plain' }] })).body.error.code).toBe('bad-file');
    const many = await Promise.all(Array.from({ length: 31 }, () => s.post(s.sales.id, { text: 'x' })));
    expect(many.filter((each) => each.status === 429)).toHaveLength(1);
    await s.call(s.kaan, 'PATCH', `/chat/${s.sales.id}`, { archived: true });
    expect((await s.post(s.sales.id, { text: 'x' })).status).toBe(410);
    expect(await s.rooms()).toEqual(['general']);
  });

  it('attaches one file to messages in two rooms, and lets go of what it never posted', async () => {
    const s = await connected();
    const general = ((await s.call(s.key, 'GET', '/app/v1/rooms')).body as { id: string; name: string }[])[0]!;
    const upload = async (words: string) => ((await s.call(s.key, 'POST', '/app/v1/files', new TextEncoder().encode(words))).body as { hash: string }).hash;
    const both = await upload('both');
    const never = await upload('never');
    for (const room of [s.sales.id, general.id]) expect((await s.post(room, { text: 'x', files: [{ hash: both, name: 'a.png', type: 'image/png' }] })).status).toBe(200);
    s.later(61 * 60_000);
    await upload('the next day');
    expect(s.server.blobs.sizeOf(both)).toBe(4);
    expect(() => s.server.blobs.sizeOf(never)).toThrow();
  });

  it('posts in a private room only once whoever changes the room added it there', async () => {
    const s = await connected();
    expect(await s.rooms()).toEqual(['general', 'sales']);
    const path = `/chat/${s.founders.id}/connections`;
    expect((await s.call(s.kaan, 'GET', path)).body).toEqual([{ id: s.app.id, name: 'Weekly reports', picture: true, added: null }]);
    expect((await s.call(s.elif, 'GET', path)).status).toBe(404);
    expect((await s.call(s.elif, 'GET', `/chat/${s.sales.id}/connections`)).status).toBe(403);
    expect((await s.call(s.kaan, 'POST', path, { connection: 'cn-none' })).status).toBe(404);
    expect((await s.call(s.kaan, 'POST', path, { connection: s.app.id })).status).toBe(204);
    expect((await s.call(s.kaan, 'GET', path)).body[0].added).toEqual({ by: 'Kaan Arslan', at: expect.any(Number) });
    expect(await s.rooms()).toEqual(['general', 'founders', 'sales']);
    expect((await s.post(s.founders.id, { text: 'x' })).status).toBe(200);
    expect((await s.call(s.kaan, 'DELETE', `${path}/${s.app.id}`)).status).toBe(204);
    expect((await s.post(s.founders.id, { text: 'x' })).status).toBe(404);
  });

  it('stops as a manager takes it out of the space, or it leaves; what it wrote stays', async () => {
    const s = await connected();
    await s.call(s.kaan, 'POST', `/chat/${s.founders.id}/connections`, { connection: s.app.id });
    await s.post(s.sales.id, { text: 'Numbers' });
    expect((await s.call(s.elif, 'DELETE', `/spaces/${ACME}/connections/${s.app.id}`)).status).toBe(403);
    expect((await s.call(s.kaan, 'DELETE', `/spaces/${ACME}/connections/${s.app.id}`)).status).toBe(204);
    expect((await s.post(s.sales.id, { text: 'x' })).status).toBe(401);
    expect((await s.call(s.kaan, 'GET', `/spaces/${ACME}/connections`)).body).toEqual([]);
    expect(await s.last(s.kaan, s.sales.id)).toMatchObject({ body: 'Numbers', webhook: { name: 'Weekly reports', app: { picture: true } } });
    // Let in again, it is not in the private rooms it was in before.
    const { key } = await s.connect(s.client, 'kaan@example.com', [ACME]);
    expect((await s.post(s.founders.id, { text: 'x' }, key)).status).toBe(404);
    expect((await s.call(key, 'DELETE', '/app/v1/connection')).status).toBe(204);
    expect((await s.call(key, 'GET', '/app/v1/rooms')).status).toBe(401);
  });

  it('goes with the room and the space it was in', async () => {
    const s = await connected();
    await s.call(s.kaan, 'POST', `/chat/${s.founders.id}/connections`, { connection: s.app.id });
    await s.post(s.founders.id, { text: 'x' });
    expect((await s.call(s.kaan, 'DELETE', `/chat/${s.founders.id}`)).status).toBe(204);
    expect(await s.rooms()).toEqual(['general', 'sales']);
    await s.post(s.sales.id, { text: 'x' });
    expect((await s.call(s.kaan, 'DELETE', `/spaces/${ACME}`)).status).toBe(204);
    expect((await s.call(s.key, 'GET', '/app/v1/rooms')).status).toBe(401);
  });
});
