import { randomBytes, randomUUID } from 'node:crypto';
import { fold, isAgentId, ownerOf, plainText, queryWords, withMentions } from '@scrawlnotes/core';
import { type Account, digestOf, Refused } from './auth';
import type { Blobs, Taken } from './blobs';
import { type CallState, callStates } from './calls';
import { type Db, transaction } from './db';
import type { Spaces } from './spaces';
import { type LinkPreview, previewLink } from './unfurl';
import type { VideoDone } from './video';

// Messaging (design/chat.md). A room belongs to a shared space: a public one is seen by everyone
// in the space and joined by whoever wants, a private one by those in it, who bring others in;
// every space has a general room everyone in it is in. A direct message belongs to the server:
// two people, or a group of up to nine, who share a space. The messages are not files: they are
// here, and the app asks for them. Each change takes the next number of the chat's count, so that
// a device asks what changed after the last number it saw; and those it concerns hear of it on
// the live channel at once.

export type ChatKind = 'public' | 'private' | 'direct';
export type Notify = 'all' | 'mentions' | 'off';

export interface Person {
  id: string;
  name: string;
  /** Their picture's version, read at /people/:id/picture; none without one. */
  picture?: string;
}

/** A file in a message: its content by its digest, and what the app shows of it without opening it. */
export interface ChatFile {
  hash: string;
  name: string;
  type: string;
  size: number;
  width?: number;
  height?: number;
  /** A recording's or a video's length, in seconds. */
  duration?: number;
  /** A small picture of a photo or a video, made by the app before it sent it, or by the server for a video. */
  thumb?: string;
  /** What a video's picture is coded in, as the server found: `hevc`, `h264`. */
  codec?: string;
  /** A video's H.264 copy, which plays everywhere, once the server made it (design/chat.md 27). */
  play?: string;
  /** The server is looking at a video, and may make a copy of it. */
  preparing?: true;
}

export interface Message {
  id: string;
  chat: string;
  /** Its place in its conversation: 1, 2, 3… */
  seq: number;
  author: string;
  /** The agent that wrote it for its author, when one did. */
  agent: string | null;
  /** That agent's name as its person calls it: "Claude Code (Laptop)". */
  agentName: string | null;
  body: string;
  mentions: string[];
  mentionsRoom: boolean;
  /** The message it answers, as much of it as its quote shows. */
  replyTo: { id: string; author: string; text: string; file: string | null; deleted: boolean; webhook?: string } | null;
  /** Where a forwarded message came from, as it was then. */
  forwarded: { chat: string; kind: ChatKind; name: string; author: string; authorName: string } | null;
  files: ChatFile[];
  reactions: { emoji: string; people: string[] }[];
  /** What its first web link's page says it is, once the server read it (design/chat.md 29). */
  preview?: LinkPreview;
  /** A call's message: the call as it is now (design/calls.md 2.6). */
  call?: CallState;
  /** A guest's message in a meeting's chat, under their name (design/calls.md 3.6); its author let them in. */
  guest?: { id: string; name: string };
  /**
   * Another app wrote it by a webhook of the room (design/chat.md 35), under its name; its author added the webhook.
   * `app` when it was let into the space instead (36): whose logo is read at /connections/:id/picture, if it has one.
   */
  webhook?: { id: string; name: string; app?: { id: string; picture: boolean } };
  at: number;
  edited: number | null;
  deleted: number | null;
  rev: number;
}

/** A conversation as one person sees it: what it is, who is in it, and how far they read. */
export interface ChatInfo {
  id: string;
  kind: ChatKind;
  space: string | null;
  /** The space's name, for a device that does not have the space. */
  spaceName: string;
  name: string;
  topic: string;
  general: boolean;
  createdBy: string;
  createdAt: number;
  archived: number | null;
  members: Person[];
  /** Those of them no longer on the server: a direct message with only them is read, not written. */
  gone: string[];
  lastSeq: number;
  last: Message | null;
  /** In it: a public room someone has not joined is read, not written, and counts nothing. */
  joined: boolean;
  readSeq: number;
  notify: Notify;
  hidden: boolean;
  unread: number;
  /** Of the unread, those that tell this person: all of them, their mentions, or none. */
  alerts: number;
  /** In a direct message, how far each of the others read: what Seen says. */
  reads: { [account: string]: number } | null;
  /** Whether this person changes the room's name and topic and archives it: whoever opened it, and its space's managers. */
  manage: boolean;
  /** A direct message with one of this person's agents (design/agent-wake.md 14): that agent, by its name now. */
  agent?: { id: string; name: string };
}

/** A conversation's files and links, the latest first, for its Info window (design/chat.md, 8.1). */
export interface Shared {
  files: { message: string; author: string; at: number; file: ChatFile }[];
  links: { message: string; author: string; webhook?: string; at: number; url: string; text: string }[];
}

/** A file of a conversation's export: Markdown written here, or a file's content by its digest. */
export interface ExportEntry {
  name: string;
  text?: string;
  hash?: string;
  at: number;
}

interface ChatRow {
  id: string;
  kind: ChatKind;
  space_id: string | null;
  name: string;
  topic: string;
  general: number;
  direct_key: string | null;
  /** A direct message with an agent of its one person: that agent. */
  agent_id: string | null;
  /** A meeting's conversation (design/calls.md 3.7): in no space, its people its members, never in Chat's list as a room. */
  meeting_id: string | null;
  created_by: string;
  created_at: number;
  archived_at: number | null;
  last_seq: number;
  rev: number;
}

interface MemberRow {
  account_id: string;
  left_at: number | null;
  read_seq: number;
  notify: Notify | null;
  hidden: number;
  muted_until: number | null;
}

interface MessageRow {
  id: string;
  chat_id: string;
  seq: number;
  author_id: string;
  agent_id: string | null;
  body: string;
  mentions_room: number;
  reply_to: string | null;
  forward_of: string | null;
  forward_from: string | null;
  created_at: number;
  edited_at: number | null;
  deleted_at: number | null;
  rev: number;
  preview_url: string | null;
  preview: string | null;
  preview_image: string | null;
  preview_state: 'looking' | 'done' | 'none' | 'removed' | null;
  call_id: string | null;
  guest_id: string | null;
  webhook_id: string | null;
  /** Who blocked its author as it was written, in a direct message of two: it is not there for them. */
  kept_from: string | null;
}

/** Someone a person blocked (design/chat.md 37). */
export interface Blocked {
  id: string;
  name: string;
}

/** A reported message, as the owner and the admins read it: a copy, and everyone who reported it. */
export interface Report {
  message: string;
  /** Who wrote it; null for an app's or a guest's, who is no one on the server. */
  author: string | null;
  authorName: string;
  /** The room, `#dev`, or the meeting; null in a direct message. */
  place: string | null;
  body: string;
  files: ChatFile[];
  at: number;
  /** It is deleted since. */
  deleted: boolean;
  by: { id: string; name: string; reason: string; note: string }[];
}

interface ReportRow {
  message_id: string;
  author_id: string | null;
  author_name: string;
  place: string | null;
  body: string;
  files: string;
  sent_at: number;
  reported_by: string;
  reason: string;
  note: string;
}

interface FileRow {
  message_id: string;
  hash: string;
  name: string;
  type: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  thumb: string | null;
  codec: string | null;
  play: string | null;
  play_state: 'converting' | 'same' | 'ready' | 'failed' | null;
}

/** What a device hears on the live channel: a message as it now is, or that something else changed. */
/** A room's webhook as Info lists it (design/chat.md 35): its key is given once, as it is added. */
export interface Webhook {
  id: string;
  name: string;
  addedBy: string;
  addedAt: number;
  /** When it last wrote; null before it has. */
  usedAt: number | null;
}

/** What a message wakes, and what its agents are told of it (design/agent-wake.md 6.3). */
export interface ChatWake {
  agents: { id: string; kind: 'mention' | 'reply' | 'message' }[];
  from: { id: string; name: string };
  at: number;
  space: { id: string; name: string } | null;
  chat: { id: string; kind: ChatKind; name: string; message: string };
  words: string;
}

export type ChatEvent ={ type: 'message'; chat: string; message: Message; reacted?: { by: string; emoji: string } } | { type: 'chat'; cursor: number };

const MESSAGE_ID = /^[A-Za-z0-9_-]{8,64}$/;
const HASH = /^[0-9a-f]{64}$/;
const EMOJI = /^[^\s\p{ASCII}]{1,16}$/u;
const MAX_BODY = 40_000;
const MAX_FILES = 10;
const MAX_GROUP = 9;
const MAX_NAME = 40;
const MAX_TOPIC = 250;
const PAGE = 50;
const MAX_PAGE = 200;
/** How many files and links a conversation's Info window lists, of each. */
const MAX_SHARED = 500;
const CHANGES_PAGE = 500;
const SEND_WINDOW_MS = 10_000;
/** How long an app has to post a file it uploaded. */
const APP_UPLOAD_MS = 60 * 60 * 1000;
const SEND_MAX = 30;
const TYPING_MS = 2_500;

/** What a conversation tells someone who has not chosen: everything in a direct message and a private room, mentions in a public one. */
// Every conversation tells of every message until its person chooses otherwise, as Slack's channels do (design/chat.md 6.1).
const DEFAULT_NOTIFY: Record<ChatKind, Notify> = { public: 'all', private: 'all', direct: 'all' };

/** Muted for a while at most this long ahead: "Until tomorrow" is the next morning. */
const MUTE_MAX_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * What a message has, as search narrows by it (design/chat.md, 7): photos and videos, other files,
 * voice messages, code (a block or a word marked as code) and web links.
 */
const HAS: Record<string, string> = {
  photos: "EXISTS (SELECT 1 FROM message_files f WHERE f.message_id = m.id AND (f.type LIKE 'image/%' OR f.type LIKE 'video/%'))",
  files: "EXISTS (SELECT 1 FROM message_files f WHERE f.message_id = m.id AND f.type NOT LIKE 'image/%' AND f.type NOT LIKE 'video/%' AND f.type NOT LIKE 'audio/%')",
  voice: "EXISTS (SELECT 1 FROM message_files f WHERE f.message_id = m.id AND f.type LIKE 'audio/%')",
  code: "m.body LIKE '%`%'",
  links: "(m.body LIKE '%http://%' OR m.body LIKE '%https://%')",
};

// A mention is a link the app writes into the message: `[@Mert Kaya](scrawl:person/<id>)`, and
// everyone in a room `[@room](scrawl:room)`.
const PERSON_LINK = /\]\(scrawl:person\/([^)\s]+)\)/g;
const ROOM_LINK = /\]\(scrawl:room\)/;

const newId = () => `ch-${randomBytes(5).toString('hex')}`;

/** A meeting's conversation changes with its meeting: no one renames it, leaves it or brings people into it. */
function notMeeting(chat: { meeting_id: string | null }) {
  if (chat.meeting_id) throw new Refused(400, 'meeting', 'A meeting’s chat changes with its meeting');
}
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const marks = (count: number) => Array.from({ length: count }, () => '?').join(', ');

/** The words not allowed there may be at most. */
const MAX_WORDS = 500;
/** Why a message is reported, and how its notification says it. */
const REASONS: { [reason: string]: string } = { harassment: 'Harassment or bullying', spam: 'Spam', content: 'Sexual or violent content', other: 'Something else' };
/** In a query of messages: not those held back from this account (kept_from). */
const SHOWN = '(kept_from IS NULL OR kept_from <> ?)';
/** Written by its author, or an agent of theirs: not by an app or a meeting's guest in their name. */
const personal = (message: MessageRow) => message.webhook_id === null && message.guest_id === null;
/** Only the owner and the admins look at reports and write the words not allowed. */
const handles = (by: Account) => {
  if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins do this');
};

/** A room's name as written, without the # people type before it. */
function roomName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim().replace(/^#+\s*/, '').replace(/\s+/g, ' ') : '';
  if (!name || name.length > MAX_NAME) throw new Refused(400, 'bad-name', `A room has a name of ${MAX_NAME} characters at most`);
  return name;
}

export class Chats {
  private readonly sent = new Map<string, number[]>();
  private readonly typed = new Map<string, number>();

  constructor(
    private readonly db: Db,
    private readonly spaces: Spaces,
    private readonly blobs: Blobs,
    /** Tells these people's connected devices of a change. */
    private readonly tell: (accounts: Iterable<string>, event: ChatEvent) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** The number of the last change; a device that saw it has seen everything. */
  cursor(): number {
    return Number((this.db.prepare("SELECT value FROM meta WHERE key = 'chat_rev'").get() as { value: string }).value);
  }

  // ---------- general rooms ----------

  /** Gives a shared space its general room; spaces from before messaging get theirs as the server starts. */
  openGeneral(space: string) {
    const row = this.db.prepare('SELECT created_by, personal_of FROM spaces WHERE id = ?').get(space) as { created_by: string; personal_of: string | null } | undefined;
    if (!row || row.personal_of !== null) return;
    transaction(this.db, () => {
      if (this.db.prepare('SELECT 1 FROM chats WHERE space_id = ? AND general = 1').get(space)) return;
      const name = this.db.prepare("SELECT 1 FROM chats WHERE space_id = ? AND kind <> 'direct' AND name = 'general' COLLATE NOCASE").get(space) ? 'general room' : 'general';
      this.db
        .prepare("INSERT INTO chats (id, kind, space_id, name, general, created_by, created_at, rev) VALUES (?, 'public', ?, ?, 1, ?, ?, ?)")
        .run(newId(), space, name, row.created_by, this.now(), this.nextRev());
    });
  }

  openGenerals() {
    const lacking = this.db
      .prepare('SELECT id FROM spaces s WHERE personal_of IS NULL AND NOT EXISTS (SELECT 1 FROM chats c WHERE c.space_id = s.id AND c.general = 1)')
      .all() as { id: string }[];
    for (const space of lacking) this.openGeneral(space.id);
  }

  // ---------- reading ----------

  /** The conversations someone is in: the rooms they joined in the spaces they are in, and their direct messages. */
  list(account: string): ChatInfo[] {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM chats c LEFT JOIN chat_members me ON me.chat_id = c.id AND me.account_id = ?
         WHERE ((c.kind = 'direct' OR c.meeting_id IS NOT NULL) AND me.account_id IS NOT NULL AND me.left_at IS NULL)
            OR (c.kind <> 'direct' AND c.archived_at IS NULL AND c.space_id IN (SELECT space_id FROM members WHERE account_id = ?)
                AND (c.general = 1 OR (me.account_id IS NOT NULL AND me.left_at IS NULL)))
         ORDER BY c.created_at, c.id`,
      )
      .all(account, account) as unknown as ChatRow[];
    return rows.map((row) => this.info(row, account));
  }

  /** The public rooms of someone's spaces that they are not in (design/chat.md 33): faint in their list, to read and join. */
  joinable(account: string): ChatInfo[] {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM chats c JOIN members s ON s.space_id = c.space_id AND s.account_id = ?1
         WHERE c.kind = 'public' AND c.general = 0 AND c.archived_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM chat_members me WHERE me.chat_id = c.id AND me.account_id = ?1 AND me.left_at IS NULL)
         ORDER BY c.created_at, c.id`,
      )
      .all(account) as unknown as ChatRow[];
    return rows.map((row) => this.info(row, account));
  }

  /** A space's rooms for Browse rooms: every public one, the private ones someone is in, and the archived ones. */
  rooms(account: string, space: string): ChatInfo[] {
    this.spaces.check(space, account);
    const rows = this.db.prepare("SELECT * FROM chats WHERE space_id = ? AND kind <> 'direct' ORDER BY name COLLATE NOCASE").all(space) as unknown as ChatRow[];
    return rows.filter((row) => this.canSee(row, account)).map((row) => this.info(row, account));
  }

  /** One conversation someone sees. */
  one(account: string, id: string): ChatInfo {
    return this.info(this.see(id, account), account);
  }

  /**
   * What changed after a cursor: every conversation someone is in, as it now is (one not there any
   * more was left), the rooms they could join, apart so that an app from before does not take them
   * for theirs, and the messages of those they are in that are new or changed since, in the order
   * they changed. Without a cursor, the conversations alone: their messages come a page at a time.
   */
  changes(account: string, cursor: number | null): { chats: ChatInfo[]; joinable: ChatInfo[]; blocked: Blocked[]; messages: Message[]; cursor: number; full?: true; more?: true } {
    const upTo = this.cursor();
    const chats = this.list(account);
    const joinable = this.joinable(account);
    const blocked = this.blocked(account);
    if (cursor === null || !Number.isFinite(cursor)) return { chats, joinable, blocked, messages: [], cursor: upTo, full: true };
    const ids = chats.filter((chat) => chat.joined).map((chat) => chat.id);
    const rows = ids.length
      ? (this.db.prepare(`SELECT * FROM messages WHERE rev > ? AND rev <= ? AND chat_id IN (${marks(ids.length)}) AND ${SHOWN} ORDER BY rev LIMIT ?`).all(cursor, upTo, ...ids, account, CHANGES_PAGE + 1) as unknown as MessageRow[])
      : [];
    const more = rows.length > CHANGES_PAGE;
    const page = rows.slice(0, CHANGES_PAGE);
    return { chats, joinable, blocked, messages: this.messagesOf(page), cursor: more ? page.at(-1)!.rev : upTo, ...(more && { more: true as const }) };
  }

  /**
   * A page of a conversation's messages, oldest first: the latest, those before or after a place,
   * or those around one message (for a search, a quote or a notification). `older` and `newer`
   * say whether there are more on either side.
   */
  messages(account: string, id: string, query: { before?: number; after?: number; around?: string; limit?: number }): { messages: Message[]; older: boolean; newer: boolean } {
    const chat = this.see(id, account);
    const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(query.limit ?? PAGE)));
    const before = (seq: number, count: number) => (this.db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND seq < ? AND ${SHOWN} ORDER BY seq DESC LIMIT ?`).all(chat.id, seq, account, count) as unknown as MessageRow[]).reverse();
    const after = (seq: number, count: number) => this.db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND seq > ? AND ${SHOWN} ORDER BY seq LIMIT ?`).all(chat.id, seq, account, count) as unknown as MessageRow[];
    let rows: MessageRow[];
    if (query.around !== undefined) {
      const at = this.db.prepare(`SELECT seq FROM messages WHERE id = ? AND chat_id = ? AND ${SHOWN}`).get(query.around, chat.id, account) as { seq: number } | undefined;
      if (!at) throw new Refused(404, 'no-message', 'No such message in this conversation');
      const older = before(at.seq, Math.floor(limit / 2));
      rows = [...older, ...after(at.seq - 1, limit - older.length)];
    } else if (query.after !== undefined) {
      rows = after(query.after, limit);
    } else {
      rows = before(query.before ?? Number.MAX_SAFE_INTEGER, limit);
    }
    // A deleted message keeps its place, so the numbers have no gaps.
    const first = rows[0]?.seq;
    const last = rows.at(-1)?.seq;
    const end = this.lastSeq(chat, account);
    return {
      messages: this.messagesOf(rows),
      older: first !== undefined ? first > 1 : query.after !== undefined && query.after > 0 && chat.last_seq > 0,
      newer: last !== undefined ? last < end : query.before !== undefined && query.before <= end,
    };
  }

  // ---------- rooms and direct messages ----------

  /** A new room in a space, by anyone in it; whoever opens it is in it, with those they bring. */
  openRoom(by: Account, input: { space?: unknown; name?: unknown; topic?: unknown; kind?: unknown; members?: unknown }): ChatInfo {
    const space = typeof input.space === 'string' ? input.space : '';
    this.spaces.check(space, by.id);
    if (this.isPersonal(space)) throw new Refused(403, 'personal', 'A personal space has no rooms');
    if (input.kind !== 'public' && input.kind !== 'private') throw new Refused(400, 'bad-kind', 'A room is public or private');
    const kind: ChatKind = input.kind;
    const name = roomName(input.name);
    const topic = text(input.topic, MAX_TOPIC);
    const people = this.peopleIn(space, input.members, by.id);
    const id = newId();
    const chat = transaction(this.db, () => {
      this.checkName(space, name, null);
      const rev = this.nextRev();
      this.db.prepare('INSERT INTO chats (id, kind, space_id, name, topic, created_by, created_at, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, kind, space, name, topic, by.id, this.now(), rev);
      for (const person of [by.id, ...people]) this.enter(id, person, by.id, rev);
      return this.row(id);
    });
    this.changed(chat);
    return this.info(chat, by.id);
  }

  /**
   * A room's name, topic, whether it is public or private, or archive, by whoever opened it and the
   * space's managers. The general room is public and not archived; an archived room keeps its kind.
   */
  change(by: Account, id: string, input: { name?: unknown; topic?: unknown; kind?: unknown; archived?: unknown }): ChatInfo {
    const chat = this.see(id, by.id);
    if (chat.kind === 'direct') throw new Refused(400, 'direct', 'A direct message has no name');
    notMeeting(chat);
    if (chat.created_by !== by.id && !this.spaces.manages(chat.space_id!, by)) throw new Refused(403, 'not-allowed', 'Only whoever opened the room and the managers of its space change it');
    const name = input.name === undefined ? chat.name : roomName(input.name);
    const topic = input.topic === undefined ? chat.topic : text(input.topic, MAX_TOPIC);
    let kind = chat.kind;
    if (input.kind !== undefined && input.kind !== chat.kind) {
      if (input.kind !== 'public' && input.kind !== 'private') throw new Refused(400, 'bad-kind', 'A room is public or private');
      if (chat.general) throw new Refused(409, 'general', 'Everyone in a space is in its general room');
      if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
      kind = input.kind;
    }
    let archived = chat.archived_at;
    if (input.archived !== undefined) {
      if (input.archived && chat.general) throw new Refused(409, 'general', 'The general room is not archived');
      archived = input.archived ? (chat.archived_at ?? this.now()) : null;
    }
    // Made private, whoever is not in it no longer sees it: they hear that it is gone.
    const before = kind === 'private' && chat.kind === 'public' ? this.spacePeople(chat.space_id!) : [];
    const changed = transaction(this.db, () => {
      if (name.toLowerCase() !== chat.name.toLowerCase()) this.checkName(chat.space_id!, name, chat.id);
      this.db.prepare('UPDATE chats SET name = ?, topic = ?, kind = ?, archived_at = ?, rev = ? WHERE id = ?').run(name, topic, kind, archived, this.nextRev(), chat.id);
      return this.row(chat.id);
    });
    if (before.length) this.tell(before, { type: 'chat', cursor: this.cursor() });
    else this.changed(changed);
    return this.info(changed, by.id);
  }

  /**
   * Deletes a room for everyone, for good (design/chat.md 31): its messages with their files,
   * mentions and reactions, their words in search, and who was in it. Whoever opened it and its
   * space's managers do, archived or not; the general room stays. A file of it that nothing else on
   * the server has (another message, an upload waiting to be sent, a space's file) leaves the disk.
   */
  deleteRoom(by: Account, id: string) {
    const chat = this.see(id, by.id);
    if (chat.kind === 'direct') throw new Refused(400, 'direct', 'A direct message is hidden, not deleted');
    notMeeting(chat);
    if (chat.general) throw new Refused(409, 'general', 'The general room is not deleted');
    if (chat.created_by !== by.id && !this.spaces.manages(chat.space_id!, by)) throw new Refused(403, 'not-allowed', 'Only whoever opened the room and the managers of its space delete it');
    const unused = transaction(this.db, () => this.unused(this.dropRoom(chat.id)));
    for (const hash of unused) this.blobs.remove(hash);
    // Everyone in its space hears it: those in it, and those reading it without being in it.
    this.tell(this.spacePeople(chat.space_id!), { type: 'chat', cursor: this.cursor() });
  }

  /**
   * Deletes a space for everyone, for good (design/spaces.md 10): its rooms as deleteRoom does,
   * the general one too, then its files with their versions, its invites and who was in it. Its
   * managers do; a personal space is not deleted. A file nothing else on the server has leaves the
   * disk. Gives who was in it, for their devices to hear.
   */
  deleteSpace(by: Account, space: string): string[] {
    this.spaces.check(space, by.id);
    this.spaces.checkManager(space, by);
    const people = this.spacePeople(space);
    const unused = transaction(this.db, () => {
      const hashes = (
        this.db.prepare('SELECT hash FROM entries WHERE space_id = ?1 AND hash IS NOT NULL UNION SELECT hash FROM versions WHERE space_id = ?1 AND hash IS NOT NULL').all(space) as { hash: string }[]
      ).map((row) => row.hash);
      for (const room of this.db.prepare('SELECT id FROM chats WHERE space_id = ?').all(space) as { id: string }[]) hashes.push(...this.dropRoom(room.id));
      this.spaces.drop(space);
      return this.unused(hashes);
    });
    for (const hash of unused) this.blobs.remove(hash);
    this.tell(people, { type: 'chat', cursor: this.cursor() });
    return people;
  }

  /**
   * Someone deletes their own account (design/mobile.md 2.8): every message they or their agents
   * sent is deleted as remove does, its place kept; their reactions and uploads go and they leave
   * every conversation; their personal space on the server goes with its files. `erase` takes the
   * account itself off, in the same transaction. A file nothing else on the server has leaves the disk.
   */
  deleteAccount(by: Account, erase: () => void) {
    // Who shares a conversation or a space with them hears it, read before they leave both.
    const people = (
      this.db
        .prepare(
          `SELECT account_id FROM chat_members WHERE chat_id IN (SELECT chat_id FROM chat_members WHERE account_id = ?1)
           UNION SELECT account_id FROM members WHERE space_id IN (SELECT space_id FROM members WHERE account_id = ?1)`,
        )
        .all(by.id) as { account_id: string }[]
    ).map((row) => row.account_id);
    const unused = transaction(this.db, () => {
      const mine = 'SELECT id FROM messages WHERE author_id = ?1 AND guest_id IS NULL AND webhook_id IS NULL AND call_id IS NULL AND deleted_at IS NULL';
      const hashes = (
        this.db
          .prepare(
            `SELECT hash FROM message_files WHERE message_id IN (${mine}) UNION SELECT thumb FROM message_files WHERE message_id IN (${mine})
             UNION SELECT play FROM message_files WHERE message_id IN (${mine}) UNION SELECT preview_image FROM messages WHERE id IN (${mine})
             UNION SELECT hash FROM chat_uploads WHERE account_id = ?1`,
          )
          .all(by.id) as { hash: string | null }[]
      ).flatMap((row) => (row.hash ? [row.hash] : []));
      const ids = (this.db.prepare(mine).all(by.id) as { id: string }[]).map((row) => row.id);
      this.db.prepare(`DELETE FROM messages_fts WHERE rowid IN (SELECT rowid FROM messages WHERE id IN (${mine}))`).run(by.id);
      for (const table of ['message_files', 'mentions', 'reactions']) this.db.prepare(`DELETE FROM ${table} WHERE message_id IN (${mine})`).run(by.id);
      const gone = this.db.prepare("UPDATE messages SET body = '', mentions_room = 0, deleted_at = ?, rev = ?, preview_url = NULL, preview = NULL, preview_image = NULL, preview_state = NULL WHERE id = ?");
      // Each its own rev: changes are read a page at a time in rev's order.
      for (const id of ids) gone.run(this.now(), this.nextRev(), id);
      const reacted = (this.db.prepare('SELECT DISTINCT message_id FROM reactions WHERE account_id = ?').all(by.id) as { message_id: string }[]).map((row) => row.message_id);
      this.db.prepare('DELETE FROM reactions WHERE account_id = ?').run(by.id);
      for (const id of reacted) this.db.prepare('UPDATE messages SET rev = ? WHERE id = ?').run(this.nextRev(), id);
      this.db.prepare('DELETE FROM chat_uploads WHERE account_id = ?').run(by.id);
      for (const { files } of this.db.prepare('SELECT files FROM reports WHERE author_id = ?').all(by.id) as { files: string }[]) {
        hashes.push(...(JSON.parse(files) as ChatFile[]).flatMap((file) => [file.hash, file.thumb, file.play].filter((each): each is string => !!each)));
      }
      this.db.prepare('DELETE FROM reports WHERE author_id = ?').run(by.id);
      this.db.prepare('DELETE FROM blocks WHERE account_id = ?1 OR blocked_id = ?1').run(by.id);
      this.db.prepare('UPDATE chat_members SET left_at = ?, rev = ? WHERE account_id = ? AND left_at IS NULL').run(this.now(), this.nextRev(), by.id);
      for (const { id: space } of this.db.prepare('SELECT id FROM spaces WHERE personal_of = ?').all(by.id) as { id: string }[]) {
        hashes.push(
          ...(
            this.db.prepare('SELECT hash FROM entries WHERE space_id = ?1 AND hash IS NOT NULL UNION SELECT hash FROM versions WHERE space_id = ?1 AND hash IS NOT NULL').all(space) as { hash: string }[]
          ).map((row) => row.hash),
        );
        for (const room of this.db.prepare('SELECT id FROM chats WHERE space_id = ?').all(space) as { id: string }[]) hashes.push(...this.dropRoom(room.id));
        this.spaces.drop(space);
      }
      erase();
      return this.unused(hashes);
    });
    for (const hash of unused) this.blobs.remove(hash);
    this.tell(people, { type: 'chat', cursor: this.cursor() });
  }

  /** Takes a room off the server, in the caller's transaction; gives the files its messages had. */
  private dropRoom(id: string): string[] {
    const inRoom = 'SELECT id FROM messages WHERE chat_id = ?';
    const files = this.db
      .prepare(`SELECT f.hash, f.thumb, f.play, m.author_id FROM message_files f JOIN messages m ON m.id = f.message_id WHERE m.chat_id = ?`)
      .all(id) as { hash: string; thumb: string | null; play: string | null; author_id: string }[];
    this.db.prepare(`DELETE FROM messages_fts WHERE rowid IN (SELECT rowid FROM messages WHERE chat_id = ?)`).run(id);
    for (const table of ['message_files', 'mentions', 'reactions']) this.db.prepare(`DELETE FROM ${table} WHERE message_id IN (${inRoom})`).run(id);
    this.db.prepare('DELETE FROM messages WHERE chat_id = ?').run(id);
    this.db.prepare('DELETE FROM chat_members WHERE chat_id = ?').run(id);
    this.db.prepare('DELETE FROM webhooks WHERE chat_id = ?').run(id);
    this.db.prepare('DELETE FROM connection_rooms WHERE chat_id = ?').run(id);
    this.db.prepare('DELETE FROM chats WHERE id = ?').run(id);
    this.nextRev();
    // What each sender uploaded to send here is no longer theirs to fetch; a file they sent elsewhere they still reach through that message.
    // shortcut: the same content uploaded again and not yet sent loses its upload too; it is sent again from the app.
    for (const file of files) for (const hash of [file.hash, file.thumb]) if (hash) this.db.prepare('DELETE FROM chat_uploads WHERE hash = ? AND account_id = ?').run(hash, file.author_id);
    return files.flatMap((file) => [file.hash, file.thumb, file.play].filter((each): each is string => !!each));
  }

  /** Of these files, the ones nothing on the server has any more. */
  private unused(hashes: string[]): string[] {
    return [...new Set(hashes)].filter((hash) => !this.blobUsed(hash));
  }

  /** Whether a blob is still had by something: a message's file, its picture or copy, a link's card, an upload, a space's file or version. */
  private blobUsed(hash: string): boolean {
    return !!this.db
      .prepare(
        `SELECT 1 FROM message_files WHERE hash = ?1 OR thumb = ?1 OR play = ?1
         UNION ALL SELECT 1 FROM messages WHERE preview_image = ?1
         UNION ALL SELECT 1 FROM chat_uploads WHERE hash = ?1
         UNION ALL SELECT 1 FROM entries WHERE hash = ?1
         UNION ALL SELECT 1 FROM versions WHERE hash = ?1
         UNION ALL SELECT 1 FROM reports WHERE instr(files, ?1) > 0
         LIMIT 1`,
      )
      .get(hash);
  }

  /** Joins a public room. */
  join(by: Account, id: string): ChatInfo {
    const chat = this.see(id, by.id);
    if (chat.kind !== 'public') throw new Refused(400, 'not-public', 'Only a public room is joined; someone in a private one brings others in');
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    if (!chat.general && !this.isIn(chat, by.id)) {
      transaction(this.db, () => {
        this.enter(chat.id, by.id, by.id, this.nextRev());
        this.startRead(chat, by.id);
      });
      this.changed(chat);
    }
    return this.info(chat, by.id);
  }

  /** Brings people of the space into a room, by someone in it; a public one they could join too, and start in the same way. */
  add(by: Account, id: string, accounts: unknown): ChatInfo {
    const chat = this.see(id, by.id);
    if (chat.kind === 'direct') throw new Refused(400, 'direct', 'No one is added to a direct message');
    notMeeting(chat);
    if (!this.isIn(chat, by.id)) throw new Refused(403, 'not-member', 'You are not in this room');
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    const people = this.peopleIn(chat.space_id!, accounts, by.id).filter((person) => !this.isIn(chat, person));
    if (people.length) {
      transaction(this.db, () => {
        const rev = this.nextRev();
        for (const person of people) {
          this.enter(chat.id, person, by.id, rev);
          if (chat.kind === 'public') this.startRead(chat, person);
        }
      });
      this.changed(chat);
    }
    return this.info(chat, by.id);
  }

  /**
   * Leaves a room, or takes someone out of it: whoever opened it and its space's managers do. No one
   * leaves the general room, nor a direct message, which is hidden instead. Someone taken out of a
   * public room still sees it, and may join it again.
   */
  leave(by: Account, id: string, account: string) {
    const chat = this.see(id, by.id);
    if (chat.kind === 'direct') throw new Refused(400, 'direct', 'A direct message is hidden, not left');
    notMeeting(chat);
    if (chat.general) throw new Refused(409, 'general', 'Everyone in a space is in its general room');
    if (account !== by.id) {
      if (chat.created_by !== by.id && !this.spaces.manages(chat.space_id!, by)) throw new Refused(403, 'not-allowed', 'Only whoever opened the room and the managers of its space take people out');
      if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    }
    if (!this.isIn(chat, account)) return;
    const before = this.listeners(chat);
    transaction(this.db, () => this.db.prepare('UPDATE chat_members SET left_at = ?, rev = ? WHERE chat_id = ? AND account_id = ?').run(this.now(), this.nextRev(), chat.id, account));
    this.tell(before, { type: 'chat', cursor: this.cursor() });
  }

  /** Someone's own way with a conversation: what it tells them, and a direct message hidden from their list. */
  setMine(by: Account, id: string, input: { notify?: unknown; hidden?: unknown; mutedUntil?: unknown }): ChatInfo {
    const chat = this.see(id, by.id);
    if (!this.isIn(chat, by.id)) throw new Refused(403, 'not-member', 'You are not in this conversation');
    const me = this.member(chat.id, by.id);
    let notify = me?.notify ?? null;
    if (input.notify !== undefined) {
      if (input.notify !== null && input.notify !== 'all' && input.notify !== 'mentions' && input.notify !== 'off') throw new Refused(400, 'bad-notify', 'A conversation tells you of all, of mentions, or of nothing');
      notify = input.notify;
    }
    // A choice made ends a mute for a while; a mute for a while keeps the choice to come back to.
    let mutedUntil = input.notify !== undefined ? null : (me?.muted_until ?? null);
    if (input.mutedUntil !== undefined) {
      const until = input.mutedUntil;
      if (until !== null && (typeof until !== 'number' || !Number.isFinite(until) || until <= this.now() || until > this.now() + MUTE_MAX_MS)) throw new Refused(400, 'bad-mute', 'A conversation is muted until a time in the next seven days');
      mutedUntil = until;
    }
    let hidden = me?.hidden ?? 0;
    if (input.hidden !== undefined) {
      if (chat.kind !== 'direct') throw new Refused(400, 'not-direct', 'Only a direct message is hidden; a room is left');
      hidden = input.hidden ? 1 : 0;
    }
    transaction(this.db, () => {
      const rev = this.nextRev();
      this.enter(chat.id, by.id, by.id, rev);
      this.db.prepare('UPDATE chat_members SET notify = ?, hidden = ?, muted_until = ?, rev = ? WHERE chat_id = ? AND account_id = ?').run(notify, hidden, mutedUntil, rev, chat.id, by.id);
    });
    this.tell([by.id], { type: 'chat', cursor: this.cursor() });
    return this.info(chat, by.id);
  }

  /**
   * The direct message with these people: the one there is, or a new one. They share a space with
   * whoever opens it; a group has nine people at most and keeps them.
   */
  direct(by: Account, people: unknown): ChatInfo {
    const ids = [...new Set(Array.isArray(people) ? people.filter((each): each is string => typeof each === 'string' && each !== by.id) : [])];
    if (!ids.length) throw new Refused(400, 'no-people', 'A direct message is with someone');
    if (ids.length + 1 > MAX_GROUP) throw new Refused(422, 'too-many-people', `A direct message has ${MAX_GROUP} people at most; a room has more`);
    for (const id of ids) {
      if (!this.db.prepare('SELECT 1 FROM accounts WHERE id = ? AND disabled_at IS NULL').get(id)) throw new Refused(404, 'no-account', 'No such person on this server');
      const shared = this.db
        .prepare('SELECT 1 FROM members a JOIN members b ON b.space_id = a.space_id JOIN spaces s ON s.id = a.space_id WHERE a.account_id = ? AND b.account_id = ? AND s.personal_of IS NULL')
        .get(by.id, id);
      if (!shared) throw new Refused(403, 'not-shared', 'You write to those you share a space with');
    }
    const key = [by.id, ...ids].sort().join(' ');
    const there = this.db.prepare('SELECT * FROM chats WHERE direct_key = ?').get(key) as unknown as ChatRow | undefined;
    if (there) {
      if (this.member(there.id, by.id)?.hidden) return this.setMine(by, there.id, { hidden: false });
      return this.info(there, by.id);
    }
    const chat = transaction(this.db, () => {
      const id = newId();
      const rev = this.nextRev();
      this.db.prepare("INSERT INTO chats (id, kind, direct_key, created_by, created_at, rev) VALUES (?, 'direct', ?, ?, ?, ?)").run(id, key, by.id, this.now(), rev);
      for (const person of [by.id, ...ids]) this.enter(id, person, by.id, rev);
      // Someone who blocked them hears nothing of it: it is not in their list.
      if (ids.length === 1 && this.blocks(ids[0]!, by.id)) this.db.prepare('UPDATE chat_members SET hidden = 1 WHERE chat_id = ? AND account_id = ?').run(id, ids[0]!);
      return this.row(id);
    });
    this.changed(chat);
    return this.info(chat, by.id);
  }

  /**
   * A person's direct message with one of their own agents (design/agent-wake.md 14): theirs alone,
   * made once. What they write there wakes the agent; what it writes there tells them.
   */
  agentDirect(owner: string, agent: string): ChatInfo {
    if (!isAgentId(agent) || ownerOf(agent) !== owner) throw new Refused(403, 'not-yours', 'A direct message is with an agent of your own');
    const key = `agent:${agent}`;
    const there = this.db.prepare('SELECT * FROM chats WHERE direct_key = ?').get(key) as unknown as ChatRow | undefined;
    if (there) return this.info(there, owner);
    const chat = transaction(this.db, () => {
      const id = newId();
      const rev = this.nextRev();
      this.db.prepare("INSERT INTO chats (id, kind, direct_key, agent_id, created_by, created_at, rev) VALUES (?, 'direct', ?, ?, ?, ?, ?)").run(id, key, agent, owner, this.now(), rev);
      this.enter(id, owner, owner, rev);
      return this.row(id);
    });
    this.changed(chat);
    return this.info(chat, owner);
  }

  /** Someone taken out of a space or off the server leaves the rooms of the spaces they are no longer in, so a way back does not bring them back. */
  leftSpaces(account: string) {
    const rows = this.db
      .prepare(
        `SELECT c.* FROM chat_members cm JOIN chats c ON c.id = cm.chat_id
         WHERE cm.account_id = ? AND cm.left_at IS NULL AND c.kind <> 'direct' AND c.space_id NOT IN (SELECT space_id FROM members WHERE account_id = ?)`,
      )
      .all(account, account) as unknown as ChatRow[];
    if (rows.length) {
      transaction(this.db, () => {
        const rev = this.nextRev();
        for (const chat of rows) this.db.prepare('UPDATE chat_members SET left_at = ?, rev = ? WHERE chat_id = ? AND account_id = ?').run(this.now(), rev, chat.id, account);
      });
    }
    this.tell([account], { type: 'chat', cursor: this.cursor() });
  }

  /** Someone came into a space or went out of it: everyone in it hears that its general room's people changed. */
  spaceChanged(space: string) {
    this.tell(this.spacePeople(space), { type: 'chat', cursor: this.cursor() });
  }

  // ---------- messages ----------

  /**
   * Writes a message. Its id is the one the app made for it, so that a message sent again after a
   * lost answer is written once. A forwarded message takes the body and files of the one it
   * forwards; a reply is to a message of the same conversation.
   */
  send(by: Account, id: string, input: { id?: unknown; body?: unknown; replyTo?: unknown; files?: unknown; forwardOf?: unknown }, agent: string | null = null): Message {
    const messageId = typeof input.id === 'string' && MESSAGE_ID.test(input.id) ? input.id : '';
    if (!messageId) throw new Refused(400, 'bad-message', 'A message needs an id of its own');
    const there = this.messageRow(messageId);
    if (there) {
      if (there.chat_id === id && there.author_id === by.id) return this.messagesOf([there])[0]!;
      throw new Refused(409, 'message-exists', 'Another message has this id');
    }
    const chat = this.see(id, by.id);
    this.checkWrite(chat, by.id);
    let body = typeof input.body === 'string' ? input.body : '';
    let files = this.filesFrom(input.files, by.id);
    let forward: { of: string; from: string } | null = null;
    if (input.forwardOf !== undefined && input.forwardOf !== null) {
      const source = typeof input.forwardOf === 'string' ? this.messageRow(input.forwardOf) : undefined;
      if (!source || source.deleted_at !== null) throw new Refused(404, 'no-message', 'No such message to forward');
      this.notCall(source);
      const from = this.see(source.chat_id, by.id);
      body = source.body;
      files = this.filesOf([source.id]).get(source.id) ?? [];
      forward = {
        of: source.id,
        from: JSON.stringify({ chat: from.id, kind: from.kind, name: from.kind === 'direct' ? '' : from.name, author: source.author_id, authorName: this.webhookName(source.webhook_id) ?? this.nameOf(source.author_id) }),
      };
    }
    if (body.length > MAX_BODY) throw new Refused(422, 'too-long', `A message has ${MAX_BODY} characters at most`);
    this.checkWords(body);
    if (!body.trim() && !files.length) throw new Refused(400, 'empty', 'A message has something in it');
    const replyTo = typeof input.replyTo === 'string' ? input.replyTo : null;
    if (replyTo !== null && this.messageRow(replyTo)?.chat_id !== chat.id) throw new Refused(404, 'no-message', 'No such message to reply to in this conversation');
    if (replyTo !== null) this.notCall(this.messageRow(replyTo));
    this.takeTurn(by.id);
    const mentions = this.mentionsIn(body, chat, by.id);
    const roomMention = chat.kind !== 'direct' && ROOM_LINK.test(body);
    const link = this.links ? previewLink(linksIn(body)) : null;
    const keptFrom = this.keptFrom(chat, by.id);
    const row = transaction(this.db, () => {
      const rev = this.nextRev();
      const seq = (this.db.prepare('SELECT last_seq FROM chats WHERE id = ?').get(chat.id) as { last_seq: number }).last_seq + 1;
      this.db.prepare('UPDATE chats SET last_seq = ? WHERE id = ?').run(seq, chat.id);
      this.db
        .prepare('INSERT INTO messages (id, chat_id, seq, author_id, agent_id, body, mentions_room, reply_to, forward_of, forward_from, created_at, rev, preview_url, preview_state, kept_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(messageId, chat.id, seq, by.id, agent, body, roomMention ? 1 : 0, replyTo, forward?.of ?? null, forward?.from ?? null, this.now(), rev, link, link ? 'looking' : null, keptFrom);
      this.writeFiles(messageId, files);
      this.writeMentions(messageId, mentions);
      this.index(messageId);
      // Who wrote it has read up to it, unless their agent wrote it: an agent reads nothing for them
      // (design/chat.md, 9). A hidden direct message comes back to everyone in it.
      this.enter(chat.id, by.id, by.id, rev);
      if (agent === null) this.db.prepare('UPDATE chat_members SET read_seq = MAX(read_seq, ?), rev = ? WHERE chat_id = ? AND account_id = ?').run(seq, rev, chat.id, by.id);
      if (chat.kind === 'direct') this.db.prepare('UPDATE chat_members SET hidden = 0, rev = ? WHERE chat_id = ? AND hidden = 1 AND account_id IS NOT ?').run(rev, chat.id, keptFrom);
      return this.messageRow(messageId)!;
    });
    const told = this.told(chat, row);
    this.onSent?.(chat.id, row.id);
    if (told.files.some((file) => file.preparing)) void this.videos?.kick();
    if (link) void this.links?.kick();
    return told;
  }

  /**
   * A guest's words in a meeting's chat while they are in its call (design/calls.md 3.6): text only,
   * written in the name of whoever let them in, with the guest's own; it tells no one, as the
   * meeting's chat never does.
   */
  guestMessage(id: string, author: string, guest: string, body: string): Message {
    const chat = this.row(id);
    if (!chat?.meeting_id) throw new Refused(404, 'no-chat', 'No such conversation');
    if (body.length > MAX_BODY) throw new Refused(422, 'too-long', `A message has ${MAX_BODY} characters at most`);
    if (!body.trim()) throw new Refused(400, 'empty', 'A message has something in it');
    this.checkWords(body);
    const row = transaction(this.db, () => {
      const rev = this.nextRev();
      const seq = (this.db.prepare('SELECT last_seq FROM chats WHERE id = ?').get(chat.id) as { last_seq: number }).last_seq + 1;
      const messageId = randomBytes(12).toString('base64url');
      this.db.prepare('UPDATE chats SET last_seq = ? WHERE id = ?').run(seq, chat.id);
      this.db.prepare('INSERT INTO messages (id, chat_id, seq, author_id, guest_id, body, created_at, rev) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(messageId, chat.id, seq, author, guest, body, this.now(), rev);
      this.index(messageId);
      return this.messageRow(messageId)!;
    });
    return this.told(chat, row);
  }

  // ---------- webhooks (design/chat.md 35) ----------

  /** A room whose webhooks and apps someone sees and changes: whoever opened it and its space's managers; in the general room, the managers. */
  hookRoom(by: Account, id: string): ChatRow {
    const chat = this.see(id, by.id);
    if (chat.kind === 'direct') throw new Refused(400, 'direct', 'Only a room has webhooks');
    notMeeting(chat);
    if ((chat.general || chat.created_by !== by.id) && !this.spaces.manages(chat.space_id!, by)) throw new Refused(403, 'not-allowed', 'Only whoever opened the room and the managers of its space see its webhooks and apps');
    return chat;
  }

  webhooks(by: Account, id: string): Webhook[] {
    const chat = this.hookRoom(by, id);
    return this.db
      .prepare('SELECT id, name, added_by AS addedBy, added_at AS addedAt, used_at AS usedAt FROM webhooks WHERE chat_id = ? AND key_hash IS NOT NULL ORDER BY added_at, rowid')
      .all(chat.id) as unknown as Webhook[];
  }

  /** Adds a webhook; its key is given here and never again. */
  addWebhook(by: Account, id: string, input: { name?: unknown }): { webhook: Webhook; key: string } {
    const chat = this.hookRoom(by, id);
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    const name = typeof input.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
    if (!name || name.length > MAX_NAME) throw new Refused(400, 'bad-name', `A webhook has a name of ${MAX_NAME} characters at most`);
    const key = randomBytes(32).toString('base64url');
    const webhook: Webhook = { id: `wh-${randomBytes(8).toString('hex')}`, name, addedBy: by.id, addedAt: this.now(), usedAt: null };
    this.db.prepare('INSERT INTO webhooks (id, chat_id, name, key_hash, added_by, added_at) VALUES (?, ?, ?, ?, ?, ?)').run(webhook.id, chat.id, name, digestOf(key), by.id, webhook.addedAt);
    return { webhook, key };
  }

  /** Ends a webhook's key; what it wrote stays, under its name. */
  removeWebhook(by: Account, id: string, webhook: string) {
    const chat = this.hookRoom(by, id);
    this.db.prepare('UPDATE webhooks SET key_hash = NULL WHERE id = ? AND chat_id = ?').run(webhook, chat.id);
  }

  /** The webhook a key belongs to. */
  webhookOf(key: string): { id: string; chat_id: string; added_by: string } {
    const found = this.db.prepare('SELECT id, chat_id, added_by FROM webhooks WHERE key_hash = ?').get(digestOf(key)) as { id: string; chat_id: string; added_by: string } | undefined;
    if (!found) throw new Refused(404, 'no-webhook', 'No webhook has this address; it may have been removed');
    return found;
  }

  /**
   * What another app says in a room by its webhook: words only, `@Name` and `@room` in them made
   * mentions as an agent's are. It tells everyone in the room, whoever added it too, and wakes no agent.
   */
  webhookMessage(key: string, words: unknown): Message {
    const hook = this.webhookOf(key);
    return this.hooked(hook, this.row(hook.chat_id), words, []);
  }

  private hooked(hook: { id: string; added_by: string }, chat: ChatRow, words: unknown, files: ChatFile[]): Message {
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    if (typeof words !== 'string' || !words.trim()) throw new Refused(400, 'empty', 'Send JSON with the message in "text"');
    const body = withMentions(words, this.listeners(chat).map((id) => ({ id, name: this.nameOf(id) })), true);
    if (body.length > MAX_BODY) throw new Refused(422, 'too-long', `A message has ${MAX_BODY} characters at most`);
    this.takeTurn(hook.id);
    const mentions = this.mentionsIn(body, chat, null);
    const link = this.links ? previewLink(linksIn(body)) : null;
    const row = transaction(this.db, () => {
      const rev = this.nextRev();
      const { last_seq: seq } = this.db.prepare('UPDATE chats SET last_seq = last_seq + 1 WHERE id = ? RETURNING last_seq').get(chat.id) as { last_seq: number };
      const messageId = `m-${randomUUID()}`;
      this.db
        .prepare('INSERT INTO messages (id, chat_id, seq, author_id, webhook_id, body, mentions_room, created_at, rev, preview_url, preview_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(messageId, chat.id, seq, hook.added_by, hook.id, body, ROOM_LINK.test(body) ? 1 : 0, this.now(), rev, link, link ? 'looking' : null);
      this.writeMentions(messageId, mentions);
      this.writeFiles(messageId, files);
      this.index(messageId);
      this.db.prepare('UPDATE webhooks SET used_at = ? WHERE id = ?').run(this.now(), hook.id);
      return this.messageRow(messageId)!;
    });
    const told = this.told(chat, row);
    this.onSent?.(chat.id, row.id);
    if (link) void this.links?.kick();
    return told;
  }

  // ---------- apps let into a space (design/chat.md 36) ----------

  /** The rooms an app posts in: its spaces' public ones, and the private ones it was added to. */
  private appRows(connection: string): (ChatRow & { let_by: string })[] {
    return this.db
      .prepare(
        `SELECT c.*, s.added_by AS let_by FROM chats c JOIN connection_spaces s ON s.space_id = c.space_id
         WHERE s.connection_id = ?1 AND c.meeting_id IS NULL
           AND (c.kind = 'public' OR (c.kind = 'private' AND EXISTS (SELECT 1 FROM connection_rooms r WHERE r.connection_id = ?1 AND r.chat_id = c.id)))
         ORDER BY c.general DESC, c.name COLLATE NOCASE`,
      )
      .all(connection) as unknown as (ChatRow & { let_by: string })[];
  }

  /** The same as the app reads them: their names and how many people are in each, and nothing of what is written there. */
  appRooms(connection: string): { id: string; name: string; kind: 'public' | 'private'; space: { id: string; name: string }; people: number }[] {
    const names = new Map<string, string>();
    const spaceName = (id: string) => names.get(id) ?? (names.set(id, (this.db.prepare('SELECT name FROM spaces WHERE id = ?').get(id) as { name: string }).name), names.get(id)!);
    return this.appRows(connection)
      .filter((chat) => chat.archived_at === null)
      .map((chat) => ({ id: chat.id, name: chat.name, kind: chat.kind as 'public' | 'private', space: { id: chat.space_id!, name: spaceName(chat.space_id!) }, people: this.listeners(chat).length }));
  }

  /** What an app says in one of its rooms: words and files it uploaded, under its name, as a webhook's message is kept. */
  appMessage(app: { id: string; name: string }, room: string, input: { text?: unknown; files?: unknown }): Message {
    const chat = this.appRows(app.id).find((each) => each.id === room);
    if (!chat) throw new Refused(404, 'no-room', 'This app cannot post in this room');
    const files = this.filesFrom(input.files, app.id);
    const hook = `wh-${randomBytes(8).toString('hex')}`;
    this.db
      .prepare('INSERT INTO webhooks (id, chat_id, name, added_by, added_at, connection_id) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .run(hook, chat.id, app.name, chat.let_by, this.now(), app.id);
    const row = this.db.prepare('SELECT id, added_by FROM webhooks WHERE connection_id = ? AND chat_id = ?').get(app.id, chat.id) as { id: string; added_by: string };
    return this.hooked(row, chat, input.text, files);
  }

  /** A file an app will post: its own to attach for an hour, since it may be going to several rooms; what no message took by then leaves the disk. */
  appUpload(app: string, taken: Taken): { hash: string; size: number } {
    const done = this.upload(app, taken);
    const old = this.db.prepare('DELETE FROM chat_uploads WHERE account_id = ? AND at < ? RETURNING hash').all(app, this.now() - APP_UPLOAD_MS) as { hash: string }[];
    for (const hash of this.unused(old.map((row) => row.hash))) this.blobs.remove(hash);
    return done;
  }

  /** The name a webhook's message is under; null for a message no webhook wrote. */
  private webhookName(id: string | null): string | null {
    return id === null ? null : ((this.db.prepare('SELECT name FROM webhooks WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? 'Webhook');
  }

  /** Changes a message's text, by whoever wrote it. A forwarded message is someone else's words, and stays. */
  edit(by: Account, messageId: string, input: { body?: unknown }): Message {
    const message = this.found(messageId);
    const chat = this.see(message.chat_id, by.id);
    this.notCall(message);
    if (message.author_id !== by.id || message.agent_id !== null || message.guest_id !== null || message.webhook_id !== null) throw new Refused(403, 'not-yours', 'You change your own messages');
    if (message.deleted_at !== null) throw new Refused(410, 'deleted', 'This message was deleted');
    if (message.forward_of !== null) throw new Refused(409, 'forwarded', 'A forwarded message stays as it was');
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    const body = typeof input.body === 'string' ? input.body : '';
    if (body.length > MAX_BODY) throw new Refused(422, 'too-long', `A message has ${MAX_BODY} characters at most`);
    this.checkWords(body);
    if (!body.trim() && !this.filesOf([message.id]).get(message.id)?.length) throw new Refused(400, 'empty', 'A message has something in it; delete it instead');
    const mentions = this.mentionsIn(body, chat, message.author_id);
    const roomMention = chat.kind !== 'direct' && ROOM_LINK.test(body);
    // Another first link is read anew; the same one keeps its card, or that it was taken off.
    const link = this.links ? previewLink(linksIn(body)) : message.preview_url;
    const relink = link !== message.preview_url;
    const row = transaction(this.db, () => {
      this.db.prepare('UPDATE messages SET body = ?, mentions_room = ?, edited_at = ?, rev = ?, kept_from = COALESCE(kept_from, ?) WHERE id = ?').run(body, roomMention ? 1 : 0, this.now(), this.nextRev(), this.keptFrom(chat, by.id), message.id);
      if (relink) this.db.prepare('UPDATE messages SET preview_url = ?, preview = NULL, preview_image = NULL, preview_state = ? WHERE id = ?').run(link, link ? 'looking' : null, message.id);
      this.db.prepare('DELETE FROM mentions WHERE message_id = ?').run(message.id);
      this.writeMentions(message.id, mentions);
      this.index(message.id);
      return this.messageRow(message.id)!;
    });
    if (relink && link) void this.links?.kick();
    return this.told(chat, row);
  }

  /** Takes a link's card off a message, by whoever wrote it; the link stays. */
  removePreview(by: Account, messageId: string): Message {
    const message = this.found(messageId);
    const chat = this.see(message.chat_id, by.id);
    if (message.author_id !== by.id) throw new Refused(403, 'not-yours', 'You change your own messages');
    if (message.deleted_at !== null) throw new Refused(410, 'deleted', 'This message was deleted');
    if (message.preview_state === 'removed' || message.preview_url === null) return this.messagesOf([message])[0]!;
    const row = transaction(this.db, () => {
      this.db.prepare("UPDATE messages SET preview = NULL, preview_image = NULL, preview_state = 'removed', rev = ? WHERE id = ?").run(this.nextRev(), message.id);
      return this.messageRow(message.id)!;
    });
    return this.told(chat, row);
  }

  /**
   * Deletes a message: its text and files go, its place stays, so that what answered it still
   * makes sense. Whoever wrote it deletes it; in a room, the space's managers too.
   */
  remove(by: Account, messageId: string): Message {
    const message = this.found(messageId);
    const chat = this.see(message.chat_id, by.id);
    const manager = chat.kind !== 'direct' && chat.space_id !== null && this.spaces.manages(chat.space_id, by);
    this.notCall(message);
    if (message.author_id !== by.id && !manager) throw new Refused(403, 'not-yours', 'You delete your own messages');
    return this.erase(chat, message);
  }

  private erase(chat: ChatRow, message: MessageRow): Message {
    if (message.deleted_at !== null) return this.messagesOf([message])[0]!;
    const row = transaction(this.db, () => {
      this.db.prepare("UPDATE messages SET body = '', mentions_room = 0, deleted_at = ?, rev = ?, preview_url = NULL, preview = NULL, preview_image = NULL, preview_state = NULL WHERE id = ?").run(this.now(), this.nextRev(), message.id);
      for (const table of ['message_files', 'mentions', 'reactions']) this.db.prepare(`DELETE FROM ${table} WHERE message_id = ?`).run(message.id);
      this.index(message.id);
      return this.messageRow(message.id)!;
    });
    return this.told(chat, row);
  }

  // ---------- report and block (design/chat.md 37) ----------

  /** Whether someone blocked another. */
  blocks(account: string, other: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM blocks WHERE account_id = ? AND blocked_id = ?').get(account, other);
  }

  /** Whom someone blocked, the latest first. */
  blocked(account: string): Blocked[] {
    const rows = this.db.prepare('SELECT blocked_id FROM blocks WHERE account_id = ? ORDER BY at DESC, rowid DESC').all(account) as { blocked_id: string }[];
    return rows.map((row) => ({ id: row.blocked_id, name: this.nameOf(row.blocked_id) }));
  }

  /** Blocks someone, or unblocks them; the person's other devices hear it, whom they blocked does not. */
  block(by: Account, other: string, on: boolean): Blocked[] {
    if (on) {
      if (other === by.id) throw new Refused(400, 'yourself', 'You cannot block yourself');
      if (!this.db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(other)) throw new Refused(404, 'no-account', 'No such person on this server');
      this.db.prepare('INSERT INTO blocks (account_id, blocked_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(by.id, other, this.now());
    } else this.db.prepare('DELETE FROM blocks WHERE account_id = ? AND blocked_id = ?').run(by.id, other);
    this.tell([by.id], { type: 'chat', cursor: this.cursor() });
    return this.blocked(by.id);
  }

  /** Whom a message written now is held back from: the other of a direct message of two, who blocked whoever writes. */
  private keptFrom(chat: ChatRow, author: string): string | null {
    if (chat.kind !== 'direct' || chat.agent_id) return null;
    const others = this.listeners(chat).filter((each) => each !== author);
    return others.length === 1 && this.blocks(others[0]!, author) ? others[0]! : null;
  }

  /** Whom a message was held back from as it was written, if anyone. */
  heldBackFrom(messageId: string): string | null {
    return this.messageRow(messageId)?.kept_from ?? null;
  }

  /** The place of the last message someone sees in a conversation. */
  private lastSeq(chat: ChatRow, account: string): number {
    if (chat.kind !== 'direct') return chat.last_seq;
    return (this.db.prepare(`SELECT COALESCE(MAX(seq), 0) AS seq FROM messages WHERE chat_id = ? AND ${SHOWN}`).get(chat.id, account) as { seq: number }).seq;
  }

  /** The words a message may not have, as the owner or an admin wrote them. */
  words(): string[] {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = 'chat_words'").get() as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as string[]) : [];
  }

  setWords(by: Account, input: unknown): string[] {
    handles(by);
    if (!Array.isArray(input) || input.length > MAX_WORDS || input.some((each) => typeof each !== 'string' || each.length > 100)) throw new Refused(400, 'bad-words', `Words are a list of ${MAX_WORDS} at most`);
    const words = [...new Map((input as string[]).map((each) => each.trim().replace(/\s+/g, ' ')).filter((each) => /[\p{L}\p{N}]/u.test(each)).map((each) => [fold(each), each])).values()];
    this.db.prepare("INSERT INTO meta (key, value) VALUES ('chat_words', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(JSON.stringify(words));
    return words;
  }

  /** Refuses what has a word not allowed, naming it: a whole word, in either case, with or without its accents. */
  private checkWords(body: string) {
    const words = this.words();
    if (!words.length) return;
    const said = fold(textOf(body)).replace(/\s+/g, ' ');
    const found = words.find((word) => new RegExp(`(?<![\\p{L}\\p{N}])${fold(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(said));
    if (found) throw new Refused(422, 'word', `“${found}” is not allowed on this server`);
  }

  /** Who hears of a report: the owner and the admins, but not one of them it is about; the owner when no one else is left. */
  private handlers(about: string | null): { id: string; name: string }[] {
    const all = this.db.prepare("SELECT id, name, email, role FROM accounts WHERE role IN ('owner', 'admin') AND disabled_at IS NULL ORDER BY role = 'admin', name").all() as { id: string; name: string; email: string; role: string }[];
    const others = all.filter((each) => each.id !== about);
    return (others.length ? others : all).map((each) => ({ id: each.id, name: each.name || each.email }));
  }

  private reportable(by: Account, messageId: string): { message: MessageRow; chat: ChatRow } {
    const message = this.found(messageId);
    const chat = this.see(message.chat_id, by.id);
    if (message.kept_from === by.id) throw new Refused(404, 'no-message', 'No such message');
    this.notCall(message);
    if (message.author_id === by.id && personal(message)) throw new Refused(400, 'yours', 'You report what others wrote');
    if (message.deleted_at !== null) throw new Refused(410, 'deleted', 'This message was deleted');
    return { message, chat };
  }

  /** Who a report of this message would go to, for the window that sends it. */
  reportTo(by: Account, messageId: string): { id: string; name: string }[] {
    const { message } = this.reportable(by, messageId);
    return this.handlers(personal(message) ? message.author_id : null);
  }

  /** Reports a message with a copy of it; the same person's second report of it takes the first's place. Tells those it goes to. */
  report(by: Account, messageId: string, input: { reason?: unknown; note?: unknown }) {
    const { message, chat } = this.reportable(by, messageId);
    const reason = REASONS[String(input.reason)];
    if (!reason) throw new Refused(400, 'bad-reason', 'A report says why');
    const author = personal(message) ? message.author_id : null;
    const guest = message.guest_id && (this.db.prepare('SELECT name FROM guests WHERE id = ?').get(message.guest_id) as { name: string } | undefined)?.name;
    const name = this.webhookName(message.webhook_id) ?? (guest || this.nameOf(message.author_id));
    const place = chat.kind === 'direct' ? null : chat.meeting_id ? chat.name : [`#${chat.name}`, this.spaceName(chat)].filter(Boolean).join(' · ');
    const again = this.db.prepare('SELECT 1 FROM reports WHERE message_id = ? AND reported_by = ?').get(message.id, by.id);
    this.takeTurn(by.id);
    this.db
      .prepare(
        `INSERT INTO reports (id, message_id, author_id, author_name, place, body, files, sent_at, reported_by, reason, note, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (message_id, reported_by) DO UPDATE SET body = excluded.body, files = excluded.files, reason = excluded.reason, note = excluded.note, at = excluded.at`,
      )
      .run(newId(), message.id, author, name, place, message.body, JSON.stringify(this.filesOf([message.id]).get(message.id) ?? []), message.created_at, by.id, String(input.reason), text(input.note, 1000).trim(), this.now());
    if (again) return;
    const body = `${name} in ${place ?? 'a direct message'} · ${reason}`;
    for (const each of this.handlers(author)) if (each.id !== by.id) this.onReport?.(each.id, { title: `${this.nameOf(by.id)} reported a message`, body, message: message.id });
  }

  /** Tells someone who looks at reports of a new one: the notifications' part. */
  onReport: ((account: string, notice: { title: string; body: string; message: string }) => void) | null = null;

  /** The reports open, a message once with everyone who reported it, the latest first; none for who does not look at them. */
  private reportsFor(account: string): Report[] {
    const rows = this.db.prepare('SELECT r.*, m.deleted_at IS NOT NULL OR m.id IS NULL AS gone FROM reports r LEFT JOIN messages m ON m.id = r.message_id ORDER BY r.at DESC, r.rowid DESC').all() as unknown as (ReportRow & { gone: number })[];
    const out = new Map<string, Report>();
    for (const row of rows) {
      if (!this.handlers(row.author_id).some((each) => each.id === account)) continue;
      const report = out.get(row.message_id) ?? {
        message: row.message_id,
        author: row.author_id,
        authorName: row.author_name,
        place: row.place,
        body: row.body,
        files: JSON.parse(row.files) as ChatFile[],
        at: row.sent_at,
        deleted: row.gone === 1,
        by: [],
      };
      report.by.push({ id: row.reported_by, name: this.nameOf(row.reported_by) || 'Someone', reason: row.reason, note: row.note });
      out.set(row.message_id, report);
    }
    return [...out.values()];
  }

  reports(by: Account): Report[] {
    handles(by);
    return this.reportsFor(by.id);
  }

  /** A reported message this person may act on; one about themselves is not there for them. */
  private reported(by: Account, messageId: string) {
    if (!this.reports(by).some((each) => each.message === messageId)) throw new Refused(404, 'no-report', 'No such report');
  }

  /** Deletes a reported message wherever it is, in a direct message too; the report stays until it is closed. */
  removeReported(by: Account, messageId: string) {
    this.reported(by, messageId);
    const message = this.messageRow(messageId);
    if (message) this.erase(this.row(message.chat_id), message);
  }

  /** Closes a message's reports: its copy goes, and a file nothing else has leaves the disk. */
  closeReport(by: Account, messageId: string) {
    this.reported(by, messageId);
    const files = (this.db.prepare('SELECT files FROM reports WHERE message_id = ?').all(messageId) as { files: string }[]).flatMap((row) => JSON.parse(row.files) as ChatFile[]);
    const gone = transaction(this.db, () => {
      this.db.prepare('DELETE FROM reports WHERE message_id = ?').run(messageId);
      return this.unused(files.flatMap((file) => [file.hash, file.thumb, file.play].filter((each): each is string => !!each)));
    });
    for (const hash of gone) this.blobs.remove(hash);
  }

  /** Puts a reaction on a message, or takes it off. */
  react(by: Account, messageId: string, emoji: string, on: boolean): Message {
    if (!EMOJI.test(emoji)) throw new Refused(400, 'bad-emoji', 'A reaction is an emoji');
    const message = this.found(messageId);
    const chat = this.see(message.chat_id, by.id);
    if (!this.isIn(chat, by.id)) throw new Refused(403, 'not-member', 'Join the room to react in it');
    this.notCall(message);
    if (message.deleted_at !== null) throw new Refused(410, 'deleted', 'This message was deleted');
    const row = transaction(this.db, () => {
      const done = on
        ? this.db.prepare('INSERT INTO reactions (message_id, account_id, emoji, at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(message.id, by.id, emoji, this.now())
        : this.db.prepare('DELETE FROM reactions WHERE message_id = ? AND account_id = ? AND emoji = ?').run(message.id, by.id, emoji);
      if (Number(done.changes) > 0) this.db.prepare('UPDATE messages SET rev = ? WHERE id = ?').run(this.nextRev(), message.id);
      return this.messageRow(message.id)!;
    });
    if (row.rev === message.rev) return this.messagesOf([row])[0]!;
    // One put on: the live channel says by whom, for the desktop's notification, and the push hears of it.
    const reacted = on ? { by: by.id, emoji } : undefined;
    const told = this.told(chat, row, reacted);
    if (reacted) this.onReacted?.(chat.id, row.id, by.id, emoji);
    return told;
  }

  /** Someone read up to a message; never back. Their other devices hear it, and in a direct message the others, for Seen. */
  read(by: Account, id: string, seq: unknown): ChatInfo {
    const chat = this.see(id, by.id);
    const upTo = Math.min(chat.last_seq, Math.max(0, Math.floor(Number(seq) || 0)));
    if (this.isIn(chat, by.id) && (this.member(chat.id, by.id)?.read_seq ?? 0) < upTo) {
      transaction(this.db, () => {
        const rev = this.nextRev();
        this.enter(chat.id, by.id, by.id, rev);
        this.db.prepare('UPDATE chat_members SET read_seq = MAX(read_seq, ?), rev = ? WHERE chat_id = ? AND account_id = ?').run(upTo, rev, chat.id, by.id);
      });
      this.tell(chat.kind === 'direct' ? this.listeners(chat) : [by.id], { type: 'chat', cursor: this.cursor() });
    }
    return this.info(chat, by.id);
  }

  /** Whom to tell that someone is writing in a conversation: the others in it; at most every few seconds. */
  typing(account: string, id: string): string[] {
    let chat: ChatRow;
    try {
      chat = this.see(id, account);
    } catch {
      return [];
    }
    if (!this.isIn(chat, account)) return [];
    const key = `${account} ${id}`;
    if (this.now() - (this.typed.get(key) ?? 0) < TYPING_MS) return [];
    this.typed.set(key, this.now());
    return this.listeners(chat).filter((each) => each !== account && !this.blocks(each, account));
  }

  // ---------- files ----------

  /**
   * A conversation's files and links, the latest first, for its Info window: the files of the
   * messages not deleted, and the web addresses written in them, each once a message.
   */
  shared(account: string, id: string): Shared {
    const chat = this.see(id, account);
    const files = this.db
      .prepare('SELECT f.*, m.author_id, m.created_at FROM message_files f JOIN messages m ON m.id = f.message_id WHERE m.chat_id = ? AND m.deleted_at IS NULL AND (m.kept_from IS NULL OR m.kept_from <> ?) ORDER BY m.seq DESC, f.n LIMIT ?')
      .all(chat.id, account, MAX_SHARED) as unknown as (FileRow & { author_id: string; created_at: number })[];
    const written = this.db
      .prepare("SELECT id, author_id, webhook_id, created_at, body FROM messages WHERE chat_id = ? AND deleted_at IS NULL AND (body LIKE '%http://%' OR body LIKE '%https://%') AND (kept_from IS NULL OR kept_from <> ?) ORDER BY seq DESC LIMIT ?")
      .all(chat.id, account, MAX_SHARED) as { id: string; author_id: string; webhook_id: string | null; created_at: number; body: string }[];
    const links: Shared['links'] = [];
    for (const row of written) {
      for (const link of linksIn(row.body)) links.push({ message: row.id, author: row.author_id, ...(row.webhook_id && { webhook: this.webhookName(row.webhook_id)! }), at: row.created_at, ...link });
      if (links.length >= MAX_SHARED) break;
    }
    return { files: files.map((row) => ({ message: row.message_id, author: row.author_id, at: row.created_at, file: fileOf(row) })), links };
  }

  /**
   * A conversation as its export has it (design/chat.md, 10): a Markdown file a month, its days as
   * headings, each message under who wrote it and when, an answer with its quote, a forward with
   * where it came from, and its files in `_attachments/`, linked. The days and the times are those
   * of `timeZone`, the person's.
   */
  exportOf(account: string, id: string, timeZone: string): { name: string; entries: ExportEntry[] } {
    const chat = this.see(id, account);
    // A meeting's chat by the meeting's name; a room's with its #.
    const title = chat.kind === 'direct' ? this.listeners(chat).filter((each) => each !== account).map((each) => this.nameOf(each)).join(', ') : chat.meeting_id ? chat.name : `#${chat.name}`;
    const kept = new Map<string, ExportEntry>();
    const entries = transcriptOf(this.db, chat, title, timeZone, { folder: '_attachments', link: '_attachments', kept }, account);
    return { name: safeName(chat.kind === 'direct' ? title : chat.name) || 'conversation', entries: [...entries, ...kept.values()] };
  }

  /** A conversation's latest messages, or the first ones written since a time; the oldest first: what an agent reads (design/chat.md, 9). */
  recent(account: string, id: string, query: { since?: number; limit: number }): { messages: Message[]; more: boolean } {
    const chat = this.see(id, account);
    const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(query.limit)));
    if (query.since !== undefined) {
      const rows = this.db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND created_at >= ? AND ${SHOWN} ORDER BY seq LIMIT ?`).all(chat.id, query.since, account, limit + 1) as unknown as MessageRow[];
      return { messages: this.messagesOf(rows.slice(0, limit)), more: rows.length > limit };
    }
    const rows = this.db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND ${SHOWN} ORDER BY seq DESC LIMIT ?`).all(chat.id, account, limit + 1) as unknown as MessageRow[];
    return { messages: this.messagesOf(rows.slice(0, limit).reverse()), more: rows.length > limit };
  }

  // ---------- search ----------

  /**
   * Messages found (design/chat.md, 7): every word typed where a word starts, in the message's
   * words or its files' names, with or without accents and in either case; narrowed by who wrote
   * it, its conversation, what it has and when. In the conversations someone is in, or in the one
   * asked for when they see it; the newest first, a page at a time, `next` the place the next one starts.
   */
  search(account: string, query: { q?: string; from?: string; in?: string; has?: string; since?: number; until?: number; before?: number; limit?: number }): { messages: Message[]; chats: ChatInfo[]; next: number | null } {
    // A word of marks alone has nothing to find: the index keeps letters and numbers.
    const words = queryWords(query.q ?? '').filter((word) => /[\p{L}\p{N}]/u.test(word));
    const has = query.has && HAS[query.has] ? query.has : undefined;
    if (!words.length && !query.from && !has) return { messages: [], chats: [], next: null };
    const where = ['m.deleted_at IS NULL', '(m.kept_from IS NULL OR m.kept_from <> ?)'];
    const args: (string | number)[] = [account];
    if (words.length) {
      where.push('m.rowid IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)');
      args.push(words.map((word) => `"${word.replace(/"/g, '""')}"*`).join(' AND '));
    }
    if (query.in) {
      where.push('m.chat_id = ?');
      args.push(this.see(query.in, account).id);
    } else {
      where.push(
        `m.chat_id IN (SELECT c.id FROM chats c LEFT JOIN chat_members me ON me.chat_id = c.id AND me.account_id = ?
           WHERE (c.kind = 'direct' AND me.account_id IS NOT NULL AND me.left_at IS NULL)
              OR (c.kind <> 'direct' AND c.space_id IN (SELECT space_id FROM members WHERE account_id = ?)
                  AND (c.general = 1 OR (me.account_id IS NOT NULL AND me.left_at IS NULL))))`,
      );
      args.push(account, account);
    }
    if (query.from) {
      where.push('m.author_id = ? AND m.webhook_id IS NULL');
      args.push(query.from);
    }
    if (has) where.push(HAS[has]!);
    if (query.since !== undefined) {
      where.push('m.created_at >= ?');
      args.push(query.since);
    }
    if (query.until !== undefined) {
      where.push('m.created_at < ?');
      args.push(query.until);
    }
    if (query.before !== undefined) {
      where.push('m.rowid < ?');
      args.push(query.before);
    }
    const limit = Math.min(MAX_PAGE, Math.max(1, query.limit ?? PAGE));
    const rows = this.db.prepare(`SELECT m.rowid AS place, m.* FROM messages m WHERE ${where.join(' AND ')} ORDER BY m.rowid DESC LIMIT ?`).all(...args, limit + 1) as unknown as (MessageRow & { place: number })[];
    const more = rows.length > limit;
    const page = rows.slice(0, limit);
    const chats = [...new Set(page.map((row) => row.chat_id))].map((id) => this.info(this.row(id), account));
    return { messages: this.messagesOf(page), chats, next: more ? page.at(-1)!.place : null };
  }

  /** Puts the messages written before search came in its index, once. */
  indexMessages() {
    if ((this.db.prepare("SELECT value FROM meta WHERE key = 'chat_fts'").get() as { value: string } | undefined)?.value !== '0') return;
    transaction(this.db, () => {
      for (const { id } of this.db.prepare('SELECT id FROM messages WHERE deleted_at IS NULL').all() as { id: string }[]) this.index(id);
      this.db.prepare("UPDATE meta SET value = '1' WHERE key = 'chat_fts'").run();
    });
  }

  /** A message's words in the index as it now is: its text without Markdown's marks and its files' names; a deleted one's none. */
  private index(messageId: string) {
    const row = this.db.prepare('SELECT rowid AS place, body, deleted_at FROM messages WHERE id = ?').get(messageId) as { place: number; body: string; deleted_at: number | null } | undefined;
    if (!row) return;
    this.db.prepare('DELETE FROM messages_fts WHERE rowid = ?').run(row.place);
    if (row.deleted_at !== null) return;
    const names = (this.db.prepare('SELECT name FROM message_files WHERE message_id = ?').all(messageId) as { name: string }[]).map((file) => file.name);
    const words = fold([plainText(row.body), ...names].join(' ')).trim();
    if (words) this.db.prepare('INSERT INTO messages_fts (rowid, text) VALUES (?, ?)').run(row.place, words);
  }

  /** Told of every new message, after those in its conversation heard it: the push (design/chat.md, 11.4). */
  onSent: ((chat: string, message: string) => void) | null = null;
  /** Told of a reaction put on a message: the push to whoever wrote it (design/chat.md, 3.6). */
  onReacted: ((chat: string, message: string, by: string, emoji: string) => void) | null = null;
  /** What looks at the videos waiting, where the server has ffmpeg (design/chat.md 27); none without. */
  videos: { kick: () => Promise<void> } | null = null;

  /** What reads the pages of messages' links (design/chat.md 29); none where the server does not. */
  links: { kick: () => Promise<void> } | null = null;

  // ---------- links ----------

  /** Links left unread when the server stopped are read now. */
  lookAtLinks(): Promise<void> {
    if (!this.links) return Promise.resolve();
    return this.links.kick();
  }

  /** The next message whose link waits to be read. */
  nextLink(skip: Set<string>): { id: string; url: string } | undefined {
    const rows = this.db.prepare("SELECT id, preview_url AS url FROM messages WHERE preview_state = 'looking' AND deleted_at IS NULL ORDER BY created_at").all() as { id: string; url: string }[];
    return rows.find((row) => !skip.has(row.id));
  }

  /** What a link's page said, when it was read lately: a day for what it said, an hour for nothing. */
  keptPreview(url: string): LinkPreview | null | undefined {
    const row = this.db.prepare('SELECT preview, at FROM link_previews WHERE url = ?').get(url) as { preview: string | null; at: number } | undefined;
    if (!row || this.now() - row.at > (row.preview ? 24 : 1) * 3_600_000) return undefined;
    return row.preview ? (JSON.parse(row.preview) as LinkPreview) : null;
  }

  /** A link read: its card on the message, if the message still has that link; told as it now is, not as edited. */
  linkDone(id: string, url: string, preview: LinkPreview | null) {
    const row = transaction(this.db, () => {
      this.db.prepare('INSERT INTO link_previews (url, preview, at) VALUES (?, ?, ?) ON CONFLICT (url) DO UPDATE SET preview = excluded.preview, at = excluded.at').run(url, preview ? JSON.stringify(preview) : null, this.now());
      const changed = this.db
        .prepare("UPDATE messages SET preview = ?, preview_image = ?, preview_state = ?, rev = ? WHERE id = ? AND preview_url = ? AND preview_state = 'looking' AND deleted_at IS NULL")
        .run(preview ? JSON.stringify(preview) : null, preview?.image?.hash ?? null, preview ? 'done' : 'none', this.nextRev(), id, url);
      return changed.changes ? this.messageRow(id)! : null;
    });
    if (row) this.told(this.row(row.chat_id), row);
  }

  // ---------- videos ----------

  /** Videos sent before the server looked at videos, or while it could not, wait for it now; and those it was at when it stopped. */
  lookAtVideos(): Promise<void> {
    if (!this.videos) return Promise.resolve();
    this.db.prepare("UPDATE message_files SET play_state = 'converting' WHERE play_state IS NULL AND type LIKE 'video/%'").run();
    return this.videos.kick();
  }

  /** The next video waiting, with whether a message that has it lacks its first picture. */
  nextVideo(skip: Set<string>): { hash: string; poster: boolean } | undefined {
    const rows = this.db
      .prepare(
        `SELECT f.hash, MAX(f.thumb IS NULL) AS poster FROM message_files f JOIN messages m ON m.id = f.message_id
         WHERE f.play_state = 'converting' AND m.deleted_at IS NULL GROUP BY f.hash ORDER BY MIN(m.created_at)`,
      )
      .all() as { hash: string; poster: number }[];
    const row = rows.find((each) => !skip.has(each.hash));
    return row && { hash: row.hash, poster: row.poster === 1 };
  }

  /**
   * What the server found and made of a video, written to every message that has it: its copy, and
   * the size, length and first picture those sent without them lack. Each such message is told
   * again, not as edited.
   */
  videoDone(hash: string, result: VideoDone) {
    const rows = transaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE message_files SET codec = ?, play = ?, play_state = ?, width = COALESCE(width, ?), height = COALESCE(height, ?),
           duration = COALESCE(duration, ?), thumb = COALESCE(thumb, ?) WHERE hash = ? AND play_state = 'converting'`,
        )
        .run(result.codec, result.play, result.state, result.width ?? null, result.height ?? null, result.duration ?? null, result.thumb ?? null, hash);
      const ids = this.db.prepare('SELECT DISTINCT m.id FROM messages m JOIN message_files f ON f.message_id = m.id WHERE f.hash = ? AND m.deleted_at IS NULL').all(hash) as { id: string }[];
      return ids.map(({ id }) => {
        this.db.prepare('UPDATE messages SET rev = ? WHERE id = ?').run(this.nextRev(), id);
        return this.messageRow(id)!;
      });
    });
    for (const row of rows) this.told(this.row(row.chat_id), row);
  }

  /**
   * Whom a reaction tells: whoever wrote the message, when someone else put it on, it is still
   * there, they are still in the conversation and have not turned it Off. An agent's message tells
   * no one; a deleted one, or one in an archived room, neither.
   */
  reactionAlertFor(messageId: string, by: string, emoji: string): string | null {
    const row = this.messageRow(messageId);
    if (!row || row.deleted_at !== null || row.agent_id !== null || row.webhook_id !== null || row.author_id === by || this.blocks(row.author_id, by)) return null;
    const chat = this.row(row.chat_id);
    if (chat.archived_at !== null || !this.listeners(chat).includes(row.author_id)) return null;
    if (!this.db.prepare('SELECT 1 FROM reactions WHERE message_id = ? AND account_id = ? AND emoji = ?').get(row.id, by, emoji)) return null;
    return this.notifyNow(chat, this.member(chat.id, row.author_id)) === 'off' ? null : row.author_id;
  }

  /** A reaction as its notification says it: who put it on, and where, as a message's; then the emoji and what it is on. */
  reactionContent(messageId: string, account: string, by: string, emoji: string): { title: string; body: string; direct: boolean } | null {
    const row = this.messageRow(messageId);
    const said = this.pushContent(messageId, account);
    if (!row || !said) return null;
    return { title: this.titleFor(this.row(row.chat_id), by, account), body: said.body ? `Reacted ${emoji} to: "${said.body}"` : `Reacted ${emoji}`, direct: said.direct };
  }

  /**
   * Whom a message tells (design/chat.md, 6.1): those in its conversation but whoever wrote it, who
   * have not read it, as each one's choice says: every message (All, a direct message's and a
   * private room's own), their mentions and @room (Mentions, a public room's own), or nothing (Off).
   * A deleted message tells no one.
   */
  alertsFor(messageId: string): { account: string; mention: boolean }[] {
    const row = this.messageRow(messageId);
    if (!row || row.deleted_at !== null) return [];
    const chat = this.row(row.chat_id);
    // A meeting's conversation tells no one (design/calls.md 3.7).
    if (chat.archived_at !== null || chat.meeting_id) return [];
    const mentioned = new Set((this.db.prepare('SELECT account_id FROM mentions WHERE message_id = ?').all(row.id) as { account_id: string }[]).map((each) => each.account_id));
    const out: { account: string; mention: boolean }[] = [];
    for (const account of this.listeners(chat)) {
      // Their own message tells no one of it, but their agent's that mentions them does (design/agent-wake.md 2), and every one in their direct message with it (14).
      // A webhook's tells whoever added it as it tells anyone (design/chat.md 35).
      if (account === row.author_id && row.webhook_id === null && !(row.agent_id !== null && (mentioned.has(account) || chat.agent_id !== null))) continue;
      if (row.kept_from === account || (personal(row) && this.blocks(account, row.author_id))) continue;
      const me = this.member(chat.id, account);
      if (chat.kind === 'public' && !chat.general && !this.isIn(chat, account)) continue;
      if ((me?.read_seq ?? 0) >= row.seq) continue;
      const notify = this.notifyNow(chat, me);
      const mention = mentioned.has(account) || row.mentions_room === 1;
      if (notify === 'off' || (notify === 'mentions' && !mention)) continue;
      out.push({ account, mention });
    }
    return out;
  }

  /**
   * The agents a message wakes (design/agent-wake.md 1.1): only one its author wrote themselves,
   * not their agent, nor forwarded; their own agents it mentions, and theirs whose message it
   * answers. With what such an agent is told: who, where, and the words.
   */
  wakesOf(messageId: string): ChatWake | null {
    const row = this.messageRow(messageId);
    if (!row || row.agent_id !== null || row.webhook_id !== null || row.deleted_at !== null || row.forward_of !== null) return null;
    const agents = new Map<string, 'mention' | 'reply' | 'message'>();
    for (const { account_id } of this.db.prepare('SELECT account_id FROM mentions WHERE message_id = ?').all(row.id) as { account_id: string }[]) {
      if (isAgentId(account_id) && ownerOf(account_id) === row.author_id) agents.set(account_id, 'mention');
    }
    const answered = row.reply_to ? this.messageRow(row.reply_to) : undefined;
    if (answered?.agent_id && answered.author_id === row.author_id && !agents.has(answered.agent_id)) agents.set(answered.agent_id, 'reply');
    const chat = this.row(row.chat_id);
    // In their direct message with an agent, every message of the person wakes it (design/agent-wake.md 14).
    if (chat.agent_id && ownerOf(chat.agent_id) === row.author_id) agents.set(chat.agent_id, 'message');
    if (!agents.size) return null;
    const others = this.listeners(chat).filter((account) => account !== row.author_id).map((account) => this.nameOf(account));
    const space = chat.space_id ? (this.db.prepare('SELECT id, name FROM spaces WHERE id = ?').get(chat.space_id) as { id: string; name: string } | undefined) ?? null : null;
    return {
      agents: [...agents].map(([id, kind]) => ({ id, kind })),
      from: { id: row.author_id, name: this.nameOf(row.author_id) },
      at: row.created_at,
      space: space && { id: space.id, name: space.name },
      chat: { id: chat.id, kind: chat.kind, name: chat.kind === 'public' ? `#${chat.name}` : chat.kind === 'private' ? chat.name : others.join(', '), message: row.id },
      words: row.body,
    };
  }

  /**
   * A message as its notification says it to someone (design/chat.md, 6.4): who wrote it, and
   * where unless it is a direct message of two; its first 140 characters without Markdown's marks,
   * or what kind of file it is.
   */
  pushContent(messageId: string, account: string): { title: string; body: string; direct: boolean; seq: number } | null {
    const row = this.messageRow(messageId);
    if (!row || row.deleted_at !== null) return null;
    const chat = this.row(row.chat_id);
    const title = this.titleFor(chat, row.author_id, account, row.agent_id, this.webhookName(row.webhook_id));
    let body = plainOf(row.body);
    if (row.call_id) {
      const call = callStates(this.db, [row.call_id]).get(row.call_id);
      const missed = !!call && call.endedAt !== null && call.answeredAt === null && call.rung.length > 0;
      body = missed ? (call.video ? 'Missed video call' : 'Missed call') : 'Started a call';
    } else if (!body) {
      const file = this.filesOf([row.id]).get(row.id)?.[0];
      if (file?.type.startsWith('image/')) body = 'Photo';
      else if (file?.type.startsWith('video/')) body = 'Video';
      else if (file?.type.startsWith('audio/')) body = file.duration !== undefined ? `Voice message · ${Math.floor(file.duration / 60)}:${String(Math.floor(file.duration % 60)).padStart(2, '0')}` : 'Voice message';
      else if (file) body = `File: ${file.name}`;
    }
    return { title, body: body.length > 140 ? `${body.slice(0, 139)}…` : body, direct: chat.kind === 'direct', seq: row.seq };
  }

  /** The name of the space a room is in; none for a direct message or a meeting's. */
  private spaceName(chat: ChatRow): string {
    return (chat.space_id && (this.db.prepare('SELECT name FROM spaces WHERE id = ?').get(chat.space_id) as { name: string } | undefined)?.name) || '';
  }

  /** A notification's title for someone: who did it, and where unless it is a direct message of two. */
  private titleFor(chat: ChatRow, who: string, account: string, agent: string | null = null, webhook: string | null = null): string {
    const nameOf = (id: string) => {
      const found = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(id) as { name: string; email: string } | undefined;
      return found ? found.name || found.email : 'Someone';
    };
    const name = webhook ?? ((agent && (this.db.prepare('SELECT name FROM agent_identities WHERE id = ?').get(agent) as { name: string } | undefined)?.name) || nameOf(who));
    // It says first that it is Chat (design/mentions.html): a room by its name and its space's, then who wrote.
    if (chat.kind !== 'direct') return `💬 ${[`#${chat.name}`, this.spaceName(chat), name].filter(Boolean).join(' · ')}`;
    const others = this.listeners(chat).filter((each) => each !== account);
    return others.length > 1 ? `💬 ${name} · ${others.map((each) => nameOf(each).split(/\s+/)[0]).join(', ')}` : `💬 ${name}`;
  }

  /** What is unread and tells someone, in every conversation: the app's badge. */
  alertCount(account: string): number {
    return this.list(account).reduce((sum, chat) => sum + chat.alerts, 0);
  }

  /** Keeps a file someone sent, for them to attach to a message. */
  upload(account: string, taken: Taken): { hash: string; size: number } {
    this.blobs.keep(taken);
    this.db.prepare('INSERT INTO chat_uploads (hash, account_id, at) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET at = excluded.at').run(taken.hash, account, this.now());
    return { hash: taken.hash, size: taken.size };
  }

  /** A file for someone who uploaded it or sees a message that has it, with what to call it; a video's copy and first picture are its message's too. */
  file(account: string, hash: string): { hash: string; size: number; type: string; name: string } {
    if (!HASH.test(hash)) throw new Refused(404, 'no-file', 'No such file');
    const rows = this.db
      .prepare("SELECT f.*, m.chat_id FROM message_files f JOIN messages m ON m.id = f.message_id WHERE (f.hash = ? OR f.thumb = ? OR (f.play = ? AND f.play_state = 'ready')) AND m.deleted_at IS NULL")
      .all(hash, hash, hash) as unknown as (FileRow & { chat_id: string })[];
    const seen = rows.find((row) => this.sees(row.chat_id, account));
    const uploaded = this.db.prepare('SELECT 1 FROM chat_uploads WHERE hash = ? AND account_id = ?').get(hash, account);
    if (!seen && !uploaded) {
      // A link's picture is its message's, as its files are.
      const cards = this.db.prepare('SELECT chat_id, preview FROM messages WHERE preview_image = ? AND deleted_at IS NULL').all(hash) as { chat_id: string; preview: string }[];
      const card = cards.find((row) => this.sees(row.chat_id, account));
      if (!card) {
        // A reported message's, for those who look at reports.
        const reported = this.reportsFor(account).flatMap((report) => report.files).find((each) => each.hash === hash || each.thumb === hash);
        if (!reported) throw new Refused(404, 'no-file', 'No such file');
        return { hash, size: this.blobs.sizeOf(hash), type: reported.hash === hash ? reported.type : '', name: reported.hash === hash ? reported.name : '' };
      }
      return { hash, size: this.blobs.sizeOf(hash), type: (JSON.parse(card.preview) as LinkPreview).image?.type ?? '', name: '' };
    }
    const whole = seen && seen.hash === hash;
    const copy = seen && !whole && seen.play === hash;
    return { hash, size: this.blobs.sizeOf(hash), type: whole ? seen.type : copy ? 'video/mp4' : '', name: whole ? seen.name : '' };
  }

  // ---------- calls (design/calls.md) ----------

  /** Whether someone may be in a call of a conversation: whoever sees it, a public room's whole space. */
  mayCall(id: string, account: string): boolean {
    const chat = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as unknown as ChatRow | undefined;
    // A meeting's call is open to everyone on the server while the meeting is there (design/calls.md 3.5).
    if (chat?.meeting_id) return !!this.db.prepare('SELECT 1 FROM meetings m, accounts a WHERE m.id = ? AND m.deleted_at IS NULL AND a.id = ? AND a.disabled_at IS NULL').get(chat.meeting_id, account);
    return !!chat && this.canSee(chat, account);
  }

  /** A meeting's conversation, as the meeting is made: named after it, with whoever made it and those invited. */
  meetingChat(by: string, meeting: string, name: string, people: string[]): string {
    const id = newId();
    const chat = transaction(this.db, () => {
      const rev = this.nextRev();
      this.db.prepare("INSERT INTO chats (id, kind, name, meeting_id, created_by, created_at, rev) VALUES (?, 'private', ?, ?, ?, ?, ?)").run(id, name, meeting, by, this.now(), rev);
      for (const person of [by, ...people]) this.enter(id, person, by, rev);
      return this.row(id);
    });
    this.changed(chat);
    return id;
  }

  /** A meeting changed: its conversation takes its name, and those now invited come into it; no one leaves it. */
  meetingChanged(id: string, by: string, name: string, people: string[]) {
    const chat = transaction(this.db, () => {
      const rev = this.nextRev();
      this.db.prepare('UPDATE chats SET name = ?, rev = ? WHERE id = ?').run(name, rev, id);
      for (const person of people) if (!this.isIn(this.row(id), person)) this.enter(id, person, by, rev);
      return this.row(id);
    });
    this.changed(chat);
  }

  /** Someone comes into a meeting: they are in its conversation from then on (design/calls.md 3.7). */
  enterMeeting(id: string, account: string) {
    const chat = this.row(id);
    if (this.isIn(chat, account)) return;
    transaction(this.db, () => this.enter(id, account, account, this.nextRev()));
    this.changed(chat);
  }

  /** Whom a call started in a conversation rings: the others in a direct message, no one in a room. Starting one is as writing in it; an agent is not called. */
  callCheck(by: Account, id: string): string[] {
    const chat = this.see(id, by.id);
    if (chat.agent_id) throw new Refused(400, 'no-calls', 'An agent is not called');
    if (chat.meeting_id) throw new Refused(400, 'meeting', 'A meeting’s call starts from the meeting');
    this.checkWrite(chat, by.id);
    if (chat.kind !== 'direct') return [];
    return this.listeners(chat).filter((each) => each !== by.id && this.db.prepare('SELECT 1 FROM accounts WHERE id = ? AND disabled_at IS NULL').get(each));
  }

  /** A conversation's people, for its calls to tell; none once it is gone. */
  callPeople(id: string): { direct: boolean; people: string[] } | null {
    const chat = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as unknown as ChatRow | undefined;
    return chat ? { direct: chat.kind === 'direct', people: this.listeners(chat) } : null;
  }

  /** A call's message, written as it starts: no words, the call as it is. Whoever started it has read it. */
  callMessage(by: Account, id: string, call: string): string {
    const chat = this.row(id);
    const messageId = randomBytes(9).toString('base64url');
    const keptFrom = this.keptFrom(chat, by.id);
    const row = transaction(this.db, () => {
      const rev = this.nextRev();
      const seq = (this.db.prepare('SELECT last_seq FROM chats WHERE id = ?').get(chat.id) as { last_seq: number }).last_seq + 1;
      this.db.prepare('UPDATE chats SET last_seq = ? WHERE id = ?').run(seq, chat.id);
      this.db.prepare('INSERT INTO messages (id, chat_id, seq, author_id, created_at, rev, call_id, kept_from) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(messageId, chat.id, seq, by.id, this.now(), rev, call, keptFrom);
      this.enter(chat.id, by.id, by.id, rev);
      this.db.prepare('UPDATE chat_members SET read_seq = MAX(read_seq, ?), rev = ? WHERE chat_id = ? AND account_id = ?').run(seq, rev, chat.id, by.id);
      if (chat.kind === 'direct') this.db.prepare('UPDATE chat_members SET hidden = 0, rev = ? WHERE chat_id = ? AND hidden = 1 AND account_id IS NOT ?').run(rev, chat.id, keptFrom);
      return this.messageRow(messageId)!;
    });
    this.told(chat, row);
    return messageId;
  }

  /** A call changed: its message is told anew to its conversation. */
  callChanged(messageId: string) {
    const row = this.messageRow(messageId);
    if (!row) return;
    transaction(this.db, () => this.db.prepare('UPDATE messages SET rev = ? WHERE id = ?').run(this.nextRev(), row.id));
    this.told(this.row(row.chat_id), this.messageRow(row.id)!);
  }

  /** A call's message stays as its call made it: it is not answered, forwarded, changed, deleted, nor reacted to (design/calls.md 2.6). */
  private notCall(row: MessageRow | undefined) {
    if (row?.call_id) throw new Refused(409, 'call', 'A call’s message stays as its call made it');
  }

  // ---------- inside ----------

  /** Whether an account manages a space, as its own role and the server's say. */
  private managesSpace(space: string, account: string): boolean {
    const row = this.db.prepare('SELECT id, role FROM accounts WHERE id = ?').get(account) as Pick<Account, 'id' | 'role'> | undefined;
    return !!row && this.spaces.manages(space, row as Account);
  }

  private nextRev(): number {
    return Number((this.db.prepare("UPDATE meta SET value = CAST(value AS INTEGER) + 1 WHERE key = 'chat_rev' RETURNING value").get() as { value: string }).value);
  }

  private row(id: string): ChatRow {
    const row = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as unknown as ChatRow | undefined;
    if (!row) throw new Refused(404, 'no-chat', 'No such conversation');
    return row;
  }

  /** The agent that wrote a message, when one did. */
  agentOf(messageId: string): string | null {
    return this.messageRow(messageId)?.agent_id ?? null;
  }

  private messageRow(id: string): MessageRow | undefined {
    return this.db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as unknown as MessageRow | undefined;
  }

  private found(id: string): MessageRow {
    const row = this.messageRow(id);
    if (!row) throw new Refused(404, 'no-message', 'No such message');
    return row;
  }

  private member(chat: string, account: string): MemberRow | undefined {
    return this.db.prepare('SELECT account_id, left_at, read_seq, notify, hidden, muted_until FROM chat_members WHERE chat_id = ? AND account_id = ?').get(chat, account) as unknown as MemberRow | undefined;
  }

  /** What a conversation tells someone now: their choice, or its kind's, and nothing while it is muted for a while. */
  private notifyNow(chat: ChatRow, me: MemberRow | undefined): Notify {
    return (me?.muted_until ?? 0) > this.now() ? 'off' : (me?.notify ?? DEFAULT_NOTIFY[chat.kind]);
  }

  /** Puts someone in a conversation, or back in it; what they read and chose stays. */
  private enter(chat: string, account: string, by: string, rev: number) {
    this.db
      .prepare(
        `INSERT INTO chat_members (chat_id, account_id, added_by, joined_at, rev) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (chat_id, account_id) DO UPDATE SET left_at = NULL, rev = excluded.rev, joined_at = CASE WHEN chat_members.left_at IS NULL THEN chat_members.joined_at ELSE excluded.joined_at END`,
      )
      .run(chat, account, by, this.now(), rev);
  }

  /** What was written in a public room before someone came into it is not new to them: only what comes after counts. */
  private startRead(chat: ChatRow, account: string) {
    this.db.prepare('UPDATE chat_members SET read_seq = ? WHERE chat_id = ? AND account_id = ?').run(chat.last_seq, chat.id, account);
  }

  private inSpace(space: string, account: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM members WHERE space_id = ? AND account_id = ?').get(space, account);
  }

  private spacePeople(space: string): string[] {
    return (this.db.prepare('SELECT account_id FROM members WHERE space_id = ?').all(space) as { account_id: string }[]).map((row) => row.account_id);
  }

  private isPersonal(space: string): boolean {
    return !!this.db.prepare('SELECT 1 FROM spaces WHERE id = ? AND personal_of IS NOT NULL').get(space);
  }

  /** Whether someone is in a conversation: writes in it, counts what they did not read. */
  private isIn(chat: ChatRow, account: string): boolean {
    const me = this.member(chat.id, account);
    // A direct message, and a meeting's conversation, are in no space: their members are in them.
    if (chat.kind === 'direct' || chat.space_id === null) return !!me && me.left_at === null;
    if (!this.inSpace(chat.space_id, account)) return false;
    return chat.general === 1 || (!!me && me.left_at === null);
  }

  /** Whether someone sees a conversation: a public room is seen by everyone in its space. */
  private canSee(chat: ChatRow, account: string): boolean {
    return chat.kind === 'public' ? this.inSpace(chat.space_id!, account) : this.isIn(chat, account);
  }

  /** Whether a conversation is there for someone. */
  sees(chat: string, account: string): boolean {
    const row = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(chat) as unknown as ChatRow | undefined;
    return !!row && this.canSee(row, account);
  }

  /** A conversation someone sees; one they do not is not there for them, so that a private one is not given away. */
  private see(id: string, account: string): ChatRow {
    const row = this.db.prepare('SELECT * FROM chats WHERE id = ?').get(id) as unknown as ChatRow | undefined;
    if (!row || !this.canSee(row, account)) throw new Refused(404, 'no-chat', 'No such conversation');
    return row;
  }

  /** Everyone in a conversation, whose devices hear what happens in it. */
  private listeners(chat: ChatRow): string[] {
    if (chat.kind !== 'direct' && chat.general) return this.spacePeople(chat.space_id!);
    const rows = (this.db.prepare('SELECT account_id FROM chat_members WHERE chat_id = ? AND left_at IS NULL').all(chat.id) as { account_id: string }[]).map((row) => row.account_id);
    if (chat.kind === 'direct' || chat.space_id === null) return rows;
    const space = new Set(this.spacePeople(chat.space_id));
    return rows.filter((account) => space.has(account));
  }

  /** Whether someone may write in a conversation now. */
  private checkWrite(chat: ChatRow, account: string) {
    if (!this.isIn(chat, account)) throw new Refused(403, 'not-member', 'Join the room to write in it');
    if (chat.archived_at !== null) throw new Refused(410, 'archived', 'This room is archived');
    // A direct message with one's agent has no one else in it to be gone (design/agent-wake.md 14).
    if (chat.kind === 'direct' && !chat.agent_id) {
      const others = this.listeners(chat).filter((each) => each !== account);
      const here = others.filter((each) => this.db.prepare('SELECT 1 FROM accounts WHERE id = ? AND disabled_at IS NULL').get(each));
      if (!here.length) throw new Refused(410, 'gone', 'They are no longer on this server');
      if (others.length === 1 && this.blocks(account, others[0]!)) throw new Refused(409, 'blocked', 'You blocked them; unblock them to write to them');
    }
  }

  private checkName(space: string, name: string, except: string | null) {
    const taken = this.db.prepare("SELECT id FROM chats WHERE space_id = ? AND kind <> 'direct' AND name = ? COLLATE NOCASE").get(space, name) as { id: string } | undefined;
    if (taken && taken.id !== except) throw new Refused(409, 'name-taken', 'This space has a room with this name');
  }

  /** The people of a space someone brings into a room, without themselves. */
  private peopleIn(space: string, input: unknown, by: string): string[] {
    if (input === undefined || input === null) return [];
    if (!Array.isArray(input)) throw new Refused(400, 'bad-people', 'People are a list');
    const people = [...new Set(input.filter((each): each is string => typeof each === 'string' && each !== by))];
    for (const person of people) if (!this.inSpace(space, person)) throw new Refused(400, 'not-in-space', 'Only people in the space come into its rooms');
    return people;
  }

  private takeTurn(account: string) {
    const since = this.now() - SEND_WINDOW_MS;
    const recent = (this.sent.get(account) ?? []).filter((at) => at > since);
    if (recent.length >= SEND_MAX) throw new Refused(429, 'too-many', 'Too many messages at once; wait a moment');
    recent.push(this.now());
    this.sent.set(account, recent);
  }

  /** The files of a message as the app sends them: each uploaded by whoever sends it, or in a message they see. */
  private filesFrom(input: unknown, account: string): ChatFile[] {
    if (input === undefined || input === null) return [];
    if (!Array.isArray(input)) throw new Refused(400, 'bad-files', 'Files are a list');
    if (input.length > MAX_FILES) throw new Refused(422, 'too-many-files', `A message has ${MAX_FILES} files at most`);
    return input.map((each: unknown) => {
      const file = (each && typeof each === 'object' ? each : {}) as { [key: string]: unknown };
      const hash = typeof file.hash === 'string' && HASH.test(file.hash) ? file.hash : '';
      const thumb = typeof file.thumb === 'string' && HASH.test(file.thumb) ? file.thumb : undefined;
      if (!hash || !this.mayAttach(hash, account) || (thumb && !this.mayAttach(thumb, account))) throw new Refused(400, 'bad-file', 'A file is attached once it is uploaded');
      const number = (key: string) => (typeof file[key] === 'number' && Number.isFinite(file[key]) && (file[key] as number) >= 0 ? { [key]: file[key] as number } : {});
      return {
        hash,
        name: text(file.name, 255),
        type: text(file.type, 100),
        size: this.blobs.sizeOf(hash),
        ...number('width'),
        ...number('height'),
        ...number('duration'),
        ...(thumb && { thumb }),
      };
    });
  }

  private mayAttach(hash: string, account: string): boolean {
    if (this.db.prepare('SELECT 1 FROM chat_uploads WHERE hash = ? AND account_id = ?').get(hash, account)) return true;
    const chats = this.db
      .prepare('SELECT DISTINCT m.chat_id FROM message_files f JOIN messages m ON m.id = f.message_id WHERE (f.hash = ? OR f.thumb = ?) AND m.deleted_at IS NULL')
      .all(hash, hash) as { chat_id: string }[];
    return chats.some((row) => this.sees(row.chat_id, account));
  }

  /**
   * A message's files. A video already here, sent again or forwarded, has what the server found
   * of it; another waits for the server to look at it (design/chat.md 27).
   */
  private writeFiles(message: string, files: ChatFile[]) {
    files.forEach((file, n) => {
      const video = file.type.startsWith('video/');
      const known = video
        ? (this.db.prepare('SELECT * FROM message_files WHERE hash = ? AND play_state IS NOT NULL ORDER BY thumb IS NULL LIMIT 1').get(file.hash) as unknown as FileRow | undefined)
        : undefined;
      const state = known?.play_state ?? (video && this.videos ? 'converting' : null);
      this.db
        .prepare('INSERT INTO message_files (message_id, n, hash, name, type, size, width, height, duration, thumb, codec, play, play_state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(
          message,
          n,
          file.hash,
          file.name,
          file.type,
          file.size,
          file.width ?? known?.width ?? null,
          file.height ?? known?.height ?? null,
          file.duration ?? known?.duration ?? null,
          file.thumb ?? known?.thumb ?? null,
          known?.codec ?? null,
          known?.play ?? null,
          state,
        );
    });
  }

  /** Those mentioned in a message who are in its conversation. */
  /** Those a message mentions: people in its conversation, and the author's own agents (design/agent-wake.md 6.1). */
  private mentionsIn(body: string, chat: ChatRow, author: string | null): string[] {
    const named = new Set([...body.matchAll(PERSON_LINK)].map((match) => decodeURIComponent(match[1]!)));
    const agents = [...named].filter((id) => isAgentId(id) && ownerOf(id) === author && this.db.prepare('SELECT 1 FROM agent_identities WHERE id = ?').get(id));
    return [...this.listeners(chat).filter((account) => named.has(account)), ...agents];
  }

  private writeMentions(message: string, accounts: string[]) {
    for (const account of accounts) this.db.prepare('INSERT INTO mentions (message_id, account_id) VALUES (?, ?) ON CONFLICT DO NOTHING').run(message, account);
  }

  private nameOf(account: string): string {
    const row = this.db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(account) as { name: string; email: string } | undefined;
    return row ? row.name || row.email : '';
  }

  /** A message as it now is, told to everyone in its conversation. */
  private told(chat: ChatRow, row: MessageRow, reacted?: { by: string; emoji: string }): Message {
    const message = this.messagesOf([row])[0]!;
    const people = this.listeners(chat).filter((each) => each !== row.kept_from);
    // A reaction by someone they blocked is on the message, and tells them nothing.
    const quiet = reacted ? people.filter((each) => this.blocks(each, reacted.by)) : [];
    this.tell(people.filter((each) => !quiet.includes(each)), { type: 'message', chat: chat.id, message, ...(reacted && { reacted }) });
    if (quiet.length) this.tell(quiet, { type: 'message', chat: chat.id, message });
    if (chat.meeting_id) this.onMeetingMessage?.(chat.id, message);
    return message;
  }

  /** A meeting's guests' part (guests.ts): each message of a meeting's chat, new or changed. */
  onMeetingMessage: ((chat: string, message: Message) => void) | null = null;

  /** Something about a conversation changed: everyone in it hears so. */
  /** Someone's picture or name changed: the conversations they are in are told, so that they show it. */
  personChanged(account: string) {
    const heard = new Set<string>();
    for (const chat of this.list(account)) for (const each of this.listeners(this.row(chat.id))) heard.add(each);
    if (heard.size) this.tell(heard, { type: 'chat', cursor: this.cursor() });
  }

  private changed(chat: ChatRow) {
    const row = this.row(chat.id);
    // A public room is in the list of everyone in its space, in it or not.
    this.tell(row.kind === 'public' ? this.spacePeople(row.space_id!) : this.listeners(row), { type: 'chat', cursor: this.cursor() });
  }

  private filesOf(ids: string[]): Map<string, ChatFile[]> {
    return filesIn(this.db, ids);
  }

  /** Messages as the app reads them, with their files, mentions, reactions and the quote of what they answer. */
  private messagesOf(rows: MessageRow[]): Message[] {
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const files = this.filesOf(ids);
    const mentions = new Map<string, string[]>();
    for (const row of this.db.prepare(`SELECT message_id, account_id FROM mentions WHERE message_id IN (${marks(ids.length)})`).all(...ids) as { message_id: string; account_id: string }[]) {
      mentions.set(row.message_id, [...(mentions.get(row.message_id) ?? []), row.account_id]);
    }
    const reactions = new Map<string, { emoji: string; people: string[] }[]>();
    for (const row of this.db.prepare(`SELECT message_id, emoji, account_id FROM reactions WHERE message_id IN (${marks(ids.length)}) ORDER BY at, rowid`).all(...ids) as { message_id: string; emoji: string; account_id: string }[]) {
      const list = reactions.get(row.message_id) ?? [];
      const same = list.find((each) => each.emoji === row.emoji);
      if (same) same.people.push(row.account_id);
      else list.push({ emoji: row.emoji, people: [row.account_id] });
      reactions.set(row.message_id, list);
    }
    // An agent's message carries its name, as the person calls it (design/chat.md, 9).
    const agentIds = [...new Set(rows.map((row) => row.agent_id).filter((each): each is string => each !== null))];
    const agentNames = new Map(
      agentIds.length ? (this.db.prepare(`SELECT id, name FROM agent_identities WHERE id IN (${marks(agentIds.length)})`).all(...agentIds) as { id: string; name: string }[]).map((row) => [row.id, row.name]) : [],
    );
    const calls = callStates(this.db, rows.map((row) => row.call_id).filter((each): each is string => each !== null));
    const guestIds = [...new Set(rows.map((row) => row.guest_id).filter((each): each is string => each !== null))];
    const guestNames = new Map(guestIds.length ? (this.db.prepare(`SELECT id, name FROM guests WHERE id IN (${marks(guestIds.length)})`).all(...guestIds) as { id: string; name: string }[]).map((row) => [row.id, row.name]) : []);
    const hookOf = this.db.prepare(
      'SELECT w.id, w.name, w.connection_id, o.logo IS NOT NULL AS picture FROM webhooks w LEFT JOIN connections c ON c.id = w.connection_id LEFT JOIN oauth_clients o ON o.id = c.client_id WHERE w.id = ?',
    );
    const webhooks = new Map<string, Message['webhook']>();
    for (const row of rows) {
      if (row.webhook_id === null || webhooks.has(row.webhook_id)) continue;
      const hook = hookOf.get(row.webhook_id) as { id: string; name: string; connection_id: string | null; picture: number } | undefined;
      webhooks.set(row.webhook_id, { id: row.webhook_id, name: hook?.name ?? 'Webhook', ...(hook?.connection_id && { app: { id: hook.connection_id, picture: hook.picture === 1 } }) });
    }
    const quoted = [...new Set(rows.map((row) => row.reply_to).filter((each): each is string => each !== null))];
    const quotes = new Map<string, Message['replyTo']>();
    if (quoted.length) {
      const sources = this.db
        .prepare(`SELECT m.id, m.author_id, m.webhook_id, m.body, m.deleted_at, (SELECT f.type FROM message_files f WHERE f.message_id = m.id ORDER BY f.n LIMIT 1) AS type FROM messages m WHERE m.id IN (${marks(quoted.length)})`)
        .all(...quoted) as { id: string; author_id: string; webhook_id: string | null; body: string; deleted_at: number | null; type: string | null }[];
      for (const source of sources) {
        quotes.set(source.id, { id: source.id, author: source.author_id, text: source.body.slice(0, 200), file: source.type, deleted: source.deleted_at !== null, ...(source.webhook_id && { webhook: this.webhookName(source.webhook_id)! }) });
      }
    }
    return rows.map((row) => ({
      id: row.id,
      chat: row.chat_id,
      seq: row.seq,
      author: row.author_id,
      agent: row.agent_id,
      agentName: row.agent_id === null ? null : (agentNames.get(row.agent_id) ?? 'Agent'),
      body: row.body,
      mentions: mentions.get(row.id) ?? [],
      mentionsRoom: row.mentions_room === 1,
      replyTo: row.reply_to === null ? null : (quotes.get(row.reply_to) ?? { id: row.reply_to, author: '', text: '', file: null, deleted: true }),
      forwarded: row.forward_from === null ? null : (JSON.parse(row.forward_from) as Message['forwarded']),
      files: files.get(row.id) ?? [],
      reactions: reactions.get(row.id) ?? [],
      ...(row.preview_state === 'done' && row.preview && { preview: JSON.parse(row.preview) as LinkPreview }),
      ...(row.call_id && calls.has(row.call_id) && { call: calls.get(row.call_id)! }),
      ...(row.guest_id && { guest: { id: row.guest_id, name: guestNames.get(row.guest_id) ?? 'Guest' } }),
      ...(row.webhook_id && { webhook: webhooks.get(row.webhook_id)! }),
      at: row.created_at,
      edited: row.edited_at,
      deleted: row.deleted_at,
      rev: row.rev,
    }));
  }

  /** A conversation as one person sees it. */
  private info(chat: ChatRow, account: string): ChatInfo {
    const ids = this.listeners(chat);
    const people = ids.length
      ? (this.db.prepare(`SELECT a.id, a.name, a.email, a.disabled_at, p.hash AS picture FROM accounts a LEFT JOIN account_pictures p ON p.account_id = a.id WHERE a.id IN (${marks(ids.length)})`).all(...ids) as { id: string; name: string; email: string; disabled_at: number | null; picture: string | null }[])
      : [];
    people.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    const me = this.member(chat.id, account);
    const joined = this.isIn(chat, account);
    const readSeq = me?.read_seq ?? 0;
    const notify = me?.notify ?? DEFAULT_NOTIFY[chat.kind];
    const muted = (me?.muted_until ?? 0) > this.now() ? me!.muted_until! : null;
    // An agent's message tells its person when it mentions them; in their direct message with it, every one (design/agent-wake.md 14).
    const agentTells = chat.agent_id ? 'm.agent_id IS NOT NULL' : '(m.agent_id IS NOT NULL AND EXISTS (SELECT 1 FROM mentions y WHERE y.message_id = m.id AND y.account_id = ?))';
    const count = (extra: string, ...args: (string | number)[]) =>
      (
        this.db
          .prepare(
            `SELECT COUNT(*) AS n FROM messages m WHERE m.chat_id = ? AND m.seq > ? AND m.deleted_at IS NULL AND m.call_id IS NULL
               AND (m.author_id <> ? OR m.webhook_id IS NOT NULL OR ${agentTells})
               AND (m.kept_from IS NULL OR m.kept_from <> ?)
               AND (m.webhook_id IS NOT NULL OR m.guest_id IS NOT NULL OR m.author_id NOT IN (SELECT blocked_id FROM blocks WHERE account_id = ?)) ${extra}`,
          )
          .get(chat.id, readSeq, account, ...(chat.agent_id ? [] : [account]), account, account, ...args) as { n: number }
      ).n;
    // A meeting's conversation is never unread (design/calls.md 3.7).
    const unread = joined && !chat.meeting_id ? count('') : 0;
    const alerts =
      !joined || notify === 'off' || muted !== null || unread === 0
        ? 0
        : notify === 'all'
          ? unread
          : count('AND (m.mentions_room = 1 OR EXISTS (SELECT 1 FROM mentions x WHERE x.message_id = m.id AND x.account_id = ?))', account);
    const lastRow = this.db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND ${SHOWN} ORDER BY seq DESC LIMIT 1`).get(chat.id, account) as unknown as MessageRow | undefined;
    let reads: ChatInfo['reads'] = null;
    if (chat.kind === 'direct') {
      const rows = this.db.prepare('SELECT account_id, read_seq FROM chat_members WHERE chat_id = ? AND account_id <> ?').all(chat.id, account) as { account_id: string; read_seq: number }[];
      reads = Object.fromEntries(rows.map((row) => [row.account_id, row.read_seq]));
    }
    return {
      id: chat.id,
      kind: chat.kind,
      space: chat.space_id,
      spaceName: this.spaceName(chat),
      name: chat.name,
      topic: chat.topic,
      general: chat.general === 1,
      createdBy: chat.created_by,
      createdAt: chat.created_at,
      archived: chat.archived_at,
      members: people.map((person) => ({ id: person.id, name: person.name || person.email, ...(person.picture && { picture: person.picture }) })),
      gone: people.filter((person) => person.disabled_at !== null).map((person) => person.id),
      // Without those held back from them: what they have not read ends at the last they see.
      lastSeq: this.lastSeq(chat, account),
      last: lastRow ? this.messagesOf([lastRow])[0]! : null,
      joined,
      readSeq,
      notify,
      ...(muted !== null && { mutedUntil: muted }),
      hidden: me?.hidden === 1,
      unread,
      alerts,
      reads,
      manage: chat.kind !== 'direct' && chat.space_id !== null && (chat.created_by === account || this.managesSpace(chat.space_id, account)),
      ...(chat.meeting_id && { meeting: chat.meeting_id }),
      ...(chat.agent_id && { agent: { id: chat.agent_id, name: (this.db.prepare('SELECT name FROM agent_identities WHERE id = ?').get(chat.agent_id) as { name: string } | undefined)?.name ?? 'Agent' } }),
    };
  }
}

/**
 * A conversation as Markdown, a file a month (design/chat.md, 10): day headings, each message
 * under who wrote it and when, a reply with its quote, a forward with where it came from, and its
 * files as links. A file is kept once in `attachments.kept`, under `attachments.folder`, which a
 * month's file reaches as `attachments.link`. What Export… gives, and the server's export of a
 * space under Chat/; it only reads.
 */
/**
 * A call's message as a line of words (design/calls.md 2.6, 3.7, 9): what an agent reads and an
 * export writes, `Call · 12 min · Kaan Arslan, Mert Kaya`, `Missed call`, `Meeting · 32 min · 6 people`.
 */
export function callLine(call: CallState, nameOf: (id: string) => string): string {
  const span = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} sec` : `${Math.round(ms / 60_000)} min`);
  if (call.meeting) return call.endedAt === null ? 'Meeting in progress' : `Meeting · ${span(call.endedAt - call.startedAt)} · ${call.joined.length === 1 ? '1 person' : `${call.joined.length} people`}`;
  const unanswered = call.answeredAt === null && call.rung.length > 0;
  if (call.endedAt === null) return unanswered ? 'Calling…' : `Call in progress · ${call.in.map(nameOf).join(', ')}`;
  if (unanswered) return call.video ? 'Missed video call' : 'Missed call';
  if (call.joined.length <= 1) return 'Call ended · nobody joined';
  return `Call · ${span(call.endedAt - (call.answeredAt ?? call.startedAt))} · ${call.joined.map(nameOf).join(', ')}`;
}

export function transcriptOf(db: Db, chat: { id: string; topic: string }, title: string, timeZone: string, attachments: { folder: string; link: string; kept: Map<string, ExportEntry> }, reader = ''): ExportEntry[] {
  const zone = validZone(timeZone);
  const rows = db.prepare(`SELECT * FROM messages WHERE chat_id = ? AND ${SHOWN} ORDER BY seq`).all(chat.id, reader) as unknown as MessageRow[];
  const calls = callStates(db, rows.map((row) => row.call_id).filter((each): each is string => each !== null));
  const names = new Map<string, string>();
  const nameOf = (account: string) => {
    if (!names.has(account)) {
      const row = db.prepare('SELECT name, email FROM accounts WHERE id = ?').get(account) as { name: string; email: string } | undefined;
      names.set(account, row ? row.name || row.email : 'Someone');
    }
    return names.get(account)!;
  };
  const agents = new Map<string, string>();
  const agentOf = (agent: string) => {
    if (!agents.has(agent)) agents.set(agent, (db.prepare('SELECT name FROM agent_identities WHERE id = ?').get(agent) as { name: string } | undefined)?.name ?? 'Agent');
    return agents.get(agent)!;
  };
  // A webhook's message is under its app's name.
  const webhooks = new Map((db.prepare('SELECT id, name FROM webhooks WHERE chat_id = ?').all(chat.id) as { id: string; name: string }[]).map((row) => [row.id, row.name]));
  const writerOf = (row: MessageRow) => (row.webhook_id && webhooks.get(row.webhook_id)) || nameOf(row.author_id);
  const month = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' });
  const monthName = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'long' });
  const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
  const files = filesIn(db, rows.filter((row) => row.deleted_at === null).map((row) => row.id));
  const months = new Map<string, { lines: string[]; day: string; at: number }>();
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const row of rows) {
    const key = month.format(row.created_at).slice(0, 7);
    let part = months.get(key);
    if (!part) {
      part = { lines: [`# ${title} · ${monthName.format(row.created_at)}`, ''], day: '', at: row.created_at };
      if (chat.topic) part.lines.push(chat.topic, '');
      months.set(key, part);
    }
    part.at = row.created_at;
    const today = day.format(row.created_at);
    if (today !== part.day) {
      part.day = today;
      part.lines.push(`## ${today}`, '');
    }
    const by = row.agent_id ? `${agentOf(row.agent_id)} · ${nameOf(row.author_id)}` : writerOf(row);
    part.lines.push(`**${by}** ${time.format(row.created_at)}${row.edited_at && !row.deleted_at ? ' (edited)' : ''}`);
    if (row.deleted_at) {
      part.lines.push('*This message was deleted.*', '');
      continue;
    }
    if (row.reply_to) {
      const source = byId.get(row.reply_to);
      if (!source || source.deleted_at) part.lines.push('> Message deleted', '');
      else part.lines.push(`> **${writerOf(source)}** ${plainOf(source.body).slice(0, 200) || 'A file'}`, '');
    }
    if (row.forward_from) {
      const from = JSON.parse(row.forward_from) as { kind: ChatKind; name: string; authorName: string };
      part.lines.push(`*Forwarded from ${from.kind === 'direct' ? 'a direct message' : `#${from.name}`} · ${from.authorName}*`);
    }
    const call = row.call_id ? calls.get(row.call_id) : undefined;
    if (call) part.lines.push(`*${callLine(call, nameOf)}*`);
    if (row.body.trim()) part.lines.push(textOf(row.body));
    for (const file of files.get(row.id) ?? []) {
      const stored = `${file.hash.slice(0, 8)}-${safeName(file.name || 'file')}`;
      if (!attachments.kept.has(file.hash)) attachments.kept.set(file.hash, { name: `${attachments.folder}/${stored}`, hash: file.hash, at: row.created_at });
      const link = encodeURI(`${attachments.link}/${stored}`);
      part.lines.push(file.type.startsWith('image/') ? `![${file.name}](${link})` : `[${file.name || 'File'}](${link})`);
    }
    part.lines.push('');
  }
  return [...months].map(([key, part]) => ({ name: `${key}.md`, text: part.lines.join('\n'), at: part.at }));
}

/** The files of messages, in their order, by message. */
function filesIn(db: Db, ids: string[]): Map<string, ChatFile[]> {
  const map = new Map<string, ChatFile[]>();
  if (!ids.length) return map;
  const rows = db.prepare(`SELECT * FROM message_files WHERE message_id IN (${marks(ids.length)}) ORDER BY message_id, n`).all(...ids) as unknown as FileRow[];
  for (const row of rows) map.set(row.message_id, [...(map.get(row.message_id) ?? []), fileOf(row)]);
  return map;
}

/** A file's row as the app reads it. */
function fileOf(row: FileRow): ChatFile {
  return {
    hash: row.hash,
    name: row.name,
    type: row.type,
    size: row.size,
    ...(row.width !== null && { width: row.width }),
    ...(row.height !== null && { height: row.height }),
    ...(row.duration !== null && { duration: row.duration }),
    ...(row.thumb !== null && { thumb: row.thumb }),
    ...(row.codec !== null && { codec: row.codec }),
    ...(row.play !== null && row.play_state === 'ready' && { play: row.play }),
    ...(row.play_state === 'converting' && { preparing: true as const }),
  };
}

/** The web addresses in a message, each once: a link's words and address, or an address written as it is. */
export function linksIn(body: string): { url: string; text: string }[] {
  const found = new Map<string, string>();
  for (const match of body.matchAll(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)[^)]*\)|(https?:\/\/[^\s<>()[\]]+)/g)) {
    const url = (match[2] ?? match[3]!).replace(/[.,;:!?'"]+$/, '');
    if (!found.has(url)) found.set(url, match[1]?.trim() || url);
  }
  return [...found].map(([url, text]) => ({ url, text }));
}

/** A message's words for its export: a mention as @Name, a chip and a message's link by their words. */
function textOf(body: string): string {
  return body.replace(/\[([^\]]*)\]\(scrawl:[^)]*\)/g, '$1');
}

/** A message as plain words, for a quote in the export. */
function plainOf(body: string): string {
  return textOf(body)
    .replace(/```[^\n]*\n?/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A name a file can have on any computer. */
function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim().slice(0, 120);
}

/** A time zone the export can use; UTC when it is not one. */
function validZone(zone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
}
