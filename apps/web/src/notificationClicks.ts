// A notification clicked opens Chat at its message (push-sw.js). Its link is kept for the page's
// session until the app opens it: the click can come before the app's code does (an iPhone opening
// the app for it, the worker's message then given out as the page has loaded), and the page can
// leave before the app opens it, to go over to a new version or to finish a sign-in.

import { log } from './log';

const KEPT = 'scrawl.notificationClicked';
let take: ((href: string) => void) | null = null;
let opened = false;

const keep = (href: string, key = KEPT) => {
  try {
    sessionStorage.setItem(key, href);
  } catch {
    // No storage: the link is lost should the page leave first.
  }
};

/** The call a notification's Accept was for (push-sw.js): kept as its link is, until the call is looked at. */
const ACCEPTED = 'scrawl.callAccepted';

/** The call a notification's Accept was for, once: the app comes into it if it still rings (design/calls.md 8.7). */
export function takeAccepted(): string | null {
  try {
    const call = sessionStorage.getItem(ACCEPTED);
    sessionStorage.removeItem(ACCEPTED);
    return call;
  } catch {
    return null;
  }
}

/** As the page opens (main.tsx), before the app's code: the link in the address, and those the notifications' worker sends. */
export function listenForClicks() {
  const params = new URLSearchParams(location.search);
  const href = params.get('chat');
  if (href) {
    log('info', 'Notification', `${href} by the address`);
    keep(href);
    const accept = params.get('accept');
    if (accept) keep(accept, ACCEPTED);
    params.delete('chat');
    params.delete('accept');
    const rest = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  }
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (event: MessageEvent<Click>) => heard(event.data, 'message'));
  navigator.serviceWorker.startMessages();
  // The same click to every page of the app (push-sw.js): what an iPhone's worker could not reach by its message.
  if (typeof BroadcastChannel === 'function') new BroadcastChannel('scrawl-clicks').onmessage = (event: MessageEvent<Click>) => heard(event.data, 'broadcast');
}

type Click = { type?: string; href?: string; id?: string; seen?: number; accept?: string } | null;

/** The last click opened: it comes twice where both ways reach the page. */
let lastClick = '';

function heard(click: Click, way: string) {
  if (click?.type !== 'open-chat' || typeof click.href !== 'string') return;
  if (click.id) {
    if (click.id === lastClick) return;
    lastClick = click.id;
  }
  log('info', 'Notification', `${click.href} by ${way}${typeof click.seen === 'number' ? `, the worker saw ${click.seen} pages` : ''}${click.accept ? ', Accept' : ''}`);
  if (typeof click.accept === 'string') keep(click.accept, ACCEPTED);
  if (!take) return keep(click.href);
  opened = true;
  take(click.href);
}

/** Gives `open` the link of each notification clicked, one kept from before first. */
export function takeClicks(open: (href: string) => void) {
  take = open;
  let href: string | null = null;
  try {
    href = sessionStorage.getItem(KEPT);
    sessionStorage.removeItem(KEPT);
  } catch {
    href = null;
  }
  if (!href) return;
  opened = true;
  open(href);
}

/** Whether a notification clicked opened something: the person came to it, as if they had touched the page. */
export const openedByNotification = () => opened;
