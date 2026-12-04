import { t } from '@scrawlnotes/i18n';
import { useSyncExternalStore } from 'react';
import { begin, callSnapshot, connect, isTurn, leaveCall, setCall } from '../calls/room';

// A meeting's guest (design/calls.md 3.6, 8.9): someone with no account, at
// app.scrawlnotes.com/meet#<server>/<code>. The page talks to the team's server alone: it reads
// the meeting at the door, knocks with a name and its password, and waits on a socket of its own
// for the answer; let in, it comes into the call with the token the socket gives, and the same
// socket brings the meeting's chat. Its key is kept in sessionStorage: the tab closed, it is gone.

/** The meeting as its door shows it. */
export interface Door {
  name: string;
  by: string;
  /** When it is, in words: "every weekday at 10:00 (GMT+3)"; '' for a link for later. */
  when: string;
  password: boolean;
  /** Whether someone of the team is in its call now, who could let a guest in. */
  team: boolean;
}

/** A message of the meeting's chat, as a guest reads it. */
export interface GuestMessage {
  id: string;
  seq: number;
  name: string;
  mine: boolean;
  body: string;
  files: string[];
  at: number;
  deleted: boolean;
}

export type Step =
  /** Reading the door. */
  | 'loading'
  /** No meeting has this link. */
  | 'nowhere'
  /** Its meeting was deleted. */
  | 'gone'
  /** Its name, password and devices, and Ask to join. */
  | 'ready'
  /** At the door, waiting for someone of the team to answer. */
  | 'asking'
  | 'denied'
  /** Let in: in the call, or coming into it. */
  | 'in'
  /** Out of it again: left, or the meeting ended. */
  | 'over';

export interface GuestSnapshot {
  server: string;
  host: string;
  code: string;
  door: Door | null;
  step: Step;
  /** While asking: whether someone of the team is in the call to answer. */
  team: boolean;
  /** Why asking failed: "Wrong password." */
  error: string | null;
  /** Why it is over: "You left the meeting.", "The meeting has ended." */
  why: string | null;
  startedAt: number | null;
  messages: GuestMessage[];
  name: string;
}

type Event =
  | { type: 'waiting'; team: boolean }
  | { type: 'admitted'; token: string; url: string; startedAt: number }
  | { type: 'denied' }
  | { type: 'ended' }
  | { type: 'gone' }
  | { type: 'unknown' }
  | { type: 'message'; message: GuestMessage };

const KEPT = 'scrawl.guest';
/** How long a dropped socket waits before it comes back. */
const AGAIN_MS = 2000;

/** The server and the code from the page's address: `#kaan.scrawlnotes.com/<code>`, a server of its own with http:// in front. */
function where(): { server: string; host: string; code: string } {
  const hash = decodeURIComponent(location.hash.slice(1));
  const slash = hash.lastIndexOf('/');
  const at = slash > 0 ? hash.slice(0, slash) : '';
  const server = /^https?:\/\//.test(at) ? at : at ? `https://${at}` : '';
  return { server: server.replace(/\/+$/, ''), host: at.replace(/^https?:\/\//, ''), code: slash > 0 ? hash.slice(slash + 1) : '' };
}

let snapshot: GuestSnapshot = { ...where(), door: null, step: 'loading', team: false, error: null, why: null, startedAt: null, messages: [], name: '' };
const listeners = new Set<() => void>();
let socket: WebSocket | null = null;
let again = 0;
/** The key the server gave at the door: the socket's hello and the chat's. */
let key: string | null = null;
/** The microphone and camera chosen before coming in. */
let media = { mic: true, camera: true };

function set(change: Partial<GuestSnapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useGuest = () => useSyncExternalStore(subscribe, () => snapshot);

const api = (path: string) => `${snapshot.server}/api/v1/m/${encodeURIComponent(snapshot.code)}${path}`;

/** A request to the meeting's door; a refusal as its status and code. */
async function ask<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(api(path), { ...init, headers: { ...(init.body !== undefined && { 'Content-Type': 'application/json' }), ...(key && { Authorization: `Bearer ${key}` }) } });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: { code?: string } };
    throw Object.assign(new Error(body.error?.code ?? String(response.status)), { status: response.status, code: body.error?.code ?? '' });
  }
  return (await response.json()) as T;
}

function keep(value: { guest: string; token: string; name: string } | null) {
  try {
    if (value) sessionStorage.setItem(KEPT, JSON.stringify({ server: snapshot.server, code: snapshot.code, ...value }));
    else sessionStorage.removeItem(KEPT);
  } catch {
    // This tab alone.
  }
}

function kept(): { token: string; name: string } | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') as { server: string; code: string; token: string; name: string } | null;
    return value && value.server === snapshot.server && value.code === snapshot.code ? value : null;
  } catch {
    return null;
  }
}

/** Reads the door; a key kept in this tab goes back to where it stood, as after a reload. */
export async function load() {
  if (!snapshot.server || !snapshot.code) return set({ step: 'nowhere' });
  try {
    const door = await ask<Door>('');
    document.title = `${door.name} · Scrawl`;
    const before = kept();
    set({ door, step: before ? 'asking' : 'ready', name: before?.name ?? '' });
    if (before) {
      key = before.token;
      openSocket();
    }
  } catch (error) {
    const status = (error as { status?: number }).status;
    set({ step: status === 410 ? 'gone' : status === 404 ? 'nowhere' : 'ready', error: status === 410 || status === 404 ? null : t('guest.notReached') });
  }
}

/** Knocks with a name and the password; the devices chosen come into the call with them. */
export async function knock(name: string, password: string, chosen: { mic: boolean; camera: boolean }) {
  media = chosen;
  set({ error: null, name: name.trim() });
  try {
    const at = await ask<{ guest: string; token: string }>('/ask', { method: 'POST', body: JSON.stringify({ name, password }) });
    key = at.token;
    keep({ guest: at.guest, token: at.token, name: name.trim() });
    set({ step: 'asking', team: snapshot.door?.team ?? false, messages: [] });
    openSocket();
  } catch (error) {
    const { status, code } = error as { status?: number; code?: string };
    if (status === 410) return set({ step: 'gone' });
    if (status === 404) return set({ step: 'nowhere' });
    const words: Record<string, string> = { 'no-name': t('guest.noName'), 'wrong-password': t('guest.wrongPassword'), 'too-many': t('guest.tooMany'), 'door-full': t('guest.doorFull') };
    set({ error: words[code ?? ''] ?? t('guest.notReached') });
  }
}

function openSocket() {
  window.clearTimeout(again);
  socket?.close();
  const here = new WebSocket(api('/wait').replace(/^http/, 'ws'));
  socket = here;
  here.onopen = () => here.send(JSON.stringify({ type: 'hello', token: key }));
  here.onmessage = (message) => {
    let event: Event;
    try {
      event = JSON.parse(String(message.data)) as Event;
    } catch {
      return;
    }
    heard(event);
  };
  here.onclose = () => {
    if (socket !== here) return;
    socket = null;
    // Dropped while waiting or in the call: back in a moment, where it stood.
    if (key && (snapshot.step === 'asking' || snapshot.step === 'in')) again = window.setTimeout(openSocket, AGAIN_MS);
  };
}

function closeSocket() {
  window.clearTimeout(again);
  const here = socket;
  socket = null;
  here?.close();
}

function heard(event: Event) {
  if (event.type === 'waiting') set({ step: 'asking', team: event.team });
  else if (event.type === 'admitted') void enter(event);
  else if (event.type === 'message') {
    if (!snapshot.messages.some((each) => each.id === event.message.id)) set({ messages: [...snapshot.messages, event.message].sort((a, b) => a.seq - b.seq) });
  } else if (event.type === 'denied') over('denied');
  else if (event.type === 'gone') over('gone');
  else if (event.type === 'ended') over('over', t('guest.ended'));
  else if (event.type === 'unknown') {
    // The key is no longer one: asked long ago, or the server forgot it.
    over('ready');
  }
}

/** Let in: into the call with the token the socket gave, and the chat so far. */
async function enter(admitted: { token: string; url: string; startedAt: number }) {
  const current = callSnapshot().current;
  // The socket came back in the call: it says so again.
  if (snapshot.step === 'in' && current && current.state !== 'ended') return;
  set({ step: 'in', startedAt: admitted.startedAt, why: null });
  const mine = begin({ url: snapshot.server, chat: '', id: '', title: snapshot.door?.name ?? '', meeting: null, call: null, mic: media.mic, camera: media.camera, chatOpen: false, seenSeq: 0 });
  void ask<GuestMessage[]>('/messages?after=0')
    .then((messages) => set({ messages: [...messages, ...snapshot.messages.filter((each) => !messages.some((one) => one.id === each.id))].sort((a, b) => a.seq - b.seq) }))
    .catch(() => undefined);
  const lk = await import('livekit-client');
  if (isTurn(mine)) await connect(mine, admitted, media.camera, lk, () => '', media.mic);
}

/** Out of it: the call left, the socket closed, the key forgotten. */
function over(step: Step, why: string | null = null) {
  closeSocket();
  key = null;
  keep(null);
  if (callSnapshot().current) leaveCall();
  set({ step, why, error: null, team: false });
}

/** Leaves the door, or the call. */
export function leave() {
  socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ type: 'cancel' }));
  over(snapshot.step === 'in' ? 'over' : 'ready', snapshot.step === 'in' ? t('guest.left') : null);
}

/** Back to the door, to ask again. */
export const askAgain = () => set({ step: 'ready', why: null, error: null });

/** Writes in the meeting's chat, while it goes on. */
export async function say(body: string): Promise<boolean> {
  try {
    const message = await ask<GuestMessage>('/messages', { method: 'POST', body: JSON.stringify({ body }) });
    if (!snapshot.messages.some((each) => each.id === message.id)) set({ messages: [...snapshot.messages, message].sort((a, b) => a.seq - b.seq) });
    return true;
  } catch {
    return false;
  }
}

/** The chat open or closed beside the call; what is in it now counts as seen. */
export function showChat(open: boolean) {
  setCall({ chatOpen: open, seenSeq: snapshot.messages.at(-1)?.seq ?? 0 });
}

/** Leaving the page in the call asks first, as the app does (design/calls.md 5.1). */
export function askBeforeLeaving() {
  window.addEventListener('beforeunload', (event) => {
    if (snapshot.step === 'in' || snapshot.step === 'asking') event.preventDefault();
  });
}
