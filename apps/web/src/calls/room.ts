import { t } from '@scrawlnotes/i18n';
import type { CallState } from '@scrawlnotes/core';
import type { LocalVideoTrack, Participant, Room, Track } from 'livekit-client';
import { useSyncExternalStore } from 'react';

// Inlined instead of importing ../device so the standalone /meet guest page never pulls @scrawlnotes/core or Tauri APIs.
const onIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// The call this page is in, as LiveKit carries it (design/calls.md 2, 8.10): who is in it and what
// each sends, the devices, the buttons. Nothing here knows the app's servers or Chat, so a meeting's
// guest page (design/calls.md 8.9) is this and its own screen; callStore.ts adds the app's calls.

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
  /** One's own picture from the front camera, shown as a mirror is. */
  mirrored: boolean;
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
  /** LiveKit not reached, said to a server's Owner or Admin: the words lead to Help's ports (design/calls.md 7.6). */
  ports?: boolean;
  /** Carried by the iPhone app's own side, its screen put away: the page shows its strip, or its chat. */
  away?: boolean;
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
/** What carries the call in place of this page: the iPhone app's own side (phoneRoom.ts). */
let carrier: { mic(on: boolean): void; leave(): void; show(): void } | null = null;
export const carriedBy = (by: typeof carrier) => {
  carrier = by;
};
let room: Room | null = null;
/** LiveKit's client, once a call loaded it. */
let kit: typeof import('livekit-client') | null = null;
/** The camera a phone sends from (design/calls.md 5.2): the front one until flipped. */
let facing: 'user' | 'environment' = 'user';
/** The camera as last clicked while LiveKit still opens or closes it: its button shows the click at once. */
let cameraWanted: boolean | null = null;
/** The elements the call's sound plays from. */
const sounds = new Set<HTMLMediaElement>();
/** Each joining's number: a call left while it was joined is not taken up when its answer comes. */
let turn = 0;
let closing = 0;
/** A name for someone LiveKit has without one. */
let nameOf: (identity: string) => string = () => '';

export function set(change: Partial<CallSnapshot>) {
  snapshot = { ...snapshot, ...change };
  for (const listener of listeners) listener();
}
export function setCall(change: Partial<InCall>) {
  if (snapshot.current) set({ current: { ...snapshot.current, ...change } });
}

export const onCalls = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const callSnapshot = () => snapshot;
export const useCalls = () => useSyncExternalStore(onCalls, callSnapshot);
/** One value of the calls, for what needs no more: who speaks, a clock or a camera changing does not draw it again. */
export const useCallsPick = <T,>(pick: (calls: CallSnapshot) => T): T => useSyncExternalStore(onCalls, () => pick(snapshot));

export function chosenDevices(): Partial<Record<DeviceKind, string>> {
  try {
    return JSON.parse(localStorage.getItem(DEVICES) ?? '{}') as Partial<Record<DeviceKind, string>>;
  } catch {
    return {};
  }
}

/** A call being come into, on screen as joining; its turn, which `connect` and an answer check. */
export function begin(current: Omit<InCall, 'state' | 'why' | 'sharing' | 'people' | 'screen' | 'devices' | 'chosen'>): number {
  if (snapshot.current) leaveCall();
  const mine = ++turn;
  window.clearTimeout(closing);
  set({
    shown: snapshot.shown + 1,
    current: { ...current, state: 'joining', why: null, sharing: false, people: [], screen: null, devices: { audioinput: [], audiooutput: [], videoinput: [] }, chosen: chosenDevices() },
  });
  return mine;
}

/** Whether the call joining as `mine` is still the one wanted. */
export const isTurn = (mine: number) => mine === turn;

/**
 * Comes into LiveKit's room with the server's token, the microphone and the camera as asked;
 * `unreached` says it when LiveKit is not reached in its 15 seconds (design/calls.md 7.6).
 */
export async function connect(mine: number, joined: { url: string; token: string }, video: boolean, lk: typeof import('livekit-client'), names: (identity: string) => string, mic = true, unreached = () => ended(t('call.cantConnect'))) {
  if (mine !== turn) return;
  nameOf = names;
  kit = lk;
  facing = 'user';
  cameraWanted = null;
  const chosen = chosenDevices();
  const here = new lk.Room({
    adaptiveStream: true,
    dynacast: true,
    // 720p at most, sent in three sizes: each takes the one its window needs (design/calls.md 2.8).
    videoCaptureDefaults: { resolution: lk.VideoPresets.h720.resolution, ...(chosen.videoinput && { deviceId: chosen.videoinput }) },
    // An iPhone sends H.264, which its chip encodes: VP8, LiveKit's own, it encodes on the processor, which slows the whole phone while the camera is on.
    publishDefaults: { simulcast: true, videoSimulcastLayers: [lk.VideoPresets.h180, lk.VideoPresets.h360], ...(onIos() && { videoCodec: 'h264' as const }) },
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
  // Come into without a touch (a notification's Accept), the browser may hold its sound back: the first touch lets it play.
  here.on(E.AudioPlaybackStatusChanged, () => {
    if (!here.canPlaybackAudio) for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => void here.startAudio().catch(() => undefined), { once: true });
  });
  here.on(E.Disconnected, (reason) => {
    // Never in: LiveKit not reached, which connect's failure says below (design/calls.md 7.6).
    if (room !== here || snapshot.current?.state === 'joining') return;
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
      unreached();
    }
    return;
  }
  if (room !== here) return void here.disconnect();
  setCall({ state: 'in' });
  if (mic) await here.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
  if (video) await here.localParticipant.setCameraEnabled(true).catch(() => undefined);
  if (room !== here) return;
  look(here, lk);
  void devices(here, lk);
}

/** Who is in the call and what each sends, as LiveKit has it now. */
function look(here: Room, lk: typeof import('livekit-client')) {
  if (!snapshot.current) return;
  const local = here.localParticipant;
  const person = (participant: Participant): CallPerson => {
    const camera = participant.getTrackPublication(lk.Track.Source.Camera);
    return {
      identity: participant.identity,
      name: participant.name || nameOf(participant.identity),
      me: participant === local,
      mirrored: participant === local && facing === 'user',
      mic: participant.isMicrophoneEnabled,
      camera: camera?.track && !camera.isMuted ? camera.track : null,
      speaking: participant.isSpeaking,
    };
  };
  const everyone: Participant[] = [local, ...here.remoteParticipants.values()];
  const sharing = everyone.find((participant) => participant.getTrackPublication(lk.Track.Source.ScreenShare)?.track);
  const screen = sharing ? { identity: sharing.identity, name: sharing.name || nameOf(sharing.identity), track: sharing.getTrackPublication(lk.Track.Source.ScreenShare)!.track! } : null;
  setCall({ people: everyone.map(person), mic: local.isMicrophoneEnabled, camera: cameraWanted ?? local.isCameraEnabled, sharing: local.isScreenShareEnabled, screen });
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
  if (carrier) return carrier.mic(!snapshot.current?.mic);
  const here = room;
  if (here) void here.localParticipant.setMicrophoneEnabled(!here.localParticipant.isMicrophoneEnabled).catch(() => undefined).finally(() => setCall({ mic: here.localParticipant.isMicrophoneEnabled }));
}

export function toggleCamera() {
  const here = room;
  if (!here) return;
  const on = !(cameraWanted ?? here.localParticipant.isCameraEnabled);
  cameraWanted = on;
  setCall({ camera: on });
  void here.localParticipant
    .setCameraEnabled(on, facing === 'environment' ? { facingMode: facing } : undefined)
    .catch(() => undefined)
    .finally(() => {
      // A later click decides what the button shows.
      if (cameraWanted !== on) return;
      cameraWanted = null;
      if (room === here) setCall({ camera: here.localParticipant.isCameraEnabled });
    });
}

/** A phone's front camera or its back one (design/calls.md 5.2); with the camera off, the one it opens with. */
export function flipCamera() {
  const here = room;
  if (!here || !kit) return;
  facing = facing === 'user' ? 'environment' : 'user';
  const track = here.localParticipant.getTrackPublication(kit.Track.Source.Camera)?.track as LocalVideoTrack | undefined;
  const lk = kit;
  if (!track) return look(here, lk);
  void track.restartTrack({ facingMode: facing }).catch(() => undefined).finally(() => room === here && look(here, lk));
}

/** Shares this computer's screen, or stops; a refusal in the browser's own window leaves it as it was. */
export function toggleScreen() {
  const here = room;
  if (here) void here.localParticipant.setScreenShareEnabled(!here.localParticipant.isScreenShareEnabled, { audio: false }).catch(() => undefined).finally(() => setCall({ sharing: here.localParticipant.isScreenShareEnabled }));
}

/** Whether this device can share its screen: a computer's browser, and the desktop app where its window can (design/calls.md 4). */
export const canShareScreen = () => typeof navigator.mediaDevices?.getDisplayMedia === 'function';

/** A device chosen, kept on this device for the next call. */
export function keepDevice(kind: DeviceKind, id: string) {
  try {
    localStorage.setItem(DEVICES, JSON.stringify({ ...chosenDevices(), [kind]: id }));
  } catch {
    // Kept for this call only.
  }
}

/** A microphone, speaker or camera chosen in the call, kept for the next. */
export function chooseDevice(kind: DeviceKind, id: string) {
  const here = room;
  if (!here) return;
  keepDevice(kind, id);
  void here.switchActiveDevice(kind, id).catch(() => undefined).finally(() => snapshot.current && setCall({ chosen: { ...snapshot.current.chosen, [kind]: id } }));
}

/** The call on screen, in its tab. */
export const showCall = () => {
  carrier?.show();
  set({ shown: snapshot.shown + 1 });
};

/** Leaves the call: LiveKit tells the server, which ends a call of two (design/calls.md 2.4). */
export function leaveCall() {
  turn++;
  const here = room;
  room = null;
  letGo();
  if (here) void here.disconnect();
  quiet();
  window.clearTimeout(closing);
  set({ current: null });
}

function letGo() {
  const by = carrier;
  carrier = null;
  by?.leave();
}

function quiet() {
  for (const element of sounds) element.remove();
  sounds.clear();
}

/** A call over: what ended it is said a moment, `ms`, then it closes. */
export function ended(why: string, ms = ENDED_MS) {
  const here = room;
  room = null;
  letGo();
  if (here) void here.disconnect();
  quiet();
  setCall({ state: 'ended', why, sharing: false });
  window.clearTimeout(closing);
  closing = window.setTimeout(() => {
    if (snapshot.current?.state === 'ended') set({ current: null });
  }, ms);
}
