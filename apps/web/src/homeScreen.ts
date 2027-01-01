import { useSyncExternalStore } from 'react';
import { onIos, standalone } from './device';
import { atOldHome } from './moved';
import { isTauri } from './storage';

// Add to Home Screen (design/mockups.html, Tarayıcıdan girene): Scrawl opened in a phone's or a
// tablet's browser says it can go on the Home Screen, where it opens full screen and can notify.
// Android's browser puts it there with its own install window, which the page asks for; Safari lets
// no page do that, so an iPhone or an iPad is shown the three steps. Opened from the Home Screen,
// on a computer or in the desktop app, nothing shows.

/** The strip over a phone's tab bar closed with ×: not again in this browser. */
const CLOSED = 'scrawl.homeStrip';

/** How Scrawl goes on the Home Screen here: the browser's own install window, the steps to follow, or not at all. */
export type HomeWay = 'install' | 'steps' | null;

export interface HomeSnapshot {
  way: HomeWay;
  /** The strip over a phone's tab bar: there is a way, and it was not closed. */
  strip: boolean;
  /** The steps are on screen. */
  steps: boolean;
}

/** What Chrome gives a page it can install: its install window, which opens once. */
interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

let install: InstallEvent | null = null;
let steps = false;
/** Closed while the page is open, where storage keeps nothing. */
let stripClosed = false;
let snapshot: HomeSnapshot = { way: null, strip: false, steps: false };
const listeners = new Set<() => void>();

const android = () => /Android/.test(navigator.userAgent);

function wayNow(): HomeWay {
  // The address before is not put on a Home Screen any more.
  if (isTauri || standalone() || atOldHome) return null;
  if (onIos()) return 'steps';
  // A computer's browser keeps Get the desktop app.
  return install && android() ? 'install' : null;
}

function closed() {
  try {
    return stripClosed || localStorage.getItem(CLOSED) === 'closed';
  } catch {
    return stripClosed;
  }
}

function changed() {
  const way = wayNow();
  const next = { way, strip: way !== null && !closed(), steps: steps && way === 'steps' };
  if (next.way === snapshot.way && next.strip === snapshot.strip && next.steps === snapshot.steps) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** How Scrawl goes on the Home Screen here, again whenever it changes. */
export const useHome = () => useSyncExternalStore(subscribe, () => snapshot);

/** The strip closed with ×: not again in this browser; Browse's row stays. */
export function closeStrip() {
  try {
    localStorage.setItem(CLOSED, 'closed');
  } catch {
    // Private browsing: closed while the page is open.
  }
  stripClosed = true;
  changed();
}

/** Puts Scrawl on the Home Screen: Android's install window, the steps on an iPhone and an iPad. */
export function askHome() {
  if (snapshot.way === 'steps') {
    steps = true;
    return changed();
  }
  const event = install;
  if (!event) return;
  // Its window opens once: what follows, installed or not, is the browser's.
  install = null;
  void event.prompt().catch(() => undefined);
  changed();
}

export function closeSteps() {
  steps = false;
  changed();
}

window.addEventListener('beforeinstallprompt', (event) => {
  if (!android()) return;
  // Not the browser's own bar: the strip says it.
  event.preventDefault();
  install = event as InstallEvent;
  changed();
});
window.addEventListener('appinstalled', () => {
  install = null;
  changed();
});
changed();
