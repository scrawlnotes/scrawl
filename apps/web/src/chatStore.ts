import {
  applyChatChanges,
  type CallEvent,
  type ChatBlocked,
  ChatClient,
  type ChatEvent,
  type ChatFile,
  type ChatInfo,
  type ChatNotify,
  type ChatKept,
  type ChatMessage,
  type ChatNoticeEvent,
  type ChatOpenedEvent,
  fetchFile,
  newMessageId,
  type parseChatLink,
  RemoteOffline,
  ServerAccount,
  ServerError,
  ServerLive,
  type WakeState,
  withMessages,
} from '@scrawlnotes/core';
import { useSyncExternalStore } from 'react';
import { measure } from './chatMedia';
import { seeRoom } from './chatOpened';
import { knownServers, onServersChanged, serverKey } from './servers';
import { inFront } from './storage';

// Messaging on this device (design/chat.md, 11.5): for every server it is signed in to that has
// messaging, the conversations and their latest messages, kept on the device so that Chat opens
// at once and reads without a network; what is written before it is sent; who is writing and who
// is using Scrawl. A live channel of its own brings what happens as it happens, and the device
// says on it whether Scrawl is in use here and which conversation is on its screen.

/** A message written here and not sent yet: shown at once, sent when the server is reached. */
export interface Pending {
  id: string;
  chat: string;
  body: string;
  replyTo: string | null;
  /** Its files, uploaded before it was written. */
  files: ChatFile[];
  /** Its files from this device, sent to the server before it, as WhatsApp's: it goes once they are there. */
  uploads?: Upload[];
  at: number;
  /** Why the server would not take it; unset while it waits to be sent. */
  failed?: string;
  /** The server's words for it, for a word not allowed there. */
  why?: string;
}

/** A file of a message written here, on its way to the server: how far it went, then what it is there. */
export interface Upload {
  key: string;
  name: string;
  type: string;
  size: number;
  sent: number;
  width?: number;
  height?: number;
  /** Its picture on this device, while the message is not sent. */
  preview?: string;
  file?: ChatFile;
}

/** How long a file that did not reach the server waits before it is sent again; after the last, the message says Not sent with Retry. */
const UPLOAD_AGAIN_MS = [2000, 5000, 15_000, 30_000, 60_000];

/** How long a file's sending may stand still before it is begun again. */
const UPLOAD_STILL_MS = 60_000;

/** How long a file read from the server waits before it is asked for again, when it did not come. */
const FILE_AGAIN_MS = [2000, 5000, 15_000, 30_000];

/** How long what is written here waits to be sent again, the server out of reach. */
const SEND_AGAIN_MS = 10_000;
/** How long what changed is waited for. */
const TURN_MS = 30_000;
/** Asked this long ago and not answered as the app comes back, it was asked on a connection gone with the device's sleep. */
const TURN_OLD_MS = 4000;

/** Where a file not uploaded yet is kept on the device, so that a message closed with the app goes when it opens again. */
const unsentAddress = (url: string, key: string) => `${url}/unsent/${key}`;

/** Waits, or less once the device is back online. */
const waitOrOnline = (ms: number, stop?: AbortSignal) =>
  new Promise<void>((done) => {
    const end = () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', end);
      stop?.removeEventListener('abort', end);
      done();
    };
    const timer = window.setTimeout(end, ms);
    window.addEventListener('online', end);
    stop?.addEventListener('abort', end);
  });

/** One server's messaging, as the screens read it. */
/**
 * Whether a link's conversation can open: its server has answered, or the message's conversation is
 * kept on this device, the message itself read once it is open. A call's link waits for the server.
 */
export const canOpen = (servers: ChatServer[], link: ReturnType<typeof parseChatLink>) =>
  link !== null && servers.some((each) => each.url === link.server && (each.ready || (link.message !== '' && each.chats.some((chat) => chat.id === link.chat))));

export interface ChatServer {
  url: string;
  /** Who this device is there. */
  me: string;
  chats: ChatInfo[];
  /** The public rooms of this person's spaces they are not in (design/chat.md 33). */
  joinable: ChatInfo[];
  messages: { [chat: string]: ChatMessage[] };
  /** Whether a conversation has older messages than those here. */
  older: { [chat: string]: boolean };
  pending: Pending[];
  /** Who is writing in each conversation, until when. */
  typing: { [chat: string]: { [account: string]: number } };
  /** Who of those sharing a space is using Scrawl now. */
  active: string[];
  /** The largest file the server takes, in megabytes; null when it does not say. */
  maxFileMb: number | null;
  /** A room read without being in it, from Browse rooms: there while it is open. */
  visiting: ChatInfo | null;
  /** Whether it sends notifications by Web Push (design/chat.md, 11.4). */
  push: boolean;
  /** Whether voice and video calls work there (design/calls.md 1.2). */
  calls: boolean;
  /** Whether its conversations were asked of the server once, reached or not: before that, one missing may only be on its way. */
  ready: boolean;
  /** By message, how waking the person's agents it mentions goes (design/agent-wake.md 13); not kept: gone when the page opens again. */
  woken: { [message: string]: { [agent: string]: Woke } };
  /** Whom this person blocked there; null on a server from before Report and Block. */
  blocked: ChatBlocked[] | null;
  /** When this person, who runs the server, was last told of a report or of a password asked for; what shows them asks again. */
  reported: number;
}

/** The line under a message for one agent it woke: its state, and for `again` when it is tried again. */
export interface Woke {
  name: string;
  state: Exclude<WakeState, 'answered'>;
  again?: number;
}

export interface ChatSnapshot {
  servers: ChatServer[];
  /** What is unread and tells this person, in all of them. */
  alerts: number;
}

/** How many of a conversation's messages are kept on the device; older ones come from the server. */
const KEEP = 500;
/** How long someone shows as writing after they last said so. */
const TYPING_MS = 6000;
/** How often this device says its person is writing, while they are. */
const TYPING_EVERY_MS = 3000;
/** How long after the last touch Scrawl counts as in use. */
const IN_USE_MS = 5 * 60 * 1000;

// ---------- kept on the device ----------

interface Kept extends ChatKept {
  url: string;
  me: string;
  pending: Pending[];
  /** What the server said of itself the last time: the largest file it takes, whether it sends notifications. */
  maxFileMb?: number | null;
  push?: boolean;
  calls?: boolean;
  blocked?: ChatBlocked[] | null;
}

const DB = 'scrawl-chat';
const STORE = 'servers';

/** How long the device's store has to open: one that does not, as a browser's can hang, keeps nothing this time. */
const OPEN_MS = 5000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'url' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    window.setTimeout(() => reject(new Error('The device’s store did not open')), OPEN_MS);
  });
}

let db: Promise<IDBDatabase> | null = null;
const database = () =>
  (db ??= openDb().catch((error: unknown) => {
    // Opened again the next time it is needed.
    db = null;
    throw error;
  }));

async function readKept(url: string): Promise<Kept | null> {
  try {
    const store = (await database()).transaction(STORE).objectStore(STORE);
    return await new Promise((resolve) => {
      const request = store.get(url);
      request.onsuccess = () => resolve((request.result as Kept | undefined) ?? null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeKept(kept: Kept) {
  try {
    const store = (await database()).transaction(STORE, 'readwrite').objectStore(STORE);
    store.put(kept);
  } catch {
    // Not kept: the next opening asks the server for everything.
  }
}

// ---------- the drafts and the conversation on screen ----------

const draftKey = (url: string, chat: string) => `scrawl.chatDraft:${url}:${chat}`;
/** In-memory cache so ChatList never calls synchronous localStorage.getItem during render loops. */
const draftCache = new Map<string, string>();

/** What was written in a conversation and not sent, on this device. */
export function draftOf(url: string, chat: string): string {
  const key = draftKey(url, chat);
  const cached = draftCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const value = localStorage.getItem(key) ?? '';
    draftCache.set(key, value);
    return value;
  } catch {
    return '';
  }
}

export function keepDraft(url: string, chat: string, text: string) {
  const key = draftKey(url, chat);
  const kept = text.trim() ? text : '';
  draftCache.set(key, kept);
  try {
    if (kept) localStorage.setItem(key, kept);
    else localStorage.removeItem(key);
  } catch {
    // Not kept: the draft goes with the conversation.
  }
}

const OPEN = 'scrawl.chatOpen';

/** The conversation last open in Chat on this device. */
export function lastOpen(): { url: string; chat: string } | null {
  try {
    const value = JSON.parse(localStorage.getItem(OPEN) ?? 'null') as { url?: unknown; chat?: unknown } | null;
    return value && typeof value.url === 'string' && typeof value.chat === 'string' ? { url: value.url, chat: value.chat } : null;
  } catch {
    return null;
  }
}

export function keepOpen(url: string, chat: string) {
  try {
    localStorage.setItem(OPEN, JSON.stringify({ url, chat }));
  } catch {
    // Not kept: Chat opens on its first conversation.
  }
}

// ---------- one server ----------

class OneServer {
  readonly client: ChatClient;
  private live: ServerLive | null = null;
  state: ChatServer;
  private cursor: number | null = null;
  private turning: Promise<void> | null = null;
  private again = false;
  /** Turns in a row that did not reach the server, and the next try. */
  private missed = 0;
  private retrying = 0;
  private resending = 0;
  /** Each conversation's latest message as the last turn left it: what is past it is new here. */
  private latest = new Map<string, number>();
  /** What came since then, not told yet: a turn may stop halfway. */
  private came: ChatMessage[] = [];
  /** What changed, as it is being asked: since when, and what gives it up. */
  private asking = { at: 0, stop: new AbortController() };
  private saving = 0;
  private typedAt = new Map<string, number>();

  constructor(
    readonly url: string,
    me: string,
    maxFileMb: number | null,
    push: boolean,
    calls: boolean,
    private readonly changed: () => void,
    /** Opened from what this device keeps, the server out of reach: it is asked about itself once reached. */
    private unconfirmed = false,
  ) {
    this.client = new ChatClient({ url, token: () => serverKey(url) });
    this.state = { url, me, chats: [], joinable: [], messages: {}, older: {}, pending: [], typing: {}, active: [], maxFileMb, visiting: null, push, calls, ready: false, woken: {}, blocked: null, reported: 0 };
  }

  async start() {
    const kept = await readKept(this.url);
    if (kept && kept.me === this.state.me) {
      this.cursor = kept.cursor;
      for (const chat of kept.chats) this.latest.set(chat.id, chat.lastSeq);
      // A picture's address does not outlive the page: it is made again from the file kept on the device.
      const pending = kept.pending.filter((each) => !each.failed).map((each) => (each.uploads ? { ...each, uploads: each.uploads.map(({ preview: _, ...upload }) => upload) } : each));
      this.set({ chats: kept.chats, joinable: kept.joinable ?? [], messages: kept.messages, pending, blocked: kept.blocked ?? null });
      for (const each of pending) for (const upload of each.uploads ?? []) if (!upload.file && isPicture(upload.type)) void this.unsent(upload.key).then((blob) => blob && this.changeUpload(each.id, upload.key, { preview: URL.createObjectURL(blob) }));
    }
    this.live = new ServerLive({
      url: this.url,
      token: () => serverKey(this.url),
      onChanged: () => undefined,
      onLive: (on) => {
        // Closed, or could not open, as behind an office's proxy: asked the other way, each time it is tried.
        if (!on) return void this.turn();
        if (this.unconfirmed) {
          this.unconfirmed = false;
          void store.confirm(this.url);
        }
        // Back on the channel: what changed meanwhile, what waits to go, and whether this device is in use.
        this.askAfresh();
        void this.flush();
        store.tellUse(true);
      },
      onEvent: (event) => this.heard(event as ChatEvent),
    });
    this.live.start();
    await this.turn();
    this.set({ ready: true });
    void this.flush();
  }

  stop() {
    window.clearTimeout(this.saving);
    window.clearTimeout(this.retrying);
    window.clearTimeout(this.resending);
    this.live?.stop();
    this.live = null;
    for (const pending of this.urls.values()) void pending.then((href) => URL.revokeObjectURL(href)).catch(() => undefined);
    this.urls.clear();
    this.pinnedUrls.clear();
  }

  wake() {
    this.live?.wake();
    this.askAfresh();
  }

  say(message: object) {
    this.live?.send(message);
  }

  /** Asked about itself again the next time the channel reaches it. */
  unconfirm() {
    this.unconfirmed = true;
  }

  /** What the server says of itself now, once it is reached after an opening without it. */
  took(maxFileMb: number | null, push: boolean, calls: boolean) {
    this.unconfirmed = false;
    this.set({ maxFileMb, push, calls });
  }

  private set(change: Partial<ChatServer>, persist = true) {
    this.state = { ...this.state, ...change };
    this.changed();
    if (!persist) return;
    window.clearTimeout(this.saving);
    this.saving = window.setTimeout(() => this.save(), 800);
  }

  private save() {
    const messages: Kept['messages'] = {};
    for (const [chat, list] of Object.entries(this.state.messages)) messages[chat] = list.slice(-KEEP);
    void writeKept({ url: this.url, me: this.state.me, chats: this.state.chats, joinable: this.state.joinable, messages, cursor: this.cursor, pending: this.state.pending, maxFileMb: this.state.maxFileMb, push: this.state.push, calls: this.state.calls, blocked: this.state.blocked });
  }

  /**
   * Asks what changed since the last number seen, as many pages as there are; one turn at a time.
   * One that did not reach the server is made again in a while: nothing else would ask until the
   * next message. Then each conversation's new messages are told, however they came.
   */
  turn(): Promise<void> {
    if (this.turning) {
      this.again = true;
      return this.turning;
    }
    window.clearTimeout(this.retrying);
    this.turning = (async () => {
      try {
        do {
          this.again = false;
          let more = true;
          while (more) {
            const changes = await this.ask();
            // A public room this person was taken out of, or left on another device, is not new to them.
            for (const room of changes.joinable ?? []) if (this.state.chats.some((each) => each.id === room.id)) seeRoom(this.url, room.id);
            const was = this.state.visiting;
            const now = was && changes.joinable?.find((each) => each.id === was.id);
            // Deleted, archived or made private while it was read: it is not there to read any more.
            const gone = was && !was.joined && was.archived === null && changes.joinable && !now;
            const visiting = gone ? null : (now ?? was);
            const kept = applyChatChanges({ chats: this.state.chats, messages: this.state.messages, cursor: this.cursor }, changes, visiting?.id);
            this.cursor = kept.cursor;
            this.set({ chats: kept.chats, joinable: kept.joinable, messages: kept.messages, visiting, blocked: changes.blocked ?? null });
            // Its new messages do not come by themselves, as those of one's own conversations do.
            if (now && now.lastSeq > (kept.messages[now.id]?.at(-1)?.seq ?? 0)) void this.load(now.id);
            this.came.push(...changes.messages);
            more = changes.more === true;
          }
        } while (this.again);
        this.missed = 0;
        this.tellNew();
      } catch (error) {
        // Signed out: what is kept stays.
        if (error instanceof RemoteOffline && this.live) this.retrying = window.setTimeout(() => void this.turn(), Math.min(30_000, 2000 * 2 ** this.missed++));
      } finally {
        this.turning = null;
      }
    })();
    return this.turning;
  }

  private async ask() {
    const stop = new AbortController();
    this.asking = { at: Date.now(), stop };
    const timer = window.setTimeout(() => stop.abort(), TURN_MS);
    try {
      return await this.client.changes(this.cursor, stop.signal);
    } finally {
      window.clearTimeout(timer);
    }
  }

  /** Asks what changed as the app or the channel comes back: not behind a question from before, whose answer may never come. */
  private askAfresh() {
    if (!this.turning || Date.now() - this.asking.at < TURN_OLD_MS) return void this.turn();
    this.asking.stop.abort();
    void this.turning.then(() => this.turn());
  }

  /** New messages, not ones changed, once the counts are in: one a conversation, the latest that tells the person. */
  private tellNew() {
    const told = new Set<string>();
    for (const message of this.came.splice(0).sort((a, b) => b.seq - a.seq)) {
      if (told.has(message.chat) || message.seq <= (this.latest.get(message.chat) ?? 0)) continue;
      if (store.onNew?.(this.url, message)) told.add(message.chat);
    }
    for (const chat of this.state.chats) this.latest.set(chat.id, chat.lastSeq);
  }

  private heard(event: ChatEvent) {
    if (event.type === 'message') {
      this.put([event.message]);
      // The counts are the server's: they come with the next turn, and a notification after them.
      void this.turn();
      if (event.reacted) store.onReacted?.(this.url, event.message, event.reacted);
    } else if (event.type === 'chat') void this.turn();
    else if (event.type === 'notice') {
      if (/^(report|password):/.test(event.tag)) this.set({ reported: Date.now() }, false);
      store.onNotice?.(this.url, event);
    }
    else if (event.type === 'opened') store.onOpened?.(this.url, event);
    else if (event.type === 'ring' || event.type === 'ring-stop' || event.type === 'call') store.onCall?.(this.url, event);
    else if (event.type === 'meetings') store.onMeetings?.(this.url);
    else if (event.type === 'wake') {
      // A server before `state` says only whether it went.
      const state = event.state ?? (event.ok ? 'sent' : 'failed');
      const { [event.agent]: _gone, ...others } = this.state.woken[event.message] ?? {};
      // Answered: the answer is under it, and the line goes.
      const lines = state === 'answered' ? others : { ...others, [event.agent]: { name: event.name, state, ...(event.again !== undefined && { again: event.again }) } };
      this.set({ woken: { ...this.state.woken, [event.message]: lines } }, false);
    }
    else if (event.type === 'typing') {
      const typing = { ...this.state.typing, [event.chat]: { ...this.state.typing[event.chat], [event.account]: Date.now() + TYPING_MS } };
      this.set({ typing }, false);
      window.setTimeout(() => this.changed(), TYPING_MS + 50);
    } else if (event.type === 'presence') {
      if ('account' in event) {
        const others = this.state.active.filter((each) => each !== event.account);
        this.set({ active: event.active ? [...others, event.account] : others }, false);
      } else this.set({ active: event.active }, false);
    }
  }

  /** Messages as they now are, into their conversations; one written here takes the place of its pending copy. */
  put(messages: ChatMessage[]) {
    const byChat = { ...this.state.messages };
    for (const message of messages) byChat[message.chat] = withMessages(byChat[message.chat] ?? [], [message]);
    const sent = new Set(messages.map((message) => message.id));
    this.state.pending.filter((each) => sent.has(each.id)).forEach((each) => this.forget(each));
    this.set({ messages: byChat, pending: this.state.pending.filter((each) => !sent.has(each.id)) });
  }

  /** The latest messages of a conversation, when none are here yet. */
  async open(chat: string) {
    // Those of a room not joined may have got old: they are asked for again.
    if (this.state.messages[chat]?.length && this.state.chats.some((each) => each.id === chat)) return;
    await this.load(chat);
  }

  private async load(chat: string) {
    try {
      const page = await this.client.messages(chat, { limit: 60 });
      const had = this.state.messages[chat] ?? [];
      const first = page.messages[0]?.seq ?? 0;
      // Those before the page stay only with nothing missing between.
      const kept = first <= (had.at(-1)?.seq ?? 0) + 1 ? had : [];
      const older = kept.length && kept[0]!.seq < first ? (this.state.older[chat] ?? page.older) : page.older;
      this.set({ messages: { ...this.state.messages, [chat]: withMessages(kept, page.messages) }, older: { ...this.state.older, [chat]: older } });
    } catch {
      // Not reached: what is kept shows, and the conversation is asked for again when opened again.
    }
  }

  /** The page before the oldest message here. */
  async older(chat: string) {
    const first = this.state.messages[chat]?.[0];
    if (!first || first.seq <= 1) return this.set({ older: { ...this.state.older, [chat]: false } });
    const page = await this.client.messages(chat, { before: first.seq, limit: 60 });
    this.set({ messages: { ...this.state.messages, [chat]: withMessages(this.state.messages[chat] ?? [], page.messages) }, older: { ...this.state.older, [chat]: page.older } });
  }

  /** Writes a message: shown at once, sent now or when the server is reached. */
  send(chat: string, body: string, replyTo: string | null, files: ChatFile[] = [], blobs: File[] = []) {
    const uploads = blobs.map((blob): Upload => {
      const key = crypto.randomUUID();
      this.blobs.set(key, blob);
      void caches
        .open(FILES)
        .then((cache) => cache.put(unsentAddress(this.url, key), new Response(blob)))
        .catch(() => undefined);
      const type = blob.type || 'application/octet-stream';
      return { key, name: blob.name || 'file', type, size: blob.size, sent: 0, ...(isPicture(type) && { preview: URL.createObjectURL(blob) }) };
    });
    const pending: Pending = { id: newMessageId(), chat, body, replyTo, files, ...(uploads.length && { uploads }), at: Date.now() };
    this.set({ pending: [...this.state.pending, pending] });
    void this.flush();
  }

  /** The files of messages written here, while they are not on the server; kept on the device too. */
  private blobs = new Map<string, Blob>();
  /** The messages whose files are being sent, each with what stops them. */
  private uploading = new Map<string, AbortController>();

  private async unsent(key: string): Promise<Blob | null> {
    const here = this.blobs.get(key);
    if (here) return here;
    const kept = await caches
      .open(FILES)
      .then((cache) => cache.match(unsentAddress(this.url, key)))
      .catch(() => undefined);
    const blob = kept ? await kept.blob() : null;
    if (blob) this.blobs.set(key, blob);
    return blob;
  }

  private changeUpload(id: string, key: string, patch: Partial<Upload>, persist = false) {
    this.set(
      { pending: this.state.pending.map((each) => (each.id === id && each.uploads ? { ...each, uploads: each.uploads.map((upload) => (upload.key === key ? { ...upload, ...patch } : upload)) } : each)) },
      persist,
    );
  }

  /**
   * Sends a message's files, one after another, each with its small picture: one that does not
   * reach the server is sent again in a while, sooner once the device is back online; after the
   * last try the message says Not sent, with Retry. Then the message goes.
   */
  private async carry(pending: Pending) {
    if (this.uploading.has(pending.id)) return;
    const stop = new AbortController();
    this.uploading.set(pending.id, stop);
    try {
      for (const upload of pending.uploads ?? []) {
        if (upload.file) continue;
        const blob = await this.unsent(upload.key);
        if (!blob) throw new Error('lost');
        const measured = await measure(blob);
        if (measured.width) this.changeUpload(pending.id, upload.key, { width: measured.width, height: measured.height, ...(measured.thumb && !isPicture(upload.type) && { preview: URL.createObjectURL(measured.thumb) }) });
        for (let tries = 0; ; tries++) {
          try {
            const thumb = measured.thumb ? (await this.upload(measured.thumb, () => undefined, stop.signal)).hash : undefined;
            const sent = await this.upload(blob, (count) => this.changeUpload(pending.id, upload.key, { sent: count }), stop.signal);
            const file: ChatFile = {
              hash: sent.hash,
              name: upload.name,
              type: upload.type,
              size: sent.size,
              ...(measured.width && { width: measured.width }),
              ...(measured.height && { height: measured.height }),
              ...(measured.duration !== undefined && Number.isFinite(measured.duration) && { duration: measured.duration }),
              ...(thumb && { thumb }),
            };
            this.changeUpload(pending.id, upload.key, { sent: upload.size, file }, true);
            break;
          } catch (error) {
            if (stop.signal.aborted) return;
            const wait = UPLOAD_AGAIN_MS[tries];
            if ((error instanceof Error && error.message === 'too-large') || wait === undefined) throw error;
            this.changeUpload(pending.id, upload.key, { sent: 0 });
            await waitOrOnline(wait, stop.signal);
            if (stop.signal.aborted) return;
          }
        }
      }
    } catch {
      this.set({ pending: this.state.pending.map((each) => (each.id === pending.id ? { ...each, failed: 'upload' } : each)) });
      return;
    } finally {
      this.uploading.delete(pending.id);
    }
    void this.flush();
  }

  /** A message's files from this device, once it went or was deleted. */
  private forget(pending: Pending) {
    this.uploading.get(pending.id)?.abort();
    for (const upload of pending.uploads ?? []) {
      if (upload.preview) URL.revokeObjectURL(upload.preview);
      this.blobs.delete(upload.key);
      void caches
        .open(FILES)
        .then((cache) => cache.delete(unsentAddress(this.url, upload.key)))
        .catch(() => undefined);
    }
  }

  /** Sends what waits, in the order it was written; one the server refuses is marked, the rest go on. */
  private flushing = false;
  async flush() {
    if (this.flushing) return;
    this.flushing = true;
    try {
      for (const was of this.state.pending) {
        // As it is now: its files may have gone meanwhile, or it was deleted.
        const pending = this.state.pending.find((each) => each.id === was.id);
        if (!pending || pending.failed) continue;
        // One whose files are on their way goes once they are there; those after it do not wait.
        if (pending.uploads?.some((upload) => !upload.file)) {
          void this.carry(pending);
          continue;
        }
        const files = [...(pending.files ?? []), ...(pending.uploads ?? []).map((upload) => upload.file!)];
        try {
          const sent = await this.client.send(pending.chat, { id: pending.id, body: pending.body, replyTo: pending.replyTo, files });
          this.put([sent]);
        } catch (error) {
          if (error instanceof RemoteOffline) {
            window.clearTimeout(this.resending);
            if (this.live) this.resending = window.setTimeout(() => void this.flush(), SEND_AGAIN_MS);
            break;
          }
          const why = error instanceof ServerError ? error.code || 'server' : 'server';
          this.set({ pending: this.state.pending.map((each) => (each.id === pending.id ? { ...each, failed: why, why: wordRefused(error) ?? undefined } : each)) });
        }
      }
    } finally {
      this.flushing = false;
    }
    void this.turn();
  }

  retry(id: string) {
    this.set({ pending: this.state.pending.map((each) => (each.id === id ? { ...each, failed: undefined } : each)) });
    void this.flush();
  }

  discard(id: string) {
    const pending = this.state.pending.find((each) => each.id === id);
    if (pending) this.forget(pending);
    this.set({ pending: this.state.pending.filter((each) => each.id !== id) });
  }

  /** Someone read up to a message here: the list says so at once, the server after. */
  read(chat: string, seq: number) {
    const info = this.state.chats.find((each) => each.id === chat);
    if (!info || !info.joined || seq <= info.readSeq) return;
    this.set({ chats: this.state.chats.map((each) => (each.id === chat ? { ...each, readSeq: seq, unread: seq >= each.lastSeq ? 0 : each.unread, alerts: seq >= each.lastSeq ? 0 : each.alerts } : each)) });
    void this.client
      .read(chat, seq)
      .then((fresh) => this.set({ chats: this.state.chats.map((each) => (each.id === chat ? fresh : each)) }))
      .catch(() => undefined);
  }

  /** Says this person is writing in a conversation, every few seconds while they are. */
  typing(chat: string) {
    const now = Date.now();
    if (now - (this.typedAt.get(chat) ?? 0) < TYPING_EVERY_MS) return;
    this.typedAt.set(chat, now);
    this.say({ type: 'typing', chat });
  }

  async edit(message: string, body: string) {
    this.put([await this.client.edit(message, body)]);
  }

  async remove(message: string) {
    this.put([await this.client.remove(message)]);
  }

  async removePreview(message: string) {
    this.put([await this.client.removePreview(message)]);
  }

  async react(message: string, emoji: string, on: boolean) {
    this.put([await this.client.react(message, emoji, on)]);
  }

  /** Blocks someone, or unblocks them (design/chat.md 37); what they could not reach meanwhile does not come. */
  async block(account: string, on: boolean) {
    this.set({ blocked: await this.client.block(account, on) });
    void this.turn();
  }

  // ---------- rooms (design/chat.md, 2 and 8.1) ----------

  /** Reads a room without being in it; null leaves it. The same room given again is taken as it is now: archived, say. */
  visit(chat: ChatInfo | null) {
    if (chat) seeRoom(this.url, chat.id);
    if (this.state.visiting !== chat) this.set({ visiting: chat }, false);
  }

  /** A change made, then what changed asked for, so that the list shows it before the answer is used. */
  private async made<T>(work: Promise<T>): Promise<T> {
    const done = await work;
    await this.turn();
    return done;
  }

  openRoom(room: { space: string; name: string; topic?: string; kind: 'public' | 'private'; members?: string[] }) {
    return this.made(this.client.openRoom(room));
  }

  /** A space's rooms for Browse rooms: its public ones, the private ones this person is in, and those archived. */
  rooms(space: string) {
    return this.client.rooms(space);
  }

  async join(chat: string) {
    const joined = await this.made(this.client.join(chat));
    // What was written while it was only read, or before, does not come by itself.
    await this.load(chat);
    if (this.state.visiting?.id === chat) this.set({ visiting: null });
    return joined;
  }

  add(chat: string, accounts: string[]) {
    return this.made(this.client.add(chat, accounts));
  }

  async leave(chat: string) {
    seeRoom(this.url, chat);
    await this.made(this.client.leave(chat, this.state.me));
    // One read while the list had not caught up, as a room just opened, goes with it.
    if (this.state.visiting?.id === chat) this.set({ visiting: null });
  }

  /** Takes someone out of a room: whoever opened it and its space's managers do. */
  takeOut(chat: string, account: string) {
    return this.made(this.client.leave(chat, account));
  }

  /** A direct message off the list until its next message, or back on it. */
  hide(chat: string, hidden: boolean) {
    return this.made(this.client.setMine(chat, { hidden }));
  }

  /** What a conversation tells this person: all, mentions or nothing; null for its kind's own. */
  notify(chat: string, notify: ChatNotify | null) {
    return this.made(this.client.setMine(chat, { notify }));
  }

  /** Muted until then, its choice kept to come back to; null unmutes it now. */
  muteUntil(chat: string, until: number | null) {
    return this.made(this.client.setMine(chat, { mutedUntil: until }));
  }

  changeRoom(chat: string, change: { name?: string; topic?: string; kind?: 'public' | 'private'; archived?: boolean }) {
    return this.made(this.client.changeRoom(chat, change));
  }

  /** Deletes a room for everyone; an archived one read here goes with it. */
  async deleteRoom(chat: string) {
    await this.made(this.client.deleteRoom(chat));
    if (this.state.visiting?.id === chat) this.set({ visiting: null });
  }

  /** The direct message with these people: the one there is, back on the list, or a new one. */
  direct(people: string[]) {
    return this.made(this.client.direct(people));
  }

  shared(chat: string) {
    return this.client.shared(chat);
  }

  /** A room's webhooks (design/chat.md 35). */
  webhooks(chat: string) {
    return this.client.webhooks(chat);
  }

  addWebhook(chat: string, name: string) {
    return this.client.addWebhook(chat, name);
  }

  removeWebhook(chat: string, webhook: string) {
    return this.client.removeWebhook(chat, webhook);
  }

  /** The apps a private room's space has (design/chat.md 36). */
  connections(chat: string) {
    return this.client.connections(chat);
  }

  addConnection(chat: string, connection: string) {
    return this.client.addConnection(chat, connection);
  }

  removeConnection(chat: string, connection: string) {
    return this.client.removeConnection(chat, connection);
  }

  /** A conversation's export, its days and times as this device has them. */
  exportZip(chat: string) {
    return this.client.export(chat, Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  }

  /**
   * Forwards a message to other conversations of the server, each with the words written with it
   * first, as a message of its own (design/chat.md, 3.4).
   */
  async forward(message: string, chats: string[], note: string) {
    for (const chat of chats) {
      if (note.trim()) this.put([await this.client.send(chat, { id: newMessageId(), body: note })]);
      this.put([await this.client.send(chat, { id: newMessageId(), body: '', forwardOf: message })]);
    }
    void this.turn();
  }

  /**
   * Sends a file to the server, to attach to a message: its digest and size come back. How much
   * went is told as it goes; `stop` ends it.
   */
  upload(file: Blob, progress: (sent: number) => void, stop: AbortSignal): Promise<{ hash: string; size: number }> {
    return serverKey(this.url).then(
      (key) =>
        new Promise((resolve, reject) => {
          const request = new XMLHttpRequest();
          request.open('POST', `${this.url}/api/v1/chat/files`);
          if (key) request.setRequestHeader('Authorization', `Bearer ${key}`);
          let still = 0;
          const goes = () => {
            window.clearTimeout(still);
            still = window.setTimeout(() => request.abort(), UPLOAD_STILL_MS);
          };
          goes();
          request.onloadend = () => window.clearTimeout(still);
          request.upload.onprogress = (event) => {
            goes();
            progress(event.loaded);
          };
          request.onload = () => {
            if (request.status >= 200 && request.status < 300) resolve(JSON.parse(request.responseText) as { hash: string; size: number });
            else reject(new Error(request.status === 413 ? 'too-large' : 'upload'));
          };
          request.onerror = () => reject(new Error('offline'));
          request.onabort = () => reject(new Error('stopped'));
          stop.addEventListener('abort', () => request.abort());
          request.send(file);
        }),
    );
  }

  private urls = new Map<string, Promise<string>>();
  /** Reference count of blob URLs currently displayed on screen; pinned entries are never revoked by LRU eviction. */
  private pinnedUrls = new Map<string, number>();
  private static readonly MAX_URLS = 80;

  /** Keeps a file's object URL alive while mounted on screen; call the returned disposer on unmount. */
  pinFileUrl(hash: string): () => void {
    this.pinnedUrls.set(hash, (this.pinnedUrls.get(hash) ?? 0) + 1);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = (this.pinnedUrls.get(hash) ?? 1) - 1;
      if (next <= 0) this.pinnedUrls.delete(hash);
      else this.pinnedUrls.set(hash, next);
      this.trimUrls();
    };
  }

  private trimUrls(keep?: string) {
    if (this.urls.size <= OneServer.MAX_URLS) return;
    for (const hash of [...this.urls.keys()]) {
      if (this.urls.size <= OneServer.MAX_URLS) break;
      if (hash === keep || (this.pinnedUrls.get(hash) ?? 0) > 0) continue;
      const evicted = this.urls.get(hash);
      this.urls.delete(hash);
      void evicted?.then((href) => URL.revokeObjectURL(href)).catch(() => undefined);
    }
  }

  /**
   * A file of a message as an address the page shows: kept on the device once read, by its
   * digest, so that it is read from the server once, with LRU eviction of unpinned entries.
   */
  fileUrl(hash: string, type = ''): Promise<string> {
    let url = this.urls.get(hash);
    if (url) {
      this.urls.delete(hash);
      this.urls.set(hash, url);
      return url;
    }
    url = this.fileBlob(hash, type).then((blob) => URL.createObjectURL(blob));
    url.catch(() => this.urls.delete(hash));
    this.urls.set(hash, url);
    this.trimUrls(hash);
    return url;
  }

  /** Reads a file from the server, again in a while when it did not come; one refused is not asked for again. */
  private async askFile(address: string): Promise<Blob> {
    for (let tries = 0; ; tries++) {
      const key = await serverKey(this.url);
      const read = await fetchFile((signal) => fetch(address, { headers: key ? { Authorization: `Bearer ${key}` } : {}, signal })).catch(() => null);
      if (read instanceof Blob) return read;
      const wait = FILE_AGAIN_MS[tries];
      if ((read && read.status < 500) || wait === undefined) throw new Error(read ? `The server answered ${read.status}` : 'offline');
      await waitOrOnline(wait);
    }
  }

  /** A file of a message as it is, from what is kept on the device or else the server. */
  async fileBlob(hash: string, type = ''): Promise<Blob> {
    const address = `${this.url}/api/v1/chat/files/${hash}`;
    const kept = await caches
      .open(FILES)
      .then((cache) => cache.match(address))
      .catch(() => undefined);
    if (kept) return kept.blob();
    const blob = await this.askFile(address);
    const typed = type && !blob.type.startsWith(type.split('/')[0]!) ? new Blob([blob], { type }) : blob;
    void caches
      .open(FILES)
      .then((cache) => cache.put(address, new Response(typed, { headers: { 'Content-Type': typed.type } })))
      .catch(() => undefined);
    return typed;
  }
}

/** Written by its author or an agent of theirs, not by an app or a meeting's guest in their name. */
export const personal = (message: Pick<ChatMessage, 'webhook' | 'guest'>) => !message.webhook && !message.guest;

/** Whether someone this person blocked wrote a message. */
export const fromBlocked = (server: ChatServer, message: ChatMessage) => personal(message) && !!server.blocked?.some((each) => each.id === message.author);

/** What the server says of a message with a word not allowed there; null for any other refusal. */
export const wordRefused = (error: unknown) => (error instanceof ServerError && error.code === 'word' ? error.message : null);

/** A picture the page can show as it is. */
const isPicture = (type: string) => type.startsWith('image/') && type !== 'image/svg+xml';

/** Where the files of messages are kept on the device once read. */
const FILES = 'scrawl-chat-files';

// ---------- every server ----------

class ChatStore {
  private servers = new Map<string, OneServer>();
  private snapshot: ChatSnapshot = { servers: [], alerts: 0 };
  private listeners = new Set<() => void>();
  private started = false;
  private lastTouch = Date.now();
  private viewing: { url: string; chat: string } | null = null;
  private use = '';

  start() {
    if (this.started) return;
    this.started = true;
    onServersChanged(() => void this.follow());
    void this.follow();
    const touched = () => {
      const was = this.inUse();
      this.lastTouch = Date.now();
      if (!was) this.tellUse();
    };
    for (const event of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(event, touched, { passive: true });
    window.addEventListener('focus', () => this.tellUse());
    window.addEventListener('blur', () => this.tellUse());
    document.addEventListener('visibilitychange', () => {
      this.tellUse();
      if (document.visibilityState === 'visible') for (const server of this.servers.values()) server.wake();
    });
    window.addEventListener('online', () => {
      for (const server of this.servers.values()) server.wake();
      // A server out of reach at the opening, with nothing kept of it, is tried again.
      void this.follow();
    });
    window.setInterval(() => this.tellUse(), 30_000);
  }

  /** Tries the servers out of reach again in a while, when one was. */
  private again = 0;

  /**
   * Opens the servers signed in to that have messaging, and closes those signed out of. One out of
   * reach opens from what this device keeps of it, the server asked about itself once reached; one
   * with nothing kept is tried again in a minute, and when the device is back online.
   */
  private async follow() {
    window.clearTimeout(this.again);
    let missed = false;
    const known = knownServers();
    for (const [url, server] of this.servers) {
      if (known.some((each) => each.url === url)) continue;
      server.stop();
      this.servers.delete(url);
    }
    for (const each of known) {
      if (this.servers.has(each.url) || !(await serverKey(each.url))) continue;
      // Kept on this device: opened from it at once, so that Chat is there from the first frame; the
      // server is asked about itself meanwhile, and one signed out of or without messaging closes.
      const kept = await readKept(each.url);
      if (kept && (!each.id || kept.me === each.id)) {
        if (this.servers.has(each.url)) continue;
        const server = new OneServer(each.url, kept.me, kept.maxFileMb ?? null, kept.push ?? false, kept.calls ?? false, () => this.changed(), true);
        this.servers.set(each.url, server);
        void server.start();
        this.changed();
        void this.confirm(each.url);
        continue;
      }
      const account = new ServerAccount({ url: each.url, token: () => serverKey(each.url) });
      let me = each.id ?? '';
      let maxFileMb: number | null = null;
      let push = false;
      let calls = false;
      let unconfirmed = false;
      try {
        const status = await account.status();
        if (!status.chat) continue;
        maxFileMb = status.maxFileMb ?? null;
        push = status.push === true;
        calls = status.calls === true;
        if (!me) me = (await account.me()).id;
      } catch (error) {
        // Signed out, or refused: not opened. Out of reach: from what is kept, when this device keeps its messaging.
        if (!(error instanceof RemoteOffline)) continue;
        const kept = await readKept(each.url);
        if (!kept || (me && kept.me !== me)) {
          missed = true;
          continue;
        }
        me = kept.me;
        maxFileMb = kept.maxFileMb ?? null;
        push = kept.push ?? false;
        calls = kept.calls ?? false;
        unconfirmed = true;
      }
      if (this.servers.has(each.url)) continue;
      const server = new OneServer(each.url, me, maxFileMb, push, calls, () => this.changed(), unconfirmed);
      this.servers.set(each.url, server);
      void server.start();
    }
    if (missed) this.again = window.setTimeout(() => void this.follow(), 60_000);
    this.changed();
  }

  /**
   * A server opened from what this device keeps, reached now: what it says of itself is taken, and
   * one that has no messaging any more, or whose account is not this one, closes.
   */
  async confirm(url: string) {
    const server = this.servers.get(url);
    if (!server) return;
    const account = new ServerAccount({ url, token: () => serverKey(url) });
    try {
      const status = await account.status();
      if (status.chat && (await account.me()).id === server.state.me) return server.took(status.maxFileMb ?? null, status.push === true, status.calls === true);
    } catch (error) {
      // Out of reach again: asked once more when the channel reaches it.
      if (error instanceof RemoteOffline) return server.unconfirm();
    }
    server.stop();
    this.servers.delete(url);
    this.changed();
  }

  server(url: string): OneServer | undefined {
    return this.servers.get(url);
  }

  /** Told of a new message, once the counts are in: what shows it as a notification on the desktop. Whether it tells the person. */
  onNew: ((url: string, message: ChatMessage) => boolean) | null = null;
  /** Told of a reaction put on a message: what shows it as a notification on the desktop, when the message is the person's. */
  onReacted: ((url: string, message: ChatMessage, reacted: { by: string; emoji: string }) => void) | null = null;
  /** Told of a card's or a task's notice for this person (design/notifications.md): what shows it here. */
  onNotice: ((url: string, notice: ChatNoticeEvent) => void) | null = null;
  /** Told of cards and tasks the person opened, here or on another device: what takes their notifications away (design/notifications.md 19). */
  onOpened: ((url: string, opened: ChatOpenedEvent) => void) | null = null;
  /** Told of a call ringing, stopping, or changing (design/calls.md 8.6): what the calls on this device follow. */
  onCall: ((url: string, event: CallEvent) => void) | null = null;
  /** Told that meetings this person made or is invited to changed (design/calls.md 8.6): what reads them again. */
  onMeetings: ((url: string) => void) | null = null;

  /** Whether a conversation is on screen here, the window in front. */
  onScreen(url: string, chat: string): boolean {
    return this.viewing?.url === url && this.viewing.chat === chat && inFront();
  }

  /** Whether Scrawl is in use on this device now: on screen, in front, touched lately. */
  inUse(): boolean {
    return inFront() && Date.now() - this.lastTouch < IN_USE_MS;
  }

  viewingNow() {
    return this.viewing;
  }

  /** The conversation on screen in Chat, or none. */
  setViewing(viewing: { url: string; chat: string } | null) {
    this.viewing = viewing;
    this.tellUse();
  }

  /** Says on each server's channel whether Scrawl is in use here, and what is on screen; only when it changed. */
  tellUse(force = false) {
    const active = this.inUse();
    const now = JSON.stringify([active, this.viewing]);
    if (now === this.use && !force) return;
    this.use = now;
    for (const [url, server] of this.servers) server.say({ type: 'active', active, viewing: this.viewing?.url === url ? this.viewing.chat : null });
  }

  private changed() {
    const servers = [...this.servers.values()].map((server) => server.state);
    const alerts = servers.reduce((sum, server) => sum + server.chats.reduce((count, chat) => count + chat.alerts, 0), 0);
    this.snapshot = { servers, alerts };
    for (const heard of this.listeners) heard();
  }

  subscribe = (heard: () => void) => {
    this.listeners.add(heard);
    return () => this.listeners.delete(heard);
  };

  read = () => this.snapshot;
}

export const store = new ChatStore();

/** Messaging as the screens show it, again whenever it changes. */
export const useChat = () => useSyncExternalStore(store.subscribe, store.read);
