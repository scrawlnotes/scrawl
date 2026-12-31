import { type ChatPerson, dayIn } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Face, others } from '../ChatFaces';
import { useChat } from '../chatStore';
import { Dialog } from '../dialogs';
import { Icon, type IconName } from '../Icon';
import { dueLabel } from '../Tasks';
import { clockTime } from '../text';
import { lasted } from './CallParts';
import type { Past, useCallHistory } from './callHistory';
import type { Going } from './callList';
import { backToCall, joinCall, startCall, useCallsPick } from './callStore';

// A call's own window (design/calls.md 18.8): who and how it went, the ways to reach them, then the
// calls before it with that person, or who was in a room's or a group's. A row of Calls opens it, as
// a meeting's row does its window; the conversation opens from its Message.

/** How many earlier calls show before Show N more. */
const EARLIER = 4;

export const typeWord = (kind: 'meeting' | 'video' | 'call') => t(kind === 'meeting' ? 'meet.meeting' : kind === 'video' ? 'call.videoCall' : 'call.call');

/** How a call that is over went for this person, as its row and its window say it. */
export function wordsOf({ call, people, direct, name }: Past, me: string) {
  const them = people.filter((person) => person.id !== me);
  const video = call.video && !call.meeting;
  const nobody = !direct && !call.meeting && call.joined.length < 2;
  return {
    them,
    video,
    name: name || them.map((person) => person.name).join(', ') || t('card.someone'),
    type: typeWord(call.meeting ? 'meeting' : video ? 'video' : 'call'),
    out: call.by === me,
    missed: direct && call.rung.includes(me) && !call.joined.includes(me),
    nobody,
    /** How long it took, or that no one came. */
    went: direct && call.answeredAt === null ? t('call.noAnswer') : nobody ? t('call.nobody') : lasted(call.endedAt! - (call.meeting ? call.startedAt : (call.answeredAt ?? call.startedAt))),
  };
}

const missedWord = (video: boolean) => t(video ? 'call.missedVideo' : 'call.missed');

export function CallWindow({ url, id, going, history, onOpenChat, onClose }: {
  url: string;
  /** The call's. */
  id: string;
  going: Going[];
  history: ReturnType<typeof useCallHistory>;
  onOpenChat: (url: string, chat: string) => void;
  onClose: () => void;
}) {
  const { servers } = useChat();
  const here = useCallsPick((calls) => calls.current?.id === id && calls.current.state !== 'ended');
  const [all, setAll] = useState(false);
  // How many earlier calls there were as older ones were asked for: asked again until one more is found or none is left.
  const [had, setHad] = useState<number | null>(null);
  const now = going.find((each) => each.url === url && each.call.id === id);
  const past = history.calls.find((each) => each.url === url && each.call.id === id);
  // It ends while it is looked at: it stays as it was until the server's list has it.
  const last = useRef<Going | Past | undefined>(undefined);
  last.current = now ?? past ?? last.current;
  const each = last.current;
  const live = !!each && 'kind' in each;
  const direct = !!each && ('kind' in each ? each.kind === 'direct' : each.direct);
  const server = servers.find((one) => one.url === url);
  const me = server?.me ?? '';
  const chat = server?.chats.find((one) => one.id === each?.call.chat);
  const words = each && !('kind' in each) ? wordsOf(each, me) : null;
  const them: ChatPerson[] = words?.them ?? (direct && chat ? others(chat, me) : []);
  const person = direct && them.length === 1 ? them[0] : undefined;
  const earlier = person && !live ? history.calls.filter((one) => one.url === url && one.call.chat === each!.call.chat && one.call.startedAt < each!.call.startedAt) : [];
  useEffect(() => {
    if (had === null) return;
    if (earlier.length > had || !history.more || history.failed) setHad(null);
    else history.older();
    // Each page as it comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.calls.length, history.more, history.failed]);
  if (!each) return null;

  const { call } = each;
  const today = dayIn(new Date());
  const when = (at: number) => `${dueLabel(dayIn(new Date(at)), today)} ${clockTime(at)}`;
  const kind = 'kind' in each ? each.kind : call.meeting ? 'meeting' : direct ? 'direct' : chat?.kind === 'private' ? 'private' : 'room';
  const name = `${kind === 'room' ? '#' : ''}${words?.name ?? each.name}`;
  const space = direct || kind === 'meeting' ? '' : (chat?.spaceName ?? '');
  const act = (icon: IconName, label: string, run: () => void, go = false) => (
    <button type="button" className={go ? 'go' : undefined} onClick={() => (onClose(), run())}>
      <Icon name={icon} />
      {label}
    </button>
  );
  const start = (video: boolean) => () => startCall(url, call.chat, video);
  // Who is in it now; of one that is over, who came, and in a group who did not.
  const inIt = 'kind' in each ? each.people : each.people.filter((one) => call.joined.includes(one.id) || (direct && call.rung.includes(one.id)));
  const roleOf = (one: ChatPerson) => (one.id === call.by ? t('calls.startedIt') : live || call.joined.includes(one.id) ? '' : call.declined.includes(one.id) ? t('calls.saidNo') : t('calls.didNotAnswer'));
  const list = (head: string, rows: ReactNode) => (
    <div className="cl-wl">
      <div className="sec">{head}</div>
      {rows}
    </div>
  );
  const shown = all ? earlier : earlier.slice(0, EARLIER);
  const more = earlier.length - shown.length;
  const showMore = (event: MouseEvent<HTMLButtonElement>) => {
    // The button may go with the last of them: the window keeps the keyboard, so that Escape closes it.
    event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus();
    setAll(true);
    if (more > 0) return;
    setHad(earlier.length);
    history.older();
  };
  return (
    <Dialog label={name} className="cl-win" onClose={onClose}>
      <button type="button" className="x" aria-label={t('dialog.close')} onClick={onClose}>
        <Icon name="close" />
      </button>
      <div className="cl-wh">
        {person ? <Face id={person.id} name={person.name} size="lg" online={server?.active.includes(person.id)} /> : <span className="ld">{kind === 'room' ? '#' : <Icon name={kind === 'meeting' ? 'video' : kind === 'private' ? 'lock' : 'people'} />}</span>}
        <span className="tx">
          <b>{name}</b>
          {words ? (
            <span className={words.missed ? 'miss' : undefined}>
              {direct && <Icon name={words.out ? 'callOut' : 'callIn'} />}
              {words.missed ? missedWord(words.video) : `${words.type} · ${words.went}`}
            </span>
          ) : (
            <span className="now">{t('calls.goingOnNow')}</span>
          )}
          <span>{[live ? t('meet.since', { time: clockTime(call.startedAt) }) : when(call.startedAt), space].filter(Boolean).join(' · ')}</span>
        </span>
      </div>
      <div className="cl-wa">
        {act('chat', t(direct ? 'calls.message' : 'meet.openChat'), () => onOpenChat(url, call.chat))}
        {live
          ? here
            ? act('phone', t('call.back'), backToCall, true)
            : act('phone', t('call.join'), () => joinCall(url, call.chat, call.id, false), true)
          : direct
            ? (
                <>
                  {act('phone', t('call.call'), start(false), true)}
                  {act('video', t('call.videoCall'), start(true))}
                </>
              )
            : kind !== 'meeting' && act('phone', t('call.start'), start(false))}
      </div>
      {person && !live
        ? (earlier.length > 0 || history.more) &&
          list(
            t('calls.earlier'),
            <>
              {shown.map((one) => {
                const it = wordsOf(one, me);
                return (
                  <div key={one.call.id} className={it.missed ? 'cl-wr miss' : 'cl-wr'}>
                    <Icon name={it.out ? 'callOut' : 'callIn'} />
                    <span className="n">
                      {it.missed ? missedWord(it.video) : it.type}
                      {!it.missed && <small>{it.went}</small>}
                    </span>
                    <span className="t">{when(one.call.startedAt)}</span>
                  </div>
                );
              })}
              {(more > 0 || history.more) && (
                <button type="button" className="cl-more" onClick={showMore}>
                  {more > 0 ? t('calls.showMore', { count: more }) : t('calls.older')}
                </button>
              )}
            </>,
          )
        : inIt.length > 0 &&
          list(
            t(live ? 'calls.inNow' : 'calls.whoWasIn'),
            inIt.map((one) => (
              <div key={one.id} className="cl-wr">
                <Face id={one.id} name={one.name} size="sm" />
                <span className="n">
                  {one.name}
                  <small>{roleOf(one)}</small>
                </span>
              </div>
            )),
          )}
    </Dialog>
  );
}
