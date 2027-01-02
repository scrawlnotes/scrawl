import { type ChatFile, type ChatInfo, type ChatNotify, type ChatPerson, type ChatShared, ServerError } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AudioPlayer, FileRow, isAudio, isImage, isVideo, Lightbox, NotifyBell, useFileUrl } from './ChatParts';
import { Face, leadOf, others, shortDay, titleOf } from './ChatFaces';
import { clock } from './chatMedia';
import { type ChatServer, store } from './chatStore';
import { isPhone, pageBox, pageWindow } from './device';
import { ConfirmDialog, Dialog, type MenuItem } from './dialogs';
import { type PhotoAct, PhonePhotos, photosOf } from './PhonePhotos';
import { observeVisible } from './Files';
import { Icon } from './Icon';
import { ActionSheet } from './sheets';
import { saveFile } from './storage';
import { RoomConnectionsCard, useRoomConnections } from './Connections';
import { BlockAsk, blockedIn } from './Moderation';
import { useWebhooks, WebhooksCard } from './Webhooks';

// Rooms (design/chat.md, 2 and 8.1; design/mockups.html, Messaging): New room, Browse rooms and
// New message, each a window in the middle; and a conversation's Info window: About, People, the
// photos, files, recordings and links shared in it, what it tells you, Export, Leave, Hide and
// Archive.

/** A space of a server someone is in: its general room has everyone in it. */
export interface ChatSpace {
  id: string;
  name: string;
  people: ChatPerson[];
}

/** The shared spaces of a server this person is in, by name. */
export function spacesOf(server: ChatServer): ChatSpace[] {
  return server.chats
    .filter((chat) => chat.general && chat.space)
    .map((chat) => ({ id: chat.space!, name: chat.spaceName || chat.space!, people: chat.members.filter((person) => !chat.gone.includes(person.id)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Everyone this person shares a space with on a server: whom they write to. */
export function peopleOf(server: ChatServer): ChatPerson[] {
  const people = new Map<string, ChatPerson>();
  for (const space of spacesOf(server)) for (const person of space.people) if (person.id !== server.me) people.set(person.id, person);
  return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A direct message has nine people at most, whoever opens it among them. */
const MAX_GROUP = 9;

/**
 * People picked by name: a chip for each, × to take one out, and a field that finds the others. On
 * a computer their list is over the window, under the field or above it where there is more room; in
 * a phone's sheet it is a part of the sheet and scrolls with it, over the keyboard.
 */
export function PeoplePicker({ people, picked, onChange, max, placeholder, autoFocus = false, active = [] }: {
  people: ChatPerson[];
  picked: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  placeholder: string;
  autoFocus?: boolean;
  /** Who uses Scrawl now: their faces have the green dot. */
  active?: string[];
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const phone = isPhone();
  const words = query.trim().toLowerCase();
  const offered = people.filter((person) => !picked.includes(person.id) && (!words || person.name.toLowerCase().split(/\s+/).some((word) => word.startsWith(words)) || person.name.toLowerCase().startsWith(words)));
  const full = max !== undefined && picked.length >= max;
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? '';
  const pick = (index: number) => {
    onChange([...picked, offered[index]!.id]);
    setQuery('');
    // The next one takes the place of the one picked, for those picked in a row.
    setAt(words ? 0 : Math.max(0, Math.min(index, offered.length - 2)));
    field.current?.focus();
  };
  const showing = open && !full && offered.length > 0;
  useLayoutEffect(() => {
    if (!showing || phone) return;
    const measure = () => {
      if (!box.current) return;
      const at = pageBox(box.current);
      const page = pageWindow();
      const below = page.height - at.bottom - 12;
      const above = at.top - 12;
      const up = below < 240 && above > below;
      setPlace({ left: at.left, width: at.width, maxHeight: Math.min(320, up ? above : below), ...(up ? { bottom: page.height - at.top + 4 } : { top: at.bottom + 4 }) });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [showing, phone, picked.length]);
  const step = (by: number) => {
    const next = (at + by + offered.length) % offered.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Backspace' && !query && picked.length) onChange(picked.slice(0, -1));
    else if (event.key === 'ArrowDown' && offered.length) step(1);
    else if (event.key === 'ArrowUp' && offered.length) step(-1);
    else if (event.key === 'Enter' && open && offered[at] && !full) pick(at);
    else if (event.key === 'Escape' && open && offered.length) setOpen(false);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const options = (
    // The keyboard stays in the field while the list is pressed or scrolled by its bar.
    <div ref={list} className={phone ? 'ch-ppl-pop' : 'ch-ppl-pop over'} role="listbox" aria-label={placeholder} style={phone ? undefined : (place ?? { opacity: 0 })} onMouseDown={(event) => event.preventDefault()}>
      {offered.map((person, i) => (
        <button
          type="button"
          role="option"
          aria-selected={i === at}
          tabIndex={-1}
          key={person.id}
          className={i === at ? 'r hot' : 'r'}
          onMouseMove={() => i !== at && setAt(i)}
          onClick={() => pick(i)}
        >
          <Face id={person.id} name={person.name} size="sm" online={active.includes(person.id)} />
          <span>{person.name}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div ref={box} className="ch-ppl-box">
      <div className="ch-ppl" onMouseDown={(event) => event.target === event.currentTarget && (event.preventDefault(), field.current?.focus(), setOpen(true))}>
        {picked.map((id) => (
          <span key={id} className="pc">
            <Face id={id} name={nameOf(id)} size="xs" />
            {nameOf(id)}
            <button type="button" className="x" aria-label={t('chat.removePerson', { name: nameOf(id) })} onClick={() => onChange(picked.filter((each) => each !== id))}>
              <Icon name="close" />
            </button>
          </span>
        ))}
        <input
          ref={field}
          autoFocus={autoFocus}
          value={query}
          disabled={full}
          placeholder={full ? t('chat.groupFull', { count: MAX_GROUP }) : picked.length ? '' : placeholder}
          aria-label={placeholder}
          onChange={(event) => {
            setQuery(event.target.value);
            setAt(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
        />
      </div>
      {showing && (phone ? options : createPortal(options, document.body))}
    </div>
  );
}

/** New room: its space, its name and topic, public or private, and a private one's people. */
export function NewRoomDialog({ server, space, onDone, onClose }: { server: ChatServer; space: string | null; onDone: (chat: ChatInfo) => void; onClose: () => void }) {
  const spaces = spacesOf(server);
  const [where, setWhere] = useState(space ?? spaces[0]?.id ?? '');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [kind, setKind] = useState<'public' | 'private'>('public');
  const [people, setPeople] = useState<string[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = spaces.find((each) => each.id === where);
  const create = async () => {
    if (!name.trim() || !chosen || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      onDone(await store.server(server.url)!.openRoom({ space: chosen.id, name: name.trim(), topic: topic.trim(), kind, members: people }));
    } catch (error) {
      const code = error instanceof ServerError ? error.code : '';
      setFailed(code === 'name-taken' ? t('chat.nameTaken', { space: chosen.name }) : code === 'bad-name' ? t('chat.badName') : t('chat.notMade'));
      setBusy(false);
    }
  };
  return (
    <Dialog label={t('chat.newRoom')} className="ch-room-dlg" onClose={onClose} onKeyDown={(event) => event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.closest('.ch-ppl') === null && (event.preventDefault(), void create())}>
      <h2>{t('chat.newRoom')}</h2>
      {spaces.length > 1 && (
        <>
          <p className="choices-label">{t('chat.space')}</p>
          <select className="ch-sel" value={where} onChange={(event) => (setWhere(event.target.value), setPeople([]))}>
            {spaces.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        </>
      )}
      <p className="choices-label">{t('chat.roomName')}</p>
      <label className={`ch-name${failed ? ' bad' : ''}`}>
        <span className="hs">#</span>
        <input autoFocus maxLength={40} value={name} onChange={(event) => (setName(event.target.value), setFailed(null))} />
      </label>
      {failed && <p className="ch-fail-note">{failed}</p>}
      <p className="choices-label">{t('chat.topic')}</p>
      <textarea className="ch-topic" rows={3} value={topic} maxLength={250} placeholder={t('chat.optional')} onChange={(event) => setTopic(event.target.value)} />
      <div className="ch-vis" role="radiogroup">
        {(['public', 'private'] as const).map((each) => (
          <button type="button" role="radio" aria-checked={kind === each} key={each} className={kind === each ? 'o on' : 'o'} onClick={() => setKind(each)}>
            <span className="rdo" />
            <span>
              <b>{each === 'public' ? t('chat.public') : t('chat.private')}</b>
              <small>{each === 'public' ? t('chat.publicAbout', { space: chosen?.name ?? '' }) : t('chat.privateAbout')}</small>
            </span>
          </button>
        ))}
      </div>
      <p className="choices-label">{t('chat.people')}</p>
      <PeoplePicker people={(chosen?.people ?? []).filter((person) => person.id !== server.me)} picked={people} onChange={setPeople} placeholder={t('chat.addPeople')} active={server.active} />
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!name.trim() || !chosen || busy} onClick={() => void create()}>
          {t('chat.create')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Browse rooms: a space's public rooms to read and join, the private ones this person is in, and
 * those archived, under them.
 */
export function BrowseRoomsDialog({ server, space, onOpen, onNewRoom, onClose }: {
  server: ChatServer;
  space: string | null;
  onOpen: (chat: ChatInfo) => void;
  onNewRoom: (space: string) => void;
  onClose: () => void;
}) {
  const spaces = spacesOf(server);
  const [where, setWhere] = useState(space ?? spaces[0]?.id ?? '');
  const [rooms, setRooms] = useState<ChatInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState('');
  const [joining, setJoining] = useState<string | null>(null);
  const one = store.server(server.url);
  useEffect(() => {
    if (!where || !one) return;
    let live = true;
    setRooms(null);
    setFailed(false);
    one.rooms(where).then(
      (found) => live && setRooms(found),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [where]);
  const words = find.trim().toLowerCase();
  const shown = (rooms ?? []).filter((room) => !words || room.name.toLowerCase().includes(words) || room.topic.toLowerCase().includes(words));
  const open = shown.filter((room) => room.archived === null);
  const archived = shown.filter((room) => room.archived !== null);
  const join = async (room: ChatInfo) => {
    if (!one || joining) return;
    setJoining(room.id);
    try {
      onOpen(await one.join(room.id));
    } catch {
      setJoining(null);
    }
  };
  const row = (room: ChatInfo) => (
    <div key={room.id} className={`ch-browse-row${room.archived !== null ? ' old' : ''}`}>
      <button type="button" className="go" onClick={() => onOpen(room)}>
        {leadOf(room, server)}
        <span className="tx">
          <b>{room.name}</b>
          <small>{[!room.general && t('count.people', { count: room.members.length }), room.topic].filter(Boolean).join(' · ')}</small>
        </span>
      </button>
      {room.archived === null && (room.joined ? <span className="in">{t('chat.joined')}</span> : room.kind === 'public' && (
        <button type="button" className="st-btn" disabled={joining !== null} onClick={() => void join(room)}>
          {t('chat.join')}
        </button>
      ))}
    </div>
  );
  return (
    <Dialog label={t('chat.browseRooms')} className="ch-room-dlg ch-browse" onClose={onClose}>
      <h2>{t('chat.browseRooms')}</h2>
      <div className="ch-browse-top">
        {spaces.length > 1 && (
          <select className="ch-sel" value={where} onChange={(event) => setWhere(event.target.value)}>
            {spaces.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </select>
        )}
        <label className="ch-ff">
          <Icon name="search" />
          <input autoFocus placeholder={t('chat.findRoom')} value={find} onChange={(event) => setFind(event.target.value)} />
        </label>
      </div>
      <div className="ch-browse-list">
        {failed ? (
          <p className="ch-none">{t('chat.roomsFailed')}</p>
        ) : rooms === null ? (
          <p className="ch-none">{t('chat.loading')}</p>
        ) : (
          <>
            {open.map(row)}
            {open.length === 0 && <p className="ch-none">{words ? t('chat.noRoomFound') : t('chat.noRooms')}</p>}
            {archived.length > 0 && <p className="choices-label">{t('chat.archived')}</p>}
            {archived.map(row)}
          </>
        )}
      </div>
      <div className="dialog-actions">
        <button type="button" className="left" onClick={() => onNewRoom(where)}>
          {t('chat.newRoomDots')}
        </button>
        <button type="button" onClick={onClose}>
          {t('dialog.close')}
        </button>
      </div>
    </Dialog>
  );
}

/** New message: the people to write to; with one, the direct message with them; with more, a group of nine at most. */
export function NewMessageDialog({ server, onDone, onClose }: { server: ChatServer; onDone: (chat: ChatInfo) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const start = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      onDone(await store.server(server.url)!.direct(picked));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Dialog label={t('chat.newMessage')} className="ch-room-dlg" onClose={onClose}>
      <h2>{t('chat.newMessage')}</h2>
      <p className="choices-label">{t('chat.to')}</p>
      <PeoplePicker people={peopleOf(server)} picked={picked} onChange={setPicked} max={MAX_GROUP - 1} placeholder={t('chat.findPerson')} autoFocus active={server.active} />
      <p className="ch-hint">{picked.length > 1 ? t('chat.groupAbout') : t('chat.directAbout')}</p>
      {failed && <p className="ch-fail-note">{t('chat.notMade')}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!picked.length || busy} onClick={() => void start()}>
          {t('chat.start')}
        </button>
      </div>
    </Dialog>
  );
}

export type InfoTab = 'about' | 'people' | 'media' | 'files' | 'voice' | 'links' | 'connections' | 'webhooks' | 'settings';

const NOTIFY: ChatNotify[] = ['all', 'mentions', 'off'];

const HOUR = 60 * 60 * 1000;

/** Until tomorrow: the next morning at nine, when the morning's notification of what is due comes too. */
export function tomorrowMorning(now = new Date()): number {
  const at = new Date(now);
  at.setDate(at.getDate() + 1);
  at.setHours(9, 0, 0, 0);
  return at.getTime();
}

/**
 * A conversation's menu in Chat's list, a right click on a computer and a press held on a phone
 * (design/chat-settings.html): Settings…, Add to favorites, what it tells this person, More options
 * with Mute for a while and Default preferences…, then Hide or Leave room.
 */
export function conversationMenu({ server, chat, starred, onSettings, onStar, onPrefs, onLeave, say }: {
  server: ChatServer;
  chat: ChatInfo;
  starred: boolean;
  onSettings: () => void;
  onStar: (on: boolean) => void;
  onPrefs: () => void;
  /** Leave room: the caller asks first for a private room. */
  onLeave: () => void;
  say: (text: string) => void;
}): MenuItem[] {
  const one = store.server(server.url)!;
  const failed = () => say(t('chat.notChanged'));
  const names: Record<ChatNotify, string> = { all: t('chat.notifyAll'), mentions: t('chat.notify.mentions'), off: t('chat.notify.off') };
  const items: MenuItem[] = [
    { label: t('chat.settingsDots'), run: onSettings },
    { label: t(starred ? 'favorites.remove' : 'favorites.add'), run: () => onStar(!starred) },
  ];
  if (chat.joined && chat.archived === null) {
    items.push(
      ...NOTIFY.map(
        (each, i): MenuItem => ({
          label: names[each],
          checked: chat.notify === each,
          ...(i === 0 && { apart: true, heading: t('chat.notifyAbout') }),
          run: () => void one.notify(chat.id, each).catch(failed),
        }),
      ),
      {
        label: t('chat.moreOptions'),
        run: () => undefined,
        items: [
          { label: t('chat.muteTomorrow'), heading: t('chat.muteFor'), run: () => void one.muteUntil(chat.id, tomorrowMorning()).catch(failed) },
          { label: t('chat.muteHour'), run: () => void one.muteUntil(chat.id, Date.now() + HOUR).catch(failed) },
          { label: t('chat.defaultPrefs'), apart: true, run: onPrefs },
        ],
      },
    );
  }
  if (chat.kind === 'direct') items.push({ label: t('chat.hide'), apart: true, run: () => void one.hide(chat.id, true).catch(failed) });
  else if (chat.joined && !chat.general) items.push({ label: t('chat.leaveRoom'), danger: true, apart: true, run: onLeave });
  return items;
}

/** A month as Media's headings name it: October, and the year when it is not this one. */
function monthOf(at: number): string {
  const day = new Date(at);
  return day.toLocaleDateString(locale(), { month: 'long', ...(day.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

/**
 * What a conversation's Info shows and does, on a computer's window and a phone's page alike:
 * what was shared in it, what it tells this person, Export…, Leave room, Hide and Archive room,
 * each asked first where it should be.
 */
export function useChatInfo({ server, chat, say, onLeft, onClose }: { server: ChatServer; chat: ChatInfo; say: (text: string) => void; onLeft: () => void; onClose: () => void }) {
  const one = store.server(server.url)!;
  const [shared, setShared] = useState<ChatShared | null>(null);
  const [asking, setAsking] = useState<'leave' | 'archive' | 'delete' | 'block' | null>(null);
  const people = chat.kind === 'direct' && !chat.agent ? others(chat, server.me) : [];
  /** Who Block is for: the other of a direct message of two, not blocked already. */
  const blockable = people.length === 1 && server.blocked && !blockedIn(server, chat) ? people[0]! : null;
  const [exporting, setExporting] = useState(false);
  const hooks = useWebhooks(server, chat);
  const apps = useRoomConnections(server, chat);
  useEffect(() => {
    let live = true;
    one.shared(chat.id).then(
      (found) => live && setShared(found),
      () => live && setShared({ files: [], links: [] }),
    );
    return () => {
      live = false;
    };
  }, [chat.id, chat.lastSeq]);
  const exportIt = async () => {
    setExporting(true);
    try {
      const name = `${titleOf(chat, server.me).replace(/[\\/:*?"<>|]/g, '-')}.zip`;
      if (await saveFile(name, await one.exportZip(chat.id), 'zip')) say(t('import.exported', { name }));
    } catch {
      say(t('chat.exportFailed'));
    }
    setExporting(false);
  };
  const leave = async () => {
    setAsking(null);
    try {
      await one.leave(chat.id);
      onLeft();
    } catch {
      say(t('chat.notChanged'));
    }
  };
  const hide = async () => {
    try {
      await one.hide(chat.id, true);
      onLeft();
    } catch {
      say(t('chat.notChanged'));
    }
  };
  const archive = async (archived: boolean) => {
    setAsking(null);
    try {
      const changed = await one.changeRoom(chat.id, { archived });
      // Archived, it leaves the list and stays open, read and not written; unarchived, it is back on the list.
      one.visit(archived ? changed : null);
      onClose();
    } catch {
      say(t('chat.notChanged'));
    }
  };
  const deleteIt = async () => {
    setAsking(null);
    try {
      await one.deleteRoom(chat.id);
      say(t('chat.roomDeleted', { name: `#${chat.name}` }));
      onLeft();
    } catch {
      say(t('chat.notDeleted'));
    }
  };
  const notifyItems = (): MenuItem[] =>
    NOTIFY.map((each) => ({
      label: t(`chat.notify.${each}`),
      checked: chat.notify === each,
      run: () => void one.notify(chat.id, each).catch(() => say(t('chat.notChanged'))),
    }));
  return {
    shared,
    hooks,
    apps,
    media: shared?.files.filter((each) => isImage(each.file) || isVideo(each.file)) ?? [],
    files: shared?.files.filter((each) => !isImage(each.file) && !isVideo(each.file) && !isAudio(each.file)) ?? [],
    voice: shared?.files.filter((each) => isAudio(each.file)) ?? [],
    links: shared?.links ?? [],
    exporting,
    exportIt,
    hide,
    /** Leave room: a private room asks first, as a room one is brought back into by someone in it. */
    askLeave: () => (chat.kind === 'private' ? setAsking('leave') : void leave()),
    /** Archive room asks first; Unarchive room does not. */
    askArchive: () => (chat.archived === null ? setAsking('archive') : void archive(false)),
    /** Delete room asks first; on a computer a box is ticked before it works. */
    askDelete: () => setAsking('delete'),
    notifyItems,
    blockable,
    /** Block asks first. */
    askBlock: () => setAsking('block'),
    canLeave: chat.kind !== 'direct' && chat.joined && !chat.general,
    /** Archived and deleted by whoever changes it: who opened it and its space's managers; never the general room. */
    canArchive: chat.kind !== 'direct' && !chat.general && chat.manage === true,
    asking: (
      <>
        {asking === 'block' && blockable && <BlockAsk url={server.url} person={blockable} say={say} onClose={() => setAsking(null)} />}
        {asking === 'leave' && (
          <ConfirmDialog title={t('chat.leaveTitle', { name: `#${chat.name}` })} message={t('chat.leaveText')} action={t('chat.leaveRoom')} danger onConfirm={() => void leave()} onClose={() => setAsking(null)} />
        )}
        {asking === 'archive' && (
          <ConfirmDialog title={t('chat.archiveTitle', { name: `#${chat.name}` })} message={t('chat.archiveText')} action={t('chat.archiveRoom')} onConfirm={() => void archive(true)} onClose={() => setAsking(null)} />
        )}
        {asking === 'delete' && (
          <ConfirmDialog
            title={t('chat.deleteRoomTitle', { name: `#${chat.name}` })}
            message={t('chat.deleteRoomText')}
            brief={t('chat.deleteRoomBrief')}
            check={t('chat.deleteRoomCheck', { name: `#${chat.name}` })}
            action={t('chat.deleteRoom')}
            danger
            onConfirm={() => void deleteIt()}
            onClose={() => setAsking(null)}
          />
        )}
      </>
    ),
  };
}

export type ChatInfoState = ReturnType<typeof useChatInfo>;

/** One part of a conversation's Info: its About, its people, or what was shared in it. */
export function InfoBody({ server, chat, tab, info, nameOf, say, onJump, phone = false }: {
  server: ChatServer;
  chat: ChatInfo;
  tab: InfoTab;
  info: ChatInfoState;
  nameOf: (id: string) => string;
  say: (text: string) => void;
  onJump: (message: string, act?: PhotoAct) => void;
  /** A phone's page: Add people… is in its bar, and a person is tapped for what can be done. */
  phone?: boolean;
}) {
  const { shared, media, files, voice, links } = info;
  /** Who shared it and when: it goes to the message. */
  const from = (item: { message: string; author: string; webhook?: string; at: number }) => (
    <button type="button" className="from" title={t('chat.showInChat')} onClick={() => onJump(item.message)}>
      {item.webhook ?? nameOf(item.author)} · {shortDay(item.at)}
    </button>
  );
  const loading = <p className="ch-none">{t('chat.loading')}</p>;
  if (tab === 'about') return <About server={server} chat={chat} nameOf={nameOf} say={say} />;
  if (tab === 'people') return <People server={server} chat={chat} say={say} phone={phone} />;
  if (!shared) return loading;
  if (tab === 'media') return <Media url={server.url} items={media} nameOf={nameOf} answers={chat.archived === null && chat.joined} onJump={onJump} />;
  if (tab === 'files') {
    if (!files.length) return <p className="ch-none">{t('chat.noFiles')}</p>;
    return files.map((each, i) => (
      <div key={`${each.message}${i}`} className="ch-shared-row">
        <FileRow url={server.url} file={each.file} />
        {from(each)}
      </div>
    ));
  }
  if (tab === 'voice') {
    if (!voice.length) return <p className="ch-none">{t('chat.noVoice')}</p>;
    return voice.map((each, i) => (
      <div key={`${each.message}${i}`} className="ch-shared-row">
        <AudioPlayer url={server.url} file={each.file} />
        {from(each)}
      </div>
    ));
  }
  if (!links.length) return <p className="ch-none">{t('chat.noLinks')}</p>;
  return links.map((each, i) => (
    <div key={`${each.message}${i}`} className="ch-shared-row">
      <a className="ch-link" href={each.url} target="_blank" rel="noopener noreferrer">
        <Icon name="link" />
        <span className="tx">
          <b>{each.text}</b>
          {each.text !== each.url && <small>{each.url}</small>}
        </span>
      </a>
      {from(each)}
    </div>
  ));
}

/**
 * A conversation's Info window, as Slack's channel details (design/chat.md, 8.1 and 31): its mark and
 * name large, what it tells this person as a button under them, then tabs. About holds cards: its name
 * and topic, each with Edit for whoever may change them, who opened it, Leave room, Export; a direct
 * message's About has Export and Hide conversation. People, what was shared in it, each going to its
 * message; and Settings, for whoever opened the room and its space's managers: its apps and webhooks, public or
 * private, Archive room for everyone and Delete this room. The general room's has only its webhooks.
 */
export function ChatInfoDialog({ server, chat, tab: first, nameOf, menu, onJump, onLeft, say, onClose }: {
  server: ChatServer;
  chat: ChatInfo;
  tab: InfoTab;
  nameOf: (id: string) => string;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  /** Goes to a message in the conversation, the window closed. */
  onJump: (message: string) => void;
  /** The conversation is off the list: left, hidden, archived or deleted. */
  onLeft: () => void;
  say: (text: string) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<InfoTab>(first);
  const [editing, setEditing] = useState<'name' | 'topic' | null>(null);
  const one = store.server(server.url)!;
  const info = useChatInfo({ server, chat, say, onLeft, onClose });
  const count = (n: number) => (info.shared ? <small>{n}</small> : null);
  const tabs: { id: InfoTab; label: string; n?: ReactNode }[] = [
    { id: 'about' as const, label: t('chat.about') },
    // The general room has no People: everyone in its space is in it.
    ...(chat.general ? [] : [{ id: 'people' as const, label: t('chat.people'), n: <small>{chat.members.length}</small> }]),
    { id: 'media', label: t('chat.media'), n: count(info.media.length) },
    { id: 'files', label: t('chat.files'), n: count(info.files.length) },
    { id: 'voice', label: t('chat.voiceTab'), n: count(info.voice.length) },
    { id: 'links', label: t('chat.links'), n: count(info.links.length) },
    ...(info.canArchive || info.hooks.list ? [{ id: 'settings' as const, label: t('chat.settings') }] : []),
  ];
  // A tab that went, Settings no longer this person's, leaves About in its place.
  const shown = tabs.some((each) => each.id === tab) ? tab : 'about';
  return (
    <>
      <Dialog label={titleOf(chat, server.me)} className="ch-info" onClose={onClose}>
        <div className="ih">
          {leadOf(chat, server)}
          <b>{titleOf(chat, server.me)}</b>
          <button type="button" className="x" aria-label={t('dialog.close')} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {chat.joined && chat.archived === null && (
          <div className="ci-btns">
            <NotifyBell
              pill
              chat={chat}
              label={chat.kind === 'direct' ? titleOf(chat, server.me) : `#${chat.name}`}
              me={nameOf(server.me).split(/\s+/)[0]!}
              onPick={(notify) => void one.notify(chat.id, notify).catch(() => say(t('chat.notChanged')))}
              onUnmute={() => void one.muteUntil(chat.id, null).catch(() => say(t('chat.notChanged')))}
            />
          </div>
        )}
        <div className="ch-tabs" role="tablist">
          {tabs.map((each) => (
            <button type="button" role="tab" aria-selected={shown === each.id} key={each.id} className={shown === each.id ? 'on' : ''} onClick={() => setTab(each.id)}>
              {each.label}
              {each.n}
            </button>
          ))}
        </div>
        <div className="ch-info-body">
          {shown === 'about' ? (
            <InfoAbout chat={chat} info={info} nameOf={nameOf} onEdit={setEditing} />
          ) : shown === 'settings' ? (
            <InfoSettings server={server} chat={chat} info={info} nameOf={nameOf} say={say} />
          ) : (
            <InfoBody server={server} chat={chat} tab={shown} info={info} nameOf={nameOf} say={say} onJump={onJump} />
          )}
        </div>
      </Dialog>
      {editing && <EditRoomDialog server={server} chat={chat} what={editing} onClose={() => setEditing(null)} />}
      {info.asking}
    </>
  );
}

const longDay = (at: number) => new Date(at).toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric' });

/** What changing a room was refused for, in words: a name another room of its space has, one not allowed, or anything else. */
const refusedOf = (error: unknown, chat: ChatInfo) => {
  const code = error instanceof ServerError ? error.code : '';
  return code === 'name-taken' ? t('chat.nameTaken', { space: chat.spaceName }) : code === 'bad-name' ? t('chat.badName') : t('chat.notChanged');
};

/** A row of an Info card: what it is, its value under it, and Edit, the whole row, where it can be changed. */
function CardRow({ label, value, className, onEdit }: { label: string; value: ReactNode; className?: string; onEdit?: () => void }) {
  const inner = (
    <>
      <span className="tx">
        <b>{label}</b>
        <span className={className}>{value}</span>
      </span>
      {onEdit && <span className="edit">{t('chat.edit')}</span>}
    </>
  );
  return onEdit ? (
    <button type="button" className="ci-r" onClick={onEdit}>
      {inner}
    </button>
  ) : (
    <div className="ci-r">{inner}</div>
  );
}

/** A row of an Info card that does something: its icon and name, red where it takes something away. */
function ActRow({ icon, label, sub, red = false, onClick }: { icon?: ReactNode; label: string; sub?: string; red?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={red ? 'ci-r act red' : 'ci-r act'} onClick={onClick}>
      {icon}
      <span className="tx">
        <b>{label}</b>
        {sub && <span>{sub}</span>}
      </span>
    </button>
  );
}

/** An archived room's note, over its About for whoever cannot unarchive it, over its Settings for whoever can. */
const ArchivedNote = ({ at }: { at: number }) => (
  <p className="ci-note">
    <Icon name="archive" />
    {t('chat.archivedOn', { day: longDay(at) })}
  </p>
);

/** Info's About: cards of what the conversation is, with Edit where this person may change it. */
function InfoAbout({ chat, info, nameOf, onEdit }: { chat: ChatInfo; info: ChatInfoState; nameOf: (id: string) => string; onEdit: (what: 'name' | 'topic') => void }) {
  const direct = chat.kind === 'direct';
  const exportCard = (
    <div className="ci-card">
      <div className="ci-r">
        <span className="tx">
          <b>{direct ? t('chat.exportConversation') : t('chat.exportRoom')}</b>
          <p>{t('chat.exportAbout')}</p>
          <button type="button" className="st-btn" disabled={info.exporting} onClick={() => void info.exportIt()}>
            {info.exporting ? t('chat.exporting') : t('chat.export')}
          </button>
        </span>
      </div>
    </div>
  );
  if (direct) {
    return (
      <>
        {exportCard}
        <div className="ci-card">
          <ActRow icon={<Icon name="eyeOff" />} label={t('chat.hideConversation')} sub={t('chat.hideAbout')} onClick={() => void info.hide()} />
          {info.blockable && <ActRow icon={<Icon name="block" />} label={t('block.dots', { name: info.blockable.name.split(/\s+/)[0]! })} sub={t('block.about')} red onClick={info.askBlock} />}
        </div>
      </>
    );
  }
  const can = chat.manage === true && chat.archived === null;
  return (
    <>
      {chat.archived !== null && !info.canArchive && <ArchivedNote at={chat.archived} />}
      <div className="ci-card">
        <CardRow
          label={t('chat.roomNameHead')}
          value={
            <>
              {chat.kind === 'private' ? <Icon name="lock" /> : <span className="hs">#</span>}
              {chat.name}
            </>
          }
          onEdit={can ? () => onEdit('name') : undefined}
        />
      </div>
      <div className="ci-card">
        <CardRow
          label={t('chat.topic')}
          value={chat.topic || (can ? t('chat.addTopic') : t('chat.noTopic'))}
          className={chat.topic ? 'tp' : 'none'}
          onEdit={can ? () => onEdit('topic') : undefined}
        />
        {chat.general ? (
          <CardRow label={t('chat.people')} value={t('chat.generalAbout', { space: chat.spaceName })} />
        ) : (
          <CardRow label={t('chat.createdBy')} value={t('chat.createdOn', { name: nameOf(chat.createdBy), day: longDay(chat.createdAt), space: chat.spaceName })} />
        )}
        {info.canLeave && <ActRow label={t('chat.leaveRoom')} red onClick={info.askLeave} />}
      </div>
      {exportCard}
    </>
  );
}

/**
 * Info's Settings, for whoever opened the room and its space's managers: a private room's apps; its webhooks; public or private, asked
 * first; Archive room for everyone, or Unarchive room; Delete this room, asked first with a box to tick.
 */
function InfoSettings({ server, chat, info, nameOf, say }: { server: ChatServer; chat: ChatInfo; info: ChatInfoState; nameOf: (id: string) => string; say: (text: string) => void }) {
  const [asking, setAsking] = useState<'public' | 'private' | null>(null);
  const to = chat.kind === 'private' ? 'public' : 'private';
  const change = (kind: 'public' | 'private') => {
    setAsking(null);
    store
      .server(server.url)!
      .changeRoom(chat.id, { kind })
      .catch((error: unknown) => say(refusedOf(error, chat)));
  };
  return (
    <>
      {chat.archived !== null && <ArchivedNote at={chat.archived} />}
      {!!info.apps.list?.length && <RoomConnectionsCard server={server} chat={chat} apps={info.apps} say={say} />}
      {info.hooks.list && <WebhooksCard server={server} chat={chat} hooks={info.hooks} nameOf={nameOf} say={say} />}
      {info.canArchive && (
        <div className="ci-card">
          {chat.archived === null ? (
            <>
              <ActRow
                icon={to === 'public' ? <span className="hs">#</span> : <Icon name="lock" />}
                label={to === 'public' ? t('chat.toPublic') : t('chat.toPrivate')}
                onClick={() => setAsking(to)}
              />
              <ActRow icon={<Icon name="archive" />} label={t('chat.archiveForEveryone')} red onClick={info.askArchive} />
            </>
          ) : (
            <ActRow icon={<Icon name="unarchive" />} label={t('chat.unarchiveRoom')} onClick={info.askArchive} />
          )}
          <ActRow icon={<Icon name="trash" />} label={t('chat.deleteThisRoom')} red onClick={info.askDelete} />
        </div>
      )}
      {asking && <KindAsk chat={chat} to={asking} onConfirm={() => change(asking)} onClose={() => setAsking(null)} />}
    </>
  );
}

/** Make public or Make private, asked first: who finds and reads the room changes. */
function KindAsk({ chat, to, onConfirm, onClose }: { chat: ChatInfo; to: 'public' | 'private'; onConfirm: () => void; onClose: () => void }) {
  const room = `#${chat.name}`;
  return to === 'private' ? (
    <ConfirmDialog
      title={t('chat.makePrivateTitle', { name: room })}
      message={t('chat.makePrivateText', { count: chat.members.length, space: chat.spaceName })}
      action={t('chat.makePrivate')}
      onConfirm={onConfirm}
      onClose={onClose}
    />
  ) : (
    <ConfirmDialog title={t('chat.makePublicTitle', { name: room })} message={t('chat.makePublicText', { space: chat.spaceName })} action={t('chat.makePublic')} onConfirm={onConfirm} onClose={onClose} />
  );
}

/** Rename room or Edit topic, a small window over Info: Save keeps it, and what was refused is said in it. */
function EditRoomDialog({ server, chat, what, onClose }: { server: ChatServer; chat: ChatInfo; what: 'name' | 'topic'; onClose: () => void }) {
  const was = what === 'name' ? chat.name : chat.topic;
  const [value, setValue] = useState(was);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const written = value.trim();
  const save = async () => {
    if (busy || (what === 'name' && !written)) return;
    if (written === was) return onClose();
    setBusy(true);
    try {
      await store.server(server.url)!.changeRoom(chat.id, what === 'name' ? { name: written } : { topic: written });
      onClose();
    } catch (error) {
      setFailed(refusedOf(error, chat));
      setBusy(false);
    }
  };
  const type = (text: string) => (setValue(text), setFailed(''));
  const title = what === 'name' ? t('chat.renameRoom') : t('chat.editTopic');
  return (
    <Dialog label={title} className="ch-edit" onClose={onClose}>
      <h2>{title}</h2>
      {what === 'name' ? (
        <label className={`ch-name${failed ? ' bad' : ''}`}>
          <span className="hs">#</span>
          <input
            aria-label={t('chat.roomNameHead')}
            autoFocus
            maxLength={40}
            value={value}
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              void save();
            }}
          />
        </label>
      ) : (
        <textarea className="ch-topic" aria-label={t('chat.topic')} autoFocus rows={4} maxLength={250} value={value} placeholder={t('chat.addTopic')} onChange={(event) => type(event.target.value)} />
      )}
      {failed && <p className="ch-fail-note">{failed}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={busy || (what === 'name' && !written)} onClick={() => void save()}>
          {t('chat.save')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * A room's About on a phone's page: its name, its topic and whether it is public or private, changed
 * where they are by whoever may (whoever opened it and its space's managers), the kind after asking;
 * who opened it and when. The general room is public all the time.
 */
function About({ server, chat, nameOf, say }: { server: ChatServer; chat: ChatInfo; nameOf: (id: string) => string; say: (text: string) => void }) {
  const one = store.server(server.url)!;
  const [name, setName] = useState(chat.name);
  const [topic, setTopic] = useState(chat.topic);
  const [asking, setAsking] = useState<'public' | 'private' | null>(null);
  useEffect(() => setName(chat.name), [chat.name]);
  useEffect(() => setTopic(chat.topic), [chat.topic]);
  const can = chat.manage === true && chat.archived === null;
  const keep = async (change: { name?: string; topic?: string; kind?: 'public' | 'private' }) => {
    try {
      await one.changeRoom(chat.id, change);
    } catch (error) {
      say(refusedOf(error, chat));
      setName(chat.name);
      setTopic(chat.topic);
    }
  };
  // A click away keeps what was written, and Enter in the name; in the topic Enter goes to a new line.
  // Esc leaves it as it was.
  const keys = (was: string, set: (value: string) => void) => (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && event.currentTarget instanceof HTMLInputElement && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      set(was);
      window.setTimeout(() => (event.target as HTMLElement).blur());
    }
  };
  const written = topic.trim();
  return (
    <div className="ch-about">
      <p className="choices-label">{t('chat.roomName')}</p>
      {can ? (
        <label className="ch-name">
          <span className="hs">#</span>
          <input
            maxLength={40}
            enterKeyHint="done"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={keys(chat.name, setName)}
            onBlur={() => (name.trim() && name.trim() !== chat.name ? void keep({ name: name.trim() }) : setName(chat.name))}
          />
        </label>
      ) : (
        <p className="val">#{chat.name}</p>
      )}
      <p className="choices-label">{t('chat.topic')}</p>
      {can ? (
        <textarea
          className="ch-topic"
          rows={3}
          value={topic}
          maxLength={250}
          placeholder={t('chat.noTopic')}
          onChange={(event) => setTopic(event.target.value)}
          onKeyDown={keys(chat.topic, setTopic)}
          onBlur={() => (written !== chat.topic ? void keep({ topic: written }) : setTopic(chat.topic))}
        />
      ) : (
        <p className={chat.topic ? 'val' : 'val none'}>{chat.topic || t('chat.noTopic')}</p>
      )}
      {!chat.general && (
        <div className="ch-vis" role="radiogroup">
          {(['public', 'private'] as const).map((each) => (
            <button
              type="button"
              role="radio"
              aria-checked={chat.kind === each}
              key={each}
              className={chat.kind === each ? 'o on' : 'o'}
              disabled={!can}
              onClick={() => chat.kind !== each && setAsking(each)}
            >
              <span className="rdo" />
              <span>
                <b>{each === 'public' ? t('chat.public') : t('chat.private')}</b>
                <small>{each === 'public' ? t('chat.publicAbout', { space: chat.spaceName }) : t('chat.privateAbout')}</small>
              </span>
            </button>
          ))}
        </div>
      )}
      {asking && <KindAsk chat={chat} to={asking} onConfirm={() => (setAsking(null), void keep({ kind: asking }))} onClose={() => setAsking(null)} />}
      <p className="ch-made">
        {chat.general ? t('chat.generalAbout', { space: chat.spaceName }) : t('chat.madeBy', { name: nameOf(chat.createdBy), day: longDay(chat.createdAt), space: chat.spaceName })}
      </p>
      {chat.archived !== null && <p className="ch-made">{t('chat.archivedOn', { day: longDay(chat.archived) })}</p>}
    </div>
  );
}

/** Whether people of its space can be added to a conversation here: a room one is in, not archived nor general. */
export const canAddPeople = (server: ChatServer, chat: ChatInfo) =>
  chat.kind !== 'direct' && !chat.general && chat.joined && chat.archived === null && spacesOf(server).some((each) => each.id === chat.space);

/**
 * Who is in it, with who uses Scrawl now; in a room, Add people… from its space (a phone's is
 * in its page's bar), and Remove by whoever opened it and its space's managers: on a computer on the
 * row under the pointer, on a phone from the person tapped. It asks first.
 */
function People({ server, chat, say, phone }: { server: ChatServer; chat: ChatInfo; say: (text: string) => void; phone: boolean }) {
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState<ChatPerson | null>(null);
  const [removing, setRemoving] = useState<ChatPerson | null>(null);
  const [find, setFind] = useState('');
  const space = spacesOf(server).find((each) => each.id === chat.space);
  const sought = find.trim().toLocaleLowerCase(locale());
  const shown = sought ? chat.members.filter((person) => person.name.toLocaleLowerCase(locale()).includes(sought)) : chat.members;
  const canAdd = !phone && canAddPeople(server, chat);
  const canRemove = (person: ChatPerson) => !chat.general && chat.manage === true && chat.archived === null && person.id !== server.me;
  const room = `#${chat.name}`;
  const remove = async (person: ChatPerson) => {
    setRemoving(null);
    try {
      await store.server(server.url)!.takeOut(chat.id, person.id);
    } catch {
      say(t('chat.notChanged'));
    }
  };
  const add = async () => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await store.server(server.url)!.add(chat.id, picked);
      setPicked([]);
      setAdding(false);
    } catch {
      say(t('chat.notChanged'));
    }
    setBusy(false);
  };
  return (
    <div className="ch-people">
      {!phone && (
        <label className="ci-find">
          <Icon name="search" />
          <input value={find} placeholder={t('chat.findPeople')} aria-label={t('chat.findPeople')} onChange={(event) => setFind(event.target.value)} />
        </label>
      )}
      {canAdd &&
        (adding ? (
          <div className="ch-adding">
            <PeoplePicker
              people={space!.people.filter((person) => !chat.members.some((member) => member.id === person.id))}
              picked={picked}
              onChange={setPicked}
              placeholder={t('chat.addPeople')}
              autoFocus
              active={server.active}
            />
            <button type="button" className="st-btn" onClick={() => (setAdding(false), setPicked([]))}>
              {t('dialog.cancel')}
            </button>
            <button type="button" className="st-btn go" disabled={!picked.length || busy} onClick={() => void add()}>
              {t('chat.add')}
            </button>
          </div>
        ) : (
          <button type="button" className="ch-add-people" onClick={() => setAdding(true)}>
            <span className="sq">
              <Icon name="plus" />
            </span>
            {t('chat.addPeople')}
          </button>
        ))}
      {sought && !shown.length && <p className="ch-none">{t('chat.noOneFound')}</p>}
      {shown.map((person) => {
        const row = (
          <>
            <Face id={person.id} name={person.name} size={phone ? 'sm' : 'lg'} online={server.active.includes(person.id)} />
            <span className="nm">{person.name}</span>
            {person.id === server.me && <small>{t('chat.you')}</small>}
            {chat.gone.includes(person.id) && <small>{t('chat.offServer')}</small>}
            {person.id !== server.me && server.active.includes(person.id) && <small className="act">{t('chat.active')}</small>}
          </>
        );
        const className = `ch-person${chat.gone.includes(person.id) ? ' gone' : ''}`;
        if (phone && canRemove(person)) {
          return (
            <button key={person.id} type="button" className={className} onClick={() => setHeld(person)}>
              {row}
            </button>
          );
        }
        return (
          <div key={person.id} className={className}>
            {row}
            {canRemove(person) && (
              <button type="button" className="st-btn ch-rm" onClick={() => setRemoving(person)}>
                {t('chat.remove')}
              </button>
            )}
          </div>
        );
      })}
      {held && (
        <ActionSheet
          head={{ icon: 'person', title: held.name, sub: room }}
          items={[{ label: t('chat.removeFrom', { name: room }), danger: true, run: () => setRemoving(held) }]}
          onClose={() => setHeld(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('chat.removeTitle', { person: removing.name, name: room })}
          message={t(chat.kind === 'public' ? 'chat.removeTextPublic' : 'chat.removeText')}
          action={t('chat.remove')}
          danger
          onConfirm={() => void remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

/** The photos and videos shared, by month, the latest first: a photo opens large, a video goes to its message. */
export function Media({ url, items, nameOf, answers, onJump }: { url: string; items: ChatShared['files']; nameOf: (id: string) => string; answers: boolean; onJump: (message: string, act?: PhotoAct) => void }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const images = items.filter((each) => isImage(each.file));
  if (!items.length) return <p className="ch-none">{t('chat.noMedia')}</p>;
  const months: { name: string; items: ChatShared['files'] }[] = [];
  for (const each of items) {
    const name = monthOf(each.at);
    if (months.at(-1)?.name === name) months.at(-1)!.items.push(each);
    else months.push({ name, items: [each] });
  }
  return (
    <>
      {months.map((month) => (
        <div key={month.name}>
          <p className="ch-mo">{month.name}</p>
          <div className="ch-grid">
            {month.items.map((each, i) => (
              <MediaThumb
                key={`${each.message}${i}`}
                url={url}
                file={each.file}
                title={`${each.file.name}`}
                onOpen={() => (isImage(each.file) ? setViewing(images.indexOf(each)) : onJump(each.message))}
              />
            ))}
          </div>
        </div>
      ))}
      {viewing !== null && isPhone() && (
        <PhonePhotos
          url={url}
          photos={photosOf(images, (each) => nameOf(each.author))}
          at={photosOf(images, () => '').findIndex((each) => each.message === images[viewing]!.message && each.file === images[viewing]!.file)}
          onClose={() => setViewing(null)}
          answers={answers}
          onAct={(act, message) => onJump(message, act)}
        />
      )}
      {viewing !== null && !isPhone() && (
        <Lightbox
          url={url}
          photos={images.map((each) => ({ file: each.file, message: each.message }))}
          at={viewing}
          onClose={() => setViewing(null)}
          onShow={(message) => {
            setViewing(null);
            onJump(message);
          }}
        />
      )}
    </>
  );
}

export function MediaThumb({ url, file, title, onOpen }: { url: string; file: ChatFile; title: string; onOpen: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible || !button.current) return;
    return observeVisible(button.current, () => setVisible(true));
  }, [visible]);
  const hash = visible ? (file.thumb ?? (isImage(file) ? file.hash : undefined)) : undefined;
  const shown = useFileUrl(url, hash, file.thumb ? 'image/webp' : file.type);
  return (
    <button ref={button} type="button" className="ch-th" title={title} onClick={onOpen}>
      {shown ? <img src={shown} alt="" draggable={false} loading="lazy" decoding="async" /> : <span className="ch-wait" />}
      {isVideo(file) && (
        <>
          <span className="vd">
            <Icon name="playFill" />
          </span>
          {file.duration !== undefined && <small>{clock(file.duration)}</small>}
        </>
      )}
    </button>
  );
}
