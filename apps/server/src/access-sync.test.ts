import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  hrefTo,
  markCreated,
  MemoryFs,
  readCreated,
  readPendingAccess,
  readTrash,
  RemoteOffline,
  restrictWhenSent,
  saveAttachment,
  saveFile,
  ServerAccount,
  ServerRemote,
  SYNC_LEVEL,
  syncOnce,
  trashItem,
  type SyncDevice,
  type SyncJob,
} from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from './config';
import { makeServer } from './server';

// Syncing where some things are restricted (design/permissions.md 8.2): the engine and ServerRemote
// against a server of its own, Deniz's device and Elif's on one space. What someone stops seeing
// goes from their device for good, a name the space has for what they do not see is renamed, a
// folder moves as one, and what is made restricted goes with its restriction.

const URL = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const PASSWORD = 'a long password';
const DENIZ = 'person-deniz';
const ELIF = 'person-elif';
const DENIZ_PHONE: SyncDevice = { id: 'deniz-phone', name: 'Deniz’s phone' };
const ELIF_LAPTOP: SyncDevice = { id: 'elif-laptop', name: 'Elif’s laptop' };
const now = () => new Date(2026, 11, 10, 11, 0);
const closers: (() => void)[] = [];

afterEach(() => {
  for (const close of closers.splice(0)) close();
});

async function start() {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-access-sync-'));
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => now().getTime() });
  closers.push(() => {
    server.push.stop();
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const as = (token: string | null) => new ServerAccount({ url: URL, token: () => token, fetch });
  const { token: kaan } = await as(null).setUp({ name: 'Kaan Arslan', email: 'kaan@example.com', password: PASSWORD, person: 'person-kaan', device: 'Laptop' });
  await as(kaan).openSpace(ACME, 'Acme');
  const invited = async (name: string, person: string) => {
    const { link } = await as(kaan).invite(ACME);
    return (await as(null).accept(link.split('/').pop()!, { name, email: `${person}@example.com`, password: PASSWORD, person, device: 'Phone' })).token;
  };
  const tokens: Record<string, string> = { [DENIZ]: await invited('Deniz Ak', DENIZ), [ELIF]: await invited('Elif Demir', ELIF) };
  const remote = (who: string) => new ServerRemote({ url: URL, token: () => tokens[who]!, space: ACME, fetch });
  const devices: Record<string, { fs: MemoryFs; device: SyncDevice }> = { [DENIZ]: { fs: new MemoryFs(), device: DENIZ_PHONE }, [ELIF]: { fs: new MemoryFs(), device: ELIF_LAPTOP } };
  // The jobs of each one's last turn, as its sync panel shows them.
  const jobs: Record<string, readonly SyncJob[]> = {};
  const sync = (who: string, through = remote(who)) => syncOnce(devices[who]!.fs, through, devices[who]!.device, { now, saveEveryMs: 0, onProgress: (progress) => (jobs[who] = progress.jobs) });
  const call = async (who: string, method: string, path: string, body?: unknown) => {
    const response = await server.app.request(`${URL}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${tokens[who]}`, 'Scrawl-Sync': String(SYNC_LEVEL), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
  };
  const restrict = (who: string, path: string, people: string[]) => call(who, 'PUT', `/spaces/${ACME}/access`, { path, people });
  /** What the server holds, as its own unfiltered look. */
  const there = (path: string) => server.files.file(ACME, path, null) ?? null;
  const paths = async (fs: MemoryFs, dir = ''): Promise<string[]> => {
    const out: string[] = [];
    for (const entry of await fs.list(dir)) {
      if (entry.kind === 'dir') out.push(...(await paths(fs, entry.path)));
      else out.push(entry.path);
    }
    return out.sort();
  };
  const files = async (who: string) => (await paths(devices[who]!.fs)).filter((path) => !path.startsWith('.scrawl/'));
  return { server, tokens, remote, sync, jobs, call, restrict, there, paths, files, fs: (who: string) => devices[who]!.fs };
}

type Started = Awaited<ReturnType<typeof start>>;

/** Finance with a budget and payments, and a plan at the top, written on Deniz's phone and on Elif's laptop too. */
async function acme(s: Started) {
  await s.fs(DENIZ).writeText('Finance/Budget.md', '# Budget');
  await s.fs(DENIZ).writeText('Finance/Payments.md', '# Payments');
  await s.fs(DENIZ).writeText('Plan.md', '# Plan');
  await s.sync(DENIZ);
  await s.sync(ELIF);
  expect(await s.files(ELIF)).toEqual(['Finance/Budget.md', 'Finance/Payments.md', 'Plan.md']);
}

describe('what someone no longer sees', () => {
  it('goes from their device for good, not to its trash: a folder with the changes not sent yet, its records, bases and history', async () => {
    const s = await start();
    await acme(s);
    const elif = s.fs(ELIF);
    await elif.writeText('Finance/Budget.md', '# Budget\n\nMore for travel.');
    await elif.writeText('Finance/Ideas.md', 'An idea');
    await elif.writeText('.scrawl/history/Finance/Budget.md/2026-12-10 100000.md', '# Budget');
    expect((await s.restrict(DENIZ, 'Finance', [DENIZ])).status).toBe(200);

    const report = await s.sync(ELIF);
    expect(report.hidden).toEqual(['Finance']);
    expect([...report.uploaded, ...report.removedHere, ...report.removedThere]).toEqual([]);
    expect(await s.paths(elif)).not.toEqual(expect.arrayContaining([expect.stringMatching(/finance/i)]));
    expect((await s.paths(elif)).filter((path) => /finance/i.test(path) || path.startsWith('.scrawl/trash/'))).toEqual([]);
    expect(JSON.parse(await elif.readText('.scrawl/sync-state.json')).files).not.toHaveProperty(['finance/budget.md']);
    // Nothing comes back, nothing of hers went up, Deniz's are as they were.
    expect((await s.sync(ELIF)).uploaded).toEqual([]);
    expect(await s.files(ELIF)).toEqual(['Plan.md']);
    expect(await s.fs(DENIZ).readText('Finance/Budget.md')).toBe('# Budget');
    expect(s.there('Finance/Ideas.md')).toBeNull();

    // Back on the list, it comes back.
    await s.restrict(DENIZ, 'Finance', [DENIZ, ELIF]);
    expect((await s.sync(ELIF)).downloaded.sort()).toEqual(['Finance/Budget.md', 'Finance/Payments.md']);
  });

  it('takes a file moved into what they do not see as hidden, though it is removed where it was too', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    await s.sync(ELIF);
    await s.fs(DENIZ).move('Plan.md', 'Finance/Plan.md');
    await s.sync(DENIZ);
    const report = await s.sync(ELIF);
    expect(report.hidden).toEqual(['Plan.md']);
    expect(report.removedHere).toEqual([]);
    expect(await s.paths(s.fs(ELIF))).not.toContain('.scrawl/trash/index.json');
    expect(await s.files(ELIF)).toEqual([]);
  });

  it('is not taken to the trash by a device that lists everything again, its record lost', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    await s.fs(ELIF).remove('.scrawl/sync-state.json');
    const report = await s.sync(ELIF);
    expect(report.hidden).toEqual(['Finance']);
    expect([...report.uploaded, ...report.removedHere]).toEqual([]);
    expect(await s.files(ELIF)).toEqual(['Plan.md']);
  });

  it('goes before what came by its name since: the old folder first, then the new one', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ]);
    await s.fs(DENIZ).remove('Finance');
    await s.sync(DENIZ);
    await s.restrict(DENIZ, 'Plan.md', [DENIZ]);
    await s.fs(DENIZ).writeText('Finance/Notes.md', '# Notes');
    await s.sync(DENIZ);
    const report = await s.sync(ELIF);
    expect(report.hidden.sort()).toEqual(['Finance', 'Plan.md']);
    expect(report.downloaded).toEqual(['Finance/Notes.md']);
    expect(await s.files(ELIF)).toEqual(['Finance/Notes.md']);
  });

  it('is left where it was written after the listing, and goes with the next turn', async () => {
    const s = await start();
    await acme(s);
    await s.fs(ELIF).writeText('Finance/Budget.md', '# Budget\n\nMore for travel.');
    // Restricted while her turn runs: after it listed, before it sends.
    const late = s.remote(ELIF);
    const changes = late.changes.bind(late);
    late.changes = async (cursor, onListed) => {
      const listing = await changes(cursor, onListed);
      await s.restrict(DENIZ, 'Finance', [DENIZ]);
      return listing;
    };
    const report = await s.sync(ELIF, late);
    expect(report.skipped).toEqual(['Finance/Budget.md']);
    expect(report.uploaded).toEqual([]);
    expect((await s.sync(ELIF)).hidden).toEqual(['Finance']);
    expect(await s.files(ELIF)).toEqual(['Plan.md']);
    expect(await s.fs(DENIZ).readText('Finance/Budget.md')).toBe('# Budget');
  });
});

describe('a name the space has for what someone does not see', () => {
  it('is taken by the next free one, a file and a folder, their links following; the turn goes on', async () => {
    const s = await start();
    await acme(s);
    await s.fs(DENIZ).writeText('Salaries.md', '# Salaries');
    await s.fs(DENIZ).writeText('Payroll/January.md', '# January');
    await restrictWhenSent(s.fs(DENIZ), 'Salaries.md', [DENIZ]);
    await restrictWhenSent(s.fs(DENIZ), 'Payroll', [DENIZ]);
    await s.sync(DENIZ);

    const elif = s.fs(ELIF);
    await elif.writeText('Salaries.md', 'Mine');
    await elif.writeText('Payroll/February.md', '# February');
    await elif.writeText('Index.md', '[Salaries](Salaries.md) and [February](Payroll/February.md)');
    const report = await s.sync(ELIF);
    expect(report.renamed).toEqual([
      { from: 'Payroll', to: 'Payroll 2' },
      { from: 'Salaries.md', to: 'Salaries 2.md' },
    ]);
    expect(report.followed).toEqual(expect.arrayContaining([{ from: 'Salaries.md', to: 'Salaries 2.md' }, { from: 'Payroll/February.md', to: 'Payroll 2/February.md' }]));
    // The panel says why of each, the folder too.
    expect(s.jobs[ELIF]!.filter((job) => job.taken).map((job) => [job.path, job.from, job.folder ?? false])).toEqual([
      ['Payroll 2', 'Payroll', true],
      ['Salaries 2.md', 'Salaries.md', false],
    ]);
    expect(report.uploaded.sort()).toEqual(['Index.md', 'Payroll 2/February.md', 'Salaries 2.md']);
    expect(await s.files(ELIF)).toEqual(['Finance/Budget.md', 'Finance/Payments.md', 'Index.md', 'Payroll 2/February.md', 'Plan.md', 'Salaries 2.md']);
    expect(await elif.readText('Index.md')).toBe(`[Salaries](${hrefTo('', 'Salaries 2.md')}) and [February](${hrefTo('', 'Payroll 2/February.md')})`);
    // The links changed here go with the next turn, as any change here; then there is nothing to do.
    expect((await s.sync(ELIF)).uploaded).toEqual(['Index.md']);
    const again = await s.sync(ELIF);
    expect([...again.uploaded, ...again.downloaded, ...again.renamed.map((each) => each.to), ...again.refused]).toEqual([]);
    // Deniz's are as they were; the renamed ones are everyone's.
    expect(await s.fs(DENIZ).readText('Salaries.md')).toBe('# Salaries');
    await s.sync(DENIZ);
    expect(await s.fs(DENIZ).readText('Salaries 2.md')).toBe('Mine');
    expect(await s.fs(DENIZ).readText('Index.md')).toBe(await elif.readText('Index.md'));
  });
});

describe('a folder moved', () => {
  it('goes as one move with its restriction on it, a file changed in it after; without the move, file by file', async () => {
    const s = await start();
    await acme(s);
    await s.restrict(DENIZ, 'Finance', [DENIZ, ELIF]);
    const deniz = s.fs(DENIZ);
    const moveFolder = async (from: string, to: string) => {
      for (const path of await s.paths(deniz, from)) await deniz.move(path, to + path.slice(from.length));
      await deniz.remove(from);
    };
    await moveFolder('Finance', 'Money');
    await deniz.writeText('Money/Budget.md', '# Budget\n\nMore for travel.');
    const counted = s.remote(DENIZ);
    const calls = { move: 0, moveDir: 0 };
    const [move, moveDir] = [counted.move.bind(counted), counted.moveDir.bind(counted)];
    counted.move = (...args) => (calls.move++, move(...args));
    counted.moveDir = (...args) => (calls.moveDir++, moveDir(...args));
    const report = await s.sync(DENIZ, counted);
    expect(calls).toEqual({ move: 0, moveDir: 1 });
    expect(report.uploaded).toEqual(['Money/Budget.md']);
    expect((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body).toMatchObject([{ path: 'Money', people: [DENIZ, ELIF] }]);
    expect(await (await s.remote(DENIZ).read('Money/Budget.md')).text()).toBe('# Budget\n\nMore for travel.');
    await s.sync(ELIF);
    expect(await s.files(ELIF)).toEqual(['Money/Budget.md', 'Money/Payments.md', 'Plan.md']);

    const plain = s.remote(DENIZ);
    Object.assign(plain, { moveDir: undefined });
    await moveFolder('Money', 'Cash');
    await s.sync(DENIZ, plain);
    expect([s.there('Cash/Budget.md') !== null, s.there('Cash/Payments.md') !== null, s.there('Money/Budget.md')]).toEqual([true, true, null]);
  });
});

describe('made restricted', () => {
  it('goes with its restriction: a note, and a folder before what is in it, so that no one else ever lists them', async () => {
    const s = await start();
    await acme(s);
    const cursor = ((await s.call(ELIF, 'GET', `/spaces/${ACME}/changes?cursor=0`)).body as { cursor: string }).cursor;
    const deniz = s.fs(DENIZ);
    await restrictWhenSent(deniz, 'Payroll', [DENIZ]);
    await deniz.writeText('Payroll/January.md', '# January');
    await restrictWhenSent(deniz, 'Pricing.md', [DENIZ, ELIF]);
    await deniz.writeText('Pricing.md', '# Pricing');
    // Made offline, it waits with its restriction.
    const offline = s.remote(DENIZ);
    offline.changes = () => Promise.reject(new RemoteOffline());
    await expect(s.sync(DENIZ, offline)).rejects.toBeInstanceOf(RemoteOffline);
    await s.sync(DENIZ);

    expect(await readPendingAccess(deniz)).toEqual([]);
    expect(((await s.call(DENIZ, 'GET', `/spaces/${ACME}/access`)).body as { path: string; by: string }[]).map((each) => [each.path, each.by])).toEqual([
      ['Payroll', DENIZ],
      ['Pricing.md', DENIZ],
    ]);
    const listed = (await s.call(ELIF, 'GET', `/spaces/${ACME}/changes?cursor=${cursor}`)).body as { changed: { path: string }[] };
    expect(listed.changed.map((entry) => entry.path)).toEqual(['Pricing.md']);
    await s.sync(ELIF);
    expect(await s.files(ELIF)).toEqual(['Finance/Budget.md', 'Finance/Payments.md', 'Plan.md', 'Pricing.md']);
  });

  it('stays on the device with its restriction when the server refuses it', async () => {
    const s = await start();
    await acme(s);
    const deniz = s.fs(DENIZ);
    await restrictWhenSent(deniz, 'Draft.md', [DENIZ, 'person-nobody']);
    await deniz.writeText('Draft.md', '# Draft');
    const report = await s.sync(DENIZ);
    expect(report.refused).toEqual(['Draft.md']);
    expect(s.there('Draft.md')).toBeNull();
    expect(await deniz.readText('Draft.md')).toBe('# Draft');
    expect((await readPendingAccess(deniz)).map((item) => item.path)).toEqual(['Draft.md']);
  });
});

describe('what names things and what is attached', () => {
  it('keeps the trash, the times things were made and the attached files of what someone does not see from their device, and brings them when they see it again', async () => {
    const s = await start();
    await acme(s);
    const [deniz, elif] = [s.fs(DENIZ), s.fs(ELIF)];
    expect((await s.restrict(DENIZ, 'Finance', [DENIZ])).status).toBe(200);
    await s.sync(ELIF);

    // Deniz attaches a receipt in Finance, deletes the budget, and his phone keeps when they were made.
    const receipt = await saveAttachment(deniz, new Blob(['receipt'], { type: 'image/png' }), now());
    await deniz.writeText('Finance/Payments.md', `# Payments\n\n![](${receipt})\n`);
    await trashItem(deniz, 'Finance/Budget.md', now());
    await markCreated(deniz, DENIZ_PHONE.id, { 'Finance/Payments.md': now(), 'Plan.md': now() });
    // A handbook put in Files: everyone's.
    const handbook = await saveFile(deniz, new File(['handbook'], 'Handbook.pdf', { type: 'application/pdf' }), { everyone: true });
    await s.sync(DENIZ);

    // Elif deletes the plan on her laptop: her trash index is new there, and the server's has Deniz's row.
    await trashItem(elif, 'Plan.md', now());
    const report = await s.sync(ELIF);
    expect(report.conflicts).toEqual([]);
    expect((await readTrash(elif)).map((item) => item.from)).toEqual(['Plan.md']);
    expect(await s.paths(elif)).not.toEqual(expect.arrayContaining([expect.stringMatching(/finance|budget|\.png$/i)]));
    expect(await s.paths(elif)).toContain(handbook);
    expect([...(await readCreated(elif)).keys()]).toEqual(['plan.md']);

    await s.sync(DENIZ);
    expect((await readTrash(deniz)).map((item) => item.from).sort()).toEqual(['Finance/Budget.md', 'Plan.md']);
    expect([...(await readCreated(deniz)).keys()].sort()).toEqual(['finance/payments.md', 'plan.md']);

    // On Finance's list, she gets all of it.
    expect((await s.restrict(DENIZ, 'Finance', [DENIZ, ELIF])).status).toBe(200);
    await s.sync(ELIF);
    expect((await readTrash(elif)).map((item) => item.from).sort()).toEqual(['Finance/Budget.md', 'Plan.md']);
    expect(await s.paths(elif)).toEqual(expect.arrayContaining([receipt, 'Finance/Payments.md']));
    expect([...(await readCreated(elif)).keys()].sort()).toEqual(['finance/payments.md', 'plan.md']);
    // Nothing of hers or his was lost on the way: the server's index has both, once.
    expect((JSON.parse(await (await s.remote(DENIZ).read('.scrawl/trash/index.json')).text()) as { items: unknown[] }).items).toHaveLength(2);
  });
});

describe('a device with no record of its turns', () => {
  it('takes the newer version over its old copy, and is told nothing of a file kept from it', async () => {
    const s = await start();
    const [deniz, elif] = [s.fs(DENIZ), s.fs(ELIF)];
    await deniz.writeText('Keys.env', 'A=1\n');
    await deniz.writeText('Budget.md', 'One');
    await s.sync(DENIZ);
    await deniz.writeText('Keys.env', 'A=1\nB=2\n');
    await deniz.writeText('Budget.md', 'Two');
    await s.sync(DENIZ);
    expect((await s.restrict(DENIZ, 'Budget.md', [DENIZ])).status).toBe(200);
    expect(await s.remote(DENIZ).had('Budget.md', new Blob(['One']))).toBe(true);
    expect(await s.remote(ELIF).had('Budget.md', new Blob(['One']))).toBe(false);

    await elif.writeText('Keys.env', 'A=1\n');
    const report = await s.sync(ELIF);
    expect(report.conflicts).toEqual([]);
    expect(report.uploaded).not.toContain('Keys.env');
    expect(await elif.readText('Keys.env')).toBe('A=1\nB=2\n');
  });
});
