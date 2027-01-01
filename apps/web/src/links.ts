import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { openClicked } from './notificationClicks';

// Links to Scrawl's web address that iOS opens in the app (design/mobile.md 2.4), named in
// public/.well-known/apple-app-site-association, and on a computer `scrawl://open` with the same
// after it (design/join-once.md): what the page would do with its address, done here. The shell
// keeps a link until the page asks: one that started the app comes before the page.

/** Scrawl on the web, for links made in an app. */
export const APP_HOME = 'https://app.scrawlnotes.com';
/** The addresses whose links open in the app: the new one too, which links take once it is everywhere. */
const HOMES = [APP_HOME, 'https://app.scrawlwork.com'];

export type AppLink = { kind: 'chat'; href: string; accept?: string } | { kind: 'join'; link: string } | { kind: 'meet'; hash: string };

/** What a link opens in the app; null for any other address, a sign-in's return too, which its browser finishes. */
export function appLink(address: string): AppLink | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol === 'scrawl:' ? url.host !== 'open' : !HOMES.includes(url.origin)) return null;
  if (url.hash.startsWith('#device=')) return { kind: 'join', link: address };
  if (url.pathname === '/meet' && url.hash.length > 1) return { kind: 'meet', hash: url.hash };
  if (url.pathname !== '/' && url.pathname !== '') return null;
  const href = url.searchParams.get('chat');
  const accept = url.searchParams.get('accept');
  if (href) return { kind: 'chat', href, ...(accept && { accept }) };
  const link = url.searchParams.get('join');
  return link ? { kind: 'join', link } : null;
}

let busy: () => void = () => undefined;
/** Tells the person that a meeting's link waits for the call they are in to end. */
export const onBusyLink = (tell: () => void) => {
  busy = tell;
};

/** Opens a link in the app; false when it is not one of the app's. */
export async function openAppLink(address: string): Promise<boolean> {
  const link = appLink(address);
  if (!link) return false;
  const guest = location.pathname === '/meet';
  // Another page would end the call this one is in.
  const { callSnapshot } = await import('./calls/room');
  const current = callSnapshot().current;
  const inCall = !!current && current.state !== 'ended';
  if (link.kind === 'meet') {
    if (inCall) busy();
    else if (guest) {
      location.hash = link.hash;
      location.reload();
    } else location.assign(`/meet${link.hash}`);
    return true;
  }
  if (link.kind === 'chat') openClicked(link.href, link.accept);
  else (await import('./servers')).joinWith(link.link);
  // The guest page has none of the app: it is left for it, the link kept until the app has it.
  if (guest && !inCall) location.replace('/');
  return true;
}

/** The links the system opens an app with, on an iPhone and on a computer. */
export async function listenForLinks() {
  const take = async () => {
    for (const address of await invoke<string[]>('links_take')) await openAppLink(address);
  };
  await listen('links-opened', () => void take());
  await take();
}
