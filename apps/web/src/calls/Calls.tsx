import { addDays, type ChatPerson, dayIn, fold } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Face } from '../ChatFaces';
import { useChat } from '../chatStore';
import { isPhone } from '../device';
import { Dialog, type MenuItem } from '../dialogs';
import { Icon } from '../Icon';
import { has, MAX_GROUP, PickRow, ToLine } from '../PhoneChatNew';
import { useGround } from '../rightClick';
import { Sheet } from '../sheets';
import { dateWords } from '../TaskComposer';
import { dueLabel } from '../Tasks';
import { lasted } from './CallParts';
import { type Past, useCallHistory } from './callHistory';
import { type Coming, comingUp, type Going, goingOn, isSoon, type Mate, matesOf } from './callList';
import { backToCall, callPeople, joinCall, joinMeeting, startCall, useCallsPick } from './callStore';
import { clockAt, copyLink, LinkDialog, make, NewMeeting, ScheduleDialog, startNow, subOf } from './Meetings';
import { joinMeeting as joinMeetingCall, type Meeting, openMeeting, useMeetings, useMeetingsSnapshot } from './meetingStore';
import { useNow } from './stage';

// Calls (design/calls.md 18): the people to call at one click, then one list of calls and meetings,
// each saying what it is: those going on now, those to come, and those over, by day. On a computer
// it is a tab from the sidebar; on a phone a place in the tab bar.

/** How many meetings to come show before Show N more; how many people have a card, by the width. */
const COMING = 3;
const COMING_PHONE = 2;
const CARDS = 7;
const CARDS_NARROW = 5;
const NARROW = 720;
/** How often what is said of now is worked out again. */
const TICK_MS = 15_000;

type OpenChat = (url: string, chat: string) => void;

/** Comes into what goes on, its meeting's or its conversation's call. */
const joinGoing = (each: Going) => (each.meeting ? joinMeeting(each.url, { id: each.meeting, chat: each.chat, name: each.name }) : joinCall(each.url, each.chat, each.call.id, false));

const typeWord = (kind: 'meeting' | 'video' | 'call') => t(kind === 'meeting' ? 'meet.meeting' : kind === 'video' ? 'call.videoCall' : 'call.call');

/** What goes before a row: a person's face, or a room's or a meeting's mark. */
function Lead({ kind, person }: { kind: Going['kind']; person?: ChatPerson }) {
  if (person) return <Face id={person.id} name={person.name} size="md" />;
  return <span className="ld">{kind === 'room' ? '#' : <Icon name={kind === 'meeting' ? 'video' : kind === 'private' ? 'lock' : 'people'} />}</span>;
}

/** A row of the one list: when, who or what, its type in a word, who was in it, and what can be done; a phone's says the type under the name. */
function CallRow({ phone, when, now = false, lead, name, arrow, sub, type, faces = [], missed = false, onOpen, children }: {
  phone: boolean;
  when: string;
  now?: boolean;
  lead: ReactNode;
  name: string;
  arrow?: 'in' | 'out';
  sub: ReactNode;
  type: string;
  faces?: ChatPerson[];
  missed?: boolean;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <div className={`cl-r${missed ? ' missed' : ''}`} onClick={onOpen}>
      {!phone && <span className={now ? 't now' : 't'}>{when}</span>}
      {lead}
      <button type="button" className="tx" onClick={(event) => (event.stopPropagation(), onOpen())}>
        <b>{name}</b>
        <small>
          {arrow && <Icon name={arrow === 'in' ? 'callIn' : 'callOut'} />}
          {sub}
        </small>
      </button>
      {phone ? (
        <span className="t">{when}</span>
      ) : (
        <>
          <span className="ty">{type}</span>
          <span className="ch-faces">
            {faces.slice(0, 5).map((person) => (
              <Face key={person.id} id={person.id} name={person.name} size="sm" />
            ))}
          </span>
        </>
      )}
      <span className="ac" onClick={(event) => event.stopPropagation()}>
        {children}
      </span>
    </div>
  );
}

function GoingRow({ each, phone, onOpenChat }: { each: Going; phone: boolean; onOpenChat: OpenChat }) {
  const here = useCallsPick((calls) => calls.current?.id === each.call.id && calls.current.state !== 'ended');
  const type = typeWord(each.kind === 'meeting' ? 'meeting' : each.call.video ? 'video' : 'call');
  const since = t('meet.since', { time: clockAt(each.call.startedAt) });
  return (
    <CallRow
      phone={phone}
      now
      when={phone ? '' : since}
      lead={<Lead kind={each.kind} />}
      name={each.name}
      sub={phone ? `${type} · ${since}` : each.sub}
      type={type}
      faces={each.people}
      onOpen={() => (each.meeting ? openMeeting(each.url, each.meeting) : onOpenChat(each.url, each.chat))}
    >
      {here ? (
        <button type="button" className="st-btn" onClick={backToCall}>
          {t('call.back')}
        </button>
      ) : (
        <button type="button" className="vc-join" aria-label={t('calls.joinName', { name: each.name })} onClick={() => joinGoing(each)}>
          {!phone && <Icon name={each.kind === 'meeting' ? 'video' : 'phone'} />}
          {t('call.join')}
          {each.call.in.length > 0 && <small>{each.call.in.length}</small>}
        </button>
      )}
    </CallRow>
  );
}

function ComingRow({ meeting, at, phone, soon, today, say }: Coming & { phone: boolean; /** It is about to start: Join is on it. */ soon: boolean; today: string; say: (text: string) => void }) {
  const type = typeWord('meeting');
  const when = at === null ? '' : `${dueLabel(dayIn(new Date(at)), today)} ${clockAt(at)}`;
  return (
    <CallRow phone={phone} when={phone ? '' : when} lead={<Lead kind="meeting" />} name={meeting.name} sub={phone ? `${type} · ${when || t('meet.forLater')}` : subOf(meeting)} type={type} faces={meeting.people} onOpen={() => openMeeting(meeting.url, meeting.id)}>
      {soon ? (
        <button type="button" className="vc-join" aria-label={t('calls.joinName', { name: meeting.name })} onClick={() => joinMeetingCall(meeting)}>
          {!phone && <Icon name="video" />}
          {t('call.join')}
        </button>
      ) : (
        !phone && (
          <button type="button" className="st-btn copy" onClick={() => void copyLink(meeting, say)}>
            <Icon name="link" />
            {t('meet.copyLink')}
          </button>
        )
      )}
    </CallRow>
  );
}

function PastRow({ past, me, phone, onOpenChat }: { past: Past; me: string; phone: boolean; onOpenChat: OpenChat }) {
  const { call, url } = past;
  const chat = useChat().servers.find((server) => server.url === url)?.chats.find((each) => each.id === call.chat);
  const them = past.people.filter((person) => person.id !== me);
  const video = call.video && !call.meeting;
  const kind = call.meeting ? 'meeting' : past.direct ? 'direct' : chat?.kind === 'private' ? 'private' : 'room';
  const type = typeWord(call.meeting ? 'meeting' : video ? 'video' : 'call');
  const missed = past.direct && call.rung.includes(me) && !call.joined.includes(me);
  const time = lasted(call.endedAt! - (call.meeting ? call.startedAt : (call.answeredAt ?? call.startedAt)));
  const held = past.direct ? (call.answeredAt === null ? t('call.noAnswer') : time) : call.joined.length < 2 && !call.meeting ? t('call.nobody') : `${time} · ${t('count.people', { count: call.joined.length })}`;
  const name = past.name || them.map((person) => person.name).join(', ') || t('card.someone');
  const open = () => (call.meeting && !past.deleted ? openMeeting(url, call.meeting) : onOpenChat(url, call.chat));
  const again = () => startCall(url, call.chat, video);
  return (
    <CallRow
      phone={phone}
      when={clockAt(call.startedAt)}
      lead={<Lead kind={kind} person={past.direct && them.length === 1 ? them[0] : undefined} />}
      name={name}
      arrow={past.direct ? (call.by === me ? 'out' : 'in') : undefined}
      sub={phone ? (missed ? t(video ? 'call.missedVideo' : 'call.missed') : `${type} · ${held}`) : missed ? t('calls.missed') : held}
      type={type}
      faces={past.direct ? [] : past.people.filter((person) => call.joined.includes(person.id))}
      missed={missed}
      onOpen={open}
    >
      {past.direct ? (
        missed && !phone ? (
          <button type="button" className="st-btn" onClick={again}>
            {t('calls.callBack')}
          </button>
        ) : (
          <button type="button" className="ib" title={t(video ? 'calls.videoName' : 'calls.callName', { name })} aria-label={t(video ? 'calls.videoName' : 'calls.callName', { name })} onClick={again}>
            <Icon name={video ? 'video' : 'phone'} />
          </button>
        )
      ) : (
        <button type="button" className="ib" title={t('meet.openChat')} aria-label={t('meet.openChat')} onClick={() => onOpenChat(url, call.chat)}>
          <Icon name="chat" />
        </button>
      )}
    </CallRow>
  );
}

/** Rings someone at one click; said when the server could not be reached. */
const ring = (person: Mate, video: boolean, say: (text: string) => void) => void callPeople(person.url, [person.id], video).then((done) => done || say(t('call.notReached')));

/** Calls, the whole screen (design/calls.md 18). */
export function CallsView({ phone = false, say, sheet, onOpenChat, onInvite, onStatus }: {
  phone?: boolean;
  say: (text: string) => void;
  sheet?: (items: MenuItem[]) => void;
  onOpenChat: OpenChat;
  /** Settings › Spaces, where people are invited. */
  onInvite: () => void;
  /** What the status bar says; a phone has none. */
  onStatus?: (parts: string[] | null) => void;
}) {
  const meetings = useMeetings();
  const { servers } = useChat();
  const history = useCallHistory();
  const now = useNow(true, TICK_MS);
  const [calling, setCalling] = useState(false);
  const [later, setLater] = useState<Meeting | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [all, setAll] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const screen = useRef<HTMLElement>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setNarrow(entry!.contentRect.width < NARROW));
    watch.observe(screen.current!);
    return () => watch.disconnect();
  }, []);
  const people = matesOf(servers).filter((person) => person.calls);
  const ground = useGround(() => [
    ...(people.length ? [{ label: t('calls.new'), icon: 'phone' as const, run: () => setCalling(true) }] : []),
    { label: t('meet.startNow'), icon: 'video', run: () => void make(say, startNow(say)) },
    { label: t('meet.schedule'), icon: 'calendar', run: () => setScheduling(true) },
  ]);
  const today = dayIn(new Date(now));
  const going = goingOn(servers, meetings, now);
  const coming = comingUp(servers, meetings, going, now);
  const few = phone ? COMING_PHONE : COMING;
  // One more than fits shows itself rather than a line saying so.
  const shown = all || coming.length <= few + 1 ? coming : coming.slice(0, few);
  const days = [...new Set(history.calls.map((each) => dayIn(new Date(each.call.startedAt))))];
  const dayName = (day: string) => (day === today ? t('calls.earlierToday') : day === addDays(today, -1) ? t('day.yesterday') : dateWords(day, today));
  const meOf = (url: string) => servers.find((server) => server.url === url)?.me ?? '';
  const none = going.length + coming.length + history.calls.length === 0;
  const alone = people.length === 0 && none;
  const next = coming[0];
  const status = going.length ? t('calls.goingOn', { count: going.length }) : next?.at ? t('calls.next', { name: next.meeting.name, when: `${dueLabel(dayIn(new Date(next.at)), today).toLowerCase()} ${clockAt(next.at)}` }) : t('calls.title');
  useEffect(() => {
    onStatus?.([status]);
    return () => onStatus?.(null);
  }, [status, onStatus]);
  const fit = narrow ? CARDS_NARROW : CARDS;
  // On a phone the cards scroll sideways, all of them there.
  const cards = phone || people.length <= fit ? people : people.slice(0, fit - 1);
  const newCall = (
    <button type="button" className="cl-new" onClick={() => setCalling(true)}>
      <Icon name="phone" />
      {t('calls.new')}
    </button>
  );
  const newMeeting = <NewMeeting say={say} sheet={sheet} onLater={setLater} onSchedule={() => setScheduling(true)} />;
  const sec = phone ? 'mb-sec' : 'sec';
  return (
    <section ref={screen} className={`calls-view${phone ? ' phone' : ''}${narrow ? ' narrow' : ''}`} onContextMenu={ground}>
      {phone ? (
        !alone && (
          <div className="cl-news">
            {people.length > 0 && newCall}
            {newMeeting}
          </div>
        )
      ) : (
        <div className="th">
          <b>{t('calls.title')}</b>
          {!alone && (
            <span className="cl-news">
              {people.length > 0 && newCall}
              {newMeeting}
            </span>
          )}
        </div>
      )}
      {alone ? (
        <div className="cl-empty">
          <span className="ic">
            <Icon name="phone" />
          </span>
          <b>{t('calls.noOne')}</b>
          <p>{t('calls.noOneAbout')}</p>
          <div className="bs">
            <button type="button" className="cl-new" onClick={onInvite}>
              {t('chat.invitePeopleDots')}
            </button>
            {newMeeting}
          </div>
        </div>
      ) : (
        <>
          {people.length > 0 && (
            <div className="cl-ppl">
              {cards.map((person) => (
                <div key={person.id} className="cl-p">
                  <Face id={person.id} name={person.name} size="lg" online={person.online} />
                  <b title={person.name}>{person.name}</b>
                  <span className="bs">
                    <button type="button" title={t('calls.callName', { name: person.name })} aria-label={t('calls.callName', { name: person.name })} onClick={() => ring(person, false, say)}>
                      <Icon name="phone" />
                    </button>
                    <button type="button" title={t('calls.videoName', { name: person.name })} aria-label={t('calls.videoName', { name: person.name })} onClick={() => ring(person, true, say)}>
                      <Icon name="video" />
                    </button>
                  </span>
                </div>
              ))}
              {cards.length < people.length && (
                <button type="button" className="cl-p more" onClick={() => setCalling(true)}>
                  <Icon name="people" />
                  <b>{t('calls.morePeople', { count: people.length - cards.length })}</b>
                </button>
              )}
            </div>
          )}
          <div className="cl-list">
            {going.length > 0 && <div className={sec}>{t('calls.now')}</div>}
            {going.map((each) => (
              <GoingRow key={each.call.id} each={each} phone={phone} onOpenChat={onOpenChat} />
            ))}
            {coming.length > 0 && <div className={sec}>{t('calls.upcoming')}</div>}
            {shown.map((each) => (
              <ComingRow key={`${each.meeting.url} ${each.meeting.id}`} {...each} phone={phone} soon={isSoon(each, now)} today={today} say={say} />
            ))}
            {shown.length < coming.length && (
              <button type="button" className="cl-more" onClick={() => setAll(true)}>
                {t('calls.showMore', { count: coming.length - shown.length })}
              </button>
            )}
            {days.map((day) => [
              <div key={day} className={sec}>
                {dayName(day)}
              </div>,
              ...history.calls.filter((each) => dayIn(new Date(each.call.startedAt)) === day).map((each) => <PastRow key={each.call.id} past={each} me={meOf(each.url)} phone={phone} onOpenChat={onOpenChat} />),
            ])}
            {history.more && (
              <button type="button" className="cl-more" onClick={history.older}>
                {t('calls.older')}
              </button>
            )}
            {history.failed ? <p className="cl-say">{t('calls.notRead')}</p> : none && <p className="cl-say">{t('calls.none')}</p>}
          </div>
        </>
      )}
      {calling && <NewCall people={people} say={say} onClose={() => setCalling(false)} />}
      {later && <LinkDialog meeting={later} onClose={() => setLater(null)} />}
      {scheduling && <ScheduleDialog meeting={null} say={say} onClose={() => setScheduling(false)} />}
    </section>
  );
}

/**
 * New call: one person or several, picked from the list or by name, then Call or Video call; the
 * direct message between them, the one there is or a new one, starts it (design/calls.md 18).
 */
function NewCall({ people, say, onClose }: { people: Mate[]; say: (text: string) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const chosen = picked.flatMap((id) => people.find((person) => person.id === id) ?? []);
  const url = chosen[0]?.url;
  const words = fold(query.trim());
  // A call is of one server's people: with one picked, another server's are not offered.
  const offered = people.filter((person) => (!url || person.url === url) && has(person.name, words));
  const full = picked.length >= MAX_GROUP - 1;
  const pick = (id: string) => {
    if (!picked.includes(id) && full) return;
    setPicked(picked.includes(id) ? picked.filter((each) => each !== id) : [...picked, id]);
    setQuery('');
    field.current?.focus();
  };
  const call = (video: boolean) => {
    if (!url) return;
    onClose();
    void callPeople(url, picked, video).then((done) => done || say(t('call.notReached')));
  };
  const buttons = (video: boolean, className?: string) => (
    <button type="button" className={className} disabled={!picked.length} onClick={() => call(video)}>
      <Icon name={video ? 'video' : 'phone'} />
      {t(video ? 'call.videoCall' : 'call.call')}
    </button>
  );
  const nobody = <p className="cl-say">{t('calls.notFound')}</p>;
  if (isPhone())
    return (
      <Sheet label={t('calls.new')} className="chn cl-sheet" onClose={onClose}>
        <div className="mb-sh three">
          <button type="button" className="cancel" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          <b>{t('calls.new')}</b>
          <span />
        </div>
        <ToLine
          label={t('chat.toLabel')}
          chips={chosen.map((person) => ({ key: person.id, lead: <Face id={person.id} name={person.name} size="xs" />, name: person.name, remove: () => pick(person.id) }))}
          query={query}
          placeholder={t('calls.findPerson')}
          onQuery={setQuery}
          onRemoveLast={() => setPicked(picked.slice(0, -1))}
        />
        <div className="chn-list mb-scroll">
          {offered.map((person) => (
            <PickRow key={person.id} lead={<Face id={person.id} name={person.name} size="md" online={person.online} />} name={person.name} on={picked.includes(person.id)} disabled={full && !picked.includes(person.id)} onPick={() => pick(person.id)} />
          ))}
          {offered.length === 0 && nobody}
        </div>
        <div className="cl-news">
          {buttons(false, 'cl-new')}
          {buttons(true, 'cl-meet')}
        </div>
      </Sheet>
    );
  const onKey = (event: KeyboardEvent) => {
    const step = (by: number) => {
      const next = Math.max(0, Math.min(offered.length - 1, at + by));
      setAt(next);
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    };
    if (event.key === 'Backspace' && !query && picked.length) setPicked(picked.slice(0, -1));
    else if (event.key === 'ArrowDown') step(1);
    else if (event.key === 'ArrowUp') step(-1);
    else if (event.key === 'Enter' && offered[at]) pick(offered[at].id);
    else return;
    event.preventDefault();
  };
  const hint = picked.length === 0 ? '' : picked.length === 1 ? t('calls.ringsOne', { name: chosen[0]!.name }) : picked.length === 2 ? t('calls.ringsBoth') : t('calls.ringsAll', { count: picked.length });
  return (
    <Dialog label={t('calls.new')} className="vc-dlg sm" onClose={onClose}>
      <h2>{t('calls.new')}</h2>
      <div className="ch-ppl" onMouseDown={(event) => event.target === event.currentTarget && (event.preventDefault(), field.current?.focus())}>
        {chosen.map((person) => (
          <span key={person.id} className="pc">
            <Face id={person.id} name={person.name} size="xs" />
            {person.name}
            <button type="button" className="x" aria-label={t('chat.removePerson', { name: person.name })} onClick={() => pick(person.id)}>
              <Icon name="close" />
            </button>
          </span>
        ))}
        <input
          ref={field}
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="cl-people"
          aria-label={t('calls.findPerson')}
          placeholder={chosen.length ? '' : t('calls.findPerson')}
          value={query}
          onChange={(event) => (setQuery(event.target.value), setAt(0))}
          onKeyDown={onKey}
        />
      </div>
      <div ref={list} id="cl-people" className="cl-people" role="listbox" aria-multiselectable aria-label={t('call.people')}>
        {offered.map((person, i) => {
          const on = picked.includes(person.id);
          return (
            <button key={person.id} type="button" role="option" aria-selected={on} tabIndex={-1} className={i === at ? 'r hot' : 'r'} disabled={full && !on} onMouseMove={() => i !== at && setAt(i)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(person.id)}>
              <Face id={person.id} name={person.name} size="md" online={person.online} />
              <span>{person.name}</span>
              {person.online && <small>{t('chat.active')}</small>}
              <span className={on ? 'ck on' : 'ck'}>{on && <Icon name="check" />}</span>
            </button>
          );
        })}
        {offered.length === 0 && nobody}
      </div>
      <div className="dialog-actions">
        <span className="note">{hint}</span>
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        {buttons(true)}
        {buttons(false, 'primary')}
      </div>
    </Dialog>
  );
}

// ---------- what goes on, everywhere ----------

/** What can be come into from anywhere: the calls going on, but a muted conversation's, and a meeting about to start. */
function useLive() {
  const { servers } = useChat();
  const { meetings } = useMeetingsSnapshot();
  const here = useCallsPick((calls) => (calls.current && calls.current.state !== 'ended' ? calls.current.id : null));
  const now = useNow(true, TICK_MS);
  const going = goingOn(servers, meetings, now);
  const live = going
    .filter((each) => !each.muted)
    .map((each) => ({
      key: each.call.id,
      icon: each.kind === 'meeting' ? ('video' as const) : ('phone' as const),
      name: each.kind === 'room' ? `#${each.name}` : each.name,
      // No one counted while whoever started it is still connecting.
      words: each.call.in.length ? t('calls.inIt', { count: each.call.in.length }) : t('calls.startsNow'),
      line: each.call.in.length ? t('call.inTheCall', { count: each.call.in.length }) : t('calls.starting'),
      meeting: each.kind === 'meeting',
      here: each.call.id === here,
      join: () => joinGoing(each),
    }));
  const soon = comingUp(servers, meetings, going, now)
    .filter((each) => isSoon(each, now))
    .map(({ meeting, at }) => {
      const minutes = Math.ceil((at! - now) / 60_000);
      return {
        key: meeting.id,
        icon: 'video' as const,
        name: meeting.name,
        words: minutes > 0 ? t('calls.inMinutes', { count: minutes }) : t('calls.startsNow'),
        line: minutes > 0 ? t('calls.startsIn', { count: minutes }) : t('calls.starting'),
        meeting: true,
        here: false,
        join: () => joinMeetingCall(meeting),
      };
    });
  return [...live, ...soon];
}

/** Under Calls in the sidebar: what goes on now and what is about to start, each with Join. */
export function LiveRows() {
  return useLive().map((each) => (
    <div key={each.key} className="cl-live">
      <Icon name={each.icon} />
      <span title={each.name}>{each.name}</span>
      <small>{each.words}</small>
      {each.here ? (
        <button type="button" className="vc-join" onClick={backToCall}>
          {t('call.back')}
        </button>
      ) : (
        <button type="button" className="vc-join" aria-label={t('calls.joinName', { name: each.name })} onClick={each.join}>
          {t('call.join')}
        </button>
      )}
    </div>
  ));
}

/** Over a phone's tab bar: the meeting or the call to come into, its Join; tapped elsewhere, Calls. The call this phone is in has its own strip. */
export function LiveStrip({ onShown, onCalls }: { /** Whether it shows, for what floats over the tab bar to go up over it. */ onShown: (on: boolean) => void; onCalls: () => void }) {
  const live = useLive().filter((each) => !each.here);
  // A meeting one is invited to before a room's call.
  const each = live.find((one) => one.meeting) ?? live[0];
  const on = !!each;
  useEffect(() => {
    onShown(on);
    return () => onShown(false);
  }, [on, onShown]);
  if (!each) return null;
  return (
    <div className="cl-strip" onClick={onCalls}>
      <Icon name={each.icon} />
      <button type="button" className="tx" onClick={(event) => (event.stopPropagation(), onCalls())}>
        <b>{each.name}</b>
        <small>{each.line}</small>
      </button>
      <button type="button" className="vc-join" aria-label={t('calls.joinName', { name: each.name })} onClick={(event) => (event.stopPropagation(), each.join())}>
        {t('call.join')}
      </button>
    </div>
  );
}
