// Notifications from a Scrawl server (design/chat.md, 6 and 11.4). A browser keeps one push
// subscription for each service worker registration, and a subscription is for one server's key,
// so each server has a registration of its own, at /push/<server>/, with this worker: it shows
// what the server sends and opens Chat at the message clicked. The app's own worker, at /, keeps
// the app on the device and has no part in it.

// No page is in its scope: there is nothing for a new version to wait for.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('push', (event) => {
  let data = null;
  try {
    data = event.data ? event.data.json() : null;
  } catch {
    data = null;
  }
  if (!data || typeof data.title !== 'string') return;
  event.waitUntil(
    (async () => {
      // The app's badge: what is unread and tells the person, the same on every device.
      if ('setAppBadge' in navigator) {
        try {
          await (data.badge > 0 ? navigator.setAppBadge(data.badge) : navigator.clearAppBadge());
        } catch {
          // A browser that keeps no badge.
        }
      }
      // One notification a conversation: the latest message, and how many are new under it.
      const more = data.count > 1 ? `\n${data.count} new messages` : '';
      await self.registration.showNotification(data.title, {
        body: `${data.body}${more}`,
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        icon: '/icons/icon-192.png',
        badge: '/icons/favicon-32.png',
        timestamp: Date.now(),
        // When it was shown: a card opened after it, on any device, takes it away (design/notifications.md 19).
        data: { ...data, shown: Date.now() },
      });
    })(),
  );
});

/**
 * What a notification opens: a card or a task it is of, Today for the morning's (design/notifications.md 6),
 * the message an agent could not be woken by (design/agent-wake.md 3.3), Settings › Agents for an agent
 * that stopped watching (design/agent-wake.md 15), a meeting's window (design/calls.md 3.4), else the message.
 */
const hrefOf = (data) =>
  typeof data.href === 'string' && (data.href.startsWith('scrawl:item/') || data.href.startsWith('scrawl:chat/') || data.href.startsWith('scrawl:meeting/') || data.href === 'scrawl:today' || data.href === 'scrawl:agents')
    ? data.href
    : data.chat && (data.message || data.call)
      ? // A call ringing has no message: its conversation opens (design/calls.md 8.7).
        `scrawl:chat/${encodeURIComponent(data.server)}/${encodeURIComponent(data.chat)}/${encodeURIComponent(data.message || '')}`
      : null;

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const href = hrefOf(data);
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // One click however many ways it reaches the page, which opens it once; how many pages this worker saw goes to the page's log.
      const click = { type: 'open-chat', href, id: `${Date.now()}-${Math.random()}`, seen: open.length };
      // Every page of the app hears it too: on an iPhone the app open on Sync stayed there when tapped,
      // the page out of this worker's scope reached by neither its message nor a new window.
      if (href && typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel('scrawl-clicks');
        channel.postMessage(click);
        channel.close();
      }
      // Scrawl open: in front, and Chat at the message; closed, it opens there.
      const app = open.find((client) => client.focused) ?? open[0];
      if (app) {
        // The message first: a browser may refuse to bring the app in front (iOS), and Chat opens all the same.
        if (href) app.postMessage(click);
        try {
          await app.focus();
        } catch {
          // Not allowed to come in front here.
        }
        return;
      }
      await self.clients.openWindow(href ? `/?chat=${encodeURIComponent(href)}` : '/');
    })(),
  );
});
