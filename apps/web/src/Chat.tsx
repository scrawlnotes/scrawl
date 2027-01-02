import { type ChatFile, type ChatInfo, type ChatMessage, chatLink, continues, parseChatLink, personLink, plainText, readableText, ROOM_WORDS, roomMention, tellsMe } from '@scrawlnotes/core';
import {
  createEditor,
  editorTakesEnter,
  type EditorView,
  focusOnCapital,
  type FormatState,
  formatState,
  highlightCodeBlocks,
  MARKDOWN_TYPE,
  messageHtml,
  pickFiles,
  type ScrawlEditor,
  toggleBold,
  toggleCode,
  toggleCodeBlock,
  toggleItalic,
  toggleLinePrefix,
  toggleList,
  toggleStrike,
} from '@scrawlnotes/editor';
import { locale, type MessageKey, t } from '@scrawlnotes/i18n';
import { type CSSProperties, type DragEvent, Fragment, type KeyboardEvent, memo, type MouseEvent, type PointerEvent, type ReactNode, type RefObject, type TouchEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clock, measure, Recording } from './chatMedia';
import { Attachments, copyImage, ForwardDialog, type Going, isImage, Lightbox, LinkCard, NotifyBanner, NotifyBell, RecorderBar, saveChatFile, Tray, Uploads } from './ChatParts';
import { canOpen, type ChatServer, type ChatSnapshot, draftOf, fromBlocked, keepDraft, keepOpen, lastOpen, type Pending, store, wordRefused, type Woke } from './chatStore';
import { ConfirmDialog, type MenuItem, selectionIn } from './dialogs';
import { isChunkError, reportChunkError } from './LazyBoundary';
import { agentChoices } from './mentionChoices';
import { MentionList, useMentions } from './Mentions';
import { useWakeable, wakeableKnown } from './wakeable';
import { Icon, type IconName } from './Icon';
import { type Photo, type PhotoAct, PhonePhotos, photosOf } from './PhonePhotos';
import { isGround, useGround, useRightClick } from './rightClick';
import { appOf, dayOf, Face, leadOf, messageTo, namesOf, others, shortDay, timeOf, titleOf, untilOf, writerOf } from './ChatFaces';
import { BrowseRoomsDialog, ChatInfoDialog, conversationMenu, type InfoTab, NewMessageDialog, NewRoomDialog, spacesOf } from './ChatRooms';
import { ChatResults } from './ChatSearch';
import { alertsElsewhere, type Chip, chosen, fits, loadChip, loadFolded, loadSpace, saveChip, saveFolded, saveSpace, spaceChoices, type Where, within } from './chatFilter';
import { isNewRoom, roomsTold, type Told, withRooms } from './chatOpened';
import { type Found, findByName } from './chatFind';
import { ChatIntro, notWrittenTo } from './ChatStart';
import { type Hit, type HitFilters, useMessageSearch } from './messageSearch';
import { hostOf } from './servers';
import { Sheet, suppressClick } from './sheets';
import { ITEM_DRAG_TYPE } from './Sidebar';
import { clipboardFilesOnDesktop, inFront, isDesktop, isTauri, openUrlOnDesktop } from './storage';
import { isPhone, onIos, pageBox, pageWindow } from './device';
import { backFromEdge, haptic } from './motion';
import { CallButtons, CallCard, callIn } from './calls/CallParts';
import { ringFromNotice } from './calls/callStore';
import { BlockedBar, blockedIn, ClosedRun, ReportDialog } from './Moderation';

// Chat (design/chat.md, 8.1; design/mockups.html, Messaging): one tab, the conversations of every
// server on its left, each server's rooms under their spaces and then the direct messages; the
// conversation on its right, the box to write in at its foot.

type Open = { url: string; chat: string };

/**
 * What a chip's thing is to this person: there to open; in a space of theirs that is not on this
 * device; in a space they are not in; or not found.
 */
export type ChipState = 'here' | 'notHere' | 'noAccess' | 'gone';

/** What Chat asks of the app around it: what a message points at, and what is made from one (design/chat.md, 3.7). */
export interface ChatLinks {
  /** Opens what a chip points at: a note, a list, a task, a board, a card, a collection or a record. */
  open: (href: string) => void;
  stateOf: (href: string) => ChipState;
  /** Asks for a note, a task or a card of the server's spaces; its chip, or null when none was picked. */
  pick: (url: string) => Promise<string | null>;
  /** The chip of what is dragged from the sidebar, by its path; null when it is not in a space of that server. */
  chipOf: (url: string, path: string) => string | null;
  /** New task and New card from a message: its first words, the description that links back to it, and where it is from. */
  toTask: (title: string, description: string, from: string) => void;
  toCard: (title: string, description: string, from: string) => void;
  say: (text: string) => void;
  /** Invite people: the settings of the space, where its invite is; Spaces when none is named. */
  invite: (space: string | null) => void;
  /** Settings › Agents, where an agent is set up to answer. */
  agents: () => void;
  /** Settings › Notifications: a conversation's Default preferences…. */
  notifications: () => void;
  /** Whether a conversation is in Favorites, and Add to favorites or Remove from favorites. */
  starred: (url: string, chat: string) => boolean;
  star: (url: string, chat: string, on: boolean) => void;
}

interface Props {
  snapshot: ChatSnapshot;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  onStatus: (parts: string[] | null) => void;
  links: ChatLinks;
  /** A message's link followed elsewhere, as in a task's description: Chat opens at it. */
  goTo: { href: string; at: number; notified?: boolean } | null;
}

/** How many files a message takes. */
const MAX_FILES = 10;

/** When the last message's link followed from elsewhere was. */
let followedAt = 0;

/** The largest file a server takes, in words: 1 GB, 250 MB. */
const limitText = (mb: number) => (mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb} MB`);

/**
 * Puts words on the clipboard as a copy does, right in the click; with `markdown`, as Markdown too
 * for a note or a message to paste in, as a link copied with its words (design/chat.md, 3.7).
 */
function copy(text: string, markdown?: string): Promise<void> {
  const put = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text);
    if (markdown) event.clipboardData?.setData(MARKDOWN_TYPE, markdown);
    event.preventDefault();
  };
  document.addEventListener('copy', put);
  const done = document.execCommand('copy');
  document.removeEventListener('copy', put);
  return done ? Promise.resolve() : navigator.clipboard.writeText(text);
}

/** The six reactions a message offers first; the rest are found in the full list. */
const QUICK = ['👍', '❤️', '😂', '🎉', '👀', '✅'];

/** A day as the conversation divides it: Today, Yesterday, a weekday this week, else the date. */
/** Messages, and a general room's rooms opened among them, by their day, in order, each day keyed by itself. */
function daysOf(told: Told[]): { key: string; told: Told[] }[] {
  const days: { key: string; told: Told[] }[] = [];
  for (const each of told) {
    const key = new Date(each.at).toDateString();
    if (days.at(-1)?.key === key) days.at(-1)!.told.push(each);
    else days.push({ key, told: [each] });
  }
  return days;
}

/** A message's day and time in full, as its time shows when the pointer is on it: Tuesday, November 11, 2026, 11:05 PM. */
function fullTime(at: number): string {
  return new Date(at).toLocaleString(locale(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** What a quote of a message says: its words, or what kind of file it is. */
function quoteText(text: string, file: string | null): string {
  const words = plainText(text);
  if (words) return words;
  if (file?.startsWith('image/')) return t('chat.photo');
  if (file?.startsWith('audio/')) return t('chat.voice');
  return file ? t('chat.file') : '';
}

/** The line under the person's message for an agent it woke (design/agent-wake.md 13). */
function wokeLine(woke: Woke): string {
  const name = { name: woke.name };
  if (woke.state === 'again') {
    const n = Math.max(1, Math.round(((woke.again ?? Date.now()) - Date.now()) / 60_000));
    return n === 1 ? t('chat.wakeAgainMinute', name) : t('chat.wakeAgainMinutes', { ...name, n: String(n) });
  }
  return t(woke.state === 'sending' ? 'chat.wakeSending' : woke.state === 'sent' ? 'chat.wakeSent' : woke.state === 'working' ? 'chat.wakeWorking' : woke.state === 'late' ? 'chat.wakeLate' : 'chat.notReached', name);
}

export function ChatView({ snapshot, menu, onStatus, links, goTo }: Props) {
  const [open, setOpen] = useState<Open | null>(lastOpen);
  // In a narrow window the list and the conversation take turns.
  const [listShown, setListShown] = useState(false);
  // The message a link opened Chat at, brought into sight once its conversation is on screen.
  const [target, setTarget] = useState<{ message: string; at: number } | null>(null);
  // New room, Browse rooms and New message, for a server, from the list's headings.
  const [making, setMaking] = useState<{ kind: 'newRoom' | 'browse'; url: string; space: string | null } | { kind: 'newMessage'; url: string } | null>(null);
  /** A conversation of a server: one this person is in, or a room read from Browse rooms. */
  const found = (server: ChatServer | undefined, id: string) => server?.chats.find((each) => each.id === id && !each.hidden) ?? (server?.visiting?.id === id ? server.visiting : undefined);
  const server = open ? snapshot.servers.find((each) => each.url === open.url) : undefined;
  const chat = open ? found(server, open.chat) : undefined;
  // The first conversation there is, when the one last open is not there any more.
  const first = snapshot.servers.flatMap((each) => each.chats.filter((c) => !c.hidden && c.archived === null && !c.meeting).map((c) => ({ url: each.url, chat: c.id }))).at(0);
  const shown: Open | null = chat ? open : (first ?? null);
  const shownServer = shown ? snapshot.servers.find((each) => each.url === shown.url) : undefined;
  const shownChat = shown ? found(shownServer, shown.chat) : undefined;

  // Search (design/chat.md, 7): what is typed in the list's box and what narrows it. The results
  // take the conversation's place while they are open; a message opened from them closes them,
  // and the words stay in the box.
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<HitFilters>({});
  const [finding, setFinding] = useState(false);
  const [selected, setSelected] = useState(0);
  const { hits, state, more } = useMessageSearch(query, filters, finding);
  const self = useRef<HTMLDivElement>(null);
  const listBox = useRef<HTMLInputElement>(null);
  const headBox = useRef<HTMLInputElement>(null);
  useEffect(() => setSelected(0), [query, JSON.stringify(filters)]);
  // Who and which rooms have what is typed in their names, in the list's place (design/chat.md 39); under them the row that looks in the messages.
  const narrowed = !!(filters.in || filters.from || filters.has || filters.date);
  const named = query.trim() && !narrowed ? findByName(snapshot.servers, query) : null;
  const rows = named ? [...named.people, ...named.rooms] : [];
  const [at, setAt] = useState(0);
  useEffect(() => setAt(0), [query]);
  const openFound = (found: Found) => {
    clearSearch();
    if (found.chat) openRow({ url: found.server.url, chat: found.chat.id });
    else write(found.server.url, found.person.id);
  };
  const write = (url: string, person: string) => void store.server(url)?.direct([person]).then((made) => pick({ url, chat: made.id }), () => links.say(t('chat.notChanged')));
  /** Too narrow for the list and the conversation side by side: the box goes over the results. */
  const narrow = () => (self.current?.clientWidth ?? 1000) <= 600;
  const focusBox = () => requestAnimationFrame(() => (narrow() ? headBox : listBox).current?.focus());
  const clearSearch = () => {
    setQuery('');
    setFilters({});
    setFinding(false);
  };
  /** A message found: its conversation opens at it; one not on the list, archived or hidden, is read. */
  const openHit = (hit: Hit) => {
    setFinding(false);
    const server = snapshot.servers.find((each) => each.url === hit.url);
    if (!server?.chats.some((each) => each.id === hit.chat.id && !each.hidden)) store.server(hit.url)?.visit(hit.chat);
    pick({ url: hit.url, chat: hit.chat.id });
    setTarget({ message: hit.message.id, at: Date.now() });
  };
  /** The magnifier over a conversation: the search opens in it. */
  const searchIn = (url: string, chat: ChatInfo, me: string) => {
    setQuery('');
    setFilters({ in: { url, chat: chat.id, name: chat.kind === 'public' ? `#${chat.name}` : titleOf(chat, me) } });
    setFinding(true);
    focusBox();
  };
  const searchKeys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      if (finding) setFinding(false);
      else if (query || narrowed) clearSearch();
      else return;
    } else if (event.key === 'ArrowDown') {
      if (!finding && named) setAt((at) => Math.min(at + 1, rows.length));
      else if (!finding) setFinding(true);
      else setSelected((at) => Math.min(at + 1, Math.max(0, hits.length - 1)));
    } else if (event.key === 'ArrowUp') (finding ? setSelected : setAt)((at) => Math.max(at - 1, 0));
    else if (event.key === 'Enter') {
      if (!finding && rows[at]) openFound(rows[at]!);
      else if (finding && hits[selected]) openHit(hits[selected]!);
      else setFinding(true);
    } else return;
    event.preventDefault();
  };
  const searchBox = (ref: RefObject<HTMLInputElement | null>, className: string) => (
    <label className={className}>
      <Icon name="search" />
      <input
        ref={ref}
        value={query}
        placeholder={filters.in ? t('chat.searchIn', { name: filters.in.name }) : t(ref === listBox ? 'chat.findAny' : 'chat.searchMessages')}
        aria-label={t(ref === listBox ? 'chat.findAny' : 'chat.searchMessages')}
        onChange={(event) => {
          setQuery(event.target.value);
          // The list's box finds people and rooms first; over the results, or once narrowed, it is the messages'.
          setFinding(narrowed || ref === headBox);
        }}
        onFocus={() => narrowed && setFinding(true)}
        onKeyDown={searchKeys}
      />
      {(query || finding) && (
        <button type="button" className="x" title={t('search.clear')} aria-label={t('search.clear')} onMouseDown={(event) => event.preventDefault()} onClick={clearSearch}>
          <Icon name="close" />
        </button>
      )}
    </label>
  );

  useEffect(() => {
    // The results on screen, no conversation is.
    const viewing = finding ? null : shown;
    store.setViewing(viewing);
    return () => store.setViewing(null);
  }, [shown?.url, shown?.chat, finding]);

  useEffect(() => {
    if (!shownChat || !shownServer) return onStatus(null);
    onStatus(shownChat.kind === 'direct' ? [titleOf(shownChat, shownServer.me)] : shownChat.general ? [`#${shownChat.name}`] : [`#${shownChat.name}`, t('count.people', { count: shownChat.members.length })]);
  }, [shownChat?.id, shownChat?.name, shownChat?.members.length]);

  const pick = (next: Open) => {
    setFinding(false);
    setOpen(next);
    keepOpen(next.url, next.chat);
    setListShown(false);
    // A room read without being in it is left when another conversation opens.
    // As the store has it now: the one opening may have just been given to it.
    for (const each of snapshot.servers) {
      const one = store.server(each.url);
      if (one?.state.visiting && !(each.url === next.url && one.state.visiting.id === next.chat)) one.visit(null);
    }
  };
  /** A conversation from a window: one this person is in opens; a room they are not in is read. */
  const openFrom = (url: string, chat: ChatInfo) => {
    setMaking(null);
    const server = snapshot.servers.find((each) => each.url === url);
    if (!server?.chats.some((each) => each.id === chat.id && !each.hidden)) store.server(url)?.visit(chat);
    pick({ url, chat: chat.id });
  };
  /** A row of the list: a conversation opens; a room not joined is read. */
  const openRow = (next: Open) => {
    const room = snapshot.servers.find((each) => each.url === next.url)?.joinable.find((each) => each.id === next.chat);
    if (room) openFrom(next.url, room);
    else pick(next);
  };
  /** The + of a heading in the list: a space's New room… and Browse rooms…; Direct's opens New message. */
  const addMenu = (event: MouseEvent, url: string, space: string | null) => {
    if (space === null) return setMaking({ kind: 'newMessage', url });
    menu(event, [
      { label: t('chat.newRoomDots'), icon: 'plus', run: () => setMaking({ kind: 'newRoom', url, space }) },
      { label: t('chat.browseRoomsDots'), icon: 'search', run: () => setMaking({ kind: 'browse', url, space }) },
    ]);
  };
  /** The list's ground: a message or a room on the server of the conversation open, else on the first. */
  const listGround = useGround(() => {
    const server = shownServer ?? snapshot.servers[0];
    const rooms = server ? spacesOf(server) : [];
    const space = shownChat?.space ?? null;
    return [
      ...(server ? [{ label: t('chat.newMessageDots'), icon: 'pen' as const, run: () => setMaking({ kind: 'newMessage', url: server.url }) }] : []),
      ...(server && rooms.length > 0
        ? [
            { label: t('chat.newRoomDots'), icon: 'plus' as const, run: () => setMaking({ kind: 'newRoom', url: server.url, space }) },
            { label: t('chat.browseRoomsDots'), icon: 'search' as const, run: () => setMaking({ kind: 'browse', url: server.url, space }) },
          ]
        : []),
      { label: t('menu.settings'), icon: 'cog', apart: !!server, run: links.notifications },
    ];
  });
  const makingServer = making ? snapshot.servers.find((each) => each.url === making.url) : undefined;
  // Settings… from a conversation's menu in the list: it opens, with its Settings over it.
  const [settingsAsked, setSettingsAsked] = useState<{ url: string; chat: string; at: number } | null>(null);
  const [leaving, setLeaving] = useState<{ url: string; chat: ChatInfo } | null>(null);
  const leave = (url: string, chat: ChatInfo) => {
    setLeaving(null);
    void store.server(url)?.leave(chat.id).catch(() => links.say(t('chat.notChanged')));
  };
  /** A conversation's right click in the list (design/chat-settings.html). */
  const rowMenu = (event: MouseEvent, server: ChatServer, chat: ChatInfo) => {
    event.preventDefault();
    menu(
      event,
      conversationMenu({
        server,
        chat,
        starred: links.starred(server.url, chat.id),
        onSettings: () => {
          openRow({ url: server.url, chat: chat.id });
          setSettingsAsked({ url: server.url, chat: chat.id, at: Date.now() });
        },
        onStar: (on) => links.star(server.url, chat.id, on),
        onPrefs: links.notifications,
        // A private room asks first, as one is brought back into it by someone in it.
        onLeave: () => (chat.kind === 'private' ? setLeaving({ url: server.url, chat }) : leave(server.url, chat)),
        say: links.say,
      }),
    );
  };

  /** A message's link: its conversation opens at it; one not there for this person says so. */
  const follow = (href: string) => {
    const link = parseChatLink(href);
    if (!link) return;
    const server = snapshot.servers.find((each) => each.url === link.server);
    const there = server?.chats.find((each) => each.id === link.chat) ?? (server?.visiting?.id === link.chat ? server.visiting : undefined);
    if (!there && !server?.joinable.some((each) => each.id === link.chat)) return links.say(t('chat.linkGone'));
    openRow({ url: link.server, chat: link.chat });
    // A conversation's own link opens it where it was left.
    if (link.message) setTarget({ message: link.message, at: Date.now() });
  };
  const goToReady = goTo ? canOpen(snapshot.servers, parseChatLink(goTo.href)) : false;
  useEffect(() => {
    // Once each, when its conversation can open: Chat opened again later does not go back to it.
    if (!goTo || goTo.at <= followedAt || !goToReady) return;
    followedAt = goTo.at;
    follow(goTo.href);
    // A call's notification in a browser (design/calls.md 8.7): it rings here if it still rings, its Accept comes into it; else it has ended.
    const link = parseChatLink(goTo.href);
    if (goTo.notified && link && !link.message) void ringFromNotice(link.server, link.chat).then((rings) => rings || links.say(t('call.hasEnded')));
  }, [goTo?.at, goToReady]);

  return (
    <div ref={self} className={`chat${listShown ? ' list-shown' : ''}`}>
      <ChatList
        servers={snapshot.servers}
        open={finding ? null : shown}
        onOpen={openRow}
        onMenu={rowMenu}
        onAdd={addMenu}
        onWrite={write}
        found={named && <FoundList {...named} at={finding ? rows.length : at} many={snapshot.servers.length > 1} query={query.trim()} onOpen={openFound} onMessages={() => setFinding(true)} />}
        box={searchBox(listBox, 'ch-find')}
        menu={menu}
        onGround={listGround}
      />
      {finding ? (
        <ChatResults
          query={query}
          filters={filters}
          onFilters={setFilters}
          hits={hits}
          state={state}
          more={more}
          selected={selected}
          onSelect={setSelected}
          onOpen={openHit}
          servers={snapshot.servers}
          menu={menu}
          box={searchBox(headBox, 'ch-find')}
          onList={() => {
            setFinding(false);
            setListShown(true);
          }}
        />
      ) : shownServer && shownChat ? (
        <Conversation
          key={`${shownServer.url} ${shownChat.id}`}
          server={shownServer}
          chat={shownChat}
          menu={menu}
          links={links}
          target={target}
          {...(settingsAsked?.url === shownServer.url && settingsAsked.chat === shownChat.id && { settingsAt: settingsAsked.at })}
          onFollow={follow}
          onList={() => setListShown(true)}
          onSearch={() => searchIn(shownServer.url, shownChat, shownServer.me)}
          onGround={(event) => rowMenu(event, shownServer, shownChat)}
        />
      ) : (
        <div className="chat-conv chat-none">
          <Icon name="chat" />
          <p>{snapshot.servers.length ? t('chat.pick') : t('chat.loading')}</p>
        </div>
      )}
      {making?.kind === 'newRoom' && makingServer && (
        <NewRoomDialog server={makingServer} space={making.space} onDone={(made) => openFrom(making.url, made)} onClose={() => setMaking(null)} />
      )}
      {making?.kind === 'browse' && makingServer && (
        <BrowseRoomsDialog
          server={makingServer}
          space={making.space}
          onOpen={(room) => openFrom(making.url, room)}
          onNewRoom={(space) => setMaking({ kind: 'newRoom', url: making.url, space })}
          onClose={() => setMaking(null)}
        />
      )}
      {making?.kind === 'newMessage' && makingServer && <NewMessageDialog server={makingServer} onDone={(made) => openFrom(making.url, made)} onClose={() => setMaking(null)} />}
      {leaving && (
        <ConfirmDialog
          title={t('chat.leaveTitle', { name: `#${leaving.chat.name}` })}
          message={t('chat.leaveText')}
          action={t('chat.leaveRoom')}
          danger
          onConfirm={() => leave(leaving.url, leaving.chat)}
          onClose={() => setLeaving(null)}
        />
      )}
    </div>
  );
}

/** What the list's box has found: people, then rooms, each with its space, and last the row that looks in the messages. */
function FoundList({ people, rooms, at, many, query, onOpen, onMessages }: {
  people: Found[];
  rooms: Found[];
  /** The row Enter opens. */
  at: number;
  /** Whether there is more than one server, for a direct message to say whose it is. */
  many: boolean;
  query: string;
  onOpen: (found: Found) => void;
  onMessages: () => void;
}) {
  const inSight = (on: boolean) => (on ? (row: HTMLElement | null) => row?.scrollIntoView({ block: 'nearest' }) : undefined);
  const row = (found: Found, index: number) => (
    <button type="button" role="option" aria-selected={index === at} key={`${found.server.url} ${found.chat?.id ?? found.person!.id}`} ref={inSight(index === at)} className={index === at ? 'chat-row on' : 'chat-row'} onClick={() => onOpen(found)}>
      {found.chat ? leadOf(found.chat, found.server) : <Face id={found.person.id} name={found.name} size="sm" online={found.server.active.includes(found.person.id)} />}
      <span className="nm">{found.name}</span>
      <span className="sb">{found.person ? t('chat.sayHello', { space: found.person.space }) : found.chat.kind !== 'direct' ? found.chat.spaceName : many ? hostOf(found.server.url) : ''}</span>
    </button>
  );
  return (
    <div className="chat-found" role="listbox" aria-label={t('chat.found')}>
      {people.length > 0 && <div className="chat-grp">{t('chat.people')}</div>}
      {people.map((each, index) => row(each, index))}
      {rooms.length > 0 && <div className="chat-grp">{t('chat.chip.rooms')}</div>}
      {rooms.map((each, index) => row(each, people.length + index))}
      <div className="chat-grp">{t('chat.messages')}</div>
      <button type="button" role="option" aria-selected={at === people.length + rooms.length} ref={inSight(at === people.length + rooms.length)} className={at === people.length + rooms.length ? 'chat-row on' : 'chat-row'} onClick={onMessages}>
        <Icon name="search" />
        <span className="nm">{t('chat.searchFor', { query })}</span>
      </button>
    </div>
  );
}

/** A computer's chips: the list is already parted into rooms and direct messages (design/chat.md 30.1). */
const DESK_CHIPS: Chip[] = ['all', 'unread'];
/** How many direct messages show before All direct messages. */
const LATEST_DIRECT = 10;

/**
 * The conversations: each server's rooms under their spaces by name, then its direct messages, the
 * latest first (design/chat.md 25 and 30). Over them a space is chosen, and All or Unread; a heading
 * folds, keeping its unread ones in sight; Direct shows the latest ten and the rest on asking.
 */
function ChatList({ servers, open, onOpen, onMenu, onAdd, onWrite, found, box, menu, onGround }: {
  servers: ChatServer[];
  open: Open | null;
  onOpen: (open: Open) => void;
  /** A conversation's right click: its menu. */
  onMenu: (event: MouseEvent, server: ChatServer, chat: ChatInfo) => void;
  /** The + of a space's heading, or of Direct's (space null). */
  onAdd: (event: MouseEvent, url: string, space: string | null) => void;
  /** Someone to write to, with no direct message yet: it opens. */
  onWrite: (url: string, person: string) => void;
  /** What the box has found by name, in the conversations' place; null with nothing typed. */
  found: ReactNode;
  /** The box to find people, rooms and messages in, at the top. */
  box: ReactNode;
  menu: Props['menu'];
  /** A right click under the conversations. */
  onGround: (event: MouseEvent) => void;
}) {
  const [chip, setChip] = useState(() => loadChip(DESK_CHIPS));
  const [kept, setKept] = useState(loadSpace);
  const [folded, setFolded] = useState(loadFolded);
  const [allDirect, setAllDirect] = useState(false);
  const many = servers.length > 1;
  const choices = spaceChoices(servers);
  const where = chosen(kept, choices);
  const fold = (key: string) => {
    const next = new Set(folded);
    if (!next.delete(key)) next.add(key);
    setFolded(next);
    saveFolded(next);
  };
  const quiet = (chat: ChatInfo) => chat.notify === 'off' || (chat.mutedUntil !== undefined && chat.mutedUntil > Date.now());
  const row = (server: ChatServer, chat: ChatInfo) => {
    const on = open?.url === server.url && open.chat === chat.id;
    const muted = chat.mutedUntil !== undefined && chat.mutedUntil > Date.now() ? chat.mutedUntil : null;
    const off = chat.joined && (chat.notify === 'off' || muted !== null);
    const unread = chat.unread > 0 && !off && !on;
    const draft = !on && draftOf(server.url, chat.id).trim() !== '';
    // An archived room shows only while it is open; one not joined is faint, with a dot while it is new.
    const peek = chat.archived !== null;
    const away = !peek && !chat.joined;
    return (
      <button type="button" key={chat.id} className={`chat-row${on ? ' on' : ''}${unread ? ' un' : ''}${off ? ' off' : ''}${peek ? ' peek' : away ? ' away' : ''}`} onClick={() => onOpen({ url: server.url, chat: chat.id })} onContextMenu={(event) => onMenu(event, server, chat)}>
        {leadOf(chat, server)}
        <span className="nm">{titleOf(chat, server.me)}</span>
        {server.calls && callIn(server, chat.id) && (
          <span className="vc-live" title={t('call.inProgress')}>
            <Icon name="phone" />
          </span>
        )}
        {chat.alerts > 0 && !on ? (
          <span className="n">{chat.alerts}</span>
        ) : muted !== null ? (
          <span className="until">{t('chat.until', { time: untilOf(muted) })}</span>
        ) : off ? (
          <Icon name="bellOff" />
        ) : away ? (
          !on && isNewRoom(server.url, chat) && <i className="fresh" role="img" title={t('chat.newRoom')} aria-label={t('chat.newRoom')} />
        ) : draft ? (
          <span className="dr">{t('chat.draft')}</span>
        ) : null}
      </button>
    );
  };
  const heading = (name: string, url: string, space: string | null, key: string) => (
    <div className="chat-grp">
      <button type="button" className="gname" aria-expanded={!folded.has(key)} onClick={() => fold(key)}>
        <Icon name="chevron" />
        <span>{name}</span>
      </button>
      <button type="button" className="gadd" title={space === null ? t('chat.newMessageDots') : t('chat.add')} aria-label={space === null ? t('chat.newMessageDots') : t('chat.add')} onClick={(event) => onAdd(event, url, space)}>
        <Icon name="plus" />
      </button>
    </div>
  );
  const pickSpace = (next: Where | null) => {
    setKept(next);
    saveSpace(next);
  };
  // shortcut: a menu's items are keyed by their label, so two servers' spaces of one name share one; name them apart when that is met.
  const spacesMenu = (event: MouseEvent) =>
    menu(event, [
      { label: t('chat.allSpaces'), checked: !where, run: () => pickSpace(null) },
      ...choices.map((each, index) => ({
        label: each.name,
        apart: index === 0 || each.url !== choices[index - 1]!.url,
        heading: many && (index === 0 || each.url !== choices[index - 1]!.url) ? hostOf(each.url) : undefined,
        count: each.alerts,
        checked: where?.url === each.url && where.space === each.space,
        run: () => pickSpace({ url: each.url, space: each.space }),
      })),
    ]);
  const lists = servers
    .filter((server) => !where || server.url === where.url || server.chats.some((chat) => open?.url === server.url && open.chat === chat.id))
    .map((server) => {
      const isOpen = (chat: ChatInfo) => open?.url === server.url && open.chat === chat.id;
      const all = [...server.chats.filter((chat) => !chat.hidden && (chat.archived === null || isOpen(chat))), ...server.joinable];
      if (server.visiting && isOpen(server.visiting) && !all.some((chat) => chat.id === server.visiting!.id)) all.push(server.visiting);
      // The open one stays whatever the chips and the space say.
      const shown = all.filter((chat) => isOpen(chat) || (within(where, server, chat) && fits(chat, chip)));
      // A folded heading keeps what is unread and tells in sight, a new room, and the open one.
      const inSight = (key: string, chats: ChatInfo[]) => (folded.has(key) ? chats.filter((chat) => isOpen(chat) || (chat.unread > 0 && !quiet(chat)) || isNewRoom(server.url, chat)) : chats);
      const spaces = new Map<string, { name: string; chats: ChatInfo[] }>();
      if (where?.url === server.url) {
        const choice = choices.find((each) => each.url === where.url && each.space === where.space);
        spaces.set(where.space, { name: choice?.name ?? where.space, chats: [] });
      }
      for (const chat of shown) {
        if (chat.kind === 'direct' || !chat.space) continue;
        const group = spaces.get(chat.space) ?? { name: chat.spaceName || chat.space, chats: [] };
        group.chats.push(chat);
        spaces.set(chat.space, group);
      }
      const directKey = `${server.url} direct`;
      const latest = inSight(directKey, shown.filter((chat) => chat.kind === 'direct').sort((a, b) => (b.last?.at ?? b.createdAt) - (a.last?.at ?? a.createdAt)));
      // The latest ten, and any other that is unread, has a draft or is open.
      const direct = allDirect ? latest : latest.filter((chat, index) => index < LATEST_DIRECT || chat.unread > 0 || isOpen(chat) || draftOf(server.url, chat.id).trim() !== '');
      const directs = all.filter((chat) => chat.kind === 'direct').length;
      // The people to write to: all of a space chosen; else a few, while the direct messages are few.
      const people =
        chip === 'unread' || folded.has(directKey) ? [] : where?.url === server.url ? notWrittenTo(server, where.space) : where || directs > LATEST_DIRECT ? [] : notWrittenTo(server).slice(0, 5);
      const groups = [...spaces]
        .sort(([, a], [, b]) => a.name.localeCompare(b.name))
        .map(([space, group]) => ({ space, key: `${server.url} ${space}`, name: group.name, chats: group.chats }))
        // Unread leaves out a heading with nothing under it; a space chosen, the open one's alone stays.
        .filter((group) => (chip === 'all' && (!where || (where.url === server.url && where.space === group.space))) || group.chats.length > 0);
      const showDirect = (chip === 'all' && (!where || where.url === server.url)) || direct.length > 0;
      return { server, groups, inSight, direct, more: latest.length - direct.length, people, showDirect };
    });
  if (found)
    return (
      <nav className="chat-list" aria-label={t('chat.title')}>
        {box}
        {found}
      </nav>
    );
  const nothing = chip === 'unread' && lists.every((each) => each.groups.every((group) => group.chats.length === 0) && each.direct.length === 0);
  return (
    <nav className="chat-list" aria-label={t('chat.title')} onContextMenu={onGround}>
      {box}
      <div className="chat-chips">
        {choices.length > 1 && (
          <button type="button" className={where ? 'spc on' : 'spc'} aria-haspopup="menu" onClick={spacesMenu}>
            <span className="nm">{where ? (choices.find((each) => each.url === where.url && each.space === where.space)?.name ?? '') : t('chat.allSpaces')}</span>
            {alertsElsewhere(servers, where) && <i className="dot" title={t('chat.unreadElsewhere')} aria-label={t('chat.unreadElsewhere')} />}
            <Icon name="chevron" />
          </button>
        )}
        <span className="tabs" role="tablist" aria-label={t('chat.show')}>
          {DESK_CHIPS.map((each) => (
            <button
              type="button"
              role="tab"
              key={each}
              aria-selected={each === chip}
              onClick={() => {
                setChip(each);
                saveChip(each);
              }}
            >
              {t(`chat.chip.${each}`)}
            </button>
          ))}
        </span>
      </div>
      <NotifyBanner />
      {nothing && <p className="chat-none">{t('chat.caughtUp')}</p>}
      {lists.map(({ server, groups, inSight, direct, more, people, showDirect }) => (
        <div key={server.url} className="chat-server">
          {groups.map((group) => (
            <div key={group.space} className={folded.has(group.key) ? 'chat-group folded' : 'chat-group'}>
              {heading(group.name, server.url, group.space, group.key)}
              {inSight(group.key, group.chats.sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name))).map((chat) => row(server, chat))}
            </div>
          ))}
          {showDirect && (
            <div className={folded.has(`${server.url} direct`) ? 'chat-group direct folded' : 'chat-group direct'}>
              {heading(many ? t('chat.directMessagesOn', { server: hostOf(server.url) }) : t('chat.directMessages'), server.url, null, `${server.url} direct`)}
              {direct.map((chat) => row(server, chat))}
              {more > 0 && (
                <button type="button" className="chat-row more" onClick={() => setAllDirect(true)}>
                  <span className="ic2">
                    <Icon name="people" />
                  </span>
                  <span className="nm">{t('chat.allDirect')}</span>
                  <span className="sb">{t('chat.nMore', { count: more })}</span>
                </button>
              )}
              {/* The people to write to with no direct message yet. */}
              {people.map((person) => (
                <button type="button" key={person.id} className="chat-row" onClick={() => onWrite(server.url, person.id)}>
                  <Face id={person.id} name={person.name} size="sm" online={server.active.includes(person.id)} />
                  <span className="nm">{person.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}

/** On a phone the conversation is a page (design/chat.md, 8.2): its bar goes back to Chat, and ⓘ opens its Info page. */
export interface PhoneMode {
  back: string;
  onBack: () => void;
  onInfo?: () => void;
  /** Over a call (design/calls.md 5.2): the bar's name, "Chat", in place of the conversation's, with no Info nor calls. */
  title?: string;
}

/** One conversation: its head, its messages with the days between them and the line before what is new, and the box to write in. */
/** When a photo's Reply or Forward, chosen in Info, was last done here. */
let actedAt = 0;

export function Conversation({ server, chat, menu, links, target, settingsAt, onFollow, onList, onSearch, onGround, phone, inCall }: {
  server: ChatServer;
  chat: ChatInfo;
  menu: Props['menu'];
  links: ChatLinks;
  target: { message: string; at: number; act?: PhotoAct } | null;
  /** When its Settings were asked for from the list's menu: they open. */
  settingsAt?: number;
  /** The magnifier over it: the search opens in it. */
  onSearch?: () => void;
  /** A right click between its messages: its menu, as in the list. */
  onGround?: (event: MouseEvent) => void;
  onFollow: (href: string) => void;
  onList: () => void;
  phone?: PhoneMode;
  /** Beside a call's pictures (design/calls.md 2.5): its head is the call's Chat, which closes it. */
  inCall?: () => void;
}) {
  const right = useRightClick();
  const one = store.server(server.url);
  // Made again only as a name changes: a read or a turn makes the chats anew, and every message would be drawn again.
  const names = server.chats.flatMap((each) => each.members.map((person) => `${person.id} ${person.name}`)).join('\n');
  const nameOf = useMemo(() => namesOf(server), [names]);
  const messages = server.messages[chat.id] ?? [];
  const pending = server.pending.filter((each) => each.chat === chat.id);
  const scroller = useRef<HTMLDivElement>(null);
  // Where what is new starts, as it was when the conversation opened: the line stays while it is
  // read. Come back to, as a phone's app is opened again or from a notification while it stayed
  // open, it goes where what came meanwhile starts, or away: read before what is on screen is read.
  const newAt = (now: ChatInfo) => (now.joined && now.readSeq < now.lastSeq ? now.readSeq + 1 : null);
  const [newFrom, setNewFrom] = useState(() => newAt(chat));
  const chatNow = useRef(chat);
  chatNow.current = chat;
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && setNewFrom(newAt(chatNow.current));
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  // In a room, the messages of someone blocked that were opened here, by their ids.
  const [opened, setOpened] = useState<string[]>([]);
  // Made anew as a message not sent goes back in the box to write in.
  const [rewritten, setRewritten] = useState(0);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  // The Info window, at a tab; and a room read without being in it, joined.
  const [info, setInfo] = useState<InfoTab | null>(null);
  useEffect(() => {
    if (settingsAt) setInfo('about');
  }, [settingsAt]);
  const [joining, setJoining] = useState(false);
  const join = async (room = chat.id) => {
    setJoining(true);
    try {
      await one?.join(room);
    } catch {
      links.say(t('chat.notChanged'));
    }
    setJoining(false);
  };
  const [reacting, setReacting] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  // On a phone: a message held, lifted over the dimmed page as it showed.
  /** On a phone: the message whose reactions are shown with who put them on. */
  const [reacted, setReacted] = useState<ChatMessage | null>(null);
  const [lifted, setLifted] = useState<{ message: ChatMessage; html: string; top: number; image?: ChatFile } | null>(null);
  // A photo opened: its message's at first, then all of the conversation's around it.
  const [photos, setPhotos] = useState<{ of: string; at: number; list: Photo[] } | null>(null);
  // Files dragged over the conversation go in the box to write in.
  const [dropping, setDropping] = useState(false);
  const addFiles = useRef<((files: File[]) => void) | null>(null);
  const atEnd = useRef(true);
  const placed = useRef(false);
  const lastSeq = messages.at(-1)?.seq ?? 0;
  // Only a part is drawn, three pages at most (a device keeps 500 a conversation, and all drawn stutter on a
  // phone): from `from` to `to`, its end while `to` is null. Opened, the last page, or a page from a little before
  // the New line; scrolled, a page more that way, and past three the farthest page is let go.
  const [win, setWin] = useState<{ from: number; to: number | null } | null>(null);
  const winNow = useRef(win);
  winNow.current = win;
  let start = Math.max(0, messages.length - PAGE);
  let end = messages.length;
  if (win) {
    start = Math.max(0, messages.findIndex((message) => message.seq >= win.from));
    const after = win.to === null ? -1 : messages.findIndex((message) => message.seq > win.to!);
    if (after >= 0) end = after;
  } else if (newFrom !== null) {
    const at = messages.findIndex((message) => message.seq >= newFrom);
    if (at >= 0 && at - 5 < start) {
      start = Math.max(0, at - 5);
      end = Math.min(messages.length, start + PAGE);
    }
  }
  // At the end, what comes is drawn under it and the top is let go: many come at once after a time away.
  if (end === messages.length && atEnd.current && end - start > CAP) start = end - CAP;
  if (messages.length) {
    const want = { from: messages[start]!.seq, to: end === messages.length ? null : messages[end - 1]!.seq };
    if (!win || win.from !== want.from || win.to !== want.to) setWin(want);
  }
  const shown = messages.slice(start, end);
  // Nothing before what is drawn: the conversation's beginning is over it.
  const whole = start === 0 && (server.older[chat.id] === false || (messages[0]?.seq ?? 1) <= 1);
  // Its messages not read yet, the rooms opened wait for them.
  const rooms = messages.length || chat.lastSeq === 0 ? roomsTold(server, chat) : [];
  // The message read at the top of the conversation as the part drawn changes, and where it was: it stays there.
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const loading = useRef(false);

  useEffect(() => {
    void one?.open(chat.id);
  }, [chat.id]);

  // Opened at a message: the conversation is not put at its end while it is brought into sight.
  const aiming = useRef(false);
  useEffect(() => {
    if (!target) return;
    aiming.current = true;
    void jump(target.message, false).finally(() => {
      aiming.current = false;
      placed.current = true;
    });
    // Once: the page keeps its target, and is drawn anew as one comes back to it.
    if (target.act && target.act !== 'show' && target.at > actedAt) {
      actedAt = target.at;
      void actOn(target.act, target.message);
    }
  }, [target?.at]);

  // Opened at the New line, it is kept there as the box takes its size (an app still laying itself out), until
  // the reader scrolls: kept by its foot, what came under the line stayed under the box. Where it is from the box's top.
  const atLine = useRef<number | null>(null);
  const toLine = (box: HTMLElement, line: HTMLElement) => {
    box.scrollTop = Math.max(0, box.scrollTop + line.getBoundingClientRect().top - box.getBoundingClientRect().top - 80);
    atLine.current = line.getBoundingClientRect().top - box.getBoundingClientRect().top;
    // What is new all in sight: the end, and what comes next is shown too.
    atEnd.current = winNow.current?.to === null && box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  };

  // On opening: at the line before what is new, else at the end. After that, at the end while it was there, and after a message of one's own.
  const sentCount = useRef(pending.length);
  useLayoutEffect(() => {
    const box = scroller.current;
    const sent = pending.length > sentCount.current;
    sentCount.current = pending.length;
    if (sent) {
      atEnd.current = true;
      atLine.current = null;
      // Written away from the end, the conversation goes back to it, as the message shows there.
      if (winNow.current && winNow.current.to !== null) live();
    }
    if (!box || !messages.length || aiming.current) return;
    if (!placed.current) {
      placed.current = true;
      const line = box.querySelector<HTMLElement>('.ch-new');
      if (line) toLine(box, line);
      else {
        atEnd.current = true;
        box.scrollTop = box.scrollHeight;
      }
      return;
    }
    if (atEnd.current) box.scrollTop = box.scrollHeight;
    // Any message changed, not only one more: a reaction or an edit on the last makes it longer. The
    // New line too: put in on coming back, over what came meanwhile, it pushed the last message under the box.
    // And the line under one's message of the agent it woke (design/agent-wake.md 13), and Seen under one's
    // last on a phone, else they show under the box.
  }, [messages, pending.length, lastSeq, newFrom, server.woken, win, chat.reads, rooms.length]);

  // Made smaller (a phone's keyboard, the box written in growing) or longer (a picture come in): still at the end if it was,
  // else what was right over the box to write in stays there, as a keyboard coming up pushes the conversation up.
  const height = useRef(0);
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    const keep = () => {
      const was = height.current;
      height.current = box.clientHeight;
      if (!placed.current || aiming.current) return;
      // At the end before the change, by where it was, not only by the last scroll: an iPhone's keyboard coming
      // up could leave that saying otherwise, and the end went under it. Made taller, the browser has pulled it up already.
      const wasEnd = was > 0 && winNow.current?.to === null && box.scrollHeight - box.scrollTop - Math.max(was, box.clientHeight) < 40;
      const line = atLine.current !== null && box.querySelector<HTMLElement>('.ch-new');
      if (atEnd.current || wasEnd) {
        atEnd.current = true;
        box.scrollTop = box.scrollHeight;
        // Kept at the New line only as the box grows: a keyboard coming up keeps what is over the box to write in.
      } else if (line && box.clientHeight >= was) toLine(box, line);
      else if (was) box.scrollTop += was - box.clientHeight;
    };
    const watch = new ResizeObserver(keep);
    watch.observe(box);
    box.addEventListener('load', keep, true);
    box.addEventListener('loadedmetadata', keep, true);
    return () => {
      watch.disconnect();
      box.removeEventListener('load', keep, true);
      box.removeEventListener('loadedmetadata', keep, true);
    };
  }, []);

  // What is on screen at the end, with the window in front, is read.
  const readNow = () => {
    const box = scroller.current;
    if (!box || !lastSeq || !chat.joined || !inFront()) return;
    // The foot of what is drawn is the conversation's end only when the end is drawn.
    if (winNow.current?.to === null && box.scrollHeight - box.scrollTop - box.clientHeight < 40) one?.read(chat.id, lastSeq);
  };
  useEffect(() => {
    readNow();
    window.addEventListener('focus', readNow);
    document.addEventListener('visibilitychange', readNow);
    return () => {
      window.removeEventListener('focus', readNow);
      document.removeEventListener('visibilitychange', readNow);
    };
  }, [lastSeq]);

  // When a finger last left the conversation; while one is on it, Infinity. What scrolls it then, and the glide after, is the reader.
  const touched = useRef(0);
  const onScroll = () => {
    const box = scroller.current;
    if (!box) return;
    // A scroll that comes while it is being made smaller is not the reader's: the resize above keeps it.
    const foot = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (box.clientHeight === height.current) {
      // An iPhone scrolls the conversation up a little on its own, seconds after the box to write in got
      // smaller: kept at the end, it goes back there, unless a finger has just been on it.
      if (phone && atEnd.current && foot > 1 && Date.now() - touched.current > 1500) {
        box.scrollTop = box.scrollHeight;
        return;
      }
      atEnd.current = winNow.current?.to === null && foot < 40;
      // Scrolled by the reader: the New line moved. A page drawn above keeps it where it is.
      const line = atLine.current !== null && box.querySelector<HTMLElement>('.ch-new');
      if (!line || Math.abs(line.getBoundingClientRect().top - box.getBoundingClientRect().top - atLine.current!) > 1) atLine.current = null;
    }
    readNow();
    if (box.scrollTop < box.clientHeight) page(-1);
    else if (foot < box.clientHeight) page(1);
  };
  /** Draws what comes from `from` to `to` of the list as it now is, the message read staying where it is. */
  const draw = (list: ChatMessage[], from: number, to: number) => {
    const box = scroller.current!;
    const top = box.getBoundingClientRect().top;
    const row = [...box.querySelectorAll<HTMLElement>('.ch-m')].find((each) => each.getBoundingClientRect().bottom > top);
    if (row?.dataset.id) anchor.current = { id: row.dataset.id, top: row.getBoundingClientRect().top - top };
    const next = { from: list[from]!.seq, to: to >= list.length ? null : list[to - 1]!.seq };
    winNow.current = next;
    setWin(next);
  };
  /**
   * A page more up (-1) or down (1) of what is here, the farthest let go past three; up past what is here, the
   * server's page before it, asked once at a time and drawn as it comes.
   */
  const page = (way: -1 | 1) => {
    const box = scroller.current;
    const now = winNow.current;
    // As the store has it now: called again as the server's page comes, before it is drawn.
    const list = one?.state.messages[chat.id] ?? messages;
    if (!box || !now || anchor.current || loading.current || jumping.current || !list.length) return;
    const from = list.findIndex((message) => message.seq >= now.from);
    const after = now.to === null ? -1 : list.findIndex((message) => message.seq > now.to!);
    const to = after < 0 ? list.length : after;
    if (from < 0) return;
    if (way > 0) {
      if (to === list.length) return;
      const until = Math.min(list.length, to + PAGE);
      return draw(list, Math.max(from, until - CAP), until);
    }
    if (from > 0) {
      const since = Math.max(0, from - PAGE);
      return draw(list, since, Math.min(to, since + CAP));
    }
    if (!one || one.state.older[chat.id] === false || list[0]!.seq <= 1) return;
    loading.current = true;
    void one.older(chat.id).then(
      () => {
        loading.current = false;
        page(-1);
      },
      () => (loading.current = false),
    );
  };
  /** Too few to scroll, as when messages came to it before it was first opened: no scroll asks for those before them. */
  const fill = () => {
    const box = scroller.current;
    if (box?.clientHeight && box.scrollHeight <= box.clientHeight) page(-1);
  };
  useEffect(fill, [messages, win]);
  /** The end drawn, as a message of one's own is written. */
  const live = () => {
    const list = one?.state.messages[chat.id] ?? messages;
    if (!list.length) return;
    const next = { from: list[Math.max(0, list.length - PAGE)]!.seq, to: null };
    winNow.current = next;
    setWin(next);
  };
  useLayoutEffect(() => {
    const box = scroller.current;
    const was = anchor.current;
    anchor.current = null;
    const row = was && box?.querySelector<HTMLElement>(`[data-id="${CSS.escape(was.id)}"]`);
    if (box && was && row) box.scrollTop += row.getBoundingClientRect().top - box.getBoundingClientRect().top - was.top;
  }, [win]);

  /**
   * Brings a quoted message into sight and marks it a moment; one not here yet is asked for with
   * those around it. A conversation opened at a message is there at once: a phone's page is still
   * coming in from the side then, and a smooth scroll in it does not move.
   */
  const jump = async (id: string, smooth = true) => {
    jumping.current = true;
    // One of someone blocked, asked for, is opened.
    setOpened((now) => (now.includes(id) ? now : [...now, id]));
    try {
      await aim(id, smooth);
    } finally {
      // The scroll it makes is not the reader's: it puts no page more on either side.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          jumping.current = false;
          fill();
        }),
      );
    }
  };
  const jumping = useRef(false);
  const aim = async (id: string, smooth: boolean) => {
    let row = scroller.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (!row && one) {
      let seq = one.state.messages[chat.id]?.find((message) => message.id === id)?.seq;
      if (seq === undefined) {
        try {
          const around = (await one.client.messages(chat.id, { around: id, limit: 40 })).messages;
          one.put(around);
          seq = around.find((message) => message.id === id)?.seq;
        } catch {
          return;
        }
      }
      // Drawn around it, from a little before: drawn first, it would be near the top, where more is put while it is scrolled to.
      const list = one.state.messages[chat.id] ?? [];
      const at = list.findIndex((message) => message.id === id);
      if (seq !== undefined && at >= 0) {
        const since = Math.max(0, at - 20);
        const next = { from: list[since]!.seq, to: since + CAP >= list.length ? null : list[since + CAP - 1]!.seq };
        winNow.current = next;
        setWin(next);
        // What is drawn is another part: a smooth scroll would only pass over what is not there.
        smooth = false;
      }
      // Drawn in a frame or a few, as many messages come with it.
      for (let frame = 0; !row && frame < 10; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        row = scroller.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
      }
    }
    if (!row) return;
    // The conversation alone is scrolled, not what holds it: a phone's page coming in would be moved too.
    const box = scroller.current!;
    const rowAt = row.getBoundingClientRect();
    const top = box.scrollTop + rowAt.top - box.getBoundingClientRect().top - (box.clientHeight - rowAt.height) / 2;
    // Away from the end, new messages do not take the reader there; a message at the end, as a notification's, leaves it there.
    atEnd.current = winNow.current?.to === null && box.scrollHeight - top - box.clientHeight < 40;
    atLine.current = null;
    box.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    setFlash(id);
    window.setTimeout(() => setFlash(null), 1600);
  };

  const mine = (message: ChatMessage) => message.author === server.me && !message.agent && !message.guest && !message.webhook;
  /** Where a message is, as its link back and Forward name it: #dev, or a direct message. */
  const where = chat.kind === 'direct' ? t('chat.aDirect') : `#${chat.name}`;
  /** A task or a card from a message: its first line, and its words with a link back to it under them. */
  const made = (message: ChatMessage) => {
    const first = plainText(message.body.split('\n').find((line) => line.trim()) ?? '') || message.files[0]?.name || '';
    const back = `[${t('chat.fromLink', { where, name: writerOf(message, nameOf), day: shortDay(message.at) })}](${chatLink(server.url, chat.id, message.id)})`;
    return { title: first.slice(0, 200), description: message.body.trim() ? `${message.body.trim()}\n\n${back}` : back, from: `${where} · ${writerOf(message, nameOf)}` };
  };
  const messageMenu = (event: MouseEvent, message: ChatMessage) => {
    const image = imageAt(message, event.target);
    // What is selected in the message is taken as the menu opens: Copy copies it.
    const selected = selectionIn((event.currentTarget as Element).closest('.ch-m'));
    if (!image) return menu(event, actionsOf(message, selected));
    // On a photo, what is done with it first, as Slack's: Copy image, Download; then what is done with the message.
    const [first, ...rest] = actionsOf(message, selected);
    menu(event, [...imageActions(image), { label: t('chat.download'), icon: 'download', run: () => void saveChatFile(server.url, image) }, { ...first!, apart: true }, ...rest]);
  };
  /** The photo of a message under the pointer or the finger, if one is. */
  const imageAt = (message: ChatMessage, target: EventTarget | null) => {
    const hash = target instanceof Element ? target.closest<HTMLElement>('[data-hash]')?.dataset.hash : undefined;
    return message.files.find((file) => isImage(file) && file.hash === hash);
  };
  const openPhotos = async (message: ChatMessage, at: number) => {
    const whoOf = (id: string, author: string) => {
      const from = messages.find((each) => each.id === id);
      return from?.guest?.name ?? (from?.agent ? from.agentName || t('chat.agent') : from ? writerOf(from, nameOf) : nameOf(author));
    };
    const who = whoOf(message.id, message.author);
    setPhotos({ of: message.id, at, list: message.files.filter(isImage).map((file) => ({ file, message: message.id, who, at: message.at })) });
    const shared = await one?.client.shared(chat.id).catch(() => null);
    if (!shared) return;
    // In others' company what someone blocked wrote is closed, and so are its photos.
    const list = photosOf(
      shared.files.filter((each) => blocked || opened.includes(each.message) || !server.blocked?.some((person) => person.id === each.author)),
      (each) => whoOf(each.message, each.author),
    );
    // The server gives the latest shared: one older than those stays among its own message's.
    if (list.some((each) => each.message === message.id)) setPhotos((now) => now && { ...now, list });
  };
  /** What a photo's buttons do with the message it came in, which may be older than those here. */
  const actOn = async (act: PhotoAct, id: string) => {
    if (act === 'show') return jump(id);
    const message = messages.find((each) => each.id === id) ?? (await one?.client.messages(chat.id, { around: id, limit: 1 }).catch(() => null))?.messages.find((each) => each.id === id);
    if (!message || message.deleted) return;
    if (act === 'reply') setReplyTo(message);
    else setForwarding(message);
  };
  /** A message's one photo: held anywhere on it, a phone offers it too. */
  const onlyImage = (message: ChatMessage) => {
    const images = message.files.filter(isImage);
    return images.length === 1 ? images[0] : undefined;
  };
  const imageActions = (image: ChatFile): MenuItem[] => [
    { label: t('chat.copyImage'), icon: 'copy', run: () => void copyImage(server.url, image).catch(() => links.say(t('chat.imageNotCopied'))) },
  ];
  /**
   * What is done with a message, as Claude Code's: Copy for what is selected in it; Edit for whoever
   * wrote it; Copy message as it reads and as Markdown; To task and To card; Delete.
   */
  const actionsOf = (message: ChatMessage, selected = ''): MenuItem[] => {
    const items: MenuItem[] = [];
    if (selected) items.push({ label: t('chat.copy'), icon: 'copy', run: () => void copy(selected).catch(() => undefined) });
    if (mine(message) && !message.forwarded) items.push({ label: t('chat.edit'), icon: 'pen', apart: !!selected, run: () => setEditing(message.id) });
    if (message.body.trim()) {
      items.push({ label: t('chat.copyMessage'), icon: 'copy', apart: !!selected && items.length === 1, run: () => void copy(readableText(message.body), message.body).catch(() => undefined) });
      items.push({ label: t('chat.copyMarkdown'), icon: 'copy', run: () => void copy(message.body).catch(() => undefined) });
    }
    if (message.author === server.me && !message.webhook && message.preview) items.push({ label: t('chat.removePreview'), icon: 'close', run: () => void one?.removePreview(message.id).catch(() => undefined) });
    const task = made(message);
    items.push({ label: t('chat.toTask'), icon: 'tasks', apart: true, run: () => links.toTask(task.title, task.description, task.from) });
    items.push({ label: t('chat.toCard'), icon: 'board', run: () => links.toCard(task.title, task.description, task.from) });
    if (server.blocked && !(message.author === server.me && !message.webhook && !message.guest)) items.push({ label: t('report.dots'), icon: 'flag', apart: true, run: () => setReporting(message) });
    // Whoever wrote it deletes it; in a room, the space's managers too, which the server says.
    items.push({ label: t('chat.delete'), icon: 'trash', danger: true, apart: true, run: () => setDeleting(message) });
    return items;
  };
  /** A message the server would not take for a word in it, back in the box to write in, before what is there. */
  const rewrite = (pending: Pending) => {
    const draft = draftOf(server.url, chat.id);
    keepDraft(server.url, chat.id, draft.trim() ? `${pending.body}\n\n${draft}` : pending.body);
    if (pending.replyTo) setReplyTo(messages.find((each) => each.id === pending.replyTo) ?? null);
    one?.discard(pending.id);
    setRewritten((now) => now + 1);
  };
  const react = (message: ChatMessage, emoji: string) => {
    const had = message.reactions.some((each) => each.emoji === emoji && each.people.includes(server.me));
    void one?.react(message.id, emoji, !had).catch(() => undefined);
  };
  /** A link in a message: another message opens in Chat, a chip opens what it points at. */
  const onLink = (href: string) => (href.startsWith('scrawl:chat/') ? onFollow(href) : links.open(href));

  // What a message's row does, as it is now: a row not drawn again keeps what it was given then.
  const acts = useRef({ messageMenu, onLink });
  acts.current = { messageMenu, onLink };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

  // Seen, in a direct message of two: under the last of this person's messages the other has read,
  // only among those at the end; once the other writes, their answer says it. A call is not read: its card says how it went.
  const otherRead = chat.kind === 'direct' && chat.members.length === 2 && chat.reads ? Math.max(0, ...Object.values(chat.reads)) : 0;
  const lastOfMine: ChatMessage[] = [];
  for (const message of [...messages].reverse()) {
    if (message.deleted || message.call) continue;
    if (!mine(message)) break;
    lastOfMine.push(message);
  }
  // The New line is over the first that is new to them; what someone blocked wrote is not.
  const firstNew = newFrom === null ? undefined : messages.find((message) => message.seq >= newFrom && !fromBlocked(server, message));
  const firstNewId = firstNew && tellsMe(firstNew, server.me, chat) ? firstNew.id : undefined;
  const seenAt = otherRead ? lastOfMine.find((message) => message.seq <= otherRead)?.id : undefined;

  const typing = Object.entries(server.typing[chat.id] ?? {})
    .filter(([account, until]) => account !== server.me && until > Date.now())
    .map(([account]) => nameOf(account).split(/\s+/)[0]!);
  const people = others(chat, server.me);
  const otherActive = chat.kind === 'direct' && people.length === 1 && !blockedIn(server, chat) && server.active.includes(people[0]!.id);
  const goneAll = chat.kind === 'direct' && people.length > 0 && people.every((person) => chat.gone.includes(person.id));
  // A meeting's conversation: its call starts from the meeting; it has no settings of its own nor tells (design/calls.md 3.7).
  const blocked = blockedIn(server, chat);
  // In a direct message of two what was said before stays as it was; in others what someone blocked writes is closed.
  const closed = (message: ChatMessage) => !blocked && !message.call && !message.deleted && fromBlocked(server, message) && !opened.includes(message.id);
  const callable = !blocked && !chat.agent && !chat.meeting && server.calls && (chat.kind === 'direct' ? chat.joined && !goneAll : chat.archived === null);

  // A direct message with an agent of theirs that does not answer has, for the box to write in, where to set it up (design/agent-wake.md 14).
  const answering = useWakeable(server.url);
  const deaf = !!chat.agent && wakeableKnown(server.url) && !answering.some((each) => each.id === chat.agent!.id);

  const lead =
    chat.kind === 'direct' ? (
      chat.agent ? (
        <Face id={chat.agent.id} name={chat.agent.name} size="md" agent />
      ) : people.length === 1 ? (
        <Face id={people[0]!.id} name={people[0]!.name} size="md" online={otherActive} />
      ) : (
        <span className="ch-faces">
          {people.slice(0, 3).map((person) => (
            <Face key={person.id} id={person.id} name={person.name} size="sm" />
          ))}
        </span>
      )
    ) : chat.kind === 'private' ? (
      <Icon name="lock" />
    ) : (
      <span className="hs">#</span>
    );

  return (
    <section
      className={phone ? 'chat-conv phone' : 'chat-conv'}
      onPointerDown={readNow}
      onKeyDown={readNow}
      onDragOver={(event) => {
        if (!hasFiles(event) || !addFiles.current) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(event) => {
        setDropping(false);
        // The box to write in takes files dropped in it itself.
        if (event.defaultPrevented || !event.dataTransfer.files.length || !addFiles.current) return;
        event.preventDefault();
        addFiles.current([...event.dataTransfer.files]);
      }}
    >
      {phone ? (
        <div className={`mb-nav bar chp-nav${callable && !phone.title ? ' calls' : ''}`}>
          <button type="button" className="mb-back" aria-label={t('phone.back', { page: phone.back })} onClick={phone.onBack}>
            <Icon name="back" />
            <span>{phone.back}</span>
          </button>
          {phone.title ? (
            <span className="chp-mid">
              <b>{phone.title}</b>
            </span>
          ) : (
          <button type="button" className="chp-mid" onClick={phone.onInfo}>
            <b>{chat.kind === 'private' ? titleOf(chat, server.me) : chat.kind === 'direct' ? titleOf(chat, server.me) : `# ${chat.name}`}</b>
            <small className={otherActive ? 'act' : ''}>{chat.agent ? t('chat.yourAgent') : blocked ? t('block.blocked') : chat.kind === 'direct' ? (otherActive ? t('chat.active') : people.length > 1 ? t('count.people', { count: chat.members.length }) : '') : [chat.spaceName, !chat.general && t('count.people', { count: chat.members.length })].filter(Boolean).join(' · ')}</small>
          </button>
          )}
          {callable && !phone.title && <CallButtons server={server} chat={chat} phone />}
          {phone.onInfo && (
            <button type="button" className="mb-ib" aria-label={t('chat.info')} title={t('chat.info')} onClick={phone.onInfo}>
              <Icon name="info" />
            </button>
          )}
        </div>
      ) : inCall ? (
        <header className="vc-sh">
          <b>{t('call.chat')}</b>
          <button type="button" className="ib" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={inCall}>
            <Icon name="close" />
          </button>
        </header>
      ) : (
      <header className="ch-head">
        <button type="button" className="ch-back" aria-label={t('chat.title')} onClick={onList}>
          <Icon name="back" />
        </button>
        {lead}
        <b>{titleOf(chat, server.me)}</b>
        {chat.spaceName && <span className="at">· {chat.spaceName}</span>}
        {chat.agent ? <span className="tp">{t('chat.yourAgent')}</span> : blocked ? <span className="tp">{t('block.blocked')}</span> : chat.kind === 'direct' ? otherActive && <span className="tp act">{t('chat.active')}</span> : chat.topic && <span className="tp">{chat.topic}</span>}
        <span className="acts">
          {callable && <CallButtons server={server} chat={chat} />}
          {chat.kind !== 'direct' && !chat.general && !chat.meeting && (
            <button type="button" className="ppl" title={chat.members.map((person) => person.name).join(', ')} onClick={() => setInfo('people')}>
              <Icon name="people" />
              {chat.members.length}
            </button>
          )}
          {onSearch && (
            <button type="button" className="ib" title={t('chat.searchHere')} aria-label={t('chat.searchHere')} onClick={onSearch}>
              <Icon name="search" />
            </button>
          )}
          {chat.joined && !chat.meeting && (
            <NotifyBell
              chat={chat}
              label={chat.kind === 'public' ? `#${chat.name}` : titleOf(chat, server.me)}
              me={nameOf(server.me).split(/\s+/)[0]!}
              onPick={(notify) => void one?.notify(chat.id, notify).catch(() => links.say(t('chat.notChanged')))}
              onUnmute={() => void one?.muteUntil(chat.id, null).catch(() => links.say(t('chat.notChanged')))}
            />
          )}
          {!chat.meeting && (
            <button type="button" className="ch-set" onClick={() => setInfo('about')}>
              {t('chat.settings')}
            </button>
          )}
        </span>
      </header>
      )}
      <div
        className="ch-msgs"
        ref={scroller}
        onContextMenu={(event) => right && isGround(event) && onGround?.(event)}
        onScroll={onScroll}
        onTouchStart={() => (touched.current = Infinity)}
        onTouchEnd={() => (touched.current = Date.now())}
        onTouchCancel={() => (touched.current = Date.now())}
        // Copied as words alone: the page's HTML around the messages would paste as empty lines.
        onCopy={(event) => {
          const words = getSelection()?.toString().trim();
          if (!words || event.defaultPrevented) return;
          event.clipboardData.setData('text/plain', words);
          event.preventDefault();
        }}
      >
        {whole ? (
          <ChatIntro
            server={server}
            chat={chat}
            phone={!!phone}
            onInvite={links.invite}
            onTopic={() => (phone ? phone.onInfo?.() : setInfo('about'))}
            onAddPeople={() => (phone ? phone.onInfo?.() : setInfo('people'))}
          />
        ) : null}
        {daysOf(withRooms(shown, rooms, whole, end === messages.length)).map((group) => (
          // A day's messages under its day, which stays over them as they are scrolled, as Slack's.
          // The first drawn has its day over it: the page that comes above it then does not move it.
          <section key={group.key} className="ch-dayg">
            <div className="ch-day">
              <span>{dayOf(group.told[0]!.at)}</span>
            </div>
            {group.told.map(({ message, room }, i) => {
              if (room)
                return (
                  <div key={room.id} className="ch-opened">
                    <span className="hs" aria-hidden="true">
                      #
                    </span>
                    <span className="tx">
                      <span>
                        <b>{nameOf(room.createdBy)}</b> {t('chat.openedRoom')}{' '}
                        <button type="button" className="rm" onClick={() => onFollow(chatLink(server.url, room.id, ''))}>
                          #{room.name}
                        </button>
                        <time title={fullTime(room.createdAt)}>{timeOf(room.createdAt)}</time>
                      </span>
                      {room.topic && <small>{room.topic}</small>}
                    </span>
                    {!room.joined && (
                      <button type="button" className="st-btn" disabled={joining} aria-label={`${t('chat.join')} #${room.name}`} onClick={() => void join(room.id)}>
                        {t('chat.join')}
                      </button>
                    )}
                  </div>
                );
              const before = i > 0 ? group.told[i - 1]!.message : undefined;
              const day = i === 0;
              const isNew = message.id === firstNewId;
              if (closed(message)) {
                const joins = (at: number) => {
                  const each = group.told[at];
                  return !!each && !each.room && each.message.author === message.author && closed(each.message);
                };
                // A run of them is one line, at its first.
                if (joins(i - 1)) return null;
                let past = i + 1;
                while (joins(past)) past++;
                const run = group.told.slice(i, past).map((each) => each.message!.id);
                return (
                  <div key={message.id} className="ch-item">
                    <ClosedRun count={run.length} name={nameOf(message.author)} onShow={() => setOpened([...opened, ...run])} />
                  </div>
                );
              }
              return (
                <div key={message.id} className="ch-item">
                  {isNew && (
                    <div className="ch-new">
                      <span>{t('chat.new')}</span>
                    </div>
                  )}
                  <MessageRow
                    message={message}
                    cont={!day && !isNew && continues(before, message)}
                    quoted={message.replyTo ? messages.find((each) => each.id === message.replyTo!.id) : undefined}
                    quoteClosed={!blocked && !!message.replyTo && !message.replyTo.webhook && !!server.blocked?.some((each) => each.id === message.replyTo!.author) && !opened.includes(message.replyTo.id)}
                    nameOf={nameOf}
                    me={server.me}
                    editing={editing === message.id ? { server, chat } : null}
                    reacting={reacting === message.id}
                    flash={flash === message.id}
                    onEdit={async (body) => {
                      setEditing(null);
                      if (body.trim() && body !== message.body) await one?.edit(message.id, body).catch((error: unknown) => wordRefused(error) && links.say(wordRefused(error)!));
                    }}
                    onCancelEdit={() => setEditing(null)}
                    onReply={() => setReplyTo(message)}
                    onRemovePreview={() => void one?.removePreview(message.id).catch(() => undefined)}
                    onReact={(emoji) => {
                      setReacting(null);
                      react(message, emoji);
                    }}
                    onReacting={(on) => setReacting(on ? message.id : null)}
                    onForward={() => setForwarding(message)}
                    onMenu={(event) => acts.current.messageMenu(event, message)}
                    onJump={(id) => void jump(id)}
                    url={server.url}
                    chipState={links.stateOf}
                    onLink={(href) => acts.current.onLink(href)}
                    seen={!phone && message.id === seenAt}
                    onPhoto={(index) => void openPhotos(message, index)}
                    {...(phone && {
                      onHold: (row: HTMLElement, target: EventTarget | null) =>
                        target instanceof Element && target.closest('.ch-rx button') ? setReacted(message) : !message.deleted && setLifted({ message, html: row.outerHTML, top: row.getBoundingClientRect().top, image: imageAt(message, target) ?? onlyImage(message) }),
                      onSwipe: () => !message.deleted && setReplyTo(message),
                    })}
                  />
                  {phone && message.id === seenAt && <div className="ch-seen">{t('chat.seen')}</div>}
                  {Object.entries(server.woken[message.id] ?? {}).map(([agent, woke]) => (
                    <div key={agent} className="ch-seen">
                      {wokeLine(woke)}
                    </div>
                  ))}
                </div>
              );
            })}
          </section>
        ))}
        {end === messages.length && pending.map((each) => (
          <PendingRow key={each.id} url={server.url} pending={each} me={server.me} nameOf={nameOf} after={messages.at(-1)} replied={each.replyTo ? messages.find((message) => message.id === each.replyTo) : undefined} phone={!!phone} onRewrite={() => rewrite(each)} />
        ))}
      </div>
      <div className="ch-typing">{typing.length === 0 ? '' : typing.length === 1 ? t('chat.typingOne', { name: typing[0]! }) : typing.length === 2 ? t('chat.typingTwo', { a: typing[0]!, b: typing[1]! }) : t('chat.typingMany')}</div>
      {chat.archived !== null ? (
        <p className="ch-closed">{t('chat.archivedNote')}</p>
      ) : !chat.joined ? (
        <div className="ch-joinbar">
          <span>{t('chat.notJoined', { name: chat.name })}</span>
          <button type="button" className="st-btn go" disabled={joining} onClick={() => void join()}>
            {t('chat.join')}
          </button>
        </div>
      ) : goneAll ? (
        <p className="ch-closed">{t('chat.goneNote', { name: titleOf(chat, server.me) })}</p>
      ) : blocked ? (
        <BlockedBar url={server.url} person={{ id: blocked.id, name: titleOf(chat, server.me) }} say={links.say} />
      ) : deaf ? (
        <p className="ch-closed agent">
          {t('chat.agentNoAnswer', { name: chat.agent!.name })}{' '}
          <button type="button" className="lk" onClick={links.agents}>
            {t('chat.agentNoAnswerLink')}
          </button>
          .
        </p>
      ) : (
        <Composer
          key={`${server.url} ${chat.id} ${rewritten}`}
          server={server}
          chat={chat}
          replyTo={replyTo}
          nameOf={nameOf}
          menu={menu}
          links={links}
          dropping={dropping}
          addFiles={addFiles}
          onCancelReply={() => setReplyTo(null)}
          phone={!!phone}
        />
      )}
      {lifted && (
        <PhoneHold
          html={lifted.html}
          top={lifted.top}
          mine={(messages.find((each) => each.id === lifted.message.id) ?? lifted.message).reactions.filter((each) => each.people.includes(server.me)).map((each) => each.emoji)}
          actions={[
            { label: t('chat.reply'), icon: 'reply', run: () => setReplyTo(lifted.message) },
            { label: t('chat.forward'), icon: 'forward', run: () => setForwarding(lifted.message) },
            ...(lifted.image ? imageActions(lifted.image) : []),
            ...actionsOf(lifted.message),
          ]}
          onReact={(emoji) => {
            react(lifted.message, emoji);
            setLifted(null);
          }}
          onClose={() => setLifted(null)}
        />
      )}
      {photos && !phone && (
        <Lightbox
          url={server.url}
          photos={photos.list}
          at={photos.at}
          onClose={() => setPhotos(null)}
          onShow={(id) => {
            setPhotos(null);
            void jump(id);
          }}
        />
      )}
      {photos && phone && <PhonePhotos url={server.url} photos={photos.list} at={photos.at} answers={chat.archived === null && chat.joined && !goneAll && !blocked && !deaf} onClose={() => setPhotos(null)} onAct={(act, id) => void actOn(act, id)} />}
      {reacted && <ReactedSheet reactions={(messages.find((each) => each.id === reacted.id) ?? reacted).reactions} me={server.me} nameOf={nameOf} onClose={() => setReacted(null)} />}
      {reporting && <ReportDialog server={server} message={reporting} nameOf={nameOf} say={links.say} onClose={() => setReporting(null)} />}
      {forwarding && (
        <ForwardDialog
          server={server}
          message={forwarding}
          face={<Face id={forwarding.author} name={writerOf(forwarding, nameOf)} size="sm" webhook={!!forwarding.webhook} app={appOf(forwarding, server.url)} />}
          from={
            <>
              <b>{writerOf(forwarding, nameOf)}</b> · {where} · {timeOf(forwarding.at)}
            </>
          }
          titleOf={(each) => titleOf(each, server.me)}
          leadOf={(each) => leadOf(each, server)}
          onClose={() => setForwarding(null)}
          onDone={(count) => {
            setForwarding(null);
            links.say(t('chat.forwarded', { count }));
          }}
        />
      )}
      {info && (
        <ChatInfoDialog
          server={server}
          chat={chat}
          tab={info}
          nameOf={nameOf}
          menu={menu}
          onJump={(id) => {
            setInfo(null);
            void jump(id);
          }}
          onLeft={() => setInfo(null)}
          say={links.say}
          onClose={() => setInfo(null)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('chat.deleteTitle')}
          message={t('chat.deleteText')}
          action={t('chat.delete')}
          danger
          onConfirm={() => {
            const message = deleting;
            setDeleting(null);
            void one?.remove(message.id).catch(() => undefined);
          }}
          onClose={() => setDeleting(null)}
        />
      )}
    </section>
  );
}

/** A message on its row: a face, a name and a time over the first of a run, its quote, its words, its reactions; its buttons when the pointer is on it. */
/** Seen's eye, as HTML: it goes inside the message's own text. */
const seenMark = () =>
  `<span class="ch-seenmark" role="img" title="${t('chat.seen')}" aria-label="${t('chat.seen')}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.4-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.4 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg></span>`;

const MessageRow = memo(function MessageRow(props: {
  message: ChatMessage;
  cont: boolean;
  /** The message it answers, when it is here: its quote shows it as it now is, changed or deleted. */
  quoted: ChatMessage | undefined;
  /** What it answers is of someone blocked, and closed: its quote says so, not its words. */
  quoteClosed: boolean;
  nameOf: (id: string) => string;
  me: string;
  /** While the message is changed: the conversation, whose people its @ offers. */
  editing: { server: ChatServer; chat: ChatInfo } | null;
  reacting: boolean;
  flash: boolean;
  onEdit: (body: string) => void;
  onCancelEdit: () => void;
  onReply: () => void;
  onRemovePreview: () => void;
  onReact: (emoji: string) => void;
  onReacting: (on: boolean) => void;
  onForward: () => void;
  onMenu: (event: MouseEvent) => void;
  onJump: (id: string) => void;
  url: string;
  chipState: (href: string) => ChipState;
  onLink: (href: string) => void;
  /** On a computer, read by the other of a direct message: an eye after its text, which takes no line of its own. */
  seen?: boolean;
  /** On a phone: a finger resting on it lifts it; drawn to the right, it is answered. */
  onHold?: (row: HTMLElement, target: EventTarget | null) => void;
  onSwipe?: () => void;
  onPhoto?: (index: number) => void;
}) {
  const { message, cont, nameOf, me } = props;  const press = usePress(props.onHold, props.onSwipe);
  const quote = message.replyTo && props.quoted ? { ...message.replyTo, text: props.quoted.body, file: props.quoted.files[0]?.type ?? null, deleted: props.quoted.deleted !== null } : message.replyTo;
  // A meeting's guest wrote it (design/calls.md 3.6): their name, though whoever let them in is its author.
  const name = message.guest ? t('call.guestName', { name: message.guest.name }) : writerOf(message, nameOf);
  // An agent's message is the agent's, with its person after it: "Claude Code (Laptop) · Kaan".
  const agent = message.agent ? message.agentName || t('chat.agent') : null;
  const html = useMemo(() => {
    let body = messageHtml(message.body);
    if (message.edited) {
      const mark = `<span class="ch-ed">${t('chat.edited')}</span>`;
      body = /<\/p>\s*$/.test(body) ? body.replace(/<\/p>\s*$/, ` ${mark}</p>`) : `${body}${mark}`;
    }
    // Seen: always after the text, inside its last block (a paragraph, a list's last item), so it takes no line.
    if (props.seen) body = body.replace(/((?:\s*<\/(?:p|li|ul|ol|blockquote|pre|code|div|h[1-6]|table|tbody|tr|td)>)*\s*)$/, `${seenMark()}$1`);
    return body;
  }, [message.body, message.edited, props.seen]);
  const forwarded = message.forwarded;
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (body.current) shape(body.current, props.chipState);
  }, [html, props.chipState, !!props.editing]);
  const fold = useFold(body, html, !!props.onHold);
  return (
    <div
      className={`ch-m${cont ? ' cont' : ''}${props.reacting ? ' hold' : ''}${props.flash ? ' flash' : ''}`}
      data-id={message.id}
      // While edited, a held finger moves the caret and selects, as in any text box.
      {...(props.editing || message.call ? {} : props.onHold ? press.handlers : { onContextMenu: message.deleted ? undefined : (event: MouseEvent) => (event.preventDefault(), props.onMenu(event)) })}
    >
      {props.onHold && (
        <span ref={press.swipe} className="chp-swipe" style={{ opacity: 0, pointerEvents: 'none' }} aria-hidden="true">
          <Icon name="reply" />
        </span>
      )}
      {cont ? <span className="tm" title={fullTime(message.at)}>{timeOf(message.at)}</span> : <Face id={message.agent ?? message.guest?.id ?? message.author} name={agent ?? message.guest?.name ?? name} agent={!!agent} webhook={!!message.webhook} app={appOf(message, props.url)} />}
      <div className="bx">
        {!cont && (
          <div className="hd">
            <b>
              {agent ?? name}
              {agent && <span className="of"> · {name}</span>}
              {message.webhook && <span className="of"> · {t(message.webhook.app ? 'chat.app' : 'chat.webhook')}</span>}
            </b>
            <span className="t" title={fullTime(message.at)}>{timeOf(message.at)}</span>
          </div>
        )}
        {forwarded && (
          <div className="ch-fw">
            <Icon name="forward" />
            {t('chat.forwardedFrom', { where: forwarded.kind === 'direct' ? t('chat.aDirect') : `#${forwarded.name}`, name: forwarded.authorName })}
          </div>
        )}
        {quote && (
          <button type="button" className="ch-q" onClick={() => props.onJump(quote.id)}>
            <b>{quote.deleted ? '' : (quote.webhook ?? nameOf(quote.author))}</b>
            <span>{quote.deleted ? t('chat.quoteDeleted') : props.quoteClosed ? t('block.quote') : quoteText(quote.text, quote.file)}</span>
          </button>
        )}
        {message.call ? (
          <CallCard url={props.url} call={message.call} me={me} nameOf={nameOf} />
        ) : message.deleted ? (
          <div className="ch-del">{t('chat.deleted')}</div>
        ) : props.editing ? (
          <MessageEditor body={message.body} server={props.editing.server} chat={props.editing.chat} onSave={props.onEdit} onCancel={props.onCancelEdit} />
        ) : (
          message.body.trim() !== '' && (
            <>
              <div className={fold.className} ref={body} onClick={(event) => onBodyClick(event, props.onLink)} dangerouslySetInnerHTML={{ __html: html }} />
              {fold.more}
            </>
          )
        )}
        {!message.deleted && message.files.length > 0 && <Attachments url={props.url} files={message.files} onPhoto={props.onPhoto} />}
        {!message.deleted && !props.editing && message.preview && (
          <div onClick={(event) => onBodyClick(event, props.onLink)}>
            <LinkCard url={props.url} preview={message.preview} {...(message.author === me && !message.webhook && !props.onHold && { onRemove: props.onRemovePreview })} />
          </div>
        )}
        {/* shortcut: a message of files alone has no text to end, so its eye takes a line under them; rare, give it a place on the files if it bothers */}
        {props.seen && message.body.trim() === '' && <div className="ch-seenline" dangerouslySetInnerHTML={{ __html: seenMark() }} />}
        {message.reactions.length > 0 && (
          <div className="ch-rx">
            {message.reactions.map((reaction) => (
              <ReactionChip key={reaction.emoji} {...reaction} me={me} nameOf={nameOf} phone={!!props.onHold} onReact={() => props.onReact(reaction.emoji)} />
            ))}
          </div>
        )}
      </div>
      {!message.deleted && !message.call && !props.editing && !props.onHold && (
        <div className="ch-acts">
          <button type="button" className={props.reacting ? 'on' : ''} title={t('chat.react')} aria-label={t('chat.react')} onClick={() => props.onReacting(!props.reacting)}>
            <Icon name="smile" />
          </button>
          <button type="button" title={t('chat.reply')} aria-label={t('chat.reply')} onClick={props.onReply}>
            <Icon name="reply" />
          </button>
          <button type="button" title={t('chat.forward')} aria-label={t('chat.forward')} onClick={props.onForward}>
            <Icon name="forward" />
          </button>
          <button type="button" title={t('chat.more')} aria-label={t('chat.more')} onClick={(event) => props.onMenu(event)}>
            <Icon name="more" />
          </button>
          {props.reacting && <ReactionPicker onPick={props.onReact} onClose={() => props.onReacting(false)} />}
        </div>
      )}
    </div>
  );
}, sameRow);

/** How wide the box of who put a reaction on may be, as its style says. */
const REACTED_WIDTH = 240;

/** A reaction under a message (design/chat.md, 3.6): a click puts yours on or takes it off; the pointer on it, or the keyboard, shows who put it on. */
function ReactionChip({ emoji, people, me, nameOf, phone, onReact }: { emoji: string; people: string[]; me: string; nameOf: (id: string) => string; phone: boolean; onReact: () => void }) {
  const [at, setAt] = useState<CSSProperties | null>(null);
  const mine = people.includes(me);
  // You come last: "Mert, Eren, and you".
  const names = mine && people.length === 1 ? t('card.you') : new Intl.ListFormat(locale(), { type: 'conjunction' }).format([...people.filter((id) => id !== me).map(nameOf), ...(mine ? [t('chat.you')] : [])]);
  const show = (chip: Element) => {
    if (phone) return;
    const box = pageBox(chip);
    const page = pageWindow();
    // Over it, or under it near the window's top.
    setAt({ left: Math.max(8, Math.min(box.left, page.width - REACTED_WIDTH - 12)), ...(box.top > 160 ? { bottom: page.height - box.top + 6 } : { top: box.bottom + 6 }) });
  };
  return (
    <button
      type="button"
      className={mine ? 'me' : ''}
      aria-label={`${emoji} ${people.length}: ${names}`}
      // The box to write in keeps its focus: losing it moves the page, and the tap would miss.
      onMouseDown={(event) => event.preventDefault()}
      onPointerEnter={(event) => show(event.currentTarget)}
      onPointerLeave={() => setAt(null)}
      onFocus={(event) => event.currentTarget.matches(':focus-visible') && show(event.currentTarget)}
      onBlur={() => setAt(null)}
      onClick={onReact}
    >
      {emoji}
      <b>{people.length}</b>
      {at &&
        createPortal(
          <div className="hover-tip ch-rxtip" role="tooltip" style={at}>
            <i>{emoji}</i>
            {names}
          </div>,
          document.body,
        )}
    </button>
  );
}

/** On a phone, a reaction held: each reaction of the message with the people who put it on. */
function ReactedSheet({ reactions, me, nameOf, onClose }: { reactions: ChatMessage['reactions']; me: string; nameOf: (id: string) => string; onClose: () => void }) {
  return (
    <Sheet label={t('chat.reactions')} className="chp-reacted" onClose={onClose}>
      <div className="mb-sh three">
        <span />
        <b>{t('chat.reactions')}</b>
        <span />
      </div>
      {reactions.map(({ emoji, people }) => (
        <Fragment key={emoji}>
          <p className="chn-lb">
            {emoji} <small>{people.length}</small>
          </p>
          {people.map((id) => (
            <div key={id} className="chn-r">
              <Face id={id} name={nameOf(id)} />
              <span className="nm">{id === me ? t('card.you') : nameOf(id)}</span>
            </div>
          ))}
        </Fragment>
      ))}
    </Sheet>
  );
}

/**
 * A message is drawn again only as what it shows changes. What is done on it is not compared: it is
 * made anew every time, and what it needs to be fresh it reads as it is used (`acts` in Conversation).
 */
function sameRow(was: Record<string, unknown>, now: Record<string, unknown>): boolean {
  return Object.keys({ ...was, ...now }).every((key) => (typeof now[key] === 'function' && key !== 'chipState' && key !== 'nameOf') || was[key] === now[key]);
}

/** How many messages are drawn at first, and added at a time as the conversation is scrolled up. */
const PAGE = 60;
/** How many are drawn at most: past it, what is farthest from what is read is let go. */
const CAP = 3 * PAGE;

/** How long a finger rests on a message before it lifts, and how far it is drawn to answer it. */
const HOLD_MS = 450;
const SWIPE = 56;

/**
 * On a phone: a finger resting on a message lifts it (`onHold`, with its row); one drawn to the
 * right pulls it along, and past a little answers it (`onSwipe`). A finger moving up or down is
 * scrolling. Without `onHold`, nothing.
 */
function usePress(onHold?: (row: HTMLElement, target: EventTarget | null) => void, onSwipe?: () => void) {
  const swipe = useRef<HTMLSpanElement>(null);
  const at = useRef<{ x: number; y: number; pulled: number; timer: number; fired: boolean; swiping: boolean; row: HTMLElement; target: EventTarget | null } | null>(null);
  const reset = (row?: HTMLElement) => {
    if (row) {
      row.style.transform = '';
      row.style.transition = '';
    }
    if (swipe.current) swipe.current.style.opacity = '0';
  };
  const end = () => {
    const prev = at.current;
    if (prev) window.clearTimeout(prev.timer);
    at.current = null;
    reset(prev?.row);
  };
  if (!onHold) return { swipe, handlers: {} };
  return {
    swipe,
    handlers: {
      onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        // From the screen's edge the finger goes back: the message stays.
        if (event.pointerType === 'touch' && backFromEdge(event.clientX)) return;
        const row = event.currentTarget;
        at.current = {
          x: event.clientX,
          y: event.clientY,
          pulled: 0,
          fired: false,
          swiping: false,
          row,
          target: event.target,
          timer: window.setTimeout(() => {
            if (!at.current) return;
            at.current.fired = true;
            haptic();
            onHold(row, event.target);
          }, HOLD_MS),
        };
      },
      onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
        const now = at.current;
        if (!now || now.fired) return;
        const x = event.clientX - now.x;
        const y = event.clientY - now.y;
        if (!now.swiping) {
          if (Math.abs(y) > 10) return end();
          if (x < 10 || x < Math.abs(y)) return;
          now.swiping = true;
          window.clearTimeout(now.timer);
          now.row.style.transition = 'none';
          try {
            now.row.setPointerCapture(event.pointerId);
          } catch {
            // Captured or not, the row follows while the finger stays on it.
          }
        }
        const pulled = Math.max(0, Math.min(x, 90));
        now.pulled = pulled;
        now.row.style.transform = pulled ? `translate3d(${pulled}px, 0, 0)` : '';
        if (swipe.current) swipe.current.style.opacity = String(Math.min(1, pulled / SWIPE));
      },
      onPointerUp: () => {
        if (at.current?.swiping && at.current.pulled >= SWIPE) onSwipe?.();
        const fired = at.current?.fired;
        end();
        // The tap that ends a hold opens nothing under the finger.
        if (fired) suppressClick();
      },
      onPointerCancel: end,
      onContextMenu: (event: MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        if (!at.current?.fired) onHold(event.currentTarget, event.target);
        end();
      },
    },
  };
}

/**
 * On a phone, a message held (design/chat.md, 8.2; design/mockups.html, Messaging): it lifts over
 * the dimmed page, the reactions above it, every emoji behind +, and what can be done under it.
 */
function PhoneHold({ html, top, mine, actions, onReact, onClose }: { html: string; top: number; mine: string[]; actions: MenuItem[]; onReact: (emoji: string) => void; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // The lifted copy stays over the message itself; the whole moves only as far as the screen asks, again as the emoji list grows.
  useLayoutEffect(() => {
    const hold = box.current;
    const layer = hold?.parentElement;
    if (!hold || !layer) return;
    const place = () => {
      const pad = getComputedStyle(layer);
      const above = hold.querySelector<HTMLElement>('.chp-lift')?.offsetTop ?? 0;
      const lowest = layer.clientHeight - parseFloat(pad.paddingBottom) - hold.offsetHeight;
      hold.style.top = `${Math.max(parseFloat(pad.paddingTop), Math.min(top - above, lowest))}px`;
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(hold);
    return () => watch.disconnect();
  }, [top]);
  return (
    <div className="chp-hold-layer" onClick={onClose}>
      <div className="chp-hold" ref={box} onClick={(event) => event.stopPropagation()}>
        {all ? (
          <div className="chp-allrx">
            <ReactionPicker onPick={onReact} onClose={() => setAll(false)} startWide />
          </div>
        ) : (
          <div className="chp-rxbar">
            {/* Yours marked, as under the message, one from the full list too: a tap takes it off. */}
            {[...QUICK, ...mine.filter((emoji) => !QUICK.includes(emoji))].map((emoji) => (
              <button type="button" key={emoji} className={mine.includes(emoji) ? 'me' : undefined} aria-pressed={mine.includes(emoji)} onClick={() => onReact(emoji)}>
                {emoji}
              </button>
            ))}
            <button type="button" className="more" aria-label={t('chat.allEmoji')} onClick={() => setAll(true)}>
              <Icon name="plus" />
            </button>
          </div>
        )}
        <div className="chp-lift" aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
        <div className="chp-acts">
          {actions.map((action) => (
            <button
              type="button"
              key={action.label}
              className={action.danger ? 'r red' : 'r'}
              onClick={() => {
                onClose();
                action.run();
              }}
            >
              <span>{action.label}</span>
              {action.icon && <Icon name={action.icon} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * What a message's HTML cannot know: its code coloured, and each chip as it is to this person,
 * faint with No access or Moved or deleted when it cannot be opened (design/chat.md, 3.7).
 */
function shape(root: HTMLElement, stateOf: (href: string) => ChipState) {
  void highlightCodeBlocks(root);
  for (const chip of root.querySelectorAll<HTMLElement>('.msg-chip')) {
    const state = stateOf(chip.dataset.href ?? '');
    chip.classList.toggle('faint', state !== 'here');
    let why = chip.querySelector('em');
    if (state === 'here') {
      why?.remove();
      continue;
    }
    why ??= chip.appendChild(document.createElement('em'));
    why.textContent = state === 'notHere' ? t('chat.notHere') : state === 'noAccess' ? t('chat.noAccess') : t('chat.gone');
  }
}

/** A click in a message's words: a chip or a message's link opens, a code block is copied or unfolded. */
function onBodyClick(event: MouseEvent, onLink: (href: string) => void) {
  const at = event.target as HTMLElement;
  const link = at.closest<HTMLElement>('.msg-chip, a.msg-chat');
  if (link) {
    event.preventDefault();
    return onLink(link.dataset.href ?? '');
  }
  // The desktop window opens no new window for target="_blank": a web address opens in the browser, as a note's does.
  const web = at.closest<HTMLAnchorElement>('a[href]');
  if (web && isTauri) {
    event.preventDefault();
    return void openUrlOnDesktop(web.href).catch(() => undefined);
  }
  const button = at.closest<HTMLElement>('[data-act]');
  const box = button?.closest<HTMLElement>('.msg-codebox');
  if (!button || !box) return;
  if (button.dataset.act === 'more') {
    box.classList.add('open');
    button.remove();
    return;
  }
  void copy(box.querySelector('pre')?.textContent ?? '').then(
    () => {
      button.textContent = t('chat.copied');
      window.setTimeout(() => (button.textContent = t('chat.copy')), 1500);
    },
    () => undefined,
  );
}

/** A message written here that has not gone yet: soft while it goes; one not taken says so, with Retry and Delete. */
function PendingRow({ url, pending, me, nameOf, after, replied, phone, onRewrite }: { url: string; pending: Pending; me: string; nameOf: (id: string) => string; after: ChatMessage | undefined; replied: ChatMessage | undefined; phone: boolean; onRewrite: () => void }) {
  const one = store.server(url);
  const cont = !!after && after.author === me && !after.agent && !after.guest && !after.webhook && pending.at - after.at < 5 * 60_000;
  const html = useMemo(() => messageHtml(pending.body), [pending.body]);
  const body = useRef<HTMLDivElement>(null);
  const fold = useFold(body, html, phone);
  // Sending only when it is slow: shown at once, its line came and went as the message did, and the conversation jumped twice.
  const [late, setLate] = useState(() => Date.now() - pending.at >= 2000);
  useEffect(() => {
    if (late) return;
    const timer = setTimeout(() => setLate(true), 2000 - (Date.now() - pending.at));
    return () => clearTimeout(timer);
  }, [late, pending.at]);
  return (
    <div className={`ch-m pending${cont ? ' cont' : ''}${pending.failed ? ' failed' : ''}`}>
      {cont ? <span className="tm">{timeOf(pending.at)}</span> : <Face id={me} name={nameOf(me)} />}
      <div className="bx">
        {!cont && (
          <div className="hd">
            <b>{nameOf(me)}</b>
            <span className="t">{timeOf(pending.at)}</span>
          </div>
        )}
        {replied && (
          <div className="ch-q">
            <b>{writerOf(replied, nameOf)}</b>
            <span>{quoteText(replied.body, replied.files[0]?.type ?? null)}</span>
          </div>
        )}
        {pending.body.trim() !== '' && (
          <>
            <div className={fold.className} ref={body} dangerouslySetInnerHTML={{ __html: html }} />
            {fold.more}
          </>
        )}
        {/* What waited on this device from before files went in messages has none. */}
        {(pending.files ?? []).length > 0 && <Attachments url={url} files={pending.files} />}
        {pending.uploads && <Uploads uploads={pending.uploads} failed={!!pending.failed} />}
        {pending.failed ? (
          <div className="ch-fail">
            <Icon name="warn" />
            {t('chat.notSent')}
            {pending.why && ` · ${pending.why}`}
            {/* Sent again as it is, it is refused again: its words go back in the box. */}
            {pending.why && !pending.files?.length && !pending.uploads?.length ? (
              <button type="button" onClick={onRewrite}>
                {t('chat.edit')}
              </button>
            ) : (
              <button type="button" onClick={() => one?.retry(pending.id)}>
                {t('chat.retry')}
              </button>
            )}
            <button type="button" onClick={() => one?.discard(pending.id)}>
              {t('chat.discard')}
            </button>
          </div>
        ) : (
          late && (
            <div className="ch-going">
              <Icon name="clock" />
              {t('chat.sending')}
            </div>
          )
        )}
      </div>
    </div>
  );
}

/** An emoji as the full list has it: its group 2 holds the skin tones, which are not reactions. */
type Emoji = { unicode: string; label: string; tags?: string[]; group?: number; order?: number };

/** The six quick reactions, then every emoji there is, found by its name. */
function ReactionPicker({ onPick, onClose, startWide = false }: { onPick: (emoji: string) => void; onClose: () => void; startWide?: boolean }) {
  const [all, setAll] = useState<Emoji[] | null>(null);
  const [wide, setWide] = useState(startWide);
  const [find, setFind] = useState('');
  // Over the message instead of under it, when under it would go past the foot of the conversation.
  const [up, setUp] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const area = box.current?.closest('.ch-msgs');
    if (!box.current || !area || up) return;
    if (box.current.getBoundingClientRect().bottom > area.getBoundingClientRect().bottom) setUp(true);
  }, [wide, all]);
  useEffect(() => {
    const away = (event: globalThis.MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose();
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, []);
  useEffect(() => {
    if (!wide || all) return;
    // The list is loaded the first time it is asked for.
    void import('emojibase-data/en/compact.json')
      .then((data) => setAll((data.default as Emoji[]).filter((each) => each.group !== undefined && each.group !== 2).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))))
      .catch((error) => {
        if (isChunkError(error)) reportChunkError();
      });
  }, [wide]);
  const words = find.trim().toLowerCase();
  const found = all?.filter((each) => !words || each.label.toLowerCase().includes(words) || each.tags?.some((tag) => tag.startsWith(words)));
  return (
    <div className={`ch-pick${wide ? ' wide' : ''}${up ? ' up' : ''}`} ref={box} onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="quick">
        {QUICK.map((emoji) => (
          <button type="button" key={emoji} onClick={() => onPick(emoji)}>
            {emoji}
          </button>
        ))}
        {!wide && (
          <button type="button" className="more" title={t('chat.allEmoji')} aria-label={t('chat.allEmoji')} onClick={() => setWide(true)}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      {wide && (
        <>
          <input autoFocus className="find" placeholder={t('chat.findEmoji')} value={find} onChange={(event) => setFind(event.target.value)} />
          <div className="grid">
            {found?.slice(0, 400).map((each) => (
              <button type="button" key={each.unicode} title={each.label} onClick={() => onPick(each.unicode)}>
                {each.unicode}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** The @ of a conversation's boxes: its people, the person's agents they wake, and in a room @room, @here and @everyone. */
function useChatMentions(editor: RefObject<ScrawlEditor | null>, server: ChatServer, chat: ChatInfo) {
  const agents = useWakeable(server.url);
  return useMentions(editor, (query) => [
    ...others(chat, server.me)
      .filter((person) => !chat.gone.includes(person.id) && person.name.toLowerCase().split(/\s+/).some((word) => word.startsWith(query)))
      .map((person) => ({ key: person.id, label: person.name, insert: personLink(person.name, person.id) })),
    ...agentChoices(agents, query, t('mention.yourAgent')),
    ...(chat.kind !== 'direct' ? ROOM_WORDS.filter((word) => word.startsWith(query)).map((word) => ({ key: `@${word}`, label: `@${word}`, sub: t('chat.notifyRoom', { name: `#${chat.name}` }), insert: roomMention(word) })) : []),
  ]);
}

/** That list: over the box that sends; at the @ in a message being changed. */
function ChatMentionList({ mentions, server, chat, atCaret = false }: { mentions: ReturnType<typeof useMentions>; server: ChatServer; chat: ChatInfo; atCaret?: boolean }) {
  if (!mentions.open) return null;
  return (
    <MentionList
      caption={chat.kind === 'direct' ? t('chat.inDirect') : t('chat.inRoom', { name: `#${chat.name}` })}
      choices={mentions.choices}
      picked={mentions.picked}
      onChoose={mentions.choose}
      face={(choice) =>
        ROOM_WORDS.some((word) => choice.key === `@${word}`) ? (
          <span className="atr">
            <Icon name="people" />
          </span>
        ) : (
          <Face id={choice.key} name={choice.label} size="sm" online={server.active.includes(choice.key)} agent={choice.agent} />
        )
      }
      {...(atCaret && { at: mentions.caret() })}
    />
  );
}

/** A message's words changed where they are: Enter or a click away keeps them, Esc or Cancel leaves them; @ mentions as in the box that sends. */
function MessageEditor({ body, server, chat, onSave, onCancel }: { body: string; server: ChatServer; chat: ChatInfo; onSave: (body: string) => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const editor = useRef<ScrawlEditor | null>(null);
  const done = useRef(false);
  const mentions = useChatMentions(editor, server, chat);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) onSave(editor.current?.view.state.doc.toString() ?? body);
    else onCancel();
  };
  useEffect(() => {
    // On a phone, a sentence begins with a capital, as in a note. No `/` menu: a message is not a note.
    const made = createEditor({ parent: box.current!, doc: body, touch: isPhone(), slash: false, onChange: () => window.setTimeout(mentions.look) });
    editor.current = made;
    made.view.focus();
    made.view.dispatch({ selection: { anchor: made.view.state.doc.length } });
    const away = (event: globalThis.MouseEvent) => {
      // The @ list is put on the page's body, apart from the box: a click on it is not away.
      if (!box.current?.parentElement?.contains(event.target as Node) && !(event.target as Element).closest?.('.ch-pop')) finish(true);
    };
    window.addEventListener('mousedown', away);
    return () => {
      window.removeEventListener('mousedown', away);
      made.destroy();
    };
  }, []);
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const view = editor.current?.view;
    if (!view) return;
    if (mentions.onKeyDown(event)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      finish(false);
    } else if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.nativeEvent.isComposing && !editorTakesEnter(view) && !inFence(view.state.doc.toString(), view.state.selection.main.head)) {
      event.preventDefault();
      event.stopPropagation();
      finish(true);
    }
  };
  return (
    <div className="ch-editing" onKeyDownCapture={onKeyDownCapture} onKeyUp={mentions.look} onMouseUp={mentions.look}>
      <ChatMentionList mentions={mentions} server={server} chat={chat} atCaret />
      <div className="ch-edit-box" ref={box} />
      <button type="button" className="ch-cancel" onMouseDown={(event) => event.preventDefault()} onClick={() => finish(false)}>
        {t('dialog.cancel')}
      </button>
    </div>
  );
}

/** Whether a place in the text is inside a code block, where Enter is a new line. */
function inFence(text: string, at: number): boolean {
  return (text.slice(0, at).match(/^\s*```/gm)?.length ?? 0) % 2 === 1;
}

/** What the formatting row does, after the note's format bar: marks, then blocks. */
const FORMATS: { title: MessageKey; mark?: string; icon?: IconName; className?: string; on: keyof FormatState; run: (view: EditorView) => void }[] = [
  { title: 'format.bold', mark: 'B', className: 'fmt-bold', on: 'bold', run: (view) => toggleBold(view) },
  { title: 'format.italic', mark: 'I', className: 'fmt-italic', on: 'italic', run: (view) => toggleItalic(view) },
  { title: 'format.strike', mark: 'S', className: 'fmt-strike', on: 'strike', run: (view) => toggleStrike(view) },
  { title: 'format.code', mark: '</>', on: 'code', run: (view) => toggleCode(view) },
  { title: 'format.listTitle', icon: 'list', on: 'list', run: (view) => toggleList('bullet')(view) },
  { title: 'format.quote', icon: 'quote', on: 'quote', run: (view) => toggleLinePrefix('quote')(view) },
  { title: 'format.codeBlock', icon: 'codeBlock', on: 'codeBlock', run: (view) => toggleCodeBlock(view) },
];

/**
 * The box to write in: Markdown in the editor notes have; Enter sends; @ offers the people of the
 * conversation; + adds files, a code block or a chip; the microphone records a voice message.
 */
/**
 * New message's box on a phone (design/chat.md 25): no conversation is there yet. Send makes it, or
 * finds the one there is, sends there and opens it; with no one picked it does not send.
 */
export interface FreshBox {
  placeholder: string;
  make: (() => Promise<ChatInfo>) | null;
  onSent: (chat: ChatInfo) => void;
}

/** What is copied, put in as the editor's own paste does. Asked for in a touch, an iPhone shows its Paste at the finger first. */
async function pasteInto(view: ScrawlEditor['view']) {
  const data = new DataTransfer();
  try {
    for (const item of await navigator.clipboard.read()) {
      for (const type of item.types) {
        const blob = await item.getType(type);
        if (type.startsWith('image/')) data.items.add(new File([blob], `image.${type.slice(6)}`, { type }));
        else data.setData(type, await blob.text());
      }
    }
  } catch {
    // Paste was not tapped, or nothing is copied.
    return;
  }
  view.contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
}

export function Composer({ server, chat, replyTo, nameOf, menu, links, dropping, addFiles: addFilesHere, onCancelReply, phone = false, fresh }: {
  server: ChatServer;
  chat: ChatInfo;
  replyTo: ChatMessage | null;
  nameOf: (id: string) => string;
  menu: Props['menu'];
  links: ChatLinks;
  dropping: boolean;
  /** Where the conversation hands the files dropped on it. */
  addFiles: RefObject<((files: File[]) => void) | null>;
  onCancelReply: () => void;
  /** The phone's box: +, the words, and Send or the microphone held to record. */
  phone?: boolean;
  /** New message's box: `chat` stands for the conversation to be, its people or its room. */
  fresh?: FreshBox;
}) {
  const one = store.server(server.url);
  // New message's words are kept apart from every conversation's until they are sent.
  const draftKey = fresh ? 'new' : chat.id;
  const box = useRef<HTMLDivElement>(null);
  const editor = useRef<ScrawlEditor | null>(null);
  const [text, setText] = useState(() => draftOf(server.url, draftKey));
  // The formatting row, which Aa opens over the box; and the emoji, over it too.
  const [formatting, setFormatting] = useState(false);
  // What applies where the cursor is, Bold pressed before writing too: its button is pressed.
  const [format, setFormat] = useState<FormatState | null>(null);
  const [emoji, setEmoji] = useState(false);
  // The files on their way into the message, over the box; and a voice message being recorded in its place.
  const [going, setGoing] = useState<Going[]>([]);
  const goingNow = useRef(going);
  goingNow.current = going;
  const [recording, setRecording] = useState(false);
  // On a phone the box is a pill until it is tapped, a card with the words over Aa, emoji, @ and Send while in use.
  const [focused, setFocused] = useState(false);
  const placeholder = fresh ? fresh.placeholder : messageTo(chat, server.me);
  // Send held while New message's conversation is being made.
  const making = useRef(false);

  /** Where a message goes: this conversation, or in New message's box the one made or found for it. */
  const target = async (): Promise<ChatInfo | null> => {
    if (!fresh) return chat;
    if (!fresh.make || making.current) return null;
    making.current = true;
    try {
      return await fresh.make();
    } catch {
      links.say(t('chat.notMade'));
      return null;
    } finally {
      making.current = false;
    }
  };

  const change = (key: string, patch: Partial<Going>) => setGoing((was) => was.map((each) => (each.key === key ? { ...each, ...patch } : each)));
  const letGo = (each: Going) => {
    if (each.preview) URL.revokeObjectURL(each.preview);
  };
  useEffect(() => () => goingNow.current.forEach(letGo), []);

  /** Files for the message, in the box until Send: they go with it, uploaded as it is shown (design/chat.md 28). */
  const add = (files: File[]) => {
    if (!one || !files.length) return;
    const room = MAX_FILES - goingNow.current.length;
    if (files.length > room) links.say(t('chat.tooMany', { count: MAX_FILES }));
    const limit = server.maxFileMb;
    const added: Going[] = [];
    for (const file of files.slice(0, Math.max(0, room))) {
      if (limit !== null && file.size > limit * 1024 * 1024) {
        links.say(t('chat.tooLarge', { size: limitText(limit) }));
        continue;
      }
      const each: Going = { key: crypto.randomUUID(), name: file.name || 'file', type: file.type, size: file.size, preview: isImage(file) ? URL.createObjectURL(file) : null, blob: file };
      added.push(each);
      // A video's picture, for the box.
      if (!each.preview) void measure(file).then((measured) => measured.thumb && change(each.key, { preview: URL.createObjectURL(measured.thumb) }));
    }
    if (added.length) setGoing((was) => [...was, ...added]);
    editor.current?.view.focus();
  };
  const adding = useRef(add);
  adding.current = add;
  useEffect(() => {
    addFilesHere.current = (files) => adding.current(files);
    return () => {
      addFilesHere.current = null;
    };
  }, []);

  const remove = (key: string) => {
    const each = goingNow.current.find((one) => one.key === key);
    if (each) letGo(each);
    setGoing((was) => was.filter((one) => one.key !== key));
  };

  /** Photos and files…: the device's own picker, many at once; on a phone the photos, or the camera. */
  const pickHere = (accept = '', camera = false) => pickFiles({ accept, many: !camera, camera }, add);

  /** Puts a chip where the cursor is, apart from the words around it. */
  const putChip = (chip: string, at?: number) => {
    const view = editor.current?.view;
    if (!view) return;
    const from = at ?? view.state.selection.main.head;
    const before = view.state.doc.sliceString(Math.max(0, from - 1), from);
    const insert = `${before && !/\s/.test(before) ? ' ' : ''}${chip} `;
    view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length } });
    view.focus();
  };

  const plusMenu = (event: MouseEvent) =>
    // An iPhone's own picker asks the same three, over the button: not asked twice.
    phone && onIos() ? pickHere() : menu(
      event,
      phone
        ? [
            { label: t('chat.photoLibrary'), icon: 'image', run: () => pickHere('image/*,video/*') },
            { label: t('chat.camera'), icon: 'image', run: () => pickHere('image/*', true) },
            { label: t('chat.fileDots'), icon: 'file', run: () => pickHere() },
          ]
        : [
      { label: t('chat.photosFiles'), icon: 'image', run: () => pickHere() },
      {
        label: t('chat.codeBlock'),
        icon: 'codeBlock',
        run: () => {
          const view = editor.current?.view;
          if (view) toggleCodeBlock(view);
          view?.focus();
        },
      },
      { label: t('chat.itemChip'), icon: 'link', run: () => void links.pick(server.url).then((chip) => (chip ? putChip(chip) : editor.current?.view.focus())) },
          ],
    );

  // On a phone the microphone is held: drawn left the recording is dropped, drawn up it is locked
  // and waits for Send in the bar a computer has; let go, it is sent.
  const [hold, setHold] = useState<{ x: number; y: number; dx: number; since: number } | null>(null);
  const holding = useRef<{ recording: Promise<Recording | null>; done: boolean } | null>(null);
  const [locked, setLocked] = useState<Recording | null>(null);
  const slideHint = useRef<HTMLSpanElement>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!hold) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 200);
    return () => window.clearInterval(timer);
  }, [hold !== null]);
  const dropHold = () => {
    const now = holding.current;
    if (!now || now.done) return;
    now.done = true;
    void now.recording.then((recording) => recording?.stop());
    setHold(null);
  };
  const mic = {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Not captured: the finger's moves still reach the button while it stays on it.
      }
      const recording = Recording.start();
      holding.current = { recording, done: false };
      setHold({ x: event.clientX, y: event.clientY, dx: 0, since: Date.now() });
      void recording.then((started) => {
        if (started) return;
        dropHold();
        links.say(t('format.noMicrophone'));
      });
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const now = holding.current;
      if (!hold || !now || now.done) return;
      const dx = event.clientX - hold.x;
      const dy = event.clientY - hold.y;
      if (dx < -CANCEL_X) return dropHold();
      if (dy < -LOCK_Y) {
        now.done = true;
        setHold(null);
        void now.recording.then((recording) => {
          if (!recording) return;
          setLocked(recording);
          setRecording(true);
        });
        return;
      }
      const clamped = Math.min(0, dx);
      if (slideHint.current) {
        slideHint.current.style.transform = `translate3d(${clamped / 2}px, 0, 0)`;
        slideHint.current.style.opacity = String(1 + clamped / CANCEL_X);
      }
    },
    onPointerUp: () => {
      const now = holding.current;
      if (!now || now.done) return;
      now.done = true;
      setHold(null);
      void now.recording.then(async (recording) => {
        if (!recording) return;
        const seconds = recording.seconds();
        const blob = await recording.stop();
        // A tap is not a recording: it says how to make one.
        if (seconds < 0.6) return links.say(t('chat.holdToRecord'));
        await sendVoice(blob, seconds).catch(() => undefined);
      });
    },
    onPointerCancel: dropHold,
  };

  // An iPhone offers no Paste on a box not in use: held, it is asked for here.
  // shortcut: the phone allows that for 0.75 s after the finger came down; held longer, the box opens or nothing comes, and a tap in it offers Paste.
  const pressed = useRef<{ x: number; y: number; at: number } | null>(null);
  const lifted = useRef(-Infinity);
  const paste = {
    onTouchStart: (event: TouchEvent) => {
      const touch = event.touches[0]!;
      const closed = onIos() && !open && event.touches.length === 1 && !(event.target as Element).closest('button');
      pressed.current = closed ? { x: touch.clientX, y: touch.clientY, at: Date.now() } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const from = pressed.current;
      const touch = event.changedTouches[0]!;
      pressed.current = null;
      if (!from || Date.now() - from.at < HOLD_MS || Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > 10) return;
      lifted.current = event.timeStamp;
      if (editor.current) void pasteInto(editor.current.view);
    },
    // What is pasted may open the box before that finger's click comes: it is for the box, not for the button there by then.
    onClickCapture: (event: MouseEvent) => {
      if (event.timeStamp - lifted.current > 400 || !(event.target as Element).closest('button')) return;
      event.preventDefault();
      event.stopPropagation();
      if (editor.current) focusOnCapital(editor.current.view, true);
    },
  };

  /** A voice message: its recording sent, then the message with it, an answer when one is being written. */
  const sendVoice = async (blob: Blob, seconds: number) => {
    if (!one) return;
    const type = blob.type || 'audio/webm';
    const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}.${String(now.getMinutes()).padStart(2, '0')}`;
    let to: ChatInfo | null = null;
    try {
      const sent = await one.upload(blob, () => undefined, new AbortController().signal);
      to = await target();
      if (to) one.send(to.id, '', replyTo?.id ?? null, [{ hash: sent.hash, name: `${t('chat.voiceFile', { stamp })}.${extension}`, type, size: sent.size, duration: Math.round(seconds * 10) / 10 }]);
    } catch (error) {
      links.say(t('chat.notUploaded'));
      throw error;
    }
    setRecording(false);
    setLocked(null);
    onCancelReply();
    if (to && fresh) return fresh.onSent(to);
    window.setTimeout(() => editor.current && focusOnCapital(editor.current.view));
  };

  const mentions = useChatMentions(editor, server, chat);
  const look = mentions.look;

  useEffect(() => {
    const made = createEditor({
      parent: box.current!,
      doc: text,
      // On a phone, a sentence begins with a capital, as in a note. No `/` menu: a message is not a note.
      touch: phone,
      slash: false,
      onChange: (doc) => {
        setText(doc);
        keepDraft(server.url, draftKey, doc);
        if (doc.trim() && !fresh) one?.typing(chat.id);
        window.setTimeout(look);
      },
      // Pasted and dropped files, a screenshot too, go in the message.
      addFiles: (files) => adding.current(files),
      pastedFiles: isDesktop ? clipboardFilesOnDesktop : undefined,
      onEmptyPaste: () => links.say(t('editor.pasteNothing')),
      onStats: () => editor.current && setFormat(formatState(editor.current.view.state)),
      placeholder: () => {
        const shown = document.createElement('span');
        shown.textContent = placeholder;
        return shown;
      },
    });
    editor.current = made;
    // "Message #general in Acme" names the box for a screen reader too, which has no label to read.
    made.view.contentDOM.setAttribute('aria-label', placeholder);
    if (!phone) made.view.focus();
    made.view.dispatch({ selection: { anchor: made.view.state.doc.length } });
    return () => {
      made.destroy();
      editor.current = null;
    };
  }, []);

  // On the first letter an iPhone centres the editable element over the keyboard, scrolling the
  // whole page even with the cursor in sight. Extend that element up to put its centre there
  // already. The opposite margin keeps the lines in place and the box clips the extra space.
  useLayoutEffect(() => {
    if (!phone || !focused || !onIos()) return;
    const view = editor.current?.view;
    const frame = box.current?.closest('.mb');
    if (!view || !frame) return;
    const field = view.contentDOM;
    const centre = () => {
      const page = frame.getBoundingClientRect();
      const lines = view.dom.getBoundingClientRect();
      const extra = frame.classList.contains('keyboard') ? Math.max(0, Math.round(lines.top + lines.bottom - page.top - page.bottom)) : 0;
      field.style.paddingTop = `calc(var(--chp-over) + ${extra}px)`;
      field.style.marginTop = `${-extra}px`;
    };
    centre();
    const watch = new ResizeObserver(centre);
    watch.observe(frame);
    watch.observe(view.dom);
    return () => {
      watch.disconnect();
      field.style.paddingTop = '';
      field.style.marginTop = '';
    };
    // Empty, the box is taller (phone.css, `.blank`): its first letter changes both in one frame.
  }, [phone, focused, text === '']);

  useEffect(() => {
    // Still in the tap on Reply, but once React is done: room is made for the keyboard at once, which it cannot do in an effect.
    if (replyTo) queueMicrotask(() => editor.current && focusOnCapital(editor.current.view, true));
  }, [replyTo?.id]);

  /** @ where the cursor is, apart from a word before it: the mention list opens. */
  const startMention = mentions.start;
  /** An emoji where the cursor is, in place of what is selected. */
  const putEmoji = (chosen: string) => {
    const view = editor.current?.view;
    setEmoji(false);
    if (!view) return;
    const at = view.state.selection.main;
    view.dispatch({ changes: { from: at.from, to: at.to, insert: chosen }, selection: { anchor: at.from + chosen.length } });
    view.focus();
  };

  // The files go with the words, uploaded once the message is in the conversation.
  const canSend = (text.trim() !== '' || going.length > 0) && (!fresh || fresh.make !== null);
  const open = focused || text.trim() !== '' || going.length > 0 || replyTo !== null;

  const send = () => {
    const view = editor.current?.view;
    const body = view?.state.doc.toString() ?? '';
    if (!view || !canSend || !one) return;
    const deliver = (to: ChatInfo) => {
      one.send(to.id, body.trim() ? body : '', replyTo?.id ?? null, [], going.map((each) => each.blob));
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: '' } });
      keepDraft(server.url, draftKey, '');
      setText('');
      going.forEach(letGo);
      setGoing([]);
      onCancelReply();
      fresh?.onSent(to);
    };
    if (!fresh) return deliver(chat);
    void target().then((to) => to && deliver(to));
  };

  const onKeyDownCapture = (event: KeyboardEvent) => {
    const view = editor.current?.view;
    if (!view) return;
    if (mentions.onKeyDown(event)) return;
    if (event.key === 'Escape' && replyTo) {
      event.preventDefault();
      onCancelReply();
      return;
    }
    // On a phone Enter is a new line; Send sends.
    if (phone || event.key !== 'Enter' || event.shiftKey || event.altKey || event.nativeEvent.isComposing || editorTakesEnter(view)) return;
    if (inFence(view.state.doc.toString(), view.state.selection.main.head)) return;
    event.preventDefault();
    event.stopPropagation();
    send();
  };

  // A row of the sidebar dragged in: a note, a list, a board or a collection, as a chip.
  const takesItem = (event: DragEvent) => event.dataTransfer.types.includes(ITEM_DRAG_TYPE);

  return (
    <div
      className={`ch-cmp${phone ? ' chp-box' : ''}${text.trim() || going.length || recording || dropping ? ' on' : ''}${recording ? ' rec' : ''}${hold ? ' holding' : ''}`}
      onFocus={() => setFocused(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setFocused(false)}
      onKeyDownCapture={recording ? undefined : onKeyDownCapture}
      onKeyUp={look}
      onMouseUp={look}
      onDragOverCapture={(event) => {
        if (!takesItem(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDropCapture={(event) => {
        if (!takesItem(event)) return;
        event.preventDefault();
        event.stopPropagation();
        const chip = links.chipOf(server.url, event.dataTransfer.getData(ITEM_DRAG_TYPE));
        if (!chip) return links.say(t('chat.notOnServer'));
        const view = editor.current?.view;
        putChip(chip, view?.posAtCoords({ x: event.clientX, y: event.clientY }) ?? undefined);
      }}
    >
      {recording && (
        <RecorderBar
          onSend={sendVoice}
          onCancel={() => {
            setRecording(false);
            setLocked(null);
            if (!phone) window.setTimeout(() => editor.current?.view.focus());
          }}
          {...(locked && { going: locked })}
        />
      )}
      {replyTo && (
        <div className="rp" role="group" aria-label={t('chat.replying', { name: writerOf(replyTo, nameOf) })}>
          <div className="ch-q">
            <b>{writerOf(replyTo, nameOf)}</b>
            <span>{quoteText(replyTo.body, replyTo.files[0]?.type ?? null)}</span>
          </div>
          <button type="button" className="x" aria-label={t('dialog.cancel')} onClick={onCancelReply}>
            <Icon name="close" />
          </button>
        </div>
      )}
      <ChatMentionList mentions={mentions} server={server} chat={chat} />
      {formatting && (
        <div className="fmt" onMouseDown={(event) => event.preventDefault()}>
          {FORMATS.map((item) => (
            <button
              type="button"
              key={item.title}
              className={item.className ?? ''}
              title={t(item.title)}
              aria-label={t(item.title)}
              aria-pressed={Boolean(format?.[item.on])}
              onClick={() => {
                const view = editor.current?.view;
                if (view) item.run(view);
                view?.focus();
              }}
            >
              {item.icon ? <Icon name={item.icon} /> : item.mark}
            </button>
          ))}
        </div>
      )}
      {!phone && <Tray going={going} onRemove={remove} />}
      {phone ? (
        // A pill with + and the microphone; in use, the words over +, Aa, @ and Send; emoji are on the keyboard.
        <div
          className={`chp-row${open && !hold ? ' open' : ''}${text === '' ? ' blank' : ''}`}
          {...paste}
          // The pill tapped: the box is focused here, on a capital, not by the tap.
          onMouseDown={(event) => !open && !(event.target as Element).closest('button') && event.preventDefault()}
          onClick={(event) => !open && !(event.target as Element).closest('button') && editor.current && focusOnCapital(editor.current.view, true)}
        >
          <Tray going={going} onRemove={remove} />
          {!open && !hold && (
            <button type="button" className="pl" aria-label={t('chat.add')} onMouseDown={(event) => event.preventDefault()} onClick={plusMenu}>
              <Icon name="plus" />
            </button>
          )}
          <div className={hold ? 'in gone' : 'in'} ref={box} />
          {hold && (
            <>
              <span className="rd" />
              <span className="tm">{clock((Date.now() - hold.since) / 1000)}</span>
              <span ref={slideHint} className="sl">
                <Icon name="back" />
                {t('chat.slideToCancel')}
              </span>
            </>
          )}
          {!open && (
            <button type="button" key="mic" className={hold ? 'mic big' : 'mic'} aria-label={t('chat.holdToRecord')} {...mic}>
              <Icon name="audio" />
            </button>
          )}
          {hold && (
            <span className="chp-lockp" aria-hidden="true">
              <Icon name="lock" />
              <Icon name="up" />
            </span>
          )}
          {open && !hold && (
            <div className="bar">
              <button type="button" className="pl" aria-label={t('chat.add')} onMouseDown={(event) => event.preventDefault()} onClick={plusMenu}>
                <Icon name="plus" />
              </button>
              <button type="button" className={`ib${formatting ? ' on' : ''}`} aria-label={t('chat.format')} aria-pressed={formatting} onMouseDown={(event) => event.preventDefault()} onClick={() => setFormatting(!formatting)}>
                <span className="aa">Aa</span>
              </button>
              <button type="button" className="ib" aria-label={t('chat.mention')} onMouseDown={(event) => event.preventDefault()} onClick={startMention}>
                <Icon name="at" />
              </button>
              <span className="gap" />
              <button type="button" className={`send${canSend ? ' go' : ''}`} aria-label={t('chat.send')} disabled={!canSend} onMouseDown={(event) => event.preventDefault()} onClick={send}>
                <Icon name="send" />
              </button>
            </div>
          )}
        </div>
      ) : (
      <>
      <div className="in" ref={box} />
      <div className="bar">
        <button type="button" className="ib" title={t('chat.add')} aria-label={t('chat.add')} onMouseDown={(event) => event.preventDefault()} onClick={plusMenu}>
          <Icon name="plus" />
        </button>
        <button type="button" className={`ib${formatting ? ' on' : ''}`} title={t('chat.format')} aria-label={t('chat.format')} aria-pressed={formatting} onMouseDown={(event) => event.preventDefault()} onClick={() => setFormatting(!formatting)}>
          <span className="aa">Aa</span>
        </button>
        <button type="button" className="ib" title={t('chat.mention')} aria-label={t('chat.mention')} onMouseDown={(event) => event.preventDefault()} onClick={startMention}>
          <Icon name="at" />
        </button>
        <button type="button" className={`ib${emoji ? ' on' : ''}`} title={t('chat.emoji')} aria-label={t('chat.emoji')} onMouseDown={(event) => event.preventDefault()} onClick={() => setEmoji(!emoji)}>
          <Icon name="smile" />
        </button>
        {emoji && <ReactionPicker onPick={putEmoji} onClose={() => setEmoji(false)} />}
        <span className="gap" />
        <button type="button" className="ib" title={t('chat.record')} aria-label={t('chat.record')} onMouseDown={(event) => event.preventDefault()} onClick={() => setRecording(true)}>
          <Icon name="audio" />
        </button>
        <button type="button" className={`send${canSend ? ' go' : ''}`} title={t('chat.send')} aria-label={t('chat.send')} disabled={!canSend} onMouseDown={(event) => event.preventDefault()} onClick={send}>
          <Icon name="send" />
        </button>
      </div>
      </>
      )}
    </div>
  );
}

/** How many lines a message shows on a phone before it folds. */
const FOLD_LINES = 12;

/** Batch fold measurements in a single animation frame so opening a chat avoids N synchronous reflows. */
const foldQueue = new Set<() => void>();
let foldFrame = 0;
function scheduleFold(measure: () => void) {
  foldQueue.add(measure);
  if (foldFrame) return;
  foldFrame = requestAnimationFrame(() => {
    foldFrame = 0;
    const jobs = [...foldQueue];
    foldQueue.clear();
    const writes: (() => void)[] = [];
    for (const job of jobs) {
      const apply = (job as () => (() => void) | void)();
      if (apply) writes.push(apply);
    }
    for (const write of writes) write();
  });
}

/**
 * On a phone a message longer than twelve lines folds (design/chat.md 25), measured as it is
 * drawn; Show more opens it where it is, and Show less folds it again.
 */
function useFold(body: RefObject<HTMLDivElement | null>, html: string, on: boolean): { className: string; more: ReactNode } {
  const [foldable, setFoldable] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const box = body.current;
    if (!on || !box) {
      setFoldable(false);
      return;
    }
    let live = true;
    const job = () => {
      if (!live || !body.current) return;
      const line = parseFloat(getComputedStyle(body.current).lineHeight) || 22;
      const tall = body.current.scrollHeight > line * FOLD_LINES + line / 2;
      return () => live && setFoldable(tall);
    };
    scheduleFold(job);
    return () => {
      live = false;
      foldQueue.delete(job);
    };
  }, [html, on]);
  return {
    className: foldable && !open ? 'bd fold' : 'bd',
    more: foldable && (
      <button type="button" className="ch-more" onClick={() => setOpen(!open)}>
        {open ? t('chat.showLess') : t('chat.showMore')}
      </button>
    ),
  };
}

/** How far the held microphone is drawn left to drop the recording, and up to lock it. */
const CANCEL_X = 110;
const LOCK_Y = 80;
