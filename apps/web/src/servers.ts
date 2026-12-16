import { fillMe, type Me, type RemoteSignedOut, ServerAccount, type ServerAccountInfo, ServerRemote, type ServerSignedIn, type SpaceEntry } from '@scrawlnotes/core';
import { useSyncExternalStore } from 'react';
import { isDesktop } from './storage';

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

// An invite or a password link the web app was opened with, from the link's page on its server:
// `?join=<link>`. It is taken off the address at once, and kept until Add space has it.
let joining: string | null = (() => {
  try {
    const params = new URLSearchParams(location.search);
    const link = params.get('join');
    if (!link) return null;
    params.delete('join');
    const rest = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
    return link;
  } catch {
    return null;
  }
})();

/** The link the app was opened with, that Add space has not taken yet. */
export const pendingJoin = () => joining;

/** Add space has the link: it is not offered again. */
export function tookJoin() {
  joining = null;
}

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
  if (isDesktop) return invoke<string | null>('secret_get', { name: secretName(url) });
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
 * without a key, as one signed out of, for one sign-in to open its spaces. One signed out of on
 * this device, or listed already, is left as it is.
 */
export function rememberServer(server: { url: string; email: string; name?: string; id?: string; role?: KnownServer['role'] }) {
  if (forgottenServers().has(server.url) || knownServers().some((each) => each.url === server.url)) return;
  keepServers([...knownServers(), { url: server.url, email: server.email, name: server.name ?? '', role: server.role ?? 'member', ...(server.id && { id: server.id }) }]);
}

/** Hears every change of the servers listed, as this device's sign-ins and roles change. */
export const onServersChanged = (heard: () => void) => subscribe(heard);

/** Signed in to a server, or set it up: its key is kept and it is listed, last. */
export async function keepSignIn(url: string, { token, account }: ServerSignedIn): Promise<KnownServer> {
  markForgotten(url, false);
  if (isDesktop) await invoke('secret_set', { name: secretName(url), value: token });
  else localStorage.setItem(browserKey(url), token);
  const server: KnownServer = { url, id: account.id, email: account.email, name: account.name, role: account.role };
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

/** Signs out of a server on this device: its key ends there and here, and it is no longer listed. */
export async function signOutOf(url: string) {
  await serverAccount(url)
    .signOut()
    .catch(() => undefined);
  if (isDesktop) await invoke('secret_delete', { name: secretName(url) });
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
