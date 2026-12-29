import { diffIndices } from 'node-diff3';
import { mergeAgents, parseAgents } from '../agents';
import { CREATED_DIR } from '../created';
import { mergeWorkedOn } from '../activity';
import { type Board, BOARD_EXT, type Card, parseBoard, serializeBoard, type TimelineEntry } from '../board';
import { mergeSeen, parseSeen, SEEN_DIR } from '../mentions';
import { type Favorite, FAVORITES_FILE, favoriteKey, parseFavorites, serializeFavorites } from '../favorites';
import { type FiltersFile, parseFiltersFile, serializeFilters } from '../filters';
import { KEYS_EXT } from '../keys';
import { LABELS_FILE, parseLabels, serializeLabels, type SpaceLabel } from '../labels';
import { RULES_FILE } from '../rules';
import { mergeMe, parseMe, serializeMe } from '../me';
import { CALENDARS_FILE, mergeCalendarChoice, parseCalendarChoice } from '../outlook';
import { giveTo, givenTo, mergePeople, parsePeople, refKey } from '../people';
import { mergeOrders, ORDER_FILE, parseOrders, serializeOrders } from '../order';
import { mergeQuickOrders, parseQuickOrder, QUICK_NOTES_FILE, serializeQuickOrder } from '../quick-notes';
import { parseSpace, serializeSpace } from '../space';
import { parseList, serializeList, type Task, type TaskEntry, type Section, TASK_LIST_EXT } from '../tasks';
import { LEVEL_FILE, mergeLevels, parseLevel } from './level';
import { canonical, mergeFields, mergeOrder, mergeRecords, mergeValue, spreadOrder } from './merge-records';

// Merging a file changed on both sides, by what kind of file it is. See design/sync.md, section 5.

export type MergeKind = 'text' | 'tasks' | 'board' | 'filters' | 'favorites' | 'calendars' | 'labels' | 'quickNotes' | 'orders' | 'space' | 'me' | 'people' | 'agents' | 'trash' | 'syncLevel' | 'seen' | 'created';

const TRASH_INDEX = '.scrawl/trash/index.json';

/** How a file is merged; null for a file that cannot be (an attachment). */
export function mergeKindOf(path: string): MergeKind | null {
  const lower = path.toLowerCase();
  // A keys file is lines of text too: two devices that changed different keys keep both; so is a
  // collection's rules file, two devices that changed different rules keeping both.
  if (lower.endsWith('.md') || lower.endsWith(KEYS_EXT) || lower === RULES_FILE || lower.endsWith(`/${RULES_FILE}`)) return 'text';
  if (lower.endsWith(TASK_LIST_EXT)) return 'tasks';
  if (lower.endsWith(BOARD_EXT)) return 'board';
  if (lower === '.scrawl/filters.json') return 'filters';
  if (lower === FAVORITES_FILE) return 'favorites';
  if (lower === CALENDARS_FILE) return 'calendars';
  if (lower === LABELS_FILE) return 'labels';
  if (lower === QUICK_NOTES_FILE) return 'quickNotes';
  if (lower === ORDER_FILE) return 'orders';
  if (lower === '.scrawl/space.json') return 'space';
  if (lower === '.scrawl/me.json') return 'me';
  if (lower === '.scrawl/people.json') return 'people';
  if (lower === '.scrawl/agents.json') return 'agents';
  if (lower === TRASH_INDEX) return 'trash';
  // A device's own times of what was made: on the server, what its person no longer sees leaves it (design/permissions.md 4.6).
  if (lower.startsWith(`${CREATED_DIR}/`) && lower.endsWith('.json')) return 'created';
  if (lower === LEVEL_FILE) return 'syncLevel';
  // A person's seen mentions: what either device saw (design/mentions.html).
  if (lower.startsWith(`${SEEN_DIR}/`) && lower.endsWith('.json')) return 'seen';
  return null;
}

export interface Merged {
  text: string;
  /** False when the two sides changed the same lines of a note differently; `text` is then the local one. */
  clean: boolean;
}

/**
 * Lines of a note from three versions. Changes on different lines are both taken, also on lines
 * next to each other. Where both sides changed the same lines, the words are merged; lines both
 * sides added at the same place are all kept, what came from the other side first. Where both
 * changed the same words, the merge is not clean.
 */
export function mergeText(base: string, local: string, remote: string): Merged {
  if (local === remote || remote === base) return { text: local, clean: true };
  if (local === base) return { text: remote, clean: true };
  // Without a base to go on, as on a first sync, two whole notes would be put one after the other.
  const lines = mergeSequence(base.split('\n'), local.split('\n'), remote.split('\n'), {
    bothAdded: base.trim() === '' ? undefined : keepBoth,
    clash: (was, mine, theirs) => {
      const words = mergeSequence(wordsOf(was.join('\n')), wordsOf(mine.join('\n')), wordsOf(theirs.join('\n')), {});
      return words && words.join('').split('\n');
    },
  });
  return lines ? { text: lines.join('\n'), clean: true } : { text: local, clean: false };
}

/** A text as words and the spaces between them, which joined make the text again. */
const wordsOf = (text: string) => text.split(/(\s+)/).filter((part) => part !== '');

const sameItems = <T>(a: readonly T[], b: readonly T[], at = 0) => b.every((item, i) => a[at + i] === item);

/**
 * Lines both sides added at the same place: one side's alone when it has the other's in it, at
 * its start or its end (the other side has what was sent from here, and more); else the other
 * side's first, then this one's.
 */
function keepBoth<T>(mine: T[], theirs: T[]): T[] {
  if (mine.length >= theirs.length && (sameItems(mine, theirs) || sameItems(mine, theirs, mine.length - theirs.length))) return mine;
  if (theirs.length > mine.length && (sameItems(theirs, mine) || sameItems(theirs, mine, theirs.length - mine.length))) return theirs;
  return [...theirs, ...mine];
}

/** A change one side made to a base: what is from `start` up to `end` there becomes `items`. */
interface Hunk<T> {
  start: number;
  end: number;
  items: T[];
  mine: boolean;
}

/**
 * Three versions of a sequence merged: the changes of both sides from the base, where they do not
 * touch the same items. Two changes clash when they change the same items of the base, or when
 * both add at the same place; `bothAdded` settles the second, `clash` either; null when one is
 * not settled.
 */
function mergeSequence<T>(
  base: T[],
  mine: T[],
  theirs: T[],
  settle: { bothAdded?: (mine: T[], theirs: T[]) => T[]; clash?: (base: T[], mine: T[], theirs: T[]) => T[] | null },
): T[] | null {
  const hunks = (to: T[], isMine: boolean): Hunk<T>[] =>
    diffIndices(base, to).map((d) => ({ start: d.buffer1[0], end: d.buffer1[0] + d.buffer1[1], items: d.buffer2Content, mine: isMine }));
  const all = [...hunks(mine, true), ...hunks(theirs, false)].sort((a, b) => a.start - b.start || a.end - b.end);
  // A change that added at a place clashes with one that added there too, or that changed items around it.
  const clash = (a: Hunk<T>, b: Hunk<T>) => (a.start === a.end && b.start === b.end ? a.start === b.start : a.start < b.end && b.start < a.end);
  const out: T[] = [];
  let at = 0;
  for (let i = 0; i < all.length; ) {
    // The changes that clash with one another, one after the other.
    const group = [all[i]!];
    let end = all[i]!.end;
    for (i++; i < all.length && group.some((h) => clash(h, all[i]!)); i++) {
      group.push(all[i]!);
      end = Math.max(end, all[i]!.end);
    }
    const start = group[0]!.start;
    out.push(...base.slice(at, start));
    at = end;
    const mineOnes = group.filter((h) => h.mine);
    const theirOnes = group.filter((h) => !h.mine);
    // One side's alone, or the same change on both.
    const applied = (side: Hunk<T>[]) => {
      const items: T[] = [];
      let from = start;
      for (const h of side) {
        items.push(...base.slice(from, h.start), ...h.items);
        from = h.end;
      }
      return [...items, ...base.slice(from, end)];
    };
    if (mineOnes.length === 0 || theirOnes.length === 0) {
      out.push(...applied(group));
      continue;
    }
    const [ours, others] = [applied(mineOnes), applied(theirOnes)];
    if (sameItems(ours, others) && ours.length === others.length) {
      out.push(...ours);
      continue;
    }
    const added = start === end && settle.bothAdded;
    const settled = added ? settle.bothAdded!(ours, others) : (settle.clash?.(base.slice(start, end), ours, others) ?? null);
    if (!settled) return null;
    out.push(...settled);
  }
  out.push(...base.slice(at));
  return out;
}

const byId = <T extends { id: string }>(record: T) => record.id;

function mergeTasks(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseList) as [ReturnType<typeof parseList>, ReturnType<typeof parseList>, ReturnType<typeof parseList>];
  const sections = mergeRecords<Section>(b.sections, l.sections, r.sections, byId, (was, mine, theirs) => mergeFields(was, mine, theirs));
  const merged = mergeRecords<Task>(b.tasks, l.tasks, r.tasks, byId, mergeTask);
  // Subtasks go with their parent; a top-level task's place is its section.
  const tasks = spreadOrder(merged, (t) => (t.parent ? `p:${t.parent}` : `s:${t.section ?? ''}`));
  // Read back, so that what the file reader makes of it (a subtask whose parent is gone) is merged too.
  return serializeList(parseList(serializeList({ sections, tasks })));
}

function mergeTimeline<T extends { id: string; at: string }>(base: T[], local: T[], remote: T[]): T[] {
  const merged = mergeRecords<T>(base, local, remote, byId, (was, mine, theirs) => mergeFields(was, mine, theirs, 'edited' as keyof T & string));
  // The entries of both sides, in the order they happened.
  return [...merged].sort((a, c) => (a.at < c.at ? -1 : a.at > c.at ? 1 : a.id < c.id ? -1 : a.id > c.id ? 1 : 0));
}

/** A task changed on both sides: its fields as any record's, the later change winning; its timeline and who worked on it from both. */
function mergeTask(was: Task | undefined, mine: Task, theirs: Task): Task {
  const task = mergeFields(was, mine, theirs, 'updated');
  const timeline = mergeTimeline<TaskEntry>(was?.timeline ?? [], mine.timeline ?? [], theirs.timeline ?? []);
  if (timeline.length > 0) task.timeline = timeline;
  else delete task.timeline;
  const worked = mergeWorkedOn(was?.workedOn, mine.workedOn, theirs.workedOn);
  if (worked.length > 0) task.workedOn = worked;
  else delete task.workedOn;
  return task;
}

function mergeCard(was: Card | undefined, mine: Card, theirs: Card, oneOwner: boolean): Card {
  const card = mergeFields(was, mine, theirs, 'updated');
  // Subtasks one by one, as the timeline: what each side added stays, and a change on one side is kept.
  const subtasks = mergeRecords(was?.subtasks ?? [], mine.subtasks ?? [], theirs.subtasks ?? [], byId, (b, l, r) => mergeFields(b, l, r));
  const merged: Card = { ...card, timeline: mergeTimeline(was?.timeline ?? [], mine.timeline, theirs.timeline) };
  if (subtasks.length > 0) merged.subtasks = subtasks;
  else delete merged.subtasks;
  // Who it is given to, person by person: one added on each side both stay, one taken off on a side goes. A deal keeps the one owner of the later change.
  if (!oneOwner) {
    const { assignee, coassignees } = giveTo(mergeRecords(givenTo(was ?? {}), givenTo(mine), givenTo(theirs), refKey, (b, l, r) => mergeFields(b, l, r)));
    if (assignee) merged.assignee = assignee;
    else delete merged.assignee;
    if (coassignees.length > 0) merged.coassignees = coassignees;
    else delete merged.coassignees;
  }
  // Attached files the same way: what each side attached stays, one taken off on a side goes.
  const files = mergeRecords(was?.attachments ?? [], mine.attachments ?? [], theirs.attachments ?? [], byId, (b, l, r) => mergeFields(b, l, r));
  if (files.length > 0) merged.attachments = files;
  else delete merged.attachments;
  // Who worked on it: everyone either side has, at the later time.
  const worked = mergeWorkedOn(was?.workedOn, mine.workedOn, theirs.workedOn);
  if (worked.length > 0) merged.workedOn = worked;
  else delete merged.workedOn;
  return merged;
}

/**
 * Two devices that gave one key to different cards: the card made later takes the next free key,
 * whichever device merges.
 */
function separateKeys(cards: Card[], nextKey: number): { cards: Card[]; nextKey: number } {
  let next = Math.max(nextKey, ...cards.map((c) => c.key + 1));
  const holders = new Map<number, Card[]>();
  for (const card of cards) holders.set(card.key, [...(holders.get(card.key) ?? []), card]);
  const renumbered = new Map<string, number>();
  for (const group of holders.values()) {
    if (group.length < 2) continue;
    const later = [...group].sort((a, c) => (a.created < c.created ? -1 : a.created > c.created ? 1 : a.id < c.id ? -1 : a.id > c.id ? 1 : 0)).slice(1);
    for (const card of later) renumbered.set(card.id, next++);
  }
  return { cards: cards.map((c) => (renumbered.has(c.id) ? { ...c, key: renumbered.get(c.id)! } : c)), nextKey: next };
}

/** A part of a board that may be left out, merged as one value: left out when the merge has none. */
function mergeOptional<K extends keyof Board>(key: K, b: Board, l: Board, r: Board): Partial<Pick<Board, K>> {
  const value = mergeValue(b[key], l[key], r[key]);
  return value === undefined ? {} : ({ [key]: value } as Partial<Pick<Board, K>>);
}

function mergeBoard(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseBoard) as [Board, Board, Board];
  const columns = mergeRecords(b.columns, l.columns, r.columns, byId, (was, mine, theirs) => mergeFields(was, mine, theirs));
  const phases = mergeRecords(b.phases, l.phases, r.phases, byId, (was, mine, theirs) => mergeFields(was, mine, theirs));
  const merged = mergeRecords(b.cards, l.cards, r.cards, byId, (was, mine, theirs) => mergeCard(was, mine, theirs, !!mergeValue(b.next, l.next, r.next)));
  const keyed = separateKeys(merged, Math.max(l.nextKey, r.nextKey));
  const board: Board = {
    prefix: mergeValue(b.prefix, l.prefix, r.prefix),
    nextKey: keyed.nextKey,
    phasesOn: mergeValue(b.phasesOn, l.phasesOn, r.phasesOn),
    ...(mergeValue(b.view, l.view, r.view) === 'list' && { view: 'list' as const }),
    columns,
    phases,
    // The board's own fields, its piece of an app and what that set up on it, as either side left them.
    ...mergeOptional('fields', b, l, r),
    ...mergeOptional('role', b, l, r),
    ...mergeOptional('next', b, l, r),
    ...mergeOptional('dropAsks', b, l, r),
    ...mergeOptional('face', b, l, r),
    ...mergeOptional('blocks', b, l, r),
    ...mergeOptional('wins', b, l, r),
    ...mergeOptional('loses', b, l, r),
    ...mergeOptional('press', b, l, r),
    cards: spreadOrder(keyed.cards, (c) => c.column),
  };
  // Read back, so that a card in a column deleted on the other side, or two current phases, are put right.
  return serializeBoard(parseBoard(serializeBoard(board)));
}

/** Saved filters by id; the ready filters were given when either side gave them. */
function mergeFilterFile(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseFiltersFile) as [FiltersFile, FiltersFile, FiltersFile];
  return serializeFilters(mergeRecords(b.filters, l.filters, r.filters, byId, (was, mine, theirs) => mergeFields(was, mine, theirs)), Math.max(l.presets, r.presets));
}

/** The favorites starred on both sides, each one by what it is, in the order both sides gave them. */
function mergeFavoritesFile(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseFavorites) as [Favorite[], Favorite[], Favorite[]];
  return serializeFavorites(mergeRecords(b, l, r, favoriteKey, (was, mine, theirs) => mergeFields(was, mine, theirs)));
}

/** A space's labels from both sides: one is the same label by its name in any case, its color the side that changed it. */
function mergeLabelsFile(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseLabels) as [SpaceLabel[], SpaceLabel[], SpaceLabel[]];
  return serializeLabels(mergeRecords(b, l, r, (label) => label.name.toLowerCase(), (was, mine, theirs) => mergeFields(was, mine, theirs)));
}

interface TrashRecord {
  name: string;
  from: string;
  deleted: string;
}

function parseTrashIndex(text: string): TrashRecord[] {
  try {
    const items = (JSON.parse(text) as { items?: unknown }).items;
    return Array.isArray(items) ? items.filter((r): r is TrashRecord => typeof r?.name === 'string') : [];
  } catch {
    return [];
  }
}

function mergeTrash(base: string, local: string, remote: string): string {
  const [b, l, r] = [base, local, remote].map(parseTrashIndex) as [TrashRecord[], TrashRecord[], TrashRecord[]];
  const items = mergeRecords(b, l, r, (record) => record.name, (was, mine, theirs) => mergeFields(was, mine, theirs));
  return `${JSON.stringify({ version: 1, items }, null, 2)}\n`;
}

/** When things were made, by path lowercased (core/created.ts), as rows. */
function parseCreated(text: string): { path: string; at: string }[] {
  try {
    const data = JSON.parse(text) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
    return Object.entries(data as Record<string, unknown>).flatMap(([path, at]) => (typeof at === 'string' ? [{ path, at }] : []));
  } catch {
    return [];
  }
}

function mergeCreated(base: string, local: string, remote: string): string {
  const rows = mergeRecords(parseCreated(base), parseCreated(local), parseCreated(remote), (row) => row.path, (was, mine, theirs) => mergeFields(was, mine, theirs));
  return JSON.stringify(Object.fromEntries(rows.map((row) => [row.path, row.at])), null, 1);
}

const MERGERS: Record<Exclude<MergeKind, 'text'>, (base: string, local: string, remote: string) => string> = {
  tasks: mergeTasks,
  board: mergeBoard,
  filters: mergeFilterFile,
  favorites: mergeFavoritesFile,
  calendars: mergeCalendarChoice,
  labels: mergeLabelsFile,
  quickNotes: (base, local, remote) => serializeQuickOrder(mergeQuickOrders(parseQuickOrder(base), parseQuickOrder(local), parseQuickOrder(remote), mergeOrder)),
  orders: (base, local, remote) => serializeOrders(mergeOrders(parseOrders(base), parseOrders(local), parseOrders(remote), mergeOrder)),
  space: (base, local, remote) => serializeSpace(mergeFields(parseSpace(base), parseSpace(local), parseSpace(remote))),
  me: (base, local, remote) => {
    const me = mergeMe(parseMe(base), parseMe(local), parseMe(remote), mergeFields);
    return me ? serializeMe(me) : local;
  },
  people: mergePeople,
  agents: mergeAgents,
  trash: mergeTrash,
  created: mergeCreated,
  syncLevel: mergeLevels,
  seen: mergeSeen,
};

/** The structure a file of a kind is read into, to tell whether two writings of it say the same. */
const READERS: Record<Exclude<MergeKind, 'text'>, (text: string) => unknown> = {
  tasks: parseList,
  board: parseBoard,
  filters: parseFiltersFile,
  favorites: parseFavorites,
  calendars: parseCalendarChoice,
  labels: parseLabels,
  quickNotes: parseQuickOrder,
  orders: parseOrders,
  space: parseSpace,
  me: parseMe,
  people: parsePeople,
  agents: parseAgents,
  trash: parseTrashIndex,
  created: parseCreated,
  syncLevel: parseLevel,
  seen: parseSeen,
};

/**
 * A file changed on both sides, merged from its base. A result that says what one side says is
 * that side's text as it is, so that a merge never rewrites a file only to write it differently.
 */
export function mergeFile(kind: MergeKind, base: string, local: string, remote: string): Merged {
  if (kind === 'text') return mergeText(base, local, remote);
  const text = MERGERS[kind](base, local, remote);
  const read = READERS[kind];
  const result = canonical(read(text));
  if (result === canonical(read(remote))) return { text: remote, clean: true };
  if (result === canonical(read(local))) return { text: local, clean: true };
  return { text, clean: true };
}
