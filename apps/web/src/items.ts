import { basename, BOARD_EXT, boardName, collectionName, dirname, inSpace, isScratchNote, KEYS_EXT, keysName, listName, localPath, shownName, spaceOf, TASK_LIST_EXT, type TaskFilter, type TreeNode, WELCOME_NOTE } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import type { IconName } from './Icon';

// A tab holds a note (its vault path), a task list, a board, a keys file or a view. The ids of
// all but notes contain `:`, which no path can.
/** A view no more: Today and Upcoming are one, Scheduled, `UPCOMING`; a tab of it kept from before closes. */
export const TODAY = 'view:today';
export const UPCOMING = 'view:upcoming';
/** Calendar: the days of everything dated, a day, a week or a month at a time (design/calendar-and-menus.html). */
export const CALENDAR = 'view:calendar';
export const TRASH = 'view:trash';
export const FILES = 'view:files';
/** Views no more (design/tasks.md 6): Filters & Labels and a filter being made; a tab of either kept from before closes. */
export const FILTERS = 'view:filters';
export const NEW_FILTER = 'view:new-filter';
/** Chat: the conversations of every server with messaging, and the one open (design/chat.md, 8.1). */
export const CHAT = 'view:chat';
/** Quick notes: a few lines each, as cards (design/quick-notes.md). */
export const QUICK = 'view:quick';
/** Mentions: where someone wrote @ of the person on a card or a task (design/mentions.html). */
export const MENTIONS = 'view:mentions';
/** The call this device is in (design/calls.md 5.1): its tab, named after its conversation; not kept for the next opening. */
export const CALL = 'view:call';
/** Calls (design/calls.md 18): the calls and meetings going on, coming and over, on the servers with calls. Its id is from when it was Meetings: tabs kept from then open it. */
export const CALLS = 'view:meetings';
const TASKS = 'tasks:';
const BOARD = 'board:';
const KEYS = 'keys:';
const FILTER = 'filter:';
const COLLECTION = 'collection:';
const LABEL = 'label:';
const APP = 'app:';

/** The tab of a saved filter, by its id. */
export const filterTab = (id: string) => `${FILTER}${id}`;
/** The id of the filter a tab shows, or null for any other tab. */
export const filterOf = (tab: string) => (tab.startsWith(FILTER) ? tab.slice(FILTER.length) : null);

/** The tab of a label's view: the label in its space, `@sp-…/bug`, or `bug` in the personal one. */
export const labelTab = (label: string) => `${LABEL}${label}`;
/** The label in its space a tab shows, or null for any other tab. */
export const labelOfTab = (tab: string) => (tab.startsWith(LABEL) ? tab.slice(LABEL.length) : null);
/** A label in its space, as its view is kept: written as a path of that space is. */
export const labelIn = (space: string | null, name: string) => inSpace(space, name);
/** A label in its space as its name and its space; the space null for the personal one. */
export const splitLabel = (label: string) => ({ space: spaceOf(label), name: localPath(label) });

/** The tab of a task list, by the path of its file. */
export const tasksOf = (list: string) => `${TASKS}${list}`;
/** The tab of a board, by the path of its file. */
export const boardOf = (board: string) => `${BOARD}${board}`;
/** The tab of a keys file, by its path. */
export const keysOf = (keys: string) => `${KEYS}${keys}`;
/** The tab of a collection, by the path of its folder. */
export const collectionTab = (dir: string) => `${COLLECTION}${dir}`;
/** The tab of an app, its own entry and menu (design/app-home.md 5), by the path of its folder. */
export const appTab = (folder: string) => `${APP}${folder}`;
/** The folder of an app's tab, or null for any other tab. */
export const appPathOf = (id: string) => (id.startsWith(APP) ? id.slice(APP.length) : null);
/** The folder of a collection tab, or null for any other tab. */
export const collectionPathOf = (id: string) => (id.startsWith(COLLECTION) ? id.slice(COLLECTION.length) : null);
export const isNote = (id: string) => !id.includes(':');
/** The file of a task list tab, or null for any other tab. */
export const listOf = (id: string) => (id.startsWith(TASKS) ? id.slice(TASKS.length) : null);
/** The file of a board tab, or null for any other tab. */
export const boardPathOf = (id: string) => (id.startsWith(BOARD) ? id.slice(BOARD.length) : null);
/** The file of a keys tab, or null for any other tab. */
export const keysPathOf = (id: string) => (id.startsWith(KEYS) ? id.slice(KEYS.length) : null);
export const isTaskListPath = (path: string) => path.endsWith(TASK_LIST_EXT);
export const isBoardPath = (path: string) => path.endsWith(BOARD_EXT);
export const isKeysPath = (path: string) => path.endsWith(KEYS_EXT);
/** The tab that shows the note, task list, board or keys file at `path`. */
export const tabOf = (path: string) =>
  isTaskListPath(path) ? tasksOf(path) : isBoardPath(path) ? boardOf(path) : isKeysPath(path) ? keysOf(path) : path;
/** The file a tab shows: a note, a task list, a board or a keys file; null for a view. */
export const pathOf = (id: string) => (isNote(id) ? id : (listOf(id) ?? boardPathOf(id) ?? keysPathOf(id)));

/** The space a tab's note, list, board, keys file or collection is in; null in the personal space and for the views over all of them. */
export const spaceOfTab = (id: string) => spaceOf(pathOf(id) ?? collectionPathOf(id) ?? appPathOf(id) ?? '');

/**
 * What a folder holds, all the way down: its notes, task lists, boards, keys files and
 * collections; folders hold them and are not counted.
 */
export const countItems = (node: TreeNode): number =>
  node.kind !== 'folder' ? 1 : (node.children ?? []).reduce((sum, child) => sum + countItems(child), 0);

// The names of the spaces beside the personal one, by id, for the places paths are shown as words;
// and the personal space's own.
let spaceNames = new Map<string, string>();
let personalName = '';

/** Tells the interface what the spaces are called, so that a path shows its space by name. */
export function setSpaceNames(names: Map<string, string>, personal = '') {
  spaceNames = names;
  personalName = personal;
}

/** What a space is called, by its id; null is the personal space. */
export const spaceLabel = (space: string | null) => (space ? (spaceNames.get(space) ?? space) : personalName || t('settings.personal'));

/** A folder's name for the interface: a space's own name where the path is the space itself. */
export function folderLabel(folder: string): string {
  if (folder === '') return spaceLabel(null);
  const space = spaceOf(folder);
  if (space && localPath(folder) === '') return spaceNames.get(space) ?? basename(folder);
  return shownName(basename(folder));
}

/** A folder's path as a list of folders shows it: a space's own name in front of its path. */
export function shownPath(path: string): string {
  const space = spaceOf(path);
  if (!space) return shownName(path) || spaceLabel(null);
  const name = spaceNames.get(space) ?? space;
  const local = shownName(localPath(path));
  return local ? `${name}/${local}` : name;
}

/** Where a folder is, the whole way down to it: the space's name, then its folders: `Personal › Klinitra › Tasks`. */
export const placeWords = (folder: string) => [spaceLabel(spaceOf(folder)), ...localPath(folder).split('/').filter(Boolean).map(shownName)].join(' › ');

/** The folder a path is in, shown as words: the space's name, then the folders, apart. */
export function placeLabel(path: string): string {
  const space = spaceOf(path);
  const parts = dirname(localPath(path)).split('/').filter(Boolean).map(shownName);
  if (space) parts.unshift(spaceNames.get(space) ?? space);
  return parts.join(' / ');
}

/** The folders a path is in, inside its space, as words: `Scrawl / meetings`; empty at the top. */
export function trailOf(path: string): string {
  return dirname(localPath(path)).split('/').filter(Boolean).map(shownName).join(' / ');
}

/** The space and the folder something of another space is in, as the views over every space say it: `Acme · Sales`; null in the personal space. */
export function spaceWhere(path: string): string | null {
  const space = spaceOf(path);
  if (!space) return null;
  const folder = dirname(localPath(path));
  return [spaceNames.get(space) ?? space, ...(folder ? [shownName(basename(folder))] : [])].join(' · ');
}

/** A list or a board as it heads its group under No date in Tasks: its space and folders, `Acme › Sales`, and its name. */
export function placeHeading(path: string): { where: string; name: string } {
  const folders = dirname(localPath(path)).split('/').filter(Boolean).map(shownName);
  return { where: [spaceLabel(spaceOf(path)), ...folders].join(' › '), name: isTaskListPath(path) ? listName(path) : boardName(path) };
}

/** Where a task list is, under a row of Today, Upcoming or a filter: as its tab says, or `Acme · Sales` in another space. */
export const listWhere = (list: string) => spaceWhere(list) ?? listLabel(list);
/** Where a board is, under a card's row in those views. */
export const boardWhere = (board: string) => spaceWhere(board) ?? boardLabel(board);
/** A task list heading its group in those views: as its tab says, or `Tasks · Acme · Sales` in another space. */
export const listHeading = (list: string) => {
  const where = spaceWhere(list);
  return where ? `${listName(list)} · ${where}` : listLabel(list);
};
/** A board heading its group of cards in those views: `Deals · Acme · Sales` in another space. */
export const boardHeading = (board: string) => {
  const where = spaceWhere(board);
  return where ? `${boardName(board)} · ${where}` : boardLabel(board);
};

/** A collection heading its group in those views: `Companies · Acme · Sales` in another space. */
export const collectionHeading = (dir: string) => {
  const where = spaceWhere(dir);
  return where ? `${collectionName(dir)} · ${where}` : collectionLabel(dir);
};
/** Where a record is, on its row in those views: its space when another, else its collection. */
export const collectionWhere = (dir: string) => spaceWhere(dir) ?? collectionLabel(dir);

/**
 * The way to what a tab shows, said when the pointer rests on the tab: the space, then its
 * folders, `Acme › Sales`; `personal` names the personal space. Null for the views over all.
 */
export function pathTip(id: string, personal: string): string | null {
  const path = pathOf(id) ?? collectionPathOf(id) ?? appPathOf(id);
  if (path === null) return null;
  const space = spaceOf(path);
  const folders = path === WELCOME_NOTE ? [] : dirname(localPath(path)).split('/').filter(Boolean);
  return [space ? (spaceNames.get(space) ?? space) : personal, ...folders].join(' › ');
}

/** The folder a tab's note, task list or board is in; null for the views over all folders. */
export function folderOf(id: string): string | null {
  // The onboarding note is kept under `.scrawl`, but is at the personal space's top, where what is made beside it goes.
  if (id === WELCOME_NOTE) return '';
  const collection = collectionPathOf(id) ?? appPathOf(id);
  if (collection !== null) return dirname(collection);
  const path = pathOf(id);
  return path === null ? null : dirname(path);
}

/** A task list's name and, apart from it, the folder it is in. */
/** The folder something is in, as its label names it: a space's name at its top, none at the personal space's top. */
const folderNamed = (path: string) => (dirname(path) ? folderLabel(dirname(path)) : '');

export function listLabel(list: string): string {
  const folder = folderNamed(list);
  return folder ? t('tab.list', { list: listName(list), folder }) : listName(list);
}

/** A board's name and, apart from it, the folder it is in. */
export function boardLabel(board: string): string {
  const folder = folderNamed(board);
  return folder ? t('tab.board', { board: boardName(board), folder }) : boardName(board);
}

/** A keys file's name and, apart from it, the folder it is in. */
export function keysLabel(keys: string): string {
  const folder = folderNamed(keys);
  return folder ? t('tab.keys', { keys: keysName(keys), folder }) : keysName(keys);
}

/** A collection's name and, apart from it, the folder it is in. */
export function collectionLabel(dir: string): string {
  const folder = folderNamed(dir);
  return folder ? t('tab.collection', { collection: collectionName(dir), folder }) : collectionName(dir);
}

export function iconOf(id: string): IconName {
  if (id === CALENDAR) return 'calendar';
  if (id === TRASH) return 'trash';
  if (id === FILES) return 'clip';
  if (id === CHAT) return 'chat';
  if (id === QUICK) return 'quick';
  if (id === MENTIONS) return 'at';
  if (id === CALLS || id === CALL) return 'phone';
  if (id.startsWith(COLLECTION)) return 'collection';
  if (id.startsWith(APP)) return 'app';
  if (id.startsWith(FILTER)) return 'filter';
  if (id.startsWith(LABEL)) return 'tag';
  if (id.startsWith(KEYS)) return 'keys';
  return isNote(id) ? 'note' : id.startsWith(BOARD) ? 'board' : 'tasks';
}

export function labelOf(id: string, titles: Record<string, string>, filters: TaskFilter[] = []): string {
  const filter = filterOf(id);
  if (filter !== null) return filters.find((f) => f.id === filter)?.name ?? t('filter.title');
  if (id === UPCOMING) return t('side.scheduled');
  const label = labelOfTab(id);
  if (label !== null) {
    const { space, name } = splitLabel(label);
    return t('filters.inSpace', { label: name, space: spaceLabel(space) });
  }
  if (id === CALENDAR) return t('calendar.calendar');
  if (id === TRASH) return t('side.trash');
  if (id === FILES) return t('side.files');
  if (id === CHAT) return t('chat.title');
  if (id === QUICK) return t('quick.title');
  if (id === MENTIONS) return t('mentions.title');
  if (id === CALLS) return t('calls.title');
  if (id === CALL) return titles[CALL] ?? t('call.call');
  const list = listOf(id);
  if (list !== null) return listLabel(list);
  const board = boardPathOf(id);
  if (board !== null) return boardLabel(board);
  const keys = keysPathOf(id);
  if (keys !== null) return keysLabel(keys);
  const collection = collectionPathOf(id);
  if (collection !== null) return collectionLabel(collection);
  const app = appPathOf(id);
  if (app !== null) return shownName(basename(app));
  // A record opened as a note is not in the tree's titles; it is named after its file.
  return titles[id] ?? (isScratchNote(id) ? t('note.untitled') : shownName(basename(id).replace(/\.md$/, '')));
}

/** What something opened is called on a phone: its name alone, the folder it is in being said under it. */
export function nameOf(id: string, titles: Record<string, string>, filters: TaskFilter[] = []): string {
  const list = listOf(id);
  if (list !== null) return listName(list);
  const board = boardPathOf(id);
  if (board !== null) return boardName(board);
  const keys = keysPathOf(id);
  if (keys !== null) return keysName(keys);
  const collection = collectionPathOf(id);
  if (collection !== null) return collectionName(collection);
  return labelOf(id, titles, filters);
}

/** When something opened was last on screen, as Recent says it: now, minutes or hours today, a weekday this week, else a day. */
export function seenText(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return t('phone.now');
  if (minutes < 60) return t('phone.minutes', { count: minutes });
  const then = new Date(at);
  if (then.toDateString() === new Date(now).toDateString()) return t('phone.hours', { count: Math.floor(minutes / 60) });
  if (now - at < 6 * 86_400_000) return then.toLocaleDateString(locale(), { weekday: 'short' });
  return then.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });
}

/**
 * Where something dragged over a row of the sidebar or of Browse would go, by how far down the row
 * the pointer is, 0 to 1: before or after it, in a folder in order by hand; into it, a folder.
 * Under an open folder's row is what it holds, so nothing goes after it there.
 */
export function placeOver(at: number, byHand: boolean, folder: boolean, open = false): 'before' | 'after' | 'in' | null {
  if (!byHand) return folder ? 'in' : null;
  if (!folder) return at < 0.5 ? 'before' : 'after';
  return at < 0.25 ? 'before' : at > 0.75 && !open ? 'after' : 'in';
}
