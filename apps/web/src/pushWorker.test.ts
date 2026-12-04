import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../public/push-sw.js?raw';

// The notifications' worker (public/push-sw.js), run here with a stand-in for the browser: a
// click opens what the notification is of (design/notifications.md 6): a card or a task at its
// comment, else the message; in the app when it is open, else in a new window.

type Listener = (event: unknown) => void;

type Shown = { title: string; options: { data: Record<string, unknown>; [key: string]: unknown }; closed: boolean };

function load(windows: { focused: boolean; posted: unknown[] }[]) {
  const listeners: Record<string, Listener> = {};
  const opened: string[] = [];
  const shown: Shown[] = [];
  const subscription = { endpoint: 'https://push.example.com/phone', toJSON: () => ({ endpoint: 'https://push.example.com/phone', keys: { p256dh: 'BKey', auth: 'secret' } }) };
  const self = {
    addEventListener: (type: string, listener: Listener) => (listeners[type] = listener),
    skipWaiting: () => undefined,
    registration: {
      showNotification: (title: string, options: Shown['options']) => (shown.push({ title, options, closed: false }), Promise.resolve()),
      getNotifications: () => Promise.resolve(shown.filter((each) => !each.closed).map((each) => ({ data: each.options.data, close: () => (each.closed = true) }))),
      pushManager: { getSubscription: () => Promise.resolve(subscription) },
    },
    clients: {
      matchAll: () => Promise.resolve(windows.map((each) => ({ focused: each.focused, postMessage: (message: unknown) => each.posted.push(message), focus: () => Promise.resolve() }))),
      openWindow: (url: string) => (opened.push(url), Promise.resolve()),
    },
  };
  new Function('self', worker)(self);
  const click = async (data: object, action = '') => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.notificationclick!({ notification: { data, close: () => undefined }, action, waitUntil: (work: Promise<unknown>) => (done = work) });
    await done;
  };
  const push = async (data: object) => {
    let done: Promise<unknown> = Promise.resolve();
    listeners.push!({ data: { json: () => data }, waitUntil: (work: Promise<unknown>) => (done = work) });
    await done;
  };
  return { click, push, opened, shown };
}

const opens = (href: string) => expect.objectContaining({ type: 'open-chat', href, id: expect.any(String), seen: 1 });

const CARD = 'scrawl:item/card/sp-1/Roadmap.board.json?id=card1&comment=cm1';

describe('a notification clicked', () => {
  it("opens a card's notice at its comment in the app that is open", async () => {
    const app = { focused: true, posted: [] as unknown[] };
    const { click, opened } = load([app]);
    await click({ server: 'https://kaan.scrawlnotes.com', href: CARD, tag: 'n1' });
    expect(app.posted).toEqual([opens(CARD)]);
    expect(opened).toEqual([]);
  });

  it("opens Scheduled for the morning's", async () => {
    const app = { focused: true, posted: [] as unknown[] };
    const { click } = load([app]);
    await click({ server: 'https://kaan.scrawlnotes.com', href: 'scrawl:today', tag: 'due' });
    expect(app.posted).toEqual([opens('scrawl:today')]);
  });

  it('opens the message an agent could not be woken by', async () => {
    const app = { focused: true, posted: [] as unknown[] };
    const { click } = load([app]);
    const message = 'scrawl:chat/https%3A%2F%2Fkaan.scrawlnotes.com/c1/m1';
    await click({ server: 'https://kaan.scrawlnotes.com', href: message, tag: 'wake:m1' });
    expect(app.posted).toEqual([opens(message)]);
  });

  it('opens the app at it when it is closed', async () => {
    const { click, opened } = load([]);
    await click({ server: 'https://kaan.scrawlnotes.com', href: CARD });
    expect(opened).toEqual([`/?chat=${encodeURIComponent(CARD)}`]);
  });

  it('tells every page of the app too, which the page opens once (an iPhone)', async () => {
    const heard: unknown[] = [];
    const channel = new BroadcastChannel('scrawl-clicks');
    channel.onmessage = (event) => heard.push(event.data);
    const app = { focused: true, posted: [] as unknown[] };
    const { click } = load([app]);
    await click({ server: 'https://kaan.scrawlnotes.com', href: CARD, tag: 'n1' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    channel.close();
    expect(heard).toEqual(app.posted);
  });

  it('opens a message as before, and nothing else a notification may carry', async () => {
    const app = { focused: false, posted: [] as unknown[] };
    const { click } = load([app]);
    await click({ server: 'https://kaan.scrawlnotes.com', chat: 'c1', message: 'm1' });
    await click({ server: 'https://kaan.scrawlnotes.com', href: 'https://elsewhere.example.com/' });
    expect(app.posted).toEqual([opens('scrawl:chat/https%3A%2F%2Fkaan.scrawlnotes.com/c1/m1')]);
  });
});

describe('a call ringing', () => {
  afterEach(() => vi.restoreAllMocks());
  const SERVER = 'https://kaan.scrawlnotes.com';
  const RING = { title: '📞 Kaan Arslan', body: 'Incoming call', badge: 0, count: 1, server: SERVER, chat: 'c1', message: '', tag: 'call:ca-1', call: 'ca-1', href: `scrawl:chat/${encodeURIComponent(SERVER)}/c1/` };

  it('stays on the screen and shakes, with Decline and Accept; its missed call takes it away', async () => {
    const { push, shown } = load([]);
    await push(RING);
    expect(shown[0]).toMatchObject({ title: '📞 Kaan Arslan', options: { tag: 'call:ca-1', renotify: true, requireInteraction: true, actions: [{ action: 'decline', title: 'Decline' }, { action: 'accept', title: 'Accept' }] } });
    expect(shown[0]!.options.vibrate).toEqual(expect.arrayContaining([1000]));
    // A message of another conversation leaves it; its own conversation's missed call takes it away.
    await push({ ...RING, title: '💬 Mert', body: 'Hi', tag: 'chat:c2', chat: 'c2', message: 'm1', call: undefined });
    expect(shown[0]!.closed).toBe(false);
    expect(shown[1]!.options).not.toHaveProperty('actions');
    await push({ ...RING, title: '💬 Kaan Arslan', body: 'Missed call', tag: 'chat:c1', message: 'm2', call: undefined });
    expect(shown[0]!.closed).toBe(true);
  });

  it('says no from its Decline by this browser’s subscription, without opening the app', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const app = { focused: true, posted: [] as unknown[] };
    const { click, opened } = load([app]);
    await click(RING, 'decline');
    expect(fetch).toHaveBeenCalledWith(`${SERVER}/api/v1/push/decline`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ call: 'ca-1', endpoint: 'https://push.example.com/phone', auth: 'secret' }) }));
    expect(app.posted).toEqual([]);
    expect(opened).toEqual([]);
  });

  it('comes into it from its Accept: the app open hears so, a closed one opens with it', async () => {
    const app = { focused: true, posted: [] as unknown[] };
    const { click } = load([app]);
    await click(RING, 'accept');
    expect(app.posted).toEqual([expect.objectContaining({ type: 'open-chat', href: RING.href, accept: 'ca-1' })]);
    const closed = load([]);
    await closed.click(RING, 'accept');
    expect(closed.opened).toEqual([`/?chat=${encodeURIComponent(RING.href)}&accept=ca-1`]);
    // Its body tapped opens it ringing, as before.
    await closed.click(RING);
    expect(closed.opened[1]).toBe(`/?chat=${encodeURIComponent(RING.href)}`);
  });
});
