import { t } from '@scrawlnotes/i18n';
import { type MouseEvent, useEffect, useMemo, useState } from 'react';
import { type ChatLinks, Conversation } from '../Chat';
import { Face, namesOf, titleOf } from '../ChatFaces';
import { store as chats, useChat } from '../chatStore';
import { onIos } from '../device';
import { isIosApp } from '../storage';
import type { MenuItem } from '../dialogs';
import { hueOf } from '../hue';
import { Icon } from '../Icon';
import { Sheet, useClosedByNotice } from '../sheets';
import { backToCall, declineCall, flipCamera, type InCall, joinCall, leaveCall, showCallChat, toggleCamera, toggleMic, useCalls } from './callStore';
import { Knock, People, ringingOf, unreadIn } from './CallView';
import { givePictures, tellPhone } from './phoneRoom';
import { clockOf, Stage, useNow } from './stage';

// The call on a phone (design/calls.md 5.2; the mockup's Telefon: arama and toplantı): a call
// coming in is the whole screen, Decline and Accept; the call is the whole screen too, dark, its
// buttons round in a bar at its foot and its chat a page over it; put away, a green strip at the top.

/** Said once on an iPhone: leaving Scrawl in a call turns its microphone off. */
const IOS_SAID = 'scrawl.callIosSaid';

const iosSaid = () => {
  try {
    return localStorage.getItem(IOS_SAID) !== null;
  } catch {
    return true;
  }
};

/** Since when the call's clock runs: a meeting's from its start, a call's from its answer. */
const sinceOf = (current: InCall) => (current.call ? (current.call.meeting ? current.call.startedAt : (current.call.answeredAt ?? current.call.startedAt)) : null);

export function PhoneCall({ menu, links, onFollow, onPorts }: { menu: (event: MouseEvent, items: MenuItem[]) => void; links: ChatLinks; onFollow: (href: string) => void; onPorts: () => void }) {
  const { ring, current, shown } = useCalls();
  const [down, setDown] = useState(false);
  const [said, setSaid] = useState(() => !onIos() || isIosApp || iosSaid());
  // Asked for (a call started or joined, the strip tapped): on screen.
  useEffect(() => setDown(false), [shown]);
  useClosedByNotice(() => setDown(true));
  // In the iPhone app the phone's own screen is over this page (ScrawlCalls.swift), and says when it is put away.
  const put = isIosApp ? !!current?.away : down;
  // What a link in the call's chat opens is a page under the call: the call is put away, its strip over that page.
  const over = useMemo<ChatLinks>(() => ({ ...links, open: (href) => (links.stateOf(href) === 'here' && setDown(true), links.open(href)) }), [links]);
  const gotIt = () => {
    try {
      localStorage.setItem(IOS_SAID, '1');
    } catch {
      // Said again next time.
    }
    setSaid(true);
  };
  return (
    <>
      {current &&
        (put ? (
          current.state !== 'ended' && (
            <>
              <CallStrip current={current} />
              <Knock current={current} onMini />
              {isIosApp && current.chatOpen && <CallChat current={current} menu={menu} links={links} onFollow={onFollow} />}
            </>
          )
        ) : (
          <CallPage current={current} menu={menu} links={over} onFollow={(href) => (setDown(true), onFollow(href))} onPorts={onPorts} onDown={() => setDown(true)} />
        ))}
      {isIosApp && current && <PhoneTold current={current} ringing={!!ring} />}
      {ring && <IncomingPage />}
      {current && !said && (
        <div className="vc-alert-back">
          <div className="vc-alert" role="alertdialog" aria-label={t('call.iosTitle')}>
            <b>{t('call.iosTitle')}</b>
            <p>{t('call.iosText')}</p>
            <button type="button" className="ok" onClick={gotIt}>
              {t('call.gotIt')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** The call put away: who and how long, at the top of every page; a tap brings it back. */
function CallStrip({ current }: { current: InCall }) {
  const since = sinceOf(current);
  const now = useNow(since !== null && current.state === 'in');
  return (
    <button type="button" className="vc-pstrip" aria-label={t('call.back')} onClick={backToCall}>
      <Icon name="phone" />
      {current.title} · {current.state === 'joining' ? t('call.joining') : since !== null ? clockOf(now - since) : ''}
    </button>
  );
}

/** A call coming in, the whole screen: who, and Decline and Accept; a video call is taken with the camera (design/calls.md 2.2). */
function IncomingPage() {
  const { ring } = useCalls();
  const snapshot = useChat();
  if (!ring) return null;
  const server = snapshot.servers.find((each) => each.url === ring.url);
  const chat = server?.chats.find((each) => each.id === ring.chat);
  const name = server ? namesOf(server)(ring.from) : '';
  // In a group the conversation is said too.
  const group = server && chat && chat.members.length > 2 ? titleOf(chat, server.me) : null;
  const kind = t(ring.video ? 'call.incomingVideo' : 'call.incoming');
  return (
    <div className={`vc-pring h${hueOf(ring.from)}`} role="alertdialog" aria-label={`${name} · ${kind}`}>
      <Face id={ring.from} name={name} size="xl" />
      <b>{name}</b>
      <small>
        {kind}
        {group && ` · ${group}`}
      </small>
      <div className="btns">
        <button type="button" className="b no" onClick={declineCall}>
          <i>
            <Icon name="hangUp" />
          </i>
          {t('call.decline')}
        </button>
        <button type="button" className="b ok" onClick={() => joinCall(ring.url, ring.chat, ring.call, ring.video)}>
          <i>
            <Icon name={ring.video ? 'video' : 'phone'} />
          </i>
          {t('call.accept')}
        </button>
      </div>
    </div>
  );
}

/** The call's chat, a page over it; back is the call. */
function CallChat({ current, menu, links, onFollow }: { current: InCall; menu: (event: MouseEvent, items: MenuItem[]) => void; links: ChatLinks; onFollow: (href: string) => void }) {
  const server = useChat().servers.find((each) => each.url === current.url);
  const chat = server?.chats.find((each) => each.id === current.chat);
  if (!server || !chat) return null;
  return (
    <div className="mb-page vc-pchat">
      <Conversation
        key={`${server.url} ${chat.id}`}
        server={server}
        chat={chat}
        menu={menu}
        links={links}
        target={null}
        onFollow={onFollow}
        onList={backToCall}
        phone={{ back: t('call.call'), onBack: backToCall, title: t('call.chat') }}
      />
    </div>
  );
}

/** What the iPhone's own call screen shows and only this page knows: the clock's start, the chat's count, who waits at the door, the pictures. */
function PhoneTold({ current, ringing }: { current: InCall; ringing: boolean }) {
  const server = useChat().servers.find((each) => each.url === current.url);
  const about = JSON.stringify({ call: current.id, since: sinceOf(current), unread: unreadIn(server, current), knocking: current.state === 'in' ? (current.call?.knocking ?? []) : [] });
  useEffect(() => tellPhone('about', JSON.parse(about)), [about]);
  const faces = [...new Set([...(current.call?.rung ?? []), ...current.people.map((person) => person.identity)])].join('\n');
  useEffect(() => givePictures(faces.split('\n').filter(Boolean)), [faces]);
  // Another call rings on this page: it is not left behind the one on screen.
  useEffect(() => {
    if (ringing) tellPhone('hide');
  }, [ringing]);
  return null;
}

/** The call, the whole screen: its name and clock at the top, People in a group's, the pictures, and the bar. */
function CallPage({ current, menu, links, onFollow, onPorts, onDown }: { current: InCall; menu: (event: MouseEvent, items: MenuItem[]) => void; links: ChatLinks; onFollow: (href: string) => void; onPorts: () => void; onDown: () => void }) {
  const snapshot = useChat();
  const [people, setPeople] = useState(false);
  const since = sinceOf(current);
  const live = current.state === 'in';
  const now = useNow(since !== null && live);

  // While the call is on screen its conversation tells nothing (design/calls.md 2.5); then what was on screen under it again.
  useEffect(() => {
    const before = chats.viewingNow();
    chats.setViewing({ url: current.url, chat: current.chat });
    return () => chats.setViewing(before);
  }, [current.url, current.chat]);

  const server = snapshot.servers.find((each) => each.url === current.url);
  const chat = server?.chats.find((each) => each.id === current.chat);
  const ringing = ringingOf(current, server?.me);
  const others = current.people.filter((person) => !person.me);
  // Two people: the other the whole screen, oneself in the corner, the top over them.
  const one = live && !ringing && !current.screen && others.length === 1 && current.people.length === 2;
  const group = current.meeting !== null || (chat ? chat.kind !== 'direct' || chat.members.length > 2 : current.people.length > 2);
  const unread = unreadIn(server, current);
  const mute = current.mic ? t('call.mute') : t('call.unmute');
  return (
    <div className={`vc-pcall${one ? ' one' : ''}`}>
      <div className="vc-ptop">
        <button type="button" className="mn" aria-label={t('call.hide')} title={t('call.hide')} onClick={onDown}>
          <Icon name="chevron" />
        </button>
        <span className="t">
          <b>{current.title}</b>
          <small>{live && !ringing && since !== null ? clockOf(now - since) : ''}</small>
        </span>
        {group ? (
          <button type="button" className="pp" aria-label={t('call.people')} title={t('call.people')} onClick={() => setPeople(true)}>
            <Icon name="people" />
            {current.people.length || ''}
          </button>
        ) : (
          <span className="vc-pgap" />
        )}
      </div>
      <div className="vc-pmid">{ringing ?? <Stage current={current} onPorts={onPorts} />}</div>
      {!people && <Knock current={current} />}
      <div className="vc-pbar" inert={current.state === 'ended'}>
        <button type="button" className={current.mic ? '' : 'off'} aria-label={mute} title={mute} onClick={toggleMic}>
          <Icon name={current.mic ? 'mic' : 'micOff'} />
        </button>
        {/* Seen only until the phone's own screen comes over it, and as the call ends: that one's output button has its place. */}
        {isIosApp && (
          <button type="button" aria-hidden="true" tabIndex={-1}>
            <Icon name="speaker" />
          </button>
        )}
        <button type="button" aria-label={t('call.camera')} title={t('call.camera')} onClick={toggleCamera}>
          <Icon name={current.camera ? 'video' : 'videoOff'} />
        </button>
        {!isIosApp && (
          <button type="button" aria-label={t('call.flip')} title={t('call.flip')} disabled={!current.camera} onClick={flipCamera}>
            <Icon name="flip" />
          </button>
        )}
        <button type="button" aria-label={t('call.chat')} title={t('call.chat')} onClick={() => showCallChat(true)}>
          <Icon name="chat" />
          {unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
        </button>
        <button type="button" className="end" aria-label={t('call.end')} title={t('call.end')} onClick={leaveCall}>
          <Icon name="hangUp" />
        </button>
      </div>
      {people && (
        <Sheet label={t('call.people')} className="vc-psheet" onClose={() => setPeople(false)}>
          <div className="mb-sh three">
            <span />
            <b>{t('call.people')}</b>
            <span />
          </div>
          <div className="mb-scroll">
            <People current={current} />
          </div>
        </Sheet>
      )}
      {current.chatOpen && <CallChat current={current} menu={menu} links={links} onFollow={onFollow} />}
    </div>
  );
}
