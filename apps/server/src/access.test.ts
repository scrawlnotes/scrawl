import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addCard, addComment, addTask, attachToCard, cardPiece, EVERYONE, newBoard, serializeBoard, serializeList, serializePiece, ServerAccount, SYNC_LEVEL, updateCard } from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import { ServerFs } from './agentfs';
import type { Config } from './config';
import type { ChangesPage } from './files';
import type { LiveSocket } from './live';
import { makeServer } from './server';

// File and folder permissions on the server (design/permissions.md 8.1): who sees a restricted
// file or folder, in every listing, read and write; who stops seeing it hears it once; a move
// takes a restriction along; who changes a list; the owner and admins; what is made restricted;
// and what else reads the files: the live channel, notifications, the morning and agents.

const URL = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const PASSWORD = 'a long password';
const KAAN = 'person-kaan';
const DENIZ = 'person-deniz';
const MERT = 'person-mert';
const ELIF = 'person-elif';
const LENA = 'person-lena';
const closers: (() => void)[] = [];

afterEach(() => {
  for (const close of closers.splice(0)) close();
});

const enc = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const SYNC = { 'Scrawl-Sync': String(SYNC_LEVEL) };

async function start(options: { pageSize?: number } = {}) {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-access-'));
  let clock = Date.UTC(2026, 11, 10, 10, 0);
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => clock, ...(options.pageSize && { pageSize: options.pageSize }) });
  closers.push(() => {
    server.push.stop();
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const as = (token: string | null) => new ServerAccount({ url: URL, token: () => token, fetch });
  const { token: kaan } = await as(null).setUp({ name: 'Kaan Arslan', email: 'kaan@example.com', password: PASSWORD, person: KAAN, device: 'Laptop' });
  await as(kaan).openSpace(ACME, 'Acme');
  const invited = async (name: string, person: string) => {
    const { link } = await as(kaan).invite(ACME);
    return (await as(null).accept(link.split('/').pop()!, { name, email: `${person}@example.com`, password: PASSWORD, person, device: 'Phone' })).token;
  };
  const tokens: Record<string, string> = { [KAAN]: kaan, [DENIZ]: await invited('Deniz Ak', DENIZ), [MERT]: await invited('Mert Kaya', MERT), [ELIF]: await invited('Elif Demir', ELIF), [LENA]: await invited('Lena Hartmann', LENA) };
  await as(kaan).setRole(LENA, 'admin');

  const call = async (who: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await server.app.request(`${URL}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${tokens[who]}`, ...(body !== undefined && typeof body !== 'string' && { 'Content-Type': 'application/json' }), ...headers },
      ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    });
    const text = await response.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: response.status, body: json as Record<string, unknown> & { error?: { code: string } } };
  };
  /** Writes a file as a device does: new, or over the tag it last saw; restricted as it is made with `access`. */
  const write = (who: string, path: string, text: string, { tag, access }: { tag?: string; access?: string[] } = {}) =>
    call(who, 'PUT', `/spaces/${ACME}/files/${enc(path)}`, text, { ...SYNC, ...(tag ? { 'If-Match': `"${tag}"` } : { 'If-None-Match': '*' }), ...(access && { 'Scrawl-Access': access.join(',') }) });
  const read = (who: string, path: string) => call(who, 'GET', `/spaces/${ACME}/files/${enc(path)}`);
  const changes = async (who: string, cursor?: string, page = '') => (await call(who, 'GET', `/spaces/${ACME}/changes?${cursor !== undefined ? `cursor=${cursor}` : ''}${page}`, undefined, SYNC)).body as unknown as ChangesPage;
  /** Everything the person lists, page by page, as a device with no cursor does. */
  const listing = async (who: string) => {
    const pages: ChangesPage[] = [];
    let page = await changes(who);
    pages.push(page);
    while (page.more) {
      page = await changes(who, undefined, `&after=${encodeURIComponent(page.after!)}&at=${page.at}`);
      pages.push(page);
    }
    return { paths: pages.flatMap((each) => each.changed.map((entry) => entry.path)).sort(), hidden: pages.flatMap((each) => each.hidden ?? []), pages };
  };
  const restrict = (who: string, path: string, people: string[]) => call(who, 'PUT', `/spaces/${ACME}/access`, { path, people });
  const lift = (who: string, path: string) => call(who, 'DELETE', `/spaces/${ACME}/access?path=${encodeURIComponent(path)}`);
  const tagOf = (path: string) => server.files.file(ACME, path, null)!.hash;
  const heard = new Map<string, { type: string; title?: string }[]>();
  const connect = (account: string) => {
    const device = (server.db.prepare('SELECT id FROM devices WHERE account_id = ?').get(account) as { id: string }).id;
    const socket: LiveSocket = { account, device, send: (text) => heard.get(account)!.push(JSON.parse(text) as { type: string }), close: () => undefined };
    heard.set(account, []);
    server.live.add(socket);
    server.live.setActive(socket, true, null);
  };
  return { server, call, write, read, changes, listing, restrict, lift, tagOf, heard, connect, later: (ms: number) => (clock += ms) };
}

type Started = Awaited<ReturnType<typeof start>>;

/** Acme as in the mockup: Finance with a budget and a plan, Sales with its deals, a plan at the top. */
async function acme(s: Started) {
  for (const [path, text] of [
    ['Finance/Budget 2027.md', '# Budget'],
    ['Finance/Payments.md', '# Payments'],
    ['Sales/Deals.md', '# Deals'],
    ['Plan.md', '# Plan'],
  ]) {
    expect((await s.write(KAAN, path!, text!)).status).toBe(200);
  }
}

describe('who sees what', () => {
  it('keeps a restricted folder and everything in it from whoever is not on its list, its name too, the owner included', async () => {
    const s = await start();
    await acme(s);
    const set = await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect(set).toEqual({ status: 200, body: { path: 'Finance', kind: 'dir', people: [DENIZ, MERT], by: DENIZ, at: Date.UTC(2026, 11, 10, 10, 0) } });

    for (const who of [ELIF, KAAN, LENA]) expect((await s.listing(who)).paths).toEqual(['Plan.md', 'Sales', 'Sales/Deals.md']);
    expect((await s.listing(MERT)).paths).toEqual(['Finance', 'Finance/Budget 2027.md', 'Finance/Payments.md', 'Plan.md', 'Sales', 'Sales/Deals.md']);
    // Not seen is not there: the same answer as for a file that never was.
    expect(await s.read(ELIF, 'Finance/Payments.md')).toEqual(await s.read(ELIF, 'Finance/Nothing.md'));
    expect((await s.read(KAAN, 'Finance/Payments.md')).status).toBe(404);
    expect((await s.read(MERT, 'Finance/Payments.md')).status).toBe(200);
    expect((await s.call(ELIF, 'GET', `/spaces/${ACME}/access`)).body).toEqual([]);
    expect((await s.call(MERT, 'GET', `/spaces/${ACME}/access`)).body).toEqual([set.body]);
  });

  it('shows something restricted inside a restricted folder to those on both lists', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect((await s.restrict(DENIZ, 'Finance/Payments.md', [DENIZ])).status).toBe(200);
    expect((await s.listing(MERT)).paths).toEqual(['Finance', 'Finance/Budget 2027.md', 'Plan.md', 'Sales', 'Sales/Deals.md']);
    expect((await s.read(DENIZ, 'Finance/Payments.md')).status).toBe(200);
    // Only someone who sees where it is goes on its list.
    expect((await s.restrict(DENIZ, 'Finance/Payments.md', [DENIZ, ELIF])).body.error?.code).toBe('no-access');
  });

  it('fills a page of an entire listing before sorting it out: one may come empty, with more after it', async () => {
    const s = await start({ pageSize: 2 });
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    const { paths, pages } = await s.listing(ELIF);
    expect(paths).toEqual(['Plan.md', 'Sales', 'Sales/Deals.md']);
    expect(pages[0]!.changed).toEqual([]);
    expect(pages[0]!.more).toBe(true);
  });
});

describe('stopping and starting to see', () => {
  it('tells whoever stops seeing something once, by its path, and gives it again numbered anew to whoever starts', async () => {
    const s = await start();
    await acme(s);
    const elif = (await s.changes(ELIF)).cursor;
    const mert = (await s.changes(MERT)).cursor;
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    const lost = await s.changes(ELIF, elif);
    expect(lost).toMatchObject({ changed: [], removed: [], hidden: ['Finance'] });
    // Mert saw it and sees it: nothing comes to him.
    expect(await s.changes(MERT, mert)).toMatchObject({ changed: [], removed: [] });
    expect((await s.changes(MERT, mert)).hidden).toBeUndefined();
    // An entire listing says it too, or the device would take it as deleted.
    expect((await s.listing(ELIF)).hidden).toEqual(['Finance']);

    const was = s.server.db.prepare("SELECT author_id, at FROM entries WHERE key = 'finance/payments.md'").get();
    s.later(60_000);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT, ELIF]);
    const back = await s.changes(ELIF, lost.cursor);
    expect(back.changed.map((entry) => entry.path)).toEqual(['Finance', 'Finance/Budget 2027.md', 'Finance/Payments.md']);
    expect(back.hidden).toBeUndefined();
    expect((await s.listing(ELIF)).hidden).toEqual([]);
    // Numbered anew, as it was: whoever had it gets the same tags, nothing to fetch.
    expect(s.server.db.prepare("SELECT author_id, at FROM entries WHERE key = 'finance/payments.md'").get()).toEqual(was);
    const again = await s.changes(MERT, mert);
    expect(again.changed.map((entry) => [entry.path, entry.kind === 'file' && entry.tag])).toEqual([
      ['Finance', false],
      ['Finance/Budget 2027.md', s.tagOf('Finance/Budget 2027.md')],
      ['Finance/Payments.md', s.tagOf('Finance/Payments.md')],
    ]);
  });

  it('says a path used again in order: what was hidden first, then what is there now', async () => {
    const s = await start();
    await acme(s);
    const elif = (await s.changes(ELIF)).cursor;
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    expect((await s.call(DENIZ, 'DELETE', `/spaces/${ACME}/files/Finance`, undefined, SYNC)).status).toBe(204);
    expect((await s.write(KAAN, 'Finance/Notes.md', '# Notes')).status).toBe(200);
    const page = await s.changes(ELIF, elif);
    expect(page.hidden).toEqual(['Finance']);
    // What went while restricted is not said to her: she never saw it go.
    expect(page.removed).toEqual([]);
    expect(page.changed.map((entry) => entry.path)).toEqual(['Finance', 'Finance/Notes.md']);
    const hiddenAt = (s.server.db.prepare(`SELECT seq FROM hidden WHERE account_id = '${ELIF}'`).get() as { seq: number }).seq;
    const finance = (s.server.db.prepare("SELECT seq FROM entries WHERE key = 'finance'").get() as { seq: number }).seq;
    expect(hiddenAt).toBeLessThan(finance);
  });

  it('takes whoever leaves the space off every list', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect((await s.call(KAAN, 'DELETE', `/spaces/${ACME}/members/${MERT}`)).status).toBe(204);
    expect((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body).toMatchObject([{ path: 'Finance', people: [DENIZ] }]);
  });
});

describe('file requests where the person does not see', () => {
  it('reads, moves and deletes as if nothing were there, and refuses the name: taken, or no longer theirs', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    expect((await s.write(DENIZ, 'Salaries.md', '# Salaries', { access: [DENIZ] })).status).toBe(200);
    const tag = s.tagOf('Finance/Payments.md');
    const gone = await s.call(ELIF, 'DELETE', `/spaces/${ACME}/files/Finance/Payments.md`, undefined, { ...SYNC, 'If-Match': `"${tag}"` });
    const nothing = await s.call(ELIF, 'DELETE', `/spaces/${ACME}/files/Nothing.md`, undefined, { ...SYNC, 'If-Match': `"${tag}"` });
    expect([gone.status, gone.body.error?.code]).toEqual([nothing.status, nothing.body.error?.code]);
    expect(gone.status).toBe(412);
    expect((await s.call(ELIF, 'POST', `/spaces/${ACME}/move`, { from: 'Finance/Payments.md', to: 'Payments.md', ifMatch: tag }, SYNC)).status).toBe(412);
    // Never seen: the name is taken. Seen once: no longer hers.
    expect((await s.write(ELIF, 'salaries.md', 'mine')).body.error?.code).toBe('taken');
    expect((await s.call(ELIF, 'POST', `/spaces/${ACME}/dirs`, { path: 'Salaries.md' }, SYNC)).body.error?.code).toBe('taken');
    expect((await s.call(ELIF, 'POST', `/spaces/${ACME}/move`, { from: 'Plan.md', to: 'Salaries.md', ifMatch: s.tagOf('Plan.md') }, SYNC)).body.error?.code).toBe('taken');
    expect(await s.write(ELIF, 'Finance/Payments.md', 'mine')).toMatchObject({ status: 403, body: { error: { code: 'no-access' } } });
    expect((await s.read(DENIZ, 'Finance/Payments.md')).body).toBe('# Payments');
  });

  it('deletes of a folder only what the person sees: one with something else in it stays, and comes back to their devices', async () => {
    const s = await start();
    await acme(s);
    expect((await s.write(DENIZ, 'Sales/Pricing.md', '# Pricing', { access: [DENIZ] })).status).toBe(200);
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/dirs`, { path: 'Sales/Archive', access: [DENIZ] }, SYNC)).status).toBe(204);
    const elif = (await s.changes(ELIF)).cursor;
    // Sync's way first: only while nothing she sees is in it, and what she does not see stays.
    expect((await s.call(ELIF, 'DELETE', `/spaces/${ACME}/files/Sales?empty=1`, undefined, SYNC)).status).toBe(412);
    expect((await s.call(ELIF, 'DELETE', `/spaces/${ACME}/files/Sales`, undefined, SYNC)).status).toBe(204);
    const page = await s.changes(ELIF, elif);
    expect(page.removed).toEqual(['Sales/Deals.md']);
    expect(page.changed.map((entry) => entry.path)).toEqual(['Sales']);
    expect((await s.listing(DENIZ)).paths).toEqual(['Finance', 'Finance/Budget 2027.md', 'Finance/Payments.md', 'Plan.md', 'Sales', 'Sales/Archive', 'Sales/Pricing.md']);
    expect((await s.call(ELIF, 'DELETE', `/spaces/${ACME}/files/Sales?empty=1`, undefined, SYNC)).status).toBe(204);
    expect((await s.listing(DENIZ)).paths).toContain('Sales/Archive');
  });
});

describe('moving', () => {
  it('takes a restriction along: out of a restricted folder a file keeps it, into one it takes it', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    const elif = (await s.changes(ELIF)).cursor;
    expect((await s.call(MERT, 'POST', `/spaces/${ACME}/move`, { from: 'Finance/Payments.md', to: 'Payments.md', ifMatch: s.tagOf('Finance/Payments.md') }, SYNC)).status).toBe(200);
    expect((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body).toMatchObject([
      { path: 'Finance', people: [DENIZ, MERT], by: DENIZ },
      { path: 'Payments.md', people: [DENIZ, MERT], by: DENIZ },
    ]);
    // She never saw it, there or here.
    expect(await s.changes(ELIF, elif)).toMatchObject({ changed: [], removed: [] });

    const before = (await s.changes(ELIF, elif)).cursor;
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: 'Plan.md', to: 'Finance/Plan.md', ifMatch: s.tagOf('Plan.md') }, SYNC)).status).toBe(200);
    expect(await s.changes(ELIF, before)).toMatchObject({ changed: [], removed: ['Plan.md'], hidden: ['Plan.md'] });
    expect((await s.read(ELIF, 'Finance/Plan.md')).status).toBe(404);
  });

  it('goes to the trash and back with its restriction', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    const trash = '.scrawl/trash/Payments 2026-12-10 1000.md';
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: 'Finance/Payments.md', to: trash, ifMatch: s.tagOf('Finance/Payments.md') }, SYNC)).status).toBe(200);
    expect((await s.read(ELIF, trash)).status).toBe(404);
    expect((await s.read(DENIZ, trash)).status).toBe(200);
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: trash, to: 'Finance/Payments.md', ifMatch: s.tagOf(trash) }, SYNC)).status).toBe(200);
    expect((await s.listing(ELIF)).paths).not.toContain('Finance/Payments.md');
    expect((await s.read(DENIZ, 'Finance/Payments.md')).status).toBe(200);
  });

  it('moves a folder as one change, with what is restricted in it, seen or not', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    await s.restrict(DENIZ, 'Finance/Payments.md', [DENIZ]);
    const elif = (await s.changes(ELIF)).cursor;
    expect((await s.call(MERT, 'POST', `/spaces/${ACME}/move-dir`, { from: 'Finance', to: 'Money' }, SYNC)).status).toBe(204);
    expect((await s.read(DENIZ, 'Money/Payments.md')).status).toBe(200);
    expect((await s.read(MERT, 'Money/Payments.md')).status).toBe(404);
    expect(((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body as unknown as { path: string }[]).map((each) => each.path)).toEqual(['Money', 'Money/Payments.md']);
    expect(await s.changes(ELIF, elif)).toMatchObject({ changed: [], removed: [] });
    expect((await s.call(MERT, 'POST', `/spaces/${ACME}/move-dir`, { from: 'Money', to: 'Money/Inside' }, SYNC)).body.error?.code).toBe('bad-move');
  });
});

describe('who changes a restriction', () => {
  it('keeps whoever set it up on its list but for the owner and admins; opens it for them, its managers who see it, the owner and admins', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect((await s.restrict(MERT, 'Finance', [MERT])).body.error?.code).toBe('set-by');
    expect((await s.restrict(MERT, 'Finance', [DENIZ, MERT, ELIF])).status).toBe(200);
    expect((await s.restrict(MERT, 'Finance', [DENIZ, MERT, 'person-nobody'])).body.error?.code).toBe('not-member');
    expect((await s.lift(MERT, 'Finance')).body.error?.code).toBe('set-by');
    expect((await s.lift(ELIF, 'Finance')).body.error?.code).toBe('set-by');
    // A manager who sees it opens it.
    expect((await s.call(KAAN, 'PATCH', `/spaces/${ACME}/members/${MERT}`, { role: 'manager' })).status).toBe(200);
    expect((await s.lift(MERT, 'Finance')).status).toBe(204);
    expect((await s.listing(ELIF)).paths).toContain('Finance/Payments.md');

    await s.restrict(DENIZ, 'Finance', [DENIZ, ELIF]);
    // An admin not on it takes off whoever set it up; then Deniz no longer sees it, to open it.
    expect((await s.restrict(LENA, 'Finance', [ELIF])).status).toBe(200);
    expect((await s.lift(DENIZ, 'Finance')).status).toBe(404);
    expect((await s.lift(KAAN, 'Finance')).status).toBe(204);
  });

  it('has nothing to restrict in a personal space', async () => {
    const s = await start();
    expect((await s.call(KAAN, 'POST', '/spaces', { id: 'sp-kaanmine', name: 'Personal', personal: true })).status).toBe(200);
    expect((await s.call(KAAN, 'PUT', '/spaces/sp-kaanmine/access', { path: 'Plan.md', people: [KAAN] })).body.error?.code).toBe('personal');
    expect((await s.call(KAAN, 'PUT', '/spaces/sp-kaanmine/files/Plan.md', 'x', { ...SYNC, 'If-None-Match': '*', 'Scrawl-Access': KAAN })).body.error?.code).toBe('personal');
  });

  it('shows the owner and admins every restriction in their spaces, seen or not, and tells the list when one adds themselves', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect((await s.call(ELIF, 'GET', '/server/restricted')).body.error?.code).toBe('not-allowed');
    expect((await s.call(LENA, 'GET', '/server/restricted')).body).toEqual([{ space: ACME, path: 'Finance', kind: 'dir', people: [DENIZ, MERT], by: DENIZ, at: Date.UTC(2026, 11, 10, 10, 0) }]);
    expect((await s.read(LENA, 'Finance/Payments.md')).status).toBe(404);
    s.connect(DENIZ);
    s.connect(MERT);
    expect((await s.restrict(LENA, 'Finance', [DENIZ, MERT, LENA])).status).toBe(200);
    for (const who of [DENIZ, MERT]) expect(s.heard.get(who)!.filter((each) => each.type === 'notice').map((each) => each.title)).toEqual(['Lena Hartmann, an admin, can now see Finance.']);
    expect((await s.read(LENA, 'Finance/Payments.md')).status).toBe(200);
  });
});

describe('made restricted', () => {
  it('writes a new file or folder with its restriction in one change: no one else ever lists it', async () => {
    const s = await start();
    await acme(s);
    for (const who of [DENIZ, MERT, ELIF]) s.connect(who);
    const elif = (await s.changes(ELIF)).cursor;
    expect((await s.write(DENIZ, 'Sales/Pricing.md', '# Pricing', { access: [DENIZ, MERT] })).status).toBe(200);
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/dirs`, { path: 'Payroll', access: [DENIZ] }, SYNC)).status).toBe(204);
    expect(await s.changes(ELIF, elif)).toMatchObject({ changed: [], removed: [] });
    // Those on its list hear that the restrictions changed, its maker's devices too.
    const access = (who: string) => s.heard.get(who)!.filter((each) => each.type === 'access').length;
    expect([access(DENIZ), access(MERT), access(ELIF)]).toEqual([2, 1, 0]);
    expect((await s.read(MERT, 'Sales/Pricing.md')).status).toBe(200);
    expect(((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body as unknown as { path: string; by: string }[]).map((each) => [each.path, each.by])).toEqual([
      ['Payroll', DENIZ],
      ['Sales/Pricing.md', DENIZ],
    ]);
    expect((await s.write(DENIZ, 'Sales/Other.md', 'x', { access: [MERT] })).body.error?.code).toBe('not-on-list');
    expect((await s.write(DENIZ, 'Sales/Other.md', 'x', { access: [DENIZ, 'person-nobody'] })).body.error?.code).toBe('not-member');
    expect((await s.write(DENIZ, 'Plan.md', 'x', { tag: s.tagOf('Plan.md'), access: [DENIZ] })).body.error?.code).toBe('bad-access');
    // A folder open to others is not restricted on the way.
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/dirs`, { path: 'Sales', access: [DENIZ] }, SYNC)).status).toBe(412);
  });
});

describe('what else reads the files', () => {
  it('tells a change on the live channel only to those who see it', async () => {
    const s = await start();
    await acme(s);
    for (const who of [DENIZ, ELIF]) s.connect(who);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    const files = (who: string) => s.heard.get(who)!.filter((each) => each.type === 'changed' || each.type === 'access').map((each) => each.type);
    expect(files(ELIF)).toEqual(['changed', 'access']);
    for (const who of [DENIZ, ELIF]) s.heard.get(who)!.length = 0;
    await s.write(DENIZ, 'Finance/New.md', '# New');
    expect(files(DENIZ)).toEqual(['changed']);
    expect(files(ELIF)).toEqual([]);
  });

  it('tells no one of a card or a task in what they do not see, nor of it in the morning', async () => {
    const s = await start();
    await acme(s);
    s.connect(ELIF);
    const elif = { id: ELIF, name: 'Elif Demir' };
    const deniz = { id: DENIZ, name: 'Deniz Ak' };
    const now = () => new Date(Date.UTC(2026, 11, 10, 10, 0));
    let n = 0;
    const board = addCard(newBoard('Budget', 'software', () => `c${++n}`), { title: 'Close the year' }, now, deniz, 'card1');
    const given = serializeBoard(updateCard(board, 'card1', { assignee: elif }, now, deniz));
    for (const path of ['Finance/Budget.board.json', 'Sales/Budget.board.json']) {
      await s.write(DENIZ, path, serializeBoard(board));
      if (path.startsWith('Finance')) await s.restrict(DENIZ, 'Finance', [DENIZ]);
      await s.write(DENIZ, path, given, { tag: s.tagOf(path) });
    }
    expect(s.heard.get(ELIF)!.filter((each) => each.type === 'notice').map((each) => each.title)).toHaveLength(1);
    const tasks = (title: string) => serializeList({ sections: [], tasks: addTask([], { title, due: '2026-12-10', assignee: elif }, now, 't1', deniz) });
    await s.write(DENIZ, 'Finance/Rent.tasks.json', tasks('Pay the rent'));
    await s.write(DENIZ, 'Sales/Offers.tasks.json', tasks('Send the offer'));
    expect(s.server.due.workOf(ELIF, ['2026-12-10']).map((work) => work.name)).toEqual(['Send the offer']);
  });

  it('lets an agent see and touch only what its person sees', async () => {
    const s = await start();
    await acme(s);
    await s.write(DENIZ, 'Sales/Pricing.md', '# Pricing', { access: [DENIZ] });
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    const fs = (who: string) => new ServerFs(s.server.files, s.server.blobs, ACME, { account: who, device: 'agent' }, 1024 * 1024);
    expect((await fs(ELIF).list('')).map((entry) => entry.name)).toEqual(['Plan.md', 'Sales']);
    expect(await fs(ELIF).stat('Finance')).toBeNull();
    await expect(fs(ELIF).readText('Finance/Payments.md')).rejects.toThrow();
    await expect(fs(ELIF).writeText('Sales/Pricing.md', 'x')).rejects.toThrow('This name is taken in this space');
    await fs(ELIF).remove('Sales');
    expect((await s.listing(DENIZ)).paths).toEqual(expect.arrayContaining(['Sales', 'Sales/Pricing.md']));
    expect((await s.listing(DENIZ)).paths).not.toContain('Sales/Deals.md');
    // A folder moves whole, its restriction with it.
    await fs(MERT).move('Finance', 'Money');
    expect(((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body as unknown as { path: string }[]).map((each) => each.path)).toEqual(['Money', 'Sales/Pricing.md']);
    // What is restricted, a folder it is in, or a folder with one in it, goes to another space only once the person says yes.
    const at = (path: string) => s.server.access.restrictedAt(ACME, path);
    expect([at('Money'), at('Money/Payments.md'), at('Sales'), at('Sales/Pricing.md'), at('Sales/Deals.md'), at('Plan.md')]).toEqual([true, true, true, true, false, false]);
  });
});

describe('attached files', () => {
  const image = (name: string) => `![](_attachments/${name})`;
  const attached = async (s: Started, who: string) => (await s.listing(who)).paths.filter((path) => path.startsWith('_attachments/'));
  const now = () => new Date(Date.UTC(2026, 11, 10, 10, 0));
  const deniz = { id: DENIZ, name: 'Deniz Ak' };

  it('are seen as what links to them is, every kind of use: a note, a record, a card and its files and comments, a task', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    const names = ['note.png', 'record.png', 'description.png', 'card.pdf', 'comment.png', 'task.png'];
    // Sent before what uses them, as the app does: no one else sees them on the way.
    for (const name of names) expect((await s.write(DENIZ, `_attachments/${name}`, name)).status).toBe(200);
    expect(await attached(s, MERT)).toEqual([]);
    expect(await attached(s, DENIZ)).toHaveLength(6);

    await s.write(DENIZ, 'Finance/Invoice.md', `# Invoice\n\n${image('note.png')}\n`);
    await s.write(DENIZ, 'Finance/Clients/_collection.json', '{"version":1,"fields":[]}');
    await s.write(DENIZ, 'Finance/Clients/Acme.md', `---\nname: Acme\n---\n${image('record.png')}\n`);
    let board = addCard(newBoard('Work', 'software', () => 'b1'), { title: 'Pay', description: `See ${image('description.png')}` }, now, deniz, 'card1');
    board = attachToCard(board, 'card1', [{ path: '_attachments/card.pdf', name: 'card.pdf' }], now, deniz, () => 'f1');
    board = addComment(board, 'card1', `Paid ${image('comment.png')}`, now, deniz, 'm1');
    await s.write(DENIZ, 'Finance/Work.board.json', serializeBoard(board));
    await s.write(DENIZ, 'Finance/Rent.tasks.json', serializeList({ sections: [], tasks: addTask([], { title: 'Pay the rent', description: image('task.png') }, now, 't1', deniz) }));

    expect(await attached(s, MERT)).toEqual(names.map((name) => `_attachments/${name}`).sort());
    for (const who of [ELIF, KAAN, LENA]) expect(await attached(s, who)).toEqual([]);
    expect((await s.read(ELIF, '_attachments/note.png')).status).toBe(404);
    expect((await s.read(MERT, '_attachments/note.png')).status).toBe(200);
    // A name taken by what they do not see.
    expect((await s.write(ELIF, '_attachments/note.png', 'mine')).body.error?.code).toBe('taken');

    // Used in a note everyone sees too, it is everyone's; no longer, it is not, and whoever had it hears it once.
    const cursor = (await s.changes(ELIF)).cursor;
    await s.write(KAAN, 'Plan.md', `# Plan\n\n${image('note.png')}\n`, { tag: s.tagOf('Plan.md') });
    const gained = await s.changes(ELIF, cursor);
    expect(gained.changed.map((entry) => entry.path)).toContain('_attachments/note.png');
    await s.write(KAAN, 'Plan.md', '# Plan\n', { tag: s.tagOf('Plan.md') });
    const lost = await s.changes(ELIF, gained.cursor);
    expect(lost.hidden).toEqual(['_attachments/note.png']);
    expect(lost.changed.map((entry) => entry.path)).toEqual(['Plan.md']);

    // A card deleted to the trash still uses its files, as the Files screen counts it.
    await s.write(DENIZ, '.scrawl/trash/2026-12-10 1000 Pay.card.json', serializePiece(cardPiece(board, 'card1')!));
    expect((await s.write(DENIZ, '.scrawl/trash/index.json', JSON.stringify({ version: 1, items: [{ name: '2026-12-10 1000 Pay.card.json', from: 'Finance/Work.board.json', deleted: now().toISOString() }] }))).status).toBe(200);
    await s.write(DENIZ, 'Finance/Work.board.json', serializeBoard({ ...board, cards: [] }), { tag: s.tagOf('Finance/Work.board.json') });
    expect(await attached(s, MERT)).toContain('_attachments/comment.png');
    expect(await attached(s, ELIF)).toEqual([]);
  });

  it('follow what uses them when it is restricted, opened, moved or deleted', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    await s.write(KAAN, '_attachments/deal.png', 'deal');
    await s.write(KAAN, 'Sales/Deals.md', `# Deals\n\n${image('deal.png')}\n`, { tag: s.tagOf('Sales/Deals.md') });
    expect(await attached(s, ELIF)).toEqual(['_attachments/deal.png']);

    let cursor = (await s.changes(ELIF)).cursor;
    await s.restrict(KAAN, 'Sales/Deals.md', [KAAN, DENIZ]);
    let page = await s.changes(ELIF, cursor);
    expect(page.hidden?.sort()).toEqual(['Sales/Deals.md', '_attachments/deal.png']);
    expect(await attached(s, DENIZ)).toEqual(['_attachments/deal.png']);

    await s.lift(KAAN, 'Sales/Deals.md');
    page = await s.changes(ELIF, page.cursor);
    expect(page.changed.map((entry) => entry.path).sort()).toEqual(['Sales/Deals.md', '_attachments/deal.png']);

    // Moved into Finance, its file goes with it.
    cursor = page.cursor;
    expect((await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: 'Sales/Deals.md', to: 'Finance/Deals.md', ifMatch: s.tagOf('Sales/Deals.md') }, SYNC)).status).toBe(200);
    page = await s.changes(ELIF, cursor);
    expect(page.hidden?.sort()).toEqual(['Sales/Deals.md', '_attachments/deal.png']);
    expect(await attached(s, KAAN)).toEqual([]);
    expect(await attached(s, MERT)).toEqual(['_attachments/deal.png']);

    // What used it deleted for good: what nothing uses is seen by whoever sent it.
    await s.call(MERT, 'DELETE', `/spaces/${ACME}/files/${enc('Finance/Deals.md')}`, undefined, { ...SYNC, 'If-Match': `"${s.tagOf('Finance/Deals.md')}"` });
    expect(await attached(s, MERT)).toEqual([]);
    expect((await s.read(KAAN, '_attachments/deal.png')).status).toBe(200);
  });

  it('put in Files are everyone’s; from before, used by nothing, too, until they are first used', async () => {
    const s = await start();
    await acme(s);
    await s.write(KAAN, '_attachments/old.png', 'old');
    await s.write(KAAN, '_attachments/kept.png', 'kept');
    await s.write(DENIZ, 'Finance/Old.md', image('kept.png'));
    // As a server from before attached files were kept by what uses them.
    s.server.db.exec("DELETE FROM uses; DELETE FROM meta WHERE key = 'uses'");
    s.server.files.fillUses();
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect(await attached(s, ELIF)).toEqual(['_attachments/old.png']);
    expect(await attached(s, MERT)).toEqual(['_attachments/kept.png', '_attachments/old.png']);

    expect((await s.write(DENIZ, '_attachments/handbook.pdf', 'handbook', { access: [EVERYONE] })).status).toBe(200);
    await s.write(DENIZ, '_attachments/pasted.png', 'pasted');
    expect(await attached(s, ELIF)).toEqual(['_attachments/handbook.pdf', '_attachments/old.png']);

    const cursor = (await s.changes(ELIF)).cursor;
    await s.write(DENIZ, 'Finance/Old.md', `${image('kept.png')} ${image('old.png')}`, { tag: s.tagOf('Finance/Old.md') });
    expect((await s.changes(ELIF, cursor)).hidden).toEqual(['_attachments/old.png']);
  });
});

describe('the trash and the times things were made', () => {
  const INDEX = '.scrawl/trash/index.json';
  const index = (...items: object[]) => `${JSON.stringify({ version: 1, items }, null, 2)}\n`;
  const names = (body: unknown) => ((body as { items: { name: string }[] }).items ?? []).map((item) => item.name);

  it('shows an item in the trash to whoever sees where it came from, and its row in the index only to them', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    await s.write(KAAN, INDEX, index());
    // A card deleted from a board in Finance: its file before its row, as a device may send them.
    const piece = '.scrawl/trash/2026-12-10 1000 Salaries.card.json';
    await s.write(DENIZ, piece, '{"version":1,"kind":"card","card":{"title":"Salaries"}}');
    expect((await s.read(MERT, piece)).status).toBe(404);
    const row = { name: piece.split('/').pop(), from: 'Finance/Work.board.json', deleted: '2026-12-10T10:00:00.000Z', title: 'Salaries', count: 1 };
    let mine = (await s.read(DENIZ, INDEX)).body;
    const kept = await s.write(DENIZ, INDEX, index(...(mine as { items: object[] }).items, row), { tag: s.tagOf(INDEX) });
    expect(kept.status).toBe(200);
    expect((await s.read(MERT, piece)).status).toBe(200);
    expect((await s.read(ELIF, piece)).status).toBe(404);
    expect(names((await s.read(MERT, INDEX)).body)).toEqual([row.name]);
    expect(names((await s.read(ELIF, INDEX)).body)).toEqual([]);

    // A note changed and deleted on one turn goes up as a new file: its row first, it is restricted as it comes.
    const note = '.scrawl/trash/2026-12-10 1001 Payments.md';
    mine = (await s.read(DENIZ, INDEX)).body;
    const tag = (await s.listing(DENIZ)).pages.flatMap((page) => page.changed).find((entry) => entry.path === INDEX)!;
    if (tag.kind !== 'file') throw new Error('not a file');
    expect((await s.write(DENIZ, INDEX, index(...(mine as { items: object[] }).items, { name: note.split('/').pop(), from: 'Finance/Payments.md', deleted: '2026-12-10T10:01:00.000Z' }), { tag: tag.tag })).status).toBe(200);
    await s.write(DENIZ, note, '# Payments, changed');
    expect((await s.listing(ELIF)).paths.filter((path) => path.startsWith('.scrawl/trash/'))).toEqual([INDEX]);
    expect((await s.listing(MERT)).paths.filter((path) => path.startsWith('.scrawl/trash/'))).toEqual([note, piece, INDEX].sort());
  });

  it('gives each person the index as they see it, by its own tag, and keeps what they do not see when they write it back', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: 'Finance/Payments.md', to: '.scrawl/trash/2026-12-10 1000 Payments.md', ifMatch: s.tagOf('Finance/Payments.md') }, SYNC);
    const secret = { name: '2026-12-10 1000 Payments.md', from: 'Finance/Payments.md', deleted: '2026-12-10T10:00:00.000Z' };
    await s.write(DENIZ, INDEX, index(secret));
    const tagFor = async (who: string) => {
      const entry = (await s.listing(who)).pages.flatMap((page) => page.changed).find((each) => each.path === INDEX)!;
      return entry.kind === 'file' ? entry.tag : '';
    };
    const elifs = await tagFor(ELIF);
    expect(elifs).not.toBe(s.tagOf(INDEX));
    expect(await tagFor(MERT)).toBe(s.tagOf(INDEX));
    expect((await s.read(ELIF, INDEX)).body).toEqual({ version: 1, items: [] });

    // Elif deletes the plan: her row goes in, Deniz's stays.
    await s.call(ELIF, 'POST', `/spaces/${ACME}/move`, { from: 'Plan.md', to: '.scrawl/trash/2026-12-10 1001 Plan.md', ifMatch: s.tagOf('Plan.md') }, SYNC);
    const plan = { name: '2026-12-10 1001 Plan.md', from: 'Plan.md', deleted: '2026-12-10T10:01:00.000Z' };
    expect((await s.write(ELIF, INDEX, index(plan), { tag: s.tagOf(INDEX) })).status).toBe(412);
    const written = await s.write(ELIF, INDEX, index(plan), { tag: elifs });
    expect(written.status).toBe(200);
    expect(written.body.tag).toBe(await tagFor(ELIF));
    expect(names((await s.read(MERT, INDEX)).body)).toEqual([plan.name, secret.name]);
    expect(names((await s.read(ELIF, INDEX)).body)).toEqual([plan.name]);
    // A row of what she does not see, written by her, is not taken.
    const forged = { ...secret, from: 'Plan.md' };
    await s.write(ELIF, INDEX, index(plan, forged), { tag: await tagFor(ELIF) });
    expect((await s.read(MERT, INDEX)).body).toEqual({ version: 1, items: [plan, secret] });

    // Put on Finance's list, she gets the index anew, with its row.
    const cursor = (await s.changes(ELIF)).cursor;
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT, ELIF]);
    const page = await s.changes(ELIF, cursor);
    expect(page.changed.map((entry) => entry.path)).toEqual(expect.arrayContaining([INDEX, '.scrawl/trash/2026-12-10 1000 Payments.md', 'Finance']));
    expect(names((await s.read(ELIF, INDEX)).body)).toEqual([plan.name, secret.name]);
  });

  it('gives the times things were made without those of what the person does not see', async () => {
    const s = await start();
    await acme(s);
    const times = { 'finance/payments.md': '2026-12-01T10:00:00.000Z', 'plan.md': '2026-12-02T10:00:00.000Z' };
    await s.write(DENIZ, '.scrawl/created/Deniz laptop.json', JSON.stringify(times, null, 1));
    await s.restrict(DENIZ, 'Finance', [DENIZ, MERT]);
    expect((await s.read(ELIF, '.scrawl/created/Deniz laptop.json')).body).toEqual({ 'plan.md': times['plan.md'] });
    expect((await s.read(MERT, '.scrawl/created/Deniz laptop.json')).body).toEqual(times);
    // What was moved away keeps who saw it where it was.
    await s.call(DENIZ, 'POST', `/spaces/${ACME}/move`, { from: 'Finance/Payments.md', to: 'Finance/Paid.md', ifMatch: s.tagOf('Finance/Payments.md') }, SYNC);
    await s.lift(DENIZ, 'Finance');
    expect((await s.read(ELIF, '.scrawl/created/Deniz laptop.json')).body).toEqual({ 'plan.md': times['plan.md'] });
  });
});
