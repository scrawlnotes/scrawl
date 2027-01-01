import { type CallJoined, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { store } from '../chatStore';
import { pictureData } from '../pictures';
import { begin, callSnapshot, carriedBy, ended, isTurn, leaveCall, setCall } from './room';

// The iPhone app's calls (design/mobile.md 3; gen/apple/Calls/ScrawlCalls.swift): the phone's own
// side is in LiveKit's room and has the microphone; this page shows what it says.

interface PhoneCall {
  server: string;
  chat: string;
  call: string;
  title: string;
  video: boolean;
  state: 'ringing' | 'joining' | 'in';
  camera: boolean;
  /** Its screen is put away. */
  away: boolean;
  people: { identity: string; name: string; me: boolean; mic: boolean; speaking: boolean }[];
}

/** What a person does on the phone's own screens that this page carries out. */
type PhoneAsks = { do: 'chat' } | { do: 'left' } | { do: 'admit' | 'deny'; server: string; id: string } | { do: 'start'; server: string; chat: string; video: boolean };

const phone = <T = null>(what: string, input?: unknown) => invoke<T>('calls_ask', { what, input });
/** Tells the phone's side something that has no answer. */
export const tellPhone = (what: string, input?: unknown) => void phone(what, input).catch(() => undefined);
const byPhone = () => carriedBy({ mic: (on) => tellPhone('mic', on), leave: () => tellPhone('leave'), show: () => tellPhone('show') });
let nameOf: (url: string, id: string) => string = () => '';
let onStart: (url: string, chat: string, video: boolean) => void = () => undefined;
let onChat: (open: boolean) => void = () => undefined;
let onRinging: () => void = () => undefined;
/** The call the phone said last that it carries: one it has not taken up yet is not over. */
let carried = '';

/** Hands a call the server let this phone into to the phone's own side. `direct`: one of people, which the iPhone's Recents lists. */
export async function phoneCarries(mine: number, joined: CallJoined, direct: boolean, name: (id: string) => string, unreached: () => void) {
  const current = callSnapshot().current;
  if (!current) return;
  byPhone();
  const { call } = joined;
  const to = call.rung[0];
  try {
    await phone('join', { server: current.url, chat: current.chat, call: call.id, title: current.title, video: call.video, direct, rings: call.rung.length > 0 && call.answeredAt === null, ...(to && { who: to, name: name(to) }), url: joined.url, token: joined.token });
  } catch {
    if (isTurn(mine)) unreached();
  }
}

/** The pictures the phone has, by person. */
const given = new Set<string>();
export function givePictures(people: string[]) {
  for (const id of people)
    if (!given.has(id)) {
      given.add(id);
      void pictureData(id).then(
        (data) => (data ? tellPhone('picture', { id, data }) : given.delete(id)),
        () => given.delete(id),
      );
    }
}

function told(call: PhoneCall | null) {
  const current = callSnapshot().current;
  if (!call) {
    if (carried && current?.id === carried && current.state !== 'ended') {
      carriedBy(null);
      ended(t(current.state === 'joining' ? 'call.cantConnect' : 'call.ended'));
    }
    carried = '';
    return;
  }
  // Ringing, the phone's own screen shows it, and it alone: the page may have rung it before the phone was put down.
  if (call.state === 'ringing') {
    if (callSnapshot().ring?.call === call.call) onRinging();
    return;
  }
  // Answered on the lock screen: the page learns of it here.
  if (current?.id !== call.call) {
    // One being come into here ends the phone's other call first; that one says nothing of this.
    if (current?.state === 'joining') return;
    begin({ url: call.server, chat: call.chat, id: call.call, title: call.title, meeting: null, call: null, mic: true, camera: call.camera, chatOpen: false, seenSeq: store.read().servers.find((each) => each.url === call.server)?.chats.find((each) => each.id === call.chat)?.lastSeq ?? 0 });
    byPhone();
    // Who waits at a door, since when it goes on: heard only as they change, so asked once.
    void store.server(call.server)?.client.call(call.call).then((now) => callSnapshot().current?.id === now.id && setCall({ call: now }), () => undefined);
  }
  carried = call.call;
  const me = call.people.find((each) => each.me);
  setCall({
    state: call.state,
    away: call.away,
    mic: me?.mic ?? true,
    camera: call.camera,
    people: call.people.map((each) => ({ ...each, name: each.name || nameOf(call.server, each.identity), mirrored: false, camera: null })),
  });
}

/** A call asked for before this page has its server, as from the iPhone's Recents with the app closed. */
let wanted: Extract<PhoneAsks, { do: 'start' }> | null = null;
function startWanted() {
  const call = wanted;
  if (!call || !store.read().servers.find((each) => each.url === call.server)?.chats.some((each) => each.id === call.chat)) return;
  wanted = null;
  onStart(call.server, call.chat, call.video);
}

function asked(ask: PhoneAsks) {
  if (ask.do === 'chat') return onChat(true);
  // Ended by the person: closed at once, as by this page's own End.
  if (ask.do === 'left') return carried && callSnapshot().current?.id === carried ? leaveCall() : undefined;
  if (ask.do === 'start') {
    wanted = ask;
    return startWanted();
  }
  const client = store.server(ask.server)?.client;
  if (client) void (ask.do === 'admit' ? client.admitGuest(ask.id) : client.denyGuest(ask.id)).catch(() => undefined);
}

/** The servers that were told where this phone is rung, this time the app is open. */
const ringing = new Set<string>();
let telling = false;

/** Each server with Chat rings this phone, notifications on here or not (design/mobile.md 12, 20); one from before cannot. */
async function giveAddress() {
  const servers = store.read().servers.filter((server) => server.push).map((server) => server.url);
  for (const url of ringing) if (!servers.includes(url)) ringing.delete(url);
  if (telling || servers.every((url) => ringing.has(url))) return;
  telling = true;
  try {
    const at = await phone<{ endpoint: string; p256dh: string; auth: string } | null>('address');
    if (!at) return;
    for (const url of servers) {
      if (ringing.has(url)) continue;
      // Not tried again until the app opens, as an older server says no each time.
      ringing.add(url);
      await store.server(url)?.client.subscribeCalls({ endpoint: at.endpoint, keys: { p256dh: at.p256dh, auth: at.auth } }).catch((error: unknown) => !(error instanceof ServerError) && ringing.delete(url));
    }
  } catch {
    // The phone has no address yet: asked again at the next change.
  } finally {
    telling = false;
  }
}

/** Follows the phone's calls, and takes up the one going on as the page opens. */
export async function startPhoneCalls(names: typeof nameOf, start: typeof onStart, chat: typeof onChat, stopRinging: typeof onRinging) {
  [nameOf, onStart, onChat, onRinging] = [names, start, chat, stopRinging];
  let servers = '';
  store.subscribe(() => {
    startWanted();
    const now = store.read().servers.filter((server) => server.push).map((server) => server.url).join('\n');
    if (now === servers) return;
    servers = now;
    void giveAddress();
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void giveAddress());
  await listen<PhoneCall | PhoneAsks | null>('call', ({ payload }) => (payload && 'do' in payload ? asked(payload) : told(payload)));
  told(await phone<PhoneCall | null>('state').catch(() => null));
  void giveAddress();
}
