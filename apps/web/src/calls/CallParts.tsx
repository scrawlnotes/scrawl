import type { CallState, ChatInfo } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { Face } from '../ChatFaces';
import type { ChatServer } from '../chatStore';
import { Icon } from '../Icon';
import { backToCall, callIn, isRinging, joinCall, startCall, useCallsPick } from './callStore';
import { clockOf, useNow } from './stage';

export { callIn, clockOf, isRinging, useNow };

// What Chat shows of calls (design/calls.md 2.1, 2.6): the buttons over a direct message, and a
// call's one message in its conversation, kept as the call is.

/** How long a call that ended lasted, in words: 24 min, 40 sec. */
export const lasted = (ms: number) => (ms < 60_000 ? t('call.seconds', { count: Math.max(1, Math.round(ms / 1000)) }) : t('call.minutes', { count: Math.round(ms / 60_000) }));

/**
 * Over a conversation: a direct message's voice and video call, a room's Start call, which starts
 * with the microphone only (design/calls.md 2.1); while one goes on there, Join and how many are in it.
 * On a phone's bar, icons: a room's call is its phone (design/calls.md 5.2).
 */
export function CallButtons({ server, chat, phone = false }: { server: ChatServer; chat: ChatInfo; phone?: boolean }) {
  useCallsPick((calls) => calls.current?.id);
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
  if (chat.kind !== 'direct' && phone)
    return chat.joined ? (
      <button type="button" className="mb-ib" title={t('call.start')} aria-label={t('call.start')} onClick={() => startCall(server.url, chat.id, false)}>
        <Icon name="phone" />
      </button>
    ) : null;
  if (chat.kind !== 'direct')
    return chat.joined ? (
      <button type="button" className="vc-start" onClick={() => startCall(server.url, chat.id, false)}>
        <Icon name="phone" />
        {t('call.start')}
      </button>
    ) : null;
  if (phone)
    return (
      <>
        <button type="button" className="mb-ib" title={t('call.startVoice')} aria-label={t('call.startVoice')} onClick={() => startCall(server.url, chat.id, false)}>
          <Icon name="phone" />
        </button>
        <button type="button" className="mb-ib" title={t('call.startVideo')} aria-label={t('call.startVideo')} onClick={() => startCall(server.url, chat.id, true)}>
          <Icon name="video" />
        </button>
      </>
    );
  return (
    <>
      <button type="button" className="vc-start" title={t('call.startVoice')} aria-label={t('call.startVoice')} onClick={() => startCall(server.url, chat.id, false)}>
        <Icon name="phone" />
        {t('call.call')}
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
 * lasted once over, Missed call in red with Call back for whoever it rang, Nobody joined for a room's call no one came into.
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
  // The call this device is in: a tap goes back to it.
  const back = useCallsPick((calls) => live && calls.current?.id === call.id && calls.current.state !== 'ended');
  return (
    <div
      className={`vc-cm ${kind}${missed && call.rung.includes(me) ? ' mine' : ''}${back ? ' back' : ''}`}
      {...(back && { role: 'button', tabIndex: 0, 'aria-label': t('call.back'), onClick: backToCall, onKeyDown: (event: React.KeyboardEvent) => (event.key === 'Enter' || event.key === ' ') && backToCall() })}
    >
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
      {missed && call.rung.includes(me) && (
        <button type="button" className="st-btn" onClick={() => startCall(url, call.chat, call.video)}>
          <Icon name="phone" />
          {t('calls.callBack')}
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
