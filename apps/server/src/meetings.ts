import { randomBytes, randomInt } from 'node:crypto';
import { isTimeZone, meetingTimes } from '@scrawlnotes/core';
import { type Account, Refused } from './auth';
import { type Calls, type CallState, callStates, type Joined } from './calls';
import type { Chats } from './chat';
import { type Db, transaction } from './db';
import type { Live } from './live';
import type { Push } from './push';

// Meetings (design/calls.md 3): a link of its own that stays, a time or none (a link for later),
// a repeat on the clock of whoever made it, those invited, and a conversation of its own. Anyone
// on the server comes into its call; those invited see it in their list and hear of it: when they
// are invited, when it changes or goes, and five minutes before each time it starts.

export type Repeat = 'weekdays' | 'weekly';

/** A meeting as the app shows it. */
export interface MeetingInfo {
  id: string;
  name: string;
  link: string;
  /** Who made it, who alone changes and deletes it. */
  by: string;
  /** Its first time; null for a link for later. */
  startsAt: number | null;
  durationMin: number;
  repeat: Repeat | null;
  /** The zone whose clock its repeat keeps. */
  tz: string;
  password: string | null;
  /** Its conversation. */
  chat: string;
  invited: string[];
  /** Who made it and those invited, by name, as a device that shares no space with them knows none. */
  people: { id: string; name: string }[];
  /** Its next time not yet over: a repeating one's next day; null without a time, or once it is past. */
  next: number | null;
  /** Its times that are not over by `from` and start before `to`, when asked with them. */
  times: number[];
  /** Its call going on, if one is. */
  call: CallState | null;
}

interface MeetingRow {
  id: string;
  code: string;
  name: string;
  created_by: string;
  starts_at: number | null;
  duration_min: number;
  repeat: Repeat | null;
  tz: string;
  password: string | null;
  chat_id: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

export const DURATIONS = [15, 30, 45, 60, 90, 120];
/** How long before a meeting its reminder goes (design/calls.md 3.4). */
export const REMIND_MS = 5 * 60_000;
const MINUTE = 60_000;
const DAY = 86_400_000;
const MAX_NAME = 100;
const MAX_INVITED = 100;
const MAX_PASSWORD = 32;
/** The longest stretch asked for at once: a month's calendar and more. */
const MAX_SPAN = 120 * DAY;
const MADE_WINDOW_MS = 3_600_000;
const MADE_MAX = 30;

/** A meeting's times, as the app lists them (design/calls.md 3.2). */
const timesOf = (row: MeetingRow, from: number, to: number, max?: number) => meetingTimes({ startsAt: row.starts_at, durationMin: row.duration_min, repeat: row.repeat, tz: row.tz }, from, to, max);

export class Meetings {
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly made = new Map<string, number[]>();

  constructor(
    private readonly db: Db,
    private readonly chats: Chats,
    private readonly calls: Calls,
    private readonly live: Live,
    private readonly push: Push,
    /** The server's address, for each meeting's link. */
    private readonly url: string,
    private readonly now: () => number = Date.now,
    /** The server's own clock, for someone whose time zone the app has not said. */
    private readonly serverZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  ) {}

  /** The meetings someone made or is invited to, with their times between `from` and `to` when asked. */
  list(by: Account, from?: number, to?: number): MeetingInfo[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM meetings WHERE deleted_at IS NULL
           AND (created_by = ? OR id IN (SELECT meeting_id FROM meeting_invites WHERE account_id = ?))
         ORDER BY created_at, id`,
      )
      .all(by.id, by.id) as unknown as MeetingRow[];
    const span = from !== undefined && to !== undefined ? { from, to: Math.min(to, from + MAX_SPAN) } : null;
    return this.infos(rows, span);
  }

  /** One meeting, for anyone on the server: its link brings them in (design/calls.md 3.5). */
  get(_by: Account, id: string): MeetingInfo {
    return this.infos([this.found(id)], null)[0]!;
  }

  /** A meeting made: at a time, or with nothing, a link for later. Its link is copied by the app; those invited hear of it. */
  create(by: Account, input: Record<string, unknown>): MeetingInfo {
    this.takeTurn(by.id);
    const fields = this.fields(by, input, null);
    const invited = this.invitable(by, input.invite, []);
    const id = `me-${randomBytes(10).toString('hex')}`;
    const at = this.now();
    transaction(this.db, () => {
      this.db
        .prepare('INSERT INTO meetings (id, code, name, created_by, starts_at, duration_min, repeat, tz, password, chat_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, this.newCode(), fields.name, by.id, fields.starts_at, fields.duration_min, fields.repeat, fields.tz, fields.password, '', at, at);
      for (const account of invited) this.db.prepare('INSERT INTO meeting_invites (meeting_id, account_id) VALUES (?, ?)').run(id, account);
    });
    const chat = this.chats.meetingChat(by.id, id, fields.name, invited);
    this.db.prepare('UPDATE meetings SET chat_id = ? WHERE id = ?').run(chat, id);
    const meeting = this.found(id);
    this.tell(by, meeting, invited, 'invited');
    this.live.tell([by.id, ...invited], { type: 'meetings' });
    return this.infos([meeting], null)[0]!;
  }

  /** A meeting changed by whoever made it: those still invited hear it changed, those newly invited that they are. */
  change(by: Account, id: string, input: Record<string, unknown>): MeetingInfo {
    const before = this.mine(by, id);
    const fields = this.fields(by, input, before);
    const was = this.invitedTo(id);
    const invited = input.invite === undefined ? was : this.invitable(by, input.invite, was);
    transaction(this.db, () => {
      this.db
        .prepare('UPDATE meetings SET name = ?, starts_at = ?, duration_min = ?, repeat = ?, tz = ?, password = ?, updated_at = ? WHERE id = ?')
        .run(fields.name, fields.starts_at, fields.duration_min, fields.repeat, fields.tz, fields.password, this.now(), id);
      this.db.prepare('DELETE FROM meeting_invites WHERE meeting_id = ?').run(id);
      for (const account of invited) this.db.prepare('INSERT INTO meeting_invites (meeting_id, account_id) VALUES (?, ?)').run(id, account);
    });
    this.chats.meetingChanged(before.chat_id, by.id, fields.name, invited);
    const meeting = this.found(id);
    const moved = (['name', 'starts_at', 'duration_min', 'repeat'] as const).some((key) => before[key] !== meeting[key]);
    if (moved) this.tell(by, meeting, was.filter((each) => invited.includes(each)), 'changed');
    this.tell(by, meeting, invited.filter((each) => !was.includes(each)), 'invited');
    this.live.tell(new Set([by.id, ...was, ...invited]), { type: 'meetings' });
    return this.infos([meeting], null)[0]!;
  }

  /** A meeting deleted by whoever made it: its link stops, its call ends, those invited hear; its conversation stays. */
  delete(by: Account, id: string) {
    const meeting = this.mine(by, id);
    this.db.prepare('UPDATE meetings SET deleted_at = ? WHERE id = ?').run(this.now(), id);
    this.calls.endIn(meeting.chat_id);
    this.onDeleted?.(id);
    const invited = this.invitedTo(id);
    this.tell(by, meeting, invited, 'deleted');
    this.live.tell([by.id, ...invited], { type: 'meetings' });
  }

  /** Guests' part (guests.ts): a meeting deleted, whose guests' pages say so. */
  onDeleted: ((id: string) => void) | null = null;

  /** Someone on the server comes into a meeting's call, starting it when none goes on; they are in its conversation from then on. */
  join(by: Account, id: string): Joined {
    const meeting = this.found(id);
    this.chats.enterMeeting(meeting.chat_id, by.id);
    return this.calls.meeting(by, meeting.chat_id, id);
  }

  start() {
    this.timer = setInterval(() => this.tick(), MINUTE);
    // It never keeps the process alive on its own.
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Each minute: a meeting starting within five minutes reminds whoever made it and those invited, once a time. */
  tick() {
    const now = this.now();
    const rows = this.db.prepare('SELECT * FROM meetings WHERE deleted_at IS NULL AND starts_at IS NOT NULL AND (repeat IS NOT NULL OR starts_at > ?)').all(now) as unknown as MeetingRow[];
    for (const meeting of rows) {
      const at = timesOf(meeting, now, now + REMIND_MS + 1, 2).find((each) => each > now);
      if (at === undefined) continue;
      // Marked before it goes, so that a slow one is not sent twice.
      if (this.db.prepare('INSERT INTO meeting_reminders (meeting_id, at) VALUES (?, ?) ON CONFLICT DO NOTHING').run(meeting.id, at).changes === 0) continue;
      const minutes = Math.max(1, Math.round((at - now) / MINUTE));
      for (const account of this.active([meeting.created_by, ...this.invitedTo(meeting.id)])) {
        const zone = this.zoneOf(account);
        const clock = (instantAt: number) => new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instantAt);
        this.push.notice(account, {
          title: `${meeting.name} starts in ${minutes} minute${minutes === 1 ? '' : 's'}`,
          body: `${clock(at)}–${clock(at + meeting.duration_min * MINUTE)}`,
          href: this.href(meeting.id),
          tag: `meeting:${meeting.id}`,
          space: '',
          item: `meeting:${meeting.id}`,
        });
      }
    }
  }

  // ---------- inside ----------

  /** A meeting's fields from what the app sent, over what it was. */
  private fields(by: Account, input: Record<string, unknown>, was: MeetingRow | null) {
    const name = input.name === undefined && was ? was.name : typeof input.name === 'string' ? input.name.trim().slice(0, MAX_NAME) : '';
    const starts = input.startsAt === undefined && was ? was.starts_at : input.startsAt ?? null;
    if (starts !== null && (typeof starts !== 'number' || !Number.isFinite(starts) || starts < 946_684_800_000 || starts > this.now() + 5 * 365 * DAY)) throw new Refused(400, 'bad-time', 'A meeting’s time is a moment, or none');
    const duration = input.durationMin === undefined ? (was?.duration_min ?? 30) : input.durationMin;
    if (typeof duration !== 'number' || !DURATIONS.includes(duration)) throw new Refused(400, 'bad-duration', `A meeting lasts ${DURATIONS.join(', ')} minutes`);
    const repeat = input.repeat === undefined ? (was?.repeat ?? null) : input.repeat;
    if (repeat !== null && repeat !== 'weekdays' && repeat !== 'weekly') throw new Refused(400, 'bad-repeat', 'A meeting repeats every weekday, every week, or never');
    const tz = input.tz === undefined ? (was?.tz ?? this.zoneOf(by.id)) : input.tz;
    if (typeof tz !== 'string' || !isTimeZone(tz)) throw new Refused(400, 'bad-zone', 'No such time zone');
    const password = input.password === undefined ? (was?.password ?? null) : typeof input.password === 'string' ? input.password.trim().slice(0, MAX_PASSWORD) || null : null;
    return { name: name || `Meeting with ${by.name || by.email}`, starts_at: starts as number | null, duration_min: duration, repeat: starts === null ? null : (repeat as Repeat | null), tz, password };
  }

  /** Those invited: people on the server who share a space with whoever invites them; those already invited stay so as they are. */
  private invitable(by: Account, people: unknown, already: string[]): string[] {
    const ids = [...new Set(Array.isArray(people) ? people.filter((each): each is string => typeof each === 'string' && each !== by.id) : [])];
    if (ids.length > MAX_INVITED) throw new Refused(422, 'too-many-people', `A meeting invites ${MAX_INVITED} people at most`);
    for (const id of ids) {
      if (already.includes(id)) continue;
      const shared = this.db
        .prepare(
          `SELECT 1 FROM members a JOIN members b ON b.space_id = a.space_id JOIN spaces s ON s.id = a.space_id JOIN accounts p ON p.id = b.account_id
           WHERE a.account_id = ? AND b.account_id = ? AND s.personal_of IS NULL AND p.disabled_at IS NULL`,
        )
        .get(by.id, id);
      if (!shared) throw new Refused(403, 'not-shared', 'You invite those you share a space with');
    }
    return ids;
  }

  /** Tells people of a meeting, on their own clocks; whoever did it is not told. */
  private tell(by: Account, meeting: MeetingRow, people: string[], what: 'invited' | 'changed' | 'deleted') {
    const who = by.name || by.email;
    const title = what === 'invited' ? `${who} invited you to ${meeting.name}` : `${who} ${what} ${meeting.name}`;
    for (const account of this.active(people)) {
      if (account === by.id) continue;
      this.push.notice(account, { title, body: this.whenOf(meeting, this.zoneOf(account)), href: this.href(meeting.id), tag: `meeting:${meeting.id}`, space: '', item: `meeting:${meeting.id}` });
    }
  }

  /** When a meeting is, as a notification says it: "Mon 10:00", "Mon, Dec 15 10:00", "Every weekday · 10:00". */
  private whenOf(meeting: MeetingRow, zone: string): string {
    const at = meeting.repeat ? (timesOf(meeting, this.now(), Infinity, 1)[0] ?? meeting.starts_at) : meeting.starts_at;
    if (at === null) return '';
    const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
    if (meeting.repeat === 'weekdays') return `Every weekday · ${time}`;
    if (meeting.repeat === 'weekly') return `Every ${new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long' }).format(at)} · ${time}`;
    const soon = at - this.now() < 6 * DAY && at > this.now() - DAY;
    const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'short', ...(!soon && { month: 'short', day: 'numeric' }) }).format(at);
    return `${day} ${time}`;
  }

  private infos(rows: MeetingRow[], span: { from: number; to: number } | null): MeetingInfo[] {
    const invites = new Map<string, string[]>();
    for (const row of rows) invites.set(row.id, this.invitedTo(row.id));
    const names = this.namesOf([...new Set(rows.flatMap((row) => [row.created_by, ...invites.get(row.id)!]))]);
    const going = new Map(rows.map((row) => [row.id, this.calls.goingIn(row.chat_id)]));
    const states = callStates(this.db, [...going.values()].filter((each): each is string => !!each));
    const now = this.now();
    return rows.map((row) => {
      const invited = invites.get(row.id)!;
      const call = going.get(row.id);
      return {
        id: row.id,
        name: row.name,
        link: `${this.url}/m/${row.code}`,
        by: row.created_by,
        startsAt: row.starts_at,
        durationMin: row.duration_min,
        repeat: row.repeat,
        tz: row.tz,
        password: row.password,
        chat: row.chat_id,
        invited,
        people: [row.created_by, ...invited].map((id) => ({ id, name: names.get(id) ?? 'Someone' })),
        next: timesOf(row, now, Infinity, 1)[0] ?? null,
        times: span ? timesOf(row, span.from, span.to) : [],
        call: (call && states.get(call)) || null,
      };
    });
  }

  /** A meeting that is there; a deleted one says so (design/calls.md 3.8). */
  private found(id: string): MeetingRow {
    const row = this.db.prepare('SELECT * FROM meetings WHERE id = ?').get(id) as unknown as MeetingRow | undefined;
    if (!row) throw new Refused(404, 'no-meeting', 'No such meeting');
    if (row.deleted_at !== null) throw new Refused(410, 'deleted', 'This meeting no longer exists');
    return row;
  }

  /** A meeting whoever asks made: only they change and delete it. */
  private mine(by: Account, id: string): MeetingRow {
    const row = this.found(id);
    if (row.created_by !== by.id) throw new Refused(403, 'not-yours', 'Only whoever made a meeting changes it');
    return row;
  }

  private invitedTo(id: string): string[] {
    return (this.db.prepare('SELECT account_id FROM meeting_invites WHERE meeting_id = ? ORDER BY rowid').all(id) as { account_id: string }[]).map((row) => row.account_id);
  }

  private active(accounts: string[]): string[] {
    return [...new Set(accounts)].filter((id) => this.db.prepare('SELECT 1 FROM accounts WHERE id = ? AND disabled_at IS NULL').get(id));
  }

  private namesOf(ids: string[]): Map<string, string> {
    const out = new Map<string, string>();
    for (const id of ids) {
      const row = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(id) as { name: string; email: string } | undefined;
      if (row) out.set(id, row.name || row.email);
    }
    return out;
  }

  private zoneOf(account: string): string {
    const zone = (this.db.prepare('SELECT time_zone FROM accounts WHERE id = ?').get(account) as { time_zone: string | null } | undefined)?.time_zone;
    return zone && isTimeZone(zone) ? zone : this.serverZone;
  }

  /** Where a meeting's notification opens: its window in the app. */
  private href(id: string): string {
    return `scrawl:meeting/${encodeURIComponent(this.url)}/${encodeURIComponent(id)}`;
  }

  /** A link's code: ten letters, not to be guessed (design/calls.md 3.3). */
  private newCode(): string {
    for (;;) {
      const code = Array.from({ length: 10 }, () => String.fromCharCode(97 + randomInt(26))).join('');
      if (!this.db.prepare('SELECT 1 FROM meetings WHERE code = ?').get(code)) return code;
    }
  }

  /** At most thirty meetings made an hour by each person. */
  private takeTurn(account: string) {
    const since = this.now() - MADE_WINDOW_MS;
    const recent = (this.made.get(account) ?? []).filter((at) => at > since);
    if (recent.length >= MADE_MAX) throw new Refused(429, 'too-many', 'Too many meetings at once; wait a while');
    recent.push(this.now());
    this.made.set(account, recent);
  }
}
