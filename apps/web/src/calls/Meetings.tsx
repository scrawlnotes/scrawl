import { addDays, dayIn, type MeetingInput, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { PeoplePicker, peopleOf } from '../ChatRooms';
import { Face, namesOf } from '../ChatFaces';
import { store as chats, useChat } from '../chatStore';
import { isPhone } from '../device';
import { ConfirmDialog, Dialog, type MenuItem } from '../dialogs';
import { Icon } from '../Icon';
import { useGround } from '../rightClick';
import { writeClipboard } from '../Keys';
import { dayHeading } from '../Upcoming';
import { dueLabel } from '../Tasks';
import { PickRow } from '../PhoneChatNew';
import { Sheet } from '../sheets';
import { saveFile } from '../storage';
import { useNow } from './CallParts';
import { changeMeeting, closeMeeting, createMeeting, deleteMeeting, joinMeeting, loadMeeting, type Meeting, meetingCall, meetingOf, meetingServer, nextOf, openMeeting, useMeetings, useMeetingsSnapshot } from './meetingStore';

const openMeetingWindow = (meeting: Meeting) => openMeeting(meeting.url, meeting.id);

// Meetings (design/calls.md 3): the list, Now, by day, then the links for no time; New meeting's
// three ways; Schedule…; the link for later; and a meeting's window, from the list, the calendar,
// Tasks or a notification.

const DURATIONS = [15, 30, 45, 60, 90, 120];
const pad = (n: number) => String(n).padStart(2, '0');
/** A time on this device's clock: 09:30. */
export const clockAt = (at: number) => {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const durationWords = (minutes: number) => (minutes < 60 ? t('call.minutes', { count: minutes }) : t('meet.hours', { count: minutes / 60 }));
const repeatWords = (repeat: Meeting['repeat']) => (repeat === 'weekdays' ? t('meet.weekdays') : repeat === 'weekly' ? t('meet.weekly') : t('meet.never'));
const nameIn = (meeting: Meeting, id: string) => meeting.people.find((person) => person.id === id)?.name ?? t('card.someone');

/** What a meeting is, under its name: how it repeats, or a link for later; a password; who made it. */
function subOf(meeting: Meeting): ReactNode {
  const words = [meeting.repeat ? repeatWords(meeting.repeat) : meeting.startsAt === null ? t('meet.forLater') : null, meeting.password && !meeting.repeat ? t('meet.password') : null, nameIn(meeting, meeting.by)].filter(Boolean).join(' · ');
  return (
    <>
      {meeting.password && <Icon name="lock" />}
      {words}
    </>
  );
}

/** A meeting's link to the clipboard, said in a toast. */
async function copyLink(meeting: Meeting, say: (text: string) => void) {
  if (await writeClipboard(meeting.link)) say(t('meet.linkCopied'));
}

/** Whatever making a meeting met, in words. */
const failedWords = (error: unknown, fallback: string) => (error instanceof ServerError && error.status === 410 ? t('meet.gone') : fallback);

/** New meeting, and its three ways: Start now, Get a link for later, Schedule… (design/calls.md 3.2). */
/** Starts a meeting now, its link copied. */
const startNow = (say: (text: string) => void) => (meeting: Meeting) => {
  joinMeeting(meeting);
  void copyLink(meeting, say);
};

/** Makes a meeting on the server that has them; where it cannot, says why. */
async function make(say: (text: string) => void, then: (meeting: Meeting) => void) {
  const url = meetingServer();
  if (!url) return;
  try {
    then(await createMeeting(url, { tz: zone() }));
  } catch (error) {
    say(failedWords(error, t('meet.notMade')));
  }
}

function NewMeeting({ phone, say, sheet, onLater, onSchedule }: { phone: boolean; say: (text: string) => void; sheet?: (items: MenuItem[]) => void; onLater: (meeting: Meeting) => void; onSchedule: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => !box.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const url = meetingServer();
  const made = async (then: (meeting: Meeting) => void) => {
    if (!url || busy) return;
    setOpen(false);
    setBusy(true);
    await make(say, then);
    setBusy(false);
  };
  const ways: { icon: 'video' | 'link' | 'calendar'; label: string; run: () => void }[] = [
    { icon: 'video', label: t('meet.startNow'), run: () => void made(startNow(say)) },
    { icon: 'link', label: t('meet.later'), run: () => void made(onLater) },
    { icon: 'calendar', label: t('meet.schedule'), run: () => (setOpen(false), onSchedule()) },
  ];
  return (
    <div className="vc-newbox" ref={box} onKeyDown={(event) => event.key === 'Escape' && open && (event.stopPropagation(), setOpen(false))}>
      {phone ? (
        <button type="button" className="mb-ib" aria-label={t('meet.new')} title={t('meet.new')} disabled={!url || busy} onClick={() => (sheet ? sheet(ways) : setOpen(!open))}>
          <Icon name="plus" />
        </button>
      ) : (
        <button type="button" className="vc-new" aria-expanded={open} aria-haspopup="menu" disabled={!url || busy} onClick={() => setOpen(!open)}>
          <Icon name="video" />
          {t('meet.new')}
          <span className="dd">
            <Icon name="chevron" />
          </span>
        </button>
      )}
      {open && (
        <div className="vc-menu" role="menu">
          {ways.map((way, i) => (
            <button key={way.label} type="button" role="menuitem" autoFocus={i === 0} onClick={way.run}>
              <Icon name={way.icon} />
              {way.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Meetings: those going on now, those coming by day, then the links for no time (design/calls.md 3.1). */
export function MeetingsView({ phone = false, say, sheet }: { phone?: boolean; say: (text: string) => void; sheet?: (items: MenuItem[]) => void }) {
  const meetings = useMeetings();
  useChat();
  const now = useNow(true);
  const [later, setLater] = useState<Meeting | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const today = dayIn(new Date(now));
  const ground = useGround(() => [
    { label: t('meet.startNow'), icon: 'video', run: () => void make(say, startNow(say)) },
    { label: t('meet.schedule'), icon: 'calendar', run: () => setScheduling(true) },
  ]);
  const live = meetings.flatMap((meeting) => {
    const call = meetingCall(meeting);
    return call ? [{ meeting, call }] : [];
  });
  const coming = meetings
    .filter((meeting) => !live.some((each) => each.meeting === meeting))
    .flatMap((meeting) => {
      const at = nextOf(meeting, now);
      return at === null ? [] : [{ meeting, at }];
    })
    .sort((a, b) => a.at - b.at);
  const noTime = meetings.filter((meeting) => meeting.startsAt === null && !live.some((each) => each.meeting === meeting));
  const days = [...new Set(coming.map((each) => dayIn(new Date(each.at))))];
  const row = (meeting: Meeting, time: string, call: ReturnType<typeof meetingCall>, end = '') =>
    phone ? (
      // A phone's row (the mockup's Meetings): the time and its end under it, or Now in green; Join while it goes on.
      <div key={`${meeting.url} ${meeting.id}`} className="vc-pmr" onClick={() => openMeetingWindow(meeting)}>
        <span className={call ? 'tm now' : 'tm'}>
          {call ? t('meet.now') : time}
          {!call && end && <small>{end}</small>}
        </span>
        <button type="button" className="tx" onClick={(event) => (event.stopPropagation(), openMeetingWindow(meeting))}>
          <b>{meeting.name}</b>
          <small>{subOf(meeting)}</small>
        </button>
        {call && (
          <button type="button" className="vc-join" onClick={(event) => (event.stopPropagation(), joinMeeting(meeting))}>
            {t('meet.join')}
            {call.in.length > 0 && <small>{call.in.length}</small>}
          </button>
        )}
      </div>
    ) : (
    <div key={`${meeting.url} ${meeting.id}`} className="vc-mr" onClick={() => openMeetingWindow(meeting)}>
      <span className={call ? 'tm now' : 'tm'}>{time}</span>
      <button type="button" className="nm" onClick={(event) => (event.stopPropagation(), openMeetingWindow(meeting))}>
        <b>{meeting.name}</b>
        <small>{subOf(meeting)}</small>
      </button>
      <span className="ch-faces">
        {meeting.people.slice(0, 5).map((person) => (
          <Face key={person.id} id={person.id} name={person.name} size="sm" />
        ))}
      </span>
      <span className="acts">
        {call ? (
          <button type="button" className="vc-join" onClick={(event) => (event.stopPropagation(), joinMeeting(meeting))}>
            <Icon name="video" />
            {t('meet.join')}
            {call.in.length > 0 && <small>{call.in.length}</small>}
          </button>
        ) : (
          <button type="button" className="st-btn vc-copy" onClick={(event) => (event.stopPropagation(), void copyLink(meeting, say))}>
            <Icon name="link" />
            {t('meet.copyLink')}
          </button>
        )}
      </span>
    </div>
    );
  return (
    <section className={phone ? 'meetings-view phone' : 'meetings-view'} onContextMenu={ground}>
      {phone ? (
        <header className="mb-head split">
          <h1>{t('meet.title')}</h1>
          <NewMeeting phone say={say} sheet={sheet} onLater={setLater} onSchedule={() => setScheduling(true)} />
        </header>
      ) : (
        <div className="th">
          <b>{t('meet.title')}</b>
          <NewMeeting phone={false} say={say} onLater={setLater} onSchedule={() => setScheduling(true)} />
        </div>
      )}
      <div className="tl">
        {meetings.length === 0 ? (
          <p className="mn-empty">
            <Icon name="video" />
            {t('meet.empty')}
          </p>
        ) : (
          <>
            {live.length > 0 && <div className="sec">{t('meet.now')}</div>}
            {live.map(({ meeting, call }) => row(meeting, t('meet.since', { time: clockAt(call.startedAt) }), call))}
            {days.map((day) => [
              <div key={`sec:${day}`} className="sec">
                {dayHeading(day, today)}
              </div>,
              ...coming.filter((each) => dayIn(new Date(each.at)) === day).map(({ meeting, at }) => (phone ? row(meeting, clockAt(at), null, clockAt(at + meeting.durationMin * 60_000)) : row(meeting, `${clockAt(at)}–${clockAt(at + meeting.durationMin * 60_000)}`, null))),
            ])}
            {noTime.length > 0 && <div className="sec">{t('meet.noTime')}</div>}
            {noTime.map((meeting) => row(meeting, '', null))}
          </>
        )}
      </div>
      {later && <LinkDialog meeting={later} onClose={() => setLater(null)} />}
      {scheduling && <ScheduleDialog meeting={null} say={say} onClose={() => setScheduling(false)} />}
    </section>
  );
}

/** The link for later: shown to copy; the meeting waits under No time (design/calls.md 3.2). */
function LinkDialog({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog label={t('meet.linkTitle')} className="vc-dlg sm" onClose={onClose}>
      <h2>{t('meet.linkTitle')}</h2>
      <p className="vc-about">{t('meet.linkAbout')}</p>
      <div className="vc-copyrow">
        <input className="vc-in" readOnly value={meeting.link} aria-label={t('meet.link')} onFocus={(event) => event.target.select()} />
        <button type="button" className="primary" onClick={() => void writeClipboard(meeting.link).then((done) => done && setCopied(true))}>
          <Icon name={copied ? 'check' : 'copy'} />
          {copied ? t('meet.copied') : t('meet.copy')}
        </button>
      </div>
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('meet.done')}
        </button>
      </div>
    </Dialog>
  );
}

/** The next half hour from now, as a time is first offered. */
function nextHalfHour(): Date {
  const date = new Date(Date.now() + 30 * 60_000);
  date.setMinutes(date.getMinutes() < 30 ? 0 : 30, 0, 0);
  return date;
}

/** Schedule…, and Edit: name, when and for how long, repeat, those invited, a password (design/calls.md 3.2). */
export function ScheduleDialog({ meeting, day: on, say, onClose }: { meeting: Meeting | null; /** The day a new one starts with; today without it. */ day?: string; say: (text: string) => void; onClose: () => void }) {
  const { servers } = useChat();
  const url = meeting?.url ?? meetingServer();
  const server = servers.find((each) => each.url === url);
  const first = new Date(meeting?.startsAt ?? nextHalfHour().getTime());
  const [name, setName] = useState(meeting?.name ?? '');
  const [day, setDay] = useState(on ?? dayIn(first));
  const [time, setTime] = useState(clockAt(first.getTime()));
  const [duration, setDuration] = useState(meeting?.durationMin ?? 30);
  const [repeat, setRepeat] = useState<Meeting['repeat']>(meeting?.repeat ?? null);
  const [invited, setInvited] = useState<string[]>(meeting?.invited ?? []);
  const [password, setPassword] = useState<string | null>(meeting?.password ?? null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  if (!server || !url) return null;
  const names = namesOf(server);
  // Those invited before who no longer share a space stay offered, by the name the meeting knows.
  const people = [...peopleOf(server), ...(meeting?.people ?? []).filter((person) => person.id !== server.me && !peopleOf(server).some((each) => each.id === person.id))];
  const ready = !!day && !!time && !busy && (password === null || password.trim() !== '');
  const save = async () => {
    if (!ready) return;
    setBusy(true);
    setFailed(null);
    const input: MeetingInput = { name: name.trim(), startsAt: new Date(`${day}T${time}`).getTime(), durationMin: duration, repeat, tz: zone(), invite: invited, password: password?.trim() || null };
    try {
      if (meeting) await changeMeeting(meeting, input);
      else {
        const made = await createMeeting(url, input);
        await copyLink(made, say);
      }
      onClose();
    } catch (error) {
      setFailed(failedWords(error, meeting ? t('meet.notSaved') : t('meet.notMade')));
      setBusy(false);
    }
  };
  const title = meeting ? t('meet.editTitle') : t('meet.scheduleTitle');
  const newPassword = () => setPassword(password === null ? String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0') : null);
  if (isPhone()) {
    const named = meeting ? t('meet.editTitle') : t('meet.new');
    return (
      <Sheet label={named} className="chn vc-psched" onClose={onClose} onEscape={inviting ? () => setInviting(false) : onClose}>
        {inviting ? (
          <>
            <div className="mb-sh three">
              <span />
              <b>{t('meet.invite')}</b>
              <button type="button" className="ok" onClick={() => setInviting(false)}>
                {t('meet.done')}
              </button>
            </div>
            <div className="chn-body mb-scroll">
              {people.map((person) => (
                <PickRow
                  key={person.id}
                  lead={<Face id={person.id} name={person.name} size="md" online={server.active.includes(person.id)} />}
                  name={person.name}
                  on={invited.includes(person.id)}
                  onPick={() => setInvited(invited.includes(person.id) ? invited.filter((id) => id !== person.id) : [...invited, person.id])}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="mb-sh three">
              <button type="button" className="cancel" onClick={onClose}>
                {t('dialog.cancel')}
              </button>
              <b>{named}</b>
              <button type="button" className="ok" disabled={!ready} onClick={() => void save()}>
                {meeting ? t('meet.save') : t('meet.scheduleAction')}
              </button>
            </div>
            <div className="mb-form vc-pform mb-scroll">
              <div className="mb-group">
                <label className="mb-fr">
                  <span className="fl">{t('meet.name')}</span>
                  <input className="in" maxLength={100} value={name} placeholder={t('meet.namePlaceholder', { name: names(server.me) })} onChange={(event) => setName(event.target.value)} />
                </label>
              </div>
              <div className="mb-group">
                <label className="mb-fr">
                  <span className="fl">{t('meet.day')}</span>
                  <input className="in vc-pin" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
                </label>
                <label className="mb-fr">
                  <span className="fl">{t('meet.time')}</span>
                  <input className="in vc-pin" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
                </label>
                <label className="mb-fr">
                  <span className="fl">{t('meet.duration')}</span>
                  <select className="in vc-pin" value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
                    {DURATIONS.map((each) => (
                      <option key={each} value={each}>
                        {durationWords(each)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mb-fr">
                  <span className="fl">{t('meet.repeat')}</span>
                  <select className="in vc-pin" value={repeat ?? ''} onChange={(event) => setRepeat((event.target.value || null) as Meeting['repeat'])}>
                    {([null, 'weekdays', 'weekly'] as const).map((each) => (
                      <option key={each ?? 'never'} value={each ?? ''}>
                        {repeatWords(each)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mb-group">
                <button type="button" className="mb-fr" onClick={() => setInviting(true)}>
                  <span className="fl">{t('meet.invite')}</span>
                  <span className="val">
                    <span className="tx">{invited.length ? invited.map((id) => people.find((person) => person.id === id)?.name ?? names(id)).join(', ') : t('meet.addPeople')}</span>
                    <Icon name="chevron" />
                  </span>
                </button>
              </div>
              <div className="mb-group">
                <button type="button" className="mb-fr" role="switch" aria-checked={password !== null} onClick={newPassword}>
                  <span className="fl">{t('meet.password')}</span>
                  <span className={password !== null ? 'mb-sw on' : 'mb-sw'} />
                </button>
                {password !== null && (
                  <label className="mb-fr">
                    <span className="fl">{t('meet.code')}</span>
                    <input className="in mono" maxLength={32} value={password} onChange={(event) => setPassword(event.target.value)} />
                  </label>
                )}
              </div>
              <p className="mb-p">
                {t('meet.passwordHelp')}
                {!meeting && ` ${t('meet.copiedOnSchedule')}`}
              </p>
              {failed && <p className="ch-fail-note">{failed}</p>}
            </div>
          </>
        )}
      </Sheet>
    );
  }
  const onKey = (event: KeyboardEvent) => event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.closest('.ch-ppl') === null && (event.preventDefault(), void save());
  return (
    <Dialog label={title} className="vc-dlg" onClose={onClose} onKeyDown={onKey}>
      <h2>{title}</h2>
      <label className="vc-fr">
        <span className="fl">{t('meet.name')}</span>
        <input className="vc-in" autoFocus maxLength={100} value={name} placeholder={t('meet.namePlaceholder', { name: names(server.me) })} onChange={(event) => setName(event.target.value)} />
      </label>
      <div className="vc-fr">
        <span className="fl">{t('meet.when')}</span>
        <span className="row">
          <input className="vc-in" type="date" aria-label={t('meet.day')} value={day} onChange={(event) => setDay(event.target.value)} />
          <input className="vc-in" type="time" aria-label={t('meet.time')} value={time} onChange={(event) => setTime(event.target.value)} />
          <span className="lbl">{t('meet.for')}</span>
          <select className="vc-in" aria-label={t('meet.duration')} value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
            {DURATIONS.map((each) => (
              <option key={each} value={each}>
                {durationWords(each)}
              </option>
            ))}
          </select>
        </span>
      </div>
      <label className="vc-fr">
        <span className="fl">{t('meet.repeat')}</span>
        <span className="row">
          <select className="vc-in" value={repeat ?? ''} onChange={(event) => setRepeat((event.target.value || null) as Meeting['repeat'])}>
            {([null, 'weekdays', 'weekly'] as const).map((each) => (
              <option key={each ?? 'never'} value={each ?? ''}>
                {repeatWords(each)}
              </option>
            ))}
          </select>
        </span>
      </label>
      <div className="vc-fr top">
        <span className="fl">{t('meet.invite')}</span>
        <PeoplePicker people={people} picked={invited} onChange={setInvited} placeholder={t('meet.addPeople')} active={server.active} />
      </div>
      <div className="vc-fr">
        <span className="fl">{t('meet.password')}</span>
        <span className="row">
          <button type="button" role="switch" aria-checked={password !== null} aria-label={t('meet.password')} className={password !== null ? 'srv-sw on' : 'srv-sw'} onClick={newPassword} />
          {password !== null && <input className="vc-in mono" maxLength={32} aria-label={t('meet.password')} value={password} onChange={(event) => setPassword(event.target.value)} />}
        </span>
      </div>
      <div className="vc-fr">
        <span />
        <span className="help">{t('meet.passwordHelp')}</span>
      </div>
      {failed && <p className="ch-fail-note">{failed}</p>}
      <div className="dialog-actions">
        {!meeting && <span className="note">{t('meet.copiedOnSchedule')}</span>}
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!ready} onClick={() => void save()}>
          {meeting ? t('meet.save') : t('meet.scheduleAction')}
        </button>
      </div>
    </Dialog>
  );
}

/** When a meeting is, as its window says it: "Every weekday · 10:00–10:15 · next tomorrow", "… · Today". */
function whenWords(meeting: Meeting, today: string): string {
  const at = nextOf(meeting) ?? meeting.startsAt;
  if (at === null) return t('meet.forLater');
  const day = dayIn(new Date(at));
  const span = `${clockAt(at)}–${clockAt(at + meeting.durationMin * 60_000)}`;
  const dayWords = dueLabel(day, today);
  if (!meeting.repeat) return [dayWords, span].join(' · ');
  const next = day === today ? dayWords : t('meet.nextOn', { day: day === addDays(today, 1) ? dayWords.toLowerCase() : dayWords });
  return [repeatWords(meeting.repeat), span, next].join(' · ');
}

/**
 * A meeting's window (design/calls.md 3.8): when, who opened it; its link and password to copy;
 * those invited; its conversation's last words and Open chat; Join, green while it goes on, and
 * Edit and Delete for whoever opened it. Opened from wherever the app says it is open.
 */
export function MeetingWindow({ say, onOpenChat }: { say: (text: string) => void; onOpenChat: (url: string, chat: string) => void }) {
  const { open } = useMeetingsSnapshot();
  const chat = useChat();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState<'link' | 'password' | null>(null);
  const [exporting, setExporting] = useState(false);
  const meeting = open ? meetingOf(open.url, open.id) : undefined;
  useEffect(() => {
    if (!open || meeting) return;
    void loadMeeting(open.url, open.id).then((found) => {
      if (found && 'gone' in found) say(t('meet.gone'));
      if (!found) say(t('meet.notRead'));
      if (!found || 'gone' in found) closeMeeting();
    });
  }, [open, meeting, say]);
  useEffect(() => {
    setEditing(false);
    setAsking(false);
    setCopied(null);
  }, [open?.url, open?.id]);
  if (!open || !meeting) return null;
  const server = chat.servers.find((each) => each.url === meeting.url);
  const mine = server?.me === meeting.by;
  const call = meetingCall(meeting);
  const today = dayIn(new Date());
  const words = (server?.messages[meeting.chat] ?? []).filter((message) => !message.call && message.deleted === null && message.body.trim()).slice(-3);
  const copy = (what: 'link' | 'password', text: string) => void writeClipboard(text).then((done) => done && setCopied(what));
  const stop = (run: () => void) => (event: MouseEvent) => (event.stopPropagation(), run());
  // Its chat as Markdown in a zip, as a conversation's Export gives it (design/calls.md 9).
  const exportIt = async () => {
    const one = chats.server(meeting.url);
    if (!one) return;
    setExporting(true);
    try {
      const name = `${meeting.name.replace(/[\\/:*?"<>|]/g, '-')}.zip`;
      if (await saveFile(name, await one.exportZip(meeting.chat), 'zip')) say(t('import.exported', { name }));
    } catch {
      say(t('chat.exportFailed'));
    }
    setExporting(false);
  };
  if (editing) return <ScheduleDialog meeting={meeting} say={say} onClose={() => setEditing(false)} />;
  if (asking)
    return (
      <ConfirmDialog
        title={t('meet.deleteTitle', { name: meeting.name })}
        message={t('meet.deleteAbout')}
        action={t('meet.delete')}
        danger
        onConfirm={() => {
          setAsking(false);
          void deleteMeeting(meeting).then(closeMeeting, (error: unknown) => say(failedWords(error, t('meet.notDeleted'))));
        }}
        onClose={() => setAsking(false)}
      />
    );
  return (
    <Dialog label={meeting.name} className="ch-info vc-info" onClose={closeMeeting}>
      <div className="ih">
        <Icon name="video" />
        <b>{meeting.name}</b>
        <button type="button" className="x" aria-label={t('dialog.close')} onClick={closeMeeting}>
          <Icon name="close" />
        </button>
      </div>
      <div className="vc-when">
        {whenWords(meeting, today)}
        <span>{t('meet.openedBy', { name: nameIn(meeting, meeting.by) })}</span>
      </div>
      <div className="ch-info-body">
        <div className="ci-card">
          <div className="ci-r">
            <span className="tx">
              <b>{t('meet.link')}</b>
              <span className="mono">{meeting.link}</span>
            </span>
            <button type="button" className="st-btn" onClick={stop(() => copy('link', meeting.link))}>
              <Icon name={copied === 'link' ? 'check' : 'copy'} />
              {copied === 'link' ? t('meet.copied') : t('meet.copy')}
            </button>
          </div>
          {meeting.password && (
            <div className="ci-r">
              <span className="tx">
                <b>{t('meet.password')}</b>
                <span className="mono">{meeting.password}</span>
              </span>
              <button type="button" className="st-btn" onClick={stop(() => copy('password', meeting.password!))}>
                <Icon name={copied === 'password' ? 'check' : 'copy'} />
                {copied === 'password' ? t('meet.copied') : t('meet.copy')}
              </button>
            </div>
          )}
        </div>
        {meeting.invited.length > 0 && (
          <div className="ci-card">
            <div className="ci-r">
              <span className="tx">
                <b>{t('meet.invited', { count: meeting.people.length })}</b>
                <span className="vc-ivs">
                  {meeting.people.map((person) => (
                    <span key={person.id} className="vc-iv">
                      <Face id={person.id} name={person.name} size="md" />
                      {person.name}
                      {person.id === meeting.by && <small>{t('meet.openedIt')}</small>}
                    </span>
                  ))}
                </span>
              </span>
            </div>
          </div>
        )}
        <div className="ci-card">
          <button type="button" className="ci-r" onClick={() => (closeMeeting(), onOpenChat(meeting.url, meeting.chat))}>
            <span className="tx">
              <b>{t('meet.chat')}</b>
              <span className="vc-icms">
                {words.length === 0 ? (
                  <span className="vc-none">{t('meet.noMessages')}</span>
                ) : (
                  words.map((message) => (
                    <span key={message.id} className="vc-icm">
                      <Face id={message.guest?.id ?? message.author} name={message.guest?.name ?? (server ? namesOf(server)(message.author) : '')} size="sm" />
                      <b>{message.guest ? t('call.guestName', { name: message.guest.name }) : server ? namesOf(server)(message.author) : ''}</b>
                      <span>{message.body}</span>
                    </span>
                  ))
                )}
              </span>
            </span>
            <span className="edit">{t('meet.openChat')}</span>
          </button>
        </div>
      </div>
      <div className="vc-ift">
        {mine && (
          <button type="button" className="del" onClick={() => setAsking(true)}>
            {t('meet.delete')}
          </button>
        )}
        <button type="button" className="st-btn" disabled={exporting} onClick={() => void exportIt()}>
          {exporting ? t('chat.exporting') : t('chat.export')}
        </button>
        {mine && (
          <button type="button" className="st-btn" onClick={() => setEditing(true)}>
            {t('meet.edit')}
          </button>
        )}
        <button type="button" className={call ? 'vc-join' : 'primary'} onClick={() => (closeMeeting(), joinMeeting(meeting))}>
          <Icon name="video" />
          {t('meet.join')}
          {call && call.in.length > 0 && <small>{call.in.length}</small>}
        </button>
      </div>
    </Dialog>
  );
}
