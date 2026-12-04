import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readableText } from '@scrawlnotes/core';
import { type Account, Refused } from './auth';
import { type Calls, type CallState, GUEST } from './calls';
import type { Chats, Message } from './chat';
import type { Db } from './db';

// Guests (design/calls.md 3.6, 8.5, 8.9, 8.11): someone without an account opens a meeting's link,
// writes their name and, when it has one, its password, and knocks. Whoever of the team is in the
// meeting's call lets them in or not; no answer in five minutes is a no. A guest let in gets
// LiveKit's token for that call alone, and the meeting's chat while it goes on, by their page's
// socket and their key; nothing else of the server opens to them.

/** What a meeting's link shows before anyone knocks. */
export interface MeetingDoor {
  id: string;
  name: string;
  /** Who opened it, by name. */
  by: string;
  /** When it is, on its opener's clock: "every weekday at 10:00 (GMT+3)"; nothing for a link for later. */
  when: string;
  /** Whether a guest types its password. */
  password: boolean;
  /** Whether someone of the team is in it now, to let a guest in. */
  team: boolean;
}

/** A message of the meeting's chat as a guest's page shows it. */
export interface GuestMessage {
  id: string;
  seq: number;
  /** Who wrote it: a name, a guest's with "(guest)". */
  name: string;
  /** Whether this guest wrote it. */
  mine: boolean;
  /** Its words as they read, without Markdown's marks: the guest page shows them as text. */
  body: string;
  /** The names of its files, which a guest does not open. */
  files: string[];
  at: number;
  deleted: boolean;
}

/** What a guest's page hears on its socket. */
export type GuestEvent =
  | { type: 'waiting'; team: boolean }
  | { type: 'admitted'; token: string; url: string; startedAt: number }
  | { type: 'denied' }
  | { type: 'ended' }
  | { type: 'gone' }
  | { type: 'message'; message: GuestMessage };

export interface GuestSocket {
  send(text: string): void;
  close(): void;
}

interface GuestRow {
  id: string;
  meeting_id: string;
  name: string;
  token_hash: string;
  asked_at: number;
  admitted_by: string | null;
  admitted_at: number | null;
  denied_at: number | null;
  left_at: number | null;
}

interface DoorRow {
  id: string;
  code: string;
  name: string;
  created_by: string;
  starts_at: number | null;
  repeat: 'weekdays' | 'weekly' | null;
  tz: string;
  password: string | null;
  chat_id: string;
  deleted_at: number | null;
}

/** How long a guest waits at the door before it is a no (design/calls.md 3.6). */
export const WAIT_MS = 5 * 60_000;
/** A page gone for this long while it waits has left the door: a reload comes back within it. */
const AWAY_MS = 20_000;
const TRY_WINDOW_MS = 60_000;
/** Knocks and passwords from one address a minute (design/calls.md 8.11). */
const TRY_MAX = 5;
/** Guests waiting at one meeting's door at once. */
const DOOR_MAX = 10;
const SAY_MAX = 30;
const MAX_NAME = 60;
const MAX_BODY = 4000;

const hash = (text: string) => createHash('sha256').update(text).digest();
const hex = (text: string) => hash(text).toString('hex');
/** Whether two words are the same, taking as long whatever they are. */
const same = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));

export class Guests {
  /** Each guest's pages open now. */
  private readonly sockets = new Map<string, Set<GuestSocket>>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly tries = new Map<string, number[]>();
  private readonly said = new Map<string, number[]>();

  constructor(
    private readonly db: Db,
    private readonly chats: Chats,
    private readonly calls: Calls,
    private readonly now: () => number = Date.now,
    private readonly later: (run: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout,
  ) {
    calls.onChanged = (call) => this.callChanged(call);
    chats.onMeetingMessage = (chat, message) => this.heard(chat, message);
  }

  /** A meeting by its link's code, for its page and a guest's (design/calls.md 8.9). */
  look(code: string): MeetingDoor {
    const meeting = this.door(code);
    const by = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(meeting.created_by) as { name: string; email: string } | undefined;
    return { id: meeting.id, name: meeting.name, by: by ? by.name || by.email : 'Someone', when: whenOf(meeting), password: meeting.password !== null, team: this.calls.teamIn(meeting.chat_id).length > 0 };
  }

  /**
   * A guest knocks: their name, the password where it asks one. They get their key, which their
   * page keeps for the tab; whoever of the team is in the call hears them at the door.
   */
  ask(code: string, input: { name?: unknown; password?: unknown }, address: string): { guest: string; token: string } {
    this.takeTurn(this.tries, address, TRY_MAX, 'Too many tries; wait a minute');
    const meeting = this.door(code);
    const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '';
    if (!name) throw new Refused(400, 'no-name', 'A guest says their name');
    if (meeting.password !== null && !(typeof input.password === 'string' && same(input.password.trim(), meeting.password))) throw new Refused(401, 'wrong-password', 'Wrong password');
    const waiting = (this.db.prepare('SELECT COUNT(*) AS n FROM guests WHERE meeting_id = ? AND admitted_at IS NULL AND denied_at IS NULL AND left_at IS NULL').get(meeting.id) as { n: number }).n;
    if (waiting >= DOOR_MAX) throw new Refused(429, 'door-full', 'Too many are waiting to join; try again in a few minutes');
    const id = `gu-${randomBytes(10).toString('hex')}`;
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('INSERT INTO guests (id, meeting_id, name, token_hash, asked_at) VALUES (?, ?, ?, ?, ?)').run(id, meeting.id, name, hex(token), this.now());
    const timer = this.later(() => this.timeUp(id), WAIT_MS);
    (timer as { unref?: () => void }).unref?.();
    this.timers.set(id, timer);
    this.calls.changedIn(meeting.chat_id);
    return { guest: id, token };
  }

  /** A guest's page connects with their key: it hears where they stand, and from then on what changes. Null for a key that is not theirs. */
  hello(code: string, token: string, socket: GuestSocket): string | null {
    const guest = this.byToken(code, token);
    if (!guest) return null;
    const open = this.sockets.get(guest.id) ?? new Set();
    open.add(socket);
    this.sockets.set(guest.id, open);
    socket.send(JSON.stringify(this.standing(guest)));
    return guest.id;
  }

  /** A guest's page went: one still at the door whose page does not come back has left it. */
  bye(guest: string, socket: GuestSocket) {
    const open = this.sockets.get(guest);
    open?.delete(socket);
    if (open?.size) return;
    this.sockets.delete(guest);
    const away = this.later(() => !this.sockets.has(guest) && this.leave(guest), AWAY_MS);
    (away as { unref?: () => void }).unref?.();
  }

  /** A guest no longer waits: Cancel on their page. */
  leave(guest: string) {
    const row = this.row(guest);
    if (!row || !isWaiting(row)) return;
    this.db.prepare('UPDATE guests SET left_at = ? WHERE id = ?').run(this.now(), guest);
    this.stopTimer(guest);
    this.changedFor(row);
  }

  /** Someone of the team in the meeting's call lets a guest in: their page gets the call's token. */
  admit(by: Account, guest: string) {
    const { row, meeting } = this.answering(by, guest);
    const joined = this.calls.guestJoin(meeting.chat_id, { id: row.id, name: row.name });
    this.db.prepare('UPDATE guests SET admitted_by = ?, admitted_at = ? WHERE id = ?').run(by.id, this.now(), guest);
    this.stopTimer(guest);
    this.send(guest, { type: 'admitted', token: joined.token, url: joined.url, startedAt: joined.call.startedAt });
    this.calls.changedIn(meeting.chat_id);
  }

  /** Someone of the team in the meeting's call says no to a guest: their page says they cannot join. */
  deny(by: Account, guest: string) {
    const { row } = this.answering(by, guest);
    this.refuse(row);
  }

  /** A guest's words in the meeting's chat, while they are in its call. */
  say(code: string, token: string, input: { body?: unknown }): GuestMessage {
    const { guest, meeting } = this.inside(code, token);
    this.takeTurn(this.said, guest.id, SAY_MAX, 'Too many messages at once; wait a moment');
    const body = typeof input.body === 'string' ? input.body.slice(0, MAX_BODY) : '';
    const message = this.chats.guestMessage(meeting.chat_id, guest.admitted_by!, guest.id, body);
    return this.view(message, guest.id);
  }

  /** The meeting's chat since its call started, after `after`, for a guest in it. */
  messages(code: string, token: string, after: number): GuestMessage[] {
    const { guest, meeting, since } = this.inside(code, token);
    const rows = this.db
      .prepare(
        `SELECT m.id, m.seq, m.author_id, m.body, m.created_at, g.name AS guest_name, m.guest_id, a.name AS author_name, a.email,
                (SELECT GROUP_CONCAT(f.name, char(10)) FROM message_files f WHERE f.message_id = m.id) AS files
           FROM messages m LEFT JOIN guests g ON g.id = m.guest_id LEFT JOIN accounts a ON a.id = m.author_id
          WHERE m.chat_id = ? AND m.seq > ? AND m.created_at >= ? AND m.call_id IS NULL AND m.deleted_at IS NULL
          ORDER BY m.seq LIMIT 500`,
      )
      .all(meeting.chat_id, after, since) as { id: string; seq: number; author_id: string; body: string; created_at: number; guest_name: string | null; guest_id: string | null; author_name: string | null; email: string | null; files: string | null }[];
    return rows.map((row) => ({
      id: row.id,
      seq: row.seq,
      name: row.guest_id ? `${row.guest_name ?? 'Guest'} (guest)` : row.author_name || row.email || 'Someone',
      mine: row.guest_id === guest.id,
      body: readableText(row.body),
      files: row.files ? row.files.split('\n') : [],
      at: row.created_at,
      deleted: false,
    }));
  }

  /** A meeting deleted: its guests' pages say so, and none waits on. */
  meetingDeleted(meeting: string) {
    for (const row of this.db.prepare('SELECT * FROM guests WHERE meeting_id = ?').all(meeting) as unknown as GuestRow[]) {
      this.stopTimer(row.id);
      this.send(row.id, { type: 'gone' });
    }
  }

  stop() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  // ---------- inside ----------

  /** A call changed: those waiting at its meeting's door hear whether someone of the team is in it to let them in. */
  private callChanged(call: CallState) {
    if (!call.meeting) return;
    const team = call.endedAt === null && call.in.some((each) => !each.startsWith(GUEST));
    for (const row of this.db.prepare('SELECT * FROM guests WHERE meeting_id = ? AND admitted_at IS NULL AND denied_at IS NULL AND left_at IS NULL').all(call.meeting) as unknown as GuestRow[]) {
      this.send(row.id, { type: 'waiting', team });
    }
  }

  /** A message of a meeting's chat, new or changed: the guests in its call see it. */
  private heard(chat: string, message: Message) {
    if (message.call) return;
    const meeting = this.db.prepare('SELECT id FROM meetings WHERE chat_id = ?').get(chat) as { id: string } | undefined;
    const going = this.calls.goingIn(chat);
    if (!meeting || !going) return;
    const since = (this.db.prepare('SELECT started_at FROM calls WHERE id = ?').get(going) as { started_at: number }).started_at;
    if (message.at < since) return;
    for (const row of this.db.prepare('SELECT * FROM guests WHERE meeting_id = ? AND admitted_at >= ?').all(meeting.id, since) as unknown as GuestRow[]) {
      if (this.sockets.has(row.id)) this.send(row.id, { type: 'message', message: this.view(message, row.id) });
    }
  }

  private view(message: Message, guest: string): GuestMessage {
    const author = message.guest ? `${message.guest.name} (guest)` : this.nameOf(message.author);
    return { id: message.id, seq: message.seq, name: author, mine: message.guest?.id === guest, body: readableText(message.body), files: message.files.map((file) => file.name), at: message.at, deleted: message.deleted !== null };
  }

  /** Where a guest stands, as their page connects. */
  private standing(guest: GuestRow): GuestEvent {
    const meeting = this.db.prepare('SELECT * FROM meetings WHERE id = ?').get(guest.meeting_id) as unknown as DoorRow | undefined;
    if (!meeting || meeting.deleted_at !== null) return { type: 'gone' };
    if (guest.denied_at !== null) return { type: 'denied' };
    if (guest.admitted_at === null) return { type: 'waiting', team: this.calls.teamIn(meeting.chat_id).length > 0 };
    const going = this.calls.goingIn(meeting.chat_id);
    const started = going ? (this.db.prepare('SELECT started_at FROM calls WHERE id = ?').get(going) as { started_at: number }).started_at : null;
    if (started === null || guest.admitted_at < started) return { type: 'ended' };
    // Back on a page that reloaded: in again, as they were let in, while there is room and calls are up.
    try {
      const joined = this.calls.guestJoin(meeting.chat_id, { id: guest.id, name: guest.name });
      return { type: 'admitted', token: joined.token, url: joined.url, startedAt: started };
    } catch {
      return { type: 'ended' };
    }
  }

  /** A guest at the door, and its meeting, for someone of the team in the meeting's call to answer. */
  private answering(by: Account, guest: string): { row: GuestRow; meeting: DoorRow } {
    const row = this.row(guest);
    const meeting = row && (this.db.prepare('SELECT * FROM meetings WHERE id = ?').get(row.meeting_id) as unknown as DoorRow | undefined);
    if (!row || !meeting || meeting.deleted_at !== null) throw new Refused(404, 'no-guest', 'No such guest');
    if (!this.calls.teamIn(meeting.chat_id).includes(by.id)) throw new Refused(403, 'not-in-call', 'Whoever is in the meeting lets guests in');
    if (!isWaiting(row)) throw new Refused(409, 'answered', 'Someone answered already, or the guest left');
    return { row, meeting };
  }

  /** A guest let in during the meeting's call going on, by their key. */
  private inside(code: string, token: string): { guest: GuestRow; meeting: DoorRow; since: number } {
    const guest = this.byToken(code, token);
    if (!guest) throw new Refused(401, 'not-a-guest', 'This page is not let into the meeting');
    const meeting = this.door(code);
    const going = this.calls.goingIn(meeting.chat_id);
    const since = going ? (this.db.prepare('SELECT started_at FROM calls WHERE id = ?').get(going) as { started_at: number }).started_at : null;
    if (since === null || guest.admitted_at === null || guest.admitted_at < since) throw new Refused(410, 'ended', 'This meeting is not going on now');
    return { guest, meeting, since };
  }

  private refuse(row: GuestRow) {
    this.db.prepare('UPDATE guests SET denied_at = ? WHERE id = ?').run(this.now(), row.id);
    this.stopTimer(row.id);
    this.send(row.id, { type: 'denied' });
    this.changedFor(row);
  }

  /** Five minutes at the door with no answer: a no (design/calls.md 3.6). */
  private timeUp(guest: string) {
    this.timers.delete(guest);
    const row = this.row(guest);
    if (row && isWaiting(row)) this.refuse(row);
  }

  /** The door of a guest's meeting changed: its call, if one goes on, says so to whoever is in it. */
  private changedFor(row: GuestRow) {
    const chat = (this.db.prepare('SELECT chat_id FROM meetings WHERE id = ?').get(row.meeting_id) as { chat_id: string } | undefined)?.chat_id;
    if (chat) this.calls.changedIn(chat);
  }

  private door(code: string): DoorRow {
    const meeting = this.db.prepare('SELECT * FROM meetings WHERE code = ?').get(code) as unknown as DoorRow | undefined;
    if (!meeting) throw new Refused(404, 'no-meeting', 'No such meeting');
    if (meeting.deleted_at !== null) throw new Refused(410, 'deleted', 'This meeting no longer exists');
    return meeting;
  }

  private byToken(code: string, token: string): GuestRow | null {
    const row = this.db.prepare('SELECT g.* FROM guests g JOIN meetings m ON m.id = g.meeting_id WHERE g.token_hash = ? AND m.code = ?').get(hex(token), code) as unknown as GuestRow | undefined;
    return row ?? null;
  }

  private row(id: string): GuestRow | undefined {
    return this.db.prepare('SELECT * FROM guests WHERE id = ?').get(id) as unknown as GuestRow | undefined;
  }

  private send(guest: string, event: GuestEvent) {
    const text = JSON.stringify(event);
    for (const socket of this.sockets.get(guest) ?? []) socket.send(text);
  }

  private stopTimer(guest: string) {
    clearTimeout(this.timers.get(guest));
    this.timers.delete(guest);
  }

  private nameOf(account: string): string {
    const row = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(account) as { name: string; email: string } | undefined;
    return row ? row.name || row.email : 'Someone';
  }

  private takeTurn(turns: Map<string, number[]>, key: string, max: number, words: string) {
    const since = this.now() - TRY_WINDOW_MS;
    const recent = (turns.get(key) ?? []).filter((at) => at > since);
    if (recent.length >= max) throw new Refused(429, 'too-many', words);
    recent.push(this.now());
    turns.set(key, recent);
  }
}

const isWaiting = (row: GuestRow) => row.admitted_at === null && row.denied_at === null && row.left_at === null;

/** When a meeting is, on its opener's clock, as its page says it: "every weekday at 10:00 (GMT+3)". */
function whenOf(meeting: DoorRow): string {
  if (meeting.starts_at === null) return '';
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: meeting.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' }).formatToParts(meeting.starts_at);
  const part = (type: string) => clock.find((each) => each.type === type)?.value ?? '';
  const time = `${part('hour')}:${part('minute')} (${part('timeZoneName')})`;
  if (meeting.repeat === 'weekdays') return `every weekday at ${time}`;
  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: meeting.tz, weekday: 'long' }).format(meeting.starts_at);
  if (meeting.repeat === 'weekly') return `every ${weekday} at ${time}`;
  const day = new Intl.DateTimeFormat('en-US', { timeZone: meeting.tz, weekday: 'short', month: 'short', day: 'numeric' }).format(meeting.starts_at);
  return `on ${day} at ${time}`;
}
