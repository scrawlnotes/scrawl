import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ChatClient, RemoteFolderGone, RemoteSignedOut, ServerAccount, ServerRemote } from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from './config';
import { installPage, visitorOf } from './joinPages';
import { makeServer } from './server';

// People on a server: invites into a space, the roles on the server and in a space, taking
// someone out, and a link for a new password; through the client in packages/core.

const URL = 'https://kaan.scrawlnotes.com';
const ACME = 'sp-acmeacme';
const OTHER = 'sp-otherrrr';
const PASSWORD = 'a long password';
const opened: (() => void)[] = [];

afterEach(() => {
  for (const close of opened.splice(0)) close();
});

async function start() {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-people-'));
  let clock = Date.UTC(2026, 9, 15, 10, 0);
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => clock });
  opened.push(() => {
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const as = (token: string | null) => new ServerAccount({ url: URL, token: () => token, fetch });
  const { token: owner } = await as(null).setUp({ name: 'Kaan Arslan', email: 'kaan@example.com', password: PASSWORD, person: 'person-kaan-01', device: 'Laptop' });
  await as(owner).openSpace(ACME, 'Acme');
  await as(owner).openSpace(OTHER, 'Other');
  /** Someone invited into a space, joining with a new account. */
  const invited = async (space: string, name: string, email: string, by = owner) => {
    const { link } = await as(by).invite(space);
    return as(null).accept(link.split('/').pop()!, { name, email, password: PASSWORD, person: `person-${name.toLowerCase()}`, device: 'Phone' });
  };
  const remote = (token: string, space: string) => new ServerRemote({ url: URL, token: () => token, space, fetch });
  return { server, fetch, as, owner, invited, remote, later: (ms: number) => (clock += ms) };
}

const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error);
const codeOf = (link: string) => link.split('/').pop()!;

describe('invites', () => {
  it('brings a new person into a space with a link that works once, as a member who opens no space', async () => {
    const s = await start();
    const { link, expires } = await s.as(s.owner).invite(ACME);
    expect(link).toMatch(/^https:\/\/kaan\.scrawlnotes\.com\/join\/[A-Za-z0-9_-]{24}$/);
    expect(await s.as(null).invitation(codeOf(link))).toEqual({ kind: 'space', space: { id: ACME, name: 'Acme' }, by: 'Kaan Arslan', expires });

    const mert = await s.as(null).accept(codeOf(link), { name: 'Mert Kaya', email: 'mert@example.com', password: PASSWORD, person: 'person-mert-01', device: 'Phone' });
    expect(mert.account).toEqual({ id: 'person-mert-01', email: 'mert@example.com', name: 'Mert Kaya', role: 'member' });
    expect(mert.space).toEqual({ id: ACME, name: 'Acme', role: 'member', people: 2, personal: false });
    expect((await s.as(mert.token).spaces()).map((each) => each.name)).toEqual(['Acme']);
    expect(await refusal(s.as(mert.token).openSpace('sp-mertmert', 'Mine'))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(null).accept(codeOf(link), { name: 'Deniz', email: 'deniz@example.com', password: PASSWORD, person: 'x', device: '' }))).toMatchObject({ status: 410, code: 'invite-used' });
  });

  it('lets someone with an account join another space with their password, and runs out after a week', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const { link } = await s.as(s.owner).invite(OTHER);
    expect(await refusal(s.as(null).accept(codeOf(link), { name: '', email: 'mert@example.com', password: 'not his password', person: '', device: '' }))).toMatchObject({ status: 401, code: 'wrong-password' });
    const again = await s.as(null).accept(codeOf(link), { name: '', email: 'MERT@example.com', password: PASSWORD, person: '', device: 'Laptop' });
    expect(again.account.id).toBe(mert.account.id);
    expect((await s.as(again.token).spaces()).map((each) => each.name)).toEqual(['Acme', 'Other']);

    const late = await s.as(s.owner).invite(ACME);
    s.later(7 * 24 * 60 * 60 * 1000 + 1);
    expect(await refusal(s.as(null).invitation(codeOf(late.link)))).toMatchObject({ status: 410, code: 'invite-expired' });
    expect(await refusal(s.as(null).invitation('nothing-like-it'))).toMatchObject({ status: 404, code: 'no-invite' });
  });

  it('shows a link opened in a browser as the page where the person joins; used, it says so', async () => {
    const s = await start();
    const { link } = await s.as(s.owner).invite(ACME);
    const answer = await s.fetch(link);
    expect(answer.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    const page = await answer.text();
    for (const each of ['Kaan Arslan invited you to Acme', 'I have an account', 'Forgot password?', 'Join Acme']) expect(page).toContain(each);
    await s.as(null).accept(codeOf(link), { name: 'Mert', email: 'mert@example.com', password: PASSWORD, person: '', device: '' });
    expect(await (await s.fetch(link)).text()).toContain('This link was used already');
  });

  it('gives Scrawl for the device its install page is open on', () => {
    const on = (agent: string, testFlight: string | null = null) => installPage({ host: 'kaan.scrawlnotes.com', version: '1', url: URL, appUrl: 'https://app.scrawlnotes.com', visitor: visitorOf(agent), testFlight });
    const mac = on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    for (const each of ['For Mac. Also for', 'data-open="app"', 'Use it in the browser', 'Your phone too']) expect(mac).toContain(each);
    expect(on('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toContain('For Windows. Also for');
    const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
    const install = 'https://testflight.apple.com/join/example';
    expect(on(iPhone, install)).toContain(install);
    expect(on(iPhone, install)).toContain('on this iPhone');
    // No app to install: the browser, and a phone is shown no code for a phone.
    for (const agent of [iPhone, 'Mozilla/5.0 (Linux; Android 15; Pixel 9)']) {
      expect(on(agent)).toContain('From there it goes on your Home Screen');
      expect(on(agent)).not.toMatch(/class="phone"|TestFlight"|data-open="app"/);
    }
    expect(on('Mozilla/5.0 (X11; Linux x86_64)')).toContain('Scrawl runs in your browser here');
  });
});

describe('a forgotten password', () => {
  const ask = (s: Awaited<ReturnType<typeof start>>, email: string) => s.fetch(`${URL}/api/v1/password-requests`, { method: 'POST', body: JSON.stringify({ email }) });

  it('is told to those who may give a link, once a day, and is off the list once the password is set', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const deniz = await s.invited(ACME, 'Deniz', 'deniz@example.com');
    await s.as(s.owner).setRole(deniz.account.id, 'admin');
    const told: string[] = [];
    s.server.invites.onAsked = (account, target) => told.push(`${account} ${target.email}`);
    // The same answer for an email with no account here.
    expect((await ask(s, 'MERT@example.com')).status).toBe(204);
    expect((await ask(s, 'nobody@example.com')).status).toBe(204);
    await ask(s, 'mert@example.com');
    expect(told.sort()).toEqual(['person-deniz mert@example.com', 'person-kaan-01 mert@example.com']);
    expect(await s.as(deniz.token).passwordRequests()).toMatchObject([{ id: mert.account.id, name: 'Mert', email: 'mert@example.com' }]);
    expect(await refusal(s.as(mert.token).passwordRequests())).toMatchObject({ status: 403 });

    const { link } = await s.as(deniz.token).passwordLink(mert.account.id);
    expect(await (await s.fetch(link)).text()).toContain('A new password for mert@example.com');
    await s.as(null).setPassword(codeOf(link), { password: 'another long one', device: 'Phone' });
    expect(await s.as(s.owner).passwordRequests()).toEqual([]);
  });

  it('of an admin is only the owner’s to answer, and is dismissed', async () => {
    const s = await start();
    const deniz = await s.invited(ACME, 'Deniz', 'deniz@example.com');
    const elif = await s.invited(ACME, 'Elif', 'elif@example.com');
    for (const each of [deniz, elif]) await s.as(s.owner).setRole(each.account.id, 'admin');
    await ask(s, 'deniz@example.com');
    expect(await s.as(elif.token).passwordRequests()).toEqual([]);
    expect(await refusal(s.as(elif.token).dismissPasswordRequest(deniz.account.id))).toMatchObject({ status: 404 });
    await s.as(s.owner).dismissPasswordRequest(deniz.account.id);
    expect(await s.as(s.owner).passwordRequests()).toEqual([]);
  });

  it('is asked five times a minute at most', async () => {
    const s = await start();
    for (let i = 0; i < 5; i++) expect((await ask(s, `a${i}@example.com`)).status).toBe(204);
    expect((await ask(s, 'mert@example.com')).status).toBe(429);
  });
});

describe('a space’s invite link', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const join = (s: Awaited<ReturnType<typeof start>>, link: string, name: string) =>
    s.as(null).accept(codeOf(link), { name, email: `${name.toLowerCase()}@example.com`, password: PASSWORD, person: `person-${name.toLowerCase()}`, device: 'Phone' });

  it('is off until a manager turns it on, then lets everyone it is sent to in until its time is over, and is off again', async () => {
    const s = await start();
    expect(await s.as(s.owner).spaceLink(ACME)).toBeNull();
    const on = await s.as(s.owner).setSpaceLink(ACME, 7);
    expect(on).toMatchObject({ days: 7, expires: Date.UTC(2026, 9, 22, 10, 0) });
    expect(on.link).toMatch(/\/join\/[A-Za-z0-9_-]{24}$/);
    // Every manager sees the same link, again and again.
    expect(await s.as(s.owner).spaceLink(ACME)).toEqual(on);

    await join(s, on.link, 'Mert');
    await join(s, on.link, 'Deniz');
    expect((await s.as(s.owner).members(ACME)).map((each) => each.name)).toEqual(['Kaan Arslan', 'Deniz', 'Mert']);

    s.later(7 * DAY + 1);
    expect(await s.as(s.owner).spaceLink(ACME)).toBeNull();
    expect(await refusal(join(s, on.link, 'Elif'))).toMatchObject({ status: 410, code: 'invite-expired' });
    // Turned on again, it is a new link.
    expect((await s.as(s.owner).setSpaceLink(ACME, 7)).link).not.toBe(on.link);
  });

  it('works for as long as it is set to, from then on, the link the same; with no end until it is turned off', async () => {
    const s = await start();
    const on = await s.as(s.owner).setSpaceLink(ACME, 1);
    s.later(12 * 60 * 60 * 1000);
    const longer = await s.as(s.owner).setSpaceLink(ACME, 30);
    expect(longer).toEqual({ link: on.link, days: 30, expires: Date.UTC(2026, 9, 15, 22, 0) + 30 * DAY });
    const always = await s.as(s.owner).setSpaceLink(ACME, null);
    expect(always).toEqual({ link: on.link, days: null, expires: null });
    s.later(400 * DAY);
    expect(await s.as(null).invitation(codeOf(on.link))).toMatchObject({ kind: 'space', expires: null });
    expect(await (await s.fetch(on.link)).text()).toContain('is your team’s space in Scrawl.</p>');
    expect(await refusal(s.as(s.owner).setSpaceLink(ACME, 3))).toMatchObject({ status: 400, code: 'bad-days' });

    await s.as(s.owner).endSpaceLink(ACME);
    expect(await s.as(s.owner).spaceLink(ACME)).toBeNull();
    expect(await refusal(join(s, on.link, 'Mert'))).toMatchObject({ status: 410, code: 'invite-ended' });
    expect(await (await s.fetch(on.link)).text()).toContain('This invite link no longer works');
  });

  it('puts a new link in place of the old one with Reset, for as many days; only its managers see or change it', async () => {
    const s = await start();
    const on = await s.as(s.owner).setSpaceLink(ACME, 30);
    const mert = await join(s, on.link, 'Mert');
    s.later(DAY);
    const fresh = await s.as(s.owner).resetSpaceLink(ACME);
    expect(fresh.link).not.toBe(on.link);
    expect(fresh.days).toBe(30);
    expect(await refusal(join(s, on.link, 'Deniz'))).toMatchObject({ code: 'invite-ended' });
    await join(s, fresh.link, 'Deniz');

    expect(await refusal(s.as(mert.token).spaceLink(ACME))).toMatchObject({ status: 403 });
    expect(await refusal(s.as(mert.token).setSpaceLink(ACME, 7))).toMatchObject({ status: 403 });
    expect(await refusal(s.as(mert.token).endSpaceLink(ACME))).toMatchObject({ status: 403 });
    await s.as(s.owner).endSpaceLink(ACME);
    expect(await refusal(s.as(s.owner).resetSpaceLink(ACME))).toMatchObject({ status: 409, code: 'link-off' });
  });
});

describe('roles in a space', () => {
  it('lets its managers invite, make managers and take people out, and keeps one manager at least', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const deniz = await s.invited(ACME, 'Deniz', 'deniz@example.com');
    expect((await s.as(s.owner).members(ACME)).map((each) => [each.name, each.role])).toEqual([
      ['Kaan Arslan', 'manager'],
      ['Deniz', 'member'],
      ['Mert', 'member'],
    ]);
    // A member invites no one and takes no one out.
    expect(await refusal(s.as(mert.token).invite(ACME))).toMatchObject({ status: 403 });
    expect(await refusal(s.as(mert.token).removeMember(ACME, deniz.account.id))).toMatchObject({ status: 403 });

    await s.as(s.owner).setMemberRole(ACME, mert.account.id, 'manager');
    expect((await s.as(mert.token).invite(ACME)).link).toContain('/join/');
    await s.as(mert.token).removeMember(ACME, deniz.account.id);
    expect(await refusal(s.remote(deniz.token, ACME).changes(null))).toEqual(new RemoteFolderGone(true));

    // Kaan the only manager left once Mert is a member again: he stays one.
    await s.as(s.owner).setMemberRole(ACME, mert.account.id, 'member');
    expect(await refusal(s.as(s.owner).setMemberRole(ACME, (await s.as(s.owner).me()).id, 'member'))).toMatchObject({ code: 'last-manager' });
  });

  it('lets its managers rename it for everyone in it, and no one else', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    expect(await refusal(s.as(mert.token).renameSpace(ACME, 'Mine now'))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(mert.token).renameSpace(OTHER, 'Mine now'))).toMatchObject({ status: 403, code: 'not-member' });
    expect(await refusal(s.as(s.owner).renameSpace(ACME, '   '))).toMatchObject({ status: 400, code: 'bad-name' });
    expect(await s.as(s.owner).renameSpace(ACME, ' Acme Inc? ')).toMatchObject({ id: ACME, name: 'Acme Inc?', role: 'manager' });
    expect((await s.as(mert.token).spaces()).find((each) => each.id === ACME)?.name).toBe('Acme Inc?');
    await s.as(s.owner).setMemberRole(ACME, mert.account.id, 'manager');
    expect((await s.as(mert.token).renameSpace(ACME, 'Acme')).name).toBe('Acme');
  });

  it('lets the owner and admins manage the people of every shared space, in it or not; only its files are for those in it', async () => {
    const s = await start();
    const lena = await s.invited(OTHER, 'Lena', 'lena@example.com');
    expect(await refusal(s.as(lena.token).invite(ACME))).toMatchObject({ status: 403, code: 'not-member' });
    await s.as(s.owner).setRole(lena.account.id, 'admin');
    // Lena is a member of Other, and an admin: she invites into it, and into Acme from outside.
    expect((await s.as(lena.token).invite(OTHER)).link).toContain('/join/');
    expect((await s.as(lena.token).invite(ACME)).link).toContain('/join/');
    expect(await refusal(s.as(lena.token).renameSpace(ACME, 'Mine'))).toMatchObject({ status: 403, code: 'not-member' });
  });

  it('keeps the owner and admins in a space unless the owner or an admin takes them out', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const lena = await s.invited(ACME, 'Lena', 'lena@example.com');
    await s.as(s.owner).setRole(lena.account.id, 'admin');
    await s.as(s.owner).setMemberRole(ACME, mert.account.id, 'manager');
    expect((await s.as(mert.token).members(ACME)).map((each) => [each.name, each.serverRole])).toEqual([
      ['Kaan Arslan', 'owner'],
      ['Mert', 'member'],
      ['Lena', 'admin'],
    ]);
    // Mert manages Acme, and is a member of the server: the owner and Lena stay.
    const kaan = (await s.as(s.owner).me()).id;
    expect(await refusal(s.as(mert.token).removeMember(ACME, kaan))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(mert.token).removeMember(ACME, lena.account.id))).toMatchObject({ status: 403, code: 'not-allowed' });
    // Lena, an admin, takes Mert out; the owner takes Lena out.
    await s.as(lena.token).removeMember(ACME, mert.account.id);
    await s.as(s.owner).removeMember(ACME, lena.account.id);
    expect((await s.as(s.owner).members(ACME)).map((each) => each.name)).toEqual(['Kaan Arslan']);
  });
});

describe('the people on a server', () => {
  it('are listed for the owner and admins, made admins by the owner only, and taken off with their keys', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const lena = await s.invited(OTHER, 'Lena', 'lena@example.com');
    expect((await s.as(s.owner).people()).map((each) => [each.name, each.role, each.spaces])).toEqual([
      ['Kaan Arslan', 'owner', 2],
      ['Lena', 'member', 1],
      ['Mert', 'member', 1],
    ]);
    expect(await refusal(s.as(mert.token).people())).toMatchObject({ status: 403 });

    await s.as(s.owner).setRole(lena.account.id, 'admin');
    expect(await refusal(s.as(lena.token).setRole(mert.account.id, 'admin'))).toMatchObject({ status: 403 });
    expect(await refusal(s.as(lena.token).removePerson((await s.as(s.owner).me()).id))).toMatchObject({ code: 'owner' });

    // An admin reaches members only: no link for the owner's or another admin's password, no taking an admin off.
    const ben = await s.invited(OTHER, 'Ben', 'ben@example.com');
    await s.as(s.owner).setRole(ben.account.id, 'admin');
    expect(await refusal(s.as(lena.token).passwordLink((await s.as(s.owner).me()).id))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(lena.token).passwordLink(ben.account.id))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(lena.token).removePerson(ben.account.id))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect((await s.as(lena.token).passwordLink(mert.account.id)).link).toContain('/join/');

    await s.as(lena.token).removePerson(mert.account.id);
    expect(await refusal(s.as(mert.token).me())).toBeInstanceOf(RemoteSignedOut);
    expect((await s.as(s.owner).members(ACME)).map((each) => each.name)).toEqual(['Kaan Arslan']);
    expect(await refusal(s.as(null).signIn({ email: 'mert@example.com', password: PASSWORD, device: '' }))).toMatchObject({ code: 'no-account' });
  });

  it('see every shared space with who is in it, the owner and admins only, and no one’s personal space', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const lena = await s.invited(OTHER, 'Lena', 'lena@example.com');
    await s.as(mert.token).openSpace('sp-mertmine', 'Mert’s own', true);
    await s.as(s.owner).setRole(lena.account.id, 'admin');
    const shared = [
      { id: ACME, name: 'Acme', people: 2, members: expect.arrayContaining(['person-kaan-01', mert.account.id]) },
      { id: OTHER, name: 'Other', people: 2, members: expect.arrayContaining(['person-kaan-01', lena.account.id]) },
    ];
    expect(await s.as(s.owner).sharedSpaces()).toEqual(shared);
    // An admin sees them all, those they are not in too.
    expect(await s.as(lena.token).sharedSpaces()).toEqual(shared);
    expect(await refusal(s.as(mert.token).sharedSpaces())).toMatchObject({ status: 403, code: 'not-allowed' });
  });

  it('get a link for a new password, which ends their other keys', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    const { link } = await s.as(s.owner).passwordLink(mert.account.id);
    expect(await s.as(null).invitation(codeOf(link))).toMatchObject({ kind: 'reset', email: 'mert@example.com', name: 'Mert' });
    expect(await refusal(s.as(null).setPassword(codeOf(link), { password: 'short', device: '' }))).toMatchObject({ code: 'short-password' });
    const fresh = await s.as(null).setPassword(codeOf(link), { password: 'a new long password', device: 'Phone' });
    expect(fresh.account.id).toBe(mert.account.id);
    expect(await refusal(s.as(mert.token).me())).toBeInstanceOf(RemoteSignedOut);
    expect((await s.as(fresh.token).me()).email).toBe('mert@example.com');
    expect((await s.as(null).signIn({ email: 'mert@example.com', password: 'a new long password', device: '' })).token).toBeTruthy();
    expect(await refusal(s.as(null).setPassword(codeOf(link), { password: 'another long one', device: '' }))).toMatchObject({ code: 'invite-used' });
  });
});

describe('deleting your own account', () => {
  it('takes who they were, their messages, reactions and personal space; what others wrote and the team’s spaces stay', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert Kaya', 'mert@example.com');
    await s.as(mert.token).openSpace('sp-mertmine', 'Personal', true);
    const chat = (token: string) => new ChatClient({ url: URL, token: () => token, fetch: s.fetch });
    const dm = await chat(s.owner).direct([mert.account.id]);
    const theirs = await chat(mert.token).send(dm.id, { id: 'msg-mert-01', body: 'something of mine' });
    const mine = await chat(s.owner).send(dm.id, { id: 'msg-kaan-01', body: 'something of Kaan' });
    await chat(mert.token).react(mine.id, '👍', true);

    await s.as(mert.token).deleteAccount();

    expect(await refusal(s.as(null).signIn({ email: 'mert@example.com', password: PASSWORD, device: 'Phone' }))).toMatchObject({ status: 401 });
    expect(await refusal(s.as(mert.token).me())).toBeInstanceOf(RemoteSignedOut);
    const left = (await chat(s.owner).messages(dm.id)).messages;
    expect(left.find((each) => each.id === theirs.id)).toMatchObject({ body: '', files: [], reactions: [] });
    expect(left.find((each) => each.id === mine.id)).toMatchObject({ body: 'something of Kaan', reactions: [] });
    expect((await s.as(s.owner).people()).map((each) => each.email)).toEqual(['kaan@example.com']);
    expect((await s.as(s.owner).spaces()).map((each) => each.id)).toEqual([ACME, OTHER]);
    const row = s.server.db.prepare('SELECT email, name, password FROM accounts WHERE id = ?').get(mert.account.id);
    expect(row).toEqual({ email: `${mert.account.id}@deleted.invalid`, name: 'Deleted account', password: '' });
    expect(s.server.db.prepare("SELECT COUNT(*) AS n FROM spaces WHERE id = 'sp-mertmine'").get()).toEqual({ n: 0 });
    // The same email can come back, as someone new.
    const back = await s.invited(ACME, 'Mert', 'mert@example.com');
    expect(back.account.id).not.toBe(mert.account.id);
  });

  it('is not the owner’s: the server is theirs', async () => {
    const s = await start();
    expect(await refusal(s.as(s.owner).deleteAccount())).toMatchObject({ status: 409, code: 'owner' });
    expect((await s.as(s.owner).me()).email).toBe('kaan@example.com');
  });
});

describe('a personal space', () => {
  const MINE = 'sp-mertmine';

  it('is opened by anyone with an account, once, and seen by no one else', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert Kaya', 'mert@example.com');
    expect(await s.as(mert.token).openSpace(MINE, 'Personal', true)).toEqual({ id: MINE, name: 'Personal', role: 'manager', people: 1, personal: true });
    expect(await refusal(s.as(mert.token).openSpace('sp-mertmore', 'Personal', true))).toMatchObject({ status: 409, code: 'personal-exists' });
    // A shared space is still the owner's and the admins' to open.
    expect(await refusal(s.as(mert.token).openSpace('sp-mertmore', 'Mine'))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect((await s.as(mert.token).spaces()).map((each) => [each.id, each.personal])).toEqual([[ACME, false], [MINE, true]]);
    // The owner does not see it, cannot reach its files, and does not count it among Mert's spaces.
    expect((await s.as(s.owner).spaces()).map((each) => each.id)).not.toContain(MINE);
    expect(await refusal(s.remote(s.owner, MINE).changes(null))).toBeInstanceOf(RemoteFolderGone);
    expect((await s.as(s.owner).people()).find((each) => each.email === 'mert@example.com')?.spaces).toBe(1);
  });

  it('takes no one in: no invite, and no one made a manager or taken out', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert Kaya', 'mert@example.com');
    await s.as(mert.token).openSpace(MINE, 'Personal', true);
    expect(await refusal(s.as(mert.token).invite(MINE))).toMatchObject({ status: 403, code: 'personal' });
    expect(await refusal(s.as(mert.token).setMemberRole(MINE, mert.account.id, 'member'))).toMatchObject({ status: 403, code: 'personal' });
    expect(await refusal(s.as(mert.token).removeMember(MINE, 'person-kaan-01'))).toMatchObject({ status: 403, code: 'personal' });
    expect((await s.as(mert.token).members(MINE)).map((each) => each.email)).toEqual(['mert@example.com']);
  });

  it('stays when its account is taken off the server, and is there again when they come back', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert Kaya', 'mert@example.com');
    await s.as(mert.token).openSpace(MINE, 'Personal', true);
    await s.remote(mert.token, MINE).write('Inbox/Groceries.md', new Blob(['Milk\n']), null);
    await s.as(s.owner).removePerson(mert.account.id);
    expect(await refusal(s.remote(mert.token, MINE).changes(null))).toBeInstanceOf(RemoteSignedOut);
    const back = await s.invited(OTHER, 'Mert Kaya', 'mert@example.com');
    expect((await s.as(back.token).spaces()).map((each) => [each.id, each.personal])).toEqual([[OTHER, false], [MINE, true]]);
    expect((await s.remote(back.token, MINE).changes(null)).changed.map((each) => each.path)).toContain('Inbox/Groceries.md');
  });
});

describe('a space opened for others', () => {
  const FOR = 'sp-forthem1';

  it('has its opener out of it: not in their list, its files closed to them, its people and link theirs to manage, and Join brings them in', async () => {
    const s = await start();
    const opened = await s.as(s.owner).openSpace(FOR, 'For them', false, false);
    expect(opened).toMatchObject({ id: FOR, people: 0 });
    // Not among the spaces the apps and the agents list.
    expect((await s.as(s.owner).spaces()).map((each) => each.id)).not.toContain(FOR);
    expect((await s.as(s.owner).sharedSpaces()).find((each) => each.id === FOR)).toMatchObject({ people: 0, members: [] });
    expect(await refusal(s.as(s.owner).renameSpace(FOR, 'Mine'))).toMatchObject({ status: 403, code: 'not-member' });

    // Its people, from outside: the link, someone in with it, made its manager.
    const on = await s.as(s.owner).setSpaceLink(FOR, 7);
    const deniz = await s.as(null).accept(codeOf(on.link), { name: 'Deniz', email: 'deniz@example.com', password: PASSWORD, person: 'person-deniz', device: 'Phone' });
    expect((await s.as(s.owner).members(FOR)).map((each) => [each.name, each.role])).toEqual([['Deniz', 'member']]);
    await s.as(s.owner).setMemberRole(FOR, deniz.account.id, 'manager');
    expect((await s.as(deniz.token).spaces()).find((each) => each.id === FOR)).toMatchObject({ role: 'manager', people: 1 });

    // A member of the server neither opens one so nor joins one.
    expect(await refusal(s.as(deniz.token).openSpace('sp-denizzzz', 'Hers', false, false))).toMatchObject({ status: 403, code: 'not-allowed' });
    expect(await refusal(s.as(deniz.token).joinSpace(ACME))).toMatchObject({ status: 403, code: 'not-member' });
    expect(await refusal(s.as(deniz.token).members(ACME))).toMatchObject({ status: 403 });

    expect(await s.as(s.owner).joinSpace(FOR)).toMatchObject({ id: FOR, role: 'manager', people: 2 });
    expect((await s.as(s.owner).spaces()).map((each) => each.id)).toContain(FOR);
  });
});

describe('leaving a space', () => {
  it('takes the person out by their own hand; its last manager stays, unless the owner or an admin', async () => {
    const s = await start();
    const mert = await s.invited(ACME, 'Mert', 'mert@example.com');
    await s.as(mert.token).leaveSpace(ACME);
    expect((await s.as(mert.token).spaces()).map((each) => each.id)).not.toContain(ACME);
    expect(await refusal(s.as(mert.token).leaveSpace(ACME))).toMatchObject({ status: 403, code: 'not-member' });

    // Deniz, a member of the server, is Other's only manager once Kaan has left it: she stays.
    const deniz = await s.invited(OTHER, 'Deniz', 'deniz@example.com');
    await s.as(s.owner).setMemberRole(OTHER, deniz.account.id, 'manager');
    await s.as(s.owner).setMemberRole(OTHER, (await s.as(s.owner).me()).id, 'member');
    expect(await refusal(s.as(deniz.token).leaveSpace(OTHER))).toMatchObject({ status: 409, code: 'last-manager' });

    // The owner leaves Acme as its last manager and manages it still from outside.
    await s.as(s.owner).leaveSpace(ACME);
    expect((await s.as(s.owner).spaces()).map((each) => each.id)).toEqual([OTHER]);
    expect(await s.as(s.owner).members(ACME)).toEqual([]);
    expect((await s.as(s.owner).invite(ACME)).link).toContain('/join/');
  });
});
