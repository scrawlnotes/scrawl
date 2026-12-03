import { type CallEvent, type CallJoined, type CallState, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import type { Participant, Room, Track } from 'livekit-client';
import { useSyncExternalStore } from 'react';
import { namesOf, titleOf } from '../ChatFaces';
import { store as chats } from '../chatStore';
import { callAlert, callAlertGone } from '../notify';

// Calls on this device (design/calls.md 2, 8.10): the one ringing here, and the one this device is
// in. LiveKit's client carries the sound and the pictures; it is loaded only as a call opens, so the
// app's opening does not grow. The call's state comes from the server's live channel; who is in it
// and what each sends, from LiveKit.

/** A call ringing here. */
export interface Ring {
  url: string;
  call: string;
  chat: string;
  from: string;
  video: boolean;
}

/** Someone in the call as this device has them: their picture while their camera is on, their mic, whether they speak now. */
export interface CallPerson {
  identity: string;
  name: string;
  me: boolean;
  mic: boolean;
  camera: Track | null;
  speaking: boolean;
}

export type DeviceKind = 'audioinput' | 'audiooutput' | 'videoinput';

/** The call this device is in. */
export interface InCall {
  url: string;
  chat: string;
  /** Its id, once the server gave it. */
  id: string;
  /** The conversation's name, as its tab says it; a meeting's name. */
  title: string;
  /** A meeting's call (design/calls.md 3.5): that meeting, whose link its head copies. */
  meeting: string | null;
  /** Joining: asking the server, then reaching LiveKit. In: in it. Ended: over, said for a moment before it closes. */
  state: 'joining' | 'in' | 'ended';
  /** Why it ended, in words: "Mert Kaya declined.", "No answer". */
  why: string | null;
  call: CallState | null;
  mic: boolean;
  camera: boolean;
  sharing: boolean;
  people: CallPerson[];
  /** Someone's screen: whose, and its picture. One at a time (design/calls.md 2.4). */
  screen: { identity: string; name: string; track: Track } | null;
  devices: Record<DeviceKind, MediaDeviceInfo[]>;
  chosen: Partial<Record<DeviceKind, string>>;
  /** The call's chat beside the pictures, and the conversation's last message seen there. */
  chatOpen: boolean;
  seenSeq: number;
}

export interface CallSnapshot {
  ring: Ring | null;
  current: InCall | null;
  /** Counted up each time the call is asked to be on screen: its tab opens. */
  shown: number;
}

/** How long the words of a call that ended stay before its tab closes. */
const ENDED_MS = 2500;
const DEVICES = 'scrawl.callDevices';

let snapshot: CallSnapshot = { ring: null, current: null, shown: 0 };
const listeners = new Set<() => void>();
let room: Room | null = null;
/** The elements the call's sound plays from. */
const sounds = new Set<HTMLMediaElement>();
/** Each joining's number: a call left while it was joined is not taken up when its answer comes. */
let turn = 0;
let closing = 0;

function set(change: Partial<CallSnapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}
function setCall(change: Partial<InCall>) {
  if (snapshot.current) set({ current: { ...snapshot.current, ...change } });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const callSnapshot = () => snapshot;
export const useCalls = () => useSyncExternalStore(subscribe, callSnapshot);

/** The tab of the call on screen as its name: "Call · Mert Kaya". */
export const callLabel = () => (snapshot.current ? (snapshot.current.meeting ? snapshot.current.title : t('call.tab', { name: snapshot.current.title })) : t('call.call'));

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

function chosenDevices(): Partial<Record<DeviceKind, string>> {
  try {
    return JSON.parse(localStorage.getItem(DEVICES) ?? '{}') as Partial<Record<DeviceKind, string>>;
  } catch {
    return {};
  }
}

// ---------- ringing ----------

let ringer: { context: AudioContext; timer: number } | null = null;

/**
 * The ring, made here rather than played from a file: two tones, twice, every three seconds. A
 * browser lets a page sound only once it was clicked; before that the card and the notification
 * show alone (design/calls.md 8.10).
 */
function ringOn() {
  if (ringer) return;
  let context: AudioContext;
  try {
    context = new AudioContext();
  } catch {
    return;
  }
  const beep = () => {
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    for (const start of [0, 0.5]) {
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, context.currentTime + start);
      gain.gain.linearRampToValueAtTime(0.12, context.currentTime + start + 0.03);
      gain.gain.setValueAtTime(0.12, context.currentTime + start + 0.37);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + start + 0.4);
      gain.connect(context.destination);
      for (const hz of [440, 480]) {
        const tone = context.createOscillator();
        tone.frequency.value = hz;
        tone.connect(gain);
        tone.start(context.currentTime + start);
        tone.stop(context.currentTime + start + 0.4);
      }
    }
  };
  beep();
  ringer = { context, timer: window.setInterval(beep, 3000) };
}

function ringOff() {
  if (!ringer) return;
  window.clearInterval(ringer.timer);
  void ringer.context.close().catch(() => undefined);
  ringer = null;
}

function stopRinging(why?: Extract<CallEvent, { type: 'ring-stop' }>['why']) {
  const ring = snapshot.ring;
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
    if (snapshot.current?.id === event.call) return;
    stopRinging();
    set({ ring: { url, call: event.call, chat: event.chat, from: event.from, video: event.video } });
    ringOn();
    if (!document.hasFocus()) callAlert(url, event.call, event.chat, nameIn(url, event.from), t(event.video ? 'call.incomingVideo' : 'call.incoming'));
  } else if (event.type === 'ring-stop') {
    if (snapshot.ring?.call === event.call) stopRinging(event.why);
  } else if (snapshot.current?.id === event.call.id) {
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

/** Comes into a call: one ringing here, or one going on in a conversation. */
export function joinCall(url: string, chat: string, call: string, video: boolean) {
  if (snapshot.current?.id === call && snapshot.current.state !== 'ended') return showCall();
  if (snapshot.ring?.call === call) {
    ringOff();
    callAlertGone(url, call);
    set({ ring: null });
  }
  void enter(url, chat, video, (client) => client.joinCall(call));
}

/** Comes into a meeting's call, starting it when none goes on there; with the camera, as a meeting starts. */
export function joinMeeting(url: string, meeting: { id: string; chat: string; name: string }) {
  if (snapshot.current?.chat === meeting.chat && snapshot.current.state !== 'ended') return showCall();
  void enter(url, meeting.chat, true, (client) => client.joinMeeting(meeting.id), meeting);
}

/** Says no to the call ringing here. */
export function declineCall() {
  const ring = snapshot.ring;
  if (!ring) return;
  stopRinging();
  void chats.server(ring.url)?.client.declineCall(ring.call).catch(() => undefined);
}

async function enter(url: string, chat: string, video: boolean, ask: (client: NonNullable<ReturnType<typeof chats.server>>['client']) => Promise<CallJoined>, meeting?: { id: string; name: string }) {
  const client = chats.server(url)?.client;
  if (!client) return;
  if (snapshot.current) leaveCall();
  const mine = ++turn;
  window.clearTimeout(closing);
  set({
    shown: snapshot.shown + 1,
    current: {
      url,
      chat,
      id: '',
      title: meeting?.name ?? titleIn(url, chat),
      meeting: meeting?.id ?? chatOf(url, chat)?.meeting ?? null,
      state: 'joining',
      why: null,
      call: null,
      mic: true,
      camera: video,
      sharing: false,
      people: [],
      screen: null,
      devices: { audioinput: [], audiooutput: [], videoinput: [] },
      chosen: chosenDevices(),
      chatOpen: false,
      seenSeq: chatOf(url, chat)?.lastSeq ?? 0,
    },
  });
  let joined: CallJoined;
  let lk: typeof import('livekit-client');
  try {
    [joined, lk] = await Promise.all([ask(client), import('livekit-client')]);
  } catch (error) {
    if (mine === turn) ended(refusedWords(error));
    return;
  }
  if (mine !== turn) return;
  setCall({ id: joined.call.id, call: joined.call });
  const chosen = chosenDevices();
  const here = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    // 720p at most, sent in three sizes: each takes the one its window needs (design/calls.md 2.8).
    videoCaptureDefaults: { resolution: lk.VideoPresets.h720.resolution, ...(chosen.videoinput && { deviceId: chosen.videoinput }) },
    publishDefaults: { simulcast: true, videoSimulcastLayers: [lk.VideoPresets.h180, lk.VideoPresets.h360] },
    audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(chosen.audioinput && { deviceId: chosen.audioinput }) },
    ...(chosen.audiooutput && { audioOutput: { deviceId: chosen.audiooutput } }),
  });
  room = here;
  const E = lk.RoomEvent;
  const again = () => room === here && look(here, lk);
  for (const event of [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackMuted, E.TrackUnmuted, E.LocalTrackPublished, E.LocalTrackUnpublished, E.ActiveSpeakersChanged, E.ParticipantNameChanged]) here.on(event, again);
  here.on(E.TrackSubscribed, (track) => {
    // Sound plays from an element of its own, whatever tab is in front.
    if (track.kind === lk.Track.Kind.Audio) {
      const element = track.attach();
      element.hidden = true;
      document.body.append(element);
      sounds.add(element);
    }
    // Someone else shares: this device's sharing stops, one screen at a time.
    if (track.source === lk.Track.Source.ScreenShare && snapshot.current?.sharing) void here.localParticipant.setScreenShareEnabled(false).then(again, again);
    again();
  });
  here.on(E.TrackUnsubscribed, (track) => {
    for (const element of track.detach()) {
      element.remove();
      sounds.delete(element);
    }
    again();
  });
  here.on(E.MediaDevicesChanged, () => void devices(here, lk));
  here.on(E.Disconnected, (reason) => {
    if (room !== here) return;
    room = null;
    // Taken out as the same person came in on another device (design/calls.md 2.7).
    const elsewhere = reason === lk.DisconnectReason.DUPLICATE_IDENTITY || reason === lk.DisconnectReason.PARTICIPANT_REMOVED;
    if (snapshot.current?.state !== 'ended') ended(elsewhere ? t('call.elsewhere') : t('call.ended'));
  });
  // room no longer this one: the call ended or was left while it connected, and that is what it says.
  try {
    await here.connect(joined.url, joined.token);
  } catch {
    if (room === here) {
      room = null;
      ended(t('call.notReached'));
    }
    return;
  }
  if (room !== here) return void here.disconnect();
  setCall({ state: 'in' });
  await here.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
  if (video) await here.localParticipant.setCameraEnabled(true).catch(() => undefined);
  if (room !== here) return;
  look(here, lk);
  void devices(here, lk);
}

/** Why a call could not be come into, in words. */
function refusedWords(error: unknown): string {
  const status = error instanceof ServerError ? error.status : 0;
  if (status === 410) return (error as ServerError).code === 'deleted' ? t('meet.gone') : t('call.ended');
  if (status === 422) return t('call.full');
  if (status === 429) return t('call.tooMany');
  return t('call.notReached');
}

/** Who is in the call and what each sends, as LiveKit has it now. */
function look(here: Room, lk: typeof import('livekit-client')) {
  const current = snapshot.current;
  if (!current) return;
  const local = here.localParticipant;
  const person = (participant: Participant): CallPerson => {
    const camera = participant.getTrackPublication(lk.Track.Source.Camera);
    return {
      identity: participant.identity,
      name: participant.name || nameIn(current.url, participant.identity),
      me: participant === local,
      mic: participant.isMicrophoneEnabled,
      camera: camera?.track && !camera.isMuted ? camera.track : null,
      speaking: participant.isSpeaking,
    };
  };
  const everyone: Participant[] = [local, ...here.remoteParticipants.values()];
  const sharing = everyone.find((participant) => participant.getTrackPublication(lk.Track.Source.ScreenShare)?.track);
  const screen = sharing ? { identity: sharing.identity, name: sharing.name || nameIn(current.url, sharing.identity), track: sharing.getTrackPublication(lk.Track.Source.ScreenShare)!.track! } : null;
  setCall({ people: everyone.map(person), mic: local.isMicrophoneEnabled, camera: local.isCameraEnabled, sharing: local.isScreenShareEnabled, screen });
}

/** The microphones, speakers and cameras of this device, and those in use. */
async function devices(here: Room, lk: typeof import('livekit-client')) {
  const list = (kind: DeviceKind) => lk.Room.getLocalDevices(kind, false).catch((): MediaDeviceInfo[] => []);
  const [audioinput, audiooutput, videoinput] = await Promise.all([list('audioinput'), list('audiooutput'), list('videoinput')]);
  if (room !== here) return;
  const chosen: Partial<Record<DeviceKind, string>> = {};
  for (const kind of ['audioinput', 'audiooutput', 'videoinput'] as const) {
    const id = here.getActiveDevice(kind);
    if (id) chosen[kind] = id;
  }
  setCall({ devices: { audioinput, audiooutput: 'setSinkId' in HTMLMediaElement.prototype ? audiooutput : [], videoinput }, chosen });
}

export function toggleMic() {
  const here = room;
  if (here) void here.localParticipant.setMicrophoneEnabled(!here.localParticipant.isMicrophoneEnabled).catch(() => undefined).finally(() => setCall({ mic: here.localParticipant.isMicrophoneEnabled }));
}

export function toggleCamera() {
  const here = room;
  if (here) void here.localParticipant.setCameraEnabled(!here.localParticipant.isCameraEnabled).catch(() => undefined).finally(() => setCall({ camera: here.localParticipant.isCameraEnabled }));
}

/** Shares this computer's screen, or stops; a refusal in the browser's own window leaves it as it was. */
export function toggleScreen() {
  const here = room;
  if (here) void here.localParticipant.setScreenShareEnabled(!here.localParticipant.isScreenShareEnabled, { audio: false }).catch(() => undefined).finally(() => setCall({ sharing: here.localParticipant.isScreenShareEnabled }));
}

/** Whether this device can share its screen: a computer's browser, and the desktop app where its window can (design/calls.md 4). */
export const canShareScreen = () => typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** A microphone, speaker or camera chosen, kept on this device for the next call. */
export function chooseDevice(kind: DeviceKind, id: string) {
  const here = room;
  if (!here) return;
  try {
    localStorage.setItem(DEVICES, JSON.stringify({ ...chosenDevices(), [kind]: id }));
  } catch {
    // Kept for this call only.
  }
  void here.switchActiveDevice(kind, id).catch(() => undefined).finally(() => snapshot.current && setCall({ chosen: { ...snapshot.current.chosen, [kind]: id } }));
}

/** The call on screen, in its tab. */
export const showCall = () => set({ shown: snapshot.shown + 1 });

/** The call's chat open or closed; what is in it now counts as seen. */
export function showCallChat(open: boolean) {
  const current = snapshot.current;
  if (current) setCall({ chatOpen: open, seenSeq: chatOf(current.url, current.chat)?.lastSeq ?? current.seenSeq });
}

/** Leaves the call: LiveKit tells the server, which ends a call of two (design/calls.md 2.4). */
export function leaveCall() {
  turn++;
  const here = room;
  room = null;
  if (here) void here.disconnect();
  quiet();
  window.clearTimeout(closing);
  set({ current: null });
}

function quiet() {
  for (const element of sounds) element.remove();
  sounds.clear();
}

/** A call over: what ended it is said a moment, then it closes. */
function ended(why: string) {
  const here = room;
  room = null;
  if (here) void here.disconnect();
  quiet();
  setCall({ state: 'ended', why, sharing: false });
  window.clearTimeout(closing);
  closing = window.setTimeout(() => {
    if (snapshot.current?.state === 'ended') set({ current: null });
  }, ENDED_MS);
}

/** Follows the calls of every server this device is in Chat on. */
export function startCalls() {
  chats.onCall = heard;
  // Closing the page or the app in a call asks first (design/calls.md 5.1).
  window.addEventListener('beforeunload', (event) => {
    if (snapshot.current && snapshot.current.state !== 'ended') event.preventDefault();
  });
}
