import { t } from '@scrawlnotes/i18n';
import {
  type Carried,
  ServerError,
  canonical,
  cardPiece,
  dropFromTrash,
  PieceHomeGone,
  putBackCard,
  putBackTasks,
  readPiece,
  relinkTrash,
  type AppFile,
  type AppInput,
  type AppPlan,
  aboutName,
  AppProblems,
  findApp,
  installApp,
  planApp,
  readAppFile,
  menuFileOf,
  APP_FILE,
  join as joinPath,
  type MenuEdit,
  pieceName,
  writeAppMenu,
  undoApp,
  applyChanges,
  isInsideHref,
  movedBy,
  relinkPlan,
  relinkText,
  resolveHref,
  sectionPiece,
  serializePiece,
  taskPiece,
  TASK_LIST_EXT,
  trashPiece,
  addCard,
  addColumn,
  addComment,
  attachToCard,
  type Mention,
  parseSeen,
  type SeenMentions,
  seenPath,
  serializeSeen,
  withSeen,
  removeCardFile,
  renameCardFile,
  restoreCardFile,
  remindCard,
  remindTask,
  addPhase,
  addSection,
  addTask,
  ATTACHMENTS,
  type Actor,
  asksAnything,
  choosesAnything,
  type Board,
  BOARD_EXT,
  type BoardLook,
  type CardPatch,
  type CardPlace,
  closePhase,
  columnCards,
  firstColumn,
  type ColumnKind,
  createBoard,
  createFolder,
  createKeys,
  createCollection,
  computerFor,
  createLinkedCollection,
  dayIn,
  addRecord as addCollectionRecord,
  updateRecord as updateCollectionRecord,
  loadCollection,
  freshenLinks,
  moveCollection as moveCollectionDir,
  renameCollection as renameCollectionDir,
  renameInRules,
  retargetLinks,
  retargetBoardLinks,
  relinkTaskRecords,
  parseRecord,
  serializeRecord,
  renameChoices,
  rulesPath,
  type ChoiceRenames,
  type ImportPlan,
  serializeSchema,
  type Collection,
  type CollectionLook,
  type AppLook,
  type CollectionTemplate,
  type BoardLinks,
  type Schema,
  saveSchema,
  type NewRecord,
  type RecordPatch,
  type Record as CollectionRecord,
  createNote,
  createTaskList,
  deleteFromTrash,
  dirname,
  displayTitle,
  editComment,
  emptyTrash,
  INBOX_TASKS,
  isScratchNote,
  type Leftovers,
  listName,
  keepVersion,
  type KeysLook,
  type ListLook,
  type TasksLook,
  type CalendarLook,
  TASKS_OPENING,
  isOpening,
  type PlaceChoices,
  listVersions,
  loadFilters,
  loadFavorites,
  type Favorite,
  type CalendarChoice,
  loadCalendarChoice,
  NO_CHOICE,
  saveCalendarChoice,
  serializeCalendarChoice,
  CALENDARS_FILE,
  linesBlocks,
  linkedRecords,
  moveFavorites,
  relabelFavorites,
  saveFavorites,
  serializeFavorites,
  FAVORITES_FILE,
  starFavorite,
  clearPresetFilters,
  isFavorite,
  loadLabels,
  loadMe,
  colorLabel,
  relabelBoard,
  relabelKnown,
  relabelTasks,
  saveLabels,
  serializeLabels,
  LABELS_FILE,
  type SpaceLabel,
  withLabel,
  type OptionColor,
  fromSpace,
  isSpaceId,
  inSpace,
  fillMe,
  type ComputerAgent,
  loadAgents,
  loadPeople,
  MY_PICTURE,
  pictureFile,
  sha256,
  renameAgent,
  saveAgents,
  loadSpace,
  localPath,
  type Me,
  type Person,
  type PersonRef,
  refOf,
  samePerson,
  savePeople,
  serializePeople,
  PEOPLE_FILE,
  setActive,
  withPerson,
  MultiFs,
  newSpaceId,
  type Entry,
  prefixTree,
  loadNoteTitles,
  NoteTitles,
  readFolder,
  saveNoteTitles,
  rebaseBoard,
  rebaseCollection,
  rebaseSchema,
  rebaseTasks,
  type SpaceAt,
  type SpaceEntry,
  type SpaceSource,
  spaceOf,
  toSpace,
  withinSpace,
  type AskLine,
  askOf,
  type AskAnswers,
  type AskQuestion,
  type Plan,
  planAction,
  planSave,
  changesOf,
  type Change,
  linkedAs,
  planWords,
  recordWith,
  type RuleSpaceNow,
  RuleStop,
  savedWords,
  savesOf,
  type SaveOptions,
  type SaveRun,
  type SaveStop,
  writePlan,
  newRecordId,
  recordTitle,
  moveCard,
  moveUnder,
  parentOf,
  putUnder,
  rowsUnder,
  turnBack,
  turnIntoCards,
  moveColumn,
  movePhase,
  moveSection,
  moveTask,
  moveTaskToList,
  mergeFile,
  mergeKindOf,
  mergeText,
  conflictPath,
  type NewCard,
  type PhasePatch,
  relinkBoard,
  relinkBoardNote,
  relinkNote,
  loadWorkspace,
  isUnder,
  moveFolder,
  moveHistory,
  moveItem,
  copyToSpace,
  renameFolder,
  type NewTask,
  parseBoard,
  parseList,
  pruneHistory,
  readTrash,
  readCreated,
  readCarried,
  readOwnCarried,
  writeCarried,
  inOrderOf,
  markCreated,
  carryCreated,
  guessCreated,
  type FolderLook,
  type Beside,
  DEFAULT_LOOK,
  loadOrders,
  moveOrders,
  type NodeTimes,
  type Orders,
  placeNode,
  saveOrders,
  serializeOrders,
  ORDER_FILE,
  sortedNodes,
  isDefaultLook,
  readTrashed,
  type Trashed,
  readTree,
  removeCard,
  removeColumn,
  removeComment,
  removePhase,
  removeSection,
  removeTask,
  reopenTasks,
  descendants,
  renameColumn,
  renameSection,
  renameItem,
  reopenPhase,
  restoreAttachments,
  restoreFromTrash,
  saveAttachment,
  saveFile,
  saveFilters,
  serializeFilters,
  FILTERS_FILE,
  saveMe,
  ME_FILE,
  serializeMe,
  saveSpace,
  serializeSpace,
  SPACE_FILE,
  startMe,
  sectionTasks,
  saveWorkspace,
  serializeBoard,
  serializeList,
  setColumnKind,
  setColumnNotify,
  setDone,
  setPhasesOn,
  type Section,
  type Task,
  type SpaceInfo,
  type SyncReport,
  type TaskFilter,
  type TaskList,
  type TaskPlace,
  type TaskPatch,
  type Template,
  trashFolder,
  trashItem,
  trashWithFiles,
  trashUnlinked,
  type TrashItem,
  type TreeNode,
  updateCard,
  type Subtask,
  updateSubtask,
  setBoardFields,
  type Field,
  updatePhase,
  updateTask,
  type VaultFs,
  type Version,
  VERSION_EVERY_MS,
  type AttachedFile,
  dropFileFrom,
  dropFileFromBoard,
  dropFileFromTasks,
  fileUses,
  listFiles,
  relinkFile,
  relinkFileChanges,
  relinkFileIn,
  relinkFileInTrash,
  renameAttachment,
  readAway,
  type AwayFile,
  AwayFilesError,
  parseRecent,
  type Seen,
  seenMoved,
  seenNow,
  serializeRecent,
  WELCOME_NOTE,
  welcomeThere,
  addQuickNote,
  basename,
  dropQuickNote,
  isQuickNote,
  joinQuickNote,
  loadQuickOrder,
  pinQuickNote,
  orderQuickNotes,
  placeQuickNotes,
  quickNotePath,
  type QuickOrder,
  type QuickSort,
  saveQuickOrder,
  serializeQuickOrder,
  QUICK_NOTES_FILE,
  splitQuickNote,
  splitQuickTree,
  restrictingFirst,
  restrictWhenSent,
} from '@scrawlnotes/core';
import {
  addCopy,
  addCursorBelow,
  addTable,
  attachmentsIn,
  calloutActions,
  closeSearchPanel,
  type Copy,
  copyFollows,
  copyPosition,
  copyProgress,
  createEditor,
  pickFiles,
  createViewer,
  dropCopy,
  type EditorState,
  type EditorStats,
  type EditorView,
  type FormatState,
  formatState,
  indentLines,
  insertDivider,
  type ItemAbout,
  type ItemAction,
  linkAddress,
  type LinkTap,
  openSearchPanel,
  linkText,
  outsideHistory,
  type ScrawlEditor,
  type ScrollPlace,
  type ScrawlViewer,
  searchPanelOpen,
  selectNextOccurrence,
  selectSelectionMatches,
  redo,
  undo,
  linkAt,
  type LinkInfo,
  setLink,
  visibleText,
  copyText,
  showCopy,
  showFound,
  toggleBold,
  toggleCode,
  toggleCodeBlock,
  toggleHeading,
  toggleItalic,
  toggleLinePrefix,
  toggleList,
  toggleStrike,
  type TransactionSpec,
} from '@scrawlnotes/editor';
import { haptic } from './motion';
import { appPathOf, appTab, boardPathOf, CALENDAR, CALL, CALLS, CHAT, collectionPathOf, collectionTab, FILES, FILTERS, MENTIONS, NEW_FILTER, filterOf, filterTab, folderLabel, folderOf, isBoardPath, isKeysPath, isNote, isTaskListPath, keysPathOf, listOf, pathOf, QUICK, spaceOfTab, tabOf, TODAY, TRASH, UPCOMING } from './items';
import { JobQueue } from './jobs';
import { isMarkdownFile, openMarkdownFile } from './markdownFiles';
import { type OpeningMeasure, openingMeasure, seconds } from './opening';
import welcomeComputer from './welcome.md?raw';
import welcomePhone from './welcome.phone.md?raw';
import {
  addSpaceEntry,
  type AskOneDrive,
  chooseVaultFolder,
  moveSpaceEntry,
  defaultVaultFolder,
  newSpaceFolder,
  openSpaceVault,
  orderSpaceEntries,
  removeSpaceEntry,
  spaceEntries,
  fileUrl,
  isDesktop, isTauri,
  openFileOnDesktop,
  clipboardFilesOnDesktop,
  copyFileOnDesktop,
  copyPicture,
  openUrlOnDesktop,
  openVault,
  revealFileOnDesktop,
  useDefaultVaultFolder,
  vaultFolder,
  removedSpaces,
  markSpaceRemoved,
  inChosenFolder,
  keepLeftSpaces,
  leftSpaces,
  carriedSeen,
  setCarriedSeen,
} from './storage';
import { pictureSession } from './pictures';
import { accountToTake, emailToSettle, knownServers, lookForServerUpdates, nameToSettle, noteEmail, noteEmailChange, noteEmailTaken, noteName, onServersChanged, personIn, rememberServer, serverAccount, serverKey, tellTimeZones } from './servers';
import { keptConnection } from './sync';

const SAVE_DELAY_MS = 400;
// What was typed but not yet written when the page went away: a write started then may not finish.
const UNSAVED_KEY = 'scrawl.unsaved';
// Task lists, boards, keys files and settings changed but not yet written then, each with what its file held before (`Unwritten`).
const UNWRITTEN_KEY = 'scrawl.unwritten';

/** A task list's, a board's, a keys file's or a settings file's text not in its file yet, and the text it was changed from. */
interface Unwritten {
  text: string;
  base?: string;
}

/** Texts kept as a page goes away, by their paths. */
function keepTexts(key: string, texts: Map<string, unknown>) {
  if (!texts.size) return;
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(texts)));
  } catch {
    // No storage, or no room in it: the write started as the page goes is all there is.
  }
}

function keptTexts<T>(key: string): [string, T][] {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, T>);
  } catch {
    return [];
  }
}

function forgetTexts(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // No storage, nothing kept.
  }
}

/** Object URLs currently referenced by mounted media elements on screen, so LRU eviction never revokes them. */
function activeBlobUrls(): Set<string> {
  const shown = new Set<string>();
  if (typeof document === 'undefined') return shown;
  for (const el of document.querySelectorAll<HTMLElement>('img[src^="blob:"], video[src^="blob:"], audio[src^="blob:"], source[src^="blob:"], video[poster^="blob:"]')) {
    const src = el.getAttribute('src');
    if (src?.startsWith('blob:')) shown.add(src);
    const poster = el.getAttribute('poster');
    if (poster?.startsWith('blob:')) shown.add(poster);
  }
  return shown;
}

/** What a link inside a space points at, by its path in the app: an item of the tree, or an attached file. */
export interface LinkTarget {
  kind: TreeNode['kind'] | 'file';
  path: string;
}

/** The node at `path` in a tree, a folder found among the folders it is in. */
function findNode(nodes: TreeNode[], path: string): TreeNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.children && path.startsWith(`${node.path}/`)) return findNode(node.children, path);
  }
  return null;
}
/** What starts a list item, a task box, a quote or a heading, nested as deep as it goes. */
const LINE_MARKERS = /^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?|#{1,6}\s+)+/;

// Files read back from storage carry no type; the browser needs one to play or show them.
const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  flac: 'audio/flac',
  txt: 'text/plain',
};
const typeOf = (path: string) => TYPES[path.slice(path.lastIndexOf('.') + 1).toLowerCase()] ?? '';

/** The one change that turns `from` into `to`: what lies between their common start and end. */
function changeBetween(from: string, to: string) {
  let start = 0;
  while (start < from.length && start < to.length && from[start] === to[start]) start++;
  let end = 0;
  while (end < from.length - start && end < to.length - start && from[from.length - 1 - end] === to[to.length - 1 - end]) end++;
  return { from: start, to: from.length - end, insert: to.slice(start, to.length - end) };
}

// What the format bar does: formatting, and the commands that make more than one cursor.
const formatCommands = {
  bold: toggleBold,
  italic: toggleItalic,
  strike: toggleStrike,
  code: toggleCode,
  h1: toggleHeading(1),
  h2: toggleHeading(2),
  h3: toggleHeading(3),
  list: toggleList('bullet'),
  ordered: toggleList('ordered'),
  indent: indentLines(true),
  outdent: indentLines(false),
  quote: toggleLinePrefix('quote'),
  codeBlock: toggleCodeBlock,
  table: addTable,
  divider: insertDivider,
  nextMatch: selectNextOccurrence,
  allMatches: selectSelectionMatches,
  cursorBelow: addCursorBelow,
  undo,
  redo,
};
export type FormatAction = keyof typeof formatCommands;

export interface Snapshot {
  /** The shell is up: the spaces are open and last time's tabs are there; their items come as they are read. */
  ready: boolean;
  /** The spaces whose items are not all read yet as the app opens: `''` for the personal one, the others by id. */
  reading: ReadonlySet<string>;
  /** Desktop only: the folder the notes are in. */
  folder: string | null;
  /** Desktop only: the folder the notes go to unless another is chosen. */
  defaultFolder: string | null;
  /** Who the user is, from the personal space; null until the first start has asked. */
  me: Me | null;
  /** The personal space's tree, its quick notes left out. */
  tree: TreeNode[];
  /** The quick notes as the tree read them (design/quick-notes.md). */
  quick: TreeNode[];
  /** Their order by hand and the pinned ones, by file name. */
  quickOrder: QuickOrder;
  /** How they are put in order on this device. */
  quickSort: QuickSort;
  /** What each quick note says, by its path; read once Quick notes is shown. */
  quickTexts: Record<string, string>;
  /** Formatting at the cursor in the quick note's window; null while none is open. */
  quickFormat: FormatState | null;
  /** The spaces beside the personal one, in the sidebar's order, each with its tree. */
  spaces: SpaceView[];
  tabs: string[];
  active: string | null;
  /** What was on screen last on this device, the latest first, open or not: the start page's Recent. */
  recent: Seen[];
  /** Display name of every note, kept current while a note is being typed. */
  titles: Record<string, string>;
  /** Every task list, by the path of its file. */
  tasks: Record<string, Task[]>;
  /** The sections of every task list, by the path of its file. */
  sections: Record<string, Section[]>;
  /** Every board, by the path of its file. */
  boards: Record<string, Board>;
  /** How each board was last looked at on this device, by the path of its file. */
  boardLooks: Record<string, BoardLook>;
  /** What each task list is filtered by on this device, and the text it is searched for until the app closes, by the path of its file; one filtered by nothing is not here. */
  listLooks: Record<string, ListLook>;
  /** How Tasks is looked at on this device: whose work, what it is filtered by, the text searched for until the app closes, and whether No date is unfolded. */
  tasksLook: TasksLook;
  /** How Calendar is looked at, its own: whose work, its filter and what of the calendar is turned off. */
  calendarLook: CalendarLook;
  /** What each label's view is filtered by besides its label, the same way, by the label in its space. */
  labelLooks: Record<string, PlaceChoices>;
  /** How the items of a folder are put in order on this device, by its path; a space's top by its key, the personal one's by ''. */
  folderLooks: Record<string, FolderLook>;
  /** When each item of every space was made, as the app keeps it, by its path lowercased. */
  created: Record<string, number>;
  /** The text of every keys file, by its path. */
  keys: Record<string, string>;
  /** How each keys file was last looked at on this device, by its path. */
  keysLooks: Record<string, KeysLook>;
  /** Every collection, by the path of its folder: its schema and its records. */
  collections: Record<string, Collection>;
  /** How each collection's table was last looked at on this device, by its folder's path. */
  collectionLooks: Record<string, CollectionLook>;
  /** Where each app's tab is on this device, and whether its files are shown, by its folder's path (design/app-home.md 3, 5.3). */
  appLooks: Record<string, AppLook>;
  /** The saved filters, in the order they were made. */
  filters: TaskFilter[];
  /** What the person starred, in the order they put it (design/filters.md 5); what is gone is still here, not shown. */
  favorites: Favorite[];
  /** The order each folder's items were dragged into, the person's own, the same on every device (core/order.ts). */
  orders: Orders;
  /** Which of Outlook's calendars the person shows (design/outlook-calendar.md 4.4), the same on every device. */
  calendarChoice: CalendarChoice;
  /** Each space's labels as its `.scrawl/labels.json` keeps them, by the space's key: `''` for the personal one, the others by id. */
  labels: Record<string, SpaceLabel[]>;
  /** The mentions the person has seen in each shared space, as its `.scrawl/seen/<id>.json` keeps them, by the space's id (design/mentions.html). */
  seen: Record<string, SeenMentions>;
  /** The settings of the open space, its name among them. */
  space: SpaceInfo;
  /** What is in the trash, the latest deleted first. */
  trash: TrashItem[];
  /** How many attached files every space has, here or left in the cloud. */
  fileCount: number;
  /** The attached files coming from the cloud now, by their path: how many of their bytes came. */
  downloads: Record<string, { done: number; size: number }>;
  /** Counts the times a file came from the cloud: what lists the files reads them again. */
  fileVersion: number;
  saved: boolean;
  /** Cursor and formatting of the note on screen; null while a view is shown instead. */
  stats: EditorStats | null;
  /** When the note on screen was last written, as its file says; null while it is not known or a view is shown. */
  written: number | null;
  /** When the recording from the microphone started; null while nothing is recorded. */
  recording: { since: number } | null;
  /** Why the microphone could not be used, shown for a moment. */
  recordError: string | null;
  format: FormatState | null;
  source: boolean;
}

/** What a collection's rules did as records were saved: what they did elsewhere, said, with what undoes it; where they stopped. */
/** What the record form saves with a record (design/gym.md 4.1): the id a new one was shown with, and what its onChanges added as it was typed in, in the space's own paths. */
export interface FormSave {
  id?: string;
  drafted?: Change[];
}

export interface RuleEvent {
  done: string;
  undo?: () => Promise<void>;
  stops: StopNote[];
}

/** Where a collection's rule stopped on this device: which, on which record, when, on which line and why. */
export interface StopNote extends Omit<SaveStop, 'dir' | 'id'> {
  /** The record's title. */
  record: string;
  /** When, as an ISO time. */
  at: string;
}

/** The last stop of each collection's rules seen on this device, by its folder as the app has it; never synced. */
const STOPS = 'scrawl.ruleStops';

function readStops(): { [dir: string]: StopNote } {
  try {
    return JSON.parse(localStorage.getItem(STOPS) ?? '{}') as { [dir: string]: StopNote };
  } catch {
    return {};
  }
}

function writeStops(stops: { [dir: string]: StopNote }) {
  try {
    if (Object.keys(stops).length > 0) localStorage.setItem(STOPS, JSON.stringify(stops));
    else localStorage.removeItem(STOPS);
  } catch {
    // A browser that keeps nothing keeps no stop either.
  }
}

/** What a collection's button would do to a record, worked out on its space: the question before it, the toast after it. */
export interface ButtonRun {
  /** The collection, as the app has it. */
  dir: string;
  plan: Plan;
  ask: AskLine[];
  done: string;
}

/** An attached file as Files shows it: its path and the paths of what uses it as the app has them, in its space. */
export interface FileRow extends AttachedFile {
  space: string | null;
}

/** A space beside the personal one, as the interface shows it. */
export interface SpaceView {
  id: string;
  /** From its own `space.json`; the folder's name until it is named. */
  name: string;
  /** Desktop: the folder of its copy on disk. */
  folder: string | null;
  /** Where it lives in the cloud, which its sync follows. */
  source: SpaceSource | null;
  /** Everyone who has opened it, from its `.scrawl/people.json`. */
  people: Person[];
  /** Its folders and files, their paths carrying the space. */
  tree: TreeNode[];
}

/** The personal space's key among the spaces read as the app opens. */
const PERSONAL = '';
/** How many folders and files are read at once as the app opens: each is a call to the browser's storage. */
const READ_AT_ONCE = 8;
/** What is read first as the app opens: the tab on screen, each space's top, the folders looked at, ... */
const FIRST = { tab: 0, top: 1, wanted: 2, files: 3, list: 4, folder: 5, collection: 6, trash: 7 };
/** How often what was read is shown at most, as the app opens. */
const SHOW_MS = 100;

/** A space being read as the app opens. */
interface SpaceRead {
  key: string;
  space: string | null;
  fs: VaultFs;
  /** What the opening's log calls it. */
  name: string;
  /** Each folder read, by its path in the space, `''` for its top: what it holds. */
  folders: Map<string, TreeNode[]>;
  /** Its notes' titles kept on this device: a note that did not change is not read to be named. */
  titles: NoteTitles;
  /** Its jobs not done yet; none left, it is read. */
  left: number;
  started: number;
  notes: number;
  fromDisk: number;
  folderCount: number;
  lists: number;
  boards: number;
  collections: number;
  records: number;
}

/** The reading of every space as the app opens, until all of it is read. */
interface OpeningRead {
  run: number;
  queue: JobQueue;
  reads: Map<string, SpaceRead>;
  /** The task lists, boards, keys files and collections asked for, by path: none is read twice. */
  items: Set<string>;
  /** What the tree has, by path, for one the tab on screen asked for first and could not read. */
  seen: Map<string, TreeNode['kind']>;
  /** The spaces whose tree grew since it was last shown, and those read all through since. */
  changed: Set<string>;
  finished: Set<string>;
  /** The title of the note on screen, read before its folder is. */
  early: Record<string, string>;
  tasks: Record<string, Task[]>;
  sections: Record<string, Section[]>;
  boards: Record<string, Board>;
  keys: Record<string, string>;
  collections: Record<string, Collection>;
  /** Each space's trash, by its key. */
  trash: Map<string, TrashItem[]>;
  /** Something read waits to be shown. */
  dirty: boolean;
  timer: number;
  shownAt: number;
}

/** A space's tree as far as it is read: a folder not read yet is `reading`, with no children. */
function treeOfRead(read: SpaceRead): TreeNode[] {
  const build = (dir: string): TreeNode[] =>
    (read.folders.get(dir) ?? []).map((node) =>
      node.kind === 'folder' && read.folders.has(node.path) ? { name: node.name, path: node.path, kind: 'folder', ...(node.app && { app: true }), children: build(node.path) } : node,
    );
  return build('');
}

/** What a tab shows that is read as a file of its own: a task list, a board, a keys file or a collection, by its path. */
function itemOfTab(id: string): [TreeNode['kind'], string] | null {
  const list = listOf(id);
  if (list !== null) return ['tasks', list];
  const board = boardPathOf(id);
  if (board !== null) return ['board', board];
  const keys = keysPathOf(id);
  if (keys !== null) return ['keys', keys];
  const collection = collectionPathOf(id);
  return collection !== null ? ['collection', collection] : null;
}

/** How many of something, for the opening's log, which is not translated: `1 note`, `2 notes`. */
const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** What a tab is, for the opening's log: its kind, never its name. */
function tabKind(id: string): string {
  if (id === WELCOME_NOTE) return 'the welcome note';
  if (listOf(id) !== null) return 'a task list';
  if (boardPathOf(id) !== null) return 'a board';
  if (keysPathOf(id) !== null) return 'a keys file';
  if (collectionPathOf(id) !== null) return 'a collection';
  if (appPathOf(id) !== null) return 'an app';
  if (filterOf(id) !== null) return 'a filter';
  if (VIEWS.has(id)) return id === UPCOMING ? 'Tasks' : id === CALENDAR ? 'Calendar' : id === FILES ? 'Files' : id === CHAT ? 'Chat' : id === MENTIONS ? 'Mentions' : id === CALLS ? 'Calls' : id === CALL ? 'a call' : 'the trash';
  return isNote(id) ? 'a note' : 'a view';
}

function titlesOf(nodes: TreeNode[], out: Record<string, string> = {}): Record<string, string> {
  for (const node of nodes) {
    if (node.kind === 'note') out[node.path] = node.title ?? 'untitled';
    else titlesOf(node.children ?? [], out);
  }
  return out;
}

const RECENT = 'scrawl.recent';
/** The views over everything, and a call, which is gone once over: on screen, but not something opened, so not in Recent. */
/** When things were made, as the app keeps it, and a collection's files written, for the order they show in. */
export const nodeTimesOf = ({ created, collections }: Pick<Snapshot, 'created' | 'collections'>): NodeTimes => ({
  created: (node) => created[node.path.toLowerCase()],
  written: (node) => (node.kind === 'collection' ? collections[node.path]?.written : undefined),
});

const VIEWS = new Set([UPCOMING, CALENDAR, TRASH, FILES, CHAT, QUICK, MENTIONS, CALLS, CALL]);

/** The start page's Recent as this device kept it. */
function loadRecent(): Seen[] {
  try {
    // A call was kept here before: a device that had one drops it.
    return parseRecent(localStorage.getItem(RECENT)).filter((seen) => !VIEWS.has(seen.id));
  } catch {
    return [];
  }
}

function saveRecent(recent: Seen[]) {
  try {
    localStorage.setItem(RECENT, serializeRecent(recent));
  } catch {
    // Not kept; Recent starts again with what is opened next.
  }
}

/** Every link in every collection with the name and code its record has now, where that record is loaded. */
function freshenAll(collections: Record<string, Collection>): Record<string, Collection> {
  const byDir = new Map<string, Map<string, CollectionRecord>>();
  for (const [dir, collection] of Object.entries(collections)) {
    const map = new Map<string, CollectionRecord>();
    for (const record of collection.records) map.set(record.id, record);
    byDir.set(dir, map);
  }
  const lookup = (dir: string, id: string) => byDir.get(dir)?.get(id);
  const out: Record<string, Collection> = {};
  for (const [dir, collection] of Object.entries(collections)) {
    let records = collection.records;
    collection.records.forEach((record, i) => {
      const values = freshenLinks(record.values, collection.schema, lookup);
      if (values === record.values) return;
      if (records === collection.records) records = [...records];
      records[i] = { ...record, values };
    });
    out[dir] = records === collection.records ? collection : { ...collection, records };
  }
  return out;
}

/** A quick note open in its window: what it holds, and whether it was written yet. */
interface QuickOpen {
  /** Which opening of a window this is: a window closes its own. */
  id: number;
  path: string;
  title: string;
  editor: ScrawlEditor;
  /** Made in this window: there was no file when it opened. */
  fresh: boolean;
  /** Its file is written: it had something in it once. */
  made: boolean;
  pinned: boolean;
  onTitle: (title: string) => void;
}

/** What the quick note's window shows of the note it opened. */
export interface QuickOpened {
  id: number;
  path: string;
  title: string;
  pinned: boolean;
}

/**
 * The open vault and its editor: which notes are open, what is unsaved, and every action the
 * interface offers. React renders from `getSnapshot` and calls the methods.
 */
export class Session {
  private snapshot: Snapshot = {
    ready: false,
    reading: new Set(),
    folder: null,
    defaultFolder: null,
    me: null,
    tree: [],
    quick: [],
    quickOrder: { order: [], pinned: [] },
    quickSort: 'custom',
    quickTexts: {},
    quickFormat: null,
    spaces: [],
    tabs: [],
    active: null,
    recent: loadRecent(),
    titles: {},
    tasks: {},
    sections: {},
    boards: {},
    boardLooks: {},
    listLooks: {},
    tasksLook: { choices: TASKS_OPENING },
    calendarLook: { choices: TASKS_OPENING, hidden: [] },
    labelLooks: {},
    folderLooks: {},
    created: {},
    keys: {},
    keysLooks: {},
    collections: {},
    collectionLooks: {},
    appLooks: {},
    filters: [],
    favorites: [],
    orders: {},
    calendarChoice: NO_CHOICE,
    labels: {},
    seen: {},
    space: {},
    trash: [],
    fileCount: 0,
    downloads: {},
    fileVersion: 0,
    saved: true,
    stats: null,
    written: null,
    format: null,
    source: false,
    recording: null,
    recordError: null,
  };
  private readonly listeners = new Set<() => void>();
  /** The personal space's files. */
  private personal!: VaultFs;
  /**
   * The files of every space as one; a path says which. A file is read and written by its path
   * here. Whatever works on a space's files as a whole, or writes paths into a file, goes through
   * `at` and works in that space's own files and paths (see `spaces.ts` in core).
   */
  private fs!: MultiFs;
  /** The other spaces as opened: their files and what the device knows of them. */
  private opened = new Map<string, { entry: SpaceEntry; fs: VaultFs; name: string }>();
  private editor: ScrawlEditor | null = null;
  /** Editing state of each open note that is not on screen, undo history included. */
  private readonly states = new Map<string, EditorState>();
  private readonly pending = new Map<string, string>();
  /** Attached files the note on screen stopped linking to, to go to the trash once it is saved. */
  private readonly unlinked = new Set<string>();
  /** Shows the menu of a right click in a note; the interface sets it, to draw it like its other menus. */
  showMenu: ((at: { x: number; y: number }, items: ItemAction[], about?: ItemAbout) => void) | null = null;
  /** Asks an attached file another name, from its bar or its menu in the editor `view`; the interface sets it, for its Rename window. */
  askFileName: ((path: string, view: EditorView) => void) | null = null;
  /** Says something for a moment in the status bar, from the window. */
  say: ((text: string) => void) | null = null;
  /**
   * Opens a quick note in its window, with the words found at `spans` of its file marked; the
   * interface sets it where it has the window. Without it a quick note opens as a note does.
   */
  showQuick: ((path: string, spans?: [number, number][]) => void) | null = null;
  /** On a phone, told as what is open is about to give its place to another, while it still shows. */
  leaving: (() => void) | null = null;
  /** Says what a collection's rules did as records were saved, or where they stopped; the interface sets it, for its toast. */
  ruled: ((event: RuleEvent) => void) | null = null;
  /** A link tapped in a note on a touch screen; the interface sets it, to show what can be done with it. */
  linkTap: ((link: LinkTap) => void) | null = null;
  /**
   * Something made or moved into `folder`, by its path or a filter's tab; the interface sets it, to
   * open the folder to it. A folder moved or renamed comes with where it was, `from`, so that what
   * was open in it stays open where it is now.
   */
  placed: ((folder: string, item: string, from?: string) => void) | null = null;
  /**
   * A phone: a tap on an image opens it, holding one opens its menu, and a tap on a link asks what
   * to do with it; none of them brings up the keyboard.
   */
  touch = false;
  /**
   * Whether a note opened takes the typing cursor. On a phone it does not: a note is opened to be
   * read as often as to be written in, and a tap in it brings the keyboard when it is wanted.
   */
  focusOnOpen = true;
  /**
   * Whether closing the tab on screen shows its neighbor. On a phone it does not: there is no tab
   * bar to fall back on, and what was open before is a page away.
   */
  neighborOnClose = true;
  /** This device's name, which a conflict copy made here carries; sync tells it. */
  deviceName = '';
  /** This device's id, once it is known: the times it writes of what is made go in its own file. */
  deviceId = '';
  /** Whether a change of the servers listed writes what is carried. */
  private serversHeard = false;
  /** The text of each open note as it was last read from or written to the vault. */
  private readonly disk = new Map<string, string>();
  /** What each task list, board and keys file held when it was last read or written here, to tell what changed there since. */
  private readonly records = new Map<string, string>();
  /**
   * How many times each task list, board and keys file was changed here: what was read before a
   * change does not take the place of what it changed.
   */
  private readonly edits = new Map<string, number>();
  /** Of those changes, how many are in the file: one with fewer than `edits` is not written yet. */
  private readonly editsWritten = new Map<string, number>();
  /** Settings files (`.scrawl/…`) changed here and not written yet, by their paths in the app. */
  private readonly settings = new Map<string, Unwritten>();
  /** Keys files changed here and not written yet; like notes, they are written a moment after the last change. */
  private readonly keysPending = new Set<string>();
  private keysTimer = 0;
  /** When a version of each note was last kept in this session. */
  private readonly versionedAt = new Map<string, number>();
  /** Set while a change made outside the app is being put into the editor. */
  private external = false;
  // Attached files are known by their path in the app, their space in front: two spaces may
  // each have an `_attachments/` file of the same name.
  /** Maximum cached object URLs in browser mode before oldest entries are evicted and revoked. */
  private static readonly MAX_MEDIA_URLS = 120;

  /** Browser only: addresses of attached images read so far, by their path. */
  private readonly images = new Map<string, Promise<string>>();
  /** Browser only: resolved object URLs for `images`, kept in LRU order for synchronous eviction checks. */
  private readonly imageUrls = new Map<string, string>();
  /** The size of each attached file, by its path. */
  private readonly sizes = new Map<string, number>();
  /** Addresses of attached files the browser was asked to play or show, by their path. */
  private readonly media = new Map<string, string>();
  private recorder: MediaRecorder | null = null;
  /** How many files are being copied into notes. */
  private copying = 0;
  private timer = 0;
  /** Task files are written one after another, so an older list never lands on top of a newer one. */
  private taskWrites: Promise<void> = Promise.resolve();
  /** Identifies the current start; a start that was disposed while loading must not finish. */
  private run = 0;
  /** The space being added, for the next to wait for. */
  private adding: Promise<unknown> = Promise.resolve();
  private parent: HTMLElement | null = null;
  /** A tab asked for before the app was open, as Chat by a notification: the first on screen once it is. */
  private askedFirst: string | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = () => this.snapshot;

  private set(patch: Partial<Snapshot>) {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof Snapshot)[]) {
      if (!Object.is(this.snapshot[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  async start(parent: HTMLElement) {
    const run = ++this.run;
    // The first start of the page writes how it went to the device's log: each space read, the
    // first tab, and the whole.
    const measure = openingMeasure(() => run === this.run);
    this.parent = parent;
    // Faces read people's pictures from the session that runs: the person's own, and the spaces'.
    pictureSession(this);
    this.personal = await openVault();
    await this.openSpaces();
    await this.writeUnsaved();
    // The servers hear the person's time zone, for an agent's "today" there; nothing waits for them.
    tellTimeZones();
    // The servers the person owns or runs say whether a newer version of them is out.
    lookForServerUpdates();
    const workspace = await loadWorkspace(this.personal);
    // The onboarding note opens each time until it is closed on this device, for those who had
    // the app before it too, with this version's text. It is kept under `.scrawl`, where the folder
    // stays the user's own.
    this.welcomeClosed = workspace.welcomeClosed === true;
    if (!this.welcomeClosed) await this.personal.writeText(WELCOME_NOTE, this.welcomeText());
    const [welcomeHere, favorites, orders, calendarChoice, quickOrder, space, me, people, labels] = await Promise.all([
      welcomeThere(this.personal),
      loadFavorites(this.personal),
      loadOrders(this.personal),
      loadCalendarChoice(this.personal),
      loadQuickOrder(this.personal),
      loadSpace(this.personal),
      startMe(this.personal, this.snapshot.me),
      Promise.all([...this.opened.values()].map((each) => loadPeople(each.fs))),
      this.readLabels(() => true),
    ]);
    // The ready filters given before are taken away once (design/tasks.md 8.3); with a sync connection kept, after its first turn has brought the file.
    const starredFilter = (id: string) => isFavorite(favorites, { filter: id });
    const [filters, seen] = await Promise.all([
      (keptConnection() === null && (await clearPresetFilters(this.personal, starredFilter).catch(() => null))) || loadFilters(this.personal),
      this.readSeen(() => true, me?.id),
    ]);
    if (run !== this.run) return;

    this.editor = createEditor({
      parent,
      // The note on screen is where its files are; the desktop web view does not open new
      // windows, so links go to the default browser.
      ...this.filesOf(() => this.onScreen),
      addFiles: (files, at) => this.addFiles(files, at),
      // Files copied in Explorer reach a page only through the desktop app, which reads them from the clipboard.
      pastedFiles: isDesktop ? clipboardFilesOnDesktop : undefined,
      onEmptyPaste: () => this.say?.(t('editor.pasteNothing')),
      onStats: (stats) => {
        // The editor reports as soon as it exists, before any note is in it.
        const { active } = this.snapshot;
        if (!active || !isNote(active)) return;
        const nextFormat = this.editor ? formatState(this.editor.view.state) : null;
        const prevFormat = this.snapshot.format;
        const sameFormat =
          prevFormat === nextFormat ||
          (prevFormat !== null &&
            nextFormat !== null &&
            prevFormat.bold === nextFormat.bold &&
            prevFormat.italic === nextFormat.italic &&
            prevFormat.strike === nextFormat.strike &&
            prevFormat.code === nextFormat.code &&
            prevFormat.link === nextFormat.link &&
            prevFormat.heading === nextFormat.heading &&
            prevFormat.list === nextFormat.list &&
            prevFormat.ordered === nextFormat.ordered &&
            prevFormat.quote === nextFormat.quote &&
            prevFormat.callout === nextFormat.callout &&
            prevFormat.codeBlock === nextFormat.codeBlock);
        // On touch devices the status bar is hidden; never re-render App/Phone on every cursor/keystroke col change.
        if (this.touch) {
          if (!sameFormat) this.set({ format: nextFormat });
          return;
        }
        const prevStats = this.snapshot.stats;
        const sameStats =
          prevStats !== null &&
          prevStats.line === stats.line &&
          prevStats.col === stats.col &&
          prevStats.chars === stats.chars &&
          prevStats.words === stats.words &&
          prevStats.selectedChars === stats.selectedChars &&
          prevStats.selectedWords === stats.selectedWords &&
          prevStats.selectedLines === stats.selectedLines &&
          prevStats.cursors === stats.cursors;
        if (sameStats && sameFormat) return;
        this.set({
          ...(sameStats ? {} : { stats }),
          ...(sameFormat ? {} : { format: nextFormat }),
        });
      },
      onChange: (doc) => this.changed(doc),
      showMenu: (at, items, about) => this.showMenu?.(at, items, about),
      touch: this.touch,
      onLinkTap: this.touch ? (link) => this.tapped(this.onScreen, link) : undefined,
      placeholder: this.touch ? () => this.emptyNote() : undefined,
      onAttachments: (removed, added) => this.attachmentsChanged(this.onScreen, removed, added),
      record: () => void this.startRecording(),
    });
    // A note's text, named for a screen reader, which otherwise hears a box with no name.
    this.editor.view.contentDOM.setAttribute('aria-label', t('create.note'));
    window.addEventListener('pagehide', this.goingAway);
    document.addEventListener('visibilitychange', this.hidden);

    // The shell comes now, with last time's tabs: a space's are checked once it is read, as each
    // space's items come as they are read (`readOpening`). Those of a space no longer on this
    // device, a filter gone, Today, Filters & Labels or a new filter (views no more), or the onboarding note not there, go now.
    let tabs = workspace.tabs.filter((id) => {
      if (id === TODAY || id === FILTERS || id === NEW_FILTER || id === CALL) return false;
      const where = spaceOfTab(id);
      if (where && !this.opened.has(where)) return false;
      const filter = filterOf(id);
      if (filter !== null) return filters.some((f) => f.id === filter);
      return id !== WELCOME_NOTE || welcomeHere;
    });
    // A phone opens on Browse with nothing over it: what was on screen last time is in Recent.
    let active = this.touch ? null : workspace.active;
    // Not closed yet: its tab is the first, and on screen when it was not open already.
    if (!this.welcomeClosed && welcomeHere && !tabs.includes(WELCOME_NOTE)) {
      tabs = [WELCOME_NOTE, ...tabs];
      active = WELCOME_NOTE;
    }
    const asked = this.askedFirst;
    this.askedFirst = null;
    if (asked) {
      if (!tabs.includes(asked)) tabs = [...tabs, asked];
      active = asked;
    }
    const spaces = [...this.opened].map(
      ([id, each], index): SpaceView => ({ id, name: each.name, folder: each.entry.folder ?? null, source: each.entry.source ?? null, people: people[index]!, tree: [] }),
    );
    this.set({
      ready: true,
      reading: new Set([PERSONAL, ...this.opened.keys()]),
      folder: vaultFolder(),
      defaultFolder: defaultVaultFolder(),
      me,
      tree: [],
      quick: [],
      quickOrder,
      quickSort: workspace.quickSort ?? 'custom',
      quickTexts: {},
      spaces,
      titles: {},
      tabs,
      tasks: {},
      sections: {},
      boards: {},
      boardLooks: workspace.boards,
      listLooks: workspace.lists ?? {},
      tasksLook: workspace.tasks ?? { choices: TASKS_OPENING },
      calendarLook: workspace.calendar ?? { choices: TASKS_OPENING, hidden: [] },
      labelLooks: workspace.labelLooks ?? {},
      folderLooks: workspace.folders ?? {},
      keys: {},
      keysLooks: workspace.keys,
      collections: {},
      collectionLooks: workspace.collections,
      appLooks: workspace.apps ?? {},
      filters,
      favorites,
      orders,
      calendarChoice,
      labels,
      seen,
      space,
      trash: [],
    });
    // With no tabs from last time nothing is opened: the start page shows.
    const first = active && tabs.includes(active) ? active : this.touch ? undefined : tabs[0];
    const reading = this.readOpening(run, measure, first ?? null);
    if (first) await this.openFirst(first, measure);
    await reading;
    if (run !== this.run) return;
    measure.finish();
    // Versions past their keeping time go, also those of notes deleted long ago.
    for (const [, fs] of this.fs.all()) void pruneHistory(fs).catch(() => undefined);
    void this.recountFiles();
    void this.readCreatedTimes();
    // What another device carried through the personal space while this one was closed; then what this one carries.
    void this.takeCarried().then(() => this.carry());
    // Closed while they were coming back after a sign-in, the rest come now.
    for (const server of knownServers()) void this.bringBackSpaces(server.url);
    if (!this.serversHeard) {
      this.serversHeard = true;
      onServersChanged(() => void this.carry());
    }
    // A device whose person was made again after it signed in, its key kept, takes the account's id
    // without a sign-in (design/one-person.md 3).
    const account = accountToTake(this.snapshot.me);
    if (account) this.takeAccount(account);
    this.meetSpaces();
    // A name or a picture changed while a server was out of reach, or on another device, is settled now.
    this.tellServers();
  }

  /**
   * Opens last time's tab on screen as the app opens, before its space is read: a note is read
   * from its file at once. One whose file is gone closes, and the next one opens.
   */
  private async openFirst(first: string, measure: OpeningMeasure) {
    let id: string | undefined = first;
    const start = performance.now();
    const { active } = this.snapshot;
    while (id) {
      try {
        await this.open(id);
        break;
      } catch {
        const tabs = this.snapshot.tabs.filter((tab) => tab !== id);
        this.set({ tabs });
        // Something the person opened meanwhile stays on screen.
        id = this.snapshot.active === active ? tabs[0] : undefined;
      }
    }
    if (!id) return;
    // Its title, before its folder is read.
    const text = isNote(id) ? this.disk.get(id) : undefined;
    if (text !== undefined && this.opening) {
      this.opening.early[id] = displayTitle(id, text);
      this.set({ titles: { ...this.snapshot.titles, [id]: this.opening.early[id]! } });
    }
    measure.step('First tab', performance.now() - start, `First tab at ${seconds(performance.now())}: ${tabKind(id)}`);
  }

  /** Folders looked at, by their paths in the app: while the app opens they are read before the others, and the folders they are in. */
  want(paths: string[]) {
    for (const path of paths) {
      this.wanted.add(path);
      const space = spaceOf(path);
      const parts = localPath(path).split('/').filter(Boolean);
      parts.forEach((_, index) => this.opening?.queue.hurry(`folder:${inSpace(space, parts.slice(0, index + 1).join('/'))}`, FIRST.wanted));
    }
  }

  /** The folders looked at, read first as the app opens. */
  private readonly wanted = new Set<string>();
  /** The spaces being read as the app opens; null once all of them are. */
  private opening: OpeningRead | null = null;
  /** The tree was to be read again while the app opened: it is, once the opening's reading is done. */
  private refreshLater = false;

  /**
   * Reads every space as the app opens, in one queue, a few files at a time, the spaces side by
   * side (design/opening.md, section 5): the tab on screen's file first, then each space's top,
   * the folders looked at, the task lists, boards and keys files, the other folders shallow first,
   * the collections, and each space's trash. What is read is shown as it comes, at most every
   * 100 ms; a space read all through is no longer `reading`, its tabs whose file is gone close,
   * and its sync can begin.
   */
  private async readOpening(run: number, measure: OpeningMeasure, tab: string | null) {
    const o: OpeningRead = {
      run,
      queue: new JobQueue(READ_AT_ONCE),
      reads: new Map(),
      items: new Set(),
      seen: new Map(),
      changed: new Set(),
      finished: new Set(),
      early: {},
      tasks: {},
      sections: {},
      boards: {},
      keys: {},
      collections: {},
      trash: new Map(),
      dirty: false,
      timer: 0,
      shownAt: 0,
    };
    this.opening = o;
    const started = performance.now();
    const counts = { left: 0, started, notes: 0, fromDisk: 0, folderCount: 0, lists: 0, boards: 0, collections: 0, records: 0 };
    o.reads.set(PERSONAL, { key: PERSONAL, space: null, fs: this.personal, name: 'Personal', folders: new Map(), titles: new NoteTitles(), ...counts });
    for (const [id, each] of this.opened) o.reads.set(id, { key: id, space: id, fs: each.fs, name: each.name, folders: new Map(), titles: new NoteTitles(), ...counts });

    /** Adds a job of a space; once none of its jobs is left, the space is read. */
    const add = (read: SpaceRead, key: string, priority: number, job: () => Promise<void>) => {
      read.left++;
      o.queue.add(key, priority, async () => {
        try {
          if (run === this.run) await job();
        } finally {
          read.left--;
          if (read.left === 0) this.spaceRead(o, read, measure);
        }
      });
    };

    /** A task list, a board, a keys file or a collection, read once; the tab on screen's before the tree has it, and again from the tree if that could not be read. */
    const item = (read: SpaceRead, kind: TreeNode['kind'], path: string, asked = false) => {
      if (kind === 'note' || kind === 'folder') return;
      if (!asked) o.seen.set(path, kind);
      if (o.items.has(path)) return;
      o.items.add(path);
      add(read, `item:${path}`, asked ? FIRST.tab : kind === 'collection' ? FIRST.collection : FIRST.list, async () => {
        if (!(await this.readItem(o, kind, path, asked))) {
          o.items.delete(path);
          const known = o.seen.get(path);
          if (asked && known) item(read, known, path);
          return;
        }
        if (kind === 'tasks') read.lists++;
        else if (kind === 'board') read.boards++;
        else if (kind === 'collection') {
          read.collections++;
          read.records += o.collections[path]?.records.length ?? 0;
        }
        this.soonShown(o);
      });
    };

    /** A folder's items, from its entries, listed here unless its parent had to list them; the folders in it come next, those looked at first. */
    const fill = async (read: SpaceRead, dir: string, listed: Entry[] | undefined, depth: number) => {
      const { nodes, folders, read: fromDisk } = await readFolder(read.fs, dir, listed ?? (await read.fs.list(dir)), read.titles);
      read.folders.set(dir, nodes);
      read.notes += nodes.filter((node) => node.kind === 'note').length;
      read.fromDisk += fromDisk;
      read.folderCount += folders.length;
      o.changed.add(read.key);
      this.soonShown(o);
      for (const folder of folders) {
        const path = inSpace(read.space, folder.path);
        add(read, `folder:${path}`, this.wanted.has(path) ? FIRST.wanted : FIRST.folder + (depth + 1) / 100, () => fill(read, folder.path, folder.listed, depth + 1));
      }
      for (const node of nodes) item(read, node.kind, inSpace(read.space, node.path));
    };

    const asked = tab ? itemOfTab(tab) : null;
    const askedRead = tab ? o.reads.get(spaceOfTab(tab) ?? PERSONAL) : undefined;
    if (asked && askedRead) item(askedRead, asked[0], asked[1], true);
    for (const read of o.reads.values()) {
      add(read, `top:${read.key}`, FIRST.top, async () => {
        read.titles = await loadNoteTitles(read.fs);
        await fill(read, '', undefined, 0);
        // The browser vault starts with Inbox. A folder on disk is the user's own; nothing is put there unasked.
        if (read.space !== null || isDesktop || read.folders.get('')!.length > 0) return;
        await createTaskList(this.personal, '', listName(INBOX_TASKS));
        await fill(read, '', undefined, 0);
      });
      add(read, `files:${read.key}`, FIRST.files, async () => {
        for (const entry of await read.fs.list(ATTACHMENTS).catch(() => [])) {
          // A copy that was cut off when the app closed leaves its hidden part behind.
          if (entry.name.startsWith('.') && entry.name.endsWith('.part')) {
            await read.fs.remove(entry.path).catch(() => undefined);
            continue;
          }
          // Nothing is read here: images are read when a note shows them, other files when they are opened.
          if (entry.size !== undefined) this.sizes.set(inSpace(read.space, entry.path), entry.size);
        }
      });
      add(read, `trash:${read.key}`, FIRST.trash, async () => {
        const items = await readTrash(read.fs).catch(() => []);
        o.trash.set(read.key, items.map((each) => ({ ...each, path: inSpace(read.space, each.path), from: inSpace(read.space, each.from) })));
        this.soonShown(o);
      });
    }
    // Inbox is the personal space's list even when its file is not there yet, as the sidebar shows it.
    item(o.reads.get(PERSONAL)!, 'tasks', INBOX_TASKS);

    await o.queue.idle();
    if (run !== this.run || this.opening !== o) return;
    this.showOpening(o);
    this.opening = null;
    // How things are looked at is kept only for those still there.
    const { tasks, boards, keys, collections, boardLooks, listLooks, keysLooks, collectionLooks } = this.snapshot;
    const there = <T>(looks: Record<string, T>, items: Record<string, unknown>) => Object.fromEntries(Object.entries(looks).filter(([path]) => path in items));
    this.set({
      reading: new Set(),
      boardLooks: there(boardLooks, boards),
      listLooks: there(listLooks, tasks),
      keysLooks: there(keysLooks, keys),
      collectionLooks: there(collectionLooks, collections),
    });
    if (this.refreshLater) {
      this.refreshLater = false;
      void this.refreshTree();
    }
  }

  /**
   * Reads a task list, a board, a keys file or a collection as the app opens, keeping its text to
   * tell later whether it changed there. One that cannot be read now, as it is being written, is
   * shown empty, as it was when the app opened all at once; one only asked for by the tab on
   * screen, which may be gone, is left until the tree has it. False when nothing was read.
   */
  private async readItem(o: OpeningRead, kind: TreeNode['kind'], path: string, asked: boolean): Promise<boolean> {
    if (kind === 'collection') {
      // A collection that cannot be read (its schema file gone meanwhile) is left out, not shown broken.
      const loaded = await this.loadCollectionAt(path).catch(() => null);
      if (loaded) o.collections[path] = loaded;
      return loaded !== null;
    }
    const text = await this.fs.readText(path).catch(() => null);
    if (text === null && asked) return false;
    if (text !== null) this.records.set(path, text);
    if (kind === 'tasks') {
      const list = this.parseListAt(path, text ?? '');
      o.tasks[path] = list.tasks;
      o.sections[path] = list.sections;
    } else if (kind === 'board') o.boards[path] = this.parseBoardAt(path, text ?? '');
    else o.keys[path] = text ?? '';
    return true;
  }

  /** A space is read all through: its line in the opening's log, and it is shown so. */
  private spaceRead(o: OpeningRead, read: SpaceRead, measure: OpeningMeasure) {
    if (o !== this.opening) return;
    o.finished.add(read.key);
    void saveNoteTitles(read.fs, read.titles);
    const took = performance.now() - read.started;
    measure.step(
      read.name,
      took,
      `${read.name} read in ${seconds(took)}: ${many(read.notes, 'note')}, ${read.fromDisk} read from disk; ${many(read.folderCount, 'folder')}, ` +
        `${many(read.lists, 'task list')}, ${many(read.boards, 'board')}, ${many(read.collections, 'collection')}, ${many(read.records, 'record')}`,
    );
    this.showOpening(o);
  }

  /** Shows what was read soon: at once when nothing was shown for a while, otherwise with what comes meanwhile. */
  private soonShown(o: OpeningRead) {
    o.dirty = true;
    if (o.timer) return;
    o.timer = window.setTimeout(() => this.showOpening(o), Math.max(0, SHOW_MS - (performance.now() - o.shownAt)));
  }

  /**
   * Shows what was read as the app opens: the trees as far as they are read, the lists, boards,
   * keys files and collections read, the trash. One changed here meanwhile is shown as it is: what
   * was written then was merged with its file. A space read all through is no longer `reading`.
   */
  private showOpening(o: OpeningRead) {
    if (o !== this.opening) return;
    window.clearTimeout(o.timer);
    o.timer = 0;
    o.shownAt = performance.now();
    if (!o.dirty && o.finished.size === 0) return;
    o.dirty = false;
    const now = this.snapshot;
    const patch: Partial<Snapshot> = {};
    if (o.changed.has(PERSONAL)) {
      const { tree, notes } = splitQuickTree(treeOfRead(o.reads.get(PERSONAL)!));
      patch.tree = tree;
      patch.quick = notes;
    }
    if ([...o.changed].some((key) => key !== PERSONAL)) {
      patch.spaces = now.spaces.map((view) => (o.changed.has(view.id) && o.reads.has(view.id) ? { ...view, tree: prefixTree(treeOfRead(o.reads.get(view.id)!), view.id) } : view));
    }
    if (patch.tree || patch.spaces) {
      const everything = [...(patch.tree ?? now.tree), ...(patch.quick ?? now.quick), ...(patch.spaces ?? now.spaces).flatMap((view) => view.tree)];
      // A note being typed keeps the title it has now.
      const typed = Object.fromEntries([...this.pending.keys()].filter((path) => path in now.titles).map((path) => [path, now.titles[path]!]));
      patch.titles = { ...o.early, ...titlesOf(everything), ...typed };
    }
    o.changed.clear();
    const fresh = <T>(read: Record<string, T>, shown: Record<string, unknown>) => Object.fromEntries(Object.entries(read).filter(([path]) => !(path in shown)));
    if (Object.keys(o.tasks).length > 0) {
      patch.tasks = { ...now.tasks, ...fresh(o.tasks, now.tasks) };
      patch.sections = { ...now.sections, ...fresh(o.sections, now.tasks) };
    }
    if (Object.keys(o.boards).length > 0) patch.boards = { ...now.boards, ...fresh(o.boards, now.boards) };
    if (Object.keys(o.keys).length > 0) patch.keys = { ...now.keys, ...fresh(o.keys, now.keys) };
    if (Object.keys(o.collections).length > 0) patch.collections = freshenAll({ ...now.collections, ...fresh(o.collections, now.collections) });
    o.tasks = {};
    o.sections = {};
    o.boards = {};
    o.keys = {};
    o.collections = {};
    if (o.trash.size > 0) patch.trash = [...o.trash.values()].flat().sort((a, b) => b.deleted.localeCompare(a.deleted));
    const finished = [...o.finished];
    o.finished.clear();
    if (finished.length > 0) patch.reading = new Set([...now.reading].filter((key) => !finished.includes(key)));
    this.set(patch);
    if (patch.quick) void this.readQuickTexts();
    for (const key of finished) void this.closeGoneTabs(key);
  }

  /** Once a space is read, its tabs whose file is gone close, as they did when the app opened all at once. */
  private async closeGoneTabs(key: string) {
    for (const id of this.snapshot.tabs) if ((spaceOfTab(id) ?? PERSONAL) === key && !this.tabThere(id)) await this.detach(id);
  }

  /** Whether what a tab shows is there, as its space was read. */
  private tabThere(id: string): boolean {
    const { tasks, boards, keys, collections, titles, filters } = this.snapshot;
    // The onboarding note is not in the tree; it was looked for as the app opened.
    if (id === WELCOME_NOTE) return true;
    const filter = filterOf(id);
    if (filter !== null) return filters.some((f) => f.id === filter);
    const app = appPathOf(id);
    if (app !== null) return this.nodeAt(app)?.app === true;
    const item = itemOfTab(id);
    if (item) {
      const [kind, path] = item;
      return path in (kind === 'tasks' ? tasks : kind === 'board' ? boards : kind === 'keys' ? keys : collections);
    }
    return id in titles || !isNote(id);
  }

  /**
   * The user's row among the people of every space beside the personal one: written as a space is
   * opened, when the row says something else than the profile, or was not seen today. Opening
   * it again the same day writes nothing. The personal space has no people: it is only you.
   */
  private meetSpaces() {
    const me = this.snapshot.me;
    if (!me) return;
    this.taskWrites = this.taskWrites
      .then(async () => {
        const met = new Map<string, Person[]>();
        for (const [id, space] of this.opened) {
          try {
            const who = personIn(space.entry, me);
            const people = await loadPeople(space.fs);
            if (samePerson(people, who)) continue;
            // The picture goes with the row: written beside it when it changed, taken away with it.
            const was = people.find((person) => person.id === who.id)?.picture;
            if (who.picture && who.picture !== was) await space.fs.writeBlob(pictureFile(who.id), await this.personal.readBlob(MY_PICTURE));
            else if (!who.picture && was) await space.fs.remove(pictureFile(who.id)).catch(() => undefined);
            const next = withPerson(people, who);
            await savePeople(space.fs, next);
            met.set(id, next);
          } catch {
            // Written the next time the space is opened.
          }
        }
        if (met.size > 0) this.set({ spaces: this.snapshot.spaces.map((space) => ({ ...space, people: met.get(space.id) ?? space.people })), saved: false });
      })
      .catch(() => undefined)
      .then(() => this.markSaved());
  }

  /** Makes a person of a space inactive, or active again: an inactive one is not offered when a task or a card is given. */
  /** The person's agents on their computers, kept in their own space (design/activity.md 2.1). */
  computerAgents(): Promise<ComputerAgent[]> {
    return loadAgents(this.personal);
  }

  /** A new name for one of them; what it writes from then on carries it, and the spaces' people take it with its next change. */
  renameComputerAgent(id: string, name: string): Promise<void> {
    this.set({ saved: false });
    const done = this.taskWrites.then(async () => saveAgents(this.personal, renameAgent(await loadAgents(this.personal), id, name)));
    this.taskWrites = done.catch(() => undefined).then(() => this.markSaved());
    return done;
  }

  setPersonActive(space: string, person: string, active: boolean) {
    const opened = this.opened.get(space);
    if (!opened) return;
    const was = this.snapshot.spaces.find((each) => each.id === space)?.people ?? [];
    const people = setActive(was, person, active);
    this.set({ spaces: this.snapshot.spaces.map((each) => (each.id === space ? { ...each, people } : each)), saved: false });
    this.writeSettings(inSpace(space, PEOPLE_FILE), serializePeople(was), serializePeople(people), async () =>
      savePeople(opened.fs, setActive(await loadPeople(opened.fs), person, active)),
    );
  }

  // ---------- the other spaces ----------

  /**
   * Opens the spaces the device lists beside the personal one, in its order. A space whose copy
   * is not there to open is skipped, not forgotten: it may be on a drive that is not plugged in.
   * Nothing is written to a space by opening it.
   */
  private async openSpaces() {
    this.opened = new Map();
    for (const entry of spaceEntries()) {
      try {
        const fs = await openSpaceVault(entry);
        if (!fs) continue;
        const info = await loadSpace(fs);
        const name = info.name ?? entry.name ?? entry.folder?.split(/[\\/]/).pop() ?? t('settings.space');
        this.opened.set(entry.id, { entry, fs, name });
      } catch {
        // Unreadable now; it is tried again the next time the app opens.
      }
    }
    this.fs = new MultiFs(this.personal, new Map([...this.opened].map(([id, space]) => [id, space.fs])));
  }

  /** The spaces as the interface shows them, each with its tree read now. */
  private async spaceViews(reads: (key: string) => boolean = () => true): Promise<SpaceView[]> {
    return Promise.all(
      [...this.opened].map(async ([id, space]) => {
        const shown = this.snapshot.spaces.find((each) => each.id === id);
        return {
          id,
          name: space.name,
          folder: space.entry.folder ?? null,
          source: space.entry.source ?? null,
          people: await loadPeople(space.fs),
          tree: shown && !reads(id) ? shown.tree : prefixTree(await this.treeOf(space.fs).catch(() => []), id),
        };
      }),
    );
  }

  /** A space's tree read again, its notes named from the titles it keeps where they did not change. */
  private async treeOf(fs: VaultFs): Promise<TreeNode[]> {
    const titles = await loadNoteTitles(fs);
    const tree = await readTree(fs, '', titles);
    await saveNoteTitles(fs, titles);
    return tree;
  }

  /** Where a path of the app is: its space's files, the space, and the path as those files have it. */
  private at(path: string): SpaceAt {
    return this.fs.at(path);
  }

  /** An attached file's path in the app: `src` as a note, a card or a record at `home` has it, in the space `home` is in. */
  private attached(home: string, src: string): string {
    return inSpace(spaceOfTab(home), src);
  }

  /** Where a link tapped on a phone is: the note on screen, a card's board, a record's collection. */
  private tapHome = '';

  private tapped(home: string, link: LinkTap) {
    this.tapHome = home;
    this.linkTap?.(link);
  }

  /** Opens the link tapped on a phone, from where it is. */
  openTapped = (href: string) => void this.followLink(this.tapHome, href);

  /** Where the window shows what a link inside the space points at. */
  openTarget: ((target: LinkTarget) => void) | null = null;

  /** Where the window opens a message's address or a chip's, from a note, a description or a comment. */
  openScrawl: ((href: string) => void) | null = null;

  /**
   * Opens a link of something at `home` (a note, a card's board, a record's collection): a web or
   * mail address in the browser, a path in its space in the app, read from the folder `home` is
   * in. One to what is not there says so.
   */
  async followLink(home: string, href: string) {
    // A message's address or a chip's: the window opens it (design/chat.md, 3.7).
    if (/^scrawl:(chat|item)\//.test(href)) {
      this.openScrawl?.(href);
      return;
    }
    if (!isInsideHref(href)) {
      if (isTauri) void openUrlOnDesktop(href).catch(() => undefined);
      else window.open(href, '_blank', 'noopener');
      return;
    }
    const target = await this.linkTarget(home, href);
    if (target) this.openTarget?.(target);
    else this.say?.(t('editor.linkGone'));
  }

  /** What a link inside the space points at, by its path in the app; null when nothing is there. */
  async linkTarget(home: string, href: string): Promise<LinkTarget | null> {
    const { fs, space, local } = this.at(home);
    const found = resolveHref(home in this.snapshot.collections ? local : dirname(local), href);
    if (!found) return null;
    const path = inSpace(space, found);
    if (found.startsWith(`${ATTACHMENTS}/`)) return { kind: 'file', path };
    const node = findNode(this.snapshot.tree, path);
    if (node) return { kind: node.kind, path };
    // A folder not read yet: the files say what it is.
    const entry = await fs.stat?.(found).catch(() => null);
    if (!entry) return null;
    if (entry.kind === 'dir') return { kind: (await fs.list(found)).some((e) => e.name === '_collection.json') ? 'collection' : 'folder', path };
    const kind = found.endsWith('.md') ? 'note' : isTaskListPath(found) ? 'tasks' : isBoardPath(found) ? 'board' : isKeysPath(found) ? 'keys' : null;
    return kind ? { kind, path } : null;
  }

  /** The note in the editor, whose attached files the editor shows. */
  private get onScreen(): string {
    return this.snapshot.active ?? '';
  }

  /** The trash read again, and how many attached files there are with it: one going to the trash or coming back changes both. */
  private async freshTrash() {
    this.set({ trash: await this.readTrash() });
    await this.recountFiles();
  }

  /**
   * Counts the attached files of every space, those left in the cloud too, for the sidebar; and
   * learns which are left there, for the notes to show them in their place. A note shows them
   * anew when that changed.
   */
  private async recountFiles() {
    let count = 0;
    const away = new Map<string, AwayFile>();
    for (const [space, fs] of this.fs.all()) {
      const here = (await fs.list(ATTACHMENTS).catch(() => [])).filter((e) => e.kind === 'file' && !e.name.startsWith('.') && !e.name.startsWith('_'));
      const known = new Set(here.map((e) => e.path.toLowerCase()));
      const there = (await readAway(fs).catch(() => [])).filter((file) => dirname(file.path) === ATTACHMENTS && !known.has(file.path.toLowerCase()));
      for (const file of there) away.set(inSpace(space, file.path).toLowerCase(), { ...file, path: inSpace(space, file.path) });
      count += here.length + there.length;
    }
    const changed = away.size !== this.awayFiles.size || [...away.keys()].some((key) => !this.awayFiles.has(key));
    this.awayFiles = away;
    if (count !== this.snapshot.fileCount) this.set({ fileCount: count });
    if (changed) this.editor?.refreshMedia();
  }

  /** The attached files left in the cloud, by their path in the app, lowercased. */
  private awayFiles = new Map<string, AwayFile>();
  /** Brings a file left in the cloud here, told how much of it came; set by sync. */
  fetcher: ((path: string, onBytes: (done: number) => void) => Promise<boolean>) | null = null;
  private fetching = new Map<string, Promise<boolean>>();
  private watchers = new Map<string, Set<(done: number | null) => void>>();

  /** The attached file at `path` when it is left in the cloud; null when it is here. */
  awayAt(path: string): AwayFile | null {
    return this.awayFiles.get(path.toLowerCase()) ?? null;
  }

  /**
   * Brings an attached file left in the cloud here, once however often it is asked for, telling
   * those watching how far it got. True once it is here.
   */
  download(path: string): Promise<boolean> {
    const running = this.fetching.get(path);
    if (running) return running;
    const size = this.awayAt(path)?.size ?? 0;
    const tell = (done: number | null) => {
      for (const watcher of this.watchers.get(path) ?? []) watcher(done);
    };
    let shownAt = 0;
    const onBytes = (done: number) => {
      tell(done);
      // The lists show how far it got a few times a second.
      if (Date.now() - shownAt < 250) return;
      shownAt = Date.now();
      this.set({ downloads: { ...this.snapshot.downloads, [path]: { done, size } } });
    };
    this.set({ downloads: { ...this.snapshot.downloads, [path]: { done: 0, size } } });
    tell(0);
    const job = (async () => {
      let here = false;
      try {
        here = (await this.fetcher?.(path, onBytes)) ?? false;
      } catch {
        // Offline, or gone from the cloud: it can be asked for again.
      }
      this.fetching.delete(path);
      if (here) {
        this.forgetMedia([path]);
        await this.recountFiles();
      }
      const { [path]: _done, ...downloads } = this.snapshot.downloads;
      this.set({ downloads, fileVersion: this.snapshot.fileVersion + 1 });
      tell(null);
      return here;
    })();
    this.fetching.set(path, job);
    return job;
  }

  /** Tells how a download of the file at `path` goes, at once when it is on its way; returns what stops telling. */
  watchDownload(path: string, tell: (done: number | null) => void): () => void {
    let watchers = this.watchers.get(path);
    if (!watchers) this.watchers.set(path, (watchers = new Set()));
    watchers.add(tell);
    const going = this.snapshot.downloads[path];
    if (going) tell(going.done);
    return () => {
      watchers.delete(tell);
      if (watchers.size === 0) this.watchers.delete(path);
    };
  }

  /** The trash of every space as one list, each item's paths carrying its space. */
  private async readTrash(reads: (key: string) => boolean = () => true): Promise<TrashItem[]> {
    const lists = await Promise.all(
      this.fs.all().filter(([space]) => reads(space ?? PERSONAL)).map(async ([space, fs]) => (await readTrash(fs).catch(() => [])).map((item) => ({ ...item, path: inSpace(space, item.path), from: inSpace(space, item.from) }))),
    );
    return lists.flat().sort((a, b) => b.deleted.localeCompare(a.deleted));
  }

  /** A trash item as its space's files have it, with the files. */
  private trashAt(item: TrashItem): [VaultFs, TrashItem] {
    return [this.at(item.from).fs, { ...item, path: localPath(item.path), from: localPath(item.from) }];
  }

  /**
   * Adds a space that lives in a cloud folder: its copy on this device is made (on desktop a
   * folder named after it in the app's data folder), and its sync brings what the folder holds.
   * A folder that is a space already keeps the id it has, so that the same space is the same on
   * every device; `id` is that one, read from the folder. A space that is there already
   * (`existing`) comes with its own name, which its sync brings; only a new one has `name`
   * written in it. Returns the space's id.
   */
  addSpace(name: string, source: SpaceSource, id?: string, existing = false): Promise<string> {
    // One at a time: a sign-in and what the personal space carries may bring the same space at once.
    const added = this.adding.then(() => this.addOne(name, source, id, existing));
    this.adding = added.catch(() => undefined);
    return added;
  }

  private async addOne(name: string, source: SpaceSource, id: string | undefined, existing: boolean): Promise<string> {
    const entries = spaceEntries();
    const there = existing && entries.find((each) => each.id === id && canonical(each.source?.place) === canonical(source.place));
    if (there) return there.id;
    const kept = isSpaceId(id) && !entries.some((each) => each.id === id) ? id : newSpaceId();
    markSpaceRemoved(kept, false);
    const made = await newSpaceFolder(kept, name.trim());
    const fs = await openSpaceVault(made);
    if (!fs) throw new Error(t('error.create'));
    if (!existing) await saveSpace(fs, { id: kept, name: name.trim() });
    await addSpaceEntry({ ...made, source });
    await this.reloadSpaces();
    return kept;
  }

  /** Whether the personal space has nothing of the person's: Inbox empty, and no note, folder or quick note. Until it is read, it may have. */
  nothingWritten(): boolean {
    const { ready, reading, quick, tasks, tree } = this.snapshot;
    return ready && reading.size === 0 && quick.length === 0 && !tasks[INBOX_TASKS]?.length && tree.every((node) => node.path === INBOX_TASKS);
  }

  /** The files of a space's copy on this device, for its sync; null when it is not open. */
  spaceVault(id: string): VaultFs | null {
    return this.opened.get(id)?.fs ?? null;
  }

  /** Forgets a space on this device; with `deleteFiles`, its copy here goes too. Its tabs close. */
  async removeSpace(id: string, deleteFiles: boolean) {
    await this.settle();
    for (const tab of this.snapshot.tabs.filter((each) => spaceOfTab(each) === id)) await this.detach(tab);
    // Only from this device: what the personal space carries keeps it for the others.
    markSpaceRemoved(id, true);
    await removeSpaceEntry(id, deleteFiles);
    await this.reloadSpaces();
  }

  /**
   * The spaces of a server leave this device with its sign-out, their copies too but for one in a
   * folder the person chose. They are kept in mind for the next sign-in there.
   */
  async removeServerSpaces(url: string) {
    const entries = spaceEntries();
    const spaces = entries.filter((entry) => entry.source?.provider === 'server' && entry.source.place.url === url);
    if (spaces.length === 0) return;
    keepLeftSpaces(url, { spaces, order: entries.map((entry) => entry.id) });
    for (const space of spaces) await this.removeSpace(space.id, !inChosenFolder(space.folder));
  }

  /**
   * Signed in to a server again: the spaces that left with its sign-out come back where they were
   * in the order, but for one this account is no longer in, and `joined`, which is being added.
   */
  async bringBackSpaces(url: string, joined?: string) {
    const left = leftSpaces(url);
    if (!left) return;
    const there = await serverAccount(url)
      .spaces()
      .catch(() => null);
    for (const { id, name, source } of left.spaces) {
      if (id === joined || !source || spaceEntries().some((entry) => entry.id === id)) continue;
      const now = there?.find((space) => space.id === source.place.space);
      if (there && !now) continue;
      await this.addSpace(now?.name || name || t('settings.space'), source, id, true).catch(() => undefined);
    }
    keepLeftSpaces(url, null);
    const ids = spaceEntries().map((entry) => entry.id);
    const ordered = inOrderOf(
      ids,
      left.order.filter((id) => ids.includes(id)),
    );
    if (ordered.join(' ') !== ids.join(' ')) await this.orderSpaces(ordered);
  }

  /**
   * Desktop: moves a space's copy on this device into a folder chosen for it. What is unsaved is
   * saved first; the tabs stay open, their paths the same, and read the files where they are now.
   */
  async moveSpaceCopy(id: string, to: string) {
    await this.settle();
    try {
      await moveSpaceEntry(id, to);
    } finally {
      // Opened again either way, so that its sync starts again where its files are.
      await this.reloadSpaces();
    }
  }

  /** Puts the spaces beside the personal one in this order, by id: one dragged to another place. */
  async orderSpaces(ids: string[]) {
    await orderSpaceEntries(ids);
    await this.reloadSpaces();
  }

  /** Moves a space up or down in the sidebar's order. */
  async moveSpace(id: string, by: -1 | 1) {
    const ids = this.snapshot.spaces.map((space) => space.id);
    const at = ids.indexOf(id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= ids.length) return;
    ids.splice(at, 1);
    ids.splice(to, 0, id);
    await orderSpaceEntries(ids);
    await this.reloadSpaces();
  }

  /** Names a space beside the personal one; the name is kept in the space. */
  renameSpaceById(id: string, name: string) {
    const space = this.opened.get(id);
    if (!space) return;
    const was = space.name;
    space.name = name.trim() || space.name;
    this.set({ spaces: this.snapshot.spaces.map((each) => (each.id === id ? { ...each, name: space.name } : each)), saved: false });
    this.writeSettings(inSpace(id, SPACE_FILE), serializeSpace({ id, name: was }), serializeSpace({ id, name: name.trim() }), async () =>
      saveSpace(space.fs, { ...(await loadSpace(space.fs)), id, name: name.trim() }),
    );
  }

  /** Opens the spaces again after the device's list changed, and reads everything of them; a space added has the user among its people. */
  private async reloadSpaces() {
    await this.flush();
    await this.openSpaces();
    await this.refreshTree();
    this.meetSpaces();
    void this.carry();
  }

  /**
   * Writes what this device carries to the others through the personal space: the spaces it has
   * in the cloud, in its order, with those removed here kept where they were, and the servers it
   * knows. Nothing is written when that is what is there already.
   */
  async carry() {
    if (!this.deviceId) return;
    try {
      // What the devices carry together, with this device's spaces in its own order.
      const latest = await readCarried(this.personal);
      const entries = spaceEntries().filter((entry) => entry.source);
      const spaces = new Map((latest?.spaces ?? []).map((space) => [space.id, space]));
      for (const entry of entries) spaces.set(entry.id, { id: entry.id, name: this.opened.get(entry.id)?.name ?? entry.name, source: entry.source! });
      const order = inOrderOf(
        (latest?.spaces ?? []).map((space) => space.id),
        entries.map((entry) => entry.id),
      );
      const servers = new Map((latest?.servers ?? []).map((server) => [server.url, server]));
      for (const server of knownServers()) servers.set(server.url, { url: server.url, email: server.email, ...(server.name && { name: server.name }), ...(server.id && { id: server.id }), role: server.role });
      const next = { spaces: order.map((id) => spaces.get(id)!), servers: [...servers.values()] };
      // Each device writes the keys of a space's place in its own order: only what they say counts.
      // An email this device wrote already is not written over another's again: one with an older
      // version keeps the old email, and the two would go on writing for ever.
      const own = await readOwnCarried(this.personal, this.deviceId);
      const told = knownServers().every((server) => [latest, own].some((each) => each?.servers.some((one) => one.url === server.url && one.email === server.email)));
      const bare = (carried: Pick<Carried, 'spaces' | 'servers'>) => canonical({ spaces: carried.spaces, servers: carried.servers.map(({ email: _e, ...server }) => server) });
      if (latest && told && bare(latest) === bare(next)) return;
      const now = new Date();
      await writeCarried(this.personal, this.deviceId, next, now);
      setCarriedSeen(now.toISOString());
    } catch {
      // Written again with the next change.
    }
  }

  /**
   * Takes in what the devices carry together through the personal space, whenever it is read,
   * whichever device's file came last: the spaces this device does not have, unless it removed
   * them, and the servers, listed for a sign-in. The order is taken once from each file written
   * later than this device last took one in or wrote its own.
   */
  private async takeCarried() {
    try {
      const carried = await readCarried(this.personal);
      if (!carried) return;
      const removed = removedSpaces();
      for (const space of carried.spaces) {
        if (removed.has(space.id) || spaceEntries().some((entry) => entry.id === space.id)) continue;
        await this.addSpace(space.name ?? t('settings.space'), space.source, space.id, true).catch(() => undefined);
      }
      for (const server of carried.servers) await rememberServer(server);
      if (carriedSeen() && Date.parse(carried.written) <= Date.parse(carriedSeen())) return;
      setCarriedSeen(carried.written);
      const ids = spaceEntries().map((entry) => entry.id);
      const ordered = inOrderOf(
        ids,
        carried.spaces.map((space) => space.id).filter((id) => ids.includes(id)),
      );
      if (ordered.join(' ') !== ids.join(' ')) await this.orderSpaces(ordered);
    } catch {
      // Taken in with the next turn.
    }
  }

  /** The text of every open note of a space, saved or not: the notes that may link to its attached files. */
  private openTexts(space: string | null): string[] {
    const mine = (path: string) => spaceOf(path) === space;
    return [
      ...[...this.pending].filter(([path]) => mine(path)).map(([, text]) => text),
      ...[...this.states].filter(([path]) => mine(path)).map(([, state]) => state.doc.toString()),
      // With no note on screen the editor holds the last one shown, which may be gone.
      ...(this.editor && this.snapshot.active && isNote(this.snapshot.active) && mine(this.onScreen) ? [this.editor.view.state.doc.toString()] : []),
      ...(this.quick && mine(this.quick.path) ? [this.quickText(this.quick)] : []),
    ];
  }

  dispose() {
    this.run++;
    if (this.opening) window.clearTimeout(this.opening.timer);
    this.opening = null;
    this.stopRecording();
    window.removeEventListener('pagehide', this.goingAway);
    document.removeEventListener('visibilitychange', this.hidden);
    for (const pending of this.images.values()) void pending.then((href) => URL.revokeObjectURL(href)).catch(() => undefined);
    this.images.clear();
    this.imageUrls.clear();
    for (const href of this.media.values()) URL.revokeObjectURL(href);
    this.media.clear();
    if (!this.editor) return;
    void this.flush();
    this.editor.destroy();
    this.editor = null;
    this.states.clear();
    this.set({ ready: false, active: null });
  }

  private changed(doc: string) {
    const path = this.snapshot.active;
    // Text that just came from the file is not an edit to save back.
    if (!path || !isNote(path) || this.external) return;
    this.queueSave(path, doc);
  }

  /** Reads when a note was last written, from its file, for the status bar while it is on screen. */
  private async readWritten(path: string) {
    const { fs, local } = this.at(path);
    const written = (await fs.stat?.(local).catch(() => null))?.modified ?? null;
    if (this.snapshot.active === path && written !== this.snapshot.written) this.set({ written });
  }

  /** Marks a note as changed, to be saved shortly. */
  private queueSave(path: string, doc: string) {
    this.pending.set(path, doc);
    const title = displayTitle(path, doc);
    const titles = this.snapshot.titles[path] === title ? this.snapshot.titles : { ...this.snapshot.titles, [path]: title };
    this.set({ saved: false, titles });
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(this.flush, SAVE_DELAY_MS);
  }

  /** Notes being written by the save running now, until it is done. */
  private writing = new Map<string, string>();

  /** The save running now, or the last one: saves go one at a time. */
  private saving: Promise<void> = Promise.resolve();

  /**
   * Writes every unsaved note to the vault; keys files waiting to be written are queued too. One
   * save at a time: one that started while another was writing took that write for another
   * program's, and put the note's own earlier text beside it as a conflict copy.
   */
  flush = (): Promise<void> => (this.saving = this.saving.then(this.save, this.save));

  /** The page going away (closed, reloaded): what is not in its file yet is kept at once, then written as usual. */
  private goingAway = () => {
    keepTexts(UNSAVED_KEY, new Map([...this.writing, ...this.pending]));
    const unwritten = this.unwritten();
    // Beside what another tab kept, which no opening has written yet.
    if (unwritten.size) {
      keepTexts(UNWRITTEN_KEY, new Map([...keptTexts<Unwritten>(UNWRITTEN_KEY), ...unwritten]));
      this.keptUnwritten = true;
    }
    void this.flush();
  };

  /** Whether this page kept some as it went away: what the app open in another tab kept is not its to forget. */
  private keptUnwritten = false;

  /** Shown again after it went away, as a page Back brings, and all written: what it kept is in the files. */
  private forgetWritten() {
    if (!this.keptUnwritten || this.unwritten().size) return;
    this.keptUnwritten = false;
    forgetTexts(UNWRITTEN_KEY);
  }

  /** The task lists, boards, keys files and settings changed here and not yet in their files, as they are shown now. */
  private unwritten(): Map<string, Unwritten> {
    const { boards, tasks, keys } = this.snapshot;
    const texts = new Map(this.settings);
    for (const [path, count] of this.edits) {
      if (this.editsWritten.get(path) === count) continue;
      const text = path in boards ? this.serializeBoardAt(path, boards[path]!) : path in tasks ? this.serializeListAt(path, this.listAt(path)) : keys[path];
      if (text !== undefined) texts.set(path, { text, base: this.records.get(path) });
    }
    return texts;
  }

  /**
   * Writes a settings file after the changes before it, and says so when it is in its file: until
   * then the page keeps its text as it goes away, with `was`, the text it was changed from.
   */
  private writeSettings(path: string, was: string, text: string, write: () => Promise<void>) {
    const change: Unwritten = { text, base: this.settings.get(path)?.base ?? was };
    this.settings.set(path, change);
    this.taskWrites = this.taskWrites
      .then(write)
      .then(() => {
        const last = this.settings.get(path);
        // Changed again meanwhile: that change is from what is in the file now.
        if (last && last !== change) last.base = text;
        else this.settings.delete(path);
        this.forgetWritten();
      })
      .catch(() => undefined)
      .then(() => this.markSaved());
  }

  /** Out of sight, as a phone's app put away: written now, not in 400 ms, as it may not run again. */
  private hidden = () => {
    if (document.visibilityState === 'hidden') void this.flush();
  };

  /** What was kept as the page went away last time is written before anything is read. */
  private async writeUnsaved() {
    for (const [path, text] of keptTexts<string>(UNSAVED_KEY)) await this.fs.writeText(path, text).catch(() => undefined);
    forgetTexts(UNSAVED_KEY);
    // Merged with what another tab, sync or another program wrote to the file meanwhile, as any save of them is.
    for (const [path, { text, base }] of keptTexts<Unwritten>(UNWRITTEN_KEY)) {
      if (base !== undefined) this.records.set(path, base);
      await this.writeRecords(path, text).catch(() => undefined);
    }
    forgetTexts(UNWRITTEN_KEY);
  }

  private save = async () => {
    this.flushKeys();
    window.clearTimeout(this.timer);
    const writes = [...this.pending];
    this.pending.clear();
    this.writing = new Map(writes);
    await Promise.all(
      writes.map(async ([path, doc]) => {
        const before = this.disk.get(path);
        let text = doc;
        let held = before;
        if (before !== undefined) {
          // Sync, or another program, may have written the file since it was read here: what it
          // wrote is kept, merged line by line with what was typed.
          const disk = await this.fs.readText(path).catch(() => undefined);
          if (disk !== undefined && disk !== before && disk !== doc) {
            held = disk;
            const merged = mergeText(before, doc, disk);
            if (merged.clean) {
              text = merged.text;
              this.showMerged(path, doc, text);
            } else {
              await this.keep(path, disk, true);
              // What was typed is written; what came from elsewhere goes beside it, as sync puts
              // it, for every device to find.
              await this.conflictCopy(path, disk);
            }
          }
        }
        // What the file held before this save is kept as a version, at most every ten minutes.
        if (held !== undefined && held !== text) await this.keep(path, held);
        await this.fs.writeText(path, text);
        this.disk.set(path, text);
        void this.readWritten(path);
        // A record edited as a note: its collection shows what was written.
        if (dirname(path) in this.snapshot.collections) await this.reloadCollection(dirname(path));
      }),
    );
    this.writing.clear();
    // All written: nothing kept from a page that went away is newer than the files.
    if (!this.pending.size) forgetTexts(UNSAVED_KEY);
    this.markSaved();
    void this.trashUnlinkedFiles();
  };

  /** Another version of a note, beside it: `Plan (conflict, iPhone, 2026-10-14 0932).md`. */
  private async conflictCopy(path: string, text: string) {
    const siblings = await this.fs.list(dirname(path)).catch(() => []);
    const copy = conflictPath(path, this.deviceName, new Date(), new Set(siblings.map((s) => s.path.toLowerCase())));
    await this.fs.writeText(copy, text).catch(() => undefined);
  }

  /** Puts text merged in from the file into the open note, the cursor staying where it was. */
  private showMerged(path: string, saved: string, merged: string) {
    if (this.quick?.path === path) return this.mergeIntoQuick(this.quick, saved, merged);
    const view = path === this.snapshot.active ? this.editor?.view : undefined;
    const state = view?.state ?? this.states.get(path);
    if (!state) return;
    const current = state.doc.toString();
    // Typed on while it was saved: the merge goes on top of that too.
    const next = current === saved ? merged : mergeText(saved, current, merged).text;
    if (next === current) return;
    const changes = changeBetween(current, next);
    if (view) {
      this.external = true;
      try {
        view.dispatch({ changes });
      } finally {
        this.external = false;
      }
    } else this.states.set(path, state.update({ changes }).state);
    if (this.pending.has(path)) this.pending.set(path, next);
  }

  /**
   * A note, a card or a record at `home` stopped linking to some attached files, or links to them
   * again. Files linked again come back from the trash at once, as undo, paste or a restored
   * version expect.
   */
  private attachmentsChanged(home: string, removed: string[], added: string[]) {
    for (const src of added) this.unlinked.delete(this.attached(home, src));
    for (const src of removed) this.unlinked.add(this.attached(home, src));
    if (added.length) void this.bringBack(spaceOfTab(home), added);
  }

  /**
   * Browser only: what was read of files that moved can no longer be read, so it is read again
   * from where they are next.
   */
  private forgetMedia(paths: string[]) {
    for (const path of paths) {
      void this.images.get(path)?.then((url) => URL.revokeObjectURL(url), () => undefined);
      this.images.delete(path);
      this.imageUrls.delete(path);
      const url = this.media.get(path);
      if (url) URL.revokeObjectURL(url);
      this.media.delete(path);
    }
  }

  /** Brings attached files of a space back from the trash that the texts link to. */
  private async bringBack(space: string | null, texts: string[]) {
    try {
      const restored = await restoreAttachments(this.fs.of(space), texts);
      if (restored.length === 0) return;
      // An image may have been read while its file was coming back; it is read again in full.
      this.forgetMedia(restored.map((path) => inSpace(space, path)));
      this.editor?.refreshMedia();
      await this.freshTrash();
    } catch {
      // A file that cannot come back shows as missing; the trash still has it.
    }
  }

  /**
   * Attached files that no note links to any more go to the trash as soon as the note that let
   * go of them is saved, unless another note of their space, saved or not, still links to them.
   */
  private async trashUnlinkedFiles() {
    if (this.unlinked.size === 0) return;
    const paths = [...this.unlinked];
    this.unlinked.clear();
    for (const [space, fs] of this.fs.all()) {
      const mine = paths.filter((path) => spaceOf(path) === space).map(localPath);
      if (mine.length === 0) continue;
      try {
        const moved = await trashUnlinked(fs, mine, () => this.openTexts(space));
        if (moved.length === 0) continue;
        this.forgetMedia(moved.map((path) => inSpace(space, path)));
        await this.freshTrash();
        // An undo or a paste in the moment it took brings them straight back.
        await this.bringBack(space, this.openTexts(space));
      } catch {
        // The next start moves them, as it does any file nothing links to.
      }
    }
  }

  /** Shows "Saved" once nothing waits to be written: no note, no keys file, and no file being copied. */
  private markSaved() {
    if (!this.pending.size && !this.keysPending.size && this.copying === 0 && !this.snapshot.saved) this.set({ saved: true });
  }

  /**
   * Files were made, moved, renamed or taken away here: a sync turn soon, as after a save. Without
   * it, the others saw it at the next turn of the minute (design/e2e-findings.md H13).
   */
  private changedHere() {
    this.set({ saved: false });
    this.markSaved();
  }

  /** A rename done: a sync turn soon. */
  private renamedHere<T extends { path: string } | { error: string }>(done: T): T {
    if ('path' in done) this.changedHere();
    return done;
  }

  /** Keeps `text` as an earlier version of the note at `path`, as `keepVersion` decides; in its own space's history. */
  private async keep(path: string, text: string, always = false) {
    const now = Date.now();
    // While the version kept last in this session is recent, the vault is not even asked.
    if (!always && now - (this.versionedAt.get(path) ?? 0) < VERSION_EVERY_MS) return;
    try {
      const { fs, local } = this.at(path);
      await keepVersion(fs, local, text, { now: new Date(now), always });
    } catch {
      // The history is a safety net: failing to keep a version must not keep the note from saving.
    }
    this.versionedAt.set(path, now);
  }

  /** The earlier versions of a note, the latest first. */
  async versions(path: string): Promise<Version[]> {
    const { fs, space, local } = this.at(path);
    return (await listVersions(fs, local)).map((version) => ({ ...version, path: inSpace(space, version.path) }));
  }

  readVersion(version: Version): Promise<string> {
    return this.fs.readText(version.path);
  }

  /** A note's history goes with it when it moves in its space. */
  private moveHistory(from: string, to: string): Promise<void> {
    const source = this.at(from);
    const target = this.at(to);
    if (source.space !== target.space) return Promise.resolve();
    return moveHistory(source.fs, source.local, target.local).catch(() => undefined);
  }

  /** The text of an open note as it is now, saved or not; of a quick note, as Quick notes read it. */
  textOf(path: string): string {
    if (this.quick?.path === path) return this.quickText(this.quick);
    const state = path === this.snapshot.active ? this.editor?.view.state : this.states.get(path);
    return state?.doc.toString() ?? this.pending.get(path) ?? this.disk.get(path) ?? this.snapshot.quickTexts[path] ?? '';
  }

  /** An address the browser can play or show a file attached at `home` from. */
  private mediaUrl(home: string, src: string): Promise<string> {
    return this.mediaUrlOf(this.attached(home, src));
  }

  /** An address the browser can play or show an attached file from, by its path in the app. */
  private async mediaUrlOf(path: string): Promise<string> {
    let url = this.media.get(path);
    if (url) {
      this.media.delete(path);
      this.media.set(path, url);
      return url;
    }
    const blob = await this.fs.readBlob(path);
    url = URL.createObjectURL(new Blob([blob], { type: typeOf(path) }));
    this.media.set(path, url);
    if (this.media.size > Session.MAX_MEDIA_URLS) {
      const shown = activeBlobUrls();
      for (const [key, href] of [...this.media]) {
        if (this.media.size <= Session.MAX_MEDIA_URLS) break;
        if (key === path || shown.has(href)) continue;
        this.media.delete(key);
        URL.revokeObjectURL(href);
      }
    }
    return url;
  }

  /** Puts a file attached at `home` on the clipboard: an image as a picture, any other file as a file, on Windows. */
  private async copyAttached(home: string, src: string, image: boolean) {
    const path = this.attached(home, src);
    try {
      if (image) await copyPicture(this.fs.readBlob(path));
      else await copyFileOnDesktop(path);
      this.say?.(t('editor.item.copied'));
    } catch {
      this.say?.(t('editor.item.notCopied'));
    }
  }

  /** Opens a file attached at `home`: on desktop with the program the system uses for it, in the browser in a new tab. */
  private async openFile(home: string, src: string) {
    try {
      const path = this.attached(home, src);
      if (isMarkdownFile(path)) return this.readMarkdown(path);
      if (isTauri) await openFileOnDesktop(path);
      else window.open(URL.createObjectURL(new Blob([await this.fs.readBlob(path)], { type: typeOf(path) })), '_blank', 'noopener');
    } catch {
      // A file that is gone or cannot be opened simply does not open.
    }
  }

  /** Files were pasted, dropped or picked in the note on screen, to go at `at`. */
  private addFiles(files: File[], at: number) {
    const note = this.snapshot.active;
    if (note && isNote(note)) void this.copyFiles(note, note, files, at);
  }

  /**
   * What an editor or a viewer of something at `home` (a note, a board, a collection) needs of
   * the vault's files: its images, its other files and their sizes, all in the space `home` is in.
   */
  private filesOf(home: () => string) {
    return {
      resolveImage: (src: string) => this.resolveImageAt(home(), src),
      openFile: (src: string) => void this.openFile(home(), src),
      revealFile: isDesktop ? (src: string) => void revealFileOnDesktop(this.attached(home(), src)).catch(() => undefined) : undefined,
      copyImage: (src: string) => void this.copyAttached(home(), src, true),
      // Only Windows has a way here to put a file itself on the clipboard.
      copyFile: isDesktop && navigator.userAgent.includes('Windows') ? (src: string) => void this.copyAttached(home(), src, false) : undefined,
      renameFile: (src: string, view: EditorView) => this.askFileName?.(this.attached(home(), src), view),
      openLink: (href: string) => this.followLink(home(), href),
      held: haptic,
      fileSize: (src: string) => this.sizes.get(this.attached(home(), src)) ?? this.awayAt(this.attached(home(), src))?.size,
      resolveAudio: (src: string) => this.mediaUrl(home(), src),
      away: (src: string) => this.awayAt(this.attached(home(), src)),
      download: (src: string) => this.download(this.attached(home(), src)),
      watchDownload: (src: string, tell: (done: number | null) => void) => this.watchDownload(this.attached(home(), src), tell),
    };
  }

  /**
   * A second editor, for a card's description or a record's notes at `home` (its board or its
   * collection): wired to the files of that space like the note editor, but its text belongs to
   * whoever opened it. Destroyed by them too.
   */
  openEditor(home: string, parent: HTMLElement, doc: string, onChange: (doc: string) => void, hint?: string, onFiles?: (files: File[]) => void): ScrawlEditor {
    const editor: ScrawlEditor = createEditor({
      parent,
      doc,
      onChange,
      // What shows while it is empty.
      placeholder: hint
        ? () => {
            const shown = document.createElement('span');
            shown.textContent = hint;
            return shown;
          }
        : undefined,
      ...this.filesOf(() => home),
      // A card's description hands the files dropped or pasted in it to its Attachments.
      addFiles: onFiles ? (files) => onFiles(files) : (files, at) => void this.copyFiles(editor.view, home, files, at),
      showMenu: (at, items, about) => this.showMenu?.(at, items, about),
      touch: this.touch,
      onLinkTap: this.touch ? (link) => this.tapped(home, link) : undefined,
      onAttachments: (removed, added) => this.attachmentsChanged(home, removed, added),
    });
    return editor;
  }

  /**
   * Copies files chosen with Attach into a second editor, on a line of their own: the cursor's,
   * when it is empty, else a new one under it. They go to the attachments of the space `home` is in.
   */
  attachTo(editor: ScrawlEditor, home: string, files: File[]) {
    const { view } = editor;
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    let at = view.state.selection.main.head;
    if (line.text.trim() !== '') {
      view.dispatch({ changes: { from: line.to, insert: '\n' }, selection: { anchor: line.to + 1 } });
      at = line.to + 1;
    }
    void this.copyFiles(view, home, files, at);
  }

  /** A read-only view of Markdown, for a comment on a card of the board at `home`: images and files of its space show in it. */
  openViewer(home: string, parent: HTMLElement, doc: string, viewActions?: (src: string, without: () => string) => ItemAction[]): ScrawlViewer {
    return createViewer({ parent, doc, ...this.filesOf(() => home), touch: this.touch, ...(viewActions && { viewActions, showMenu: (at, items, about) => this.showMenu?.(at, items, about) }) });
  }

  /** The text of a note as the vault has it; empty when it cannot be read. */
  readNote(path: string): Promise<string> {
    return this.fs.readText(path).catch(() => '');
  }

  /**
   * Copies files into the attachments one after another. Each shows where it will land, with how
   * far it got and a way to stop it, and goes into the note once it is there. A copy that is
   * stopped or fails leaves nothing behind. `target` is a note by its path, or an editor; the
   * files go to the attachments of the space `home` is in.
   */
  private async copyFiles(target: string | EditorView, home: string, files: File[], at: number) {
    const { fs } = this.at(home);
    const jobs = files.map((file) => {
      const stop = new AbortController();
      const copy: Copy = {
        id: crypto.randomUUID(),
        name: file.name,
        image: file.type.startsWith('image/'),
        total: file.size,
        written: 0,
        shown: false,
        cancel: () => stop.abort(),
      };
      return { file, copy, stop };
    });
    this.applyTo(target, { effects: jobs.map(({ copy }) => addCopy.of({ copy, pos: at })) });
    this.copying += jobs.length;
    this.set({ saved: false });
    for (const { file, copy, stop } of jobs) {
      // A copy that is over within half a second never shows.
      const reveal = window.setTimeout(() => this.applyTo(target, { effects: showCopy.of(copy.id) }), 500);
      let told = 0;
      const onProgress = (written: number) => {
        if (Date.now() - told < 100 && written < file.size) return;
        told = Date.now();
        this.applyTo(target, { effects: copyProgress.of({ id: copy.id, written }) });
      };
      try {
        const options = { onProgress, signal: stop.signal };
        const src = copy.image ? await saveAttachment(fs, file, new Date(), options) : await saveFile(fs, file, options);
        this.sizes.set(this.attached(home, src), file.size);
        // In the browser the copied file is at hand, so the image need not be read back.
        if (copy.image && !isTauri) {
          const attached = this.attached(home, src);
          const href = URL.createObjectURL(file);
          this.images.set(attached, Promise.resolve(href));
          this.imageUrls.set(attached, href);
        }
        const markdown = copy.image ? `![](${src})` : `[${linkText(file.name)}](${linkAddress(src)})`;
        this.applyTo(
          target,
          (state) => {
            const pos = copyPosition(state, copy.id);
            if (pos === null) return null;
            // The next file dropped with this one goes on the line below.
            const insert = markdown + (copyFollows(state, copy.id) ? '\n' : '');
            return { changes: { from: pos, insert }, effects: dropCopy.of(copy.id), userEvent: 'input.media' };
          },
          markdown,
        );
      } catch {
        this.applyTo(target, { effects: dropCopy.of(copy.id) });
      } finally {
        window.clearTimeout(reveal);
        this.copying--;
        this.markSaved();
        void this.recountFiles();
      }
    }
  }

  /**
   * Changes a note wherever it is: in the editor when it is on screen, in its kept state when
   * its tab is in the background. A note whose tab was closed gets `appended` at its end, if given.
   * Another editor is changed directly, as long as it is still there.
   */
  private applyTo(path: string | EditorView, change: TransactionSpec | ((state: EditorState) => TransactionSpec | null), appended?: string) {
    const make = typeof change === 'function' ? change : () => change;
    if (typeof path !== 'string') {
      try {
        const spec = make(path.state);
        if (spec) path.dispatch(spec);
      } catch {
        // The editor was closed while the file was copied; the file stays in the attachments.
      }
      return;
    }
    const view = this.viewOf(path);
    if (view) {
      const spec = make(view.state);
      if (spec) view.dispatch(spec);
      return;
    }
    const state = this.states.get(path);
    if (state) {
      const spec = make(state);
      if (!spec) return;
      const next = state.update(spec).state;
      this.states.set(path, next);
      if (next.doc !== state.doc) this.queueSave(path, next.doc.toString());
      return;
    }
    if (appended) void this.appendToFile(path, appended);
  }

  /** Adds Markdown on a line of its own at the end of a note that is not open. */
  private async appendToFile(path: string, markdown: string) {
    try {
      const text = await this.fs.readText(path);
      await this.fs.writeText(path, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${markdown}\n`);
    } catch {
      // The note itself is gone; the file stays in the attachments.
    }
  }

  /** Records from the microphone into the note on screen, or the quick note in its window, until `stopRecording`. */
  async startRecording() {
    const note = this.typing()?.note;
    if (this.recorder || !note) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.set({ recordError: t('format.noMicrophone') });
      window.setTimeout(() => this.set({ recordError: null }), 4000);
      return;
    }
    const type = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = [];
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      for (const track of stream.getTracks()) track.stop();
      this.recorder = null;
      this.set({ recording: null });
      void this.saveRecording(note, new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
    });
    recorder.start();
    this.recorder = recorder;
    this.set({ recording: { since: Date.now() }, recordError: null });
  }

  stopRecording() {
    this.recorder?.stop();
  }

  private async saveRecording(note: string, blob: Blob) {
    if (blob.size === 0) return;
    const path = await saveAttachment(this.at(note).fs, blob);
    this.sizes.set(this.attached(note, path), blob.size);
    await this.insertInto(note, `[${linkText(t('editor.voiceMemo'))}](${linkAddress(path)})`);
  }

  /**
   * Puts Markdown on a line of its own: after the cursor's line when the note is on screen, else
   * at the end of the note, also when its tab was closed meanwhile.
   */
  private async insertInto(path: string, markdown: string) {
    const view = this.viewOf(path);
    if (view) {
      const line = view.state.doc.lineAt(view.state.selection.main.head);
      const insert = (line.length > 0 ? '\n' : '') + markdown;
      view.dispatch({
        changes: { from: line.to, insert },
        selection: { anchor: line.to + insert.length },
        scrollIntoView: true,
        // Not typed text: the link syntax is ours and stays as it is.
        userEvent: 'input.media',
      });
      return;
    }
    const state = this.states.get(path);
    if (state) {
      const insert = (state.doc.length > 0 ? '\n' : '') + markdown;
      const next = state.update({ changes: { from: state.doc.length, insert } }).state;
      this.states.set(path, next);
      this.queueSave(path, next.doc.toString());
      return;
    }
    await this.appendToFile(path, markdown);
  }

  /** The address an image of the note on screen loads from: what its history shows of it. */
  resolveImage = (src: string): string | Promise<string> => this.resolveImageAt(this.onScreen, src);

  /**
   * The address an image of something at `home` loads from. On desktop the web view reads it from
   * its space's folder itself; in the browser it is read from storage the first time it shows.
   */
  private resolveImageAt(home: string, src: string): string | Promise<string> {
    if (!src.startsWith(`${ATTACHMENTS}/`)) return src;
    // An address may be written escaped, as a renamed image's is: `Whiteboard%20plan.png`.
    let path = src;
    try {
      path = decodeURIComponent(src);
    } catch {
      // A `%` of its own: the address is the name.
    }
    return this.imageOf(this.attached(home, path));
  }

  /** The address an attached image loads from, by its path in the app: Files shows it small. */
  imageOf = (path: string): string | Promise<string> => {
    if (isTauri) return fileUrl(path);
    let url = this.images.get(path);
    if (url) {
      this.images.delete(path);
      this.images.set(path, url);
      const href = this.imageUrls.get(path);
      if (href !== undefined) {
        this.imageUrls.delete(path);
        this.imageUrls.set(path, href);
      }
      return url;
    }
    url = this.fs.readBlob(path).then((blob) => {
      const href = URL.createObjectURL(blob);
      if (this.images.get(path) === url) this.imageUrls.set(path, href);
      return href;
    });
    // An image that could not be read is tried again the next time.
    url.catch(() => {
      this.images.delete(path);
      this.imageUrls.delete(path);
    });
    this.images.set(path, url);
    if (this.images.size > Session.MAX_MEDIA_URLS) {
      const shown = activeBlobUrls();
      for (const [key, href] of [...this.imageUrls]) {
        if (this.images.size <= Session.MAX_MEDIA_URLS) break;
        if (key === path || shown.has(href)) continue;
        this.images.delete(key);
        this.imageUrls.delete(key);
        URL.revokeObjectURL(href);
      }
    }
    return url;
  }

  /**
   * Puts an earlier version's text into the note, as an edit that undo takes back. The text the
   * note has now is kept as a version first.
   */
  async restoreVersion(path: string, text: string) {
    if (isQuickNote(path)) return this.restoreQuickVersion(path, text);
    await this.open(path);
    const view = this.editor?.view;
    if (!view || this.snapshot.active !== path) return;
    await this.keep(path, view.state.doc.toString(), true);
    // Files the version links to that went to the trash meanwhile come back with it, before it shows them.
    const { fs, space } = this.at(path);
    const restored = await restoreAttachments(fs, [text]).catch(() => []);
    if (restored.length) {
      this.forgetMedia(restored.map((each) => inSpace(space, each)));
      await this.freshTrash();
    }
    if (this.snapshot.active !== path) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection: { anchor: 0 },
      scrollIntoView: true,
      userEvent: 'input.restore',
    });
    view.focus();
  }

  private saveWorkspace() {
    const { tabs, active, reading, tasks, boards, boardLooks, listLooks, tasksLook, calendarLook, labelLooks, keys, keysLooks, collections, collectionLooks, folderLooks, appLooks } = this.snapshot;
    // Lists, boards, keys files and collections that are gone are forgotten; while the spaces are
    // still read, one not read yet is not gone: the opening forgets those once it has them all.
    const there = (path: string, items: Record<string, unknown>) => path in items || this.opening !== null || reading.size > 0;
    // A list and a board keep what they are filtered by, not the text searched for, which goes when
    // the app does; a list keeps the section picked too.
    const lists = Object.fromEntries(
      Object.entries(listLooks).flatMap(([path, look]) => {
        const filter = look.filter && { ...look.filter, text: '' };
        const kept: ListLook = { ...(filter && asksAnything(filter) && { filter }), ...(look.section !== undefined && { section: look.section }) };
        return there(path, tasks) && Object.keys(kept).length > 0 ? [[path, kept]] : [];
      }),
    );
    void saveWorkspace(this.personal, {
      tabs,
      active,
      boards: Object.fromEntries(
        Object.entries(boardLooks)
          .filter(([path]) => there(path, boards))
          .map(([path, { filter, ...look }]) => {
            const kept = filter && { ...filter, text: '' };
            return [path, kept && asksAnything(kept) ? { ...look, filter: kept } : look];
          }),
      ),
      ...(Object.keys(lists).length > 0 && { lists }),
      // Tasks as it opens is not kept, nor the text it is searched for.
      ...(!(isOpening({ ...tasksLook.choices, text: '' }) && !tasksLook.noDate && !tasksLook.addTo) && { tasks: { ...tasksLook, choices: { ...tasksLook.choices, text: '' } } }),
      ...(!(isOpening({ ...calendarLook.choices, text: '' }) && calendarLook.hidden.length === 0) && { calendar: { ...calendarLook, choices: { ...calendarLook.choices, text: '' } } }),
      ...(Object.keys(labelLooks).length > 0 && { labelLooks: Object.fromEntries(Object.entries(labelLooks).map(([label, look]) => [label, { ...look, text: '' }])) }),
      keys: Object.fromEntries(Object.entries(keysLooks).filter(([path]) => there(path, keys))),
      collections: Object.fromEntries(Object.entries(collectionLooks).filter(([path]) => there(path, collections))),
      ...(this.welcomeClosed && { welcomeClosed: true }),
      ...(Object.keys(folderLooks).length > 0 && { folders: folderLooks }),
      ...(this.snapshot.quickSort !== 'custom' && { quickSort: this.snapshot.quickSort }),
      ...(Object.keys(appLooks).length > 0 && { apps: appLooks }),
    });
  }

  /**
   * Puts the items of a folder in another order on this device; `key` is its path, a space's key
   * for its top, '' for the personal space's. By when they were made, the times not kept yet are
   * worked out and kept, once.
   */
  lookAtFolder(key: string, look: FolderLook) {
    const { [key]: _was, ...rest } = this.snapshot.folderLooks;
    this.set({ folderLooks: isDefaultLook(look) ? rest : { ...rest, [key]: look } });
    this.saveWorkspace();
    if (look.by === 'created') void this.guessCreatedIn(key);
  }

  /** The times of everything made in every space, read again from the files the devices keep them in. */
  private async readCreatedTimes() {
    const created: Record<string, number> = {};
    for (const [space, fs] of this.fs.all()) {
      for (const [path, time] of await readCreated(fs).catch(() => new Map<string, number>())) created[inSpace(space, path)] = time;
    }
    this.set({ created });
  }

  /**
   * Keeps when things were made, by path in the app: when their files were written, so that a
   * thing just made was made and last written at the same moment; or the time given.
   */
  private async madeNow(paths: string[], at?: Date) {
    const times: Record<string, number> = {};
    for (const path of paths) {
      const { fs, local } = this.at(path);
      const written = at ? undefined : (await fs.stat?.(local).catch(() => null))?.modified;
      const time = at?.getTime() ?? written ?? Date.now();
      await markCreated(fs, this.deviceId, { [local]: time }).catch(() => undefined);
      times[path.toLowerCase()] = time;
    }
    this.set({ created: { ...times, ...this.snapshot.created } });
    for (const path of paths) if (!isQuickNote(path)) this.placeInOrder(path);
  }

  /** A rename or a move in a space: what was made at `from` keeps its time at `to`, with what is under it. */
  private async carryMade(from: string, to: string) {
    const { fs, local } = this.at(from);
    await carryCreated(fs, this.deviceId, local, localPath(to)).catch(() => undefined);
    await this.readCreatedTimes();
  }

  /** Works out once when the things in a folder were made, where the app did not keep it, and keeps it. */
  private async guessCreatedIn(key: string) {
    const space = key === '' ? null : spaceOf(key);
    const top = space ? (this.snapshot.spaces.find((each) => each.id === space)?.tree ?? []) : this.snapshot.tree;
    const local = localPath(key);
    const nodes: TreeNode[] = [];
    const visit = (list: TreeNode[]) => {
      for (const node of list) {
        nodes.push(node);
        if (node.children) visit(node.children);
      }
    };
    visit(local === '' ? top : (findNode(top, key)?.children ?? []));
    const missing = nodes.filter((node) => this.snapshot.created[node.path.toLowerCase()] === undefined);
    if (missing.length === 0 || !this.deviceId) return;
    const fs = this.fs.of(space);
    const guessed = await guessCreated(fs, this.deviceId, missing.map((node) => {
      // A collection was made about when its oldest file was written.
      const written = this.snapshot.collections[node.path]?.written?.first ?? node.modified;
      return { path: localPath(node.path), ...(written !== undefined && { modified: written }) };
    })).catch(() => ({}));
    const times = Object.fromEntries(Object.entries(guessed).map(([path, time]) => [inSpace(space, path), time]));
    this.set({ created: { ...times, ...this.snapshot.created } });
  }

  /** Remembers how a board is looked at: as columns or a list, and which phase. */
  lookAtBoard(path: string, look: BoardLook) {
    const prev = this.snapshot.boardLooks[path];
    this.set({ boardLooks: { ...this.snapshot.boardLooks, [path]: look } });
    // Typing in the search box only changes transient `filter.text`, which saveWorkspace strips anyway.
    const samePersisted =
      prev !== undefined &&
      JSON.stringify({ ...prev, filter: prev.filter && { ...prev.filter, text: '' } }) ===
        JSON.stringify({ ...look, filter: look.filter && { ...look.filter, text: '' } });
    if (!samePersisted) this.saveWorkspace();
  }

  /** Remembers how Tasks is looked at: whose work, what it is filtered by and whether No date is unfolded. */
  lookAtTasks(look: TasksLook) {
    const prev = this.snapshot.tasksLook;
    this.set({ tasksLook: look });
    const samePersisted =
      JSON.stringify({ ...prev, choices: { ...prev.choices, text: '' } }) ===
      JSON.stringify({ ...look, choices: { ...look.choices, text: '' } });
    if (!samePersisted) this.saveWorkspace();
  }

  /** Remembers how Calendar is looked at. */
  lookAtCalendar(look: CalendarLook) {
    this.set({ calendarLook: look });
    this.saveWorkspace();
  }

  /** Remembers what a label's view is filtered by besides its label, as a list's filter is remembered. */
  lookAtLabel(label: string, filter: PlaceChoices) {
    const prev = this.snapshot.labelLooks[label];
    const { [label]: _was, ...rest } = this.snapshot.labelLooks;
    this.set({ labelLooks: choosesAnything(filter) ? { ...rest, [label]: filter } : rest });
    const samePersisted =
      prev !== undefined &&
      JSON.stringify({ ...prev, text: '' }) === JSON.stringify({ ...filter, text: '' });
    if (!samePersisted) this.saveWorkspace();
  }

  /** What a board is filtered by, its other looks kept: from a phone's sheet, which the board does not hold. */
  filterBoard(path: string, filter: PlaceChoices) {
    this.lookAtBoard(path, { ...(this.snapshot.boardLooks[path] ?? { view: 'board' }), filter });
  }

  /**
   * Remembers what a task list is filtered by, and the text searched for until the app closes, and
   * the section picked; `look` changes what it gives, `section: undefined` goes back to All. A
   * filter that asks nothing is forgotten.
   */
  lookAtList(path: string, look: ListLook) {
    const { [path]: was, ...rest } = this.snapshot.listLooks;
    const now = { ...was, ...look };
    const kept: ListLook = { ...(now.filter && choosesAnything(now.filter) && { filter: now.filter }), ...(now.section !== undefined && { section: now.section }) };
    this.set({ listLooks: Object.keys(kept).length > 0 ? { ...rest, [path]: kept } : rest });
    const samePersisted =
      was !== undefined &&
      JSON.stringify({ ...was, filter: was.filter && { ...was.filter, text: '' } }) ===
        JSON.stringify({ ...kept, filter: kept.filter && { ...kept.filter, text: '' } });
    if (!samePersisted) this.saveWorkspace();
  }

  /** Remembers how a keys file is looked at: as a table or as its text. */
  lookAtKeys(path: string, look: KeysLook) {
    this.set({ keysLooks: { ...this.snapshot.keysLooks, [path]: look } });
    this.saveWorkspace();
  }

  /** Remembers how a collection's table is looked at: the view, the sort, the group and the columns. */
  /** Where an app's tab is now: its module and its screen, none for Home; or its files shown or hidden in the sidebar. */
  lookAtApp(folder: string, look: AppLook) {
    this.set({ appLooks: { ...this.snapshot.appLooks, [folder]: look } });
    this.saveWorkspace();
  }

  lookAtCollection(dir: string, look: CollectionLook) {
    this.set({ collectionLooks: { ...this.snapshot.collectionLooks, [dir]: look } });
    this.saveWorkspace();
  }

  /** Changes a collection's schema (its views, for now) and writes its file. Returns a message when it cannot be written. */
  async changeSchema(dir: string, change: (schema: Schema) => Schema): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    if (!collection) return t('error.record');
    const schema = change(collection.schema);
    if (schema === collection.schema) return null;
    try {
      await this.saveSchemaAt(dir, schema);
    } catch (error) {
      return error instanceof Error ? error.message : t('error.record');
    }
    this.setCollection(dir, (current) => ({ ...current, schema }));
    return null;
  }

  /**
   * Writes what the Fields window changed: the schema, and the records that have a choice renamed,
   * each read with the new schema so that a value of a field taken out stays in its file. The
   * collection is read again, its records as the new schema reads them. Returns a message when it
   * cannot be written.
   */
  async saveFields(dir: string, schema: Schema, renames: ChoiceRenames, rules?: string): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    if (!collection) return t('error.record');
    await this.settle();
    try {
      await this.saveSchemaAt(dir, schema);
      // The rules file beside it, written as typed: the Fields window writes none with a mistake.
      // Where they last stopped goes with them.
      if (rules !== undefined) {
        await this.fs.writeText(rulesPath(dir), rules);
        this.clearStop(dir);
      }
      if (Object.keys(renames).length > 0) {
        for (const { path } of collection.records) {
          const record = parseRecord(await this.fs.readText(path), schema, path);
          const values = renameChoices(record.values, renames);
          if (values === record.values) continue;
          await this.fs.writeText(path, serializeRecord({ ...record, values }, schema));
          // Open as a note too, it is read again when its tab is opened.
          this.disk.delete(path);
          this.states.delete(path);
        }
      }
    } catch (error) {
      return error instanceof Error ? error.message : t('error.record');
    }
    await this.reloadCollection(dir);
    return null;
  }

  /**
   * Writes an import into a collection: its schema with the fields and choices the import adds,
   * then the records it adds and the ones it changes. The collection is read again. Returns a
   * message when it cannot be written.
   */
  async importRecords(dir: string, plan: ImportPlan): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    if (!collection) return t('error.record');
    await this.settle();
    const saves: { ran: SaveRun; record: string }[] = [];
    try {
      if (serializeSchema(plan.schema) !== serializeSchema(collection.schema)) await this.saveSchemaAt(dir, plan.schema);
      const { fs } = this.at(dir);
      const target = this.own({ ...collection, schema: plan.schema });
      const mapped = new Set(plan.mapped);
      const others = Object.values(this.snapshot.collections).filter((c) => c.dir !== dir);
      // The collection's rules run on each record as it is saved, on the space as it was before.
      const world = savesOf(collection.rules).length > 0 ? this.ruleSpace(dir) : undefined;
      const shaped = { ...collection, schema: plan.schema };
      for (const input of plan.added) {
        // The fields no column goes to take their defaults, the next number counting the rows before.
        const given = input.values ?? {};
        const made = computerFor({ ...collection, schema: plan.schema, records: target.records }, others, this.snapshot.boards, dayIn(new Date())).defaults(dir, given, this.snapshot.me?.name || undefined);
        for (const key of mapped) if (!(key in given)) delete made[key];
        const id = newRecordId();
        const ran = world ? this.onSave(dir, recordWith(shaped, id, made), null, world) : null;
        const record = await addCollectionRecord(fs, target, { ...input, values: ran ? ran.values : made }, id);
        target.records = [...target.records, record];
        if (ran) saves.push({ ran, record: recordTitle(record) });
      }
      for (const change of plan.updated) {
        const record = collection.records.find((r) => r.id === change.id);
        if (!record) continue;
        const ran = world ? this.onSave(dir, { ...record, values: { ...record.values, ...change.values } }, record, world) : null;
        await updateCollectionRecord(fs, target.schema, { ...record, path: localPath(record.path) }, { values: ran ? ran.values : change.values, ...(change.body !== undefined && { body: change.body }) });
        this.disk.delete(record.path);
        this.states.delete(record.path);
        if (ran) saves.push({ ran, record: recordTitle(record) });
      }
    } catch (error) {
      await this.reloadCollection(dir);
      return error instanceof Error ? error.message : t('error.record');
    }
    await this.reloadCollection(dir);
    if (saves.length > 0) await this.afterSave(dir, saves);
    return null;
  }

  /**
   * Makes the collection a block of `dir`'s record screen looks for, which is not there, from the
   * template of its name and linked to `dir`. Numbered when its name is taken, the block points at
   * it. Returns a message when it cannot be made.
   */
  async createLinked(dir: string, target: string): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    if (!collection) return t('error.create');
    let shown: string;
    try {
      const { fs, space } = this.at(dir);
      const own = toSpace(space)(target);
      const made = own === null ? null : await createLinkedCollection(fs, this.own(collection), own);
      if (!made) return t('error.create');
      shown = inSpace(space, made);
      if (shown !== target) await this.saveSchemaAt(dir, retargetLinks(collection.schema, target, shown));
    } catch (error) {
      return error instanceof Error ? error.message : t('error.create');
    }
    this.changedHere();
    await this.refreshTree();
    this.placed?.(dirname(shown), shown);
    return null;
  }

  /** The onboarding note was closed on this device; kept in the workspace. */
  private welcomeClosed = false;

  /** The onboarding note's text: a phone's says where things are on a phone. */
  private welcomeText(): string {
    return this.touch ? welcomePhone : welcomeComputer;
  }

  /** Opens the onboarding note, from Search: written first, with this version's text. */
  async openWelcome() {
    await this.personal.writeText(WELCOME_NOTE, this.welcomeText());
    await this.open(WELCOME_NOTE);
  }

  /** What is on screen was seen now: Recent lists it first. The views over everything are not in it. */
  seen(id: string) {
    if (VIEWS.has(id)) return;
    this.setRecent(seenNow(this.snapshot.recent, id, Date.now()));
  }

  /** What moved or was renamed keeps its place in Recent under its new tab, open or not. */
  private moveRecent(from: string, to: string) {
    const recent = seenMoved(this.snapshot.recent, from, to);
    if (recent !== this.snapshot.recent) this.setRecent(recent);
  }

  private setRecent(recent: Seen[]) {
    this.set({ recent });
    saveRecent(recent);
  }

  /** A board's, a task list's or a keys file's look goes with it when it moves, and its star. */
  private moveLook(from: string, to: string) {
    this.moveStars(from, to);
    const { [from]: look, ...rest } = this.snapshot.boardLooks;
    if (look) this.set({ boardLooks: { ...rest, [to]: look } });
    const { [from]: listLook, ...lists } = this.snapshot.listLooks;
    if (listLook) this.set({ listLooks: { ...lists, [to]: listLook } });
    const { [from]: keysLook, ...others } = this.snapshot.keysLooks;
    if (keysLook) this.set({ keysLooks: { ...others, [to]: keysLook } });
    // A folder keeps its order, and so does every folder in it.
    const folders = Object.entries(this.snapshot.folderLooks);
    if (folders.some(([key]) => key === from || key.startsWith(`${from}/`))) {
      this.set({ folderLooks: Object.fromEntries(folders.map(([key, value]) => [key === from || key.startsWith(`${from}/`) ? to + key.slice(from.length) : key, value])) });
    }
  }

  /** Desktop: asks for the notes folder and opens it. Open notes are saved and closed first. A folder in OneDrive is asked about with `ask`. */
  async chooseFolder(ask: AskOneDrive) {
    if (!this.parent || !(await chooseVaultFolder(ask))) return;
    await this.reopen();
  }

  /** Desktop: goes back to the default folder and opens it. */
  async useDefaultFolder() {
    if (!this.parent) return;
    await useDefaultVaultFolder();
    await this.reopen();
  }

  private async reopen() {
    const parent = this.parent!;
    await this.flush();
    this.dispose();
    this.set({ tabs: [], tree: [], quick: [], quickTexts: {}, titles: {} });
    await this.start(parent);
  }

  /**
   * Who the user is: a name and an email, either free to be empty; the id is made with the
   * first start and does not change, but for signing in to a server (`takeAccount`). Kept in
   * the personal space, so that every device has it.
   */
  saveProfile(name: string, email: string) {
    const me = this.snapshot.me;
    if (!me) return;
    const { name: _n, email: _e, ...rest } = me;
    noteEmailChange(me.email ?? '', email.trim());
    this.keepMe({ ...rest, ...(name.trim() && { name: name.trim() }), ...(email.trim() && { email: email.trim() }) }, name.trim() !== (me.name ?? ''));
  }

  /**
   * Signed in to a server, or set it up: this device takes the account's id, so that the person
   * is one in every space and what is given to them stays theirs (design/server.md, section 6);
   * Profile's name and email, where empty, are the account's.
   */
  takeAccount(account: { id?: string | undefined; name: string; email: string }) {
    const me = this.snapshot.me;
    if (!me) return;
    const next = fillMe(account.id && account.id !== me.id ? { ...me, id: account.id } : me, account.name, account.email);
    if (next !== me) this.keepMe(next);
  }

  /** `renamed` when the person just typed the name, which then wins over any a server has. */
  private keepMe(me: Me, renamed = false) {
    const was = this.snapshot.me;
    this.set({ me, saved: false });
    this.writeSettings(ME_FILE, was ? serializeMe(was) : '', serializeMe(me), () => saveMe(this.personal, me));
    // The spaces and the servers have the person as they are now.
    this.meetSpaces();
    this.tellServers(renamed);
  }

  /**
   * The person's picture, made from an image they picked (`squarePicture`), or none: kept in the
   * personal space beside them, so that every device of theirs has it; written into the spaces
   * with their row (`meetSpaces`) and onto the servers they are on (`tellServers`).
   */
  async setPicture(picture: Blob | null) {
    const me = this.snapshot.me;
    if (!me) return;
    const { picture: _p, ...rest } = me;
    if (picture) {
      await this.personal.writeBlob(MY_PICTURE, picture);
      this.keepMe({ ...rest, picture: await sha256(picture) });
    } else {
      await this.personal.remove(MY_PICTURE).catch(() => undefined);
      this.keepMe(rest);
    }
  }

  /** A file of the personal space, as a picture is read. */
  readPersonalFile = (path: string) => this.personal.readBlob(path);

  /** A file of a space on this device, as a person's picture there is read. */
  readSpaceFile = (space: string, path: string): Promise<Blob> => {
    const opened = this.opened.get(space);
    return opened ? opened.fs.readBlob(path) : Promise.reject(new Error('Not here'));
  };

  /**
   * Tells every server this device is signed in to the person's name, email and picture, where its
   * own are others; a name or an email another device gave the account meanwhile is taken into
   * Profile instead (`nameToSettle`, `emailToSettle`). A server older than this, out of reach or
   * signed out of, is left as it is, and told the next time the app opens or reaches it.
   */
  tellServers(renamed = false) {
    const me = this.snapshot.me;
    if (!me) return;
    for (const server of knownServers()) {
      void (async () => {
        if (!(await serverKey(server.url))) return;
        const account = serverAccount(server.url);
        const { name, email, picture: there } = await account.me();
        // Changed here while the server was asked: that change tells it itself.
        if (this.snapshot.me !== me) return;
        const settle = nameToSettle(me.name, renamed ? name : server.name, name);
        const mail = emailToSettle(me.email ?? '', server, email);
        noteEmail(server.url, email);
        if (settle === 'take' || mail === 'take') {
          if (settle === 'take') noteName(server.url, name);
          if (mail === 'take') noteEmailChange(me.email ?? '', email);
          // Kept, it tells the servers again, the picture with it.
          return this.keepMe({ ...me, ...(settle === 'take' && { name }), ...(mail === 'take' && { email }) }, renamed);
        }
        if (mail === 'tell') {
          await account.setEmail(me.email!).then(
            (told) => noteEmail(server.url, told.email),
            (error: unknown) => error instanceof ServerError && error.code === 'email-taken' && noteEmailTaken(server.url, me.email!),
          );
        }
        // A server older than names says no; the picture goes all the same.
        if (settle === 'tell') await account.setName(me.name!).then((told) => noteName(server.url, told.name), () => undefined);
        else noteName(server.url, name);
        if (there === undefined || there === (me.picture ?? null)) return;
        if (me.picture) await account.setPicture(await this.personal.readBlob(MY_PICTURE));
        else await account.removePicture();
      })().catch(() => undefined);
    }
  }

  /** Who what is done here on a card is written as: the name, none while it is empty, and the id of the person (design/activity.md 3.1). */
  private get by(): Actor | undefined {
    const me = this.snapshot.me;
    return me ? { ...(me.name && { name: me.name }), id: me.id } : undefined;
  }

  /**
   * Picks up what changed outside the app: notes that were added, renamed or removed, and open
   * notes whose file was edited in another program.
   */
  async rescan(only?: string | null) {
    if (!this.snapshot.ready) return;
    await this.flush();
    for (const path of this.snapshot.tabs) {
      if (only !== undefined && (spaceOfTab(path) ?? PERSONAL) !== (only ?? PERSONAL)) continue;
      // A note with edits that are not saved yet keeps them; they are written on the next save.
      if (!isNote(path) || this.pending.has(path)) continue;
      let text: string;
      try {
        text = await this.fs.readText(path);
      } catch {
        continue;
      }
      const known = this.disk.get(path);
      if (text === known) continue;
      // The text it had here is kept, whatever the other program did to it.
      if (known !== undefined) await this.keep(path, known, true);
      this.disk.set(path, text);
      const view = path === this.snapshot.active ? this.editor?.view : undefined;
      if (!view) {
        // Not on screen: it is read again when its tab is opened.
        this.states.delete(path);
        continue;
      }
      void this.readWritten(path);
      this.external = true;
      try {
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: Math.min(view.state.selection.main.head, text.length) },
        });
      } finally {
        this.external = false;
      }
    }
    await this.refreshTree(only);
  }

  /** Writes every unsaved note, task list, board and keys file. */
  private async settle() {
    await this.flush();
    await this.taskWrites;
  }

  /** The readings of the tree asked for, one after another; the one waiting to begin, with the spaces it reads. */
  private refreshes: Promise<void> = Promise.resolve();
  private waitingRefresh: { spaces: 'all' | Set<string>; done: Promise<void> } | null = null;

  /**
   * Reads the trees again, with every task list, board, keys file and collection and the trash:
   * of one space, `only` (null for the personal one), after its sync turn, or of all of them.
   * Readings go one after another, each showing what it read; one asked for while another waits
   * to begin is taken into that one. While the app opens, its reading has what is there: the tree
   * is read again once it is done.
   */
  private refreshTree(only?: string | null): Promise<void> {
    if (this.opening) {
      this.refreshLater = true;
      return Promise.resolve();
    }
    const key = only === undefined ? null : (only ?? PERSONAL);
    const waiting = this.waitingRefresh;
    if (waiting) {
      if (key === null) waiting.spaces = 'all';
      else if (waiting.spaces !== 'all') waiting.spaces.add(key);
      return waiting.done;
    }
    const next: { spaces: 'all' | Set<string>; done: Promise<void> } = { spaces: key === null ? 'all' : new Set([key]), done: Promise.resolve() };
    next.done = this.refreshes.then(() => {
      this.waitingRefresh = null;
      return this.readAgain(next.spaces);
    });
    this.waitingRefresh = next;
    this.refreshes = next.done.catch(() => undefined);
    return next.done;
  }

  /** Reads the spaces again, `'all'` or those named, and shows them; the others stay as they are shown. */
  private async readAgain(spaces: 'all' | ReadonlySet<string>) {
    const reads = (key: string) => spaces === 'all' || spaces.has(key);
    const mine = (path: string) => reads(spaceOf(path) ?? PERSONAL);
    await this.settle();
    const edits = new Map(this.edits);
    const before = this.snapshot;
    const { tree, notes: quick } = reads(PERSONAL) ? splitQuickTree(await this.treeOf(this.personal)) : { tree: before.tree, notes: before.quick };
    const quickOrder = reads(PERSONAL) ? await loadQuickOrder(this.personal) : before.quickOrder;
    const views = await this.spaceViews(reads);
    const readNodes = [...(reads(PERSONAL) ? tree : []), ...views.filter((view) => reads(view.id)).flatMap((view) => view.tree)];
    const read = await this.readLists(readNodes, reads(PERSONAL));
    const trash = await this.readTrash(reads);
    const filters = reads(PERSONAL) ? await loadFilters(this.personal) : before.filters;
    const favorites = reads(PERSONAL) ? await loadFavorites(this.personal) : before.favorites;
    const orders = reads(PERSONAL) ? await loadOrders(this.personal) : before.orders;
    const calendarChoice = reads(PERSONAL) ? await loadCalendarChoice(this.personal) : before.calendarChoice;
    const labels = { ...before.labels, ...(await this.readLabels(reads)) };
    const seen = { ...before.seen, ...(await this.readSeen(reads, this.snapshot.me?.id)) };
    const space = reads(PERSONAL) ? await loadSpace(this.personal) : before.space;
    const profile = reads(PERSONAL) ? await loadMe(this.personal) : null;
    const now = this.snapshot;
    // Profile as another device changed it, this one keeping its id; not over a change made here meanwhile.
    const me = profile && now.me && now.me === before.me && serializeMe({ ...profile, id: now.me.id }) !== serializeMe(now.me) ? { ...profile, id: now.me.id } : now.me;
    // A list, a board or a keys file changed here while it was read stays as it is shown: it is
    // being written, and what was read is older. Those of the spaces not read again stay too.
    const fresh = <T>(got: Record<string, T>, shown: Record<string, T>) => ({
      ...Object.fromEntries(Object.entries(shown).filter(([path]) => !mine(path))),
      ...Object.fromEntries(Object.entries(got).map(([path, value]) => [path, path in shown && this.edits.get(path) !== edits.get(path) ? shown[path]! : value])),
    });
    const everything = [...tree, ...quick, ...views.flatMap((view) => view.tree)];
    // A quick note being typed keeps the title it has now.
    const typed = Object.fromEntries([...this.pending.keys()].filter((path) => path in now.titles).map((path) => [path, now.titles[path]!]));
    this.set({
      tree,
      quick,
      quickOrder,
      spaces: views,
      titles: { ...titlesOf(everything), ...typed },
      tasks: fresh(read.tasks, now.tasks),
      sections: fresh(read.sections, now.sections),
      boards: fresh(read.boards, now.boards),
      keys: fresh(read.keys, now.keys),
      collections: freshenAll({ ...Object.fromEntries(Object.entries(now.collections).filter(([dir]) => !mine(dir))), ...read.collections }),
      trash: [...now.trash.filter((item) => !mine(item.path)), ...trash].sort((a, b) => b.deleted.localeCompare(a.deleted)),
      filters,
      favorites,
      orders,
      calendarChoice,
      labels,
      seen,
      space,
      me,
    });
    if (me !== now.me) {
      noteEmailChange(now.me?.email ?? '', me?.email ?? '');
      this.meetSpaces();
      this.tellServers();
    }
    if (reads(PERSONAL)) void this.readQuickTexts();
    await this.recountFiles();
    // Times of things made on other devices come with their files, and what they carry with the personal space's.
    void this.readCreatedTimes();
    if (reads(PERSONAL)) void this.takeCarried().then(() => this.carry());
  }

  /** A task list, a board or a keys file was changed here. */
  private edited(path: string) {
    this.edits.set(path, (this.edits.get(path) ?? 0) + 1);
  }

  /** The personal space's files, for sync; null until it is open and read. */
  get vault(): VaultFs | null {
    return this.snapshot.ready && !this.snapshot.reading.has(PERSONAL) ? this.personal : null;
  }

  /** Before a turn of sync: everything waiting is written, so that the turn takes it along. */
  beforeSync(): Promise<void> {
    return this.settle();
  }

  /**
   * After a turn of sync: tabs follow what moved on another device and close for what was
   * deleted there, and everything it changed is read again.
   */
  async afterSync(report: SyncReport, space: string | null = null) {
    if (!this.snapshot.ready) return;
    // The report has the space's own paths; the tabs have the app's.
    const app = fromSpace(space);
    for (const { from, to } of report.followed) {
      if (to.startsWith('.scrawl/trash/')) await this.detach(tabOf(app(from)));
      else await this.follow(app(from), app(to));
    }
    for (const path of report.removedHere) await this.detach(tabOf(app(path)));
    // What this person no longer sees went from this device: its tabs close, a folder's all of them (design/permissions.md 2.4).
    for (const path of report.hidden) {
      const gone = app(path);
      for (const tab of this.snapshot.tabs) {
        const file = pathOf(tab) ?? collectionPathOf(tab) ?? appPathOf(tab);
        if (file !== null && (file === gone || file.startsWith(`${gone}/`))) await this.detach(tab);
      }
    }
    const changed = [report.downloaded, report.merged, report.conflicts, report.moved, report.removedHere, report.hidden, report.renamed, report.folders].some((paths) => paths.length > 0);
    // Only this space changed: the others are not read again.
    if (changed) await this.rescan(space);
    // The personal space's first turn has brought its filters, if it has any: the ready ones given
    // before are taken away now, once, where they were not yet (design/tasks.md 8.3).
    if (space === null) {
      const left = await clearPresetFilters(this.personal, (id) => isFavorite(this.snapshot.favorites, { filter: id })).catch(() => null);
      if (left) this.set({ filters: left, tabs: this.snapshot.tabs.filter((id) => filterOf(id) === null || left.some((each) => each.id === filterOf(id))) });
    }
  }

  /** A file moved by sync: its tab and editing state go with it. */
  private async follow(from: string, to: string) {
    const state = this.states.get(from);
    if (state) {
      this.states.delete(from);
      this.states.set(to, state);
    }
    const onDisk = this.disk.get(from);
    if (onDisk !== undefined) {
      this.disk.delete(from);
      this.disk.set(to, onDisk);
    }
    const record = this.records.get(from);
    if (record !== undefined) {
      this.records.delete(from);
      this.records.set(to, record);
    }
    if (from.endsWith('.md')) {
      await this.moveHistory(from, to);
      this.versionedAt.delete(from);
    }
    this.moveLook(from, to);
    const [tab, target] = [tabOf(from), tabOf(to)];
    this.moveRecent(tab, target);
    const { tabs, active } = this.snapshot;
    if (!tabs.includes(tab)) return;
    this.set({ tabs: tabs.map((each) => (each === tab ? target : each)), active: active === tab ? target : active });
    this.saveWorkspace();
  }

  /** Reads Inbox and every other task list, every board, every keys file and every collection in the vault. */
  private async readLists(tree: TreeNode[], withInbox = true): Promise<Pick<Snapshot, 'tasks' | 'sections' | 'boards' | 'keys' | 'collections'>> {
    const paths = withInbox ? [INBOX_TASKS] : [];
    const boardPaths: string[] = [];
    const keysPaths: string[] = [];
    const collectionDirs: string[] = [];
    const visit = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'tasks') paths.push(node.path);
        else if (node.kind === 'board') boardPaths.push(node.path);
        else if (node.kind === 'keys') keysPaths.push(node.path);
        else if (node.kind === 'collection') collectionDirs.push(node.path);
        else if (node.kind === 'folder') visit(node.children ?? []);
      }
    };
    visit(tree);
    // The text read is kept, to tell later whether the file changed there since. A file that
    // cannot be read now, as it is being written, keeps what is shown of it: shown empty, it
    // would be written empty with the next change. One not shown yet is empty until it is read.
    const read = async (path: string) => {
      const text = await this.fs.readText(path).catch(() => null);
      if (text !== null) this.records.set(path, text);
      return text;
    };
    const { tasks, sections, boards: shownBoards, keys: shownKeys } = this.snapshot;
    const lists = await Promise.all(
      paths.map(async (path) => {
        const text = await read(path);
        return [path, text === null && path in tasks ? { tasks: tasks[path]!, sections: sections[path] ?? [] } : this.parseListAt(path, text ?? '')] as const;
      }),
    );
    const boards = await Promise.all(
      boardPaths.map(async (path) => {
        const text = await read(path);
        return [path, text === null && path in shownBoards ? shownBoards[path]! : this.parseBoardAt(path, text ?? '')] as const;
      }),
    );
    const keys = await Promise.all(keysPaths.map(async (path) => [path, (await read(path)) ?? shownKeys[path] ?? ''] as const));
    // A collection that cannot be read (its schema file gone meanwhile) is left out, not shown broken.
    const collections = await Promise.all(collectionDirs.map(async (dir) => [dir, await this.loadCollectionAt(dir).catch(() => null)] as const));
    const loaded = Object.fromEntries(collections.filter((entry): entry is readonly [string, Collection] => entry[1] !== null));
    return {
      tasks: Object.fromEntries(lists.map(([path, list]) => [path, list.tasks])),
      sections: Object.fromEntries(lists.map(([path, list]) => [path, list.sections])),
      boards: Object.fromEntries(boards),
      keys: Object.fromEntries(keys),
      collections: freshenAll(loaded),
    };
  }

  // ---------- collections ----------

  // A task list, a board or a collection holds the paths of its notes, cards and collections as
  // its space's own; in the app they carry the space. A link to another space is left out as it
  // is written, having no place in the file (see `spaces.ts` in core).

  private parseListAt(path: string, text: string): ReturnType<typeof parseList> {
    const list = parseList(text);
    return { ...list, tasks: rebaseTasks(list.tasks, fromSpace(spaceOf(path))) };
  }

  private serializeListAt(path: string, list: Parameters<typeof serializeList>[0]): string {
    return serializeList({ ...list, tasks: rebaseTasks(list.tasks, toSpace(spaceOf(path))) });
  }

  private parseBoardAt(path: string, text: string): Board {
    return rebaseBoard(parseBoard(text), fromSpace(spaceOf(path)));
  }

  private serializeBoardAt(path: string, board: Board): string {
    return serializeBoard(rebaseBoard(board, toSpace(spaceOf(path))));
  }

  /** A collection as its space's files have it: its own paths, its links to another space left out. */
  private own(collection: Collection): Collection {
    return rebaseCollection(collection, toSpace(spaceOf(collection.dir)));
  }

  private async loadCollectionAt(dir: string): Promise<Collection> {
    const { fs, space, local } = this.at(dir);
    return rebaseCollection(await loadCollection(fs, local), fromSpace(space));
  }

  private saveSchemaAt(dir: string, schema: Schema): Promise<void> {
    const { fs, space, local } = this.at(dir);
    return saveSchema(fs, local, rebaseSchema(schema, toSpace(space)));
  }

  /** Reads a collection again, after its files changed on disk. */
  private async reloadCollection(dir: string) {
    const loaded = await this.loadCollectionAt(dir).catch(() => null);
    if (!loaded || !(dir in this.snapshot.collections)) return;
    this.set({ collections: freshenAll({ ...this.snapshot.collections, [dir]: loaded }) });
  }

  /** Changes a collection as it is held; every link to its records shows their names as they are now. */
  private setCollection(dir: string, change: (collection: Collection) => Collection) {
    const current = this.snapshot.collections[dir];
    if (!current) return;
    this.set({ collections: freshenAll({ ...this.snapshot.collections, [dir]: change(current) }) });
  }

  /**
   * A collection's folder went from `from` to `to`: links in every collection point there now, its
   * records open as notes follow their files with their history, and its tab and look go along.
   */
  private async recollect(from: string, to: string) {
    await this.carryMade(from, to);
    const records = this.snapshot.collections[from]?.records ?? [];
    for (const record of records) {
      const target = `${to}${record.path.slice(from.length)}`;
      if (this.snapshot.tabs.includes(record.path)) await this.follow(record.path, target);
      else {
        await this.moveHistory(record.path, target);
        this.moveRecent(record.path, target);
      }
    }
    await this.retargetSchemas(from, to);
    // Boards' links and tasks about its records follow it too.
    for (const path of Object.keys(this.snapshot.boards)) this.changeBoard(path, (board) => retargetBoardLinks(board, from, to));
    for (const list of Object.keys(this.snapshot.tasks)) this.changeList(list, (current) => relinkTaskRecords(current, from, to));
    const { [from]: look, ...looks } = this.snapshot.collectionLooks;
    this.moveStars(from, to);
    const [tab, target] = [collectionTab(from), collectionTab(to)];
    this.moveRecent(tab, target);
    const { tabs, active } = this.snapshot;
    this.set({
      collectionLooks: look ? { ...looks, [to]: look } : looks,
      tabs: tabs.map((each) => (each === tab ? target : each)),
      active: active === tab ? target : active,
    });
    await this.renameInRules(from, to);
    await this.refreshTree(spaceOf(to));
    this.saveWorkspace();
    this.relinkLater(from, to);
  }

  /** The rules of the space that name what went from `from` to `to`, or what is in it, name it as it is called now. */
  private async renameInRules(from: string, to: string) {
    const [was, now] = [this.at(from), this.at(to)];
    if (was.space === now.space) await renameInRules(now.fs, was.local, now.local).catch(() => undefined);
  }

  /** The collection or the board at `from` went to `to`: links, linked-record blocks and rollups in every collection point there now. */
  private async retargetSchemas(from: string, to: string) {
    for (const [dir, collection] of Object.entries(this.snapshot.collections)) {
      const schema = retargetLinks(collection.schema, from, to);
      if (schema !== collection.schema) await this.saveSchemaAt(dir === from ? to : dir, schema).catch(() => undefined);
    }
  }

  /** Gives a collection a name; its folder is renamed. Returns a message when the name cannot be used. */
  async renameCollection(dir: string, name: string): Promise<string | null> {
    const done = this.renamedHere(await this.renamedCollection(dir, name));
    return 'error' in done ? done.error : null;
  }

  /** Renames a collection; returns its folder after, or why it cannot be. */
  private async renamedCollection(dir: string, name: string): Promise<{ path: string } | { error: string }> {
    await this.settle();
    try {
      const { fs, space, local } = this.at(dir);
      const target = inSpace(space, await renameCollectionDir(fs, local, name));
      if (target !== dir) await this.recollect(dir, target);
      return { path: target };
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.rename') };
    }
  }

  /** Moves a collection's folder into `folder` of its space; a move to another space is not made here. */
  async moveCollection(dir: string, folder: string): Promise<string | undefined> {
    const source = this.at(dir);
    const into = this.at(folder);
    if (source.space !== into.space) return;
    await this.settle();
    const target = inSpace(source.space, await moveCollectionDir(source.fs, source.local, into.local));
    if (target !== dir) await this.recollect(dir, target);
    return target;
  }

  /**
   * Adds a record to a collection, as a file of its own named after its id; its collection's rules
   * run as it is saved. From the form, `form` gives the id it showed and what its onChanges added
   * as it was typed in, written with it. Returns a message when it cannot be made.
   */
  async addRecord(dir: string, input: NewRecord, form?: FormSave): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    if (!collection) return t('error.create');
    const id = form?.id ?? newRecordId();
    const ran = this.withDrafted(dir, id, input.values ?? {}, this.onSave(dir, recordWith(collection, id, input.values ?? {}), null, this.ruleSpaceWith(dir, form?.drafted), { changes: !form?.drafted }), form?.drafted);
    let made: CollectionRecord;
    try {
      const { fs, space } = this.at(dir);
      const written = await addCollectionRecord(fs, this.own(collection), ran ? { ...input, values: ran.values } : input, id);
      made = { ...written, path: inSpace(space, written.path) };
      this.setCollection(dir, (current) => ({ ...current, records: [...current.records, made] }));
    } catch (error) {
      return error instanceof Error ? error.message : t('error.create');
    }
    if (ran) await this.afterSave(dir, [{ ran, record: recordTitle(made) }]);
    return null;
  }

  /**
   * Changes a record and writes its file, which stays where it is; its collection's rules run as it
   * is saved, and what the form's onChanges added is written with it. Returns a message when it
   * cannot be saved.
   */
  async updateRecord(dir: string, id: string, patch: RecordPatch, form?: FormSave): Promise<string | null> {
    const collection = this.snapshot.collections[dir];
    const record = collection?.records.find((r) => r.id === id);
    if (!collection || !record) return t('error.record');
    const values = { ...record.values, ...(patch.values ?? {}) };
    const ran = this.withDrafted(dir, id, values, this.onSave(dir, { ...record, values }, record, this.ruleSpaceWith(dir, form?.drafted), { changes: !form?.drafted }), form?.drafted);
    if (ran) patch = { ...patch, values: ran.values };
    try {
      const { fs, space } = this.at(dir);
      const written = await updateCollectionRecord(fs, this.own(collection).schema, { ...record, path: localPath(record.path) }, patch);
      const next = { ...written, path: inSpace(space, written.path) };
      // Open as a note too, it is read again when its tab is opened.
      this.disk.delete(next.path);
      this.states.delete(next.path);
      this.setCollection(dir, (current) => ({ ...current, records: current.records.map((r) => (r.id === id ? next : r)) }));
      if (ran) await this.afterSave(dir, [{ ran, record: recordTitle(next) }]);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : t('error.record');
    }
  }

  /**
   * Moves a record's file to the trash, with the files only it used, and its lines, which are shown
   * with it there and come back with it (design/app-home.md 4.2); the interface asks first.
   */
  async trashRecord(dir: string, record: CollectionRecord) {
    await this.settle();
    const collection = this.snapshot.collections[dir];
    const lines = new Map(
      (collection ? linesBlocks(collection.schema, (path) => this.snapshot.collections[path]) : []).flatMap(({ source }) => linkedRecords(source, dir, record).map((line) => [line.path, { dir: source.dir, line }] as const)),
    );
    await this.detach(record.path);
    for (const path of lines.keys()) await this.detach(path);
    await this.trashWithFiles(record.path, false, [...lines.keys()]);
    this.setCollection(dir, (current) => ({ ...current, records: current.records.filter((r) => r.id !== record.id) }));
    for (const { dir: at, line } of lines.values()) this.setCollection(at, (current) => ({ ...current, records: current.records.filter((r) => r.id !== line.id) }));
    this.changedHere();
    await this.freshTrash();
  }

  /** The space `dir` is in as a button sees it: its collections, boards and task lists with the paths its own files have. */
  private ruleSpace(dir: string): RuleSpaceNow {
    const space = spaceOf(dir);
    const here = (path: string) => spaceOf(path) === space;
    const own = toSpace(space);
    const { collections, boards, tasks, me } = this.snapshot;
    return {
      collections: Object.values(collections)
        .filter((c) => here(c.dir))
        .map((c) => this.own(c)),
      boards: Object.fromEntries(Object.entries(boards).flatMap(([path, board]) => (here(path) ? [[localPath(path), rebaseBoard(board, own)]] : []))),
      lists: Object.fromEntries(Object.entries(tasks).flatMap(([path, list]) => (here(path) ? [[localPath(path), rebaseTasks(list, own)]] : []))),
      today: dayIn(new Date()),
      ...(me?.name && { me: me.name }),
    };
  }

  /**
   * What the collection at `dir` runs as a record is saved, worked out on its space: `record` as
   * it is to be written, `old` as it was, null for a new one. Null when it runs nothing on save.
   */
  private onSave(dir: string, record: CollectionRecord, old: CollectionRecord | null, space: RuleSpaceNow = this.ruleSpace(dir), options: SaveOptions = {}): SaveRun | null {
    const rules = this.snapshot.collections[dir]?.rules;
    if (savesOf(rules).length === 0 && changesOf(rules).length === 0) return null;
    const local = (r: CollectionRecord) => ({ ...r, path: localPath(r.path) });
    return planSave(localPath(dir), local(record), old && local(old), space, options);
  }

  /**
   * What the onChanges of `field` do as the form changes it (design/gym.md 4.1), writing nothing:
   * the record's fields they set, and what they add, in the space's own paths, for the form to show
   * as rows not written yet. Null when nothing watches the field, or what watches it stopped.
   */
  planChange(dir: string, id: string, values: CollectionRecord['values'], old: CollectionRecord | null, field: string): SaveRun | null {
    const collection = this.snapshot.collections[dir];
    if (!collection || !changesOf(collection.rules).some((c) => c.fields.includes(field))) return null;
    try {
      return this.onSave(dir, old ? { ...old, values } : recordWith(collection, id, values), old, undefined, { field });
    } catch {
      return null;
    }
  }

  /**
   * What the onSaves of the collection at `dir` make of a record, writing nothing: a line a new
   * record's form adds (design/app-home.md 4.2) takes its product's name and price there, as one
   * added to a table does. `old` is the line as it was, null for a new one; the values as given
   * when nothing runs on save, or it stops.
   */
  planSaved(dir: string, id: string, values: CollectionRecord['values'], old: CollectionRecord['values'] | null): CollectionRecord['values'] {
    const collection = this.snapshot.collections[dir];
    if (!collection) return values;
    try {
      return this.onSave(dir, recordWith(collection, id, values), old && recordWith(collection, id, old))?.values ?? values;
    } catch {
      return values;
    }
  }

  /**
   * The space the rules of a record saved from a form read, with the rows the form adds among their
   * collections' records: a new plan's onSave finds the items typed in its window (design/meal-plans.md 2).
   */
  private ruleSpaceWith(dir: string, drafted: Change[] | undefined): RuleSpaceNow {
    const space = this.ruleSpace(dir);
    if (!drafted?.length) return space;
    const collections = space.collections.map((c) => {
      const added = drafted.flatMap((d) => (d.kind === 'add' && d.dir === localPath(c.dir) && !c.records.some((r) => r.id === d.id) ? [recordWith(c, d.id, d.values)] : []));
      return added.length > 0 ? { ...c, records: [...c.records, ...added] } : c;
    });
    return { ...space, collections };
  }

  /**
   * What runs on save with what the form's onChanges added put first: what they add is there before
   * what the onSaves do, and links to the record by the name they give it.
   */
  private withDrafted(dir: string, id: string, values: CollectionRecord['values'], ran: SaveRun | null, drafted: Change[] | undefined): SaveRun | null {
    const collection = this.snapshot.collections[dir];
    if (!drafted?.length || !collection) return ran;
    const after = ran?.after ?? { action: '', dir: localPath(dir), id, confirm: false, changes: [] };
    const written = ran?.values ?? values;
    return { values: written, set: ran?.set ?? {}, after: { ...after, changes: linkedAs([...drafted, ...after.changes], recordWith(collection, id, written)) }, stops: ran?.stops ?? [] };
  }

  /**
   * Writes what the rules of saved records do elsewhere, all at once, and says it: a toast with
   * what undoes it, and where they stopped, which is kept on this device until the rules are
   * saved again.
   */
  private async afterSave(dir: string, saves: { ran: SaveRun; record: string }[]) {
    const space = spaceOf(dir);
    const changes = saves.flatMap((s) => s.ran.after.changes);
    const now = new Date().toISOString();
    const stops = saves.flatMap((s) => s.ran.stops.map((stop): StopNote => ({ name: stop.name, line: stop.line, message: stop.message, record: s.record, at: now })));
    let done = '';
    let undo: RuleEvent['undo'];
    if (changes.length > 0) {
      await this.settle();
      const world = this.ruleSpace(dir);
      const plan = { action: '', dir: localPath(dir), id: '', confirm: false, changes };
      done = savedWords(plan, world);
      const back = await writePlan(this.at(dir).fs, plan, world, undefined, this.by);
      await this.rescan(space);
      undo = async () => {
        await this.settle();
        await back();
        await this.rescan(space);
      };
    }
    if (stops.length > 0) this.noteStop(dir, stops[stops.length - 1]!);
    if (done || stops.length > 0) this.ruled?.({ done, ...(undo && { undo }), stops });
  }

  /** Where the rules of the collection at `dir` last stopped on this device; null when they have not since they were saved. */
  lastStop(dir: string): StopNote | null {
    return readStops()[dir] ?? null;
  }

  private noteStop(dir: string, stop: StopNote) {
    writeStops({ ...readStops(), [dir]: stop });
  }

  /** Forgets where the rules of the collection at `dir` last stopped: they were saved again, or the note was closed. */
  clearStop(dir: string) {
    const { [dir]: _gone, ...rest } = readStops();
    writeStops(rest);
  }

  /**
   * What a button of a collection's rules asks before it runs, for its window, with what was given
   * so far; null for one that asks nothing. A link's collection is its path as the app has it.
   */
  askButton(dir: string, id: string, name: string, given: AskAnswers = {}): { say: string; questions: AskQuestion[] } | null {
    const rules = this.snapshot.collections[dir]?.rules;
    if (!rules) return null;
    const space = spaceOf(dir);
    try {
      const asked = askOf(rules, name, localPath(dir), id, this.ruleSpace(dir), given);
      return asked && { ...asked, questions: asked.questions.map((q) => (q.collection ? { ...q, collection: inSpace(space, q.collection) } : q)) };
    } catch {
      return null;
    }
  }

  /** What a button of a collection's rules would do to a record with what it was given, writing nothing; or where its rules stopped, and why. */
  planButton(dir: string, id: string, name: string, given: AskAnswers = {}): ButtonRun | RuleStop {
    const rules = this.snapshot.collections[dir]?.rules;
    if (!rules) return new RuleStop(t('run.noAction', { name }), 0);
    const space = this.ruleSpace(dir);
    try {
      const plan = planAction(rules, name, localPath(dir), id, space, given);
      return { dir, plan, ...planWords(plan, space) };
    } catch (error) {
      if (error instanceof RuleStop) return error;
      return new RuleStop(error instanceof Error ? error.message : t('error.record'), 0);
    }
  }

  /** Writes what a button worked out, at once, and reads its space again; gives what undoes it. */
  async runButton(run: ButtonRun): Promise<() => Promise<void>> {
    await this.settle();
    const { fs } = this.at(run.dir);
    const space = spaceOf(run.dir);
    const undo = await writePlan(fs, run.plan, this.ruleSpace(run.dir), undefined, this.by);
    await this.rescan(space);
    // What runs on save of the records it changed and stopped is kept, as a save's is.
    const last = run.plan.stops?.at(-1);
    if (last) {
      const collection = Object.values(this.snapshot.collections).find((c) => localPath(c.dir) === last.dir && spaceOf(c.dir) === space);
      const record = collection?.records.find((r) => r.id === last.id);
      if (collection) this.noteStop(collection.dir, { name: last.name, line: last.line, message: last.message, record: record ? recordTitle(record) : '', at: new Date().toISOString() });
    }
    return async () => {
      await this.settle();
      await undo();
      await this.rescan(space);
    };
  }

  /**
   * Moves an item or a folder to the trash, and with it the attached files only it used: they
   * come back with it. Its tabs are closed first, so that it is not counted as still using them.
   */
  private async trashWithFiles(path: string, folder: boolean, lines: string[] = []) {
    const { fs, local } = this.at(path);
    const space = spaceOf(path);
    const moved = await trashWithFiles(fs, local, folder, () => this.openTexts(space), new Date(), { lines: lines.map(localPath) });
    if (moved.length === 0) return;
    this.forgetMedia(moved.map((file) => inSpace(space, file)));
    await this.freshTrash();
  }

  /** Changes the text of a keys file, from its table or as text, and writes it a moment after the last change. */
  changeKeys(path: string, text: string) {
    const current = this.snapshot.keys[path];
    if (current === undefined || current === text) return;
    this.set({ keys: { ...this.snapshot.keys, [path]: text }, saved: false });
    this.edited(path);
    this.keysPending.add(path);
    window.clearTimeout(this.keysTimer);
    this.keysTimer = window.setTimeout(() => this.flushKeys(), SAVE_DELAY_MS);
  }

  /** Puts the keys files waiting to be written into the queue the task lists and boards are written by. */
  private flushKeys() {
    window.clearTimeout(this.keysTimer);
    for (const path of this.keysPending) {
      this.taskWrites = this.taskWrites.then(() => this.writeKeys(path)).catch(() => undefined);
    }
    this.keysPending.clear();
    this.taskWrites = this.taskWrites.then(() => this.markSaved());
  }

  /**
   * Writes a keys file as it is shown now. What sync or another program wrote to it since it was
   * read here is merged in line by line; where both changed the same lines, what was done here
   * is written. What came in is then shown too, on top of any change made meanwhile.
   */
  private async writeKeys(path: string) {
    const text = this.snapshot.keys[path];
    if (text === undefined) return;
    const written = await this.writeRecords(path, text);
    if (written === text) return;
    const now = this.snapshot.keys[path];
    if (now === undefined) return;
    this.set({ keys: { ...this.snapshot.keys, [path]: now === text ? written : mergeText(text, now, written).text } });
  }

  /** Applies a change to a board and saves it. Board files share the queue of task files. */
  private changeBoard(path: string, change: (board: Board) => Board) {
    const current = this.snapshot.boards[path];
    if (!current) return;
    // A link to another space has no place in the board's file; it is left out here already.
    const next = rebaseBoard(change(current), withinSpace(spaceOf(path)));
    if (next === current) return;
    // A card deleted takes the files only it used to the trash; one put back, by Undo, brings them.
    const before = attachmentsIn(JSON.stringify(current.cards));
    const after = attachmentsIn(JSON.stringify(next.cards));
    const gone = [...before].filter((src) => !after.has(src));
    const back = [...after].filter((src) => !before.has(src));
    if (gone.length || back.length) this.attachmentsChanged(path, gone, back);
    this.set({ boards: { ...this.snapshot.boards, [path]: next }, saved: false });
    this.edited(path);
    this.taskWrites = this.taskWrites
      .then(() => this.writeBoard(path))
      .catch(() => undefined)
      .then(() => {
        this.markSaved();
        void this.trashUnlinkedFiles();
      });
  }

  /**
   * Writes a task list, a board or a keys file. What sync or another program wrote to it since it
   * was read here is merged in, record by record, a keys file line by line, not written over;
   * where both changed the same lines, what was done here is written. Returns what was written.
   */
  private async writeRecords(path: string, text: string): Promise<string> {
    const known = this.records.get(path);
    const edits = this.edits.get(path);
    let written = text;
    // A file never read here, as one that could not be read, is merged with nothing in common:
    // what is in it stays, beside what is written.
    const disk = await this.fs.readText(path).catch(() => null);
    if (disk !== null && disk !== known && disk !== text) {
      const merged = mergeFile(mergeKindOf(this.at(path).local) ?? 'text', known ?? '', text, disk);
      if (merged.clean) written = merged.text;
    }
    await this.fs.writeText(path, written);
    this.records.set(path, written);
    // Written back as the app opens, it is no change made here: what was kept goes once all of it is written.
    if (edits === undefined) return written;
    this.editsWritten.set(path, edits);
    // All written: nothing kept from a page that went away is newer than the files.
    this.forgetWritten();
    return written;
  }

  /** Writes a board as it is shown now; what came in from elsewhere is then shown too, on top of any change made meanwhile. */
  private async writeBoard(path: string) {
    const board = this.snapshot.boards[path];
    if (!board) return;
    const text = this.serializeBoardAt(path, board);
    const written = await this.writeRecords(path, text);
    if (written === text) return;
    const now = this.snapshot.boards[path];
    if (!now) return;
    const shown = now === board ? written : mergeFile('board', text, this.serializeBoardAt(path, now), written).text;
    this.set({ boards: { ...this.snapshot.boards, [path]: this.parseBoardAt(path, shown) } });
  }

  /** Writes a task list as it is shown now, as `writeBoard` does a board. */
  private async writeList(path: string) {
    if (!(path in this.snapshot.tasks)) return;
    const list = this.listAt(path);
    const text = this.serializeListAt(path, list);
    const written = await this.writeRecords(path, text);
    if (written === text) return;
    const now = this.listAt(path);
    const same = now.tasks === list.tasks && now.sections === list.sections;
    const next = this.parseListAt(path, same ? written : mergeFile('tasks', text, this.serializeListAt(path, now), written).text);
    this.set({ tasks: { ...this.snapshot.tasks, [path]: next.tasks }, sections: { ...this.snapshot.sections, [path]: next.sections } });
  }

  private listAt(path: string): TaskList {
    return { sections: this.snapshot.sections[path] ?? [], tasks: this.snapshot.tasks[path] ?? [] };
  }

  /** Applies a change to a task list, its sections or its tasks, and saves it. */
  private changeList(path: string, change: (list: TaskList) => TaskList) {
    const current = this.listAt(path);
    const changed = change(current);
    // A link to another space has no place in the list's file; it is left out here already.
    const tasks = rebaseTasks(changed.tasks, withinSpace(spaceOf(path)));
    const next = tasks === changed.tasks ? changed : { ...changed, tasks };
    if (next === current) return;
    // A task deleted takes the files only its description used to the trash; one put back, by Undo, brings them.
    if (next.tasks !== current.tasks) {
      const before = attachmentsIn(JSON.stringify(current.tasks));
      const after = attachmentsIn(JSON.stringify(next.tasks));
      const gone = [...before].filter((src) => !after.has(src));
      const back = [...after].filter((src) => !before.has(src));
      if (gone.length || back.length) this.attachmentsChanged(path, gone, back);
    }
    this.set({
      tasks: { ...this.snapshot.tasks, [path]: next.tasks },
      sections: { ...this.snapshot.sections, [path]: next.sections },
      saved: false,
    });
    this.edited(path);
    this.taskWrites = this.taskWrites
      .then(() => this.writeList(path))
      .catch(() => undefined)
      .then(() => {
        this.markSaved();
        void this.trashUnlinkedFiles();
      });
  }

  private changeTasks(path: string, change: (tasks: Task[]) => Task[]) {
    this.changeList(path, (list) => {
      const tasks = change(list.tasks);
      return tasks === list.tasks ? list : { ...list, tasks };
    });
  }

  /** Adds a section: at the end, or after the section `after` names, at the top for null. */
  addSection(list: string, name: string, after?: string | null) {
    this.changeList(list, (current) => addSection(current, name, undefined, after));
  }

  renameSection(list: string, id: string, name: string) {
    this.changeList(list, (current) => renameSection(current, id, name));
  }

  /** Moves a task, with its subtasks, where it was dropped. */
  moveTask(list: string, id: string, place: TaskPlace) {
    this.changeList(list, (current) => moveTask(current, id, place));
  }

  /**
   * Moves a task, with its subtasks, to the end of a section or of the tasks in no section, in
   * its own list or in another.
   */
  moveTaskTo(list: string, id: string, target: string, section: string | null) {
    if (target === list) {
      this.changeList(list, (current) => {
        const last = sectionTasks(current, section)
          .filter((t) => t.id !== id)
          .pop();
        return moveTask(current, id, { parent: null, section, after: last?.id ?? null });
      });
      return;
    }
    if (!(target in this.snapshot.tasks)) return;
    const moved = moveTaskToList(this.listAt(list), this.listAt(target), id, section);
    if (!moved.to.tasks.some((t) => t.id === id)) return;
    this.changeList(list, () => moved.from);
    this.changeList(target, () => moved.to);
  }

  /**
   * What a task made from the note on screen starts with: the selection as it reads, or else the
   * line the cursor is on. Its first line is the title, the rest the description.
   */
  taskFromNote(): { note: string; title: string; description: string } | null {
    const typing = this.typing();
    if (!typing) return null;
    const { view, note } = typing;
    const { state } = view;
    const { main } = state.selection;
    const line = state.doc.lineAt(main.head);
    const [from, to] = main.empty ? [line.from, line.to] : [main.from, main.to];
    // A list item, quote or heading reads without its marker, as it shows.
    const lines = visibleText(state, from, to)
      .split('\n')
      .map((text) => text.replace(LINE_MARKERS, '').trim())
      .filter(Boolean);
    return { note, title: lines[0] ?? '', description: lines.slice(1).join('\n') };
  }

  moveSection(list: string, id: string, after: string | null) {
    this.changeList(list, (current) => moveSection(current, id, after));
  }

  /** Saves a filter, a new one, which it shows, or a changed one, renamed where it is. */
  saveFilter(filter: TaskFilter) {
    const { filters } = this.snapshot;
    const before = filters.find((f) => f.id === filter.id);
    const next = before ? filters.map((f) => (f.id === filter.id ? filter : f)) : [...filters, filter];
    this.writeFilters(next);
    if (!before) void this.open(filterTab(filter.id));
  }

  /** Deletes a saved filter, and closes its tab; its tasks stay where they are. The interface asks first. */
  async removeFilter(id: string) {
    const tab = filterTab(id);
    if (this.snapshot.tabs.includes(tab)) await this.close(tab);
    this.writeFilters(this.snapshot.filters.filter((f) => f.id !== id));
    this.writeFavorites(starFavorite(this.snapshot.favorites, { filter: id }, false));
  }

  /** Stars something into Favorites, after what is there, or takes its star off. */
  star(favorite: Favorite, on: boolean) {
    this.writeFavorites(starFavorite(this.snapshot.favorites, favorite, on));
  }

  /** Puts Favorites in the order they are dragged into. */
  orderFavorites(favorites: Favorite[]) {
    this.writeFavorites(favorites);
  }

  /** What moved or was renamed, and what was in it, keeps its star, and its place in the order by hand. */
  private moveStars(from: string, to: string) {
    this.writeFavorites(moveFavorites(this.snapshot.favorites, from, to));
    this.writeOrders(moveOrders(this.snapshot.orders, from, to));
  }

  /**
   * Puts something in its folder's order by hand: beside what it was dropped by, or, made or moved
   * there, on top. The first in its folder needs none.
   */
  private placeInOrder(path: string, beside?: Beside) {
    const { tree, spaces, orders } = this.snapshot;
    const folder = dirname(path);
    const top = localPath(folder) === '';
    const nodes = (top ? (spaceOf(folder) ? spaces.find((space) => space.id === spaceOf(folder))?.tree : tree) : this.nodeAt(folder)?.children) ?? [];
    const others = nodes.filter((node) => node.path !== path && node.path !== INBOX_TASKS);
    if (others.length > 0) this.writeOrders(placeNode(orders, path, sortedNodes(others, DEFAULT_LOOK, nodeTimesOf(this.snapshot), orders[folder]), beside));
  }

  /** Writes the orders by hand, when they changed. */
  private writeOrders(orders: Orders) {
    const was = this.snapshot.orders;
    if (orders === was) return;
    this.set({ orders, saved: false });
    this.writeSettings(ORDER_FILE, serializeOrders(was), serializeOrders(orders), () => saveOrders(this.personal, orders));
  }

  /** Which of Outlook's calendars show, and whether any do: kept in the personal space for every device. */
  chooseCalendars(calendarChoice: CalendarChoice) {
    const was = serializeCalendarChoice(this.snapshot.calendarChoice);
    this.set({ calendarChoice, saved: false });
    this.writeSettings(CALENDARS_FILE, was, serializeCalendarChoice(calendarChoice), () => saveCalendarChoice(this.personal, calendarChoice));
  }

  /** Writes the favorites, when they changed. */
  private writeFavorites(favorites: Favorite[]) {
    const was = this.snapshot.favorites;
    if (favorites === was) return;
    this.set({ favorites, saved: false });
    this.writeSettings(FAVORITES_FILE, serializeFavorites(was), serializeFavorites(favorites), () => saveFavorites(this.personal, favorites));
  }

  // ---------- quick notes (design/quick-notes.md) ----------

  /** The quick note open in its window, with its own editor; the format bar, recording and To task work on it while it is open. */
  private quick: QuickOpen | null = null;
  private quickOpens = 0;
  /** Paths given to new quick notes and not written yet, lowercased: two made in one second differ. */
  private readonly quickTaken = new Set<string>();
  /** What each quick note said when it was last read, with when its file was written then. */
  private readonly quickRead = new Map<string, { modified: number | undefined; text: string }>();
  private quickReads: Promise<void> = Promise.resolve();

  /** Reads what the quick notes say, those changed since they were read; one being typed says what is typed. */
  private readQuickTexts(): Promise<void> {
    this.quickReads = this.quickReads.then(async () => {
      const texts: Record<string, string> = {};
      await Promise.all(
        this.snapshot.quick.map(async (node) => {
          const typed = this.quick?.path === node.path ? this.quickText(this.quick) : this.pending.get(node.path);
          if (typed !== undefined) return void (texts[node.path] = typed);
          const kept = this.quickRead.get(node.path);
          if (kept && kept.modified !== undefined && kept.modified === node.modified) return void (texts[node.path] = kept.text);
          const text = await this.personal.readText(node.path).catch(() => null);
          if (text === null) return;
          this.quickRead.set(node.path, { modified: node.modified, text });
          texts[node.path] = text;
        }),
      );
      for (const path of this.quickRead.keys()) if (!(path in texts)) this.quickRead.delete(path);
      // A note written here in the meantime shows what was written.
      this.set({ quickTexts: { ...texts, ...Object.fromEntries(Object.entries(this.snapshot.quickTexts).filter(([path]) => this.pending.has(path) || this.quick?.path === path)) } });
    });
    return this.quickReads;
  }

  /** What a quick note open in its window says now: its title and its body, as its file has them. */
  private quickText(quick: QuickOpen): string {
    return joinQuickNote(quick.title, quick.editor.view.state.doc.toString());
  }

  /**
   * Opens a quick note in its window, or a new one when `path` is null: its title for the window's
   * field, its body in an editor in `parent`, wired as the note editor is. A new one is written,
   * and goes at the top of the order, once something is in it. `onTitle` hears the title change
   * from elsewhere: a merge, a version restored.
   */
  async openQuickNote(path: string | null, parent: HTMLElement, onTitle: (title: string) => void, pinned = false, found?: [number, number][]): Promise<QuickOpened> {
    if (this.quick) await this.closeQuickNote(this.quick.id);
    const id = ++this.quickOpens;
    const fresh = path === null;
    const at = path ?? (await quickNotePath(this.personal, new Date(), this.quickTaken));
    if (fresh) this.quickTaken.add(at.toLowerCase());
    let text = this.pending.get(at);
    if (text === undefined && !fresh) {
      text = await this.personal.readText(at).catch(() => '');
      this.disk.set(at, text);
    }
    const { title, body } = splitQuickNote(text ?? '');
    const quick: QuickOpen = { id, path: at, title, fresh, made: !fresh, pinned: fresh ? pinned : this.snapshot.quickOrder.pinned.includes(basename(at)), onTitle, editor: null! };
    this.quick = quick;
    // What it shows while empty: Take a note…, as Keep has it; on a phone Note, as an empty note there.
    const hint = document.createElement('span');
    hint.textContent = this.touch ? t('phone.notePlaceholder') : t('quick.takeNote');
    quick.editor = createEditor({
      parent,
      doc: body,
      ...this.filesOf(() => at),
      addFiles: (files, pos) => void this.copyFiles(quick.editor.view, at, files, pos),
      pastedFiles: isDesktop ? clipboardFilesOnDesktop : undefined,
      onEmptyPaste: () => this.say?.(t('editor.pasteNothing')),
      // The editor reports as soon as it exists, before it is kept here.
      onStats: () => quick.editor && this.quick === quick && this.set({ quickFormat: formatState(quick.editor.view.state) }),
      onChange: () => this.quickChanged(quick),
      showMenu: (pos, items, about) => this.showMenu?.(pos, items, about),
      touch: this.touch,
      onLinkTap: this.touch ? (link) => this.tapped(at, link) : undefined,
      placeholder: () => hint,
      onAttachments: (removed, added) => this.attachmentsChanged(at, removed, added),
      record: () => void this.startRecording(),
    });
    quick.editor.view.contentDOM.setAttribute('aria-label', t('create.note'));
    this.set({ quickFormat: formatState(quick.editor.view.state) });
    // It opens to be written in: the cursor at the end of what it says. Opened from the search, at
    // the words found in its body: they are found in its file, where the title comes first.
    const skip = (text ?? '').length - body.length;
    const spans = (found ?? []).map(([from, to]): [number, number] => [from - skip, to - skip]).filter(([, to]) => to > 0);
    if (spans.length > 0) showFound(quick.editor.view, spans);
    else if (this.focusOnOpen) quick.editor.view.dispatch({ selection: { anchor: body.length } });
    if (this.focusOnOpen) quick.editor.view.focus();
    // On a phone a new one opens to be written in, with the keyboard held since the tap; one with
    // something in it opens to be read, as a note does. The keyboard goes a moment later, to the one
    // still open then: a page opened and closed at once leaves it to the next.
    else if (this.keeper) window.setTimeout(() => this.quick === quick && this.releaseKeyboard(fresh));
    return { id, path: at, title, pinned: quick.pinned };
  }

  /** A quick note's whole text on the clipboard, the one in its window as it is now: as it reads, as HTML, and its Markdown. */
  copyQuick(path: string): boolean {
    const quick = this.quick?.path === path ? this.quick : null;
    const text = quick ? this.quickText(quick) : this.textOf(path);
    const { title, body } = splitQuickNote(text);
    const read = quick ? visibleText(quick.editor.view.state, 0, quick.editor.view.state.doc.length, true) : body;
    return copyText(title ? `${title}${read ? `\n\n${read}` : ''}` : read, text);
  }

  /** The quick note's window takes the keyboard back, as a window opened over it closes. */
  focusQuick() {
    this.quick?.editor.view.focus();
  }

  /** The quick note in its window as plain Markdown, or formatted again. */
  setQuickSource(on: boolean) {
    this.quick?.editor.setSourceMode(on);
    this.quick?.editor.view.focus();
  }

  /** The title typed in the quick note's window. */
  quickTitle(title: string) {
    if (!this.quick) return;
    this.quick.title = title;
    this.quickChanged(this.quick);
  }

  /** The quick note in its window changed: it is written a moment after, as a note is; a new one once it has something in it. */
  private quickChanged(quick: QuickOpen) {
    if (this.quick !== quick || this.external) return;
    const text = this.quickText(quick);
    if (!quick.made) {
      if (text.trim() === '') return;
      quick.made = true;
      // The order is written as the notes show now, so that a new one is on top of those not placed
      // yet too, as one made on another device.
      const { quick: notes, quickOrder, created } = this.snapshot;
      const shown = orderQuickNotes(notes.map((node) => node.path), quickOrder, 'custom', { created: (path) => created[path.toLowerCase()] });
      this.writeQuickOrder(addQuickNote(placeQuickNotes(quickOrder, [...shown.pinned, ...shown.others]), basename(quick.path), quick.pinned));
      void this.madeNow([quick.path], new Date());
    }
    this.queueSave(quick.path, text);
    this.set({ quickTexts: { ...this.snapshot.quickTexts, [quick.path]: text } });
  }

  /** Text merged in from the file of the quick note in its window: its title and its body take it, the cursor staying where it was. */
  private mergeIntoQuick(quick: QuickOpen, saved: string, merged: string) {
    const current = this.quickText(quick);
    const next = current === saved ? merged : mergeText(saved, current, merged).text;
    if (next === current) return;
    const { title, body } = splitQuickNote(next);
    if (title !== quick.title) {
      quick.title = title;
      quick.onTitle(title);
    }
    const view = quick.editor.view;
    const was = view.state.doc.toString();
    if (body !== was) {
      this.external = true;
      try {
        view.dispatch({ changes: changeBetween(was, body) });
      } finally {
        this.external = false;
      }
    }
    if (this.pending.has(quick.path)) this.pending.set(quick.path, next);
    this.set({ quickTexts: { ...this.snapshot.quickTexts, [quick.path]: next } });
  }

  /**
   * Closes the quick note's window `id` opened, writing what is in it. With nothing in it, a new
   * one leaves nothing behind and one emptied goes to the trash, as Keep lets an empty note go.
   */
  async closeQuickNote(id: number) {
    const quick = this.quick;
    if (!quick || quick.id !== id) return;
    const text = this.quickText(quick);
    this.quick = null;
    this.quickTaken.delete(quick.path.toLowerCase());
    quick.editor.destroy();
    this.set({ quickFormat: null });
    if (text.trim() === '') {
      const { [quick.path]: _gone, ...texts } = this.snapshot.quickTexts;
      this.set({ quickTexts: texts });
      if (!quick.made) return;
      if (quick.fresh) {
        this.pending.delete(quick.path);
        await this.personal.remove(quick.path).catch(() => undefined);
        this.writeQuickOrder(dropQuickNote(this.snapshot.quickOrder, basename(quick.path)));
        return void this.refreshTree(null);
      }
      await this.flush();
      return this.trash(quick.path);
    }
    await this.flush();
    // A new one is shown at once; the tree brings when its file was written.
    if (!this.snapshot.quick.some((node) => node.path === quick.path)) {
      this.set({ quick: [{ name: basename(quick.path), path: quick.path, kind: 'note', title: displayTitle(quick.path, text) }, ...this.snapshot.quick] });
    }
    void this.refreshTree(null);
  }

  /**
   * Closes the quick note at `path` if it is open, writing what is in it: before it is moved or
   * deleted, so that its window or page, going later, does not write it back where it was.
   */
  async finishQuick(path: string) {
    if (this.quick?.path === path) await this.closeQuickNote(this.quick.id);
  }

  /** A quick note pinned, or not; a new one in its window is pinned as it is written. */
  pinQuick(path: string, on: boolean) {
    if (this.quick?.path === path && !this.quick.made) {
      this.quick.pinned = on;
      return;
    }
    if (this.quick?.path === path) this.quick.pinned = on;
    this.writeQuickOrder(pinQuickNote(this.snapshot.quickOrder, basename(path), on));
  }

  /** How the quick notes are put in order on this device. */
  sortQuick(sort: QuickSort) {
    this.set({ quickSort: sort });
    this.saveWorkspace();
  }

  /** The quick notes' order by hand after one was dragged: all of them as they show, pinned ones first. */
  orderQuick(shown: string[]) {
    this.writeQuickOrder(placeQuickNotes(this.snapshot.quickOrder, shown));
  }

  /** A quick note to the trash, without asking; what is returned puts it back where it was in the order, which keeps it. */
  async trashQuick(path: string): Promise<() => Promise<void>> {
    await this.trash(path);
    const item = this.snapshot.trash.find((each) => each.from === path);
    return async () => {
      if (item) await this.restore(item);
    };
  }

  /** An earlier version of a quick note put back: into its window when it is open, else into its file; the text it has now is kept as a version first. */
  private async restoreQuickVersion(path: string, text: string) {
    const quick = this.quick?.path === path ? this.quick : null;
    await this.keep(path, quick ? this.quickText(quick) : await this.personal.readText(path).catch(() => ''), true);
    const restored = await restoreAttachments(this.personal, [text]).catch(() => []);
    if (restored.length) {
      this.forgetMedia(restored);
      await this.freshTrash();
    }
    if (quick && this.quick === quick) {
      const { title, body } = splitQuickNote(text);
      quick.title = title;
      quick.onTitle(title);
      const view = quick.editor.view;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: body }, selection: { anchor: 0 }, userEvent: 'input.restore' });
      this.quickChanged(quick);
      return;
    }
    this.queueSave(path, text);
    await this.flush();
    this.set({ quickTexts: { ...this.snapshot.quickTexts, [path]: text } });
  }

  private writeQuickOrder(order: QuickOrder) {
    const was = serializeQuickOrder(this.snapshot.quickOrder);
    this.set({ quickOrder: order, saved: false });
    this.writeSettings(QUICK_NOTES_FILE, was, serializeQuickOrder(order), () => saveQuickOrder(this.personal, order));
  }

  /** Names the open space; a name of only spaces gives it back the name of its kind. */
  renameSpace(name: string) {
    const { name: _old, ...rest } = this.snapshot.space;
    const space: SpaceInfo = name.trim() ? { ...rest, name: name.trim() } : rest;
    const was = serializeSpace(this.snapshot.space);
    this.set({ space, saved: false });
    this.writeSettings(SPACE_FILE, was, serializeSpace(space), () => saveSpace(this.personal, space));
  }

  private writeFilters(filters: TaskFilter[]) {
    const was = serializeFilters(this.snapshot.filters);
    this.set({ filters, saved: false });
    this.writeSettings(FILTERS_FILE, was, serializeFilters(filters), () => saveFilters(this.personal, filters));
  }

  /** The labels of the spaces read, by their key; a space gone from this device is not there. */
  private async readLabels(reads: (key: string) => boolean): Promise<Record<string, SpaceLabel[]>> {
    const spaces: [string, VaultFs][] = [[PERSONAL, this.personal], ...[...this.opened].map(([id, space]): [string, VaultFs] => [id, space.fs])];
    const read = await Promise.all(spaces.filter(([key]) => reads(key)).map(async ([key, fs]) => [key, await loadLabels(fs)] as const));
    return Object.fromEntries(read);
  }

  /** Each shared space's seen mentions of the person `me`, by the space's id; none without a person yet. */
  private async readSeen(reads: (key: string) => boolean, me: string | undefined): Promise<Record<string, SeenMentions>> {
    if (!me) return {};
    const spaces = [...this.opened].filter(([id]) => reads(id));
    const read = await Promise.all(spaces.map(async ([id, space]) => [id, parseSeen(await space.fs.readText(seenPath(me)).catch(() => ''))] as const));
    return Object.fromEntries(read);
  }

  /**
   * The person saw these mentions, all in the space of `path`: kept in their seen file there, which
   * syncs, so that they are seen on every device (design/mentions.html).
   */
  seeMentions(path: string, mentions: readonly Mention[]) {
    const space = spaceOf(path);
    const me = this.snapshot.me?.id;
    const fs = space ? this.opened.get(space)?.fs : undefined;
    if (!space || !me || !fs || mentions.length === 0) return;
    const before = this.snapshot.seen[space] ?? {};
    const seen = withSeen(before, mentions, new Date().toISOString());
    if (seen === before) return;
    this.set({ seen: { ...this.snapshot.seen, [space]: seen }, saved: false });
    this.writeSettings(inSpace(space, seenPath(me)), serializeSeen(before), serializeSeen(seen), async () => {
      // What another device saw meanwhile stays: the file is read again and both are kept.
      const there = parseSeen(await fs.readText(seenPath(me)).catch(() => ''));
      await fs.writeText(seenPath(me), serializeSeen({ ...there, ...seen }));
    });
  }

  /** The labels of the space a path is in, as its file keeps them. */
  labelsAt(path: string): SpaceLabel[] {
    return this.snapshot.labels[spaceOf(path) ?? PERSONAL] ?? [];
  }

  /** Writes the labels of the space a path is in, and shows them. */
  private writeLabels(path: string, labels: SpaceLabel[]) {
    const key = spaceOf(path) ?? PERSONAL;
    const fs = key === PERSONAL ? this.personal : this.opened.get(key)?.fs;
    if (!fs) return;
    const was = serializeLabels(this.labelsAt(path));
    this.set({ labels: { ...this.snapshot.labels, [key]: labels }, saved: false });
    this.writeSettings(key === PERSONAL ? LABELS_FILE : inSpace(key, LABELS_FILE), was, serializeLabels(labels), () => saveLabels(fs, labels));
  }

  /** A label made from the picker or with @, in the space of `path`: kept with the color its name gives it, also before anything has it. */
  addLabel(path: string, name: string) {
    const known = this.labelsAt(path);
    const next = withLabel(known, name);
    if (next.length !== known.length) this.writeLabels(path, next);
  }

  /** Gives a label of the space of `path` another color. */
  colorLabel(path: string, name: string, color: OptionColor) {
    this.writeLabels(path, colorLabel(this.labelsAt(path), name, color));
  }

  /**
   * Renames a label everywhere in the space of `path`, or with `to` null takes it off every
   * task and card there. Its tasks and cards are not worked on by this. The interface asks first
   * to delete one, and to rename one to a label the space has.
   */
  relabel(path: string, from: string, to: string | null) {
    const space = spaceOf(path);
    const here = (each: string) => spaceOf(each) === space;
    for (const list of Object.keys(this.snapshot.tasks).filter(here)) this.changeTasks(list, (tasks) => relabelTasks(tasks, from, to));
    for (const board of Object.keys(this.snapshot.boards).filter(here)) this.changeBoard(board, (current) => relabelBoard(current, from, to));
    this.writeLabels(path, relabelKnown(this.labelsAt(path), from, to));
    // A starred label keeps its star renamed, and loses it deleted.
    this.writeFavorites(relabelFavorites(this.snapshot.favorites, space ? inSpace(space, '') : undefined, from, to));
  }

  /** Deletes a section with its tasks; the interface asks first. */
  /** Deletes a section with its tasks: they go to the trash, from where they come back; returns what brings them back now, for Undo. */
  async removeSection(list: string, id: string): Promise<() => Promise<void>> {
    const piece = sectionPiece(this.listAt(list), id);
    if (!piece) return async () => undefined;
    const trashed = await this.trashPieceOf(list, piece);
    this.changeList(list, (current) => removeSection(current, id));
    await this.freshTrash();
    return () => this.putBack(list, trashed);
  }

  /** Adds a task; gives its id. */
  addTask(list: string, input: NewTask): string {
    const author = this.authorIn(list);
    const id = crypto.randomUUID();
    this.changeTasks(list, (tasks) => addTask(tasks, { ...(author && { author }), ...input }, undefined, id, this.by));
    return id;
  }

  /** Who makes a task or a card in a space with people: the user, by id and name. The personal space has only them. */
  private authorIn(path: string): PersonRef | undefined {
    const me = this.snapshot.me;
    return me && spaceOf(path) ? refOf(me) : undefined;
  }

  updateTask(list: string, id: string, patch: TaskPatch) {
    this.changeTasks(list, (tasks) => updateTask(tasks, id, patch, undefined, this.by));
  }

  /** The one a task is given to reminded of it (design/notifications.md 4). */
  remindTask(list: string, id: string) {
    this.changeTasks(list, (tasks) => remindTask(tasks, id, undefined, this.by));
  }

  setTaskDone(list: string, id: string, done: boolean) {
    this.changeTasks(list, (tasks) => setDone(tasks, id, done, undefined, this.by));
  }

  /**
   * Completes a task with its subtasks; returns what reopens just the ones it completed, and a
   * repeating one's next day, where it went (design/day-planning.md 4.3).
   */
  completeTask(list: string, id: string): { undo: () => void; next?: string } {
    const tasks = this.snapshot.tasks[list] ?? [];
    const task = tasks.find((each) => each.id === id);
    if (task && !task.done && task.recurrence && task.due) {
      // Undo puts it back on its day, and its subtasks as they were.
      const kept = descendants(tasks, id).add(id);
      const was = new Map(tasks.filter((each) => kept.has(each.id)).map((each) => [each.id, each]));
      this.setTaskDone(list, id, true);
      const next = this.snapshot.tasks[list]?.find((each) => each.id === id)?.due ?? undefined;
      return { next, undo: () => this.changeTasks(list, (now) => now.map((each) => was.get(each.id) ?? each)) };
    }
    const before = new Set((this.snapshot.tasks[list] ?? []).filter((task) => !task.done).map((task) => task.id));
    this.setTaskDone(list, id, true);
    const closed = (this.snapshot.tasks[list] ?? []).filter((task) => task.done && before.has(task.id)).map((task) => task.id);
    return { undo: () => this.changeTasks(list, (tasks) => reopenTasks(tasks, closed, undefined, this.by)) };
  }

  /** Deletes a task with its subtasks: it goes to the trash, from where it comes back; returns what brings it back now, for Undo. */
  async removeTask(list: string, id: string): Promise<() => Promise<void>> {
    const piece = taskPiece(this.listAt(list), id);
    if (!piece) return async () => undefined;
    const trashed = await this.trashPieceOf(list, piece);
    this.changeTasks(list, (tasks) => removeTask(tasks, id));
    await this.freshTrash();
    return () => this.putBack(list, trashed);
  }

  /** How many times something was asked to open: what is still being read as another is asked for opens behind it. */
  private asks = 0;

  /** Shows a note or a view, adding a tab for it when it has none. */
  async open(id: string) {
    // A quick note opens in its window, from wherever it is asked for: a search, a task's note, Files.
    if (isQuickNote(id) && this.showQuick) return this.showQuick(id);
    const editor = this.editor;
    if (!editor) {
      this.askedFirst = id;
      return;
    }
    const ask = ++this.asks;
    if (id !== this.snapshot.active) {
      let state = isNote(id) ? this.states.get(id) : undefined;
      if (isNote(id) && !state) {
        const text = await this.fs.readText(id);
        // Something else was opened while it was read, as Tasks while the app opens: its tab is behind that.
        if (ask !== this.asks) {
          const { tabs } = this.snapshot;
          if (!tabs.includes(id)) this.set({ tabs: [...tabs, id] });
          this.saveWorkspace();
          return;
        }
        this.disk.set(id, text);
        state = editor.createState(text);
      }
      const { active, tabs } = this.snapshot;
      if (active && isNote(active)) {
        this.states.set(active, editor.view.state);
        this.scrolls.set(editor.view.state, editor.scrollPlace());
      }
      const openTabs = tabs.includes(id) ? tabs : [...tabs, id];
      if (state) {
        this.states.delete(id);
        // Asked for twice while it was read, it is on screen by now.
        if (id !== this.snapshot.active) this.leaving?.();
        // Set before the editor reports its new state, so the report is attributed to this note.
        this.set({ active: id, tabs: openTabs, written: null });
        this.backAt = this.scrolls.get(state);
        editor.setState(state, this.backAt);
        // Source mode is one setting for the whole window, not per note.
        editor.setSourceMode(this.snapshot.source);
        void this.readWritten(id);
      } else {
        this.leaving?.();
        this.set({ active: id, tabs: openTabs, stats: null, format: null, written: null });
      }
      this.saveWorkspace();
    }
    // Deferred: the editor is still hidden when it replaces a view, and a hidden element cannot take focus.
    // Taking the focus does not scroll to the caret: the note shows where it was left, or its top.
    // A window opened meanwhile, as History after opening its note, keeps the keyboard: Escape closes it.
    if (isNote(id) && this.focusOnOpen)
      window.setTimeout(() => {
        if (!document.activeElement?.closest('[role="dialog"]')) this.editor?.view.contentDOM.focus({ preventScroll: true });
      });
    // On a phone a note with nothing in it opens to be written in: the keyboard held since the tap
    // goes to it. Anything else lets the keyboard go.
    else if (this.keeper) {
      const write = isNote(id) && editor.view.state.doc.toString().trim() === '';
      window.setTimeout(() => this.releaseKeyboard(write));
    }
  }

  /** Where each note left in its tab was scrolled to, by the state it was left with: a note read anew starts at its top. */
  private scrolls = new WeakMap<EditorState, ScrollPlace>();
  private backAt: ScrollPlace | undefined;

  /** On a phone, as the note comes into its page: out of one its lines had no heights to go to its place by. */
  scrollBack() {
    if (this.backAt) this.editor?.view.dispatch({ effects: this.backAt });
    this.backAt = undefined;
  }

  /** The hidden field that holds the keyboard on a phone from a tap until the note it opens is shown. */
  private keeper: HTMLInputElement | null = null;
  private keeperTimer = 0;

  /** On a phone, whether opening `id` is to write in it: a note with nothing in it yet. */
  opensToWrite(id: string): boolean {
    if (!this.touch || !isNote(id)) return false;
    const empty = (text: string) => text.trim() === '';
    if (id === this.snapshot.active && this.editor) return empty(this.editor.view.state.doc.toString());
    const state = this.states.get(id);
    if (state) return empty(state.doc.toString());
    const text = this.disk.get(id);
    if (text !== undefined) return empty(text);
    const find = (nodes: TreeNode[]): TreeNode | undefined => {
      for (const node of nodes) {
        if (node.path === id) return node;
        const found = find(node.children ?? []);
        if (found) return found;
      }
      return undefined;
    };
    return find(this.snapshot.tree)?.empty === true;
  }

  /**
   * A phone brings up the keyboard only for a field focused during a tap. Called in the tap that
   * opens or makes a note to write in: a hidden field takes the keyboard now and hands it to the
   * note once the note is shown; if nothing takes it in a moment, it goes away.
   */
  holdKeyboard() {
    if (!this.touch) return;
    if (!this.keeper) {
      const keeper = document.createElement('input');
      keeper.setAttribute('aria-hidden', 'true');
      keeper.tabIndex = -1;
      // 16 px, so that the phone does not zoom in on it.
      Object.assign(keeper.style, { position: 'fixed', top: '0', left: '0', width: '1px', height: '1px', padding: '0', border: '0', opacity: '0', fontSize: '16px' });
      document.body.append(keeper);
      this.keeper = keeper;
      this.keeperTimer = window.setTimeout(() => this.releaseKeyboard(false), 4000);
    }
    this.keeper.focus({ preventScroll: true });
  }

  /**
   * Hands the held keyboard to the note on screen, or lets it go. The note may still be hidden for
   * a moment, as it is when a list was on screen before it: it is waited for, a few frames at most.
   */
  releaseKeyboard(toNote: boolean) {
    const keeper = this.keeper;
    if (!keeper) return;
    this.keeper = null;
    window.clearTimeout(this.keeperTimer);
    const done = () => {
      if (document.activeElement === keeper) keeper.blur();
      keeper.remove();
    };
    const focus = (tries: number) => {
      // A new quick note's page takes it, as a note's does (design/quick-notes.md 4).
      const view = this.quick?.editor.view ?? this.editor?.view;
      if (view && view.dom.getClientRects().length === 0 && tries > 0) return void requestAnimationFrame(() => focus(tries - 1));
      view?.focus();
      done();
    };
    if (toNote) focus(30);
    else done();
  }

  // ---------- boards ----------

  /** Adds a card; returns its id, so that the next card typed can go after it. */
  addCard(board: string, input: NewCard): string {
    const id = crypto.randomUUID();
    const author = this.authorIn(board);
    this.changeBoard(board, (current) => addCard(current, { ...(author && { author }), ...input }, undefined, this.by, id));
    return id;
  }

  /** Moves a card; returns what puts it back where it was. */
  moveCard(board: string, id: string, place: CardPlace): () => void {
    const whole = this.snapshot.boards[board];
    const card = whole?.cards.find((c) => c.id === id);
    const back = card && { column: card.column, after: columnCards(whole!, card.column).filter((c) => c.order < card.order).pop()?.id ?? null };
    this.changeBoard(board, (current) => moveCard(current, id, place, undefined, this.by));
    // Undo leaves no moves behind: who left it in review, and since when, stay as they were (design/agent-tickets.md 3).
    const before = new Set(card?.timeline.map((entry) => entry.id));
    return () =>
      back &&
      this.changeBoard(board, (current) => {
        const moved = moveCard(current, id, back, undefined, this.by);
        return { ...moved, cards: moved.cards.map((c) => (c.id === id ? { ...c, timeline: c.timeline.filter((entry) => entry.kind !== 'move' || before.has(entry.id)) } : c)) };
      });
  }

  /** Puts a card under another, or with null takes it out (design/cards-under.html); returns what puts it back where it was. */
  putUnder(board: string, id: string, to: string | null): () => void {
    const whole = this.snapshot.boards[board];
    const was = whole?.cards.find((c) => c.id === parentOf(whole, { id })?.id);
    const rows = was ? rowsUnder(whole!, was).map((row) => row.id) : [];
    const next = rows[rows.indexOf(id) + 1] ?? null;
    this.changeBoard(board, (current) => putUnder(current, id, to, undefined, this.by));
    return () =>
      this.changeBoard(board, (current) => {
        const back = putUnder(current, id, was?.id ?? null, undefined, this.by);
        return was && next ? moveUnder(back, was.id, id, next, undefined, this.by) : back;
      });
  }

  /** Puts a line under a card, a subtask or a card, before another of it; null for the end. */
  moveUnder(board: string, id: string, row: string, before: string | null) {
    this.changeBoard(board, (current) => moveUnder(current, id, row, before, undefined, this.by));
  }

  /** Turns subtasks of a card into cards under it; returns what makes them subtasks again. */
  turnIntoCards(board: string, id: string, steps: string[]): () => void {
    const was = this.snapshot.boards[board]?.cards.find((c) => c.id === id);
    this.changeBoard(board, (current) => turnIntoCards(current, id, steps, undefined, this.by));
    return () => was && this.changeBoard(board, (current) => turnBack(current, was, steps));
  }

  /** Deletes a card: it goes to the trash with its timeline, subtasks and values, from where it comes back; returns what brings it back now, for Undo. */
  async removeCard(board: string, id: string): Promise<() => Promise<void>> {
    const current = this.snapshot.boards[board];
    const piece = current ? cardPiece(current, id) : null;
    if (!piece) return async () => undefined;
    const trashed = await this.trashPieceOf(board, piece);
    this.changeBoard(board, (now) => removeCard(now, id));
    await this.freshTrash();
    return () => this.putBack(board, trashed);
  }

  /** Writes what was deleted from the list or the board at `home` to its space's trash; returns its path there, as the app has it. */
  private async trashPieceOf(home: string, piece: Parameters<typeof trashPiece>[2]): Promise<string> {
    const space = spaceOf(home);
    return inSpace(space, await trashPiece(this.at(home).fs, localPath(home), piece));
  }

  /**
   * Puts a task, a section or a card back from the trash into the list or the board at `home`, as
   * it is shown, and the trash forgets it. A list or a board not open here, in the trash or gone, is
   * refused with where it is, for the screen to say.
   */
  async putBack(home: string, trashed: string): Promise<void> {
    const fs = this.at(home).fs;
    const local = { path: localPath(trashed) };
    const piece = await readPiece(fs, local);
    if (!piece) return;
    const open = piece.kind === 'card' ? home in this.snapshot.boards : home in this.snapshot.tasks;
    if (!open) throw new PieceHomeGone(home, this.snapshot.trash.find((item) => item.from === home && (item.kind === 'tasks' || item.kind === 'board')) ?? null);
    if (piece.kind === 'card') this.changeBoard(home, (board) => putBackCard(board, piece));
    else this.changeList(home, (list) => putBackTasks(list, piece));
    await dropFromTrash(fs, local);
    // A file it used that went to the trash meanwhile comes back with it.
    await this.bringBack(spaceOf(home), [serializePiece(piece)]);
    await this.freshTrash();
  }

  /** Gives a board its own fields, its cards' choices renamed with them. */
  setBoardFields(board: string, fields: Field[], renames: ChoiceRenames) {
    this.changeBoard(board, (current) => setBoardFields(current, fields, renames));
  }

  updateCard(board: string, id: string, patch: CardPatch) {
    this.changeBoard(board, (current) => updateCard(current, id, patch, undefined, this.by));
  }

  /** Changes a card's subtasks, from the list as it is now. */
  changeCardSubtasks(board: string, id: string, change: (list: Subtask[]) => Subtask[]) {
    this.changeBoard(board, (current) => {
      const card = current.cards.find((c) => c.id === id);
      return card ? updateCard(current, id, { subtasks: change(card.subtasks ?? []) }, undefined, this.by) : current;
    });
  }

  /** Ticks off a card's subtask; returns what opens it again. */
  completeCardSubtask(board: string, id: string, subtask: string): () => void {
    this.changeCardSubtasks(board, id, (list) => updateSubtask(list, subtask, { done: true }));
    return () => this.changeCardSubtasks(board, id, (list) => updateSubtask(list, subtask, { done: false }));
  }

  /** Changes a record's subtasks, from the list as it is now, and writes its file. Returns a message when it cannot be saved. */
  changeRecordSubtasks(dir: string, id: string, change: (list: Subtask[]) => Subtask[]): Promise<string | null> {
    const record = this.snapshot.collections[dir]?.records.find((r) => r.id === id);
    if (!record) return Promise.resolve(t('error.record'));
    return this.updateRecord(dir, id, { subtasks: change(record.subtasks ?? []) });
  }

  /** Ticks off a record's subtask; returns what opens it again. */
  completeRecordSubtask(dir: string, id: string, subtask: string): () => void {
    void this.changeRecordSubtasks(dir, id, (list) => updateSubtask(list, subtask, { done: true }));
    return () => void this.changeRecordSubtasks(dir, id, (list) => updateSubtask(list, subtask, { done: false }));
  }

  /**
   * Moves a card to the end of a done column, the one given or else the first: ticked off from
   * Today. Returns what puts it back where it was.
   */
  finishCard(board: string, id: string, column?: string): () => void {
    const whole = this.snapshot.boards[board];
    const to = column ?? (whole && firstColumn(whole, 'done')?.id);
    if (!whole || !to) return () => undefined;
    return this.moveCard(board, id, { column: to, after: columnCards(whole, to).filter((c) => c.id !== id).pop()?.id ?? null });
  }

  addComment(board: string, id: string, text: string) {
    this.changeBoard(board, (current) => addComment(current, id, text, undefined, this.by));
  }

  /** The one a card is given to reminded of it (design/notifications.md 4). */
  remindCard(board: string, id: string) {
    this.changeBoard(board, (current) => remindCard(current, id, undefined, this.by));
  }

  editComment(board: string, id: string, comment: string, text: string) {
    this.changeBoard(board, (current) => editComment(current, id, comment, text, undefined, this.by));
  }

  /** Deletes a comment; returns what puts it back where it was on the timeline, for Undo. */
  removeComment(board: string, id: string, comment: string): () => void {
    const card = this.snapshot.boards[board]?.cards.find((c) => c.id === id);
    const at = card?.timeline.findIndex((entry) => entry.id === comment) ?? -1;
    const entry = at >= 0 ? card!.timeline[at]! : undefined;
    this.changeBoard(board, (current) => removeComment(current, id, comment, undefined, this.by));
    return () => {
      if (!entry) return;
      this.changeBoard(board, (current) => ({
        ...current,
        cards: current.cards.map((c) => (c.id !== id || c.timeline.some((e) => e.id === entry.id) ? c : { ...c, timeline: [...c.timeline.slice(0, at), entry, ...c.timeline.slice(at)] })),
      }));
    };
  }

  /**
   * Copies a file into the space of the board and attaches it to the card (design/card-attachments.html).
   * `progress` hears how much of it is written; a copy stopped by `signal`, or one that fails, attaches nothing.
   */
  async attachToCard(board: string, id: string, file: File, progress?: (written: number) => void, signal?: AbortSignal): Promise<boolean> {
    const { fs } = this.at(board);
    this.copying++;
    this.set({ saved: false });
    try {
      // A picture pasted without a name of its own is named by the moment it came.
      const pasted = file.type.startsWith('image/') && /^image\.\w+$/i.test(file.name);
      const options = { ...(progress && { onProgress: progress }), ...(signal && { signal }) };
      const src = pasted ? await saveAttachment(fs, file, new Date(), options) : await saveFile(fs, file, options);
      this.sizes.set(this.attached(board, src), file.size);
      if (file.type.startsWith('image/') && !isTauri) {
        const attached = this.attached(board, src);
        const href = URL.createObjectURL(file);
        this.images.set(attached, Promise.resolve(href));
        this.imageUrls.set(attached, href);
      }
      this.changeBoard(board, (current) => attachToCard(current, id, [{ path: src, name: pasted ? basename(src) : file.name, size: file.size }], undefined, this.by));
      return true;
    } catch {
      return false;
    } finally {
      this.copying--;
      this.markSaved();
      void this.recountFiles();
    }
  }

  /** Gives a file attached to a card another name to show with. */
  renameCardFile(board: string, id: string, file: string, name: string) {
    this.changeBoard(board, (current) => renameCardFile(current, id, file, name, undefined, this.by));
  }

  /** Takes a file off a card; the file stays in Files. Returns what puts it back where it was, for Undo. */
  removeCardFile(board: string, id: string, file: string): () => void {
    const list = this.snapshot.boards[board]?.cards.find((c) => c.id === id)?.attachments ?? [];
    const at = list.findIndex((f) => f.id === file);
    this.changeBoard(board, (current) => removeCardFile(current, id, file, undefined, this.by));
    return () => {
      if (at >= 0) this.changeBoard(board, (current) => restoreCardFile(current, id, list[at]!, at));
    };
  }

  /**
   * Moves a file from a card's description to its Attachments: the same file, not a copy; one
   * attached already is only taken out of the text. Returns what puts both back, for Undo.
   */
  moveToAttachments(board: string, id: string, src: string, description: string): () => void {
    const card = this.snapshot.boards[board]?.cards.find((c) => c.id === id);
    if (!card) return () => undefined;
    const before = card.description ?? '';
    const had = new Set((card.attachments ?? []).map((f) => f.id));
    const there = card.attachments?.some((f) => f.path === src);
    const at = this.attached(board, src);
    const size = this.sizes.get(at) ?? this.awayAt(at)?.size;
    this.changeBoard(board, (current) => {
      const next = updateCard(current, id, { description }, undefined, this.by);
      return there ? next : attachToCard(next, id, [{ path: src, name: basename(src), ...(size !== undefined && { size }) }], undefined, this.by);
    });
    const added = this.snapshot.boards[board]?.cards.find((c) => c.id === id)?.attachments?.find((f) => !had.has(f.id));
    return () =>
      this.changeBoard(board, (current) => {
        const back = updateCard(current, id, { description: before }, undefined, this.by);
        return added ? removeCardFile(back, id, added.id, undefined, this.by) : back;
      });
  }

  /** Where a file attached to something at `home` is in the app, from its path in its space. */
  attachedAt(home: string, src: string): string {
    return this.attached(home, src);
  }

  addColumn(board: string, name: string, kind: ColumnKind, after?: string) {
    this.changeBoard(board, (current) => addColumn(current, name, kind, after));
  }

  renameColumn(board: string, id: string, name: string) {
    this.changeBoard(board, (current) => renameColumn(current, id, name));
  }

  setColumnKind(board: string, id: string, kind: ColumnKind) {
    this.changeBoard(board, (current) => setColumnKind(current, id, kind));
  }

  setColumnNotify(board: string, id: string, people: PersonRef[]) {
    this.changeBoard(board, (current) => setColumnNotify(current, id, people));
  }

  moveColumn(board: string, id: string, after: string | null) {
    this.changeBoard(board, (current) => moveColumn(current, id, after));
  }

  /** Deletes a column; its cards go to the first column. The interface asks first when it has cards. */
  removeColumn(board: string, id: string) {
    this.changeBoard(board, (current) => removeColumn(current, id, undefined, this.by));
  }

  addPhase(board: string, name: string) {
    this.changeBoard(board, (current) => addPhase(current, { name }));
  }

  renamePhase(board: string, id: string, name: string) {
    this.changeBoard(board, (current) => updatePhase(current, id, { name }));
  }

  updatePhase(board: string, id: string, patch: PhasePatch) {
    this.changeBoard(board, (current) => updatePhase(current, id, patch));
  }

  movePhase(board: string, id: string, after: string | null) {
    this.changeBoard(board, (current) => movePhase(current, id, after));
  }

  /** Closes a phase; its unfinished cards go to the next phase, or out of any phase when there is none. */
  closePhase(board: string, id: string, leftovers: Leftovers) {
    this.changeBoard(board, (current) => closePhase(current, id, leftovers));
  }

  reopenPhase(board: string, id: string) {
    this.changeBoard(board, (current) => reopenPhase(current, id));
  }

  /** Deletes a phase; its cards stay, in no phase. The interface asks first. */
  removePhase(board: string, id: string) {
    this.changeBoard(board, (current) => removePhase(current, id));
  }

  setPhasesOn(board: string, on: boolean) {
    this.changeBoard(board, (current) => setPhasesOn(current, on));
  }

  /**
   * Creates a note, a task list, a board or a keys file called `name` (a default name when it is
   * empty) in `folder`, which is made first when `newFolder` is set, and opens it. A board starts
   * from `template`. Returns a message when it cannot be made.
   */
  async create(
    kind: 'note' | 'tasks' | 'board' | 'keys' | 'collection',
    folder: string,
    name: string,
    newFolder: boolean,
    template: Template = 'software',
    collectionTemplate: CollectionTemplate = 'companies',
    links?: BoardLinks,
    /** Made for an app's menu: what is done with it instead of opening it in a tab of its own. */
    then?: (path: string) => Promise<void>,
    /** Seen by these people only, by account, in a shared space on a server (design/permissions.md 3.4). */
    access?: string[],
  ): Promise<string | null> {
    let path: string;
    try {
      // Made in the files of the folder's space, with its own paths: a board's links, a
      // collection's linked blocks are written as the space has them.
      const { fs, space, local } = this.at(folder);
      const target = newFolder ? await createFolder(fs, local) : local;
      if (newFolder) await this.madeNow([inSpace(space, target)]);
      const own = toSpace(space);
      const company = links && own(links.company);
      const contact = links && own(links.contact);
      // Its restriction is asked for before it is written, so that no turn of sync sends it to everyone.
      const into = access ? restrictingFirst(fs, access) : fs;
      const made =
        kind === 'note'
          ? await createNote(into, target, name)
          : kind === 'tasks'
            ? await createTaskList(into, target, name)
            : kind === 'keys'
              ? await createKeys(into, target, name)
              : kind === 'collection'
                ? await createCollection(into, target, name, collectionTemplate)
                : await createBoard(into, target, name, template, company && contact ? { company, contact } : undefined);
      path = inSpace(space, made);
      await this.madeNow([path]);
    } catch (error) {
      return error instanceof Error ? error.message : t('error.create');
    }
    this.changedHere();
    await this.refreshTree();
    if (then) await then(path);
    else await this.open(kind === 'collection' ? collectionTab(path) : tabOf(path));
    this.placed?.(dirname(path), path);
    return null;
  }

  /**
   * Writes an app's menu (Edit menu, design/app-home.md 6), or takes it out for the templates'
   * again with null: the screens given a new name first, their collections and boards renamed with
   * what links to them, then `_app.json`. Gives where each renamed one is now and what takes it all
   * back; or why it could not be, nothing left of it.
   */
  async saveAppMenu(folder: string, edit: MenuEdit | null, renames: { path: string; name: string }[]): Promise<{ moved: Map<string, string>; undo: () => Promise<void> } | { error: string }> {
    await this.settle();
    const { fs, local } = this.at(folder);
    const moved = new Map<string, string>();
    const back = async () => {
      for (const [from, to] of [...moved].reverse()) await this.renamed(to, pieceName({ kind: from.endsWith('.board.json') ? 'board' : from.endsWith('.md') ? 'note' : 'collection', path: from }));
    };
    let before: string;
    try {
      for (const r of renames) {
        const done = await this.renamed(r.path, r.name);
        if ('error' in done) throw new Error(done.error);
        if (done.path !== r.path) moved.set(r.path, done.path);
      }
      // The menu's screens where their renamed collections and boards are now.
      const there = (path: string) => moved.get(path) ?? path;
      const file = edit && menuFileOf({ ...edit, modules: edit.modules.map((m) => ({ ...m, screens: m.screens.map((s) => ({ ...s, path: there(s.path) })) })) }, folder);
      before = await writeAppMenu(fs, local, file);
    } catch (error) {
      await back().catch(() => undefined);
      return { error: error instanceof Error ? error.message : t('error.rename') };
    }
    await this.refreshTree();
    return {
      moved,
      undo: async () => {
        await this.settle();
        await fs.writeText(joinPath(local, APP_FILE), before);
        await back();
        await this.refreshTree();
      },
    };
  }

  /**
   * The plan of a new app in a place, a folder typed to be made too: what the New app window's
   * summary shows, with nothing written. Throws AppProblems for what is wrong with what was given:
   * its name taken there, an answer that is not one.
   */
  async planNewApp(input: AppInput, place: { folder: string; create: boolean }): Promise<AppPlan> {
    const { fs, local } = this.at(place.folder);
    // A folder typed to be made has nothing in it yet.
    const taken = new Set((place.create ? [] : await fs.list(local).catch(() => [])).map((e) => e.path.toLowerCase()));
    return planApp(input, { parent: local, taken });
  }

  /**
   * Sets up an app as planned: its folder in the sidebar, open, and its About note on screen.
   * Gives what takes it all back, its tabs closed; or why it could not be set up, nothing left.
   */
  async installNewApp(plan: AppPlan, place: { folder: string; create: boolean }, access?: string[]): Promise<{ undo: () => Promise<void> } | { error: string }> {
    await this.settle();
    const { fs, space, local } = this.at(place.folder);
    let done;
    try {
      if (place.create) await this.madeNow([inSpace(space, await createFolder(fs, local))]);
      // Only these people see the app's folder, and what is set up in it with it: asked before any of it is written.
      if (access) await restrictWhenSent(fs, plan.folder, access);
      done = await installApp(fs, plan);
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.create') };
    }
    const folder = inSpace(space, plan.folder);
    await this.madeNow([folder, ...plan.created.map((c) => inSpace(space, c.path))]);
    // A sync turn soon, as for a new folder: who sees it is settled once it is there.
    this.changedHere();
    await this.refreshTree();
    // Its About note on screen; an app of no template has none, and opens on its Home.
    const about = plan.created.find((c) => c.kind === 'note');
    await this.open(about ? inSpace(space, about.path) : appTab(folder));
    this.placed?.(folder, about ? inSpace(space, about.path) : folder);
    return {
      undo: async () => {
        const inside = (path: string | null) => !!path && (path === folder || path.startsWith(`${folder}/`));
        await this.closeTabs(this.snapshot.tabs.filter((tab) => inside(pathOf(tab) ?? collectionPathOf(tab))));
        await undoApp(fs, done);
        await this.refreshTree();
      },
    };
  }

  /** The app set up in a folder, as its _app.json says: its name, currencies and templates; null when it is not one. */
  async appAt(folder: string): Promise<AppFile | null> {
    const { fs, local } = this.at(folder);
    return readAppFile(fs, local);
  }

  /**
   * The plan of templates added to the app in `folder`: what is set up, what is added to what is
   * there, what is left as it is, and what would not work, said rather than thrown. Writes nothing.
   */
  async planAddToApp(folder: string, templates: AppInput['templates'], currencies?: AppInput['currencies']): Promise<AppPlan> {
    const { fs, local } = this.at(folder);
    const found = await findApp(fs, local);
    if (!found) throw new AppProblems([t('apps.notApp')]);
    // The currencies are taken only by an app that has none yet.
    return planApp({ name: found.app.name, templates, currencies }, { found, keepBlocked: true });
  }

  /**
   * The plan of the app in `folder` with its templates' answers changed (Edit app,
   * design/edit-app.md): what is added, changed in place, taken off and kept. Its records are read,
   * for a choice or a record renamed to be followed. Writes nothing.
   */
  async planEditApp(folder: string, input: AppInput, place: { folder: string; create: boolean }): Promise<AppPlan> {
    const { fs, local } = this.at(folder);
    const found = await findApp(fs, local, { records: true });
    if (!found) throw new AppProblems([t('apps.notApp')]);
    const moveTo = place.create || place.folder !== dirname(folder) ? folderLabel(place.folder) : undefined;
    return planApp(input, { found, keepBlocked: true, edit: true, moveTo });
  }

  /**
   * Changes an app's answers as planned, as Add to app writes; then names it anew, its folder and
   * its About note, and moves it where it was put. Undo puts it back where it was, then every file
   * as it was.
   */
  async installEditApp(plan: AppPlan, folder: string, place: { folder: string; create: boolean }): Promise<{ undo: () => Promise<void>; folder: string } | { error: string }> {
    const done = await this.installAddToApp(plan, folder);
    if ('error' in done) return done;
    let at = folder;
    const back: (() => Promise<unknown>)[] = [];
    const was = plan.edit?.renamed;
    if (was) {
      const about = joinPath(folder, `${aboutName(was)}.md`);
      const aboutTo = this.nodeAt(about) ? await this.renamed(about, aboutName(plan.app.name)) : null;
      if (aboutTo && 'path' in aboutTo) back.push(() => this.renamed(aboutTo.path.replace(folder, at), aboutName(was)));
      const moved = await this.renamed(folder, plan.app.name);
      if ('error' in moved) return moved;
      at = moved.path;
      back.push(async () => (at = ((await this.renamed(at, basename(folder))) as { path?: string }).path ?? at));
    }
    if (place.create || place.folder !== dirname(folder)) {
      let into = place.folder;
      if (place.create) {
        const { fs, space, local } = this.at(place.folder);
        into = inSpace(space, await createFolder(fs, local));
        await this.madeNow([into]);
        // The folder made for it goes with Undo.
        back.push(() => this.trashFolder(into));
      }
      const from = dirname(at);
      await this.move(at, into);
      at = joinPath(into, basename(at));
      back.push(async () => (await this.move(at, from), (at = joinPath(from, basename(at)))));
    }
    return {
      folder: at,
      undo: async () => {
        for (const step of back.reverse()) await step();
        await done.undo();
      },
    };
  }

  /**
   * Adds templates to an app as planned. Gives what takes it back: what was set up to the trash,
   * its tabs closed, what was added to taken away, what was changed as it was.
   */
  async installAddToApp(plan: AppPlan, folder: string): Promise<{ undo: () => Promise<void> } | { error: string }> {
    await this.settle();
    const { fs, space } = this.at(folder);
    let done;
    try {
      done = await installApp(fs, plan);
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.create') };
    }
    const made = plan.created.map((c) => inSpace(space, c.path));
    await this.madeNow(made);
    // A note written here, the About note given its new section, is shown as it is now.
    const notes = plan.files.filter((f) => f.before !== null && f.path.endsWith('.md'));
    for (const f of notes) this.noteRewritten(inSpace(space, f.path), f.before!, f.text);
    await this.refreshTree();
    this.placed?.(inSpace(space, plan.folder), made[0] ?? inSpace(space, plan.folder));
    return {
      undo: async () => {
        await this.settle();
        const inside = (path: string | null) => !!path && made.some((m) => path === m || path.startsWith(`${m}/`));
        await this.closeTabs(this.snapshot.tabs.filter((tab) => inside(pathOf(tab) ?? collectionPathOf(tab))));
        await undoApp(fs, done);
        for (const f of notes) this.noteRewritten(inSpace(space, f.path), f.text, f.before!);
        await this.refreshTree();
      },
    };
  }

  /** A note's file written here from `from` to `to`: the note on screen takes it as an edit, any other is read again when it is opened. */
  private noteRewritten(id: string, from: string, to: string) {
    const view = this.editor?.view;
    if (id === this.snapshot.active && view) {
      if (view.state.doc.toString() === from) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: to } });
      return;
    }
    if (this.disk.has(id)) this.disk.set(id, to);
    this.states.delete(id);
  }

  /** Moves a tab to `index`, a gap between the tabs as they are now: 0 is before the first. */
  moveTab(id: string, index: number) {
    const { tabs } = this.snapshot;
    const from = tabs.indexOf(id);
    if (from < 0 || index === from || index === from + 1) return;
    const rest = tabs.filter((tab) => tab !== id);
    rest.splice(index > from ? index - 1 : index, 0, id);
    this.set({ tabs: rest });
    this.saveWorkspace();
  }

  /** Takes a note out of the tab bar and shows a neighbor. Closing the last tab leaves nothing open. */
  private async detach(path: string) {
    const { tabs, active } = this.snapshot;
    const index = tabs.indexOf(path);
    if (index < 0) return;
    const rest = tabs.filter((tab) => tab !== path);
    this.states.delete(path);
    if (path !== active) {
      this.set({ tabs: rest });
      this.saveWorkspace();
      return;
    }
    this.set({ tabs: rest, active: null });
    const next = this.neighborOnClose ? (rest[index] ?? rest[index - 1]) : undefined;
    if (next) await this.open(next);
    else {
      this.set({ stats: null, format: null, written: null });
      this.saveWorkspace();
    }
  }

  async close(path: string) {
    // The onboarding note, once closed, opens by itself no more on this device.
    if (path === WELCOME_NOTE) this.welcomeClosed = true;
    await this.flush();
    const state = path === this.snapshot.active ? this.editor?.view.state : this.states.get(path);
    // A note that was never named or written in leaves nothing behind, like an empty editor tab.
    const discard = isNote(path) && isScratchNote(path) && state?.doc.toString().trim() === '';
    if (discard) await this.fs.remove(path);
    await this.detach(path);
    if (discard) await this.refreshTree();
  }

  /** Closes every tab but one, each as Close does, and shows that one. */
  async closeOthers(keep: string) {
    await this.closeTabs(this.snapshot.tabs.filter((tab) => tab !== keep));
    if (this.snapshot.active !== keep) await this.open(keep);
  }

  /** Closes the tabs after one. */
  async closeToTheRight(id: string) {
    const { tabs } = this.snapshot;
    const index = tabs.indexOf(id);
    if (index >= 0) await this.closeTabs(tabs.slice(index + 1));
  }

  async closeAll() {
    await this.closeTabs(this.snapshot.tabs);
  }

  /** Closes some tabs as Close does, the one on screen last, so that the one shown after it is one that stays. */
  private async closeTabs(ids: string[]) {
    const { active } = this.snapshot;
    for (const id of ids) if (id !== active) await this.close(id);
    if (active && ids.includes(active)) await this.close(active);
  }

  /** Moves a note, a task list or a board to the trash, with the files only it used. */
  async trash(path: string) {
    await this.settle();
    await this.detach(tabOf(path));
    await this.trashWithFiles(path, false);
    this.changedHere();
    await this.refreshTree();
  }

  /** Moves a folder and everything in it to the trash. The tabs of what was in it close. */
  async trashFolder(path: string) {
    await this.settle();
    const inside = (id: string) => {
      const folder = folderOf(id);
      return folder !== null && (folder === path || folder.startsWith(`${path}/`));
    };
    const { tabs, active } = this.snapshot;
    // The tab on screen goes last, so the one shown after it is from outside the folder.
    for (const tab of tabs.filter(inside)) if (tab !== active) await this.detach(tab);
    if (active && inside(active)) await this.detach(active);
    // A collection's own tab, when the folder is one.
    await this.detach(collectionTab(path));
    await this.trashWithFiles(path, true);
    this.changedHere();
    await this.refreshTree();
  }

  /** Puts an item from the trash back where it was. */
  /** What a deleted item holds, read in the trash, for a look at it before it is put back. */
  trashedContent = (item: TrashItem): Promise<Trashed> => readTrashed(...this.trashAt(item));

  /** An image of a deleted note, as it shows where the note was. */
  imageFrom = (home: string, src: string): string | Promise<string> => this.resolveImageAt(home, src);

  async restore(item: TrashItem) {
    if (item.kind === 'task' || item.kind === 'section' || item.kind === 'card') return this.putBack(item.from, item.path);
    await restoreFromTrash(...this.trashAt(item));
    this.changedHere();
    await this.refreshTree();
  }

  /** Deletes an item in the trash for good. */
  async deleteForever(item: TrashItem) {
    const [fs, local] = this.trashAt(item);
    await deleteFromTrash(fs, local, this.openTexts(spaceOf(item.from)));
    this.changedHere();
    await this.refreshTree();
  }

  async emptyTrash() {
    for (const [space, fs] of this.fs.all()) await emptyTrash(fs, this.openTexts(space));
    this.changedHere();
    await this.refreshTree();
  }

  /**
   * Every attached file of every space with where it is used, the latest first: paths as the app
   * has them, what was typed and not yet written counted.
   */
  async files(knownTexts?: ReadonlyMap<string, string>): Promise<FileRow[]> {
    await this.settle();
    const { boards, tasks } = this.snapshot;
    const bySpace = new Map<string | null, { notes?: Map<string, string>; boards: Record<string, Board>; tasks: Record<string, Task[]> }>();
    const bucket = (space: string | null) => {
      let item = bySpace.get(space);
      if (!item) {
        item = { boards: {}, tasks: {} };
        bySpace.set(space, item);
      }
      return item;
    };
    for (const [path, board] of Object.entries(boards)) bucket(spaceOf(path)).boards[localPath(path)] = board;
    for (const [path, list] of Object.entries(tasks)) bucket(spaceOf(path)).tasks[localPath(path)] = list;
    if (knownTexts) {
      for (const [path, text] of knownTexts) {
        const b = bucket(spaceOf(path));
        if (!b.notes) b.notes = new Map();
        b.notes.set(localPath(path), text);
      }
    }
    const lists = await Promise.all(
      this.fs.all().map(async ([space, fs]) =>
        (await listFiles(fs, bySpace.get(space)).catch(() => [])).map(
          (file): FileRow => ({ ...file, path: inSpace(space, file.path), space, uses: file.uses.map((use) => ({ ...use, path: inSpace(space, use.path) })) }),
        ),
      ),
    );
    return lists.flat().sort((a, b) => (b.added ?? 0) - (a.added ?? 0) || a.name.localeCompare(b.name));
  }

  /**
   * Puts files in a space's Files, used by nothing: they stay until they are deleted, and on a
   * server everyone in the space sees them, as nothing restricted uses them (design/permissions.md 2.5). A file
   * keeps its name; an image pasted from the clipboard, which the browser calls just "image", is
   * named by the moment it came, as one put in a note is. Returns how many came in.
   */
  async uploadFiles(space: string | null, files: File[]): Promise<number> {
    const fs = this.fs.of(space);
    let count = 0;
    this.copying += files.length;
    this.set({ saved: false });
    for (const file of files) {
      try {
        const pasted = file.type.startsWith('image/') && /^image\.\w+$/i.test(file.name);
        const src = pasted ? await saveAttachment(fs, file, new Date(), { everyone: true }) : await saveFile(fs, file, { everyone: true });
        this.sizes.set(inSpace(space, src), file.size);
        count++;
      } catch {
        // A file that could not be copied is not there; the others go on.
      } finally {
        this.copying--;
        this.markSaved();
      }
    }
    await this.recountFiles();
    return count;
  }

  /** An attached Markdown file, read in the app; `name` is what it is called where it was opened. */
  private readMarkdown(path: string, name = basename(path)) {
    openMarkdownFile({
      name,
      size: this.sizes.get(path) ?? this.awayAt(path)?.size,
      read: async () => {
        if (this.awayAt(path) && !(await this.download(path))) throw new Error('not here');
        return this.fs.readBlob(path);
      },
      ...(isDesktop && { reveal: () => this.revealAttached(path) }),
    });
  }

  /** Opens an attached file: Markdown in the app, another on desktop with the program the system uses for it, in the browser in a new tab. */
  async openAttached(path: string, name?: string) {
    if (isMarkdownFile(path)) return this.readMarkdown(path, name);
    try {
      if (this.awayAt(path) && !(await this.download(path))) return;
      if (isTauri) await openFileOnDesktop(path);
      else window.open(URL.createObjectURL(new Blob([await this.fs.readBlob(path)], { type: typeOf(path) })), '_blank', 'noopener');
    } catch {
      // A file that is gone or cannot be opened simply does not open.
    }
  }

  /** Shows an attached file, or an item of the sidebar, in its folder; on desktop only. */
  revealAttached(path: string) {
    if (isDesktop) void revealFileOnDesktop(path).catch(() => undefined);
  }

  /** An attached file's content, to download or share. */
  attachedBlob(path: string): Promise<Blob> {
    return this.fs.readBlob(path);
  }

  /** Every note's text now, here and in every space, for the search window; the trash's are not among them. */
  async noteTexts(): Promise<Map<string, string>> {
    const paths: string[] = [];
    const visit = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'note') paths.push(node.path);
        else if (node.kind === 'folder') visit(node.children ?? []);
      }
    };
    visit(this.snapshot.tree);
    visit(this.snapshot.quick);
    for (const space of this.snapshot.spaces) visit(space.tree);
    const out = new Map<string, string>();
    const CONCURRENCY = 16;
    let cursor = 0;
    const worker = async () => {
      while (cursor < paths.length) {
        const path = paths[cursor++]!;
        out.set(path, await this.currentText(path).catch(() => ''));
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, paths.length) }, worker));
    return out;
  }

  /** How many attached files a note links to now. */
  async noteFileCount(path: string): Promise<number> {
    return attachmentsIn(await this.currentText(path).catch(() => '')).size;
  }

  /**
   * A note's text now and the attached files it links to, by their address as the note has it,
   * for exporting it. A file left in the cloud is brought first; one that cannot be is left out.
   */
  async exportSource(path: string): Promise<{ text: string; files: Map<string, Blob> }> {
    const text = await this.currentText(path);
    const files = new Map<string, Blob>();
    for (const src of attachmentsIn(text)) {
      const at = this.attached(path, src);
      try {
        if (this.awayAt(at) && !(await this.download(at))) continue;
        files.set(src, await this.fs.readBlob(at));
      } catch {
        // Gone: it goes out by its name only.
      }
    }
    return { text, files };
  }

  /**
   * Opens a note at the words the search window found in it: marked there, brought to the middle
   * of the screen, the cursor before them. Once the note is drawn where it is shown, which on a
   * phone is a page sliding in.
   */
  async openAt(path: string, spans: [number, number][]) {
    if (isQuickNote(path) && this.showQuick) return this.showQuick(path, spans);
    await this.open(path);
    window.setTimeout(() => {
      const view = this.editor?.view;
      if (view && this.snapshot.active === path) showFound(view, spans);
    }, 60);
  }

  /** The text of a note or a record now: on screen, open behind, waiting to be written, or in its file. */
  private async currentText(path: string): Promise<string> {
    if (path === this.snapshot.active && this.editor) return this.editor.view.state.doc.toString();
    const state = this.states.get(path);
    if (state) return state.doc.toString();
    return this.pending.get(path) ?? (await this.fs.readText(path));
  }

  /** Puts `text` in a note or a record wherever it is: on screen, open behind, waiting, or only in its file. */
  private async putText(path: string, text: string) {
    const view = this.editor?.view;
    if (view && this.snapshot.active === path) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: 'input.files' });
      return;
    }
    const state = this.states.get(path);
    if (state) {
      this.states.set(path, state.update({ changes: { from: 0, to: state.doc.length, insert: text } }).state);
      this.queueSave(path, text);
      return;
    }
    if (this.pending.has(path)) return this.queueSave(path, text);
    await this.fs.writeText(path, text);
    if (this.disk.has(path)) this.disk.set(path, text);
  }

  /**
   * Deletes attached files: each is taken out of the notes, cards and records that use it and goes
   * to its space's trash. What is in the trash keeps its links, to bring the file back with it. A
   * note keeps its text from before as a version, whose restoring brings the file back too.
   * Returns what undoes it all.
   */
  async deleteFiles(files: FileRow[]): Promise<() => Promise<void>> {
    await this.settle();
    const texts = new Map<string, string>();
    const boards = new Map<string, Board>();
    const lists = new Map<string, TaskList>();
    const collections = new Set<string>();
    for (const file of files) {
      const src = localPath(file.path);
      for (const use of file.uses) {
        if (use.inTrash) continue;
        if (use.kind === 'card') {
          const board = this.snapshot.boards[use.path];
          if (!board) continue;
          if (!boards.has(use.path)) boards.set(use.path, board);
          this.changeBoard(use.path, (current) => {
            const text = serializeBoard(current);
            const dropped = dropFileFromBoard(text, src);
            return dropped === text ? current : parseBoard(dropped);
          });
          continue;
        }
        if (use.kind === 'task') {
          if (!(use.path in this.snapshot.tasks)) continue;
          if (!lists.has(use.path)) lists.set(use.path, this.listAt(use.path));
          this.changeList(use.path, (current) => {
            const text = serializeList(current);
            const dropped = dropFileFromTasks(text, src);
            return dropped === text ? current : parseList(dropped);
          });
          continue;
        }
        try {
          const before = await this.currentText(use.path);
          const after = dropFileFrom(use.path, before, src);
          if (after === before) continue;
          if (!texts.has(use.path)) {
            texts.set(use.path, before);
            if (use.kind === 'note') await this.keep(use.path, before, true);
          }
          await this.putText(use.path, after);
          if (use.kind === 'record') collections.add(dirname(use.path));
        } catch {
          // Gone meanwhile: nothing of it to change.
        }
      }
    }
    for (const file of files) {
      const { fs, local } = this.at(file.path);
      await trashItem(fs, local).catch(() => undefined);
    }
    this.forgetMedia(files.map((file) => file.path));
    this.editor?.refreshMedia();
    for (const dir of collections) await this.reloadCollection(dir);
    await this.freshTrash();
    return async () => {
      for (const [path, text] of texts) await this.putText(path, text).catch(() => undefined);
      for (const [path, board] of boards) this.changeBoard(path, () => board);
      for (const [path, list] of lists) this.changeList(path, () => list);
      // The files come back from the trash, as a text linking to them again brings them.
      for (const [space, fs] of this.fs.all()) {
        const mine = files.filter((file) => file.space === space).map((file) => localPath(file.path));
        if (mine.length > 0) await restoreAttachments(fs, mine).catch(() => []);
      }
      this.forgetMedia(files.map((file) => file.path));
      this.editor?.refreshMedia();
      for (const dir of collections) await this.reloadCollection(dir);
      await this.freshTrash();
    };
  }

  /**
   * Gives an attached file another name, its extension kept: what links to it follows, notes,
   * records, tasks and cards, those in the trash too. What is open changes where it is, outside its
   * undo, which would point it at a name no file has. `view` is the editor of a card's description
   * or a record's notes the rename came from, whose text its opener saves. Returns where the file
   * is after, or why the name cannot be used.
   */
  async renameFile(path: string, name: string, view?: EditorView): Promise<{ path: string } | { error: string }> {
    await this.settle();
    const { fs, space, local } = this.at(path);
    let to: string;
    try {
      to = await renameAttachment(fs, local, name);
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.fileRename') };
    }
    if (to === local) return { path };
    const target = inSpace(space, to);
    const size = this.sizes.get(path);
    this.sizes.delete(path);
    if (size !== undefined) this.sizes.set(target, size);
    this.forgetMedia([path]);
    await this.recountFiles();
    if (view && view !== this.editor?.view) {
      const changes = relinkFileChanges(view.state.doc.toString(), local, to);
      if (changes.length > 0) view.dispatch({ changes, annotations: outsideHistory });
    }
    const uses = (await fileUses(fs).catch(() => null))?.get(local.toLowerCase()) ?? [];
    const collections = new Set<string>();
    const done = new Set<string>();
    for (const use of uses) {
      const at = inSpace(space, use.path);
      if (use.inTrash || done.has(at)) continue;
      done.add(at);
      try {
        if (use.kind === 'card' && this.snapshot.boards[at]) {
          this.changeBoard(at, (current) => {
            const text = serializeBoard(current);
            const out = relinkFileIn(use.path, text, local, to);
            return out === text ? current : parseBoard(out);
          });
        } else if (use.kind === 'task' && at in this.snapshot.tasks) {
          this.changeList(at, (current) => {
            const text = serializeList(current);
            const out = relinkFileIn(use.path, text, local, to);
            return out === text ? current : parseList(out);
          });
        } else if (use.kind === 'card' || use.kind === 'task') {
          // A list or a board not read here is changed in its file.
          const text = await fs.readText(use.path);
          const out = relinkFileIn(use.path, text, local, to);
          if (out !== text) await fs.writeText(use.path, out);
        } else {
          await this.relinkText(at, local, to, use.kind === 'note');
          if (use.kind === 'record') collections.add(dirname(at));
        }
      } catch {
        // Gone meanwhile: nothing of it to change.
      }
    }
    await relinkFileInTrash(fs, local, to).catch(() => undefined);
    this.editor?.refreshMedia();
    for (const dir of collections) await this.reloadCollection(dir);
    return { path: target };
  }

  /**
   * Points the links of a note or a record at an attached file renamed from `from` to `to`, wherever
   * its text is: on screen, open behind, waiting to be written, or only in its file. On screen and
   * open behind it is outside the note's undo. With `keep`, a note keeps its text from before as a
   * version, as a file deleted leaves it.
   */
  private async relinkText(path: string, from: string, to: string, keep: boolean) {
    const view = this.editor?.view;
    const state = view && this.snapshot.active === path ? view.state : this.states.get(path);
    const before = state ? state.doc.toString() : (this.pending.get(path) ?? (await this.fs.readText(path)));
    if (relinkFileChanges(before, from, to).length === 0) return;
    if (keep) await this.keep(path, before, true);
    // Asked again after keeping it: the note may have been typed in meanwhile.
    if (view && this.snapshot.active === path) {
      view.dispatch({ changes: relinkFileChanges(view.state.doc.toString(), from, to), annotations: outsideHistory });
      return;
    }
    const behind = this.states.get(path);
    if (behind) {
      const next = behind.update({ changes: relinkFileChanges(behind.doc.toString(), from, to), annotations: outsideHistory }).state;
      this.states.set(path, next);
      this.queueSave(path, next.doc.toString());
      return;
    }
    const text = relinkFile(this.pending.get(path) ?? before, from, to);
    if (this.pending.has(path)) return this.queueSave(path, text);
    await this.fs.writeText(path, text);
    if (this.disk.has(path)) this.disk.set(path, text);
  }

  /**
   * Puts items of the trash back where they were, one after another. One already gone (a note
   * restored before it took its files along) is passed over. Returns how many came back.
   */
  async restoreMany(items: TrashItem[]): Promise<number> {
    let restored = 0;
    for (const item of items) {
      try {
        if (item.kind === 'task' || item.kind === 'section' || item.kind === 'card') await this.putBack(item.from, item.path);
        else await restoreFromTrash(...this.trashAt(item));
        restored++;
      } catch {
        // Gone from the trash meanwhile.
      }
    }
    this.changedHere();
    await this.refreshTree();
    return restored;
  }

  /** Deletes items of the trash for good, one after another; one already gone is passed over. */
  async deleteForeverMany(items: TrashItem[]) {
    for (const item of items) {
      const [fs, local] = this.trashAt(item);
      await deleteFromTrash(fs, local, this.openTexts(spaceOf(item.from))).catch(() => undefined);
    }
    this.changedHere();
    await this.refreshTree();
  }

  /** A note, a task list or a board changed its path: its tab and its editing state follow it. */
  private async repath(path: string, target: string) {
    const state = this.states.get(path);
    if (state) {
      this.states.delete(path);
      this.states.set(target, state);
    }
    const onDisk = this.disk.get(path);
    if (onDisk !== undefined) {
      this.disk.delete(path);
      this.disk.set(target, onDisk);
    }
    if (path.endsWith('.md')) {
      await this.moveHistory(path, target);
      this.versionedAt.delete(path);
      // Tasks and cards made from the note link to it where it is now.
      for (const list of Object.keys(this.snapshot.tasks)) this.changeList(list, (current) => relinkNote(current, path, target));
      for (const board of Object.keys(this.snapshot.boards)) this.changeBoard(board, (current) => relinkBoardNote(current, path, target));
    }
    // Tasks made from cards of a board link to it where it is now, and rollups read from it there.
    if (path.endsWith(BOARD_EXT)) {
      for (const list of Object.keys(this.snapshot.tasks)) this.changeList(list, (current) => relinkBoard(current, path, target));
      if (target !== path) await this.retargetSchemas(path, target);
    }
    // What was deleted from a list or a board goes back to it where it is now.
    if (path.endsWith(TASK_LIST_EXT) || path.endsWith(BOARD_EXT)) {
      const [was, now] = [this.at(path), this.at(target)];
      if (was.space === now.space) await relinkTrash(was.fs, was.local, now.local).catch(() => undefined);
    }
    this.moveLook(path, target);
    await this.carryMade(path, target);
    if (path.endsWith(TASK_LIST_EXT) || path.endsWith(BOARD_EXT)) await this.renameInRules(path, target);
    const [from, to] = [tabOf(path), tabOf(target)];
    this.moveRecent(from, to);
    const { tabs, active } = this.snapshot;
    this.set({ tabs: tabs.map((tab) => (tab === from ? to : tab)), active: active === from ? to : active });
    // It stays in its space: that one is read again, not every space.
    await this.refreshTree(spaceOf(target));
    this.saveWorkspace();
    this.relinkLater(path, target);
  }

  /** Changes made one after another, so that a second rename's links are looked for after the first's are written. */
  private relinking: Promise<void> = Promise.resolve();

  /** The links to what went from `path` to `target` are changed after the Rename window closed: that reads every note of the space. */
  private relinkLater(path: string, target: string) {
    this.relinking = this.relinking.then(() => this.relinkNotes(path, target)).catch(() => undefined);
  }

  /**
   * After `path` went to `target` in its space, the notes that link to it, and its own links when it
   * is a note or a collection's records, point at it where it is now. The note on screen takes the
   * change as an edit; any other is written, and read again when it is opened.
   */
  private async relinkNotes(path: string, target: string) {
    const [was, now] = [this.at(path), this.at(target)];
    if (was.space !== now.space || was.local === now.local) return;
    const moves = [{ from: was.local, to: now.local }];
    const notes = await relinkPlan(now.fs, moves).catch(() => []);
    const collections = new Set<string>();
    for (const note of notes) {
      const id = inSpace(now.space, note.path);
      const from = movedBy(moves.map((m) => ({ from: m.to, to: m.from })))(note.path) ?? note.path;
      const relink = (text: string) => relinkText(text, dirname(from), dirname(note.path), movedBy(moves));
      // This runs after the window closed: what was typed since the plan was read is written first, and the
      // changes are made on the text as it is now, so that nothing typed is lost.
      await this.flush();
      const view = this.editor?.view;
      if (id === this.snapshot.active && view) {
        const changes = relink(view.state.doc.toString());
        if (changes.length > 0) view.dispatch({ changes });
        continue;
      }
      const read = await now.fs.readText(note.path).catch(() => null);
      const changes = read === null ? [] : relink(read);
      if (changes.length === 0) continue;
      const text = applyChanges(read!, changes);
      try {
        await now.fs.writeText(note.path, text);
      } catch {
        continue;
      }
      if (this.disk.has(id)) this.disk.set(id, text);
      this.states.delete(id);
      if (dirname(id) in this.snapshot.collections) collections.add(dirname(id));
    }
    // A record whose notes changed is read again, so that its next save keeps them.
    for (const dir of collections) await this.reloadCollection(dir);
  }

  /**
   * Moves a note, a task list, a board, a keys file, a collection or a folder with everything in
   * it into `folder`: of its own space, or of another one, which is a copy there and the original
   * in its own trash. A folder does not go into itself or a folder inside it. Dropped between two
   * rows it takes its place there, in the folder it is in already too.
   */
  async move(path: string, folder: string, beside?: Beside) {
    if (dirname(path) === folder) return beside && this.placeInOrder(path, beside);
    const source = this.at(path);
    const into = this.at(folder);
    const isFolder = this.isFolder(path);
    if (isFolder && isUnder(folder, path)) throw new Error(t('error.folderInItself'));
    let moved: string | undefined;
    if (source.space !== into.space) moved = await this.moveAcross(path, folder);
    else if (isFolder) {
      await this.settle();
      moved = inSpace(source.space, await moveFolder(source.fs, source.local, into.local));
      if (moved !== path) await this.refolder(path, moved);
    } else if (path in this.snapshot.collections) moved = await this.moveCollection(path, folder);
    else {
      await this.settle();
      moved = inSpace(source.space, await moveItem(source.fs, source.local, into.local));
      await this.repath(path, moved);
    }
    if (moved) {
      this.placeInOrder(moved, beside);
      this.placed?.(folder, moved, isFolder ? path : undefined);
    }
    this.changedHere();
  }

  /** The node of a space's tree at `path`, from the tree as it was last read. */
  private nodeAt(path: string): TreeNode | null {
    const space = spaceOf(path);
    return findNode(space ? (this.snapshot.spaces.find((each) => each.id === space)?.tree ?? []) : this.snapshot.tree, path);
  }

  /** Whether `path` is a folder of a space: not a collection, which is a folder on disk too. */
  isFolder(path: string): boolean {
    return this.nodeAt(path)?.kind === 'folder';
  }

  /**
   * Moves a note, a task list, a board, a keys file, a collection or a folder to another space:
   * it is copied there with the files it links to, and goes to the trash of its own space, where
   * it can be restored. What it said about items of its old space is left out there, but for what
   * goes along with it in a folder; what in its old space linked to it links to it in the trash,
   * as to anything deleted. Its tabs stay where they are, showing what they showed in its new
   * place. Returns its path there.
   */
  private async moveAcross(path: string, folder: string): Promise<string> {
    await this.settle();
    const source = this.at(path);
    const into = this.at(folder);
    // A collection and a folder go to the trash whole, with what is in them.
    const whole = path in this.snapshot.collections || this.isFolder(path);
    let local: string;
    try {
      local = await copyToSpace(source.fs, source.local, into.fs, into.local);
    } catch (error) {
      if (!(error instanceof AwayFilesError)) throw error;
      // Its files left in the cloud come first; without them it does not move.
      for (const file of error.paths) if (!(await this.download(inSpace(source.space, file)))) throw new Error(t('files.notHere'));
      local = await copyToSpace(source.fs, source.local, into.fs, into.local);
    }
    const copied = inSpace(into.space, local);
    await this.carryMadeAcross(path, copied);
    if (whole) await trashFolder(source.fs, source.local);
    else await trashItem(source.fs, source.local);
    const shown = this.followMove(path, copied, true);
    await this.refreshTree();
    if (shown) await this.open(shown);
    this.saveWorkspace();
    return copied;
  }

  /** In its new space, what moved there was made when it was made in its old one, and so was everything in it. */
  private async carryMadeAcross(from: string, to: string) {
    const [old, now] = [from.toLowerCase(), to.toLowerCase()];
    const times: Record<string, number> = { [now]: Date.now() };
    for (const [path, time] of Object.entries(this.snapshot.created)) if (isUnder(path, old)) times[now + path.slice(old.length)] = time;
    const { fs } = this.at(to);
    await markCreated(fs, this.deviceId, Object.fromEntries(Object.entries(times).map(([path, time]) => [localPath(path), time]))).catch(() => undefined);
    this.set({ created: { ...times, ...this.snapshot.created } });
  }

  /**
   * What was at `from`, and everything under it when it is a folder, is at `to` now: its tabs
   * follow, and its place in Recent, how each thing is looked at, and the filters that look in a
   * folder that moved. In its own space what is being edited goes along. To another space it is
   * read again there; the tab on screen, when it moved, is left for the caller to open again, and
   * is returned.
   */
  private followMove(from: string, to: string, across: boolean): string | null {
    const moved = (path: string) => (isUnder(path, from) ? to + path.slice(from.length) : null);
    const movedTab = (tab: string): string | null => {
      const app = appPathOf(tab);
      if (app !== null) return moved(app) === null ? null : appTab(moved(app)!);
      const dir = collectionPathOf(tab);
      const path = dir ?? pathOf(tab);
      const now = path === null ? null : moved(path);
      return now === null ? null : dir === null ? tabOf(now) : collectionTab(now);
    };
    const rekey = <T>(kept: Map<string, T>) => {
      for (const [path, value] of [...kept]) {
        const now = moved(path);
        if (now === null) continue;
        kept.delete(path);
        if (!across) kept.set(now, value);
      }
    };
    rekey(this.states);
    rekey(this.disk);
    rekey(this.records);
    for (const path of [...this.versionedAt.keys()]) if (moved(path) !== null) this.versionedAt.delete(path);
    for (const seen of this.snapshot.recent) {
      const now = movedTab(seen.id);
      if (now !== null) this.moveRecent(seen.id, now);
    }
    const looks = <T>(by: Record<string, T>) => Object.fromEntries(Object.entries(by).map(([key, look]) => [moved(key) ?? key, look]));
    this.moveStars(from, to);
    const { boardLooks, listLooks, keysLooks, collectionLooks, folderLooks, appLooks, tabs, active, filters } = this.snapshot;
    const shown = active === null ? null : movedTab(active);
    this.set({
      boardLooks: looks(boardLooks),
      listLooks: looks(listLooks),
      keysLooks: looks(keysLooks),
      collectionLooks: looks(collectionLooks),
      folderLooks: looks(folderLooks),
      appLooks: looks(Object.fromEntries(Object.entries(appLooks).map(([key, look]) => [key, look.screen ? { ...look, screen: moved(look.screen) ?? look.screen } : look]))),
      tabs: tabs.map((tab) => movedTab(tab) ?? tab),
      ...(shown !== null && { active: across ? null : shown }),
    });
    // A filter looks where the folder is now; one that sits in it in the sidebar sits there, in the personal space.
    const refiled = filters.map((filter) => {
      const folders = filter.folders.map((each) => moved(each) ?? each);
      const folder = !across && filter.folder !== undefined ? moved(filter.folder) : null;
      return folder !== null || folders.some((each, i) => each !== filter.folders[i]) ? { ...filter, folders, ...(folder !== null && { folder }) } : filter;
    });
    if (refiled.some((filter, i) => filter !== filters[i])) this.writeFilters(refiled);
    return across ? shown : null;
  }

  /**
   * A folder went from `from` to `to` in its space, moved or renamed, with everything in it: its
   * things follow as one thing moved does. Their tabs, what is being edited, Recent and how each
   * is looked at go along, and so do the history of its notes and when its things were made; what
   * points at what is in it, from tasks, cards, collections and notes, points at it there.
   */
  private async refolder(from: string, to: string) {
    // What is in it, as the tree had it before.
    const inside: TreeNode[] = [];
    const visit = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        inside.push(node);
        visit(node.children ?? []);
      }
    };
    visit(this.nodeAt(from)?.children ?? []);
    await this.carryMade(from, to);
    await this.moveHistory(from, to);
    this.followMove(from, to, false);
    // Read again where it is now, so that what points at what is in it is changed there.
    await this.refreshTree(spaceOf(to));
    const { fs } = this.at(to);
    const lists = Object.keys(this.snapshot.tasks);
    const boards = Object.keys(this.snapshot.boards);
    for (const node of inside) {
      const [was, now] = [node.path, to + node.path.slice(from.length)];
      if (node.kind === 'note') {
        for (const list of lists) this.changeList(list, (current) => relinkNote(current, was, now));
        for (const board of boards) this.changeBoard(board, (current) => relinkBoardNote(current, was, now));
      } else if (node.kind === 'board') {
        for (const list of lists) this.changeList(list, (current) => relinkBoard(current, was, now));
        await this.retargetSchemas(was, now);
      } else if (node.kind === 'collection') {
        await this.retargetSchemas(was, now);
        for (const board of boards) this.changeBoard(board, (current) => retargetBoardLinks(current, was, now));
        for (const list of lists) this.changeList(list, (current) => relinkTaskRecords(current, was, now));
      }
      // What was deleted from a list or a board goes back to it where it is now.
      if (node.kind === 'tasks' || node.kind === 'board') await relinkTrash(fs, localPath(was), localPath(now)).catch(() => undefined);
    }
    await this.renameInRules(from, to);
    await this.refreshTree(spaceOf(to));
    this.saveWorkspace();
    this.relinkLater(from, to);
  }

  /** Moves a note, a task list or a board into a folder that is created for it, at the top of its space. Returns a message when the name cannot be used. */
  async moveToNewFolder(path: string, name: string): Promise<string | null> {
    try {
      const { fs, space } = this.at(path);
      const folder = inSpace(space, await createFolder(fs, name));
      await this.madeNow([folder]);
      await this.move(path, folder);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : t('error.createFolder');
    }
  }

  /** Gives a note, a task list, a board, a keys file, a collection or a folder a name. Returns a message when the name cannot be used. */
  async rename(path: string, name: string): Promise<string | null> {
    const done = await this.renamed(path, name);
    return 'error' in done ? done.error : null;
  }

  /** Gives an item or a folder a name; returns where it is after, or why the name cannot be used. */
  async renamed(path: string, name: string): Promise<{ path: string } | { error: string }> {
    if (path in this.snapshot.collections) return this.renamedHere(await this.renamedCollection(path, name));
    if (this.isFolder(path)) return this.renamedHere(await this.renamedFolder(path, name));
    await this.settle();
    try {
      const { fs, space, local } = this.at(path);
      const target = inSpace(space, await renameItem(fs, local, name));
      await this.repath(path, target);
      return this.renamedHere({ path: target });
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.rename') };
    }
  }

  /** Renames a folder where it is, what is in it following; returns where it is after, or why the name cannot be used. */
  private async renamedFolder(path: string, name: string): Promise<{ path: string } | { error: string }> {
    await this.settle();
    try {
      const { fs, space, local } = this.at(path);
      const target = inSpace(space, await renameFolder(fs, local, name));
      if (target !== path) {
        await this.refolder(path, target);
        this.placed?.(dirname(target), target, path);
      }
      return { path: target };
    } catch (error) {
      return { error: error instanceof Error ? error.message : t('error.folderName') };
    }
  }

  /**
   * Creates a folder in `parent`, at the top of its space when it is one, of the personal space
   * without one, seen by `access` only when given; returns a message when the name cannot be used.
   */
  async newFolder(name: string, parent = '', access?: string[]): Promise<string | null> {
    try {
      const { fs, space, local } = this.at(parent);
      await this.madeNow([inSpace(space, await createFolder(access ? restrictingFirst(fs, access) : fs, name, local))]);
    } catch (error) {
      return error instanceof Error ? error.message : t('error.createFolder');
    }
    this.changedHere();
    await this.refreshTree();
    return null;
  }

  /**
   * The editor the format bar, recording and To task work on, with the note it holds: the quick
   * note's window while one is open, else the note on screen; null with neither.
   */
  private typing(): { view: EditorView; note: string; format: boolean } | null {
    // On a phone a note may be opened over a quick note's page, from a link in it: with the cursor
    // in it, the note is the one typed in.
    if (this.quick && !this.editor?.view.hasFocus) return { view: this.quick.editor.view, note: this.quick.path, format: this.snapshot.quickFormat !== null };
    const view = this.editor?.view;
    const note = this.snapshot.active;
    return view && note && isNote(note) ? { view, note, format: this.snapshot.format !== null } : null;
  }

  /** The editor a note is in now: the quick note's window, or the note on screen; none for a note not shown. */
  private viewOf(path: string): EditorView | undefined {
    if (this.quick?.path === path) return this.quick.editor.view;
    return this.snapshot.active === path ? this.editor?.view : undefined;
  }

  format(action: FormatAction) {
    const typing = this.typing();
    if (!typing?.format) return;
    formatCommands[action](typing.view);
    typing.view.focus();
  }

  /** The format bar's Callout: the five kinds, and Remove callout in one, in the menu a callout's title opens. */
  calloutMenu(at: { x: number; y: number }) {
    const typing = this.typing();
    if (!typing?.format) return;
    this.showMenu?.(at, calloutActions(typing.view, undefined, !this.touch || typing.view.hasFocus));
  }

  /** Links what is selected, or changes or takes away the link at the cursor; with nothing selected, `text` is put as the link's text. On a phone the keyboard stays as it was. */
  setLink(url: string, text?: string) {
    const typing = this.typing();
    if (!typing?.format) return;
    setLink(url, text)(typing.view);
    if (this.focusOnOpen) typing.view.focus();
  }

  setSource(source: boolean) {
    this.set({ source });
    this.editor?.setSourceMode(source);
    if (this.focusOnOpen) this.editor?.view.focus();
  }

  /** On a phone, what an empty note shows until something is written in it: Note, faint, as a notes app has it. */
  private emptyNote(): HTMLElement {
    const hint = document.createElement('span');
    hint.textContent = t('phone.notePlaceholder');
    return hint;
  }

  /**
   * Puts the cursor at `pos` in the note on screen, without bringing up the keyboard: a link
   * tapped, to edit it. Returns the link there.
   */
  placeCursor(pos: number): LinkInfo | null {
    const view = this.editor?.view;
    if (!view) return null;
    view.dispatch({ selection: { anchor: Math.min(pos + 1, view.state.doc.length) } });
    return linkAt(view.state);
  }

  /** Find and replace in the note on screen. */
  openFind() {
    const typing = this.typing();
    if (typing?.format) openSearchPanel(typing.view);
  }

  closeFind() {
    const view = this.typing()?.view;
    if (view && searchPanelOpen(view.state)) closeSearchPanel(view);
  }

  /** An image from the device, put in the note on screen, or the quick note in its window, at the cursor. */
  pickImage() {
    const typing = this.typing();
    if (!typing?.format) return;
    const { view, note } = typing;
    const at = view.state.selection.main.head;
    pickFiles({ accept: 'image/*' }, ([file]) => void this.copyFiles(this.quick?.path === note ? view : note, note, [file!], at));
  }
}
