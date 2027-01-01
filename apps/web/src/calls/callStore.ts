import { type CallEvent, type CallJoined, type CallState, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { namesOf, others, titleOf } from '../ChatFaces';
import { type ChatServer, store as chats } from '../chatStore';
import { isPhone } from '../device';
import { callAlert, callAlertGone } from '../notify';
import { takeAccepted } from '../notificationClicks';
import { knownServers } from '../servers';
import { inFront, isIosApp } from '../storage';
import { historyChanged } from './callHistory';
import { phoneCarries, startPhoneCalls } from './phoneRoom';
import { begin, callSnapshot, chosenDevices, connect, ended, type InCall, isTurn, onCalls, set, setCall, showCall } from './room';

export * from './room';

// Calls on this device (design/calls.md 2, 8.10): the one ringing here, and the one this device is
// in. LiveKit's client carries the sound and the pictures; it is loaded only as a call opens, so the
// app's opening does not grow. The call's state comes from the server's live channel; who is in it
// and what each sends, from LiveKit.

const snapshot = () => callSnapshot();

/** The tab of the call on screen as its name: "Call · Mert Kaya". */
export const callLabel = () => {
  const current = snapshot().current;
  return current ? (current.meeting ? current.title : t('call.tab', { name: current.title })) : t('call.call');
};

const serverOf = (url: string) => chats.read().servers.find((each) => each.url === url);
const chatOf = (url: string, chat: string) => serverOf(url)?.chats.find((each) => each.id === chat);
const nameIn = (url: string, id: string) => {
  const server = serverOf(url);
  return server ? namesOf(server)(id) : t('card.someone');
};
const titleIn = (url: string, chat: string) => {
  const info = chatOf(url, chat);
  const server = serverOf(url);
  // A public room as Chat heads it: Call · #dev.
  return info && server ? `${info.kind === 'public' ? '#' : ''}${titleOf(info, server.me)}` : t('call.call');
};

/** The last call in a conversation, from its messages, going on or over. */
export function lastCallIn(server: ChatServer, chat: string): CallState | null {
  const messages = server.messages[chat] ?? [];
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i]!.call) return messages[i]!.call!;
  return null;
}

/** The call going on in a conversation: the last call message not ended. */
export function callIn(server: ChatServer, chat: string): CallState | null {
  const call = lastCallIn(server, chat);
  return call?.endedAt === null ? call : null;
}

/** Whether a call still rings, no one having answered: "Calling…". */
export const isRinging = (call: CallState) => call.endedAt === null && call.answeredAt === null && call.rung.length > 0;

// ---------- ringing ----------

/**
 * A sound made here rather than played from a file: tones of `hz` together, `seconds` long at each of
 * `starts`, again `every` so many seconds until the function it gives is called. A browser lets a
 * page sound only once it was clicked; before that the card and the notification show alone
 * (design/calls.md 8.10).
 */
function sound(hz: number[], starts: number[], seconds: number, every: number, loud: number, speaker?: string): () => void {
  let context: AudioContext & { setSinkId?: (id: string) => Promise<void> };
  try {
    context = new AudioContext();
  } catch {
    return () => undefined;
  }
  if (speaker) void context.setSinkId?.(speaker).catch(() => undefined);
  const beep = () => {
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    for (const start of starts) {
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime + start);
      gain.gain.linearRampToValueAtTime(loud, context.currentTime + start + 0.03);
      gain.gain.setValueAtTime(loud, context.currentTime + start + seconds - 0.03);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + start + seconds);
      gain.connect(context.destination);
      for (const each of hz) {
        const tone = context.createOscillator();
        tone.frequency.value = each;
        tone.connect(gain);
        tone.start(context.currentTime + start);
        tone.stop(context.currentTime + start + seconds);
      }
    }
  };
  beep();
  const timer = window.setInterval(beep, every * 1000);
  return () => {
    window.clearInterval(timer);
    void context.close().catch(() => undefined);
  };
}

/** The ring of a call coming in: two tones, twice, every three seconds. */
let ringer: (() => void) | null = null;
function ringOn() {
  ringer ??= sound([440, 480], [0, 0.5], 0.4, 3, 0.12);
}
function ringOff() {
  ringer?.();
  ringer = null;
}

/** Calling someone, and no one else in it yet. */
export const isCalling = (current: InCall | null, me: string | undefined): current is InCall & { call: CallState } =>
  current?.state === 'in' && !!current.call && isRinging(current.call) && current.call.by === me && !current.people.some((person) => !person.me);

/** What a caller hears until someone answers, as on any phone: one soft tone every five seconds. In the iPhone app its own side sounds it. */
let waiting: (() => void) | null = null;
function soundCalling() {
  const current = snapshot().current;
  if (!isCalling(current, current ? serverOf(current.url)?.me : undefined)) {
    waiting?.();
    waiting = null;
  } else waiting ??= sound([425], [0], 1, 5, 0.06, chosenDevices().audiooutput);
}

function stopRinging(why?: Extract<CallEvent, { type: 'ring-stop' }>['why']) {
  const ring = snapshot().ring;
  if (!ring) return;
  ringOff();
  callAlertGone(ring.url, ring.call);
  set({ ring: null });
  // Missed: told on this computer as the server tells a phone (design/calls.md 2.2).
  if (why === 'missed') callAlert(ring.url, ring.call, ring.chat, nameIn(ring.url, ring.from), t(ring.video ? 'call.missedVideo' : 'call.missed'));
}

/** What the live channel tells of calls (design/calls.md 8.6). */
export function heard(url: string, event: CallEvent) {
  if (event.type === 'ring') {
    if (snapshot().current?.id === event.call) return;
    stopRinging();
    set({ ring: { url, call: event.call, chat: event.chat, from: event.from, video: event.video } });
    ringOn();
    if (!inFront()) callAlert(url, event.call, event.chat, nameIn(url, event.from), t(event.video ? 'call.incomingVideo' : 'call.incoming'));
  } else if (event.type === 'ring-stop') {
    if (snapshot().ring?.call === event.call) stopRinging(event.why);
  } else {
    if (event.call.endedAt !== null) historyChanged(url);
    if (snapshot().current?.id !== event.call.id) return;
    setCall({ call: event.call });
    if (event.call.endedAt !== null) ended(endedWords(url, event.call));
  }
}

/** Why a call ended, as its caller hears it: declined, not answered, or over. */
function endedWords(url: string, call: CallState): string {
  const me = serverOf(url)?.me;
  if (call.by === me && call.answeredAt === null && call.rung.length) {
    if (call.rung.every((each) => call.declined.includes(each))) return t('call.declined', { name: call.rung.map((each) => nameIn(url, each)).join(', ') });
    return t('call.noAnswer');
  }
  return t('call.ended');
}

// ---------- in a call ----------

/** Starts a call in a conversation, or comes into the one going on there. */
export function startCall(url: string, chat: string, video: boolean) {
  void enter(url, chat, video, (client) => client.startCall(chat, video));
}

/** Calls these people in their direct message, the one there is or a new one; false when it could not be made. */
export async function callPeople(url: string, people: string[], video: boolean): Promise<boolean> {
  const server = serverOf(url);
  const known = server?.chats.find((chat) => {
    const them = others(chat, server.me);
    return chat.kind === 'direct' && !chat.hidden && them.length === people.length && them.every((person) => people.includes(person.id));
  });
  try {
    startCall(url, (known ?? (await chats.server(url)!.direct(people))).id, video);
    return true;
  } catch {
    return false;
  }
}

/** Back to the call this device is in; on a phone the chat page over it goes, which hid it. */
export function backToCall() {
  if (isPhone()) showCallChat(false);
  showCall();
}

/** Comes into a call: one ringing here, or one going on in a conversation. */
export function joinCall(url: string, chat: string, call: string, video: boolean) {
  const current = snapshot().current;
  if (current?.id === call && current.state !== 'ended') return backToCall();
  if (snapshot().ring?.call === call) {
    ringOff();
    callAlertGone(url, call);
    set({ ring: null });
  }
  void enter(url, chat, video, (client) => client.joinCall(call));
}

/** Comes into a meeting's call, starting it when none goes on there; with the camera, as a meeting starts. */
export function joinMeeting(url: string, meeting: { id: string; chat: string; name: string }) {
  const current = snapshot().current;
  if (current?.chat === meeting.chat && current.state !== 'ended') return showCall();
  void enter(url, meeting.chat, true, (client) => client.joinMeeting(meeting.id), meeting);
}

/**
 * A call's notification tapped on a phone (design/calls.md 2.7): the server tells a ring only as it
 * starts, so the conversation is read now, and a call still ringing for this person rings here.
 * False when it no longer does: answered, declined, over.
 */
export async function ringFromNotice(url: string, chat: string): Promise<boolean> {
  // Taken whatever comes: a notification's Accept is for this tap only.
  const accepted = takeAccepted();
  const one = chats.server(url);
  if (!one) return false;
  await one.turn();
  await one.open(chat);
  const server = serverOf(url);
  const call = server ? callIn(server, chat) : null;
  if (!server || !call || !isRinging(call) || !call.rung.includes(server.me) || call.declined.includes(server.me)) return false;
  if (snapshot().current?.id === call.id) return true;
  // Its notification's Accept (design/calls.md 8.7): straight into it, with the camera for a video call.
  if (accepted === call.id) {
    joinCall(url, chat, call.id, call.video);
    return true;
  }
  if (snapshot().ring?.call === call.id) return true;
  stopRinging();
  set({ ring: { url, call: call.id, chat, from: call.by, video: call.video } });
  ringOn();
  return true;
}

/** Says no to the call ringing here. */
export function declineCall() {
  const ring = snapshot().ring;
  if (!ring) return;
  stopRinging();
  void chats.server(ring.url)?.client.declineCall(ring.call).catch(() => undefined);
}

async function enter(url: string, chat: string, video: boolean, ask: (client: NonNullable<ReturnType<typeof chats.server>>['client']) => Promise<CallJoined>, meeting?: { id: string; name: string }) {
  const client = chats.server(url)?.client;
  if (!client) return;
  const mine = begin({
    url,
    chat,
    id: '',
    title: meeting?.name ?? titleIn(url, chat),
    meeting: meeting?.id ?? chatOf(url, chat)?.meeting ?? null,
    call: null,
    mic: true,
    camera: video,
    chatOpen: false,
    seenSeq: chatOf(url, chat)?.lastSeq ?? 0,
  });
  let joined: CallJoined;
  let lk: typeof import('livekit-client') | null;
  try {
    [joined, lk] = await Promise.all([ask(client), isIosApp ? null : import('livekit-client')]);
  } catch (error) {
    if (isTurn(mine)) ended(refusedWords(error));
    return;
  }
  if (!isTurn(mine)) return;
  setCall({ id: joined.call.id, call: joined.call });
  if (!lk) return phoneCarries(mine, joined, chatOf(url, chat)?.kind === 'direct', (id) => nameIn(url, id), () => unreached(url));
  await connect(mine, joined, video, lk, (id) => nameIn(url, id), true, () => unreached(url));
}

/** How long the words on the ports stay: long enough to follow them to Help. */
const PORTS_MS = 10_000;

/**
 * LiveKit not reached (design/calls.md 7.6): the server's Owner and Admins, who can open its ports,
 * are told so, with Help; the others to try again.
 */
function unreached(url: string) {
  const role = knownServers().find((each) => each.url === url)?.role;
  if (role !== 'owner' && role !== 'admin') return ended(t('call.cantConnect'));
  setCall({ ports: true });
  ended(t('call.needsPorts'), PORTS_MS);
}

/** Why a call could not be come into, in words. */
function refusedWords(error: unknown): string {
  const status = error instanceof ServerError ? error.status : 0;
  if (status === 410) return (error as ServerError).code === 'deleted' ? t('meet.gone') : t('call.ended');
  if (status === 422) return t('call.full');
  if (status === 429) return t('call.tooMany');
  return t('call.notReached');
}

/** The call's chat open or closed; what is in it now counts as seen. */
export function showCallChat(open: boolean) {
  const current = snapshot().current;
  if (current) setCall({ chatOpen: open, seenSeq: chatOf(current.url, current.chat)?.lastSeq ?? current.seenSeq });
}

/** Follows the calls of every server this device is in Chat on. */
export function startCalls() {
  chats.onCall = heard;
  if (isIosApp) void startPhoneCalls(nameIn, startCall, showCallChat, stopRinging);
  else onCalls(soundCalling);
  // Closing the page or the app in a call asks first (design/calls.md 5.1).
  window.addEventListener('beforeunload', (event) => {
    const current = snapshot().current;
    if (current && current.state !== 'ended') event.preventDefault();
  });
}
