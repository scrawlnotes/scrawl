import { fillMe, type Me, type RemoteSignedOut, ServerAccount, type ServerAccountInfo, ServerError, ServerRemote, type ServerSignedIn, type SpaceEntry } from '@scrawlnotes/core';
import { useSyncExternalStore } from 'react';
import { onIos, standalone } from './device';
import { isTauri } from './storage';

// The Scrawl servers this device is signed in to (design/server.md, section 7): each one's
// address and who is signed in, for Add space to list; and each one's key, kept apart, in the
// system's credential store on the desktop and in the browser's storage on the web, as the
// OneDrive key is. A device knows the servers it connected to; nothing is listed for it before.

/** A server this device is signed in to. */
export interface KnownServer {
  /** Its address: `https://kaan.scrawlnotes.com`. */
  url: string;
  /** The account's id, the person's: the same on every device signed in to it. */
  id?: string;
  email: string;
  /** The email Profile has now, for the account to change to, until the server has taken it; empty while Profile has none. */
  emailTo?: string;
  /** `emailTo` is another account's there: the person still signs in with `email`. */
  emailTaken?: boolean;
  name: string;
  role: ServerAccountInfo['role'];
}

const LIST = 'scrawl.servers';
const FORGOTTEN = 'scrawl.serversForgotten';

/** The servers signed out of on this device, by address: what the personal space carries does not list them here again. */
function forgottenServers(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(FORGOTTEN) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((url): url is string => typeof url === 'string') : []);
  } catch {
    return new Set();
  }
}

function markForgotten(url: string, forgotten: boolean) {
  const urls = forgottenServers();
  if (forgotten) urls.add(url);
  else urls.delete(url);
  try {
    localStorage.setItem(FORGOTTEN, JSON.stringify([...urls]));
  } catch {
    // Not kept: the server may be listed again here.
  }
}
const browserKey = (url: string) => `scrawl.serverKey:${url}`;
const secretName = (url: string) => `server ${url}`;

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return (await import('@tauri-apps/api/core')).invoke<T>(command, args);
}

const JOINING = 'scrawl.joining';

/** Links done with, or said no to, in the app on an iPhone's Home Screen: it opens at the address it was added from each time. */
const LINKS_DONE = 'scrawl.linksDone';
const linksDone = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(LINKS_DONE) ?? '[]') as string[];
  } catch {
    return [];
  }
};

/** The link in the page's address: an invite's or a password's, `?join=<link>`, or a code from another device, `#device=…`. */
function addressLink(): string | null {
  return location.pathname === '/' && location.hash.startsWith('#device=') ? location.href : new URLSearchParams(location.search).get('join');
}

/** Takes the link off the page's address. */
export function clearAddress() {
  const params = new URLSearchParams(location.search);
  params.delete('join');
  const rest = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash.startsWith('#device=') ? '' : location.hash}`);
}

/**
 * Whether Scrawl is open in an iPhone's or an iPad's browser with nothing of the person's in it: it
 * goes on the Home Screen first, which keeps its notes and its sign-ins apart from the browser's.
 */
const homeFirst = () => !isTauri && onIos() && !standalone() && knownServers().length === 0 && !localStorage.getItem('scrawl.sync');

// A link the web app was opened with. It is taken off the address at once, and kept until its
// window has it; but where Scrawl goes on the Home Screen first it stays, for the app there.
let joining: string | null = (() => {
  try {
    // Opened in the iPhone app from its guest page, which it left for the app.
    const kept = sessionStorage.getItem(JOINING);
    sessionStorage.removeItem(JOINING);
    if (kept) return kept;
    const link = addressLink();
    if (!link || linksDone().includes(link)) return null;
    if (!homeFirst()) clearAddress();
    return link;
  } catch {
    return null;
  }
})();

/** The link the app was opened with, that its window has not taken yet, and whether the Home Screen comes before it. */
export const pendingJoin = () => (joining ? { link: joining, homeFirst: addressLink() === joining && homeFirst() } : null);

/** The link's window is open: it is not offered again. */
export function tookJoin() {
  joining = null;
}

/** Done with a link, or said no to it. */
export function doneWithLink(link: string) {
  if (!standalone()) return;
  try {
    localStorage.setItem(LINKS_DONE, JSON.stringify([...linksDone(), link].slice(-20)));
  } catch {
    // Not kept: it is offered again the next time the app opens.
  }
}

const joins = new Set<() => void>();
/** Tells when such a link is opened while the app runs. */
export function onJoin(tell: () => void) {
  joins.add(tell);
  return () => void joins.delete(tell);
}

/** Such a link opened in an app: its window takes it, once the app is there. */
export function joinWith(link: string) {
  joining = link;
  if (location.pathname === '/meet') sessionStorage.setItem(JOINING, link);
  for (const tell of joins) tell();
}

/** Hears a code's link put in the address of a tab Scrawl is open in: the page is not loaded anew for it. */
export const listenForCodes = () =>
  window.addEventListener('hashchange', () => {
    const link = location.hash.startsWith('#device=') ? addressLink() : null;
    if (!link) return;
    clearAddress();
    joinWith(link);
  });

/** The address without `https://`, as the app shows a server: `kaan.scrawlnotes.com`. */
export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function knownServers(): KnownServer[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LIST) ?? '[]');
    return Array.isArray(list) ? list.filter((each): each is KnownServer => !!each && typeof each.url === 'string' && typeof each.email === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The person as a space's people have them: on a server's space, that server's account, its id
 * and, where Profile has none, its name and email; so a device whose id is not yet the account's
 * writes no row of its own there (design/one-person.md 3).
 */
export function personIn(entry: Pick<SpaceEntry, 'source'>, me: Me, servers: KnownServer[] = knownServers()): Me {
  const url = entry.source?.provider === 'server' ? entry.source.place.url : undefined;
  const account = url ? servers.find((server) => server.url === url) : undefined;
  return account?.id && account.id !== me.id ? fillMe({ ...me, id: account.id }, account.name, account.email) : me;
}

/** The server account a device's person takes as it opens: none when the person is one of its servers' accounts already. */
export function accountToTake(me: Me | null | undefined, servers: KnownServer[] = knownServers()): KnownServer | undefined {
  if (!me || servers.some((server) => server.id === me.id)) return undefined;
  return servers.find((server) => server.id);
}

function keepServers(list: KnownServer[]) {
  try {
    localStorage.setItem(LIST, JSON.stringify(list));
  } catch {
    // Not kept: the server is not listed next time, and is connected to again.
  }
  for (const heard of listeners) heard();
}

// The list as the screens show it, again whenever it changes: signed in, signed out, a role told.
const listeners = new Set<() => void>();
let shown: { raw: string | null; list: KnownServer[] } = { raw: null, list: [] };
const subscribe = (heard: () => void) => {
  listeners.add(heard);
  return () => listeners.delete(heard);
};
const snapshot = () => {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LIST);
  } catch {
    // Nothing kept to read: no servers.
  }
  if (raw !== shown.raw) shown = { raw, list: knownServers() };
  return shown.list;
};

/** Whether the person signed out of this server on this device, and has not signed in to it since. */
export const signedOutHere = (url: string) => forgottenServers().has(url);

/** Why a server asks to be signed in to: never signed in to here, signed out of here, or the key it has no longer taken. */
export type SignInWhy = 'notYet' | 'left' | 'again';

/** Why a server that refused asks to be signed in to. */
export const signInWhy = (refused: RemoteSignedOut, url: string): SignInWhy => (refused.notYet ? (signedOutHere(url) ? 'left' : 'notYet') : 'again');

/** The servers this device is signed in to, for a screen that lists them. */
export const useKnownServers = () => useSyncExternalStore(subscribe, snapshot);

/** The server last connected to, whose address Connect a server… starts with. */
export const lastServer = (): KnownServer | undefined => knownServers().at(-1);

/** This device's key on a server; null when it has none. */
export async function serverKey(url: string): Promise<string | null> {
  if (isTauri) return invoke<string | null>('secret_get', { name: secretName(url) });
  try {
    return localStorage.getItem(browserKey(url));
  } catch {
    return null;
  }
}

export const serverAccount = (url: string) => new ServerAccount({ url, token: () => serverKey(url) });

export const serverRemote = (url: string, space: string) => new ServerRemote({ url, token: () => serverKey(url), space });

/**
 * A server another device is signed in to, from what the personal space carries: listed here
 * without a key, as one signed out of, for one sign-in to open its spaces. Listed already, it is
 * as the other device says while this one has no key to ask it with. One signed out of on this
 * device is left as it is.
 */
export async function rememberServer(server: { url: string; email: string; name?: string; id?: string; role?: KnownServer['role'] }) {
  if (forgottenServers().has(server.url)) return;
  const listed = knownServers().find((each) => each.url === server.url);
  if (listed) {
    const told = { ...listed, ...server };
    if (JSON.stringify(told) === JSON.stringify(listed) || (await serverKey(server.url))) return;
    return keepServers(knownServers().map((each) => (each.url === server.url ? { ...each, ...server } : each)));
  }
  keepServers([...knownServers(), { url: server.url, email: server.email, name: server.name ?? '', role: server.role ?? 'member', ...(server.id && { id: server.id }) }]);
}

/** Hears every change of the servers listed, as this device's sign-ins and roles change. */
export const onServersChanged = (heard: () => void) => subscribe(heard);

/** Signed in to a server, or set it up: its key is kept and it is listed, last. */
export async function keepSignIn(url: string, { token, account }: ServerSignedIn): Promise<KnownServer> {
  markForgotten(url, false);
  if (isTauri) await invoke('secret_set', { name: secretName(url), value: token });
  else localStorage.setItem(browserKey(url), token);
  // An email changed in Profile while signed out here is still to be told.
  const { emailTo } = knownServers().find((each) => each.url === url && each.id === account.id) ?? {};
  const server: KnownServer = { url, id: account.id, email: account.email, name: account.name, role: account.role, ...(emailTo !== undefined && emailTo !== account.email && { emailTo }) };
  keepServers([...knownServers().filter((each) => each.url !== url), server]);
  tellTimeZone(url);
  return server;
}

/** This device's time zone, as `Europe/Istanbul`; empty when the browser does not say. */
const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    return '';
  }
};

/**
 * Tells a server the person's time zone, so that an agent's "today" there is theirs and not the
 * server's (design/agent-fixes.md 5). Nothing waits for it, and a server signed out of, or one
 * older than this, is left as it is.
 */
export function tellTimeZone(url: string) {
  const zone = timeZone();
  if (!zone) return;
  void serverKey(url)
    .then((key) => (key ? serverAccount(url).setTimeZone(zone) : undefined))
    .catch(() => undefined);
}

/** Tells every server this device is signed in to the person's time zone, as the app opens. */
export const tellTimeZones = () => knownServers().forEach((server) => tellTimeZone(server.url));

/** The role the server gave this account, as it said it last: the list says it too. */
export function noteRole(url: string, role: ServerAccountInfo['role']) {
  const list = knownServers();
  if (list.some((each) => each.url === url && each.role !== role)) keepServers(list.map((each) => (each.url === url ? { ...each, role } : each)));
}

/**
 * What becomes of the person's name where this device's Profile and a server's account differ.
 * `known` is the account's name as this device last had it: another there now was set on another
 * device, and Profile takes it; the same one there, it was changed here, and the server is told.
 */
export function nameToSettle(mine: string | undefined, known: string, there: string): 'take' | 'tell' | null {
  if ((mine ?? '') === there) return null;
  if (there && there !== known) return 'take';
  return mine ? 'tell' : null;
}

/** The name the server has for this account now, kept for the next time it is compared. */
export function noteName(url: string, name: string) {
  const list = knownServers();
  if (list.some((each) => each.url === url && each.name !== name)) keepServers(list.map((each) => (each.url === url ? { ...each, name } : each)));
}

export const sameEmail = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

/**
 * Profile's email went from `was` to `now`: the servers the person signs in to with it are to
 * change too, once each is reached (`emailToSettle`). One signed in to with another email, as a
 * work one, keeps its own.
 */
export function followEmail(servers: KnownServer[], was: string, now: string): KnownServer[] {
  return servers.map((server) => {
    if (was === now || !sameEmail(server.emailTo ?? server.email, was)) return server;
    const { emailTo: _to, emailTaken: _taken, ...rest } = server;
    return now === server.email ? rest : { ...rest, emailTo: now };
  });
}

/** Keeps which servers are to change to Profile's new email. */
export function noteEmailChange(was: string, now: string) {
  const list = knownServers();
  const next = followEmail(list, was, now);
  if (next.some((server, at) => server !== list[at])) keepServers(next);
}

/**
 * What becomes of the email where this device's Profile and a server's account differ: changed
 * here, the server is told; changed on another device, Profile takes it, when it had the account's.
 */
export function emailToSettle(mine: string, server: Pick<KnownServer, 'email' | 'emailTo'>, there: string): 'take' | 'tell' | null {
  if (server.emailTo !== undefined) return mine && server.emailTo === mine && there !== mine ? 'tell' : null;
  return there !== server.email && there !== mine && sameEmail(mine, server.email) ? 'take' : null;
}

/** The email the server has for this account now; one waiting to be told is not any more when it is that. */
export function noteEmail(url: string, email: string) {
  const list = knownServers();
  const server = list.find((each) => each.url === url);
  if (!server || (server.email === email && server.emailTo !== email)) return;
  const { emailTo, emailTaken, ...rest } = server;
  const waiting = emailTo !== undefined && emailTo !== email ? { emailTo, ...(emailTaken && { emailTaken }) } : {};
  keepServers(list.map((each) => (each === server ? { ...rest, email, ...waiting } : each)));
}

/** The server says Profile's email is another account's there: Profile shows it. */
export function noteEmailTaken(url: string, email: string) {
  const list = knownServers();
  if (list.some((each) => each.url === url && each.emailTo === email && !each.emailTaken)) keepServers(list.map((each) => (each.url === url ? { ...each, emailTaken: true } : each)));
}

/** Makes the email a server is signed in to with Profile's, which the person asked for there; out of reach, it waits to be told. */
export async function changeEmail(url: string, email: string) {
  keepServers(
    knownServers().map((each) => {
      if (each.url !== url) return each;
      const { emailTaken: _taken, ...rest } = each;
      return { ...rest, emailTo: email };
    }),
  );
  try {
    noteEmail(url, (await serverAccount(url).setEmail(email)).email);
  } catch (error) {
    if (error instanceof ServerError && error.code === 'email-taken') noteEmailTaken(url, email);
    throw error;
  }
}

/** Signs out of a server on this device: its key ends there and here, and it is no longer listed. */
export async function signOutOf(url: string) {
  await serverAccount(url)
    .signOut()
    .catch(() => undefined);
  if (isTauri) await invoke('secret_delete', { name: secretName(url) });
  else localStorage.removeItem(browserKey(url));
  markForgotten(url, true);
  keepServers(knownServers().filter((each) => each.url !== url));
}

/** A server this device's account owns or runs, with a newer version out than the one it runs. */
export interface ServerUpdate {
  url: string;
  version: string;
  latest: string;
}

const LOOK_EVERY_MS = 6 * 3_600_000;
let updates: ServerUpdate[] = [];
const updateListeners = new Set<() => void>();
let looking: ReturnType<typeof setInterval> | null = null;

/**
 * Asks each server this device's account owns or runs whether a newer version is out, which the
 * server reads from GitHub each day: as the app opens, then every six hours. Members are not told;
 * they cannot update it. A server not reached says nothing.
 */
export function lookForServerUpdates() {
  const look = async () => {
    const found = await Promise.all(
      knownServers()
        .filter((server) => server.role !== 'member')
        .map(async (server) => {
          const status = await serverAccount(server.url)
            .status()
            .catch(() => null);
          return status?.latest ? { url: server.url, version: status.version, latest: status.latest } : null;
        }),
    );
    updates = found.filter((each): each is ServerUpdate => each !== null);
    updateListeners.forEach((listener) => listener());
  };
  void look();
  if (looking === null) looking = setInterval(() => void look(), LOOK_EVERY_MS);
}

/** The servers with a newer version out, as last asked. */
export const useServerUpdates = () =>
  useSyncExternalStore(
    (listener) => {
      updateListeners.add(listener);
      return () => updateListeners.delete(listener);
    },
    () => updates,
  );
