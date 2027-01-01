import { randomBytes } from 'node:crypto';
import { type Account, Refused } from './auth';
import type { Chats } from './chat';
import { type Db, transaction } from './db';
import type { Live } from './live';
import { type CallServer, isLiveKitNews, liveKitToken, MAX_PEOPLE } from './livekit';
import type { Push } from './push';

// Voice and video calls in a conversation (design/calls.md 2 and 8). A call is LiveKit's room of
// the same id; the server says who may come in, by a token, and hears from LiveKit who came in and
// went out. A direct message rings the others, 45 seconds; a room rings no one and tells as its
// messages do. Each call is one message in its conversation, which changes as the call does.

/** A call as the app shows it, and as its message carries it. */
export interface CallState {
  id: string;
  chat: string;
  video: boolean;
  /** Who started it. */
  by: string;
  startedAt: number;
  /** When someone other than who started it first came in. */
  answeredAt: number | null;
  endedAt: number | null;
  /** Who is in it now. */
  in: string[];
  /** Everyone who came in, the first first. */
  joined: string[];
  /** Whom it rang. */
  rung: string[];
  /** Of them, those who said no. */
  declined: string[];
  /** A meeting's session: that meeting (design/calls.md 3.5). */
  meeting: string | null;
  /** Guests who came into it, by their identity in it, `guest:<id>`, with their names (design/calls.md 3.6). */
  guests: { id: string; name: string }[];
  /** Guests at its meeting's door while it goes on, the first first: whoever is in it lets them in or not. */
  knocking: { id: string; name: string }[];
}

/** A call that is over, as the Calls screen lists it (design/calls.md 18): the call, what its conversation is called, and its people by name. */
export interface PastCall {
  call: CallState;
  /** The room's name or the meeting's; empty in a direct message, which its people name. */
  name: string;
  direct: boolean;
  /** Its meeting was deleted: its conversation is still there. */
  deleted: boolean;
  /** Whoever was in it or was rung, by name, as a device that shares no space with them knows none. */
  people: { id: string; name: string }[];
}

/** What someone coming into a call is given: the call, LiveKit's token and where to take it. */
export interface Joined {
  call: CallState;
  token: string;
  url: string;
}

export type CallEvent =
  | { type: 'ring'; call: string; chat: string; from: string; video: boolean }
  | { type: 'ring-stop'; call: string; why: 'answered' | 'declined' | 'missed' | 'ended' }
  | { type: 'call'; call: CallState };

interface CallRow {
  id: string;
  chat_id: string;
  meeting_id: string | null;
  started_by: string;
  video: number;
  started_at: number;
  answered_at: number | null;
  ended_at: number | null;
  message_id: string | null;
}

interface PersonRow {
  call_id: string;
  identity: string;
  rung: number;
  joined_at: number | null;
  left_at: number | null;
  declined_at: number | null;
}

/** How long a call rings (design/calls.md 2.2). */
export const RING_MS = 45_000;
/** How often a phone's notification of a call rings again while it rings (design/calls.md 8.7). */
export const RING_AGAIN_MS = 10_000;
/** How many calls that are over come at once. */
const PAST = 20;
const START_WINDOW_MS = 60_000;
const START_MAX = 10;

const marks = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/** A guest's identity in a call (design/calls.md 8.3). */
export const GUEST = 'guest:';
export const isGuest = (identity: string) => identity.startsWith(GUEST);

/** Calls as the app reads them, by their ids. */
export function callStates(db: Db, ids: string[]): Map<string, CallState> {
  const out = new Map<string, CallState>();
  if (!ids.length) return out;
  const rows = db.prepare(`SELECT * FROM calls WHERE id IN (${marks(ids.length)})`).all(...ids) as unknown as CallRow[];
  const people = db.prepare(`SELECT * FROM call_people WHERE call_id IN (${marks(ids.length)}) ORDER BY joined_at IS NULL, joined_at, rowid`).all(...ids) as unknown as PersonRow[];
  const guestIds = [...new Set(people.filter((each) => isGuest(each.identity)).map((each) => each.identity.slice(GUEST.length)))];
  const guestNames = new Map(guestIds.length ? (db.prepare(`SELECT id, name FROM guests WHERE id IN (${marks(guestIds.length)})`).all(...guestIds) as { id: string; name: string }[]).map((row) => [GUEST + row.id, row.name]) : []);
  for (const row of rows) {
    const mine = people.filter((each) => each.call_id === row.id);
    const knocking =
      row.meeting_id && row.ended_at === null
        ? (db.prepare('SELECT id, name FROM guests WHERE meeting_id = ? AND admitted_at IS NULL AND denied_at IS NULL AND left_at IS NULL ORDER BY asked_at, rowid').all(row.meeting_id) as { id: string; name: string }[]).map((each) => ({ id: each.id, name: each.name }))
        : [];
    out.set(row.id, {
      id: row.id,
      chat: row.chat_id,
      video: row.video === 1,
      by: row.started_by,
      startedAt: row.started_at,
      answeredAt: row.answered_at,
      endedAt: row.ended_at,
      in: mine.filter((each) => each.joined_at !== null && each.left_at === null).map((each) => each.identity),
      joined: mine.filter((each) => each.joined_at !== null).map((each) => each.identity),
      rung: mine.filter((each) => each.rung === 1).map((each) => each.identity),
      declined: mine.filter((each) => each.declined_at !== null).map((each) => each.identity),
      meeting: row.meeting_id,
      guests: [...new Set(mine.filter((each) => isGuest(each.identity)).map((each) => each.identity))].map((id) => ({ id, name: guestNames.get(id) ?? 'Guest' })),
      knocking,
    });
  }
  return out;
}

export class Calls {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly repeats = new Map<string, ReturnType<typeof setTimeout>>();
  /** Who said yes to a call, before LiveKit says they came in: its ring is not pushed to them again. */
  private readonly picked = new Map<string, Set<string>>();
  /** The iPhones each call rang, by their push address: one rings as for any call, until it is over. */
  private readonly phones = new Map<string, Set<string>>();
  private readonly starts = new Map<string, number[]>();

  constructor(
    private readonly db: Db,
    private readonly chats: Chats,
    private readonly live: Live,
    private readonly push: Push,
    /** LiveKit, which `serve` starts; none where calls are off. */
    private readonly server: CallServer | null,
    /** Where a device takes its token: the server's own address, for LiveKit's signal through it (design/calls.md 8.2). */
    private readonly url: string,
    private readonly now: () => number = Date.now,
    private readonly later: (run: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout,
  ) {}

  /** Whether calls work here now: they are on and LiveKit is up. */
  get on(): boolean {
    return !!this.server?.up;
  }

  /**
   * Starts a call in a conversation, or comes into the one going on there (design/calls.md 2.8).
   * A direct message rings the others; a room's call tells its people as a message does.
   */
  start(by: Account, chat: string, input: { video?: unknown }): Joined {
    this.ready();
    const going = this.goingIn(chat);
    if (going && this.chats.mayCall(chat, by.id)) return this.join(by, going);
    const ring = this.chats.callCheck(by, chat);
    return this.open(by, chat, input.video === true, ring, null);
  }

  /** Comes into a meeting's call, or starts its session (design/calls.md 3.5): it rings no one, and starts with the camera. */
  meeting(by: Account, chat: string, meeting: string): Joined {
    this.ready();
    const going = this.goingIn(chat);
    return going ? this.join(by, going) : this.open(by, chat, true, [], meeting);
  }

  /** The call going on in a conversation ends, everyone out of it: its meeting was deleted. */
  endIn(chat: string) {
    const going = this.goingIn(chat);
    if (going) this.end(going);
  }

  /** The id of the call going on in a conversation, if one is. */
  goingIn(chat: string): string | null {
    return (this.db.prepare('SELECT id FROM calls WHERE chat_id = ? AND ended_at IS NULL').get(chat) as { id: string } | undefined)?.id ?? null;
  }

  private open(by: Account, chat: string, video: boolean, ring: string[], meeting: string | null): Joined {
    this.takeTurn(by.id);
    const id = `ca-${randomBytes(10).toString('hex')}`;
    transaction(this.db, () => {
      this.db.prepare('INSERT INTO calls (id, chat_id, meeting_id, started_by, video, started_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, chat, meeting, by.id, video ? 1 : 0, this.now());
      this.db.prepare('INSERT INTO call_people (call_id, identity) VALUES (?, ?)').run(id, by.id);
      for (const account of ring) this.db.prepare('INSERT INTO call_people (call_id, identity, rung) VALUES (?, ?, 1)').run(id, account);
    });
    const message = this.chats.callMessage(by, chat, id);
    this.db.prepare('UPDATE calls SET message_id = ? WHERE id = ?').run(message, id);
    if (ring.length) {
      const loud = this.loud(ring, by.id);
      this.live.tell(loud, { type: 'ring', call: id, chat, from: by.id, video } satisfies CallEvent);
      const phones = new Set<string>();
      this.phones.set(id, phones);
      for (const account of loud) void this.push.ring(account, { call: id, chat, from: by.id, title: this.nameOf(by.id), video }, phones);
      this.ringAgain(id, RING_MS - RING_AGAIN_MS);
    } else if (!meeting) this.push.sent(chat, message);
    const timer = this.later(() => this.timeUp(id), RING_MS);
    (timer as { unref?: () => void }).unref?.();
    this.timers.set(id, timer);
    this.leaveOthers(by.id, id);
    return { call: this.state(id), token: this.token(by, id), url: this.url };
  }

  /** A token for a call someone may be in, while it goes on and has room; they leave any other call they are in. */
  join(by: Account, id: string): Joined {
    this.ready();
    const call = this.found(id, by.id);
    if (call.ended_at !== null) throw new Refused(410, 'ended', 'This call has ended');
    if (this.inside(id).filter((each) => each !== by.id).length >= MAX_PEOPLE) throw new Refused(422, 'full', `A call has ${MAX_PEOPLE} people at most`);
    const ringing = this.ringing(id).includes(by.id);
    // Answered as they say yes: the ringing stops on their other devices, and no longer runs out.
    if (by.id !== call.started_by && call.answered_at === null) this.db.prepare('UPDATE calls SET answered_at = ? WHERE id = ?').run(this.now(), id);
    if (ringing) {
      this.live.tell([by.id], { type: 'ring-stop', call: id, why: 'answered' } satisfies CallEvent);
      this.picked.set(id, (this.picked.get(id) ?? new Set()).add(by.id));
    }
    this.leaveOthers(by.id, id);
    if (by.id !== call.started_by && call.answered_at === null) this.changed(id);
    return { call: this.state(id), token: this.token(by, id), url: this.url };
  }

  /** Someone it rings says no: it stops ringing on their devices; a call no one is left to answer ends. */
  decline(by: Account, id: string) {
    const call = this.found(id, by.id);
    if (call.ended_at !== null || !this.ringing(id).includes(by.id)) return;
    this.db.prepare('UPDATE call_people SET declined_at = ? WHERE call_id = ? AND identity = ?').run(this.now(), id, by.id);
    this.live.tell([by.id], { type: 'ring-stop', call: id, why: 'declined' } satisfies CallEvent);
    if (call.answered_at === null && !this.ringing(id).length) this.end(id);
    else this.changed(id);
  }

  /**
   * A call as it is now, for someone who may be in it, and how its ringing stands for them: an
   * iPhone that rings asks it every two seconds, to stop with their other devices (design/mobile.md 3.3).
   */
  get(by: Account, id: string): CallState & { ring: 'on' | 'answered' | 'declined' | 'over' } {
    const call = this.found(id, by.id);
    const mine = this.db.prepare('SELECT * FROM call_people WHERE call_id = ? AND identity = ?').get(id, by.id) as unknown as PersonRow | undefined;
    const answered = !!mine && (mine.joined_at !== null || !!this.picked.get(id)?.has(by.id));
    return { ...this.state(id), ring: answered ? 'answered' : mine && mine.declined_at !== null ? 'declined' : mine?.rung !== 1 || call.ended_at !== null ? 'over' : 'on' };
  }

  /**
   * The calls and meetings that are over which someone started, was rung for or was in, and those of
   * the meetings they made, the latest first, twenty at a time: those started before `before`. One in
   * a conversation they no longer see is not there for them.
   */
  past(by: Account, before = Infinity): { calls: PastCall[]; more: boolean } {
    const rows = this.db
      .prepare(
        `SELECT c.id, c.chat_id, h.name, h.kind, m.deleted_at FROM calls c JOIN chats h ON h.id = c.chat_id LEFT JOIN meetings m ON m.id = c.meeting_id
         WHERE c.ended_at IS NOT NULL AND c.started_at < ?
           AND NOT EXISTS (SELECT 1 FROM messages k WHERE k.id = c.message_id AND k.kept_from = ?)
           AND (c.started_by = ? OR m.created_by = ? OR c.id IN (SELECT call_id FROM call_people WHERE identity = ?))
         ORDER BY c.started_at DESC, c.id DESC`,
      )
      .iterate(Number.isFinite(before) ? before : Number.MAX_SAFE_INTEGER, by.id, by.id, by.id, by.id) as Iterable<{ id: string; chat_id: string; name: string; kind: string; deleted_at: number | null }>;
    const seen = new Map<string, boolean>();
    const found: { id: string; name: string; kind: string; deleted_at: number | null }[] = [];
    for (const row of rows) {
      if (!seen.has(row.chat_id)) seen.set(row.chat_id, this.chats.sees(row.chat_id, by.id));
      if (seen.get(row.chat_id)) found.push(row);
      if (found.length > PAST) break;
    }
    const shown = found.slice(0, PAST);
    const states = callStates(this.db, shown.map((row) => row.id));
    const calls = shown.map((row): PastCall => {
      const call = states.get(row.id)!;
      const people = [...new Set([call.by, ...call.joined, ...call.rung])].filter((id) => !isGuest(id));
      return { call, name: row.kind === 'direct' ? '' : row.name, direct: row.kind === 'direct', deleted: row.deleted_at !== null, people: people.map((id) => ({ id, name: this.nameOf(id) })) };
    });
    return { calls, more: found.length > PAST };
  }

  /**
   * News from LiveKit (design/calls.md 8.8), signed with the server's key: who came into a call,
   * who went out, which ended. Someone who may no longer be in a call is taken out as they come.
   */
  hook(body: string, authorization: string) {
    if (!this.server || !isLiveKitNews(this.server.keys, body, authorization, this.now())) throw new Refused(401, 'not-livekit', 'Not from this server’s LiveKit');
    let news: { event?: unknown; room?: { name?: unknown }; participant?: { identity?: unknown } };
    try {
      news = JSON.parse(body) as typeof news;
    } catch {
      return;
    }
    const id = typeof news.room?.name === 'string' ? news.room.name : '';
    const who = typeof news.participant?.identity === 'string' ? news.participant.identity : '';
    const call = this.row(id);
    if (!call) return;
    if (news.event === 'room_finished') this.end(id);
    else if (news.event === 'participant_joined' && who) this.came(call, who);
    else if (news.event === 'participant_left' && who) this.went(call, who);
  }

  /** Those who may no longer be in a call are taken out of it; a call whose conversation is gone ends, and goes with it (design/calls.md 8.8). */
  recheck() {
    for (const call of this.db.prepare('SELECT * FROM calls WHERE ended_at IS NULL').all() as unknown as CallRow[]) {
      if (!this.chats.callPeople(call.chat_id)) {
        this.end(call.id);
        continue;
      }
      for (const who of this.inside(call.id)) if (!this.mayBeIn(call, who)) void this.server?.removeParticipant(call.id, who);
    }
    transaction(this.db, () => {
      const gone = 'SELECT id FROM calls WHERE chat_id NOT IN (SELECT id FROM chats)';
      this.db.prepare(`DELETE FROM call_people WHERE call_id IN (${gone})`).run();
      this.db.prepare(`DELETE FROM calls WHERE id IN (${gone})`).run();
    });
  }

  /** Calls left going when the server stopped are over: LiveKit stopped with it (design/calls.md 8.4). */
  closeLeft() {
    for (const call of this.db.prepare('SELECT * FROM calls WHERE ended_at IS NULL').all() as unknown as CallRow[]) this.close(call.id);
  }

  stop() {
    for (const timer of [...this.timers.values(), ...this.repeats.values()]) clearTimeout(timer);
    this.timers.clear();
    this.repeats.clear();
  }

  // ---------- inside ----------

  /** Of those a call rings, the ones it rings out loud: for whoever calls it rings someone who blocked them too, and no one answers (design/chat.md 37). */
  private loud(ring: string[], by: string): string[] {
    return ring.filter((account) => !this.chats.blocks(account, by));
  }

  private came(call: CallRow, who: string) {
    if (call.ended_at !== null || !this.mayBeIn(call, who)) {
      void this.server?.removeParticipant(call.id, who);
      return;
    }
    const ringing = this.ringing(call.id).includes(who);
    this.db
      .prepare(
        `INSERT INTO call_people (call_id, identity, joined_at) VALUES (?, ?, ?)
         ON CONFLICT (call_id, identity) DO UPDATE SET joined_at = COALESCE(call_people.joined_at, excluded.joined_at), left_at = NULL`,
      )
      .run(call.id, who, this.now());
    if (who !== call.started_by && call.answered_at === null) this.db.prepare('UPDATE calls SET answered_at = ? WHERE id = ?').run(this.now(), call.id);
    if (ringing) this.live.tell([who], { type: 'ring-stop', call: call.id, why: 'answered' } satisfies CallEvent);
    this.changed(call.id);
  }

  /**
   * Someone went out: a call ends with its last one out, and a call of two as either goes once it
   * was answered (design/calls.md 2.4); a meeting's, once no one from the team is left in it, its
   * guests with it (8.8).
   */
  private went(call: CallRow, who: string) {
    this.db.prepare('UPDATE call_people SET left_at = ? WHERE call_id = ? AND identity = ? AND joined_at IS NOT NULL AND left_at IS NULL').run(this.now(), call.id, who);
    const chat = this.chats.callPeople(call.chat_id);
    const two = !!chat?.direct && chat.people.length === 2;
    const answered = this.row(call.id)!.answered_at !== null;
    if (!this.inside(call.id).some((each) => !isGuest(each)) || (two && answered)) this.end(call.id);
    else this.changed(call.id);
  }

  /**
   * Its 45 seconds are up: a call no one answered, or no one is in, ends; in a group, those it
   * still rings stop ringing, and come in by its Join.
   */
  private timeUp(id: string) {
    this.timers.delete(id);
    const call = this.row(id);
    if (!call || call.ended_at !== null) return;
    const ringing = this.ringing(id);
    if (!this.inside(id).length || (call.answered_at === null && ringing.length)) this.end(id);
    else if (ringing.length) this.live.tell(this.loud(ringing, call.started_by), { type: 'ring-stop', call: id, why: 'missed' } satisfies CallEvent);
  }

  /**
   * Every 10 seconds while a call rings, its push again to those it still rings and who have not
   * said yes, as long as `left` of its ringing: a phone's notification rings again, as a call does.
   */
  private ringAgain(id: string, left: number) {
    const timer = this.later(() => {
      this.repeats.delete(id);
      const call = this.row(id);
      if (!call || call.ended_at !== null) return;
      const picked = this.picked.get(id);
      const ringing = this.ringing(id).filter((each) => !picked?.has(each));
      for (const account of this.loud(ringing, call.started_by)) void this.push.ring(account, { call: id, chat: call.chat_id, from: call.started_by, title: this.nameOf(call.started_by), video: call.video === 1 }, this.phones.get(id) ?? new Set(), Math.ceil(left / 1000));
      if (ringing.length && left > RING_AGAIN_MS) this.ringAgain(id, left - RING_AGAIN_MS);
    }, RING_AGAIN_MS);
    (timer as { unref?: () => void }).unref?.();
    this.repeats.set(id, timer);
  }

  /** A call ends: LiveKit's room goes, those it still rang stop ringing, and if no one answered them it is a missed call, which tells them. */
  private end(id: string) {
    const call = this.row(id);
    if (!call || call.ended_at !== null) return;
    const ringing = this.ringing(id);
    this.close(id);
    const missed = call.answered_at === null && ringing.length > 0;
    if (ringing.length) this.live.tell(this.loud(ringing, call.started_by), { type: 'ring-stop', call: id, why: missed ? 'missed' : 'ended' } satisfies CallEvent);
    void this.server?.deleteRoom(id);
    if (missed && call.message_id) this.push.sent(call.chat_id, call.message_id);
  }

  /** Marks a call over, and everyone out of it; its conversation hears. */
  private close(id: string) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    clearTimeout(this.repeats.get(id));
    this.repeats.delete(id);
    this.picked.delete(id);
    this.phones.delete(id);
    const at = this.now();
    transaction(this.db, () => {
      this.db.prepare('UPDATE calls SET ended_at = ? WHERE id = ? AND ended_at IS NULL').run(at, id);
      this.db.prepare('UPDATE call_people SET left_at = ? WHERE call_id = ? AND joined_at IS NOT NULL AND left_at IS NULL').run(at, id);
    });
    this.changed(id);
  }

  /** A call changed: its message changes with it, and its conversation's people hear it; a meeting's guests too. */
  private changed(id: string) {
    const call = this.row(id);
    if (!call) return;
    if (call.message_id) this.chats.callChanged(call.message_id);
    const state = this.state(id);
    const kept = call.message_id && this.chats.heldBackFrom(call.message_id);
    const people = this.chats.callPeople(call.chat_id)?.people.filter((each) => each !== kept);
    if (people) this.live.tell(people, { type: 'call', call: state } satisfies CallEvent);
    this.onChanged?.(state);
  }

  /** Guests' part (guests.ts), told each change of a call. */
  onChanged: ((call: CallState) => void) | null = null;

  /** The call going on in a conversation changed: its guests came or went from its door. */
  changedIn(chat: string) {
    const going = this.goingIn(chat);
    if (going) this.changed(going);
  }

  /** Whether someone from the team is in the call going on in a conversation: who lets a guest in. */
  teamIn(chat: string): string[] {
    const going = this.goingIn(chat);
    return going ? this.inside(going).filter((each) => !isGuest(each)) : [];
  }

  /**
   * A guest let in: LiveKit's token for the meeting's call going on, under their name, "Ayşe Demir
   * (guest)", to send their camera, microphone and screen; not while the call is full.
   */
  guestJoin(chat: string, guest: { id: string; name: string }): Joined {
    this.ready();
    const id = this.goingIn(chat);
    if (!id) throw new Refused(410, 'ended', 'This meeting is not going on now');
    if (this.inside(id).length >= MAX_PEOPLE) throw new Refused(422, 'full', `A call has ${MAX_PEOPLE} people at most`);
    const token = liveKitToken(
      this.server!.keys,
      { identity: GUEST + guest.id, name: `${guest.name} (guest)`, video: { room: id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false, canPublishSources: ['camera', 'microphone', 'screen_share', 'screen_share_audio'] } },
      this.now(),
    );
    return { call: this.state(id), token, url: this.url };
  }

  /** A guest in a call no longer may be: they are taken out of it. */
  removeGuest(chat: string, guest: string) {
    const going = this.goingIn(chat);
    if (going) void this.server?.removeParticipant(going, GUEST + guest);
  }

  /** Who may be in a call: one of its conversation's people, or a guest let into its meeting while it goes on. */
  private mayBeIn(call: CallRow, who: string): boolean {
    if (!isGuest(who)) return this.chats.mayCall(call.chat_id, who);
    return (
      !!call.meeting_id &&
      !!this.db.prepare('SELECT 1 FROM guests g JOIN meetings m ON m.id = g.meeting_id WHERE g.id = ? AND g.meeting_id = ? AND g.admitted_at IS NOT NULL AND m.deleted_at IS NULL').get(who.slice(GUEST.length), call.meeting_id)
    );
  }

  private ready() {
    if (!this.on) throw new Refused(503, 'calls-off', 'Calls are not available on this server now');
  }

  /** A call someone may be in; one they may not is not there for them. */
  private found(id: string, account: string): CallRow {
    const call = this.row(id);
    if (!call || !this.chats.mayCall(call.chat_id, account)) throw new Refused(404, 'no-call', 'No such call');
    return call;
  }

  private row(id: string): CallRow | undefined {
    return this.db.prepare('SELECT * FROM calls WHERE id = ?').get(id) as unknown as CallRow | undefined;
  }

  private state(id: string): CallState {
    return callStates(this.db, [id]).get(id)!;
  }

  /** Who is in a call now. */
  private inside(id: string): string[] {
    return (this.db.prepare('SELECT identity FROM call_people WHERE call_id = ? AND joined_at IS NOT NULL AND left_at IS NULL').all(id) as { identity: string }[]).map((row) => row.identity);
  }

  /** Whom a call still rings: rung, not in yet, not said no. */
  private ringing(id: string): string[] {
    return (this.db.prepare('SELECT identity FROM call_people WHERE call_id = ? AND rung = 1 AND joined_at IS NULL AND declined_at IS NULL').all(id) as { identity: string }[]).map((row) => row.identity);
  }

  /** One call at a time (design/calls.md 2.7): coming into one, someone is taken out of any other. */
  private leaveOthers(account: string, id: string) {
    for (const other of this.callsOf(account)) if (other !== id) void this.server?.removeParticipant(other, account);
  }

  /** The calls going on that someone is in. */
  private callsOf(account: string): string[] {
    return (
      this.db
        .prepare('SELECT p.call_id FROM call_people p JOIN calls c ON c.id = p.call_id WHERE p.identity = ? AND p.joined_at IS NOT NULL AND p.left_at IS NULL AND c.ended_at IS NULL')
        .all(account) as { call_id: string }[]
    ).map((row) => row.call_id);
  }

  private token(by: Account, id: string): string {
    return liveKitToken(this.server!.keys, { identity: by.id, name: by.name || by.email, video: { room: id, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true } }, this.now());
  }

  private nameOf(account: string): string {
    const row = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(account) as { name: string; email: string } | undefined;
    return row ? row.name || row.email : 'Someone';
  }

  /** At most ten calls started a minute by each person (design/calls.md 8.11). */
  private takeTurn(account: string) {
    const since = this.now() - START_WINDOW_MS;
    const recent = (this.starts.get(account) ?? []).filter((at) => at > since);
    if (recent.length >= START_MAX) throw new Refused(429, 'too-many', 'Too many calls at once; wait a moment');
    recent.push(this.now());
    this.starts.set(account, recent);
  }
}
