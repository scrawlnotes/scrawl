import { type Beside, type ChatInfo, DEFAULT_LOOK, dirname, type FolderLook, parseChatLink, type Found, type NodeTimes, type Orders, INBOX_TASKS, isQuickNote, isUnder, sortedNodes, inSpace, listName, shownName, spaceOf, type TaskFilter, type TrashItem, type TreeNode, type Version } from '@scrawlnotes/core';
import { revealCursor } from '@scrawlnotes/editor';
import { locale, t } from '@scrawlnotes/i18n';
import { type FormEvent, Fragment, lazy, type MouseEvent, type PointerEvent, type ReactNode, type TouchEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { PhoneCalendarView } from './PhoneUpcoming';
import { BACK_EDGE, haptic, settle, Speed } from './motion';
import { Icon, type IconName } from './Icon';
import { holdToDrag } from './touchDrag';
import { boardOf, CALENDAR, CHAT, collectionPathOf, collectionTab, countItems, FILES, filterOf, MENTIONS, folderLabel, folderOf, iconOf, isNote, nameOf, pathOf, placeOver, seenText, spaceLabel, spaceWhere, tabOf, tasksOf, TRASH, UPCOMING } from './items';
import type { SpaceView } from './session';
import { type FavoriteRow, Lock, Locked } from './Sidebar';
import { restrictionOf, useAccessLists } from './access';
import { PhoneAbout, type Section, sectionValue, SettingsSection, settingsSections, type SettingsValues } from './Settings';
import { LazyBoundary } from './LazyBoundary';
const PhoneAgents = lazy(() => import('./Agents').then((m) => ({ default: m.PhoneAgents })));
const PhoneAgent = lazy(() => import('./Agents').then((m) => ({ default: m.PhoneAgent })));
const PhoneConnectAgent = lazy(() => import('./Agents').then((m) => ({ default: m.PhoneConnectAgent })));
const PhoneAgentConnected = lazy(() => import('./Agents').then((m) => ({ default: m.PhoneAgentConnected })));
const PhoneAgentReplies = lazy(() => import('./Agents').then((m) => ({ default: m.PhoneAgentReplies })));
import { type AgentApp, agentOf, APP_NAMES, linkId } from './agentList';
import { useKnownAgents } from './agentStore';
import { PhoneLogs, useLogView } from './Logs';
import { Spin } from './Loading';
import { PhoneAddSpaceSheet, PhonePersonalPage, PhoneSpaceMenu, PhoneSpacePage, PhoneSpacesList, PhoneThisDevice, RemoveSpaceSheet, spacePlace } from './PhoneSpaces';
import { PhoneSyncList, PhoneSyncPage, PhoneSyncStrip } from './PhoneSync';
import { askHome, closeStrip, useHome } from './homeScreen';
import { NEW_HOME } from './moved';
import type { SpaceSyncView } from './sync';
import { percent, placeName, signInAsk, signInFresh, stripOf } from './SyncViews';
import { leaveServerSpace, PhoneServerPage, SignOutSheet, spacesOn, YouAre } from './ServerPeople';
import { hostOf, knownServers } from './servers';
import { type PersonActions, PhoneSearch, type SearchAction, type Thing } from './Search';
import { PhoneChatSearch } from './ChatSearch';
import type { Hit } from './messageSearch';
import { useAwakeWhileWriting } from './awake';
import { measureKeyboard } from './keyboardMeasure';
import { ActionSheet, AskSheet, Empty, PageOnTop, setPhoneFrame, stillOf, suppressClick, useViewport } from './sheets';
import { LabelsPage } from './labels';
import type { ChatLinks } from './Chat';
import { type AccessList, AccessWindow, useAccessChoice } from './AccessWindow';
import type { MenuHead, MenuItem } from './dialogs';
import { canAddPeople, conversationMenu, type InfoTab } from './ChatRooms';
import { canOpen, store as chatStore, useChat } from './chatStore';
import { partName, PhoneChatConversation, PhoneChatInfo, PhoneChatList, PhoneChatPart } from './PhoneChat';
import { PhoneAddPeople, PhoneBrowseRooms, PhoneNewMessage, PhoneNewRoom } from './PhoneChatNew';
import { LiveStrip } from './calls/Calls';
import { ringFromNotice } from './calls/callStore';
import { PhoneCall } from './calls/PhoneCall';
import { titleOf as chatTitle } from './ChatFaces';
import { HELP, HELP_PAGES, helpTopic, type HelpTopic } from './help/index';
const HelpPhoneNote = lazy(() => import('./Help').then((m) => ({ default: m.HelpPhoneNote })));

// A phone has a layout of its own, after the Phone views of design/mockups.html: a tab bar with
// Recent, Browse, Today and Search at its foot, and in each of them a stack of pages. A page slides in from the
// right over the one it was opened from, and goes back by the button at its top, which says where
// it goes, or by a swipe from the left edge. What is open (a note, a list, a board, a keys file, a
// collection, a filter) is drawn once, by the app, and moved into the page that shows it. Nothing
// is opened or closed as a tab: what was opened last is Search's Recent, and the app closes the
// rest of the tabs by itself.

/**
 * The places of the tab bar; Chat is the last with a server that has messaging. With one that has
 * calls, Calls comes after it, and Search leaves the bar for a search box at Browse's top (design/calls.md 18).
 * Settings is a page from Browse's last rows.
 */
export type Place = 'search' | 'browse' | 'today' | 'calendar' | 'chat' | 'calls';
const PLACES: Place[] = ['search', 'browse', 'today', 'calendar'];
const WITH_CALLS: Place[] = ['browse', 'today', 'calendar', 'chat', 'calls'];
const PLACE_ICONS: Record<Place, IconName> = { search: 'search', browse: 'folder', today: 'tasks', calendar: 'calendar', chat: 'chat', calls: 'phone' };
/** Each place that has pages, on the bar or not: something opened from a conversation is a page of Chat's or Calls'. */
const ALL_PLACES = Object.keys(PLACE_ICONS) as Place[];
const nameOfPlace = (place: Place) => t(({ search: 'phone.search', browse: 'phone.browse', today: 'side.scheduled', calendar: 'calendar.calendar', chat: 'chat.title', calls: 'calls.title' } as const)[place]);

/**
 * What a page of a place shows: its first page, a folder, something open, the trash, the settings
 * or a section of them, a space, sync: with no `space` every space's, else one's, `named` by the
 * space when opened from every space's.
 */
type PageKind =
  | { kind: 'root' }
  | { kind: 'folder'; path: string }
  // An app's page: its Today and its modules' screens (design/app-home.md 7).
  | { kind: 'app'; path: string }
  | { kind: 'item'; id: string }
  | { kind: 'trash' }
  | { kind: 'files' }
  | { kind: 'mentions' }
  // Search from Browse's top, where the tab bar has Calls.
  | { kind: 'search' }
  | { kind: 'settings' }
  | { kind: 'section'; section: Section }
  // An agent of Settings › Agents, and connecting one: which app, then its steps, for one server from its page (design/agent.md 8.1).
  | { kind: 'agent'; id: string }
  | { kind: 'connectAgent'; app?: AgentApp; url?: string }
  // It has connected, in the steps' place; and turning on its replies in a server's chats.
  | { kind: 'agentConnected'; id: string; url: string }
  | { kind: 'agentReplies'; id: string; url: string }
  // Help (design/help.md): its topics, a topic's pages, and a page, a note of its own.
  | { kind: 'help' }
  | { kind: 'helpTopic'; id: string }
  | { kind: 'helpNote'; id: string }
  | { kind: 'space'; id: string | null }
  | { kind: 'server'; url: string }
  | { kind: 'sync'; space?: string | null; named?: boolean }
  | { kind: 'history'; path: string }
  | { kind: 'trashItem'; item: TrashItem }
  | { kind: 'version'; path: string; version: Version }
  | { kind: 'card'; board: string; id: string }
  | { kind: 'record'; dir: string; id: string }
  | { kind: 'labels'; path: string }
  // Quick notes' page, and a quick note's, a new one with no path (design/quick-notes.md 4).
  | { kind: 'quick' }
  | { kind: 'quickNote'; path: string | null; found?: [number, number][] }
  // Chat's pages: a conversation, at a message a link asked for; its Info; a part of its Info.
  | { kind: 'chatConv'; url: string; chat: string; target?: { message: string; at: number } }
  | { kind: 'chatInfo'; url: string; chat: string }
  | { kind: 'chatPart'; url: string; chat: string; tab: InfoTab }
  | { kind: 'chatSearch' };
/** A page, with the key it is drawn by. */
type Page = PageKind & { key: number };

/** A page's Select: its rows chosen together, and what the bar in the tab bar's place does with them. */
export interface PhoneChoice {
  choosing: boolean;
  count: number;
  /** Every row is chosen. */
  all: boolean;
  /** The page has anything to choose. */
  any: boolean;
  onStart: () => void;
  onAll: () => void;
  onDone: () => void;
  actions: { icon: IconName; label: string; danger?: boolean; run: () => void }[];
}

/** How long a page takes to slide in or out, as the stylesheet has it. */
const SLIDE_MS = 320;
/** How fast a page is flicked, pixels a millisecond, to go back, or to stay, however far it moved. */
const FLICK = 0.3;
/** How far a page moves before a finger's move counts as a swipe, either way. */
const SLOP = 8;
/** How many of the things opened last Browse shows; the app keeps no more of them open. */
const RECENT = 10;
/** How long a finger rests on a row before its menu opens. */
const HOLD_MS = 450;

/**
 * The pages a swipe goes back from anywhere on, as on iOS 26: nothing on them moves sideways. On a
 * task list, a board, a conversation and the rest, rows swipe themselves, and back is from the edge.
 */
const MIDDLE_BACK = new Set<PageKind['kind']>(['folder', 'trash', 'files', 'mentions', 'settings', 'section', 'agent', 'connectAgent', 'agentConnected', 'agentReplies', 'help', 'helpTopic', 'helpNote', 'space', 'server', 'sync', 'history', 'trashItem', 'version', 'card', 'record', 'labels', 'quickNote', 'chatInfo', 'chatPart', 'chatSearch']);
const middleBack = (page: Page) => MIDDLE_BACK.has(page.kind) || (page.kind === 'item' && page.id.endsWith('.md'));

/** Whether a touch starts on something that goes sideways itself: a field, or a box scrolling sideways. */
function sideways(target: EventTarget | null, stage: HTMLElement | null): boolean {
  for (let at = target instanceof Element ? target : null; at && at !== stage; at = at.parentElement) {
    if (at.matches('input, textarea, select, [data-sideways]')) return true;
    if (/auto|scroll/.test(getComputedStyle(at).overflowX) && at.scrollWidth > at.clientWidth + 1) return true;
  }
  return false;
}

/** Something that happened, shown for a moment; `undo` takes it back; `action` is a button of its own, Share. */
export interface Notice {
  text: string;
  undo?: () => void;
  action?: { label: string; run: () => void };
  /** Said first, in the accent: what stopped. */
  title?: string;
  /** What went wrong, kept until it is closed with its ×. */
  sticky?: boolean;
  /** On a computer, shown over an open window at the foot of the screen, not in the status bar. */
  toast?: boolean;
}

export interface PhoneProps {
  ready: boolean;
  tabs: string[];
  active: string | null;
  titles: Record<string, string>;
  tree: TreeNode[];
  /** The spaces beside the personal one, each a section of Browse. */
  spaces: SpaceView[];
  filters: TaskFilter[];
  counts: Record<string, number>;
  /** Where the app draws what is open; moved into the page that shows it. */
  item: HTMLElement;
  /** Told by the app as what is open is about to give its place to another. */
  itemLeaves: { current: (() => void) | null };
  /** What is open is in its page again: a note goes to where it was. */
  onItemBack: () => void;
  /** Tasks. */
  dueView: () => ReactNode;
  /** What Tasks' page has around its title (design/tasks.md 5): whose work under it, the chips of what it is filtered by and how many, Today's summary as it opens (design/day-planning.md 7), Filter's sheet, and its ··· when that has anything. */
  dueHead: () => { scope: ReactNode; brief: ReactNode; chips: ReactNode; asked: number; filter: () => void; menu?: () => void };
  /** Calendar: its page, what goes around its title, the day it is on, whether it shows that day or its month, and when it was last asked for. */
  calendar: { view: () => ReactNode; head: () => { scope: ReactNode; views: ReactNode; chips: ReactNode; asked: number; filter: () => void }; day: string; by: PhoneCalendarView; asked: number };
  /** Whether + adds to what is open: a task to a list. */
  canAdd: (id: string) => boolean;
  /** + on what is open, or on Today or Upcoming: a task, typed above the keyboard. */
  onAdd: (id: string) => void;
  trashView: ReactNode;
  /** A deleted item looked at as a page over the trash: `open` asks for it, `view` draws it, calling `done` once it is restored or deleted. */
  trashItem: {
    open: TrashItem | null;
    onShown: () => void;
    view: (item: TrashItem, done: () => void) => ReactNode;
  };
  /** The trash's Select: its rows chosen together, and what is done with them. */
  trashChoice: PhoneChoice;
  /** Files, a page from Browse beside the trash. */
  filesView: ReactNode;
  /** Mentions, a page from Browse under Files (design/mentions.html), and its Mark all as read while any is new. */
  mentionsView: ReactNode;
  /** Calls, a place of the tab bar where a server has them (design/calls.md 18); null without. */
  callsView: ReactNode | null;
  onReadAllMentions: (() => void) | null;
  filesChoice: PhoneChoice;
  /** Whether Files is on screen: what it lists is read only then. */
  onFilesShown: (shown: boolean) => void;
  /**
   * Search, a tab or a page from Browse's top: what it finds, read while it is on screen (`onShown`); `onPick` opens
   * what was found, but a folder, which opens as a page here, and a space, which Browse shows.
   */
  search: { things: Thing[] | null; actions: SearchAction[]; onShown: (shown: boolean) => void; onPick: (found: Found<Thing>) => void; person: PersonActions; still: string | null };
  /** The spaces still read as the app opens: `''` for the personal one, the others by id. */
  reading: ReadonlySet<string>;
  /** A folder's page opened while the app opens: it is read before the others. */
  onWant: (paths: string[]) => void;
  /** How sync stands in a word, and whether something keeps it from going on. */
  syncWord: { text: string; bad: boolean };
  /** How each space's sync stands: one waiting for a sign-in says so in its section, one in its first turn how far it is. */
  syncs: readonly SpaceSyncView[];
  /** Signs in for a space waiting for it: to its server, or to OneDrive. */
  onSignIn: (unit: SpaceSyncView) => void;
  /** Asks for the personal space's sync page: back from signing in to connect it, its folder is chosen there. */
  syncAsked: boolean;
  /** At the address before: the strip with the new one (moved.ts), and whether something here does not sync. */
  moved: { local: boolean; hide: () => void } | null;
  /** While nothing on this phone syncs: the ways to connect it, and whether the strip offers them. */
  connect: { strip: boolean; open: () => void; hide: () => void } | null;
  onSyncShown: () => void;
  /** Labels asked for from a picker, by a path in their space: they open as a page. */
  labelsAsked: string | null;
  onLabelsShown: () => void;
  /** Something that happened, for a moment; with Undo, which `onUndo` does. */
  notice: Notice | null;
  onUndo: () => void;
  /** Closes a notice that stays until it is closed. */
  onCloseNotice: () => void;
  onOpen: (id: string) => void;
  onClose: (id: string) => void;
  onCreate: (folder: string) => void;
  /** What the settings show and change; `open` asks for their page, at a section if one is given. */
  settings: { values: SettingsValues; open: { section?: Section } | null; onShown: () => void };
  onNewFolder: (name: string, parent: string, access?: AccessList) => Promise<string | null>;
  /** The menu of something open, or of a filter, as an action sheet; `page` when it comes from its page's ···. */
  onItemMenu: (id: string, page?: boolean) => void;
  /** What is starred and there, in its order, at the top of Browse. */
  favorites: FavoriteRow[];
  /** A task list's or a board's filter, for its page's bar: whether it asks anything, and what opens it; null for anything else. */
  itemFilter: (id: string) => { on: boolean; open: () => void } | null;
  /** What keeps a filter page, in its bar: Save, or Save as filter; null for anything else, or nothing to keep. */
  itemAction: (id: string) => { label: string; icon?: IconName; run: () => void } | null;
  /** A folder's menu; `addFolder` names a new folder in it. */
  onFolderMenu: (path: string, addFolder: () => void) => void;
  /** The apps in Browse: each one row, its icon and what is in it under its name, opening its page (design/app-home.md 7). */
  apps: {
    icon: (path: string) => IconName;
    sub: (path: string) => string;
    view: (path: string, go: { item: (id: string) => void; folder: (path: string) => void }) => ReactNode;
  };
  /** A folder moved or renamed, from where it was to where it is: its pages, and those of the folders in it, show it there. `at` tells one from the next. */
  movedFolder: { from: string; to: string; at: number } | null;
  /** How a space's top is put in order, as a sheet: by its key, '' for the personal space. */
  onSpaceOrder: (key: string) => void;
  /** How the items of a folder are put in order, by its path; a space's top by its key, the personal one's by ''. */
  folderLooks: Record<string, FolderLook>;
  /** The order each folder's items were dragged into, by the same keys. */
  orders: Orders;
  /** Moves something into a folder, or beside another row of it. */
  onMove: (path: string, folder: string, beside?: Beside) => void;
  /** When the items were made and their files written, beside what the tree has. */
  times: NodeTimes;
  /** Whether a menu is open: a row held for it stays lifted until it closes. */
  menuOpen: boolean;
  /**
   * A note's history: `open` asks for its page over the note's; `list` draws the versions, `version`
   * one of them with Restore, which calls `done` once it is restored; `label` names a version.
   */
  history: {
    open: string | null;
    onShown: () => void;
    list: (path: string, pick: (version: Version | null) => void) => ReactNode;
    version: (path: string, version: Version, done: () => void) => ReactNode;
    label: (version: Version) => string;
  };
  /**
   * A card of a board, opened as a page over its board's: `open` is the card asked for, `view`
   * draws it, `label` names it, `onMenu` opens its menu, `onClosed` says its page went.
   */
  card: {
    open: { board: string; id: string } | null;
    view: (board: string, id: string) => ReactNode;
    label: (board: string, id: string) => string;
    /** The card one is under, by its id. */
    parent: (board: string, id: string) => string | undefined;
    onMenu: (board: string, id: string) => void;
    /** Its page went; `below` is the card whose page it was over. */
    onClosed: (below?: { board: string; id: string }) => void;
  };
  /**
   * A record of a collection, as a page: `open` asks for its page over the one on screen, `view`
   * draws it, `label` names it, `onMenu` opens its menu, `exists` tells whether it is still there,
   * and `leave` asks before its changes are lost, then goes on.
   */
  record: {
    open: { dir: string; id: string } | null;
    onShown: () => void;
    exists: (dir: string, id: string) => boolean;
    view: (dir: string, id: string) => ReactNode;
    label: (dir: string, id: string) => string;
    onMenu: (dir: string, id: string) => void;
    leave: (dir: string, id: string, then: () => void) => void;
  };
  /** Chat, the fifth tab, with a server that has messaging: what its messages point at, the menu, and a message's link followed elsewhere. */
  chat: { links: ChatLinks; menu: (event: MouseEvent, items: MenuItem[]) => void; sheet: (items: MenuItem[], head?: MenuHead) => void; goTo: { href: string; at: number; notified?: boolean } | null };
  /** When the morning's notification asked for Today (design/notifications.md 6); 0 when it never did. */
  todayAsked?: number;
  /** Something the app asks to be shown as a page, also when it is what was open last and left with Back: a saved filter picked in Filter's sheet. */
  itemAsked?: { id: string; at: number } | null;
  /**
   * Quick notes (design/quick-notes.md 4): how many, beside their row in Browse; `list` draws their
   * page's cards, opening one as a page; `note` draws a note's page, a new one with `path` null;
   * `onSort` opens Sort; `onNew` is the tap that makes one, holding the keyboard for it; `open` asks
   * for a note's page from elsewhere (Create, the search, a task's note).
   */
  quick: {
    count: number;
    list: (open: (path: string) => void) => ReactNode;
    note: (page: { path: string | null; found?: [number, number][]; back: string; onBack: () => void }) => ReactNode;
    onSort: () => void;
    onNew: () => void;
    open: { path: string | null; found?: [number, number][]; at: number } | null;
    onShown: () => void;
  };
}

// Started from the clock, so that a page made after the module is loaded again never takes the key of one still on screen.
let pageKeys = Date.now();
const root = (): Page => ({ kind: 'root', key: ++pageKeys });

/** Where the phone was as a new version took over, kept for the page that opens in it: its place and every place's pages. */
interface Left {
  place: Place;
  stacks: Record<Place, Page[]>;
}
const LEFT = 'scrawl.phoneLeft';
const readLeft = (): Left | null => {
  try {
    return JSON.parse(sessionStorage.getItem(LEFT) ?? 'null') as Left | null;
  } catch {
    return null;
  }
};
const writeLeft = (left: Left | null) => {
  try {
    if (left) sessionStorage.setItem(LEFT, JSON.stringify(left));
    else sessionStorage.removeItem(LEFT);
  } catch {
    // Not kept: the new version opens on Browse.
  }
};
// Chat, a tab on a computer, is a place of the tab bar here.
const views = new Set([UPCOMING, CALENDAR, TRASH, FILES, CHAT]);
/** Whether a tab is something open, as opposed to a view the tab bar shows. */
const isItem = (id: string | null): id is string => id !== null && !views.has(id);

const SEEN = 'scrawl.phoneSeen';

/** When each thing open was last on screen, on this device: Recent lists the latest first. */
function loadSeen(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function saveSeen(seen: Record<string, number>) {
  try {
    localStorage.setItem(SEEN, JSON.stringify(seen));
  } catch {
    // Not kept; Recent falls back to the order things were opened in.
  }
}

function findFolder(nodes: TreeNode[], path: string): TreeNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node;
    const found = findFolder(node.children ?? [], path);
    if (found) return found;
  }
  return undefined;
}

const folderName = folderLabel;

/** The things opened last, the latest first; what was never seen keeps the order it was opened in. */
const recentOf = (tabs: string[], seen: Record<string, number>): string[] =>
  tabs
    .filter(isItem)
    .map((id, index) => ({ id, at: seen[id] ?? 0, index }))
    .sort((a, b) => b.at - a.at || b.index - a.index)
    .slice(0, RECENT)
    .map((each) => each.id);

/** How long the sync strip's reason holds before the strip comes. */
const STRIP_AFTER_MS = 3000;

/** True once `on` has held for `ms` without a break. */
function useLasting(on: boolean, ms: number) {
  const [lasted, setLasted] = useState(false);
  useEffect(() => {
    setLasted(false);
    if (!on) return;
    const timer = window.setTimeout(() => setLasted(true), ms);
    return () => window.clearTimeout(timer);
  }, [on, ms]);
  return on && lasted;
}

/**
 * A finger resting on a row: after a moment its menu opens, and the tap that ends it opens
 * nothing. A finger that moves is scrolling. A right click, or a long press where the phone
 * sends one, opens the menu too.
 */
export function useHold(onHold?: (row: HTMLElement) => void) {
  const at = useRef<{ x: number; y: number; timer: number; fired: boolean } | null>(null);
  if (!onHold) return {};
  const stop = () => {
    if (at.current) window.clearTimeout(at.current.timer);
  };
  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const point = event.touches[0]!;
      const row = event.currentTarget;
      stop();
      at.current = {
        x: point.clientX,
        y: point.clientY,
        fired: false,
        timer: window.setTimeout(() => {
          if (at.current) at.current.fired = true;
          haptic();
          onHold(row);
        }, HOLD_MS),
      };
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const now = at.current;
      if (!now || now.fired) return;
      const point = event.touches[0]!;
      if (Math.hypot(point.clientX - now.x, point.clientY - now.y) > SLOP) {
        stop();
        at.current = null;
      }
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      stop();
      // The menu is open: the tap ends here, and not on the menu now under the finger.
      if (at.current?.fired) {
        event.preventDefault();
        suppressClick();
      } else at.current = null;
    },
    onTouchCancel: () => {
      stop();
      at.current = null;
    },
    onClickCapture: (event: MouseEvent) => {
      if (at.current?.fired) {
        event.preventDefault();
        event.stopPropagation();
      }
      at.current = null;
    },
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      if (!at.current?.fired) onHold(event.currentTarget);
    },
  };
}

/** A row of a list: an icon, a name and a line under it, a count or a time, and an arrow. Held, it opens its menu. */
function Row({ icon, lead, label, lock = false, sub, right, folder, className, node, onClick, onHold, onPress }: {
  /** None for a row of words only, as Help's. */
  icon?: IconName;
  /** In place of the icon: a label's dot. */
  lead?: ReactNode;
  label: string;
  /** A lock after the name: only some people see it. */
  lock?: boolean;
  sub?: ReactNode;
  right?: ReactNode;
  folder?: boolean;
  /** Beside mb-row, as the yellow Add to Home Screen. */
  className?: string;
  /** What it is a row of, for what is dragged over it. */
  node?: TreeNode;
  onClick: () => void;
  onHold?: (row: HTMLElement) => void;
  /** Held and moved it is dragged; held and let go where it was, its menu opens. */
  onPress?: (event: PointerEvent<HTMLElement>) => void;
}) {
  const hold = useHold(onPress ? undefined : onHold);
  const press = onPress && {
    onPointerDown: onPress,
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();
      onHold?.(event.currentTarget);
    },
  };
  return (
    <button type="button" className={[folder ? 'mb-row fold' : 'mb-row', className].filter(Boolean).join(' ')} data-node={node?.path} data-into={node?.kind === 'folder' || undefined} onClick={onClick} {...hold} {...press}>
      {lead ?? (icon && <Icon name={icon} />)}
      <span className="tx">
        <b>
          <Locked on={lock}>
            <span>{label}</span>
          </Locked>
        </b>
        {sub && <small>{sub}</small>}
      </span>
      {right !== undefined && right !== '' && <span className="ct">{right}</span>}
      <Icon name="chevron" />
    </button>
  );
}

/**
 * The bar at the top of a page: the way back, and the page's menu; or a word that does what the
 * page offers, Reorder; scrolled, the page's name. The phone's own ✓ above the keyboard puts the
 * keyboard away.
 */
function NavBar({ back, onBack, title, scrolled, filter, onMenu, action, choose }: {
  back?: string;
  onBack?: () => void;
  title?: string;
  scrolled: boolean;
  /** A list's or a board's Filter, before its menu; lit while it is filtered. */
  filter?: { on: boolean; open: () => void } | null;
  onMenu?: (event: MouseEvent) => void;
  /** A word at the right, Save; with an icon, a button of it. */
  action?: { label: string; icon?: IconName; run: () => void };
  /** Rows being chosen: Select all on the left, how many in the middle, Done on the right. */
  choose?: { count: number; all: boolean; onAll: () => void; onDone: () => void };
}) {
  if (choose) {
    return (
      <div className={scrolled ? 'mb-nav bar' : 'mb-nav'}>
        <button type="button" className="mb-back plain" onClick={choose.onAll}>
          <span>{choose.all ? t('choose.deselectAll') : t('choose.selectAll')}</span>
        </button>
        <span className="mb-mid">{t('choose.selected', { count: choose.count })}</span>
        <button type="button" className="mb-done" onClick={choose.onDone}>
          {t('phone.done')}
        </button>
      </div>
    );
  }
  if (!back && !onMenu && !action) return null;
  return (
    <div className={scrolled ? 'mb-nav bar' : 'mb-nav'}>
      {back && (
        <button type="button" className="mb-back" aria-label={t('phone.back', { page: back })} onClick={onBack}>
          <Icon name="back" />
          <span>{back}</span>
        </button>
      )}
      {scrolled && title && <span className="mb-mid">{title}</span>}
      {filter && (
        <button type="button" className={filter.on ? 'mb-ib fx-nav on' : 'mb-ib fx-nav'} aria-label={t('filter.button')} title={t('filter.button')} onClick={filter.open}>
          <Icon name="filter" />
        </button>
      )}
      {onMenu && (
        <button type="button" className="mb-ib" aria-label={t('side.more')} title={t('side.more')} onClick={onMenu}>
          <Icon name="more" />
        </button>
      )}
      {action &&
        (action.icon ? (
          <button type="button" className="mb-ib" aria-label={action.label} title={action.label} onClick={action.run}>
            <Icon name={action.icon} />
          </button>
        ) : (
          <button type="button" className="mb-done" onClick={action.run}>
            {action.label}
          </button>
        ))}
    </div>
  );
}

/** A note of Help as a page: its bar names it once its own title has scrolled away. */
function HelpNotePage({ nav, title, id, onPage }: { nav?: Omit<Parameters<typeof NavBar>[0], 'scrolled' | 'title'>; title: string; id: string; onPage: (id: string) => void }) {
  const [scrolled, setScrolled] = useState(false);
  return (
    <>
      <NavBar {...nav} title={title} scrolled={scrolled} />
      <div className="mb-holder mb-version-page">
        <LazyBoundary inline>
          <HelpPhoneNote id={id} onPage={onPage} onScrolled={setScrolled} />
        </LazyBoundary>
      </div>
    </>
  );
}

/** A page's own frame: its bar, its large title, and what it holds, which scrolls under the bar. */
function PageFrame({ nav, title, lock = false, sub, side, head, children }: {
  nav?: Omit<Parameters<typeof NavBar>[0], 'scrolled' | 'title'>;
  title?: string;
  /** A lock after the title: only some people see the folder. */
  lock?: boolean;
  sub?: ReactNode;
  /** Beside the title, a segmented choice of how the page shows. */
  side?: ReactNode;
  /** More under the title, a segmented choice. */
  head?: ReactNode;
  children: ReactNode;
}) {
  const [scrolled, setScrolled] = useState(false);
  return (
    <>
      {nav && <NavBar {...nav} title={title} scrolled={scrolled} />}
      <div className="mb-body" onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 38)}>
        {title && (
          <header className={[nav ? 'mb-head' : 'mb-head root', side && 'split'].filter(Boolean).join(' ')}>
            {side ? (
              <>
                <div>
                  <h1>
                    {title}
                    {lock && <Lock />}
                  </h1>
                  {sub && <small>{sub}</small>}
                </div>
                {side}
              </>
            ) : (
              <>
                <h1>
                  {title}
                  {lock && <Lock />}
                </h1>
                {sub && <small>{sub}</small>}
              </>
            )}
          </header>
        )}
        {head}
        {children}
      </div>
    </>
  );
}

/** A folder named where it will be, as in the sidebar: its icon, the name, Add and ×. */
/**
 * A new folder's name, at the top of the page it goes in; in a shared space on a server, who will
 * see it under it, Everyone at first, with Change… for the Access sheet (design/permissions.md 3.4).
 */
export function FolderForm({ in: parent, onAdd, onCancel }: { in?: string; onAdd: (name: string, access?: AccessList) => Promise<string | null>; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessList>(null);
  const [picking, setPicking] = useState(false);
  const choice = useAccessChoice(parent ?? '', access, { icon: 'folder', name: name.trim() || t('create.folder'), kind: t('create.folder') });
  const shown = parent !== undefined && choice;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return onCancel();
    const problem = await onAdd(name, access);
    if (problem) setError(problem);
    else onCancel();
  };
  return (
    <>
      <form className="mb-form-row" onSubmit={submit}>
        <Icon name="folder" />
        <input
          aria-label={t('side.folderName')}
          placeholder={t('side.folderName')}
          autoFocus
          enterKeyHint="done"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="go">
          {t('side.addFolder')}
        </button>
        <button type="button" className="x" aria-label={t('dialog.cancel')} title={t('dialog.cancel')} onClick={onCancel}>
          <Icon name="close" />
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
      {shown && (
        <div className="pm-mfacc">
          <Icon name={choice.shown.icon} />
          <span>{access === null || access.length === 1 ? choice.shown.label : choice.shown.sub}</span>
          <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setPicking(true)}>
            {t('access.change')}
          </button>
        </div>
      )}
      {shown && picking && <AccessWindow target={choice.target} fresh={{ list: access, onDone: setAccess }} onClose={() => setPicking(false)} />}
    </>
  );
}

/** Today's icon: a calendar with the day of the month in it. */
function DayIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
      <text x="12" y="17.9" textAnchor="middle" fontSize="7.6" fontWeight="700" fill="currentColor" stroke="none">
        {new Date().getDate()}
      </text>
    </svg>
  );
}

/** Recent, under Search's empty box: keeps its own 30s clock so root Phone never re-renders on timer ticks. */
function RecentList({ tabs, seen, titles, filters, whereOf, onOpen, itemHold }: {
  tabs: string[];
  seen: Record<string, number>;
  titles: Record<string, string>;
  filters: TaskFilter[];
  whereOf: (id: string) => ReactNode;
  onOpen: (id: string) => void;
  itemHold: (id: string) => ((row: HTMLElement) => void) | undefined;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const recent = recentOf(tabs, seen);
  if (recent.length === 0) return null;
  return (
    <div className="mb-list">
      {recent.map((id) => (
        <Row
          key={id}
          icon={iconOf(id)}
          label={nameOf(id, titles, filters)}
          sub={whereOf(id)}
          right={seen[id] ? seenText(seen[id]!, now) : ''}
          onClick={() => onOpen(id)}
          onHold={itemHold(id)}
        />
      ))}
    </div>
  );
}

/** A page with a box to write in at its foot, where the tab bar is on the others. */
const wholePage = (page: Page) => page.kind === 'card' || page.kind === 'chatConv';

/** How long after the last change of the phone's height the keyboard is taken to have settled. */
const KEYBOARD_SETTLES_MS = 120;

export function Phone(props: PhoneProps) {
  const { ready, tabs, active, titles, tree, filters, counts, item } = props;
  // The app opens on Browse, with nothing over it but the onboarding note when it comes up; gone
  // over to a new version, it comes back to where it was (`left`, below).
  const [place, setPlace] = useState<Place>('browse');
  // The server's page asks about its spaces here as it is signed out of.
  const [signingOut, setSigningOut] = useState(false);
  // Where each page was scrolled to, by the page's key: a place's pages are drawn only while it is on screen, and come back there.
  const scrolls = useRef(new Map<number, Map<string, { top: number; left: number }>>());
  const [stacks, setStacks] = useState<Record<Place, Page[]>>(() => ({ search: [root()], browse: [root()], today: [root()], calendar: [root()], chat: [root()], calls: [root()] }));
  // Chat is a place with a server that has messaging; its number is what is unread and tells you.
  const chat = useChat();
  const { agents } = useKnownAgents();
  const home = useHome();
  const accessLists = useAccessLists();
  /** Whether this very folder or file is restricted, for the lock after its name. */
  const restricted = (path: string) => restrictionOf(accessLists, path) !== undefined;
  const calls = props.callsView !== null;
  const places: Place[] = calls ? WITH_CALLS : chat.servers.length ? [...PLACES, 'chat'] : PLACES;
  // A place that left the bar as calls came or went: Browse in its stead.
  const placeGone = !places.includes(place);
  useEffect(() => {
    if (placeGone) setPlace('browse');
  }, [placeGone]);
  /** A call or a meeting to come into shows over the tab bar. */
  const [liveOn, setLiveOn] = useState(false);
  // New room, Browse rooms and New message, from Chat's +, for a server.
  const [making, setMaking] = useState<{ kind: 'newRoom' | 'browse' | 'newMessage'; url: string } | null>(null);
  // Info › People's Add: the private room people are added to.
  const [addingTo, setAddingTo] = useState<{ url: string; chat: string } | null>(null);
  /** A room's Webhooks page has Add webhook open. */
  const [addingHook, setAddingHook] = useState(false);
  // What was typed in Search, kept while another tab is on screen.
  const [query, setQuery] = useState('');
  /** A page sliding in, by its key: it starts at the right edge. */
  const [entering, setEntering] = useState<number | null>(null);
  /** A page sliding out, still drawn until it is gone. */
  const [leaving, setLeaving] = useState<{ place: Place; page: Page } | null>(null);
  // The morning's notification tapped: the Scheduled tab.
  useEffect(() => {
    if (props.todayAsked) setPlace('today');
  }, [props.todayAsked]);
  // A day of Today's summary tapped: Calendar, on it.
  useEffect(() => {
    if (props.calendar.asked) setPlace('calendar');
  }, [props.calendar.asked]);
  const [newFolderIn, setNewFolderIn] = useState<string | null>(null);
  // A row carried by the finger, and the row it is over: where it would go.
  const [carry, setCarry] = useState<{ path: string; over: { path: string; place: 'before' | 'after' | 'in' } | null } | null>(null);
  // Settings › Spaces: reordering the spaces, adding one, a space's menu and the question before it leaves this phone.
  const [reordering, setReordering] = useState(false);
  // Settings › Logs: what is shown, and Copy in the page's bar.
  const logView = useLogView();
  const [addingSpace, setAddingSpace] = useState(false);
  // The menu of a space's page: a space by its id, null for the personal space's.
  const [spaceMenu, setSpaceMenu] = useState<string | null | undefined>(undefined);
  const closeSpaceMenu = useCallback(() => setSpaceMenu(undefined), []);
  const [removingSpace, setRemovingSpace] = useState<string | null>(null);
  // Leave space, asked from a space's menu: the same question, out of it on its server first.
  const [leavingSpace, setLeavingSpace] = useState(false);
  const view = useViewport();
  const keyboard = view.keyboard;
  useAwakeWhileWriting();
  // shortcut: a temporary measure of what moves as writing begins; goes with keyboardMeasure.ts.
  useEffect(measureKeyboard, []);
  const [seen, setSeen] = useState(loadSeen);
  /** A row held for its menu, lifted over the dimmed page while the menu is open: where it is and what it shows. */
  const [held, setHeld] = useState<{ box: DOMRect; html: string; className: string } | null>(null);
  // Leave room from a private room held in Chat's list, asked first.
  const [leavingChat, setLeavingChat] = useState<{ url: string; chat: ChatInfo } | null>(null);
  const leaveChat = (url: string, room: ChatInfo) => {
    setLeavingChat(null);
    void chatStore
      .server(url)
      ?.leave(room.id)
      .catch(() => props.chat.links.say(t('chat.notChanged')));
  };
  const stage = useRef<HTMLDivElement>(null);
  const holders = useRef(new Map<number, HTMLDivElement>());
  /** What pages under an open item's showed as it left them (itemLeaves). */
  const stills = useRef(new Map<number, ReturnType<typeof stillOf>>());
  const lastActive = useRef<string | null>(null);
  const lastTabs = useRef(tabs);
  const started = useRef(false);
  const stacksNow = useRef(stacks);
  stacksNow.current = stacks;
  const placeNow = useRef(place);
  placeNow.current = place;

  const stack = stacks[place];
  const top = stack[stack.length - 1]!;
  // While the rows of the trash or of Files are chosen, what is done with them takes the tab bar's
  // place; leaving the page lets go of them. Files reads what it lists only while it is shown.
  const choice = top.kind === 'trash' ? props.trashChoice : top.kind === 'files' ? props.filesChoice : null;
  const choosing = !!choice?.choosing;
  useEffect(() => {
    if (top.kind !== 'trash' && props.trashChoice.choosing) props.trashChoice.onDone();
    if (top.kind !== 'files' && props.filesChoice.choosing) props.filesChoice.onDone();
    props.onFilesShown(top.kind === 'files');
  }, [top.kind]);
  // Search reads what it finds each time it comes on screen.
  const searchOnScreen = top.kind === 'search' || (place === 'search' && top.kind === 'root');
  useEffect(() => {
    props.search.onShown(searchOnScreen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOnScreen]);
  /** Opens what Search found: a folder as a page over Search, a space where Browse shows it; the rest as the app opens it. */
  const pickFound = (found: Found<Thing>) => {
    const target = found.item.target;
    if (target.kind === 'folder') return push({ kind: 'folder', path: target.path });
    if (target.kind === 'space') return top.kind === 'search' ? pop() : setPlace('browse');
    // A page opens over Search here and now: what is open already would not open one by itself,
    // and a card opens over its board's page. A quick note opens a page of its own, as it is asked.
    if (target.kind === 'note' && isQuickNote(target.path)) return props.search.onPick(found);
    if (target.kind === 'note') push({ kind: 'item', id: target.path });
    else if (target.kind === 'tab') push({ kind: 'item', id: target.id });
    else if (target.kind === 'card') push({ kind: 'item', id: boardOf(target.board) });
    props.search.onPick(found);
  };
  // Search's actions go where a phone has those places: Scheduled is a tab, Files and the trash pages of Browse.
  const searchActions = props.search.actions.map((action): SearchAction => {
    if (action.id === 'upcoming') return { ...action, run: () => setPlace('today') };
    if (action.id === 'calendar') return { ...action, run: () => setPlace('calendar') };
    if (action.id === 'files' || action.id === 'trash' || action.id === 'help') {
      const kind = action.id;
      // From Browse's own search they open over it: back goes to what was found.
      return { ...action, run: () => top.kind === 'search' ? push({ kind }) : (setPlace('browse'), setStacks((current) => ({ ...current, browse: [current.browse[0]!, { kind, key: ++pageKeys }] }))) };
    }
    return action;
  });

  const slideIn = (key: number) => {
    setEntering(key);
    // Drawn at the edge first, then let go: the stylesheet's transition slides it in.
    requestAnimationFrame(() => requestAnimationFrame(() => setEntering((now) => (now === key ? null : now))));
  };
  const push = (page: PageKind) => {
    if (page.kind === 'folder' || page.kind === 'app') props.onWant([page.path]);
    const added: Page = { ...page, key: ++pageKeys };
    // One quick note is open at a time: one opened from a link in another takes the other's page.
    // A place's pages are drawn only while it is on screen, so another place's keep theirs.
    const kept = (pages: Page[]) => (page.kind === 'quickNote' ? pages.filter((each) => each.kind !== 'quickNote') : pages);
    setStacks((current) => ({ ...current, [place]: [...kept(current[place]), added] }));
    slideIn(added.key);
  };
  /** Goes on once every record's page among `pages`, the top first, has asked about its changes. */
  const leaveAll = (pages: Page[], then: () => void) => {
    const [first, ...rest] = pages;
    if (!first) return then();
    if (first.kind === 'record') props.record.leave(first.dir, first.id, () => leaveAll(rest, then));
    else leaveAll(rest, then);
  };
  // `also`: pages under it that go with it, as a space's own page with its sync's. `quiet`: already slid out by swipe.
  const pop = (also?: (page: Page) => boolean, quiet = false) => {
    if (stack.length < 2) return;
    const going = top;
    leaveAll([going], () => {
      // A card's page going is the card closing.
      const below = stack[stack.length - 2];
      if (going.kind === 'card') props.card.onClosed(below?.kind === 'card' ? { board: below.board, id: below.id } : undefined);
      if (!quiet) {
        setLeaving({ place, page: going });
        window.setTimeout(() => setLeaving(null), SLIDE_MS);
      }
      setStacks((current) => ({ ...current, [place]: current[place].filter((page) => page.key !== going.key && !also?.(page)) }));
    });
  };
  /** Opens something in a page of its own on the place on screen. */
  const openItem = (id: string) => {
    push({ kind: 'item', id });
    props.onOpen(id);
  };

  const itemAsked = props.itemAsked;
  useEffect(() => {
    // The Mentions view is a page of its own on a phone.
    if (itemAsked?.id === MENTIONS) push({ kind: 'mentions' });
    else if (itemAsked && !(top.kind === 'item' && top.id === itemAsked.id)) openItem(itemAsked.id);
    // Each asking once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemAsked?.at]);

  // What the app opens by itself (a link in a note, a task's note, what was just made) opens as a
  // page over the one on screen. What is renamed or moved keeps its page; what is closed loses it.
  useEffect(() => {
    if (!ready) return;
    // A tab renamed or moved, alone or with the folder it is in, keeps its place among the tabs:
    // its pages show it where it is now, and it is not taken for something the app opened.
    const was = lastTabs.current;
    lastTabs.current = tabs;
    const follow = (id: string) => {
      const at = was.indexOf(id);
      return tabs.includes(id) || at < 0 || was.length !== tabs.length || was.includes(tabs[at]!) ? id : tabs[at]!;
    };
    const changed = lastActive.current !== active && (lastActive.current === null || follow(lastActive.current) !== active);
    // What was open last time opens as it was, without sliding in.
    const first = !started.current;
    started.current = true;
    lastActive.current = active;
    const current = stacksNow.current;
    const next = { ...current };
    for (const each of ALL_PLACES) {
      const pages = current[each].map((page) => (page.kind === 'item' && follow(page.id) !== page.id ? { ...page, id: follow(page.id) } : page));
      if (pages.some((page, i) => page !== current[each][i])) next[each] = pages;
    }
    let added: Page | null = null;
    const shown = next[place][next[place].length - 1]!;
    if (changed && isItem(active) && !(shown.kind === 'item' && shown.id === active)) {
      if (shown.kind === 'item' && !tabs.includes(shown.id)) next[place] = [...next[place].slice(0, -1), { ...shown, id: active }];
      else {
        added = { kind: 'item', id: active, key: ++pageKeys };
        next[place] = [...next[place], added];
      }
    }
    let gone: Page | null = null;
    for (const each of ALL_PLACES) {
      const kept = next[each].filter((page) => page.kind !== 'item' || tabs.includes(page.id));
      if (kept.length === next[each].length) continue;
      if (each === place && kept[kept.length - 1] !== next[each][next[each].length - 1]) gone = next[each][next[each].length - 1]!;
      next[each] = kept;
    }
    if (!added && !gone && next[place] === current[place] && ALL_PLACES.every((each) => next[each] === current[each])) return;
    setStacks(next);
    if (added && !first) slideIn(added.key);
    if (gone) {
      setLeaving({ place, page: gone });
      window.setTimeout(() => setLeaving(null), SLIDE_MS);
    }
    // Only what is open and what is on screen decide; the place is read as it is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tabs, active]);

  // A new version takes over by reloading the page, often while the app is out of sight: where the
  // phone is is kept for it. The first service worker of all takes over with no reload.
  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    let had = !!worker?.controller;
    const over = () => {
      if (had) writeLeft({ place: placeNow.current, stacks: stacksNow.current });
      had = true;
    };
    worker?.addEventListener('controllerchange', over);
    return () => worker?.removeEventListener('controllerchange', over);
  }, []);
  // In the new version, once everything is read: back to it, unless the phone was touched or a
  // notification opened something first. What is gone meanwhile has no page.
  const [left, setLeft] = useState(readLeft);
  const chatThere = (url: string, id: string) => chat.servers.some((each) => each.url === url && (each.ready || each.chats.some((one) => one.id === id)));
  const leftRead = !!left && ready && props.reading.size === 0 && (left.place !== 'calls' || calls) && (left.place !== 'chat' || chat.servers.length > 0) && left.stacks[left.place].every((page) => page.kind !== 'chatConv' || chatThere(page.url, page.chat));
  useEffect(() => {
    if (!left) return;
    const stay = () => (writeLeft(null), setLeft(null));
    window.addEventListener('pointerdown', stay, true);
    return () => window.removeEventListener('pointerdown', stay, true);
  }, [left]);
  useEffect(() => {
    if (!left || !leftRead) return;
    writeLeft(null);
    setLeft(null);
    if (place !== 'browse') return;
    const there = (page: Page): boolean => {
      // A page of the version before: Meetings is in Calls now.
      if ((page.kind as string) === 'meetings') return false;
      if (page.kind === 'item') return tabs.includes(page.id);
      if (page.kind === 'record') return props.record.exists(page.dir, page.id);
      if (page.kind === 'card') return !!props.card.view(page.board, page.id);
      // A new one: what was written in it is a quick note by now.
      if (page.kind === 'quickNote') return page.path !== null;
      // One not on screen yet, its server may still be opening: the page itself says when it is gone.
      if (page.kind === 'chatConv' && left.stacks[left.place].includes(page)) return !!chat.servers.find((each) => each.url === page.url)?.chats.some((each) => each.id === page.chat) || readRoom(page.url, page.chat);
      return true;
    };
    // A conversation opens where it is now, not again at the message it was opened at.
    const plain = (page: Page): Page => (page.kind === 'chatConv' ? { ...page, target: undefined } : page);
    // Over the places there are now: one new in this version was not kept.
    setStacks((current) => ({ ...current, ...(Object.fromEntries(Object.entries(left.stacks).map(([each, pages]) => [each, pages.filter(there).map(plain)])) as typeof left.stacks) }));
    setPlace(left.place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftRead]);

  // A folder moved or renamed keeps its page, and so does a folder in it, showing it where it is now.
  const moved = props.movedFolder;
  useEffect(() => {
    if (!moved) return;
    const follow = (page: Page): Page => ((page.kind === 'folder' || page.kind === 'app') && isUnder(page.path, moved.from) ? { ...page, path: moved.to + page.path.slice(moved.from.length) } : page);
    setStacks((current) => Object.fromEntries(Object.entries(current).map(([each, pages]) => [each, pages.map(follow)])) as typeof current);
    // Each move once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moved?.at]);

  // The page on top shows what is open: the app is told, and the drawing moves into it.
  useEffect(() => {
    if (top.kind !== 'item') return;
    if (active !== top.id) props.onOpen(top.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, top.key]);
  // What is open is drawn once: it goes to the page on top as soon as it is that page's, and the page
  // it leaves keeps a still copy of itself, seen while the two slide and under a swipe back.
  props.itemLeaves.current = () => {
    for (const key of [...stills.current.keys()]) if (!ALL_PLACES.some((each) => stacksNow.current[each].some((page) => page.key === key))) stills.current.delete(key);
    const from = [...holders.current].find(([, holder]) => holder === item.parentElement);
    if (!from) return;
    const still = stillOf(item, '*');
    still.copy.inert = true;
    for (const each of still.copy.querySelectorAll('[contenteditable]')) each.removeAttribute('contenteditable');
    from[1].replaceChildren(still.copy);
    still.place();
    stills.current.set(from[0], still);
  };
  useLayoutEffect(() => {
    if (top.kind !== 'item' || top.id !== active) return;
    const holder = holders.current.get(top.key);
    if (!holder || item.parentElement === holder) return;
    holder.replaceChildren(item);
    stills.current.delete(top.key);
  }, [place, top, item, active]);
  // Scrolled places, kept as they are scrolled and put back when a page is drawn anew. A conversation keeps its own.
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const keep = (event: Event) => {
      const el = event.target as HTMLElement;
      const page = el.closest?.<HTMLElement>('.mb-page.top');
      if (!page || el.closest('.chat-conv, [inert]')) return;
      const key = Number(page.dataset.page);
      const kept = scrolls.current.get(key) ?? new Map<string, { top: number; left: number }>();
      const name = `.${el.classList[0]}`;
      kept.set(`${name} ${[...page.querySelectorAll(name)].indexOf(el)}`, { top: el.scrollTop, left: el.scrollLeft });
      scrolls.current.set(key, kept);
    };
    box.addEventListener('scroll', keep, { capture: true, passive: true });
    return () => box.removeEventListener('scroll', keep, true);
  }, []);
  useLayoutEffect(() => {
    for (const key of [...scrolls.current.keys()]) if (!ALL_PLACES.some((each) => stacks[each].some((page) => page.key === key))) scrolls.current.delete(key);
    const put = (drawn: boolean) => {
      for (const page of stage.current?.querySelectorAll<HTMLElement>(':scope > .mb-page') ?? []) {
        for (const [at, { top, left }] of was.get(Number(page.dataset.page)) ?? []) {
          const [name, index] = at.split(' ');
          // A note's lines are measured after this: from here on the editor holds its own place.
          if (drawn && name === '.cm-scroller') continue;
          page.querySelectorAll(name!)[Number(index)]?.scrollTo({ top, left, behavior: 'instant' });
        }
      }
    };
    // Again once drawn: a list read from its server has its height only then.
    const was = new Map([...scrolls.current].map(([key, kept]) => [key, new Map(kept)]));
    put(false);
    props.onItemBack();
    const frame = requestAnimationFrame(() => put(true));
    return () => cancelAnimationFrame(frame);
    // As a place comes on screen, and as what is open comes back to its page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, active]);

  // What is on screen was seen now: Recent lists it first.
  useEffect(() => {
    if (top.kind !== 'item' || active !== top.id) return;
    const at = Date.now();
    setSeen((current) => {
      const next = { ...current, [top.id]: at };
      // What is no longer open is forgotten.
      for (const id of Object.keys(next)) if (!tabs.includes(id)) delete next[id];
      saveSeen(next);
      return next;
    });
  }, [top.key, active, tabs]);

  // What is open beside the pages and the ten things opened last is closed: on a phone there are
  // no tabs to close it by. A view (Today, Upcoming, the trash) is not open on a phone.
  const closing = useRef(new Set<string>());
  useEffect(() => {
    if (!ready) return;
    const kept = new Set(recentOf(tabs, seen));
    if (active) kept.add(active);
    for (const each of ALL_PLACES) for (const page of stacks[each]) if (page.kind === 'item') kept.add(page.id);
    for (const id of closing.current) if (!tabs.includes(id)) closing.current.delete(id);
    for (const id of tabs) {
      if (kept.has(id) || closing.current.has(id)) continue;
      closing.current.add(id);
      props.onClose(id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tabs, active, seen, stacks]);

  // The settings asked for open as a page over the one on screen, at a section if one was asked
  // for; already on top, they stay.
  const { open: settingsAsked, onShown } = props.settings;
  useEffect(() => {
    if (!settingsAsked) return;
    onShown();
    const { section } = settingsAsked;
    if (section ? top.kind === 'section' && top.section === section : top.kind === 'settings') return;
    push(section ? { kind: 'section', section } : { kind: 'settings' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsAsked]);

  // Back from signing in to connect the personal space: its sync page opens in Browse, where its
  // folder is chosen; one already on top stays.
  const { syncAsked, onSyncShown } = props;
  useEffect(() => {
    if (!syncAsked) return;
    onSyncShown();
    const current = stacksNow.current.browse;
    const shown = current[current.length - 1]!;
    setPlace('browse');
    if (shown.kind === 'sync' && (shown.space === null || (shown.space === undefined && props.spaces.length === 0))) return;
    const added: Page = { kind: 'sync', space: null, key: ++pageKeys };
    setStacks((stacks) => ({ ...stacks, browse: [...stacks.browse, added] }));
    slideIn(added.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncAsked]);

  // Labels, asked for from a picker's Edit labels, open as a page over the one they were asked on.
  const { labelsAsked, onLabelsShown } = props;
  useEffect(() => {
    if (labelsAsked === null) return;
    onLabelsShown();
    push({ kind: 'labels', path: labelsAsked });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelsAsked]);

  // A row held for its menu comes down when the menu closes, or at once when it has none.
  const menuOpen = useRef(props.menuOpen);
  menuOpen.current = props.menuOpen;
  useEffect(() => {
    if (!props.menuOpen) setHeld(null);
  }, [props.menuOpen]);
  /** Lifts a row held for its menu and opens the menu. */
  const holdFor = (open: () => void) => (row: HTMLElement) => {
    setHeld({ box: row.getBoundingClientRect(), html: row.innerHTML, className: row.className.replace(' lifted', '') });
    open();
    window.setTimeout(() => !menuOpen.current && setHeld(null), 50);
  };
  // The personal space's own list, Inbox, has no menu.
  const itemHold = (id: string) => (id === tasksOf(INBOX_TASKS) ? undefined : holdFor(() => props.onItemMenu(id)));
  const folderHold = (path: string) =>
    holdFor(() =>
      props.onFolderMenu(path, () => {
        if (!(top.kind === 'folder' && top.path === path)) push({ kind: 'folder', path });
        setNewFolderIn(path);
      }),
    );

  // The keyboard came up, or grew, over what is typed in: the cursor is brought above it, once the
  // keyboard has settled and the editor has taken its new height, which keeps its first line where
  // it was.
  useEffect(() => {
    if (!keyboard) return;
    const timer = window.setTimeout(() => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement) || !(item.contains(focused) || stage.current?.contains(focused))) return;
      if (!revealCursor(focused) && focused.matches('input, textarea')) focused.scrollIntoView({ block: 'nearest' });
    }, KEYBOARD_SETTLES_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboard, view.height]);

  // A card opens as a page over its board's: once the board's page is on top, as it is when the
  // card was opened from elsewhere and the board opens first. A card closed elsewhere, or
  // deleted, takes its page with it.
  const cardOpen = props.card.open;
  const cardBefore = useRef(cardOpen);
  useEffect(() => {
    // Each time a card is asked for, even one already in a page below, is a new ask.
    const changed = cardBefore.current !== cardOpen;
    cardBefore.current = cardOpen;
    const pages = stacksNow.current[place];
    const shown = pages[pages.length - 1]!;
    if (!cardOpen) {
      // A card closed elsewhere, or deleted: its page on top goes.
      if (!changed || shown.kind !== 'card') return;
      setLeaving({ place, page: shown });
      window.setTimeout(() => setLeaving(null), SLIDE_MS);
      setStacks((current) => ({ ...current, [place]: current[place].filter((page) => page.key !== shown.key) }));
      return;
    }
    if (shown.kind === 'card') {
      // A card under the one on screen opens over it, and asking for the big one again goes back to
      // it; another card takes the page's place; one on screen in the other place stays.
      if (changed && (shown.board !== cardOpen.board || shown.id !== cardOpen.id)) {
        const below = pages[pages.length - 2];
        if (below?.kind === 'card' && below.board === cardOpen.board && below.id === cardOpen.id) {
          setLeaving({ place, page: shown });
          window.setTimeout(() => setLeaving(null), SLIDE_MS);
          setStacks((current) => ({ ...current, [place]: current[place].filter((page) => page.key !== shown.key) }));
        } else if (shown.board === cardOpen.board && props.card.parent(cardOpen.board, cardOpen.id) === shown.id) push({ kind: 'card', board: cardOpen.board, id: cardOpen.id });
        else setStacks((current) => ({ ...current, [place]: [...current[place].slice(0, -1), { kind: 'card', board: cardOpen.board, id: cardOpen.id, key: ++pageKeys }] }));
      }
      return;
    }
    // A card opened from a record's page opens over it.
    if ((shown.kind === 'item' && shown.id === boardOf(cardOpen.board)) || (changed && shown.kind === 'record')) push({ kind: 'card', board: cardOpen.board, id: cardOpen.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardOpen, top.key]);

  // A record opens as a page over the one on screen; one already on top stays.
  const { open: recordAsked, onShown: recordShown } = props.record;
  useEffect(() => {
    if (!recordAsked) return;
    recordShown();
    const pages = stacksNow.current[place];
    const shown = pages[pages.length - 1]!;
    if (shown.kind === 'record' && shown.dir === recordAsked.dir && shown.id === recordAsked.id) return;
    push({ kind: 'record', dir: recordAsked.dir, id: recordAsked.id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordAsked]);
  // A record deleted, or gone with sync, takes its page with it; so does a card whose page came
  // back with a new version, which the app does not know as open.
  const goneRecords = stack
    .filter((page) => (page.kind === 'record' && !props.record.exists(page.dir, page.id)) || (page.kind === 'card' && !cardOpen && !props.card.view(page.board, page.id)))
    .map((page) => page.key)
    .join(' ');
  useEffect(() => {
    if (!goneRecords) return;
    const gone = new Set(goneRecords.split(' ').map(Number));
    const pages = stacksNow.current[place];
    const shown = pages[pages.length - 1]!;
    if (gone.has(shown.key)) {
      setLeaving({ place, page: shown });
      window.setTimeout(() => setLeaving(null), SLIDE_MS);
    }
    setStacks((current) => ({ ...current, [place]: current[place].filter((page) => !gone.has(page.key)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goneRecords]);

  // A deleted item opens as a page over the trash.
  const { open: trashAsked, onShown: trashShown } = props.trashItem;
  useEffect(() => {
    if (!trashAsked) return;
    trashShown();
    push({ kind: 'trashItem', item: trashAsked });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trashAsked]);

  // A quick note asked for elsewhere, or a new one from Create, opens as a page over the one on screen.
  const { open: quickAsked, onShown: quickShown } = props.quick;
  useEffect(() => {
    if (!quickAsked) return;
    quickShown();
    push({ kind: 'quickNote', path: quickAsked.path, ...(quickAsked.found && { found: quickAsked.found }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickAsked?.at]);

  // A note's history opens as a page over the note's.
  const { open: historyAsked, onShown: historyShown } = props.history;
  useEffect(() => {
    if (!historyAsked) return;
    historyShown();
    push({ kind: 'history', path: historyAsked });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyAsked]);
  /** Back from a version restored to the note, past the history. */
  const backToNote = () => {
    setStacks((current) => {
      const pages = current[place];
      const at = pages.findIndex((page) => page.kind === 'history');
      return at < 0 ? current : { ...current, [place]: pages.slice(0, at) };
    });
  };

  /** A tap on the place on screen goes back to its first page. */
  const choose = (next: Place) => {
    if (next !== place) return setPlace(next);
    if (stack.length < 2) return;
    leaveAll([...stack].reverse(), () => {
      if (stack.some((page) => page.kind === 'card')) props.card.onClosed();
      setLeaving({ place, page: top });
      window.setTimeout(() => setLeaving(null), SLIDE_MS);
      setStacks((current) => ({ ...current, [place]: [current[place][0]!] }));
    });
  };

  // ---------- going back with a swipe from the left edge ----------

  // The finger moves the two pages itself, straight on them: React draws nothing until it lets go,
  // so the pages' insides are not drawn again on every move. Let go, they carry on at the finger's
  // speed: a flick goes back however little it moved, half the way does without one.
  interface Swipe {
    x: number;
    y: number;
    way: 'across' | 'down' | null;
    fromEdge: boolean;
    target: EventTarget | null;
    pulled: number;
    speed: Speed;
    top: HTMLElement;
    under: HTMLElement | null;
    width: number;
    kind: PageKind['kind'];
  }
  const swipe = useRef<Swipe | null>(null);
  /** Pages let go of and still settling: no new swipe until they have. */
  const settling = useRef(false);
  const placePages = (at: Swipe, x: number, ease?: { ms: number; easing: string }) => {
    const transition = ease ? `transform ${ease.ms}ms ${ease.easing}` : 'none';
    at.top.style.transition = transition;
    at.top.style.transform = `translate3d(${x}px, 0, 0)`;
    if (!at.under) return;
    at.under.style.transition = transition;
    at.under.style.transform = `translate3d(${-30 + (30 * x) / at.width}%, 0, 0)`;
    const shade = at.under.querySelector<HTMLElement>(':scope > .mb-shade');
    if (!shade) return;
    shade.style.transition = ease ? `opacity ${ease.ms}ms ${ease.easing}` : 'none';
    shade.style.opacity = String(1 - x / at.width);
  };
  const edgeStart = (event: globalThis.TouchEvent) => {
    const point = event.touches[0]!;
    const box = stage.current;
    if (!box || event.touches.length > 1 || stack.length < 2 || leaving || settling.current) return;
    // A sheet or a menu over the page is touched, not the page.
    if (event.target instanceof Element && event.target.closest('.mb-sheet-back, .mb-acts-back, .mb-acts')) return;
    const currentTop = stack[stack.length - 1]!;
    // From the edge; on some pages anywhere (MIDDLE_BACK). Avoid layout reads until horizontal move.
    const fromEdge = point.clientX <= BACK_EDGE;
    if (!fromEdge && (!middleBack(currentTop) || keyboard)) return;
    const topEl = box.querySelector<HTMLElement>(':scope > .mb-page.top');
    if (!topEl) return;
    const under = box.querySelector<HTMLElement>(':scope > .mb-page.under') ?? null;
    swipe.current = { x: point.clientX, y: point.clientY, way: null, fromEdge, target: event.target, pulled: 0, speed: new Speed(), top: topEl, under, width: window.innerWidth || box.clientWidth, kind: currentTop.kind };
  };
  const edgeMove = (event: globalThis.TouchEvent) => {
    const at = swipe.current;
    if (!at) return;
    const point = event.touches[0]!;
    const x = point.clientX - at.x;
    const y = point.clientY - at.y;
    if (!at.way && Math.max(Math.abs(x), Math.abs(y)) > SLOP) {
      if (x > Math.abs(y) && (at.fromEdge || !sideways(at.target, stage.current))) at.way = 'across';
      else at.way = 'down';
    }
    if (at.way !== 'across') return;
    at.pulled = Math.max(0, x);
    at.speed.add(at.pulled);
    placePages(at, at.pulled);
  };
  const edgeEnd = () => {
    const at = swipe.current;
    swipe.current = null;
    if (!at || at.way !== 'across') return;
    const speed = at.speed.read();
    const back = speed > FLICK || (speed > -FLICK && at.pulled > at.width / 2);
    const ease = settle(back ? at.width - at.pulled : at.pulled, back ? speed : -speed);
    settling.current = true;
    placePages(at, back ? at.width : 0, ease);
    // The tab bar comes back with the page under it, not after it.
    const bar = back && !at.under?.classList.contains('whole') ? stage.current?.parentElement?.querySelector<HTMLElement>('.mb-tabbar') : null;
    if (bar) Object.assign(bar.style, { visibility: 'visible', transform: 'none' });
    const clear = () => {
      bar?.style.removeProperty('visibility');
      bar?.style.removeProperty('transform');
      for (const each of [at.top, at.under, at.under?.querySelector<HTMLElement>(':scope > .mb-shade')]) {
        each?.style.removeProperty('transition');
        each?.style.removeProperty('transform');
        each?.style.removeProperty('opacity');
      }
      settling.current = false;
    };
    if (!back) return void window.setTimeout(clear, ease.ms);
    // For unsaved records that may ask before closing, check right away so the page can spring back if kept.
    if (at.kind === 'record') {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          flushSync(() => pop());
          if (at.top.classList.contains('leave')) return void window.setTimeout(clear, ease.ms);
          const again = settle(at.width, 0);
          placePages(at, 0, again);
          window.setTimeout(clear, again.ms);
        }),
      );
      return;
    }
    // Let the GPU finish sliding the page cleanly off-screen before popping React state (no mid-animation flushSync hitch or blank itemLayer flash).
    window.setTimeout(() => {
      pop(undefined, true);
      clear();
    }, ease.ms);
  };
  // Listened to on the stage itself, not through React: an open item's drawing is moved onto its
  // page from elsewhere in the app, and React's touches on it never come here. Only a touch that may
  // go back is followed as it moves, and only until it goes up or down: any other scrolls as the
  // browser scrolls, without waiting on the page. Sideways, what is on the page does not scroll.
  const edge = useRef({ edgeStart, edgeMove, edgeEnd });
  edge.current = { edgeStart, edgeMove, edgeEnd };
  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const unfollow = () => document.removeEventListener('touchmove', move, true);
    const move = (event: globalThis.TouchEvent) => {
      edge.current.edgeMove(event);
      const way = swipe.current?.way;
      if (way === 'across') event.cancelable && event.preventDefault();
      else if (way === 'down' || !swipe.current) unfollow();
    };
    const start = (event: globalThis.TouchEvent) => {
      unfollow();
      edge.current.edgeStart(event);
      if (swipe.current) document.addEventListener('touchmove', move, { capture: true, passive: false });
    };
    const end = () => {
      unfollow();
      edge.current.edgeEnd();
    };
    box.addEventListener('touchstart', start, { capture: true, passive: true });
    box.addEventListener('touchend', end, true);
    box.addEventListener('touchcancel', end, true);
    return () => {
      unfollow();
      box.removeEventListener('touchstart', start, true);
      box.removeEventListener('touchend', end, true);
      box.removeEventListener('touchcancel', end, true);
    };
  }, []);

  // ---------- the pages ----------

  const titleOf = (page: Page, of: Place): string => {
    if (page.kind === 'root') return nameOfPlace(of);
    if (page.kind === 'search') return t('phone.search');
    if (page.kind === 'chatConv') {
      const server = chat.servers.find((each) => each.url === page.url);
      const found = server?.chats.find((each) => each.id === page.chat) ?? (server?.visiting?.id === page.chat ? server.visiting : undefined);
      return found && server ? (found.kind === 'direct' ? chatTitle(found, server.me) : found.name) : t('chat.title');
    }
    if (page.kind === 'settings') return t('settings.title');
    if (page.kind === 'chatInfo') return t('chat.info');
    if (page.kind === 'chatPart') return partName(page.tab);
    if (page.kind === 'chatSearch') return t('chat.search');
    if (page.kind === 'folder' || page.kind === 'app') return folderName(page.path);
    if (page.kind === 'trash') return t('side.trash');
    if (page.kind === 'files') return t('side.files');
    if (page.kind === 'mentions') return t('mentions.title');
    if (page.kind === 'help') return t('help.title');
    if (page.kind === 'helpTopic') return t(helpTopic(page.id)?.label ?? 'help.title');
    if (page.kind === 'helpNote') return t(HELP_PAGES.find((each) => each.id === page.id)?.label ?? 'help.title');
    if (page.kind === 'section') return t(settingsSections().find((each) => each.id === page.section)?.label ?? 'settings.title');
    if (page.kind === 'agent' || page.kind === 'agentConnected') return agentOf(agents, page.id)?.name ?? '';
    if (page.kind === 'agentReplies') return t('agents.repliesPage');
    if (page.kind === 'connectAgent') return page.app ? t('agents.connectOne', { name: APP_NAMES[page.app] }) : t('agents.which');
    if (page.kind === 'space') return page.id ? (props.spaces.find((space) => space.id === page.id)?.name ?? '') : (props.settings.values.spaceName ?? t('settings.personal'));
    if (page.kind === 'server') return hostOf(page.url);
    if (page.kind === 'sync') {
      if (!page.named) return t('phone.sync');
      return page.space ? (props.spaces.find((space) => space.id === page.space)?.name ?? '') : (props.settings.values.spaceName ?? t('settings.personal'));
    }
    if (page.kind === 'history') return t('history.title');
    if (page.kind === 'trashItem') return page.item.title;
    if (page.kind === 'card') return props.card.label(page.board, page.id);
    if (page.kind === 'record') return props.record.label(page.dir, page.id);
    if (page.kind === 'labels') return t('labels.title');
    if (page.kind === 'quick') return t('quick.title');
    if (page.kind === 'quickNote') return page.path ? (titles[page.path] ?? t('create.quick')) : t('quick.new');
    if (page.kind === 'version') return props.history.label(page.version);
    return nameOf(page.id, titles, filters);
  };

  /** Where something opened is: its folder, or its space's name at the top of one; a filter is everywhere. */
  const whereOf = (id: string): ReactNode => {
    if (filterOf(id) !== null) return '';
    // Something of another space says the space before its folder: `Acme · Sales`.
    const where = spaceWhere(pathOf(id) ?? collectionPathOf(id) ?? '');
    if (where) return where;
    const folder = folderOf(id);
    return folder ? folderName(folder) : '';
  };

  /** Recent, under Search's empty box: the things opened last, the latest first, with where each is and when it was looked at. */
  const recentRows = () => <RecentList tabs={tabs} seen={seen} titles={titles} filters={filters} whereOf={whereOf} onOpen={openItem} itemHold={itemHold} />;

  /**
   * A row of Browse or of a folder's page held: moved, it is carried by the finger, to between two
   * rows of a folder in order by hand or into a folder; let go where it was, its menu opens.
   */
  const carryRow = (node: TreeNode, onHold: ((row: HTMLElement) => void) | undefined) => ({
    node,
    onHold,
    className: carry?.path === node.path ? 'lifted' : carry?.over?.path === node.path ? `drop-${carry.over.place}` : undefined,
    onPress: (event: PointerEvent<HTMLElement>) => {
      const row = event.currentTarget;
      let over: NonNullable<typeof carry>['over'] = null;
      holdToDrag(event, {
        element: row,
        onLift: () => setCarry({ path: node.path, over }),
        onMove: (x, y) => {
          const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-node]');
          const path = target?.dataset.node;
          over = null;
          // Not onto itself, nor into itself, a folder.
          if (target && path && !isUnder(path, node.path)) {
            const box = target.getBoundingClientRect();
            const byHand = (props.folderLooks[dirname(path)] ?? DEFAULT_LOOK).by === 'custom';
            const place = placeOver((y - box.top) / box.height, byHand, 'into' in target.dataset);
            if (place) over = { path, place };
          }
          setCarry({ path: node.path, over });
        },
        onDrop: () => {
          setCarry(null);
          if (!over) return;
          if (over.place === 'in') props.onMove(node.path, over.path);
          else props.onMove(node.path, dirname(over.path), { path: over.path, after: over.place === 'after' });
        },
        onCancel: () => setCarry(null),
        onStill: () => {
          setCarry(null);
          onHold?.(row);
        },
      });
    },
  });
  /** A row of Browse, or of a folder's page, for a folder or for something in it. */
  const appRow = (node: TreeNode) => (
    <Row key={node.path} icon={props.apps.icon(node.path)} label={shownName(node.name)} lock={restricted(node.path)} sub={props.apps.sub(node.path) || undefined} onClick={() => push({ kind: 'app', path: node.path })} {...carryRow(node, folderHold(node.path))} />
  );
  const browseRow = (node: TreeNode) => {
    if (node.app) return appRow(node);
    if (node.kind === 'folder') {
      return (
        <Row
          key={node.path}
          icon="folder"
          folder
          label={shownName(node.name)}
          lock={restricted(node.path)}
          right={countItems(node) || ''}
          onClick={() => push({ kind: 'folder', path: node.path })}
          {...carryRow(node, folderHold(node.path))}
        />
      );
    }
    const id = node.kind === 'collection' ? collectionTab(node.path) : tabOf(node.path);
    const counted = node.kind === 'tasks' || node.kind === 'board' || node.kind === 'collection';
    return (
      <Row
        key={node.path}
        icon={node.kind}
        label={titles[node.path] ?? node.title ?? node.name}
        lock={restricted(node.path)}
        right={counted ? counts[id] || '' : undefined}
        onClick={() => openItem(id)}
        {...carryRow(node, itemHold(id))}
      />
    );
  };

  /** In a space or a folder not read yet, as the app opens. */
  const loadingRow = (
    <div className="mb-row loading">
      <Spin />
      <span className="tx">
        <b>{t('opening.loading')}</b>
      </span>
    </div>
  );

  /** In a space waiting for a sign-in, first: the server under the words; it opens the sign-in. */
  const signInRow = (unit: SpaceSyncView) => (
    <button type="button" className="mb-row need" aria-label={signInAsk(unit)} onClick={() => props.onSignIn(unit)}>
      <Icon name="keys" />
      <span className="tx">
        <b>{t(signInFresh(unit) ? 'side.signInToSync' : 'side.signInAgainToSync')}</b>
        <small>{placeName(unit.connection)}</small>
      </span>
    </button>
  );

  /** In an empty space in its first turn here: how far it is. */
  const firstTurnRow = (unit: SpaceSyncView) => (
    <div className="mb-row loading">
      <Spin />
      <span className="tx">
        <b>{t('sync.syncingPct', { pct: percent(unit.turn?.progress.share ?? 0) })}</b>
      </span>
    </div>
  );

  /** The items of a folder, or of a space's top, in the order chosen for it on this device. */
  const inOrder = (key: string, nodes: TreeNode[]) => sortedNodes(nodes, props.folderLooks[key] ?? DEFAULT_LOOK, props.times, props.orders[key]);

  /**
   * A space's section of Browse: its name with the button of how its top is put in order and a +
   * for what can be made there, and what is there; turning while it is read or in its first turn
   * here, and marked while it waits for a sign-in, with a row that opens it.
   */
  const spaceSection = (key: string, name: string, parent: string, nodes: TreeNode[], reading: boolean, first?: ReactNode) => {
    const unit = props.syncs.find((each) => (each.space ?? 'personal') === key);
    const empty = nodes.length === 0;
    const firstTurn = !!unit && empty && unit.phase === 'syncing' && unit.syncedAt === null;
    return (
      <Fragment key={key}>
        <div className="mb-sec">
          <span>{name}</span>
          {reading || firstTurn ? (
            <Spin />
          ) : (
            unit?.phase === 'signedOut' && (
              <span className="need" role="img" aria-label={signInAsk(unit)}>
                <Icon name="warn" />
              </span>
            )
          )}
          <button type="button" className="tune" aria-label={t('side.view')} title={t('side.view')} onClick={() => props.onSpaceOrder(parent)}>
            <Icon name="tune" />
          </button>
          <button type="button" aria-label={t('create.title')} title={t('create.title')} onClick={() => props.onFolderMenu(parent, () => setNewFolderIn(parent))}>
            <Icon name="plus" />
          </button>
        </div>
        <div className="mb-list">
          {unit?.phase === 'signedOut' && signInRow(unit)}
          {newFolderIn === parent && <FolderForm in={parent} onAdd={(folder, access) => props.onNewFolder(folder, parent, access)} onCancel={() => setNewFolderIn(null)} />}
          {first}
          {inOrder(parent, nodes).map(browseRow)}
          {empty && (reading ? loadingRow : firstTurn && firstTurnRow(unit))}
        </div>
      </Fragment>
    );
  };

  const syncRight = props.syncWord.bad ? (
    <span className="wn">
      <Icon name="warn" />
      {props.syncWord.text}
    </span>
  ) : (
    props.syncWord.text
  );

  const browsePage = () => {
    // The personal space's own list, Inbox, first; it has no menu.
    const personalFirst = <Row icon="tasks" label={listName(INBOX_TASKS)} right={counts[tasksOf(INBOX_TASKS)] || ''} onClick={() => openItem(tasksOf(INBOX_TASKS))} />;
    // After the Phone spaces view of design/mockups.html: Favorites at the top, then Quick notes,
    // then each space as a section, the personal one first, the others in the sidebar's order, each
    // with what is at its top. A favorite held has its menu, with Remove from favorites.
    return (
      <>
        {props.favorites.length > 0 && (
          <>
            <div className="mb-sec">
              <span>{t('favorites.title')}</span>
            </div>
            <div className="mb-list">
              {props.favorites.map((row) => (
                <Row key={row.key} icon={row.icon} lead={row.dot} label={row.name} sub={row.space} right={row.count || ''} onClick={() => (row.open ? row.open() : openItem(row.tab))} {...(!row.open && { onHold: itemHold(row.tab) })} />
              ))}
            </div>
          </>
        )}
        <div className={props.favorites.length > 0 ? 'mb-list fl-mgap' : 'mb-list'}>
          {/* Quick notes, with how many there are (design/quick-notes.md 4). */}
          <Row icon="quick" label={t('quick.title')} right={props.quick.count || ''} onClick={() => push({ kind: 'quick' })} />
        </div>
        {spaceSection(
          'personal',
          spaceLabel(null),
          '',
          tree.filter((node) => node.path !== INBOX_TASKS),
          props.reading.has(''),
          personalFirst,
        )}
        {props.spaces.map((space) => spaceSection(space.id, space.name, inSpace(space.id, ''), space.tree, props.reading.has(space.id)))}
        <div className="mb-list apart">
          <Row icon="clip" label={t('side.files')} right={counts[FILES] || ''} onClick={() => push({ kind: 'files' })} />
          {props.spaces.length > 0 && <Row icon="at" label={t('mentions.title')} right={counts[MENTIONS] ? <b className="mb-alert">{counts[MENTIONS]}</b> : ''} onClick={() => push({ kind: 'mentions' })} />}
          <Row icon="trash" label={t('side.trash')} right={counts[TRASH] || ''} onClick={() => push({ kind: 'trash' })} />
          <Row icon="cloud" label={t('phone.sync')} right={props.connect ? t('phone.notSynced') : syncRight} onClick={() => (props.connect ? props.connect.open() : push({ kind: 'sync' }))} />
          <Row icon="cog" label={t('settings.title')} onClick={() => push({ kind: 'settings' })} />
          <Row icon="help" label={t('side.help')} onClick={() => push({ kind: 'help' })} />
          {/* In a browser, always: the strip's × does not take it away. */}
          {home.way && <Row icon="addHome" label={t('home.add')} className="home" onClick={askHome} />}
        </div>
      </>
    );
  };

  const folderPage = (path: string) => {
    const node = findFolder([...tree, ...props.spaces.flatMap((space) => space.tree)], path);
    const children = inOrder(path, node?.children ?? []);
    const empty = children.length === 0;
    if (node?.reading || (!node && props.reading.has(spaceOf(path) ?? ''))) return <div className="mb-list">{loadingRow}</div>;
    if (empty && newFolderIn !== path) {
      return <Empty icon="folder" title={t('phone.emptyFolder')} text={t('phone.emptyFolderText')} />;
    }
    return (
      <div className="mb-list">
        {newFolderIn === path && <FolderForm in={path} onAdd={(name, access) => props.onNewFolder(name, path, access)} onCancel={() => setNewFolderIn(null)} />}
        {children.map(browseRow)}
      </div>
    );
  };

  const pageOf = (page: Page, of: Place, index: number, pages: Page[]) => {
    const below = pages[index - 1];
    const back = below ? titleOf(below, of) : undefined;
    const nav = below ? { back, onBack: () => pop() } : undefined;
    if (page.kind === 'root' && of === 'chat') {
      return (
        <PageFrame
          title={titleOf(page, of)}
          side={
            // Chat's + is in its heading, over no row (design/chat.md, 26).
            <button type="button" className="mb-ib" aria-label={t('chat.add')} title={t('chat.add')} onClick={chatAdd}>
              <Icon name="plus" />
            </button>
          }
        >
          <PhoneChatList
            onOpen={(url, id) => {
              readRoom(url, id);
              push({ kind: 'chatConv', url, chat: id });
            }}
            onMenu={(server, held, row) =>
              holdFor(() =>
                props.chat.sheet(
                  conversationMenu({
                    server,
                    chat: held,
                    starred: props.chat.links.starred(server.url, held.id),
                    // A room's Settings is its own page; a direct message's are its Info's.
                    onSettings: () => {
                      readRoom(server.url, held.id);
                      push(held.kind === 'direct' ? { kind: 'chatInfo', url: server.url, chat: held.id } : { kind: 'chatPart', url: server.url, chat: held.id, tab: 'about' });
                    },
                    onStar: (on) => props.chat.links.star(server.url, held.id, on),
                    onPrefs: props.chat.links.notifications,
                    onLeave: () => (held.kind === 'private' ? setLeavingChat({ url: server.url, chat: held }) : leaveChat(server.url, held)),
                    say: props.chat.links.say,
                  }),
                  { icon: 'chat', title: chatTitle(held, server.me), ...(held.spaceName && { sub: held.spaceName }) },
                ),
              )(row)
            }
            onSearch={() => push({ kind: 'chatSearch' })}
            onWrite={(url, person) =>
              void chatStore
                .server(url)
                ?.direct([person])
                .then(
                  (made) => push({ kind: 'chatConv', url, chat: made.id }),
                  () => props.chat.links.say(t('chat.notChanged')),
                )
            }
            onInvite={() => props.chat.links.invite(null)}
          />
        </PageFrame>
      );
    }
    if (page.kind === 'chatConv') {
      return (
        <PhoneChatConversation
          url={page.url}
          chat={page.chat}
          target={page.target ?? null}
          links={props.chat.links}
          menu={props.chat.menu}
          back={back ?? t('chat.title')}
          onBack={() => pop()}
          onInfo={() => push({ kind: 'chatInfo', url: page.url, chat: page.chat })}
          onFollow={followChat}
          active={of === place && index === pages.length - 1 && leaving?.page.key !== page.key}
        />
      );
    }
    if (page.kind === 'chatInfo') {
      return (
        <PageFrame nav={nav}>
          <PhoneChatInfo
            url={page.url}
            chat={page.chat}
            menu={props.chat.menu}
            say={props.chat.links.say}
            onPart={(tab) => push({ kind: 'chatPart', url: page.url, chat: page.chat, tab })}
            // Left: its pages go, back to where it was opened from.
            onLeft={() => setStacks((current) => ({ ...current, [of]: current[of].filter((each) => !('chat' in each && each.url === page.url && each.chat === page.chat)) }))}
            onClose={() => pop()}
          />
        </PageFrame>
      );
    }
    if (page.kind === 'chatSearch') {
      return (
        <PageFrame nav={nav}>
          <PhoneChatSearch
            menu={props.chat.menu}
            onOpen={(hit) => {
              readHit(hit);
              push({ kind: 'chatConv', url: hit.url, chat: hit.chat.id, target: { message: hit.message.id, at: Date.now() } });
            }}
          />
        </PageFrame>
      );
    }
    if (page.kind === 'chatPart') {
      // People has Add in its bar, as Slack's Members: the people of the room's space.
      const server = chat.servers.find((each) => each.url === page.url);
      const room = server?.chats.find((each) => each.id === page.chat);
      const add = page.tab === 'people' && server && room && canAddPeople(server, room) ? { label: t('chat.add'), run: () => setAddingTo({ url: page.url, chat: page.chat }) } : page.tab === 'webhooks' && room?.archived === null ? { label: t('chat.addWebhook'), icon: 'plus' as const, run: () => setAddingHook(true) } : null;
      return (
        <PageFrame title={titleOf(page, of)} nav={add ? { ...nav, action: add } : nav}>
          <PhoneChatPart url={page.url} chat={page.chat} tab={page.tab} say={props.chat.links.say} onJump={(message) => jumpChat(page.url, page.chat, message)} addingHook={addingHook} onAddingHook={setAddingHook} />
        </PageFrame>
      );
    }
    if (page.kind === 'root' && of === 'browse') {
      return (
        <PageFrame title={titleOf(page, of)}>
          {!places.includes('search') && (
            <button type="button" className="mb-searchbar chp-find" onClick={() => push({ kind: 'search' })}>
              <Icon name="search" />
              <span>{t('phone.search')}</span>
            </button>
          )}
          {browsePage()}
        </PageFrame>
      );
    }
    if (page.kind === 'settings') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <div className="mb-list">
            {settingsSections().map((each) => (
              <Row
                key={each.id}
                icon={each.icon}
                label={t(each.label)}
                right={sectionValue(each.id, props.settings.values)}
                onClick={() => push({ kind: 'section', section: each.id })}
              />
            ))}
          </div>
        </PageFrame>
      );
    }
    if (page.kind === 'root' && of === 'calls') return <PageFrame title={titleOf(page, of)}>{props.callsView}</PageFrame>;
    if (page.kind === 'search' || (page.kind === 'root' && of === 'search')) {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <PhoneSearch
            things={props.search.things}
            actions={searchActions}
            opened={recentRows()}
            query={query}
            onQuery={setQuery}
            onPick={pickFound}
            person={props.search.person}
            onPickMessage={(hit) => {
              readHit(hit);
              openChat(hit.url, hit.chat.id, hit.message.id);
            }}
            still={props.search.still}
          />
        </PageFrame>
      );
    }
    if (page.kind === 'root' && of === 'calendar') {
      const { head: headOf, view, day, by } = props.calendar;
      const head = headOf();
      return (
        <PageFrame
          title={titleOf(page, of)}
          // Whose work it shows is under the title; with no one to give work to, the day it is on.
          {...(!head.scope && by === 'day' && { sub: new Date(`${day}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' }) })}
          side={
            <span className="mb-tk-acts">
              <button type="button" aria-label={t('filter.button')} title={t('filter.button')} onClick={head.filter}>
                <Icon name="filter" />
                {head.asked > 0 && <b className="n">{head.asked}</b>}
              </button>
            </span>
          }
          head={
            <>
              {head.scope}
              {head.views}
              {head.chips}
            </>
          }
        >
          <div className="mb-due">{view()}</div>
        </PageFrame>
      );
    }
    if (page.kind === 'root') {
      const day = new Date().toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' });
      const head = props.dueHead();
      return (
        <PageFrame
          title={t('side.scheduled')}
          // Whose work it shows is under the title; with no one to give work to, the day.
          {...(!head.scope && { sub: day })}
          side={
            <span className="mb-tk-acts">
              <button type="button" aria-label={t('filter.button')} title={t('filter.button')} onClick={head.filter}>
                <Icon name="filter" />
                {head.asked > 0 && <b className="n">{head.asked}</b>}
              </button>
              {head.menu && (
                <button type="button" aria-label={t('side.more')} title={t('side.more')} onClick={head.menu}>
                  <Icon name="more" />
                </button>
              )}
            </span>
          }
          head={
            <>
              {head.scope}
              {head.chips}
              {head.brief}
            </>
          }
        >
          <div className="mb-due">{props.dueView()}</div>
        </PageFrame>
      );
    }
    if (page.kind === 'app') {
      return (
        <PageFrame title={titleOf(page, of)} lock={restricted(page.path)} nav={{ ...nav, onMenu: () => props.onFolderMenu(page.path, () => undefined) }}>
          {props.apps.view(page.path, { item: openItem, folder: (path) => push({ kind: 'folder', path }) })}
        </PageFrame>
      );
    }
    if (page.kind === 'folder') {
      return (
        <PageFrame title={titleOf(page, of)} lock={restricted(page.path)} nav={{ ...nav, onMenu: () => props.onFolderMenu(page.path, () => setNewFolderIn(page.path)) }}>
          {folderPage(page.path)}
        </PageFrame>
      );
    }
    if (page.kind === 'labels') {
      const space = spaceOf(page.path);
      const spaceName = space ? (props.spaces.find((each) => each.id === space)?.name ?? '') : (props.settings.values.spaceName ?? t('settings.personal'));
      return (
        <PageFrame title={titleOf(page, of)} sub={spaceName} nav={nav}>
          <LabelsPage path={page.path} />
        </PageFrame>
      );
    }
    if (page.kind === 'quick') {
      return (
        <PageFrame title={titleOf(page, of)} nav={{ ...nav, action: { label: t('quick.sort'), icon: 'sort', run: props.quick.onSort } }}>
          {props.quick.list((path) => push({ kind: 'quickNote', path }))}
        </PageFrame>
      );
    }
    if (page.kind === 'quickNote') {
      return <div className="mb-holder qn-holder">{props.quick.note({ path: page.path, ...(page.found && { found: page.found }), back: back ?? t('phone.browse'), onBack: () => pop() })}</div>;
    }
    if (page.kind === 'mentions') {
      const readAll = props.onReadAllMentions;
      return <PageFrame nav={{ ...nav, ...(readAll && { action: { label: t('mentions.markAllRead'), run: readAll } }) }}>{props.mentionsView}</PageFrame>;
    }
    if (page.kind === 'files') {
      const own = props.filesChoice;
      return (
        <PageFrame
          nav={
            own.choosing
              ? { choose: { count: own.count, all: own.all, onAll: own.onAll, onDone: own.onDone } }
              : { ...nav, ...(own.any && { action: { label: t('choose.select'), run: own.onStart } }) }
          }
        >
          {props.filesView}
        </PageFrame>
      );
    }
    if (page.kind === 'trash') {
      const own = props.trashChoice;
      return (
        <PageFrame
          nav={
            own.choosing
              ? { choose: { count: own.count, all: own.all, onAll: own.onAll, onDone: own.onDone } }
              : { ...nav, ...(own.any && { action: { label: t('choose.select'), run: own.onStart } }) }
          }
        >
          <div className="mb-legacy">{props.trashView}</div>
        </PageFrame>
      );
    }
    // Help: its topics, each with what is under it beside its name; a topic's pages under the app
    // picker's groups, then its own topics, each a page of its own.
    const helpRow = (topic: HelpTopic) =>
      topic.pages || topic.topics ? (
        <Row
          key={topic.id}
          label={t(topic.label)}
          sub={[...(topic.pages ?? []), ...(topic.topics ?? [])].map((each) => t(each.label)).join(', ')}
          onClick={() => push({ kind: 'helpTopic', id: topic.id })}
        />
      ) : (
        <Row key={topic.id} label={t(topic.label)} onClick={() => push({ kind: 'helpNote', id: topic.id })} />
      );
    if (page.kind === 'help') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <div className="mb-list help-mlist">{HELP.map(helpRow)}</div>
        </PageFrame>
      );
    }
    if (page.kind === 'helpTopic') {
      const topic = helpTopic(page.id);
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <div className="mb-list help-mlist">
            {topic?.pages?.map((each) => (
              <Fragment key={each.id}>
                {each.group && <div className="mb-sec">{t(each.group)}</div>}
                <Row label={t(each.label)} onClick={() => push({ kind: 'helpNote', id: each.id })} />
              </Fragment>
            ))}
            {topic?.topics?.map(helpRow)}
          </div>
        </PageFrame>
      );
    }
    if (page.kind === 'helpNote') {
      return <HelpNotePage nav={nav} title={titleOf(page, of)} id={page.id} onPage={(id) => push({ kind: 'helpNote', id })} />;
    }
    if (page.kind === 'trashItem') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          {props.trashItem.view(page.item, () => pop())}
        </PageFrame>
      );
    }
    if (page.kind === 'history') {
      return (
        <PageFrame title={titleOf(page, of)} sub={titles[page.path]} nav={nav}>
          {props.history.list(page.path, (version) => (version ? push({ kind: 'version', path: page.path, version }) : pop()))}
        </PageFrame>
      );
    }
    if (page.kind === 'record') {
      return (
        <>
          <NavBar {...nav} scrolled={false} onMenu={() => props.record.onMenu(page.dir, page.id)} />
          <div className="mb-holder mb-record-holder">{props.record.view(page.dir, page.id)}</div>
        </>
      );
    }
    if (page.kind === 'card') {
      return (
        <>
          <NavBar {...nav} scrolled={false} onMenu={() => props.card.onMenu(page.board, page.id)} />
          <div className="mb-holder mb-card-holder">{props.card.view(page.board, page.id)}</div>
        </>
      );
    }
    if (page.kind === 'version') {
      return (
        <>
          <NavBar {...nav} title={titleOf(page, of)} scrolled />
          <div className="mb-holder mb-version-page">{props.history.version(page.path, page.version, backToNote)}</div>
        </>
      );
    }
    if (page.kind === 'section' && page.section === 'spaces') {
      return (
        <PageFrame title={titleOf(page, of)} nav={{ ...nav, action: { label: reordering ? t('phone.done') : t('phone.reorder'), run: () => setReordering(!reordering) } }}>
          <PhoneSpacesList
            values={props.settings.values}
            reordering={reordering}
            onOpen={(id) => push({ kind: 'space', id })}
            onAdd={() => setAddingSpace(true)}
            onServer={(url) => push({ kind: 'server', url })}
          />
        </PageFrame>
      );
    }
    if (page.kind === 'section' && page.section === 'logs') {
      const copy = { label: t(logView.copied ? 'logs.copied' : 'logs.copy'), run: () => void logView.copy() };
      return (
        <PageFrame title={titleOf(page, of)} nav={{ ...nav, ...(logView.shown.length > 0 && { action: copy }) }}>
          <PhoneLogs view={logView} />
        </PageFrame>
      );
    }
    if (page.kind === 'section' && page.section === 'about') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <PhoneAbout onRestartUpdate={props.settings.values.onRestartUpdate}>
            <PhoneThisDevice values={props.settings.values} />
          </PhoneAbout>
        </PageFrame>
      );
    }
    if (page.kind === 'section' && page.section === 'agents') {
      return (
        <PageFrame title={titleOf(page, of)} sub={t('agents.lead')} nav={nav}>
          <LazyBoundary inline>
            <PhoneAgents onServer={() => setAddingSpace(true)} onOpen={(id) => push({ kind: 'agent', id })} onConnect={(app) => push({ kind: 'connectAgent', ...(app && { app }) })} />
          </LazyBoundary>
        </PageFrame>
      );
    }
    if (page.kind === 'agent') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <LazyBoundary inline>
            <PhoneAgent id={page.id} onConnect={(app, url) => push({ kind: 'connectAgent', app, url })} onReplies={(url) => push({ kind: 'agentReplies', id: page.id, url })} onGone={() => page.key === top.key && pop()} />
          </LazyBoundary>
        </PageFrame>
      );
    }
    if (page.kind === 'connectAgent') {
      return (
        <PageFrame title={titleOf(page, of)} sub={page.url && hostOf(page.url)} nav={nav && { ...nav, back: t('dialog.back') }}>
          <LazyBoundary inline>
            <PhoneConnectAgent
              app={page.app}
              url={page.url}
              onPick={(app) => push({ kind: 'connectAgent', app })}
              // The same page, where the steps were: back from it is back from them.
              onConnected={(link) =>
                setStacks((current) => ({ ...current, [place]: current[place].map((each) => (each.key === page.key ? { kind: 'agentConnected', id: linkId(link), url: link.url, key: page.key } : each)) }))
              }
            />
          </LazyBoundary>
        </PageFrame>
      );
    }
    if (page.kind === 'agentConnected' || page.kind === 'agentReplies') {
      const done = () => pop((each) => each.kind === 'connectAgent' || each.kind === 'agentConnected');
      return (
        <PageFrame title={titleOf(page, of)} sub={hostOf(page.url)} nav={nav}>
          <LazyBoundary inline>
            {page.kind === 'agentReplies' ? (
              <PhoneAgentReplies id={page.id} url={page.url} onDone={done} />
            ) : (
              <PhoneAgentConnected id={page.id} url={page.url} onReplies={() => push({ kind: 'agentReplies', id: page.id, url: page.url })} onDone={done} />
            )}
          </LazyBoundary>
        </PageFrame>
      );
    }
    if (page.kind === 'section') {
      return (
        <PageFrame title={titleOf(page, of)} nav={nav}>
          <div className="mb-settings">
            <SettingsSection section={page.section} {...props.settings.values} onSection={(section) => push({ kind: 'section', section })} />
          </div>
        </PageFrame>
      );
    }
    if (page.kind === 'space') {
      const space = page.id ? props.spaces.find((each) => each.id === page.id) : undefined;
      // The personal space is the device's own: its folder, its sync and this device's name.
      if (!page.id) {
        return (
          <PageFrame title={titleOf(page, of)} sub={t('settings.onlyYou')} nav={{ ...nav, onMenu: () => setSpaceMenu(null) }}>
            <PhonePersonalPage values={props.settings.values} onSync={() => push({ kind: 'sync', space: null })} />
          </PageFrame>
        );
      }
      if (!space) return <PageFrame title={titleOf(page, of)} nav={nav}>{null}</PageFrame>;
      return (
        <PageFrame title={space.name} sub={spacePlace(space)} nav={{ ...nav, onMenu: () => setSpaceMenu(space.id) }}>
          <PhoneSpacePage space={space} values={props.settings.values} onSync={() => push({ kind: 'sync', space: space.id })} />
        </PageFrame>
      );
    }
    if (page.kind === 'server') {
      const server = knownServers().find((each) => each.url === page.url);
      if (!server) return <PageFrame title={titleOf(page, of)} nav={nav}>{null}</PageFrame>;
      const { sync, syncService } = props.settings.values;
      const here = spacesOn(props.spaces, server.url);
      const signOut = (removing: boolean) => {
        setSigningOut(false);
        pop();
        void syncService.signOutOfServer(server.url, removing);
      };
      return (
        <PageFrame title={titleOf(page, of)} sub={<YouAre url={server.url} />} nav={nav}>
          <PhoneServerPage
            server={server}
            mine={props.settings.values.me?.email ?? ''}
            onDevice={props.spaces.map((space) => space.id)}
            onAgents={() => push({ kind: 'section', section: 'agents' })}
            onHelp={() => push({ kind: 'helpNote', id: 'server-running' })}
            onSignOut={() => (here.length > 0 ? setSigningOut(true) : signOut(false))}
            onDeleted={() => {
              pop();
              for (const space of here) props.settings.values.onRemoveSpace(space.id, true);
              void syncService.signOutOfServer(server.url);
            }}
          />
          {signingOut && <SignOutSheet url={server.url} spaces={here} sync={sync} service={syncService} onSignOut={signOut} onClose={() => setSigningOut(false)} />}
        </PageFrame>
      );
    }
    if (page.kind === 'sync') {
      const values = props.settings.values;
      // With more than one space, a row for each, Sync now turning every one; with one, its page.
      if (page.space === undefined && props.spaces.length > 0) {
        return (
          <PageFrame title={titleOf(page, of)} nav={{ ...nav, ...(values.sync.all.length > 0 && { action: { label: t('sync.syncNow'), run: () => values.syncService.syncNow() } }) }}>
            <PhoneSyncList sync={values.sync} spaces={props.spaces} personalName={values.spaceName ?? t('settings.personal')} onOpen={(space) => push({ kind: 'sync', space, named: true })} />
          </PageFrame>
        );
      }
      return (
        <PhoneSyncPage
          space={page.space ?? null}
          values={values}
          onRemove={() => page.space && setRemovingSpace(page.space)}
          frame={(head, body) => (
            <PageFrame title={titleOf(page, of)} sub={head.sub} nav={{ ...nav, ...(head.action && { action: head.action }), ...(head.onMenu && { onMenu: head.onMenu }) }}>
              {body}
            </PageFrame>
          )}
        />
      );
    }
    // Something open: the app's drawing of it is moved in here while this page is on top.
    return (
      <>
        <NavBar
          {...nav}
          scrolled={false}
          filter={props.itemFilter(page.id)}
          action={props.itemAction(page.id) ?? undefined}
          onMenu={() => props.onItemMenu(page.id, true)}
        />
        <div
          className="mb-holder"
          ref={(element) => {
            if (!element) return void holders.current.delete(page.key);
            holders.current.set(page.key, element);
            // Its place back on screen, a page under another shows what it showed.
            const still = stills.current.get(page.key);
            if (!still || element.firstChild) return;
            element.append(still.copy);
            still.place();
          }}
        />
      </>
    );
  };

  /** A message found in a conversation not on the list, archived or hidden: it is read as a room from Browse rooms is. */
  const readHit = (hit: Hit) => {
    if (!chat.servers.find((each) => each.url === hit.url)?.chats.some((each) => each.id === hit.chat.id && !each.hidden)) chatStore.server(hit.url)?.visit(hit.chat);
  };
  /** A public room this person is not in (design/chat.md 33): it is read. Whether it is one. */
  const readRoom = (url: string, id: string): boolean => {
    const room = chat.servers.find((each) => each.url === url)?.joinable.find((each) => each.id === id);
    if (room) chatStore.server(url)?.visit(room);
    return !!room;
  };
  /**
   * A conversation opens over the page on screen, at a message when one is asked for: back goes to
   * where it was opened from, Calls, Search, a note. A notification tapped has nowhere to go back
   * to: it opens on Chat's place, over its list (`onList`).
   */
  const openChat = (url: string, id: string, message?: string, onList = false) => {
    const page: PageKind = { kind: 'chatConv', url, chat: id, ...(message && { target: { message, at: Date.now() } }) };
    if (!onList) return push(page);
    const added: Page = { ...page, key: ++pageKeys };
    setPlace('chat');
    setStacks((current) => ({ ...current, chat: [current.chat[0]!, added] }));
    slideIn(added.key);
  };
  /** A message's link in a message: its conversation opens over the one it was in. */
  const followChat = (href: string) => {
    const link = parseChatLink(href);
    if (!link) return;
    const server = chat.servers.find((each) => each.url === link.server);
    if (!server?.chats.some((each) => each.id === link.chat) && !readRoom(link.server, link.chat)) return props.chat.links.say(t('chat.linkGone'));
    openChat(link.server, link.chat, link.message);
  };
  /** From Info's parts back to the conversation, at the message. */
  const jumpChat = (url: string, id: string, message: string) =>
    setStacks((current) => {
      const at = current[place].map((page) => page.kind === 'chatConv' && page.url === url && page.chat === id).lastIndexOf(true);
      if (at < 0) return current;
      const conv = current[place][at]!;
      return { ...current, [place]: [...current[place].slice(0, at), { ...conv, target: { message, at: Date.now() } }] };
    });
  // A message's link followed in a note or a task's description, a conversation opened from Calls or Browse, a notification tapped.
  const followed = useRef(0);
  const goToLink = props.chat.goTo ? parseChatLink(props.chat.goTo.href) : null;
  const goToReady = canOpen(chat.servers, goToLink);
  useEffect(() => {
    const goTo = props.chat.goTo;
    if (!goTo || goTo.at <= followed.current || !goToLink) return;
    // shortcut: a link to a server this device does not open waits for good, silently; say so if it ever matters.
    if (!goToReady) return;
    followed.current = goTo.at;
    if (!chat.servers.find((each) => each.url === goToLink.server)?.chats.some((each) => each.id === goToLink.chat) && !readRoom(goToLink.server, goToLink.chat)) return props.chat.links.say(t('chat.linkGone'));
    // What this page had open over it goes, as App's own do (openScrawl).
    setMaking(null);
    setAddingTo(null);
    setNewFolderIn(null);
    setAddingSpace(false);
    setSpaceMenu(undefined);
    setRemovingSpace(null);
    setHeld(null);
    openChat(goToLink.server, goToLink.chat, goToLink.message, goTo.notified);
    // A call's notification (design/calls.md 2.7): the call rings here if it still rings, else it has ended; the conversation is under it.
    if (goTo.notified && !goToLink.message) void ringFromNotice(goToLink.server, goToLink.chat).then((rings) => rings || props.chat.links.say(t('call.hasEnded')));
    // Each link once, when its conversation can open: a notification opens the app before any is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.chat.goTo?.at, goToReady]);
  /** A conversation from New room, Browse rooms or New message: one this person is in opens; a room they are not in is read. */
  const openMade = (url: string, made: ChatInfo) => {
    setMaking(null);
    const server = chat.servers.find((each) => each.url === url);
    if (!server?.chats.some((each) => each.id === made.id && !each.hidden)) chatStore.server(url)?.visit(made);
    openChat(url, made.id);
  };
  /** Chat's +: New message, New room, Browse rooms; with more than one server, for each. */
  const chatAdd = (event: MouseEvent) =>
    props.chat.menu(
      event,
      chat.servers.flatMap((server) => {
        const on = chat.servers.length > 1 ? ` · ${hostOf(server.url)}` : '';
        return [
          { label: t('chat.newMessage') + on, icon: 'pen' as const, run: () => setMaking({ kind: 'newMessage', url: server.url }) },
          { label: t('chat.newRoom') + on, icon: 'plus' as const, run: () => setMaking({ kind: 'newRoom', url: server.url }) },
          { label: t('chat.browseRooms') + on, icon: 'search' as const, run: () => setMaking({ kind: 'browse', url: server.url }) },
        ];
      }),
    );
  const makingServer = making ? chat.servers.find((each) => each.url === making.url) : undefined;
  const addingServer = addingTo ? chat.servers.find((each) => each.url === addingTo.url) : undefined;
  const addingChat = addingTo ? addingServer?.chats.find((each) => each.id === addingTo.chat) : undefined;

  // + adds what the page is for: on Tasks a task due today, on Calendar one on the day it is on; in Browse and a folder Create for that folder; in a list a task.
  const fab =
    top.kind === 'quick'
      ? () => {
          // A new quick note, the keyboard held for it from this tap.
          props.quick.onNew();
          push({ kind: 'quickNote', path: null });
        }
      : top.kind === 'root' && place === 'today'
      ? () => props.onAdd(UPCOMING)
      : top.kind === 'root' && place === 'calendar'
      ? () => props.onAdd(CALENDAR)
      : (top.kind === 'root' && place === 'browse') || top.kind === 'folder'
        ? () => props.onCreate(top.kind === 'folder' ? top.path : '')
        : top.kind === 'item' && props.canAdd(top.id)
          ? () => props.onAdd(top.id)
          : null;

  // The sync strip over the tab bar, but on the Sync page it opens (design/sync-strip.md). It comes
  // once it has held for a while: a short turn, or a moment offline as the phone wakes, moves nothing.
  const stripOn = useLasting(stripOf({ all: props.syncs }) !== null, STRIP_AFTER_MS) && top.kind !== 'sync';
  // Add to Home Screen in its place, in a browser, until closed; the sync strip comes first.
  const homeOn = home.strip && !stripOn;
  const movedOn = !!props.moved && !stripOn;
  // Then the ways to connect the phone, while nothing on it syncs.
  const connectOn = !!props.connect?.strip && !stripOn && !homeOn;
  // An iPhone can keep the page pushed up for a moment after focus goes. Follow it back down,
  // but leave a page zoomed in by hand free to move.
  const frameTop = keyboard || (view.top && Math.round(window.visualViewport!.width) >= document.documentElement.clientWidth) ? view.top : 0;
  return (
    // The phone's own layout fills what the phone shows: with the keyboard up it ends on the keyboard.
    // A card's page has its comment box where the tab bar is.
    // Without the keyboard it is the whole screen, as phone.css has it: an iPhone tells the size it
    // had with the keyboard for a while after it goes, and the page would stay up there till then.
    <div ref={setPhoneFrame} className={['mb', keyboard ? 'keyboard' : '', stripOn || homeOn || movedOn || connectOn ? 'strip' : '', liveOn ? 'live' : '', top.kind === 'card' ? 'card-page' : '', top.kind === 'chatConv' ? 'chat-page' : '', top.kind === 'labels' ? 'labels-page' : '', choosing ? 'choosing' : ''].filter(Boolean).join(' ')} style={{ top: frameTop, height: keyboard ? view.height : undefined }}>
      <div ref={stage} className="mb-stage">
        {(leaving?.place === place ? [...stack, leaving.page] : stack).map((page, index, shownPages) => {
          const isLeaving = leaving?.page.key === page.key;
          const onTop = index === stack.length - 1 && !isLeaving;
          // Only the page on top and the one under it are drawn on screen; deeper ones keep their state.
          // The page under one that comes in waits for it at the edge: the two go together.
          const depth = isLeaving ? 'leave' : onTop ? 'top' : index === stack.length - 2 ? (top.key === entering ? 'before' : 'under') : 'deep';
          const classes = ['mb-page', depth, page.key === entering ? 'enter' : '', wholePage(page) ? 'whole' : ''].filter(Boolean).join(' ');
          return (
            <section key={page.key} data-page={page.key} className={classes} aria-hidden={!onTop}>
              <PageOnTop.Provider value={onTop}>{pageOf(page, place, index, shownPages)}</PageOnTop.Provider>
              <i className="mb-shade" aria-hidden="true" />
            </section>
          );
        })}
      </div>
      {/* Always there, so that it comes and goes softly as pages do. */}
      <button type="button" className={fab ? 'mb-fab' : 'mb-fab off'} aria-label={t('phone.create')} title={t('phone.create')} onClick={fab ?? undefined}>
        <Icon name="plus" />
      </button>
      {props.notice && (
        <div className="mb-toasts">
          {props.notice && (
            <div className={[props.notice.undo || props.notice.action || props.notice.sticky ? 'mb-toast undo' : 'mb-toast', props.notice.sticky ? 'bad' : ''].join(' ').trim()} role={props.notice.sticky ? 'alert' : 'status'}>
              <span>
                {props.notice.title && <b>{props.notice.title}</b>} {props.notice.text}
              </span>
              {props.notice.sticky && (
                <button type="button" className="x" aria-label={t('notice.close')} title={t('notice.close')} onClick={props.onCloseNotice}>
                  <Icon name="close" />
                </button>
              )}
              {props.notice.undo && (
                <button type="button" onClick={props.onUndo}>
                  {t('notice.undo')}
                </button>
              )}
              {props.notice.action && (
                <button type="button" onClick={props.notice.action.run}>
                  {props.notice.action.label}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {spaceMenu !== undefined && (spaceMenu === null || props.spaces.some((space) => space.id === spaceMenu)) && (
        <PhoneSpaceMenu
          space={spaceMenu === null ? null : props.spaces.find((space) => space.id === spaceMenu)!}
          values={props.settings.values}
          onRemove={() => spaceMenu && setRemovingSpace(spaceMenu)}
          onLeave={() => {
            if (!spaceMenu) return;
            setLeavingSpace(true);
            setRemovingSpace(spaceMenu);
          }}
          onDeleted={() => {
            pop();
            if (spaceMenu) props.settings.values.onRemoveSpace(spaceMenu, true);
          }}
          onClose={closeSpaceMenu}
        />
      )}
      {leavingChat && (
        <AskSheet
          title={t('chat.leaveTitle', { name: `#${leavingChat.chat.name}` })}
          message={t('chat.leaveText')}
          action={t('chat.leaveRoom')}
          onConfirm={() => leaveChat(leavingChat.url, leavingChat.chat)}
          onClose={() => setLeavingChat(null)}
        />
      )}
      {removingSpace &&
        (() => {
          const space = props.spaces.find((each) => each.id === removingSpace);
          return (
            space && (
              <RemoveSpaceSheet
                space={space}
                {...(leavingSpace && { leave: () => leaveServerSpace(space.source) })}
                onRemove={(deleteFiles) => {
                  pop((page) => page.kind === 'space' && page.id === space.id);
                  props.settings.values.onRemoveSpace(space.id, deleteFiles);
                }}
                onClose={() => {
                  setRemovingSpace(null);
                  setLeavingSpace(false);
                }}
              />
            )
          );
        })()}
      {/* Add space, also when the page came back from Microsoft to choose the new space's folder. */}
      {(addingSpace || !!props.settings.values.addingAs) && (
        <PhoneAddSpaceSheet
          values={props.settings.values}
          onClose={() => setAddingSpace(false)}
        />
      )}
      {held &&
        createPortal(
          <div
            className={`mb-lifted ${held.className}`}
            style={{ top: held.box.top, left: held.box.left, width: held.box.width, height: held.box.height }}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: held.html }}
          />,
          document.body,
        )}
      {choice?.choosing && (
        <nav className="mb-selbar" aria-label={t('choose.selected', { count: choice.count })}>
          {choice.actions.map((action) => (
            <button key={action.label} type="button" className={action.danger ? 'danger' : undefined} disabled={choice.count === 0} onClick={action.run}>
              <Icon name={action.icon} />
              <span>{action.label}</span>
            </button>
          ))}
        </nav>
      )}
      {addingTo && addingServer && addingChat && <PhoneAddPeople server={addingServer} chat={addingChat} onClose={() => setAddingTo(null)} />}
      {making?.kind === 'newRoom' && makingServer && <PhoneNewRoom server={makingServer} space={null} onDone={(made) => openMade(making.url, made)} onClose={() => setMaking(null)} />}
      {making?.kind === 'browse' && makingServer && <PhoneBrowseRooms server={makingServer} space={null} onOpen={(room) => openMade(making.url, room)} onClose={() => setMaking(null)} />}
      {making?.kind === 'newMessage' && makingServer && (
        <PhoneNewMessage server={makingServer} menu={props.chat.menu} links={props.chat.links} onDone={(made) => openMade(making.url, made)} onClose={() => setMaking(null)} />
      )}
      {stripOn && <PhoneSyncStrip syncs={props.syncs} onOpen={() => push({ kind: 'sync' })} />}
      {homeOn && (
        <div className="mb-sstrip home">
          <button type="button" className="go" onClick={askHome}>
            <Icon name="addHome" />
            <span className="tx">
              <b>{t('home.add')}</b>
              <small>{t('home.stripSub')}</small>
            </span>
          </button>
          <button type="button" className="x" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={closeStrip}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {movedOn && (
        <div className="mb-sstrip home">
          <a className="go" href={NEW_HOME} target="_blank" rel="noopener">
            <Icon name="globe" />
            <span className="tx">
              <b>{t('moved.titlePhone')}</b>
              <small>{t(props.moved!.local ? 'moved.localPhone' : 'moved.syncedPhone')}</small>
            </span>
          </a>
          <button type="button" className="x" aria-label={t('connect.hide')} title={t('connect.hide')} onClick={props.moved!.hide}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {connectOn && (
        <div className="mb-sstrip home">
          <button type="button" className="go" onClick={props.connect!.open}>
            <Icon name="device" />
            <span className="tx">
              <b>{t('connect.onlyHerePhone')}</b>
              <small>{t('connect.stripSub')}</small>
            </span>
          </button>
          <button type="button" className="x" aria-label={t('connect.hide')} title={t('connect.hide')} onClick={props.connect!.hide}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {/* Not on Calls itself, whose list has it at the top. */}
      {calls && place !== 'calls' && <LiveStrip onShown={setLiveOn} onCalls={() => (setPlace('calls'), setStacks((current) => ({ ...current, calls: [current.calls[0]!] })))} />}
      <PhoneCall menu={props.chat.menu} links={props.chat.links} onFollow={followChat} onPorts={() => push({ kind: 'helpNote', id: 'server-setup' })} />
      <nav className={places.length > 4 ? 'mb-tabbar five' : 'mb-tabbar'} aria-label={t('phone.places')}>
        {places.map((each) => (
          <button key={each} type="button" aria-current={each === place ? 'page' : undefined} onClick={() => choose(each)}>
            {each === 'calendar' ? <DayIcon /> : <Icon name={PLACE_ICONS[each]} />}
            <span>{nameOfPlace(each)}</span>
            {each === 'chat' && chat.alerts > 0 && <em className="bdg">{chat.alerts > 99 ? '99+' : chat.alerts}</em>}
          </button>
        ))}
      </nav>
    </div>
  );
}
