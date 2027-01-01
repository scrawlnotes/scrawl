import { randomBytes } from 'node:crypto';
import { type Account, type Accounts, digestOf, Refused } from './auth';
import { type Db, transaction } from './db';
import type { SpaceInfo, Spaces } from './spaces';

// Links: a space's invite link, turned on and off by its managers, and a link for a new password,
// made by the owner or an admin. The invite link is one for everyone it is sent to, for 1, 7 or 30
// days or with no end; once its time is over it is off, and turned on again it is a new link. Reset
// ends it and puts a new one in its place. A password link works once, for a day, and only the
// digest of its code is kept; the invite link's code is kept too, for its managers to see it again.
// An invite for one person, from apps before the invite link, still works once, for a week. The
// server sends no mail: a link goes by hand. See design/server.md, section 6.

const WEEK = 7 * 24 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
/** How many days a space's invite link works: these, or no end (null). */
const LINK_DAYS = [1, 7, 30];

/** A space's invite link while it is on: how many days it was set to work, none for no end, and until when. */
export interface SpaceLink {
  link: string;
  days: number | null;
  expires: number | null;
}

/** What a link is, for the app to say before it is used. */
export type Invitation =
  | { kind: 'space'; space: { id: string; name: string }; by: string; expires: number | null }
  | { kind: 'reset'; email: string; name: string; expires: number };

interface Row {
  code_hash: string;
  kind: 'space' | 'reset';
  space_id: string | null;
  account_id: string | null;
  created_by: string;
  expires_at: number | null;
  used_at: number | null;
  /** A space's invite link's own code; null for a link that works once. */
  code: string | null;
  days: number | null;
  ended_at: number | null;
}

/** Someone who forgot their password and asked for a link. */
export interface PasswordRequest {
  id: string;
  email: string;
  name: string;
  at: number;
}

/** Whether this person may give someone a link for a new password: an admin's would let them in as the owner or another admin. */
const mayReset = (by: Account, target: Account) => by.role === 'owner' || (by.role === 'admin' && (target.role === 'member' || target.id === by.id));

export class Invites {
  constructor(
    private readonly db: Db,
    private readonly accounts: Accounts,
    private readonly spaces: Spaces,
    private readonly url: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** An invite into a space, for one person: what apps before the invite link ask for. */
  invite(space: string, by: Account): { link: string; expires: number } {
    this.spaces.checkManager(space, by);
    return this.make('space', { space, by: by.id, ms: WEEK });
  }

  /** The space's invite link, for its managers; null while it is off. */
  spaceLink(space: string, by: Account): SpaceLink | null {
    this.spaces.checkManager(space, by);
    const row = this.current(space);
    return row && this.shown(row);
  }

  /** Turns the space's invite link on for so many days, or sets how long the one on works: from now, the link the same. */
  setSpaceLink(space: string, input: { days?: unknown }, by: Account): SpaceLink {
    this.spaces.checkManager(space, by);
    const days = input.days === null ? null : LINK_DAYS.find((each) => each === input.days);
    if (days === undefined) throw new Refused(400, 'bad-days', 'An invite link works for 1, 7 or 30 days, or with no end');
    const expires = days === null ? null : this.now() + days * DAY;
    const row = this.current(space);
    if (!row) return this.newLink(space, by.id, days);
    this.db.prepare('UPDATE invites SET days = ?, expires_at = ? WHERE code_hash = ?').run(days, expires, row.code_hash);
    return this.shown({ ...row, days, expires_at: expires });
  }

  /** Ends the space's invite link and puts a new one in its place, for as many days, from now. */
  resetSpaceLink(space: string, by: Account): SpaceLink {
    this.spaces.checkManager(space, by);
    return transaction(this.db, () => {
      const row = this.current(space);
      if (!row) throw new Refused(409, 'link-off', 'The invite link is off');
      this.end(space);
      return this.newLink(space, by.id, row.days);
    });
  }

  /** Turns the space's invite link off: it no longer works, and turned on again it is a new one. */
  endSpaceLink(space: string, by: Account) {
    this.spaces.checkManager(space, by);
    this.end(space);
  }

  /** A link for a new password, for someone with an account here. */
  reset(account: string, by: Account): { link: string; expires: number } {
    if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins give a link for a new password');
    if (!mayReset(by, this.accounts.get(account))) throw new Refused(403, 'not-allowed', 'Only the owner gives a link for an admin’s or the owner’s new password');
    return this.make('reset', { account, by: by.id, ms: DAY });
  }

  /**
   * Someone who forgot their password asks for a link: those who may give them one are told. The
   * answer is the same whether the email has an account here or not; asked again within a day,
   * no one is told again.
   */
  askPassword(email: unknown, from: string) {
    this.accounts.tries.take(`password ${from}`);
    const target = this.db.prepare('SELECT id, email, name, role FROM accounts WHERE email = ? AND disabled_at IS NULL').get(typeof email === 'string' ? email.trim() : '') as Account | undefined;
    if (!target) return;
    const before = this.db.prepare('SELECT at FROM password_requests WHERE account_id = ?').get(target.id) as { at: number } | undefined;
    if (before && before.at > this.now() - DAY) return;
    this.db.prepare('INSERT INTO password_requests (account_id, at) VALUES (?, ?) ON CONFLICT (account_id) DO UPDATE SET at = excluded.at').run(target.id, this.now());
    const handlers = this.db.prepare("SELECT id, email, name, role FROM accounts WHERE role IN ('owner', 'admin') AND disabled_at IS NULL AND id <> ?").all(target.id) as unknown as Account[];
    for (const each of handlers) if (mayReset(each, target)) this.onAsked?.(each.id, target);
  }

  /** Tells someone who gives links for a new password that one is asked for: the notifications' part. */
  onAsked: ((account: string, target: Account) => void) | null = null;

  /** Who asked for a new password and this person may give a link to, the latest first. */
  passwordRequests(by: Account): PasswordRequest[] {
    if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins see who asked for a new password');
    const rows = this.db.prepare('SELECT a.id, a.email, a.name, a.role, r.at FROM password_requests r JOIN accounts a ON a.id = r.account_id WHERE a.disabled_at IS NULL ORDER BY r.at DESC').all() as unknown as (Account & { at: number })[];
    return rows.filter((row) => mayReset(by, row)).map(({ id, email, name, at }) => ({ id, email, name, at }));
  }

  /** Takes a request off the list, no link given or one sent. */
  dismissPasswordRequest(account: string, by: Account) {
    if (!this.passwordRequests(by).some((each) => each.id === account)) throw new Refused(404, 'no-request', 'No such request');
    this.db.prepare('DELETE FROM password_requests WHERE account_id = ?').run(account);
  }

  /** What a link is; a refusal when it is not one, was used, or ran out. */
  look(code: string): Invitation {
    const row = this.row(code);
    if (row.kind === 'space') {
      const space = this.db.prepare('SELECT id, name FROM spaces WHERE id = ?').get(row.space_id) as { id: string; name: string } | undefined;
      if (!space) throw new Refused(404, 'no-invite', 'This link leads nowhere on this server');
      const by = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(row.created_by) as { name: string; email: string } | undefined;
      return { kind: 'space', space, by: by?.name || by?.email || '', expires: row.expires_at };
    }
    const account = this.accounts.get(row.account_id!);
    return { kind: 'reset', email: account.email, name: account.name, expires: row.expires_at! };
  }

  /** Joins a space with an invite: the account with that email, its password checked, or a new member. */
  async accept(code: string, input: { name?: unknown; email?: unknown; password?: unknown; person?: unknown; device?: unknown; known?: unknown }, from: string): Promise<{ token: string; account: Account; space: SpaceInfo }> {
    const row = this.row(code);
    if (row.kind !== 'space' || !row.space_id) throw new Refused(400, 'not-invite', 'This link is not an invite into a space');
    const account = await this.accounts.joining(input, from);
    const space = row.space_id;
    return transaction(this.db, () => {
      // Turned off meanwhile, or, for a link that works once, used by someone else.
      this.row(code);
      this.spaces.add(space, account.id, row.created_by);
      if (row.code === null) this.db.prepare('UPDATE invites SET used_at = ? WHERE code_hash = ?').run(this.now(), digestOf(code));
      return { token: this.accounts.newDevice(account.id, input.device), account, space: this.spaces.info(space, account.id) };
    });
  }

  /** Sets a new password with a link: the account's other keys end, and this device gets a new one. */
  async setPassword(code: string, input: { password?: unknown; device?: unknown }): Promise<{ token: string; account: Account }> {
    const row = this.row(code);
    if (row.kind !== 'reset' || !row.account_id) throw new Refused(400, 'not-reset', 'This link is not for a new password');
    const account = this.accounts.get(row.account_id);
    await this.accounts.setPassword(account.id, input.password);
    this.db.prepare('UPDATE invites SET used_at = ? WHERE code_hash = ?').run(this.now(), digestOf(code));
    this.db.prepare('DELETE FROM password_requests WHERE account_id = ?').run(account.id);
    return { token: this.accounts.newDevice(account.id, input.device), account };
  }

  private make(kind: 'space' | 'reset', { space, account, by, ms }: { space?: string; account?: string; by: string; ms: number }) {
    const code = randomBytes(18).toString('base64url');
    const expires = this.now() + ms;
    this.db
      .prepare('INSERT INTO invites (code_hash, kind, space_id, account_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(digestOf(code), kind, space ?? null, account ?? null, by, this.now(), expires);
    return { link: `${this.url}/join/${code}`, expires };
  }

  private row(code: string): Row {
    const row = this.db.prepare('SELECT * FROM invites WHERE code_hash = ?').get(digestOf(code)) as Row | undefined;
    if (!row) throw new Refused(404, 'no-invite', 'This link leads nowhere on this server');
    if (row.used_at !== null) throw new Refused(410, 'invite-used', 'This link was used already');
    if (row.ended_at !== null) throw new Refused(410, 'invite-ended', 'This link was turned off');
    if (row.expires_at !== null && row.expires_at < this.now()) throw new Refused(410, 'invite-expired', 'This link ran out');
    return row;
  }

  /** The space's invite link while it is on: not turned off and not run out. */
  private current(space: string): Row | null {
    const row = this.db
      .prepare('SELECT * FROM invites WHERE space_id = ? AND code IS NOT NULL AND ended_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC LIMIT 1')
      .get(space, this.now()) as Row | undefined;
    return row ?? null;
  }

  private newLink(space: string, by: string, days: number | null): SpaceLink {
    const code = randomBytes(18).toString('base64url');
    const expires = days === null ? null : this.now() + days * DAY;
    this.db
      .prepare("INSERT INTO invites (code_hash, kind, space_id, created_by, created_at, expires_at, code, days) VALUES (?, 'space', ?, ?, ?, ?, ?, ?)")
      .run(digestOf(code), space, by, this.now(), expires, code, days);
    return { link: `${this.url}/join/${code}`, days, expires };
  }

  private end(space: string) {
    this.db.prepare('UPDATE invites SET ended_at = ? WHERE space_id = ? AND code IS NOT NULL AND ended_at IS NULL').run(this.now(), space);
  }

  private shown(row: Row): SpaceLink {
    return { link: `${this.url}/join/${row.code}`, days: row.days, expires: row.expires_at };
  }
}
