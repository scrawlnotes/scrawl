import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type ChatOpenedEvent, chatLink } from '@scrawlnotes/core';
import webpush from 'web-push';
import { Refused } from './auth';
import type { Chats } from './chat';
import type { Db } from './db';
import type { Live } from './live';

// Notifications on the phone and in the browser (design/chat.md, 6 and 11.4): Web Push, sent by
// this server straight to the push service of the browser that subscribed (Apple's, Google's,
// Mozilla's), encrypted for that browser alone; nothing of ours runs between. The server signs as
// itself (VAPID) with a key made at its first start and kept in the data folder.
//
// A new message tells those its conversation's rules say (Chats.alertsFor), but not while the
// conversation is on one of their screens; someone using Scrawl on a device has a minute to read
// it there before their other devices hear of it; and the device in use is told by the live
// channel, not by a push. What waits is kept in the process: a restart drops it, the message stays.
// A reaction tells whoever wrote the message the same way (Chats.reactionAlertFor).

/** How long a message waits for someone using Scrawl on a device before their other devices are told. */
export const WAIT_MS = 60_000;

/** A browser's subscription, as its Push API gives it. */
export interface PushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** What a push carries: what the service worker shows, and where a click goes. */
export interface PushPayload {
  title: string;
  body: string;
  /** What is unread and tells the person, everywhere: the app's badge. */
  badge: number;
  /** What is unread and tells them in this conversation: "3 new messages" under its notification. */
  count: number;
  server: string;
  chat: string;
  message: string;
  /** The message's place in its conversation: Mark as read on a phone reads up to it (design/mobile.md 4.1). */
  seq?: number;
  /** One notification a conversation: the next replaces it. */
  tag: string;
  /** A reaction's: it stays when its conversation is read. */
  reaction?: boolean;
  /** What a click opens when it is not a message: a card or a task (design/notifications.md 6). */
  href?: string;
  /** A notice's space and thing: opened on any device, its notification goes (design/notifications.md 19). */
  space?: string;
  item?: string;
  /** An incoming call's: a click opens it while it rings (design/calls.md 8.7). */
  call?: string;
}

/** What an iPhone is rung with (design/mobile.md 3.3): what its call screen says, and the call to answer. */
export interface PhoneRing {
  caller: string;
  from: string;
  call: string;
  server: string;
  chat: string;
  video: boolean;
}

/** How long an opening is kept to tell a device that comes back: as long as a push waits for it. */
const OPENED_KEPT_MS = 24 * 60 * 60 * 1000;
/** How long a push waits for a device: a day, and an incoming call no longer than it rings. */
const KEPT_S = 24 * 60 * 60;
const RING_S = 45;

/** A card's or a task's notice for one person (design/notifications.md): what it says, what a click opens, and what it is about. */
export interface NoticePush {
  title: string;
  body: string;
  href: string;
  /** One notification a thing: the next of the same replaces it. */
  tag: string;
  space: string;
  /** The card or the task, by its id: opened, what waits of it is not sent. */
  item: string;
}

/** Sends a push; the push service's status comes back, or the call throws with it. */
export type Sender = (subscription: PushSubscription, payload: string, options: { TTL: number; urgency: 'high' | 'normal' }) => Promise<{ statusCode: number }>;

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** The server's VAPID keys, made the first time and kept in `file`, which the backup has. */
export function vapidKeys(file: string): VapidKeys {
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as VapidKeys;
  const keys = webpush.generateVAPIDKeys();
  writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  return keys;
}

interface SubscriptionRow {
  endpoint: string;
  account_id: string;
  device_id: string;
  p256dh: string;
  auth: string;
}

export class Push {
  /** Messages waiting for someone who uses Scrawl elsewhere to read them there. */
  private readonly waiting = new Set<ReturnType<typeof setTimeout>>();
  /** A card's or a task's notices waiting, by the person, the space and the thing. */
  private readonly noticesWaiting = new Map<string, Set<ReturnType<typeof setTimeout>>>();
  /** When each person last opened a card or a task, by its space and itself; kept in the process, as what waits is. */
  private readonly openedLately = new Map<string, Map<string, { space: string; item: string; at: number }>>();
  private readonly sender: Sender;

  constructor(
    private readonly db: Db,
    private readonly live: Live,
    private readonly chats: Chats,
    readonly keys: VapidKeys,
    /** Who the server is to the push services: its address when it is https, else an email. */
    private readonly subject: string,
    /** Where the app is: what a push names as the server, as the app's links do. */
    private readonly server: string,
    sender?: Sender,
    private readonly later: (run: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout,
  ) {
    this.sender =
      sender ??
      ((subscription, payload, options) =>
        webpush.sendNotification(subscription, payload, { ...options, vapidDetails: { subject: this.subject, publicKey: this.keys.publicKey, privateKey: this.keys.privateKey } }));
  }

  /** A browser's subscription, for the person and the device that gave it; the same browser again replaces it. With `calls`, where an iPhone is rung. */
  subscribe(account: string, device: string, input: unknown, calls = false) {
    const given = input as Partial<PushSubscription> | null;
    const endpoint = typeof given?.endpoint === 'string' ? given.endpoint : '';
    const p256dh = typeof given?.keys?.p256dh === 'string' ? given.keys.p256dh : '';
    const auth = typeof given?.keys?.auth === 'string' ? given.keys.auth : '';
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 2000 || !p256dh || !auth) throw new Refused(400, 'bad-subscription', 'A push subscription has an https endpoint and its keys');
    this.db
      .prepare(
        `INSERT INTO push_subscriptions (endpoint, account_id, device_id, p256dh, auth, created_at, calls) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (endpoint) DO UPDATE SET account_id = excluded.account_id, device_id = excluded.device_id, p256dh = excluded.p256dh, auth = excluded.auth, calls = excluded.calls, failed_at = NULL`,
      )
      .run(endpoint, account, device, p256dh, auth, Date.now(), calls ? 1 : 0);
  }

  /**
   * Whose a browser's subscription is, by its endpoint and its auth secret, which only that browser
   * and this server know: a call's notification said no to has no device key (design/calls.md 8.7).
   */
  subscriber(endpoint: unknown, auth: unknown): string | null {
    if (typeof endpoint !== 'string' || typeof auth !== 'string') return null;
    const row = this.db.prepare('SELECT s.account_id, s.auth FROM push_subscriptions s JOIN devices d ON d.id = s.device_id WHERE s.endpoint = ? AND d.revoked_at IS NULL').get(endpoint) as { account_id: string; auth: string } | undefined;
    if (!row) return null;
    const kept = Buffer.from(row.auth);
    const given = Buffer.from(auth);
    return kept.length === given.length && timingSafeEqual(kept, given) ? row.account_id : null;
  }

  /** Notifications off on a device: its subscription goes. */
  unsubscribe(account: string, endpoint: unknown) {
    if (typeof endpoint !== 'string') throw new Refused(400, 'bad-subscription', 'Which subscription?');
    this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND account_id = ?').run(endpoint, account);
  }

  /** Send a test notification: to this device's subscriptions; how many it went to. */
  async test(account: string, device: string): Promise<number> {
    const rows = this.subscriptionsOf(account).filter((row) => row.device_id === device);
    const payload: PushPayload = { title: 'Scrawl', body: 'Notifications work on this device.', badge: this.chats.alertCount(account), count: 1, server: this.server, chat: '', message: '', tag: 'test' };
    await Promise.all(rows.map((row) => this.deliver(row, payload, 'high')));
    return rows.length;
  }

  /** A message was written: those it tells hear of it now, or in a minute if they use Scrawl elsewhere and have not read it. */
  sent(chat: string, message: string) {
    for (const { account } of this.chats.alertsFor(message)) this.soon(account, () => this.tell(account, chat, message));
  }

  /**
   * An incoming call (design/calls.md 8.7): to the person's devices not in use, which hear it on the
   * live channel, with the caller's name; it waits for a device no longer than the call still rings.
   * An iPhone with the app rings as for any call, once: `rung` keeps which did, for the next time.
   */
  async ring(account: string, ring: { call: string; chat: string; from: string; title: string; video: boolean }, rung: Set<string>, ttl = RING_S) {
    const payload: PushPayload = { title: `📞 ${ring.title}`, body: ring.video ? 'Incoming video call' : 'Incoming call', badge: this.chats.alertCount(account), count: 1, server: this.server, chat: ring.chat, message: '', tag: `call:${ring.call}`, call: ring.call, href: chatLink(this.server, ring.chat, '') };
    const away = (row: SubscriptionRow) => !this.live.isDeviceActive(row.device_id);
    const phones = this.subscriptionsOf(account, true).filter(away);
    const rows = this.subscriptionsOf(account).filter((row) => away(row) && !phones.some((phone) => phone.device_id === row.device_id));
    const call: PhoneRing = { caller: ring.title, from: ring.from, call: ring.call, server: this.server, chat: ring.chat, video: ring.video };
    const quiet = phones.filter((phone) => !rung.has(phone.endpoint));
    for (const phone of quiet) rung.add(phone.endpoint);
    await Promise.all([...rows.map((row) => this.deliver(row, payload, 'high', ttl)), ...quiet.map((phone) => this.deliver(phone, call, 'high', ttl))]);
  }

  /** A reaction was put on a message: whoever wrote it hears of it as of a message, unless it is taken off before. */
  reacted(chat: string, message: string, by: string, emoji: string) {
    const account = this.chats.reactionAlertFor(message, by, emoji);
    if (account) this.soon(account, () => this.tellReaction(account, chat, message, by, emoji));
  }

  /**
   * A card or a task tells someone: the devices on the live channel hear it at once (the desktop
   * shows it, a browser in use shows it); the others by a push, now, or after a minute while
   * Scrawl is in use on one of their devices, unless they open it there meanwhile.
   */
  notice(account: string, notice: NoticePush) {
    this.live.tell([account], { type: 'notice', ...notice });
    if (!this.live.isActive(account)) {
      void this.tellNotice(account, notice);
      return;
    }
    const key = `${account}\n${notice.space}\n${notice.item}`;
    const timer = this.later(() => {
      this.waiting.delete(timer);
      this.noticesWaiting.get(key)?.delete(timer);
      void this.tellNotice(account, notice);
    }, WAIT_MS);
    (timer as { unref?: () => void }).unref?.();
    this.waiting.add(timer);
    this.noticesWaiting.set(key, (this.noticesWaiting.get(key) ?? new Set()).add(timer));
  }

  /**
   * Someone opened a card or a task on a device: what waits of it for their other devices is not
   * sent, and the devices on the live channel take its notifications away; one that comes back
   * later hears of it as it connects (openedFor).
   */
  opened(account: string, space: string, item: string) {
    const key = `${account}\n${space}\n${item}`;
    for (const timer of this.noticesWaiting.get(key) ?? []) {
      clearTimeout(timer);
      this.waiting.delete(timer);
    }
    this.noticesWaiting.delete(key);
    const now = Date.now();
    const lately = this.openedLately.get(account) ?? new Map<string, { space: string; item: string; at: number }>();
    for (const [each, { at }] of lately) if (now - at > OPENED_KEPT_MS) lately.delete(each);
    lately.set(`${space}\n${item}`, { space, item, at: now });
    this.openedLately.set(account, lately);
    const event: ChatOpenedEvent = { type: 'opened', items: [{ space, item, ago: 0 }] };
    this.live.tell([account], event);
  }

  /** A device connected: the cards and tasks its person opened lately, whose notifications it may still show. */
  openedFor(socket: { account: string; send(text: string): void }) {
    const now = Date.now();
    const items = [...(this.openedLately.get(socket.account)?.values() ?? [])].filter(({ at }) => now - at <= OPENED_KEPT_MS).map(({ space, item, at }) => ({ space, item, ago: now - at }));
    if (items.length) socket.send(JSON.stringify({ type: 'opened', items } satisfies ChatOpenedEvent));
  }

  private async tellNotice(account: string, notice: NoticePush) {
    const payload: PushPayload = { title: notice.title, body: notice.body, badge: this.chats.alertCount(account), count: 1, server: this.server, chat: '', message: '', tag: notice.tag, href: notice.href, space: notice.space, item: notice.item };
    // The device in use heard it on the live channel.
    const rows = this.subscriptionsOf(account).filter((row) => !this.live.isDeviceActive(row.device_id));
    await Promise.all(rows.map((row) => this.deliver(row, payload, 'high')));
  }

  /**
   * Now, or after a minute while they use Scrawl on a device, the conversation on its screen or not:
   * a phone just locked or out of reach still counts as showing it, and is found out within the minute.
   */
  private soon(account: string, run: () => Promise<void>) {
    if (!this.live.isActive(account)) {
      void run();
      return;
    }
    const timer = this.later(() => {
      this.waiting.delete(timer);
      void run();
    }, WAIT_MS);
    // A minute's wait never keeps the process alive on its own.
    (timer as { unref?: () => void }).unref?.();
    this.waiting.add(timer);
  }

  stop() {
    for (const timer of this.waiting) clearTimeout(timer);
    this.waiting.clear();
    this.noticesWaiting.clear();
  }

  /** Tells someone's devices of a message, when it still tells them: not read, not deleted, not on a screen. */
  private async tell(account: string, chat: string, message: string) {
    const still = this.chats.alertsFor(message).find((each) => each.account === account);
    if (!still || this.live.isViewing(account, chat)) return;
    const content = this.chats.pushContent(message, account);
    if (!content) return;
    const chats = this.chats.list(account);
    const badge = chats.reduce((sum, each) => sum + each.alerts, 0);
    // A missed call is not unread (design/calls.md 2.6), yet it is one.
    const count = chats.find((each) => each.id === chat)?.alerts || 1;
    const payload: PushPayload = { title: content.title, body: content.body, badge, count, server: this.server, chat, message, seq: content.seq, tag: chat };
    // The device in use hears it on the live channel.
    const rows = this.subscriptionsOf(account).filter((row) => !this.live.isDeviceActive(row.device_id));
    await Promise.all(rows.map((row) => this.deliver(row, payload, still.mention || content.direct ? 'high' : 'normal')));
  }

  /** Tells someone's devices of a reaction still there. One notification a message, beside its conversation's, and no count: it is not unread. */
  private async tellReaction(account: string, chat: string, message: string, by: string, emoji: string) {
    if (this.chats.reactionAlertFor(message, by, emoji) !== account || this.live.isViewing(account, chat)) return;
    const content = this.chats.reactionContent(message, account, by, emoji);
    if (!content) return;
    const payload: PushPayload = { title: content.title, body: content.body, badge: this.chats.alertCount(account), count: 1, server: this.server, chat, message, tag: `reaction:${message}`, reaction: true };
    const rows = this.subscriptionsOf(account).filter((row) => !this.live.isDeviceActive(row.device_id));
    await Promise.all(rows.map((row) => this.deliver(row, payload, content.direct ? 'high' : 'normal')));
  }

  /** One push; a subscription its service says is gone (404, 410) goes too, one that failed otherwise is marked. */
  private async deliver(row: SubscriptionRow, payload: PushPayload | PhoneRing, urgency: 'high' | 'normal', ttl = KEPT_S) {
    try {
      await this.sender({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload), { TTL: ttl, urgency });
      this.db.prepare('UPDATE push_subscriptions SET failed_at = NULL WHERE endpoint = ? AND failed_at IS NOT NULL').run(row.endpoint);
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(row.endpoint);
      else this.db.prepare('UPDATE push_subscriptions SET failed_at = ? WHERE endpoint = ?').run(Date.now(), row.endpoint);
    }
  }

  /** Someone's subscriptions, on devices still signed in; with `calls`, where their iPhones are rung. */
  private subscriptionsOf(account: string, calls = false): SubscriptionRow[] {
    return this.db
      .prepare('SELECT s.* FROM push_subscriptions s JOIN devices d ON d.id = s.device_id WHERE s.account_id = ? AND s.calls = ? AND d.revoked_at IS NULL')
      .all(account, calls ? 1 : 0) as unknown as SubscriptionRow[];
  }
}
