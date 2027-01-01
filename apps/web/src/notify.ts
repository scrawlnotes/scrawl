import { type ChatInfo, type ChatMessage, type ChatNoticeEvent, type ChatOpenedEvent, chatLink, plainText, tellsMe } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useSyncExternalStore } from 'react';
import { clock } from './chatMedia';
import { type ChatServer, fromBlocked, store } from './chatStore';
import { onIos, standalone } from './device';
import { takeClicks } from './notificationClicks';
import { isDesktop, isIosApp } from './storage';

// Notifications of new messages on this device (design/chat.md, 6). On the desktop the app shows
// them itself, from the live channel, while it runs, in the tray too (src-tauri/src/alerts.rs). In
// a browser and on a phone the server sends them by Web Push, to a service worker of its own
// (public/push-sw.js), Scrawl open or not; this subscribes to each server that has messaging once
// the person turns them on here. Either way a conversation read takes its notifications away, and
// the app's icon has the number of what is unread and tells the person.

/** This device's choice: notifications shown or not. A computer shows them unless told not to; a browser once turned on. */
const CHOICE = 'scrawl.notify';
/** The chat lists' "Get notified" closed with ×: it does not come back on this device. */
const BANNER = 'scrawl.notifyBanner';
/** The iPhone app's "Remove that one" closed with ×. */
const OLD = 'scrawl.notifyOld';
/** The iPhone app's address the servers were given, to take back when notifications are turned off. */
const ENDPOINT = 'scrawl.notifyEndpoint';
/** How long a message waits while Scrawl is in use on another of the person's devices (design/chat.md, 6.3). */
const ELSEWHERE_MS = 60_000;

/**
 * How notifications stand here: shown, not shown, blocked by the browser, possible only once
 * Scrawl is on an iPhone's Home Screen, or not possible in this browser.
 */
export type NotifyState = 'on' | 'off' | 'blocked' | 'homeScreen' | 'unsupported';

export interface NotifySnapshot {
  state: NotifyState;
  /** Whether the chat lists say "Get notified of new messages": off here, and not closed. */
  banner: boolean;
  /** Whether the chat lists say to remove the web app from the Home Screen: on in the iPhone app, and not closed. */
  old: boolean;
  /** Turning them on or off, which asks the browser and the servers. */
  busy: boolean;
}

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing: the choice lasts while the page does.
  }
};

const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The iPhone app's own notifications (design/mobile.md 4; gen/apple/Push/ScrawlPush.swift). */
const onPhone = <T = null>(what: string, input?: unknown) => invoke<T>('notifications_ask', { what, input });
/** Whether the iPhone lets the app show notifications, as it last said. */
let phoneSays: 'on' | 'off' | 'blocked' = 'off';
async function askPhone() {
  if (!isIosApp) return;
  phoneSays = await onPhone<typeof phoneSays>('state').catch(() => phoneSays);
  changed();
}

let busy = false;
let snapshot: NotifySnapshot = { state: 'off', banner: false, old: false, busy: false };
const listeners = new Set<() => void>();

function stateNow(): NotifyState {
  if (isDesktop) return read(CHOICE) === 'off' ? 'off' : 'on';
  if (isIosApp) return phoneSays === 'on' && read(CHOICE) !== 'on' ? 'off' : phoneSays;
  if (onIos() && !standalone()) return 'homeScreen';
  if (!canPush()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return read(CHOICE) === 'on' && Notification.permission === 'granted' ? 'on' : 'off';
}

function changed() {
  const state = stateNow();
  const banner = (state === 'off' || state === 'homeScreen') && read(BANNER) !== 'closed';
  // Its notifications would come beside this app's (design/mobile.md 4.1).
  const old = isIosApp && state === 'on' && read(OLD) !== 'closed';
  if (state === snapshot.state && banner === snapshot.banner && old === snapshot.old && busy === snapshot.busy) return;
  snapshot = { state, banner, old, busy };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How notifications stand here. */
export const notifySnapshot = () => snapshot;

/** How notifications stand here, again whenever it changes. */
export const useNotify = () => useSyncExternalStore(subscribe, notifySnapshot);

/** The chat lists' banner closed: not again on this device. */
export function closeBanner() {
  write(snapshot.old ? OLD : BANNER, 'closed');
  changed();
}

// ---------- turning them on and off ----------

/** Where a server's push worker is registered: a scope of its own, as each subscription is for one server's key. */
const scopeOf = (url: string) => new URL(`/push/${url.replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '_')}/`, location.origin).href;

/** The servers here that send notifications by Web Push. */
const pushServers = () => store.read().servers.filter((server) => server.push);

/** The key a server signs its pushes with, as the Push API takes it. */
function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

const sameKey = (subscription: PushSubscription, key: Uint8Array) => {
  const had = subscription.options.applicationServerKey;
  if (!had) return false;
  const bytes = new Uint8Array(had);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
};

/** A registration once its worker is active, which a subscription needs. */
function active(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (registration.active) return Promise.resolve(registration);
  const worker = registration.installing ?? registration.waiting;
  return new Promise((resolve) => {
    worker?.addEventListener('statechange', () => worker.state === 'activated' && resolve(registration));
  });
}

/** Servers this browser has given its subscription to, this time the app is open. */
const given = new Set<string>();

/** Subscribes this browser to a server's notifications, and gives the server the subscription; again replaces it. */
async function subscribeTo(url: string) {
  const one = store.server(url);
  if (!one) return;
  if (isIosApp) {
    // To the server the phone is a browser whose push service is Scrawl's relay to Apple (apps/push).
    const phone = await onPhone<{ endpoint: string; p256dh: string; auth: string } | null>('subscribe');
    if (!phone) throw new Error('Not allowed');
    await one.client.subscribePush({ endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } });
    write(ENDPOINT, phone.endpoint);
    given.add(url);
    return;
  }
  const registration = await active(await navigator.serviceWorker.register('/push-sw.js', { scope: scopeOf(url) }));
  // register() keeps the worker it has, and no page of the app is in its scope to bring a new one:
  // without this a worker from before cards' and tasks' notices opened the app at its start for them.
  void registration.update().catch(() => undefined);
  const key = keyBytes(await one.client.pushKey());
  let subscription = await registration.pushManager.getSubscription();
  // A server that made a new key: the old subscription does not reach it.
  if (subscription && !sameKey(subscription, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = subscription.toJSON();
  await one.client.subscribePush({ endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } });
  given.add(url);
}

/** The push registrations of this browser, by the server they are for; those of servers not here any more under null. */
async function registrations(): Promise<{ registration: ServiceWorkerRegistration; url: string | null }[]> {
  if (!canPush()) return [];
  const servers = store.read().servers;
  return (await navigator.serviceWorker.getRegistrations())
    .filter((registration) => new URL(registration.scope).pathname.startsWith('/push/'))
    .map((registration) => ({ registration, url: servers.find((server) => scopeOf(server.url) === registration.scope)?.url ?? null }));
}

/**
 * Turns notifications on here. On a computer, nothing to ask; in a browser, its permission is
 * asked with its own window, and each server is given this browser's subscription. Says what came of it.
 */
export async function turnOn(): Promise<'on' | 'off' | 'blocked' | 'failed'> {
  if (isDesktop) {
    write(CHOICE, 'on');
    changed();
    return 'on';
  }
  busy = true;
  changed();
  try {
    if (isIosApp) {
      // The iPhone asks with its own window, the first time only.
      const phone = await onPhone('subscribe');
      await askPhone();
      if (!phone) return phoneSays === 'blocked' ? 'blocked' : 'off';
    }
    const permission = isIosApp || Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
    write(CHOICE, 'on');
    const results = await Promise.allSettled(pushServers().map((server) => subscribeTo(server.url)));
    // Not one server reached: they stay off, to be turned on again.
    if (results.length > 0 && results.every((result) => result.status === 'rejected')) {
      write(CHOICE, 'off');
      return 'failed';
    }
    return 'on';
  } catch {
    write(CHOICE, 'off');
    return 'failed';
  } finally {
    busy = false;
    changed();
  }
}

/** Turns notifications off here: each server forgets this browser's subscription, which goes. */
export async function turnOff() {
  write(CHOICE, 'off');
  if (isDesktop) return changed();
  busy = true;
  changed();
  try {
    if (isIosApp) {
      const endpoint = read(ENDPOINT);
      if (endpoint) await Promise.all(pushServers().map((server) => store.server(server.url)?.client.unsubscribePush(endpoint).catch(() => undefined)));
      await onPhone('off').catch(() => undefined);
    }
    for (const { registration, url } of await registrations()) {
      const subscription = await registration.pushManager.getSubscription().catch(() => null);
      if (subscription && url) await store.server(url)?.client.unsubscribePush(subscription.endpoint).catch(() => undefined);
      await subscription?.unsubscribe().catch(() => false);
      await registration.unregister().catch(() => false);
    }
    given.clear();
  } finally {
    busy = false;
    changed();
  }
}

/** Whether macOS keeps the desktop app's notifications from showing: they are sent all the same, and nobody sees them. */
export const macRefuses = (): Promise<boolean> => (isDesktop ? invoke<boolean>('alerts_refused').catch(() => false) : Promise.resolve(false));

/** Opens Scrawl's page in the notification settings of macOS or of the iPhone. */
export const openSystemSettings = () => (isIosApp ? onPhone('settings') : invoke('alerts_settings'));

/** Sends a test notification here: on a computer the app shows it; in a browser the first server sends it. Whether it went. */
export async function sendTest(): Promise<boolean> {
  if (isDesktop) {
    await invoke('chat_notify', { alert: { title: 'Scrawl', body: t('notify.testBody'), more: null, tag: 'test', group: 'scrawl', href: '' } });
    return true;
  }
  for (const server of pushServers()) {
    const one = store.server(server.url);
    if (!one) continue;
    let sent = await one.client.testPush().catch(() => 0);
    // A subscription the server lost, or one never given: given again, and tried once more.
    if (sent === 0 && (await subscribeTo(server.url).then(() => true).catch(() => false))) sent = await one.client.testPush().catch(() => 0);
    if (sent > 0) return true;
  }
  return false;
}

/** Each server that sends notifications has this browser's subscription, once a time the app is open; one signed out of loses its worker. */
async function keepSubscribed() {
  if (isDesktop || stateNow() !== 'on') return;
  for (const server of pushServers()) if (!given.has(server.url)) await subscribeTo(server.url).catch(() => undefined);
  for (const { registration, url } of await registrations().catch(() => [])) if (url === null) await registration.unregister().catch(() => false);
}

// ---------- what a notification says ----------

/** The person's name, as the conversation has them. */
const nameIn = (chat: ChatInfo, id: string) => chat.members.find((person) => person.id === id)?.name ?? t('chat.someone');

/** Who wrote it, and where unless it is a direct message of two (design/chat.md, 6.4): as the server's pushes say it. */
function titleOf(server: ChatServer, chat: ChatInfo, message: ChatMessage): string {
  // An agent's message under its name, as its notification from the server has it.
  const author = message.webhook?.name ?? ((message.agent && message.agentName) || nameIn(chat, message.author));
  // It says first that it is Chat (design/mentions.html): a room by its name and its space's, then who wrote.
  if (chat.kind !== 'direct') return `💬 ${[`#${chat.name}`, chat.spaceName, author].filter(Boolean).join(' · ')}`;
  const others = chat.members.filter((person) => person.id !== server.me);
  return others.length > 1 ? `💬 ${author} · ${others.map((person) => person.name.split(/\s+/)[0]).join(', ')}` : `💬 ${author}`;
}

/** Its first 140 characters without Markdown's marks, what kind of file it is, or a room's call started (design/calls.md 2.3). */
function bodyOf(message: ChatMessage): string {
  if (message.call) return t('call.started');
  const words = plainText(message.body);
  const file = message.files[0];
  let body = words;
  if (!words && file) {
    if (file.type.startsWith('image/')) body = t('chat.photo');
    else if (file.type.startsWith('video/')) body = t('chat.video');
    else if (file.type.startsWith('audio/')) body = file.duration !== undefined ? `${t('chat.voice')} · ${clock(file.duration)}` : t('chat.voice');
    else body = t('chat.fileLine', { name: file.name });
  }
  return body.length > 140 ? `${body.slice(0, 139)}…` : body;
}

// ---------- on the desktop ----------

/** A short name for a server, which its notifications are grouped by. */
function groupOf(url: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) hash = Math.imul(hash ^ url.charCodeAt(i), 0x01000193);
  return `s${(hash >>> 0).toString(16)}`;
}

/** The conversations with a notification on screen, by server and conversation. */
const shown = new Map<string, { url: string; chat: string }>();

/** A new message as the computer's own notification, when it tells this person and is not on screen here; whether it does. */
function heardNew(url: string, message: ChatMessage): boolean {
  if (!isDesktop || stateNow() !== 'on') return false;
  const tells = () => {
    const server = store.read().servers.find((each) => each.url === url);
    const chat = server?.chats.find((each) => each.id === message.chat);
    if (!server || !chat || !tellsMe(message, server.me, chat) || message.deleted || fromBlocked(server, message)) return null;
    // A room's call started tells as a message does, though it is never unread: with All messages, not muted (design/calls.md 2.3). A direct message's rings instead.
    const quiet = message.call ? chat.kind === 'direct' || chat.notify !== 'all' || (chat.mutedUntil ?? 0) > Date.now() : chat.alerts === 0;
    if (!chat.joined || quiet || chat.readSeq >= message.seq || store.onScreen(url, chat.id)) return null;
    return { server, chat };
  };
  const show = () => {
    const now = tells();
    if (!now) return;
    const { server, chat } = now;
    const more = chat.alerts > 1 ? t('chat.newMessages', { count: chat.alerts }) : null;
    shown.set(`${url}\n${chat.id}`, { url, chat: chat.id });
    void invoke('chat_notify', { alert: { title: titleOf(server, chat, message), body: bodyOf(message), more, tag: chat.id, group: groupOf(url), href: chatLink(url, chat.id, message.id) } }).catch(() => undefined);
  };
  const first = tells();
  if (!first) return false;
  // In use on another of the person's devices: a minute to read it there first.
  if (!store.inUse() && first.server.active.includes(first.server.me)) window.setTimeout(show, ELSEWHERE_MS);
  else show();
  return true;
}

/**
 * A reaction someone else put on the person's message, as the server's push says it (design/chat.md,
 * 3.6): beside the conversation's notification, not taken away when it is read; not in a
 * conversation turned Off, not while it is on screen here, after a minute while in use elsewhere.
 */
function heardReaction(url: string, message: ChatMessage, reacted: { by: string; emoji: string }) {
  if (!isDesktop || stateNow() !== 'on') return;
  const tells = () => {
    const server = store.read().servers.find((each) => each.url === url);
    const chat = server?.chats.find((each) => each.id === message.chat);
    if (!server || !chat || message.author !== server.me || message.agent || message.webhook || message.deleted || reacted.by === server.me) return null;
    if (!chat.joined || chat.archived !== null || chat.notify === 'off' || store.onScreen(url, chat.id)) return null;
    // Taken off in the minute: what the conversation now has is what was heard last.
    const now = server.messages[chat.id]?.find((each) => each.id === message.id) ?? message;
    if (!now.reactions.some((each) => each.emoji === reacted.emoji && each.people.includes(reacted.by))) return null;
    return { server, chat };
  };
  const show = () => {
    const now = tells();
    if (!now) return;
    const { server, chat } = now;
    const text = bodyOf(message);
    const title = titleOf(server, chat, { ...message, author: reacted.by });
    const body = text ? t('chat.reactedTo', { emoji: reacted.emoji, text }) : t('chat.reacted', { emoji: reacted.emoji });
    // One a message, its tag short: a toast's tag is at most 64 characters, a message's id may be.
    void invoke('chat_notify', { alert: { title, body, more: null, tag: `r${groupOf(message.id)}`, group: groupOf(url), href: chatLink(url, chat.id, message.id) } }).catch(() => undefined);
  };
  const first = tells();
  if (!first) return;
  if (!store.inUse() && first.server.active.includes(first.server.me)) window.setTimeout(show, ELSEWHERE_MS);
  else show();
}

/**
 * A card's or a task's notice for this person (design/notifications.md), heard on the live channel.
 * The desktop shows it as its own notification. A browser shows it only while Scrawl is in use in
 * it: one not in use gets the server's push, and showing it from the channel too would show it twice.
 */
function heardNotice(url: string, notice: ChatNoticeEvent) {
  if (stateNow() !== 'on') return;
  if (isDesktop) {
    noticesShown.set(`${url}\n${notice.tag}`, { url, tag: notice.tag, space: notice.space, item: notice.item, shown: Date.now() });
    void invoke('chat_notify', { alert: { title: notice.title, body: notice.body, more: null, tag: notice.tag, group: groupOf(url), href: notice.href } }).catch(() => undefined);
    return;
  }
  if (!store.inUse()) return;
  if (isIosApp) return void onPhone('show', { title: notice.title, body: notice.body, server: url, href: notice.href, tag: notice.tag, space: notice.space, item: notice.item }).catch(() => undefined);
  void registrations()
    .then((found) => {
      const registration = found.find((each) => each.url === url)?.registration;
      return registration?.showNotification(notice.title, {
        body: notice.body,
        tag: notice.tag,
        icon: '/icons/icon-192.png',
        badge: '/icons/favicon-32.png',
        data: { server: url, href: notice.href, tag: notice.tag, space: notice.space, item: notice.item, shown: Date.now() },
      });
    })
    .catch(() => undefined);
}

/**
 * A call coming in or missed, as the computer's own notification (design/calls.md 8.7): one a call,
 * its tag, so that missed takes the place of ringing. A click brings the window back at the
 * conversation, where the call's card is. A browser has the server's push instead.
 */
export function callAlert(url: string, call: string, chat: string, title: string, body: string) {
  if (!isDesktop || stateNow() !== 'on') return;
  void invoke('chat_notify', { alert: { title, body, more: null, tag: `call:${call}`, group: groupOf(url), href: chatLink(url, chat, '') } }).catch(() => undefined);
}

/** A call's notification goes: answered, said no to, or over. */
export function callAlertGone(url: string, call: string) {
  if (isDesktop) return void invoke('chat_unnotify', { tag: `call:${call}`, group: groupOf(url) }).catch(() => undefined);
  if (isIosApp) return void takeAwayOnPhone((data) => data.server === url && data.call === call);
  // A phone's, from its server's push, where Scrawl hears of it.
  void registrations()
    .then(async (found) => {
      for (const notification of (await found.find((each) => each.url === url)?.registration.getNotifications({ tag: `call:${call}` })) ?? []) notification.close();
    })
    .catch(() => undefined);
}

/** The cards' and tasks' notifications on screen on the desktop, by server and tag. */
const noticesShown = new Map<string, { url: string; tag: string; space: string; item: string; shown: number }>();

/**
 * Cards and tasks opened, here or on another device (design/notifications.md 19): their
 * notifications shown before go. A phone hears of it when Scrawl is open on it again.
 */
function heardOpened(url: string, opened: ChatOpenedEvent) {
  const when = (space: string, item: string) => {
    const one = opened.items.find((each) => each.space === space && each.item === item);
    return one ? Date.now() - one.ago : null;
  };
  if (isDesktop) {
    for (const [key, shown] of noticesShown) {
      const at = shown.url === url ? when(shown.space, shown.item) : null;
      if (at === null || shown.shown > at) continue;
      noticesShown.delete(key);
      void invoke('chat_unnotify', { tag: shown.tag, group: groupOf(url) }).catch(() => undefined);
    }
    return;
  }
  if (isIosApp) {
    return void takeAwayOnPhone((data, shownAt) => {
      const at = data.server === url && data.space && data.item ? when(data.space, data.item) : null;
      return at !== null && shownAt <= at;
    });
  }
  void registrations()
    .then(async (found) => {
      const registration = found.find((each) => each.url === url)?.registration;
      for (const notification of (await registration?.getNotifications()) ?? []) {
        const data = notification.data as { space?: string; item?: string; shown?: number } | null;
        const at = data?.space && data.item ? when(data.space, data.item) : null;
        // A notice that came after it was opened is new: it stays.
        if (at !== null && (data?.shown ?? 0) <= at) notification.close();
      }
    })
    .catch(() => undefined);
}

/** What a server's push says of a notification, as the iPhone keeps it (apps/server/src/push.ts). */
type OnPhone = { server?: string; chat?: string; reaction?: boolean; call?: string; space?: string; item?: string };

/** Takes away those of the iPhone app's notifications that `goes` says, given when each was shown. */
async function takeAwayOnPhone(goes: (data: OnPhone, shown: number) => boolean) {
  const shown = await onPhone<{ id: string; data: OnPhone; at: number }[]>('shown').catch(() => []);
  const gone = shown.filter((each) => goes(each.data, each.at)).map((each) => each.id);
  if (gone.length > 0) await onPhone('remove', gone).catch(() => undefined);
}

/** The notifications of conversations read, here or on another device, go. */
function takeAwayRead() {
  const servers = store.read().servers;
  if (isDesktop) {
    for (const [key, { url, chat }] of shown) {
      const info = servers.find((each) => each.url === url)?.chats.find((each) => each.id === chat);
      if (info && info.alerts > 0) continue;
      shown.delete(key);
      void invoke('chat_unnotify', { tag: chat, group: groupOf(url) }).catch(() => undefined);
    }
    return;
  }
  // A phone hears nothing of what was read elsewhere until Scrawl is open on it: it is then.
  if (document.visibilityState !== 'visible') return;
  if (isIosApp) {
    return void takeAwayOnPhone((data) => {
      const chat = data.reaction ? undefined : servers.find((each) => each.url === data.server)?.chats.find((each) => each.id === data.chat);
      return !!chat && chat.alerts === 0;
    });
  }
  void registrations()
    .then((found) =>
      Promise.all(
        found.map(async ({ registration, url }) => {
          const server = servers.find((each) => each.url === url);
          if (!server?.chats.length) return;
          for (const notification of await registration.getNotifications()) {
            const data = notification.data as { chat?: string; reaction?: boolean } | null;
            // A reaction's is not unread: reading its conversation does not take it away.
            const chat = data?.reaction ? undefined : server.chats.find((each) => each.id === data?.chat);
            if (chat && chat.alerts === 0) notification.close();
          }
        }),
      ),
    )
    .catch(() => undefined);
}

// ---------- the app's icon ----------

let badged = -1;

/** The number on the app's icon: the taskbar's on Windows, the Dock's on a Mac, the Home Screen's for an app added there. */
async function badge(count: number) {
  try {
    // Set each time: the push worker changes it too, unseen by this page (it said 2 after both were read on the computer).
    if (isIosApp) {
      await onPhone('badge', count);
      return;
    }
    if (!isDesktop) {
      if ('setAppBadge' in navigator) await (count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge());
      return;
    }
    if (count === badged) return;
    badged = count;
    const window = getCurrentWindow();
    if (/Windows/.test(navigator.userAgent)) {
      const icon = count > 0 ? await overlayOf(count) : undefined;
      // Another number came while this one was drawn, as when a message is read at once: put in after it, this one would stay.
      if (count !== badged) return;
      await window.setOverlayIcon(icon);
    } else await window.setBadgeCount(count > 0 ? count : undefined);
  } catch {
    // An icon that keeps no number.
  }
}

/** The small picture over the taskbar's icon on Windows: the number in a red circle. */
async function overlayOf(count: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sl-p1').trim() || '#e5484d';
  draw.beginPath();
  draw.arc(16, 16, 16, 0, Math.PI * 2);
  draw.fill();
  const text = count > 99 ? '99+' : String(count);
  draw.fillStyle = '#fff';
  draw.font = `600 ${text.length === 1 ? 22 : text.length === 2 ? 18 : 13}px "Segoe UI", system-ui, sans-serif`;
  draw.textAlign = 'center';
  draw.textBaseline = 'middle';
  draw.fillText(text, 16, 17);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new Uint8Array(await blob!.arrayBuffer());
}

// ---------- a click on a notification ----------

const opens = new Set<(href: string) => void>();
/** A notification's message clicked before the app listens for it. */
let openedAt: string | null = null;

/** Calls `open` with the link of each notification clicked, the one the app was opened with first. */
export function onNotificationClick(open: (href: string) => void): () => void {
  opens.add(open);
  if (openedAt) {
    open(openedAt);
    openedAt = null;
  }
  return () => opens.delete(open);
}

const clicked = (href: string) => {
  // A message, a card or a task a notice is of, Today for the morning's, Settings › Agents for an agent that stopped watching, a meeting's window, a server's page for a message reported.
  if (!href.startsWith('scrawl:chat/') && !href.startsWith('scrawl:item/') && !href.startsWith('scrawl:meeting/') && !href.startsWith('scrawl:server/') && href !== 'scrawl:today' && href !== 'scrawl:agents') return;
  if (opens.size === 0) openedAt = href;
  for (const open of opens) open(href);
};

// ---------- starting ----------

let started = false;

/** Follows the chat store: notifications on the desktop, subscriptions in a browser, read ones taken away, the icon's number. */
export function startNotifications() {
  if (started) return;
  started = true;
  store.onNew = heardNew;
  store.onReacted = heardReaction;
  store.onNotice = heardNotice;
  store.onOpened = heardOpened;
  let servers = '';
  store.subscribe(() => {
    const now = store.read();
    void badge(now.alerts);
    takeAwayRead();
    // A server added, or one with push now: it is given this browser's subscription.
    const pushing = now.servers.filter((server) => server.push).map((server) => server.url).join('\n');
    if (pushing !== servers) {
      servers = pushing;
      void keepSubscribed();
    }
  });
  document.addEventListener('visibilitychange', () => {
    changed();
    // Allowed or blocked in the iPhone's Settings meanwhile.
    void askPhone().then(keepSubscribed);
    void badge(store.read().alerts);
    takeAwayRead();
  });
  if (isDesktop) void listen<string>('chat-open', (event) => clicked(event.payload));
  else takeClicks(clicked);
  // Allowed or blocked in the browser's own settings meanwhile.
  void navigator.permissions
    ?.query({ name: 'notifications' })
    .then((status) => status.addEventListener('change', changed))
    .catch(() => undefined);
  changed();
  void askPhone().then(keepSubscribed);
}
