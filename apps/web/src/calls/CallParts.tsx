import type { CallState, ChatInfo } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { useEffect, useState } from 'react';
import { Face } from '../ChatFaces';
import type { ChatServer } from '../chatStore';
import { Icon } from '../Icon';
import { joinCall, startCall, useCalls } from './callStore';

// What Chat shows of calls (design/calls.md 2.1, 2.6): the buttons over a direct message, and a
// call's one message in its conversation, kept as the call is.

/** Now, again every second while `on`: a call's clock. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [on]);
  return now;
}

/** How long a call has lasted, as its clock shows it: 3:12, 1:04:31. */
export function clockOf(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return hours ? `${hours}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}` : `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
}

/** How long a call that ended lasted, in words: 24 min, 40 sec. */
const lasted = (ms: number) => (ms < 60_000 ? t('call.seconds', { count: Math.max(1, Math.round(ms / 1000)) }) : t('call.minutes', { count: Math.round(ms / 60_000) }));

/** The call going on in a conversation, from its messages: the last call message not ended. */
export function callIn(server: ChatServer, chat: string): CallState | null {
  const messages = server.messages[chat] ?? [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const call = messages[i]!.call;
    if (call) return call.endedAt === null ? call : null;
  }
  return null;
}

/** Whether a call still rings, no one having answered: "Calling…". */
export const isRinging = (call: CallState) => call.endedAt === null && call.answeredAt === null && call.rung.length > 0;

/**
 * Over a conversation: a direct message's voice and video call, a room's Start call, which starts
 * with the microphone only (design/calls.md 2.1); while one goes on there, Join and how many are in it.
 */
export function CallButtons({ server, chat }: { server: ChatServer; chat: ChatInfo }) {
  useCalls();
  const going = callIn(server, chat.id);
  if (going)
    return (
      <button type="button" className="vc-join" onClick={() => joinCall(server.url, chat.id, going.id, false)}>
        <Icon name="phone" />
        {t('call.join')}
        {going.in.length > 0 && <small>{going.in.length}</small>}
      </button>
    );
  // A public room read without being in it: its call is joined, not started (design/calls.md 2.3).
  if (chat.kind !== 'direct')
    return chat.joined ? (
      <button type="button" className="vc-start" onClick={() => startCall(server.url, chat.id, false)}>
        <Icon name="phone" />
        {t('call.start')}
      </button>
    ) : null;
  return (
    <>
      <button type="button" className="ib" title={t('call.startVoice')} aria-label={t('call.startVoice')} onClick={() => startCall(server.url, chat.id, false)}>
        <Icon name="phone" />
      </button>
      <button type="button" className="ib" title={t('call.startVideo')} aria-label={t('call.startVideo')} onClick={() => startCall(server.url, chat.id, true)}>
        <Icon name="video" />
      </button>
      <span className="vc-sep" />
    </>
  );
}

/**
 * A call's one message: Calling… while it rings, Join and its clock while it goes on, how long it
 * lasted once over, Missed call in red for whoever it rang, Nobody joined for a room's call no one came into.
 * A meeting's session: Meeting in progress, then "Meeting · 32 min" and how many came (design/calls.md 3.7).
 */
export function CallCard({ url, call, me, nameOf }: { url: string; call: CallState; me: string; nameOf: (id: string) => string }) {
  const live = call.endedAt === null;
  const now = useNow(live);
  const ringing = isRinging(call);
  const missed = !live && call.answeredAt === null && call.rung.length > 0;
  const nobody = !live && !missed && call.joined.length <= 1;
  if (call.meeting) return <MeetingCard url={url} call={call} me={me} nameOf={nameOf} now={now} />;
  const kind = live ? 'live' : missed ? 'missed' : nobody ? 'none' : 'ended';
  const title = ringing ? t('call.calling') : live ? t('call.inProgress') : missed ? t(call.video ? 'call.missedVideo' : 'call.missed') : nobody ? t('call.ended') : t('call.lasted', { time: lasted(call.endedAt! - (call.answeredAt ?? call.startedAt)) });
  const sub = live ? clockOf(now - (call.answeredAt ?? call.startedAt)) : nobody ? t('call.nobody') : t(call.video ? 'call.videoCall' : 'call.voiceCall');
  const faces = live ? call.in : missed || nobody ? [] : call.joined;
  // Join: in a call going on one is not in; whoever started a call that still rings waits for the others.
  const join = live && !call.in.includes(me) && !(ringing && call.by === me);
  return (
    <div className={`vc-cm ${kind}${missed && call.rung.includes(me) ? ' mine' : ''}`}>
      <span className="ic">
        <Icon name={call.video ? 'video' : 'phone'} />
      </span>
      <span className="tx">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      {faces.length > 0 && (
        <span className="ch-faces">
          {faces.slice(0, 4).map((id) => (
            <Face key={id} id={id} name={nameOf(id)} size="sm" />
          ))}
        </span>
      )}
      {join && (
        <button type="button" className="vc-join" onClick={() => joinCall(url, call.chat, call.id, false)}>
          <Icon name="phone" />
          {t('call.join')}
        </button>
      )}
    </div>
  );
}

function MeetingCard({ url, call, me, nameOf, now }: { url: string; call: CallState; me: string; nameOf: (id: string) => string; now: number }) {
  const live = call.endedAt === null;
  const faces = live ? call.in : call.joined;
  return (
    <div className={`vc-cm ${live ? 'live' : 'ended'}`}>
      <span className="ic">
        <Icon name="video" />
      </span>
      <span className="tx">
        <b>{live ? t('meet.inProgress') : t('meet.lasted', { time: lasted(call.endedAt! - call.startedAt) })}</b>
        <small>{live ? clockOf(now - call.startedAt) : t('count.people', { count: call.joined.length })}</small>
      </span>
      {faces.length > 0 && (
        <span className="ch-faces">
          {faces.slice(0, 4).map((id) => (
            <Face key={id} id={id} name={nameOf(id)} size="sm" />
          ))}
        </span>
      )}
      {live && !call.in.includes(me) && (
        <button type="button" className="vc-join" onClick={() => joinCall(url, call.chat, call.id, true)}>
          <Icon name="video" />
          {t('call.join')}
        </button>
      )}
    </div>
  );
}
