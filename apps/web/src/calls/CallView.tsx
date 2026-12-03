import { t } from '@scrawlnotes/i18n';
import type { Track } from 'livekit-client';
import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type ChatLinks, Conversation } from '../Chat';
import { Face, namesOf, titleOf } from '../ChatFaces';
import { store as chats, useChat } from '../chatStore';
import type { MenuItem } from '../dialogs';
import { Icon, type IconName } from '../Icon';
import { writeClipboard } from '../Keys';
import { loadMeeting, meetingOf, useMeetingsSnapshot } from './meetingStore';
import { clockOf, isRinging, useNow } from './CallParts';
import {
  type CallPerson,
  canShareScreen,
  chooseDevice,
  declineCall,
  type DeviceKind,
  type InCall,
  joinCall,
  leaveCall,
  showCall,
  showCallChat,
  toggleCamera,
  toggleMic,
  toggleScreen,
  useCalls,
} from './callStore';

// The call on a computer (design/calls.md 2.4, 5.1; the mockup's calls): its own tab, dark in both
// themes as Meet's and Zoom's; a small window at the foot while another tab is in front; and a call
// coming in, a card over everything at the window's bottom right.

/** A camera's or a screen's picture, as LiveKit gives it. */
function TrackVideo({ track, mirror = false, fit = 'cover' }: { track: Track; mirror?: boolean; fit?: 'cover' | 'contain' }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <video ref={video} className={`vc-video ${fit}${mirror ? ' mirror' : ''}`} autoPlay playsInline muted />;
}

/** Someone in the call: their camera's picture, or their face while it is off; their name at the foot, the mic struck through when muted, green while they speak. */
function Tile({ person, className = '', named = true }: { person: CallPerson; className?: string; named?: boolean }) {
  return (
    <div className={`vc-tile${person.speaking ? ' speak' : ''}${className ? ` ${className}` : ''}`}>
      {person.camera ? (
        <TrackVideo track={person.camera} mirror={person.me} />
      ) : (
        <span className="vc-face">
          <Face id={person.identity} name={person.name} size="xl" />
        </span>
      )}
      {named && (
        <span className="vc-nm">
          {!person.mic && <Icon name="micOff" />}
          {person.me ? t('call.you') : person.name}
        </span>
      )}
    </div>
  );
}

/** What the call's middle shows: why it ended, joining, ringing, a screen shared with the faces under it, two people, or the grid. */
function Stage({ current, me }: { current: InCall; me: string }) {
  if (current.state === 'ended') return <p className="vc-say">{current.why}</p>;
  if (current.state === 'joining') return <p className="vc-say">{t('call.joining')}</p>;
  const others = current.people.filter((person) => !person.me);
  const mine = current.people.find((person) => person.me);
  if (current.call && isRinging(current.call) && current.call.by === me && !others.length) {
    const server = chats.read().servers.find((each) => each.url === current.url);
    const nameOf = server ? namesOf(server) : () => '';
    const rung = current.call.rung[0] ?? '';
    return (
      <div className="vc-ringing">
        <Face id={rung} name={nameOf(rung)} size="xl" />
        <b>{current.title}</b>
        <small>{t('call.calling')}</small>
      </div>
    );
  }
  if (current.screen)
    return (
      <div className="vc-share">
        <div className="vc-shot">
          <TrackVideo track={current.screen.track} fit="contain" />
          <span className="vc-nm">{current.screen.identity === mine?.identity ? t('call.sharing') : t('call.screenOf', { name: current.screen.name })}</span>
        </div>
        <div className="vc-row">
          {current.people.map((person) => (
            <Tile key={person.identity} person={person} />
          ))}
        </div>
      </div>
    );
  if (others.length === 1 && mine)
    return (
      <div className="vc-one">
        <Tile person={others[0]!} />
        <Tile person={mine} className="pip" />
      </div>
    );
  // Up to 20 (design/calls.md 2.8): as many columns as keep the tiles large, as many rows as fit the stage.
  const count = current.people.length;
  const columns = count <= 3 ? Math.max(count, 1) : count === 4 ? 2 : count <= 9 ? 3 : count <= 16 ? 4 : 5;
  return (
    <div className="vc-grid" style={{ '--cols': columns, '--rows': Math.max(1, Math.ceil(count / columns)) } as CSSProperties}>
      {current.people.map((person) => (
        <Tile key={person.identity} person={person} />
      ))}
    </div>
  );
}

/** A button of the call's bar: its icon, ⌃ where it has devices to choose, its name under it. */
function BarButton({ icon, label, onClick, className = '', count = 0, more, open = false, children }: {
  icon: IconName;
  label: string;
  onClick: () => void;
  className?: string;
  count?: number;
  /** The devices of a microphone or a camera. */
  more?: () => void;
  open?: boolean;
  children?: ReactNode;
}) {
  return (
    <span className={`vc-b${className ? ` ${className}` : ''}${open ? ' open' : ''}`}>
      <span className="rw">
        <button type="button" className="bx" aria-label={label} onClick={onClick}>
          <Icon name={icon} />
          {count > 0 && <em>{count}</em>}
        </button>
        {more && (
          <button type="button" className="dd" aria-label={t('call.devices')} aria-expanded={open} onClick={more}>
            <Icon name="chevron" />
          </button>
        )}
      </span>
      <small>{label}</small>
      {children}
    </span>
  );
}

/** Mute's ⌃: the microphones and the speakers; Camera's: the cameras. The one in use ticked. */
function Devices({ current, kinds }: { current: InCall; kinds: { kind: DeviceKind; label: string }[] }) {
  return (
    <div className="vc-pop" role="menu">
      {kinds
        .filter(({ kind }) => current.devices[kind].length > 0)
        .map(({ kind, label }, i) => (
          <div key={kind}>
            {i > 0 && <div className="sep" />}
            <div className="cap">{label}</div>
            {current.devices[kind].map((device) => (
              <button type="button" role="menuitemradio" aria-checked={current.chosen[kind] === device.deviceId} key={device.deviceId} className="r" onClick={() => chooseDevice(kind, device.deviceId)}>
                <span className="tk">{current.chosen[kind] === device.deviceId && <Icon name="check" />}</span>
                <span className="nm">{device.label || t('call.deviceDefault')}</span>
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}

/** People: who is in the call, a struck mic where it is off. */
function People({ current }: { current: InCall }) {
  return (
    <div className="vc-pop">
      <div className="cap">{t('call.inTheCall', { count: current.people.length })}</div>
      {current.people.map((person) => (
        <div key={person.identity} className="r">
          <Face id={person.identity} name={person.name} size="md" />
          <span className="nm">
            {person.name}
            {person.me && <small> {t('call.youMark')}</small>}
          </span>
          {!person.mic && <Icon name="micOff" />}
        </div>
      ))}
    </div>
  );
}

/** A meeting's Copy link, at the top of its call (design/calls.md 3.5). */
function CopyMeetingLink({ url, id }: { url: string; id: string }) {
  useMeetingsSnapshot();
  const [copied, setCopied] = useState(false);
  const meeting = meetingOf(url, id);
  useEffect(() => {
    if (!meeting) void loadMeeting(url, id);
  }, [url, id, !!meeting]);
  if (!meeting) return null;
  return (
    <button type="button" className="vc-link" onClick={() => void writeClipboard(meeting.link).then((done) => done && setCopied(true))}>
      <Icon name={copied ? 'check' : 'link'} />
      {copied ? t('meet.copied') : t('meet.copyLink')}
    </button>
  );
}

/** The call's tab: its name and clock at the top, who is in it, the bar of buttons at its foot, its chat on the right. */
export function CallView({ menu, links, onFollow }: { menu: (event: MouseEvent, items: MenuItem[]) => void; links: ChatLinks; onFollow: (href: string) => void }) {
  const { current } = useCalls();
  const snapshot = useChat();
  const [pop, setPop] = useState<'mic' | 'camera' | 'people' | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  // A meeting's clock runs from its start; a call's from its answer.
  const since = current?.call ? (current.call.meeting ? current.call.startedAt : (current.call.answeredAt ?? current.call.startedAt)) : null;
  const now = useNow(since !== null && current?.state === 'in');
  const url = current?.url;
  const chatId = current?.chat;

  // While the call is on screen its conversation tells nothing (design/calls.md 2.5).
  useEffect(() => {
    if (!url || !chatId) return;
    chats.setViewing({ url, chat: chatId });
    return () => chats.setViewing(null);
  }, [url, chatId]);

  // A window over the bar closes on a click elsewhere.
  useEffect(() => {
    if (!pop) return;
    const away = (event: PointerEvent) => !bar.current?.contains(event.target as Node) && setPop(null);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [pop]);

  if (!current) return null;
  const server = snapshot.servers.find((each) => each.url === current.url);
  const chat = server?.chats.find((each) => each.id === current.chat);
  const unread = !current.chatOpen && server ? (server.messages[current.chat] ?? []).filter((message) => message.seq > current.seenSeq && message.author !== server.me && !message.call).length : 0;
  const toggle = (which: 'mic' | 'camera' | 'people') => setPop(pop === which ? null : which);
  const live = current.state === 'in';
  return (
    <div className="vc-call">
      <div className="vc-stage">
        <div className="vc-top">
          <b>{current.title}</b>
          {since !== null && live && <span className="tm">{clockOf(now - since)}</span>}
          {current.meeting && <CopyMeetingLink url={current.url} id={current.meeting} />}
        </div>
        <div className="vc-mid">
          <Stage current={current} me={server?.me ?? ''} />
        </div>
        {current.sharing && live && (
          <div className="vc-sharing">
            <Icon name="screen" />
            {t('call.sharing')}
            <button type="button" onClick={toggleScreen}>
              {t('call.stopShare')}
            </button>
          </div>
        )}
        <div className="vc-bar" ref={bar} inert={!live}>
          <BarButton icon={current.mic ? 'mic' : 'micOff'} label={current.mic ? t('call.mute') : t('call.unmute')} className={current.mic ? '' : 'off'} onClick={toggleMic} more={() => toggle('mic')} open={pop === 'mic'}>
            {pop === 'mic' && (
              <Devices
                current={current}
                kinds={[
                  { kind: 'audioinput', label: t('call.microphone') },
                  { kind: 'audiooutput', label: t('call.speaker') },
                ]}
              />
            )}
          </BarButton>
          <BarButton icon={current.camera ? 'video' : 'videoOff'} label={t('call.camera')} onClick={toggleCamera} more={() => toggle('camera')} open={pop === 'camera'}>
            {pop === 'camera' && <Devices current={current} kinds={[{ kind: 'videoinput', label: t('call.cameras') }]} />}
          </BarButton>
          {canShareScreen() && <BarButton icon="screen" label={current.sharing ? t('call.stopShare') : t('call.share')} className={current.sharing ? 'on' : ''} onClick={toggleScreen} />}
          <BarButton icon="chat" label={t('call.chat')} className={current.chatOpen ? 'on' : ''} count={unread} onClick={() => showCallChat(!current.chatOpen)} />
          <BarButton icon="people" label={t('call.people')} className={pop === 'people' ? 'on' : ''} onClick={() => toggle('people')}>
            {pop === 'people' && <People current={current} />}
          </BarButton>
          <BarButton icon="hangUp" label={t('call.leave')} className="leave" onClick={leaveCall} />
        </div>
      </div>
      {current.chatOpen && server && chat && (
        <aside className="vc-side">
          <Conversation key={`${server.url} ${chat.id}`} server={server} chat={chat} menu={menu} links={links} target={null} onFollow={onFollow} onList={() => undefined} inCall={() => showCallChat(false)} />
        </aside>
      )}
    </div>
  );
}

/** The call while another tab is in front: who speaks, the name and clock, Mute, Camera and Leave; a click goes back to it. */
export function CallMini() {
  const { current } = useCalls();
  const since = current?.call ? (current.call.answeredAt ?? current.call.startedAt) : null;
  const now = useNow(!!current && current.state === 'in');
  if (!current || current.state === 'ended') return null;
  const others = current.people.filter((person) => !person.me);
  const shown = others.find((person) => person.speaking) ?? others.find((person) => person.camera) ?? others[0] ?? current.people[0];
  const stop = (run: () => void) => (event: MouseEvent) => {
    event.stopPropagation();
    run();
  };
  return (
    <div className="vc-mini" role="button" tabIndex={0} aria-label={t('call.back')} title={t('call.back')} onClick={showCall} onKeyDown={(event) => event.key === 'Enter' && showCall()}>
      {current.screen ? (
        <div className="vc-tile">
          <TrackVideo track={current.screen.track} fit="contain" />
        </div>
      ) : shown ? (
        <Tile person={shown} named={false} />
      ) : (
        <div className="vc-tile" />
      )}
      <div className="ft">
        <span className="t">
          <b>{current.title}</b>
          <small>{current.state === 'joining' ? t('call.joining') : since !== null ? clockOf(now - since) : ''}</small>
        </span>
        <button type="button" className={`vc-mb${current.mic ? '' : ' off'}`} aria-label={current.mic ? t('call.mute') : t('call.unmute')} title={current.mic ? t('call.mute') : t('call.unmute')} onClick={stop(toggleMic)}>
          <Icon name={current.mic ? 'mic' : 'micOff'} />
        </button>
        <button type="button" className="vc-mb" aria-label={t('call.camera')} title={t('call.camera')} onClick={stop(toggleCamera)}>
          <Icon name={current.camera ? 'video' : 'videoOff'} />
        </button>
        <button type="button" className="vc-mb end" aria-label={t('call.leave')} title={t('call.leave')} onClick={stop(leaveCall)}>
          <Icon name="hangUp" />
        </button>
      </div>
    </div>
  );
}

/** A call coming in: who, and Decline and Accept; a video call is taken with the camera or without it (design/calls.md 2.2). */
export function IncomingCall() {
  const { ring } = useCalls();
  const snapshot = useChat();
  if (!ring) return null;
  const server = snapshot.servers.find((each) => each.url === ring.url);
  const chat = server?.chats.find((each) => each.id === ring.chat);
  const name = server ? namesOf(server)(ring.from) : '';
  // In a group the conversation is said too.
  const group = server && chat && chat.members.length > 2 ? titleOf(chat, server.me) : null;
  const accept = (video: boolean) => joinCall(ring.url, ring.chat, ring.call, video);
  return (
    <div className="vc-ring" role="alertdialog" aria-label={`${name} · ${t(ring.video ? 'call.incomingVideo' : 'call.incoming')}`}>
      <div className="who">
        <Face id={ring.from} name={name} size="xl" />
        <span>
          <b>{name}</b>
          <small>
            {t(ring.video ? 'call.incomingVideo' : 'call.incoming')}
            {group && ` · ${group}`}
          </small>
        </span>
      </div>
      <div className={`btns${ring.video ? ' three' : ''}`}>
        <button type="button" className="b no" onClick={declineCall}>
          <i>
            <Icon name="hangUp" />
          </i>
          {t('call.decline')}
        </button>
        {ring.video ? (
          <>
            <button type="button" className="b ok" onClick={() => accept(false)}>
              <i>
                <Icon name="phone" />
              </i>
              {t('call.acceptAudio')}
            </button>
            <button type="button" className="b ok" onClick={() => accept(true)}>
              <i>
                <Icon name="video" />
              </i>
              {t('call.acceptVideo')}
            </button>
          </>
        ) : (
          <button type="button" className="b ok" onClick={() => accept(false)}>
            <i>
              <Icon name="phone" />
            </i>
            {t('call.accept')}
          </button>
        )}
      </div>
    </div>
  );
}
