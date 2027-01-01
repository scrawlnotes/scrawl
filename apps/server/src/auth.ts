import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { isTimeZone, NOTIFY_CHOICES, type NotifyChoices } from '@scrawlnotes/core';
import { SETUP_MS } from './config';
import { type Db, transaction } from './db';

// Accounts and devices. An account is an email and a password on this server; whoever connects
// to it first, while it has none, becomes its owner. Each device signed in has a key of its own,
// of which only the digest is kept; signing out or being taken off the server ends it. See
// design/server.md, section 6.

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const MIN_PASSWORD = 8;
const MAX_PICTURE = 256 * 1024;

/** An image's type by its first bytes: WebP, PNG or JPEG; null for anything else. */
function pictureType(data: Uint8Array): string | null {
  const at = (offset: number, ...bytes: number[]) => bytes.every((byte, i) => data[offset + i] === byte);
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  return null;
}

export type Role = 'owner' | 'admin' | 'member';

export interface Account {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** An account as the server's page lists it: how many of its spaces the person is in, and when one of their devices was last seen. */
export interface AccountInfo extends Account {
  spaces: number;
  seen: number | null;
}

/** What a request that asks for something it cannot have is told: the code says what, for the app to say it in its words. */
export class Refused extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 413 | 422 | 426 | 429 | 503,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'Refused';
  }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function passwordMatches(stored: string, password: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const given = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem });
  return timingSafeEqual(expected, given);
}

export const digestOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** What someone is told of: what they turned off is off, the rest on. */
export function notifyOf(db: Db, id: string): NotifyChoices {
  const row = db.prepare('SELECT notify FROM accounts WHERE id = ?').get(id) as { notify: string | null } | undefined;
  let kept: Partial<Record<string, unknown>> = {};
  try {
    kept = JSON.parse(row?.notify ?? '{}') ?? {};
  } catch {
    // Unreadable: all on, as at first.
  }
  return Object.fromEntries(NOTIFY_CHOICES.map((name) => [name, kept[name] !== false])) as unknown as NotifyChoices;
}

const cleanEmail = (email: unknown) => (typeof email === 'string' ? email.trim() : '');
const cleanName = (name: unknown) => (typeof name === 'string' ? name.trim().slice(0, 200) : '');

function checkEmail(email: string) {
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Refused(400, 'bad-email', 'An email is needed');
}

function checkPassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) throw new Refused(400, 'short-password', `The password needs at least ${MIN_PASSWORD} characters`);
}

function checkSignUp(email: string, password: unknown): asserts password is string {
  checkEmail(email);
  checkPassword(password);
}

/** Five tries a minute for an email from one address; the sixth waits. */
export class Tries {
  private readonly seen = new Map<string, number[]>();

  constructor(private readonly now: () => number = Date.now) {}

  take(key: string) {
    const since = this.now() - 60_000;
    const tries = (this.seen.get(key) ?? []).filter((at) => at > since);
    if (tries.length >= 5) throw new Refused(429, 'too-many', 'Too many tries; wait a minute');
    tries.push(this.now());
    this.seen.set(key, tries);
  }
}

export class Accounts {
  readonly tries: Tries;

  constructor(
    private readonly db: Db,
    private readonly options: { ownerEmail: string | null; startedAt: number },
    private readonly now: () => number = Date.now,
  ) {
    this.tries = new Tries(now);
  }

  isNew(): boolean {
    return !this.db.prepare('SELECT 1 FROM accounts LIMIT 1').get();
  }

  /** A new server can be set up for an hour after it started; restarting it opens that hour again. */
  setupOpen(): boolean {
    return this.isNew() && this.now() - this.options.startedAt < SETUP_MS;
  }

  /** The first account, the owner's, with this device's key. */
  async setUp(input: { name?: unknown; email?: unknown; password?: unknown; person?: unknown; device?: unknown }): Promise<{ token: string; account: Account }> {
    const email = cleanEmail(input.email);
    checkSignUp(email, input.password);
    if (!this.isNew()) throw new Refused(409, 'set-up', 'This server is set up already');
    if (!this.setupOpen()) throw new Refused(410, 'setup-closed', 'The time to set up this server ran out; restart it, then connect again');
    if (this.options.ownerEmail && this.options.ownerEmail.toLowerCase() !== email.toLowerCase()) throw new Refused(403, 'not-owner', 'This server is set up by another email');
    const password = await hashPassword(input.password);
    const account: Account = { id: personId(input.person), email, name: cleanName(input.name), role: 'owner' };
    return transaction(this.db, () => {
      // Two who connect at once: the one whose transaction comes second finds the owner there.
      if (!this.isNew()) throw new Refused(409, 'set-up', 'This server is set up already');
      this.db.prepare('INSERT INTO accounts (id, email, name, password, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(account.id, email, account.name, password, 'owner', this.now());
      return { token: this.newDevice(account.id, input.device), account };
    });
  }

  /** Signs in on a device: a key of its own. */
  async signIn(input: { email?: unknown; password?: unknown; device?: unknown }, from: string): Promise<{ token: string; account: Account }> {
    const account = await this.verifyPassword(input, from);
    return { token: this.newDevice(account.id, input.device), account };
  }

  /** The account an email and a password belong to, with no key given: for a sign-in that is not a device's, as an agent's. */
  async verifyPassword(input: { email?: unknown; password?: unknown }, from: string): Promise<Account> {
    const email = cleanEmail(input.email);
    this.tries.take(`${email.toLowerCase()} ${from}`);
    const row = this.db.prepare('SELECT * FROM accounts WHERE email = ? AND disabled_at IS NULL').get(email) as (Account & { password: string }) | undefined;
    if (!row) throw new Refused(401, 'no-account', 'No account with this email on this server');
    if (typeof input.password !== 'string' || !(await passwordMatches(row.password, input.password))) throw new Refused(401, 'wrong-password', 'The password is not right');
    return { id: row.id, email: row.email, name: row.name, role: row.role };
  }

  /** The account and device a key belongs to, or null. */
  byToken(token: string): { account: Account; device: string } | null {
    const row = this.db
      .prepare(
        `SELECT a.id, a.email, a.name, a.role, d.id AS device, d.seen_at FROM devices d JOIN accounts a ON a.id = d.account_id
         WHERE d.token_hash = ? AND d.revoked_at IS NULL AND a.disabled_at IS NULL`,
      )
      .get(digestOf(token)) as (Account & { device: string; seen_at: number }) | undefined;
    if (!row) return null;
    // When a device was last seen, to the minute; not written on every request.
    if (this.now() - row.seen_at > 60_000) this.db.prepare('UPDATE devices SET seen_at = ? WHERE id = ?').run(this.now(), row.device);
    return { account: { id: row.id, email: row.email, name: row.name, role: row.role }, device: row.device };
  }

  signOut(device: string) {
    this.db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ?').run(this.now(), device);
  }

  /** Everyone with an account here, for the owner and the admins. */
  list(by: Account): AccountInfo[] {
    if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins see the people on this server');
    return this.db
      .prepare(
        `SELECT a.id, a.email, a.name, a.role,
           (SELECT COUNT(*) FROM members m JOIN spaces s ON s.id = m.space_id WHERE m.account_id = a.id AND s.personal_of IS NULL) AS spaces,
           (SELECT MAX(d.seen_at) FROM devices d WHERE d.account_id = a.id) AS seen
         FROM accounts a WHERE a.disabled_at IS NULL
         ORDER BY CASE a.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, a.name COLLATE NOCASE, a.email COLLATE NOCASE`,
      )
      .all() as unknown as AccountInfo[];
  }

  /** An account there now, or a refusal. */
  get(id: string): Account {
    const row = this.db.prepare('SELECT id, email, name, role FROM accounts WHERE id = ? AND disabled_at IS NULL').get(id) as Account | undefined;
    if (!row) throw new Refused(404, 'no-account', 'No such account on this server');
    return row;
  }

  /** The person's name, as their Profile has it now: Chat, the spaces' members and notifications say it from here. */
  setName(id: string, given: unknown): Account {
    const name = cleanName(given);
    if (!name) throw new Refused(400, 'bad-name', 'A name has at least one character');
    const account = this.get(id);
    this.db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(name, id);
    return { ...account, name };
  }

  /** The email the person signs in with from now on, as they changed it in Profile; the password and their devices' keys stay. */
  setEmail(id: string, given: unknown): Account {
    const email = cleanEmail(given);
    checkEmail(email);
    const account = this.get(id);
    // One of someone taken off the server too: they come back with it.
    if (this.db.prepare('SELECT 1 FROM accounts WHERE email = ? AND id <> ?').get(email, id)) throw new Refused(409, 'email-taken', 'Another account on this server has this email');
    this.db.prepare('UPDATE accounts SET email = ? WHERE id = ?').run(email, id);
    return { ...account, email };
  }

  /** Keeps the person's time zone, as the app tells it: `Europe/Istanbul`. */
  setTimeZone(id: string, zone: unknown): Account & { timeZone: string } {
    if (!isTimeZone(zone)) throw new Refused(400, 'bad-time-zone', 'A time zone is a name such as Europe/Istanbul');
    const account = this.get(id);
    this.db.prepare('UPDATE accounts SET time_zone = ? WHERE id = ?').run(zone, id);
    return { ...account, timeZone: zone };
  }

  /**
   * The person's picture, as their Profile sets it: a WebP, PNG or JPEG of 256 KB at most, known
   * by what it starts with; its SHA-256 is the version the apps compare.
   */
  setPicture(id: string, data: Uint8Array): { picture: string } {
    this.get(id);
    if (data.byteLength > MAX_PICTURE) throw new Refused(413, 'too-large', `A picture is ${MAX_PICTURE / 1024} KB at most`);
    const type = pictureType(data);
    if (!type) throw new Refused(400, 'not-a-picture', 'A picture is a WebP, PNG or JPEG image');
    const hash = createHash('sha256').update(data).digest('hex');
    this.db
      .prepare('INSERT INTO account_pictures (account_id, hash, type, data, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (account_id) DO UPDATE SET hash = excluded.hash, type = excluded.type, data = excluded.data, at = excluded.at')
      .run(id, hash, type, data, this.now());
    return { picture: hash };
  }

  removePicture(id: string) {
    this.db.prepare('DELETE FROM account_pictures WHERE account_id = ?').run(id);
  }

  /** The version of someone's picture; null without one. */
  pictureOf(id: string): string | null {
    return (this.db.prepare('SELECT hash FROM account_pictures WHERE account_id = ?').get(id) as { hash: string } | undefined)?.hash ?? null;
  }

  /**
   * Someone's picture, for whoever shares a space or a conversation with them, and for
   * themselves; anyone else, as for one without a picture, is told there is none.
   */
  picture(viewer: string, id: string): { hash: string; type: string; data: Uint8Array } {
    const sees =
      viewer === id ||
      !!this.db.prepare('SELECT 1 FROM members a JOIN members b ON b.space_id = a.space_id WHERE a.account_id = ? AND b.account_id = ?').get(viewer, id) ||
      !!this.db.prepare('SELECT 1 FROM chat_members a JOIN chat_members b ON b.chat_id = a.chat_id WHERE a.account_id = ? AND b.account_id = ?').get(viewer, id);
    const row = sees ? (this.db.prepare('SELECT hash, type, data FROM account_pictures WHERE account_id = ?').get(id) as { hash: string; type: string; data: Uint8Array } | undefined) : undefined;
    if (!row) throw new Refused(404, 'no-picture', 'No picture');
    return row;
  }

  /** The person's time zone, when the app told it; null before. */
  timeZoneOf(id: string): string | null {
    const row = this.db.prepare('SELECT time_zone FROM accounts WHERE id = ?').get(id) as { time_zone: string | null } | undefined;
    return row?.time_zone ?? null;
  }

  /** What the person is told of, as Settings › Notifications sets it (design/notifications.md 7). */
  notifyOf(id: string): NotifyChoices {
    return notifyOf(this.db, id);
  }

  /** Turns some of the person's notifications on or off; those not given stay as they were. */
  setNotify(id: string, given: unknown): NotifyChoices {
    const entries = given && typeof given === 'object' ? Object.entries(given) : [];
    if (!entries.length || entries.some(([name, on]) => !(NOTIFY_CHOICES as readonly string[]).includes(name) || typeof on !== 'boolean')) {
      throw new Refused(400, 'bad-notify', `Notifications are ${NOTIFY_CHOICES.join(', ')}, each true or false`);
    }
    this.get(id);
    const choices = { ...this.notifyOf(id), ...Object.fromEntries(entries) } as NotifyChoices;
    this.db.prepare('UPDATE accounts SET notify = ? WHERE id = ?').run(JSON.stringify(choices), id);
    return choices;
  }

  /** Makes someone an admin or a member again; only the owner does, and the owner stays the owner. */
  setRole(by: Account, id: string, role: unknown): Account {
    if (by.role !== 'owner') throw new Refused(403, 'not-allowed', 'Only the owner changes who is an admin');
    if (role !== 'admin' && role !== 'member') throw new Refused(400, 'bad-role', 'An account is an admin or a member');
    const account = this.get(id);
    if (account.role === 'owner') throw new Refused(409, 'owner', 'The owner stays the owner');
    this.db.prepare('UPDATE accounts SET role = ? WHERE id = ?').run(role, id);
    return { ...account, role };
  }

  /**
   * Takes someone off the server: out of every shared space, every key of theirs ended. What they
   * did stays in the spaces. Their personal space stays theirs: no one reaches it with their keys
   * ended, and once they come back with an invite, it is there again. The owner is never taken
   * off, nor does anyone take themselves off.
   */
  remove(by: Account, id: string): Account {
    if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins take people off this server');
    const account = this.get(id);
    if (account.role === 'owner') throw new Refused(409, 'owner', 'The owner stays on the server');
    if (account.id === by.id) throw new Refused(409, 'yourself', 'You cannot take yourself off the server');
    if (by.role === 'admin' && account.role === 'admin') throw new Refused(403, 'not-allowed', 'Only the owner takes an admin off the server');
    transaction(this.db, () => {
      this.db.prepare('UPDATE accounts SET disabled_at = ? WHERE id = ?').run(this.now(), id);
      this.db.prepare('DELETE FROM members WHERE account_id = ? AND space_id NOT IN (SELECT id FROM spaces WHERE personal_of = ?)').run(id, id);
      this.db.prepare("DELETE FROM access_grants WHERE kind = 'person' AND id = ?").run(id);
      this.db.prepare('UPDATE devices SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').run(this.now(), id);
    });
    return account;
  }

  /**
   * Deletes an account at its own asking (design/mobile.md 2.8), in the caller's transaction: its
   * email, name, password and picture go and only its id stays, for what the team's files and
   * history still name; its devices and agents' keys end, it leaves every space. Its email can join
   * again as someone new. The owner stays: the server is theirs.
   */
  erase(account: Account) {
    if (account.role === 'owner') throw new Refused(409, 'owner', 'The owner’s account stays while the server runs');
    const now = this.now();
    const id = account.id;
    this.db.prepare("UPDATE accounts SET email = ?, name = 'Deleted account', password = '', role = 'member', disabled_at = ? WHERE id = ?").run(`${id}@deleted.invalid`, now, id);
    this.db.prepare('DELETE FROM agents WHERE device_id IN (SELECT id FROM devices WHERE account_id = ?)').run(id);
    this.db.prepare("UPDATE devices SET revoked_at = COALESCE(revoked_at, ?), name = '' WHERE account_id = ?").run(now, id);
    this.db.prepare('DELETE FROM event_subscriptions WHERE agent_id IN (SELECT id FROM agent_identities WHERE account_id = ?)').run(id);
    this.db.prepare('UPDATE agent_identities SET wake_url = NULL, wake_headers = NULL WHERE account_id = ?').run(id);
    for (const table of ['members', 'hidden', 'push_subscriptions', 'account_pictures', 'digests', 'oauth_codes', 'invites', 'meeting_invites', 'password_requests']) {
      this.db.prepare(`DELETE FROM ${table} WHERE account_id = ?`).run(id);
    }
    this.db.prepare("DELETE FROM access_grants WHERE kind = 'person' AND id = ?").run(id);
  }

  /**
   * Who an invite brings in: the account with that email, its password checked, or a new member
   * with the person's id. One taken off the server before comes back with the password given now.
   * `known` when the person says they have an account here: none is made then.
   */
  async joining(input: { name?: unknown; email?: unknown; password?: unknown; person?: unknown; known?: unknown }, from: string): Promise<Account> {
    const email = cleanEmail(input.email);
    checkSignUp(email, input.password);
    this.tries.take(`${email.toLowerCase()} ${from}`);
    const row = this.db.prepare('SELECT * FROM accounts WHERE email = ?').get(email) as (Account & { password: string; disabled_at: number | null }) | undefined;
    if (row && row.disabled_at === null) {
      if (!(await passwordMatches(row.password, input.password))) throw new Refused(401, 'wrong-password', 'This email has an account on this server; its password is not right');
      return { id: row.id, email: row.email, name: row.name, role: row.role };
    }
    if (input.known === true) throw new Refused(401, 'no-account', 'No account with this email on this server');
    const password = await hashPassword(input.password);
    const name = cleanName(input.name);
    if (row) {
      this.db.prepare("UPDATE accounts SET disabled_at = NULL, password = ?, name = ?, role = 'member' WHERE id = ?").run(password, name || row.name, row.id);
      return { id: row.id, email: row.email, name: name || row.name, role: 'member' };
    }
    // The person's id, unless an account has it already.
    let id = personId(input.person);
    if (this.db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(id)) id = randomUUID();
    this.db.prepare('INSERT INTO accounts (id, email, name, password, role, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, email, name, password, 'member', this.now());
    return { id, email, name, role: 'member' };
  }

  /**
   * The person's own new password, the current one given: this device's key stays, and the others'
   * and the agents' too unless `others`. Refused with 403, as 401 would say this device is signed out.
   */
  async changePassword(id: string, device: string, input: { current?: unknown; password?: unknown; others?: unknown }): Promise<void> {
    this.tries.take(`password ${id}`);
    checkPassword(input.password);
    const row = this.db.prepare('SELECT password FROM accounts WHERE id = ? AND disabled_at IS NULL').get(id) as { password: string } | undefined;
    if (!row || typeof input.current !== 'string' || !(await passwordMatches(row.password, input.current))) throw new Refused(403, 'wrong-password', 'The current password is not right');
    const hashed = await hashPassword(input.password);
    transaction(this.db, () => {
      this.db.prepare('UPDATE accounts SET password = ? WHERE id = ?').run(hashed, id);
      if (input.others === true) this.db.prepare('UPDATE devices SET revoked_at = ? WHERE account_id = ? AND id <> ? AND revoked_at IS NULL').run(this.now(), id, device);
    });
  }

  /** A new password, from a link the owner or an admin gave: every key of the account ends, but this device's new one. */
  async setPassword(id: string, password: unknown): Promise<void> {
    checkPassword(password);
    const hashed = await hashPassword(password);
    transaction(this.db, () => {
      this.db.prepare('UPDATE accounts SET password = ? WHERE id = ?').run(hashed, id);
      this.db.prepare('UPDATE devices SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL').run(this.now(), id);
    });
  }

  /** A new key for one of the account's devices. */
  newDevice(account: string, name: unknown): string {
    const token = randomBytes(32).toString('base64url');
    this.db
      .prepare('INSERT INTO devices (id, account_id, name, token_hash, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), account, cleanName(name), digestOf(token), this.now(), this.now());
    return token;
  }
}

/** The person's id from their `me.json`, which an account keeps so that tasks given to them stay theirs. */
function personId(person: unknown): string {
  return typeof person === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(person) ? person : randomUUID();
}
