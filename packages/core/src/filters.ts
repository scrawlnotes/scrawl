import { t } from '@scrawlnotes/i18n';
import { basename, dirname, type VaultFs } from './fs';
import { type Board, type Card, cardValues, isFinished } from './board';
import { type Condition, type Field, isComplete, matchesCondition, readCondition } from './collection';
import { sameLabel } from './labels';
import { type Given, givenTo, isAgentId, isMyWork, type PersonRef, refKey } from './people';
import { spaceOf } from './spaces';
import type { Subtask } from './subtasks';
import { addDays, type Priority, type Task } from './tasks';
import { parentOf } from './under';

/**
 * When the tasks a filter shows are due. Today, this week and the next 7 days take in what is
 * overdue too, as the Today view does.
 */
export type DueRule = 'any' | 'overdue' | 'today' | 'week' | 'next7' | 'none';

export const DUE_RULES: DueRule[] = ['any', 'overdue', 'today', 'week', 'next7', 'none'];

/** A saved view over every task list: the open tasks that match all of its choices. */
export interface TaskFilter {
  id: string;
  name: string;
  due: DueRule;
  /** The priorities shown, 4 being none; empty shows every one. */
  priorities: Priority[];
  /** The folders looked in, with the folders inside them; `''` is the whole personal space, a space's top the whole space. Empty looks everywhere. */
  folders: string[];
  /** Text the title or the description has, in any case; empty for any. */
  text: string;
  /** The labels shown, any one of them, whatever their case; none or empty shows every task and card. */
  labels?: string[];
  /** Who what is shown is given to, any one of them: a person's or an agent's id, or one of `GIVEN`. None or empty takes anyone and no one. */
  assignees?: string[];
  /** Only what is given to the user: in spaces with people, by the id of their `me.json`. `assignees` asks it too; an older filter has only this. */
  mine?: true;
  /** On a board: only the cards under one of these cards, by their ids (design/cards-under.html). */
  under?: string[];
  /** Conditions on the boards' own fields, by key. They are about cards: with any, the filter shows no tasks. */
  fields?: Condition[];
  /** In Tasks, what it shows is put under whom it is given to (design/tasks.md 2.7); by day when left out. */
  group?: 'person';
  /** The folder it sits in, in the sidebar; none for the top of the personal space. Not what it looks in: that is `folders`. */
  folder?: string;
}

/** What a filter picks, without its name, its id and where it sits. */
export type FilterChoices = Omit<TaskFilter, 'id' | 'name' | 'folder'>;

/** What filtering a list or a board where it is picks: a filter's choices without the folders, which are where it is. */
export type PlaceChoices = Omit<FilterChoices, 'folders'>;

/** Choices that ask nothing: a list or a board filtered by them shows all it has. */
export const NO_CHOICES: PlaceChoices = { due: 'any', priorities: [], text: '' };

/** Who a task or a card is given to, as a filter asks it besides a person's or an agent's id. */
export const GIVEN = { me: 'me', others: 'others', nobody: 'none' } as const;

/** What Tasks asks as it opens (design/tasks.md 2.4): the user's own work, everywhere, and nothing else. */
export const TASKS_OPENING: FilterChoices = { due: 'any', priorities: [], folders: [], text: '', assignees: [GIVEN.me] };

export const FILTERS_FILE = '.scrawl/filters.json';

/** The words of a list, without what is not a word or is only spaces; none when nothing is left. */
function words(raw: unknown): string[] | undefined {
  const kept = Array.isArray(raw) ? raw.filter((each): each is string => typeof each === 'string' && each.trim() !== '') : [];
  return kept.length > 0 ? kept : undefined;
}

/** What a filter or a list's filtering picks, as a file has it: what is not one of the choices is read as asking nothing. */
export function readChoices(raw: unknown): PlaceChoices {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<FilterChoices>;
  const labels = words(data.labels);
  const assignees = words(data.assignees);
  const under = words(data.under);
  const fields = Array.isArray(data.fields) ? data.fields.map((c) => readCondition(c)).filter((c): c is Condition => c !== null) : [];
  return {
    due: DUE_RULES.includes(data.due as DueRule) ? (data.due as DueRule) : 'any',
    priorities: Array.isArray(data.priorities) ? data.priorities.filter((p): p is Priority => [1, 2, 3, 4].includes(p)) : [],
    text: typeof data.text === 'string' ? data.text : '',
    ...(labels && { labels }),
    ...(assignees && { assignees }),
    ...(data.mine === true && { mine: true }),
    ...(under && { under }),
    ...(fields.length > 0 && { fields }),
    ...(data.group === 'person' && { group: 'person' as const }),
  };
}

/**
 * The saved filters as their file has them, and `presets`: 1 while it holds the ready filters the
 * app gave before Tasks, `PRESETS` once those were taken away, 0 for a file that never had them.
 */
export interface FiltersFile {
  filters: TaskFilter[];
  presets: number;
}

/** Reads the filters file. Anything that is not a usable filter is left out. */
export function parseFiltersFile(text: string): FiltersFile {
  let data: { filters?: unknown; presets?: unknown } | null;
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return { filters: [], presets: 0 };
  }
  const presets = typeof data?.presets === 'number' && Number.isInteger(data.presets) && data.presets > 0 ? data.presets : 0;
  if (!Array.isArray(data?.filters)) return { filters: [], presets };
  const filters: TaskFilter[] = [];
  for (const raw of data.filters as Partial<TaskFilter>[]) {
    if (!raw || typeof raw.id !== 'string' || typeof raw.name !== 'string') continue;
    // Unknown fields are kept, so a newer version's choices survive an older one saving.
    const { labels: _labels, assignees: _assignees, mine: _mine, under: _under, fields: _fields, group: _group, ...rest } = raw;
    filters.push({
      ...rest,
      id: raw.id,
      name: raw.name,
      ...readChoices(raw),
      folders: Array.isArray(raw.folders) ? raw.folders.filter((f): f is string => typeof f === 'string') : [],
      folder: typeof raw.folder === 'string' ? raw.folder : undefined,
    });
    const filter = filters[filters.length - 1]!;
    if (!filter.folder) delete filter.folder;
  }
  return { filters, presets };
}

/** Reads the saved filters. Anything that is not a usable filter is left out. */
export const parseFilters = (text: string): TaskFilter[] => parseFiltersFile(text).filters;

export const serializeFilters = (filters: TaskFilter[], presets = 0) => `${JSON.stringify({ version: 1, ...(presets > 0 && { presets }), filters }, null, 2)}\n`;

/** The filters file of a vault; none when there is no file yet. */
async function readFiltersFile(fs: VaultFs): Promise<FiltersFile> {
  try {
    return parseFiltersFile(await fs.readText(FILTERS_FILE));
  } catch {
    return { filters: [], presets: 0 };
  }
}

/** The saved filters of a vault; none when there is no file yet. */
export const loadFilters = async (fs: VaultFs): Promise<TaskFilter[]> => (await readFiltersFile(fs)).filters;

/** Writes the saved filters, the file keeping which ready filters were given. */
export async function saveFilters(fs: VaultFs, filters: TaskFilter[]): Promise<void> {
  const { presets } = await readFiltersFile(fs);
  await fs.writeText(FILTERS_FILE, serializeFilters(filters, presets));
}

/** What the filters file says once the ready filters were taken away: an older version, which gave them at 1, gives none again. */
export const PRESETS = 2;

/** The ready filters the app gave before Tasks (design/filters.md 4.3), by id: their names and what each picked. */
const GIVEN_BEFORE: Record<string, { name: string; picks: Partial<FilterChoices> }> = {
  p1: { name: 'Priority 1', picks: { priorities: [1] } },
  p2: { name: 'Priority 2', picks: { priorities: [2] } },
  p3: { name: 'Priority 3', picks: { priorities: [3] } },
  'given-me': { name: 'Given to me', picks: { assignees: [GIVEN.me] } },
  'given-others': { name: 'Given to others', picks: { assignees: [GIVEN.others] } },
  'no-date': { name: 'No date', picks: { due: 'none' } },
};

/** Whether a filter is a ready one still as it was given: its name, and what it picks. */
function asGiven(filter: TaskFilter): boolean {
  const given = GIVEN_BEFORE[filter.id];
  if (!given || filter.name !== given.name) return false;
  const picks = (c: Partial<FilterChoices>) => JSON.stringify([c.due ?? 'any', c.priorities ?? [], c.folders ?? [], (c.text ?? '').trim(), c.labels ?? [], assigneesOf(c), c.fields ?? [], c.group ?? '']);
  return picks(filter) === picks(given.picks);
}

/**
 * Takes the ready filters away, once (design/tasks.md 8.3): Tasks shows what they showed, and they
 * would fill Saved. One changed or renamed stays, and so does one `starred` says is in Favorites.
 * Returns the filters left; null when it was done already, or there is no file to do it in.
 */
export async function clearPresetFilters(fs: VaultFs, starred: (id: string) => boolean): Promise<TaskFilter[] | null> {
  const { filters, presets } = await readFiltersFile(fs);
  if (presets >= PRESETS || (presets === 0 && filters.length === 0)) return null;
  const left = filters.filter((filter) => !asGiven(filter) || starred(filter.id));
  await fs.writeText(FILTERS_FILE, serializeFilters(left, PRESETS));
  return left;
}

/** The last day of the week `today` is in. Weeks run from Monday to Sunday. */
export function endOfWeek(today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return addDays(today, (7 - new Date(y, m - 1, d).getDay()) % 7);
}

function dueMatches(rule: DueRule, due: string | null, today: string): boolean {
  switch (rule) {
    case 'any':
      return true;
    case 'none':
      return due === null;
    case 'overdue':
      return due !== null && due < today;
    case 'today':
      return due !== null && due <= today;
    case 'week':
      return due !== null && due <= endOfWeek(today);
    case 'next7':
      return due !== null && due <= addDays(today, 6);
  }
}

/** The conditions on boards' fields that ask anything: the ones with a value where they need one. */
const fieldConditions = (filter: Pick<FilterChoices, 'fields'>) => (filter.fields ?? []).filter(isComplete);

/** Who the choices take, as given to; an older filter's `mine` is the user. */
export const assigneesOf = (choices: Pick<Partial<FilterChoices>, 'assignees' | 'mine'>): string[] =>
  choices.assignees?.length ? choices.assignees : choices.mine ? [GIVEN.me] : [];

/** Whether choices ask anything: with none, a list or a board filtered by them shows all it has. */
export const asksAnything = (choices: PlaceChoices) =>
  choices.due !== 'any' ||
  choices.priorities.length > 0 ||
  choices.text.trim() !== '' ||
  !!choices.labels?.length ||
  !!choices.under?.length ||
  assigneesOf(choices).length > 0 ||
  fieldConditions(choices).length > 0;

/** Whether Tasks is as it opens: the user's own work, with nothing picked in Filter or searched for. */
export function isOpening(choices: FilterChoices): boolean {
  const { assignees: _assignees, mine: _mine, ...rest } = choices;
  const who = assigneesOf(choices);
  return who.length === 1 && who[0] === GIVEN.me && choices.folders.length === 0 && !asksAnything(rest);
}

/** Who something is given to and who made it: what says whose work it is. */
type Whose = Given & { author?: PersonRef | null };

/**
 * Whether something is given to one of `asked`; asking no one takes everything. The user's is their
 * work as Tasks' Mine has it (design/tasks.md 7.1): given to them or to an agent of theirs, or to
 * no one and made by them. Others' is what is given to someone and is not the user's; what is given
 * to them together with others is theirs. Without `me`,
 * as in the personal space, everything is the user's.
 */
function givenMatches(asked: string[], item: Whose, me: string | undefined): boolean {
  if (asked.length === 0) return true;
  const refs = givenTo(item);
  const given = refs.length > 0;
  const mine = !me || isMyWork(item, me);
  return asked.some((who) => (who === GIVEN.nobody ? !given : who === GIVEN.me ? mine : who === GIVEN.others ? given && !mine : refs.some((ref) => ref.id === who)));
}

/** Whether something with these labels has one of `asked`, whatever their case; asking none takes everything. */
const labelsMatch = (asked: string[] | undefined, labels: string[] | undefined) =>
  !asked?.length || asked.some((name) => (labels ?? []).some((label) => sameLabel(label, name)));

/** Whether anything is chosen, a condition still without its value too: what a list's or a board's look keeps while it is picked. */
export const choosesAnything = (choices: PlaceChoices) => asksAnything(choices) || !!choices.fields?.length;

/** Whether a title or its description has the text, in any case; no text takes everything. */
function textMatches(text: string, item: { title: string; description?: string }): boolean {
  const asked = text.trim().toLowerCase();
  return !asked || `${item.title}\n${item.description ?? ''}`.toLowerCase().includes(asked);
}

/** Whether something in `folder` is in one of the folders a filter looks in; `''` takes the whole personal space. */
function inFolders(folders: string[], folder: string): boolean {
  return folders.length === 0 || folders.some((f) => (f === '' ? spaceOf(folder) === null : folder === f || folder.startsWith(`${f}/`)));
}

/**
 * Whether a task, done or not, is one the choices take, wherever it is: what a list filtered
 * where it is shows. Conditions on boards' fields are about cards and take no task. `me` is the
 * user's id, for what is given to them.
 */
export function taskMatches(choices: PlaceChoices, task: Task, today: string, me?: string): boolean {
  if (fieldConditions(choices).length > 0 || !dueMatches(choices.due, task.due, today)) return false;
  if (choices.priorities.length > 0 && !choices.priorities.includes(task.priority)) return false;
  return labelsMatch(choices.labels, task.labels) && givenMatches(assigneesOf(choices), task, me) && textMatches(choices.text, task);
}

/**
 * What a filtered list shows of its tasks: those that match, true, and the tasks above them, false,
 * which keep them where they are; a task in neither is not shown. A subtask that does not match
 * is not shown under one that does.
 */
export function taskPicks(tasks: Task[], matches: (task: Task) => boolean): Map<string, boolean> {
  const children = new Map<string, Task[]>();
  for (const task of tasks) if (task.parent) children.set(task.parent, [...(children.get(task.parent) ?? []), task]);
  const picks = new Map<string, boolean>();
  const visit = (task: Task): boolean => {
    const own = matches(task);
    // Every subtask is looked at, so that each one's own answer is kept.
    const below = (children.get(task.id) ?? []).map(visit).some(Boolean);
    if (own || below) picks.set(task.id, own);
    return own || below;
  };
  for (const task of tasks) if (!task.parent || !tasks.some((each) => each.id === task.parent)) visit(task);
  return picks;
}

/**
 * Whether an open task of the list at `list` is one the filter shows; none is when the filter
 * asks about boards' fields. `me` is the user's id, for a filter of what is given to them; in the
 * personal space everything is theirs.
 */
export function matchesFilter(filter: FilterChoices, list: string, task: Task, today: string, me?: string): boolean {
  return !task.done && inFolders(filter.folders, dirname(list)) && taskMatches(filter, task, today, spaceOf(list) ? me : undefined);
}

/**
 * Whether an open subtask of a card or a record, in the board or the collection at `path`, is one
 * the filter shows: asked as a task without labels, and one given to no one is whose its card is.
 */
export function matchesFilterSubtask(filter: FilterChoices, path: string, subtask: Subtask, of: Whose, today: string, me?: string): boolean {
  const asTask: Task & Given = { ...subtask, parent: null, order: 0, updated: subtask.created, ...(!subtask.assignee && { assignee: of.assignee, coassignees: of.coassignees }), author: of.author };
  return matchesFilter(filter, path, asTask, today, me);
}

const byDue = (a: Task, b: Task) =>
  (a.due ?? '￿').localeCompare(b.due ?? '￿') || a.priority - b.priority || a.order - b.order;

/**
 * The tasks a filter shows, by the list they are in, in the order the lists come. In each list
 * they go by due day, the undated last, then by priority.
 */
export function filterTasks(filter: FilterChoices, lists: Record<string, Task[]>, today: string, me?: string): { list: string; tasks: Task[] }[] {
  return Object.entries(lists)
    .map(([list, tasks]) => ({ list, tasks: tasks.filter((task) => matchesFilter(filter, list, task, today, me)).sort(byDue) }))
    .filter((group) => group.tasks.length > 0);
}

/**
 * Whether a card of `whole`, finished or not, is one the choices take, as a task would be, and by
 * the board's own fields: what a board filtered where it is shows.
 */
export function cardMatches(choices: PlaceChoices, whole: Board, card: Card, today: string, me?: string): boolean {
  if (!dueMatches(choices.due, card.due, today)) return false;
  if (!givenMatches(assigneesOf(choices), card, me)) return false;
  if (choices.priorities.length > 0 && !choices.priorities.includes(card.priority)) return false;
  if (!labelsMatch(choices.labels, card.labels) || !textMatches(choices.text, card)) return false;
  if (choices.under?.length && !choices.under.includes(parentOf(whole, card)?.id ?? '')) return false;
  // A condition on a field the card's board does not have leaves the card out.
  const fields = whole.fields ?? [];
  const values = { values: cardValues(whole, card) };
  return fieldConditions(choices).every((c) => fields.some((f) => f.key === c.field) && matchesCondition(values, { fields }, c, today));
}

/** Whether a card of the board at `board` is one the filter shows: not finished, and matching as a task would. */
export function matchesFilterCard(filter: FilterChoices, board: string, whole: Board, card: Card, today: string, me?: string): boolean {
  return !isFinished(whole, card) && inFolders(filter.folders, dirname(board)) && cardMatches(filter, whole, card, today, spaceOf(board) ? me : undefined);
}

/** The fields the boards in a filter's folders have, by key, the first board's label and type for each: what its conditions can ask about. */
export function filterFields(filter: Pick<FilterChoices, 'folders'>, boards: Record<string, Board>): Field[] {
  const out = new Map<string, Field>();
  for (const [path, board] of Object.entries(boards)) {
    const folder = dirname(path);
    if (!inFolders(filter.folders, folder)) continue;
    for (const field of board.fields ?? []) if (!out.has(field.key)) out.set(field.key, field);
  }
  return [...out.values()];
}

/** The cards a filter shows, by the board they are on; in each by due day, the undated last, then priority. */
export function filterCards(filter: FilterChoices, boards: Record<string, Board>, today: string, me?: string): { board: string; cards: Card[] }[] {
  return Object.entries(boards)
    .map(([board, whole]) => ({
      board,
      cards: whole.cards
        .filter((card) => matchesFilterCard(filter, board, whole, card, today, me))
        .sort((a, b) => (a.due ?? '￿').localeCompare(b.due ?? '￿') || a.priority - b.priority || a.order - b.order),
    }))
    .filter((group) => group.cards.length > 0);
}

/** The open tasks of a list, or the unfinished cards of a board, that have no day. */
export interface Undated {
  path: string;
  tasks: Task[];
  cards: Card[];
}

/**
 * What has no day, by the list or the board it is in (design/tasks.md 2.6): the places in the
 * order of `order`, one it does not name after them; in each by priority, then as they are there.
 */
export function undatedByPlace(lists: Record<string, Task[]>, boards: Record<string, Board>, order: string[] = []): Undated[] {
  const inPlace = (a: { priority: Priority; order: number }, b: { priority: Priority; order: number }) => a.priority - b.priority || a.order - b.order;
  const groups: Undated[] = [
    ...Object.entries(lists).map(([path, tasks]) => ({ path, tasks: tasks.filter((task) => !task.done && !task.due).sort(inPlace), cards: [] })),
    ...Object.entries(boards).map(([path, board]) => ({ path, tasks: [], cards: board.cards.filter((card) => !card.due && !isFinished(board, card)).sort(inPlace) })),
  ].filter((group) => group.tasks.length + group.cards.length > 0);
  const at = (path: string) => (order.includes(path) ? order.indexOf(path) : order.length);
  return groups.sort((a, b) => at(a.path) - at(b.path));
}

/** What is given to one person or agent, or to no one: `who` null. */
export interface PersonWork<T> {
  who: PersonRef | null;
  items: T[];
}

/**
 * Work under whom it is given to (design/tasks.md 2.7): each one's by day, what is late first and
 * what has no day last, then by priority. The people go by name, then the agents, then the user
 * `me`, then what is given to no one. A card given to several is under each of them.
 */
export function byPerson<T>(items: T[], of: (item: T) => Given & { due: string | null; priority: Priority }, me?: string): PersonWork<T>[] {
  const groups = new Map<string, PersonWork<T>>();
  for (const item of items) {
    const refs = givenTo(of(item));
    for (const who of refs.length > 0 ? refs : [null]) {
      if (!groups.has(refKey(who))) groups.set(refKey(who), { who, items: [] });
      groups.get(refKey(who))!.items.push(item);
    }
  }
  const rank = (who: PersonRef | null) => (!who ? 3 : who.id === me ? 2 : isAgentId(who.id) ? 1 : 0);
  for (const group of groups.values()) {
    group.items.sort((a, b) => (of(a).due ?? '\uffff').localeCompare(of(b).due ?? '\uffff') || of(a).priority - of(b).priority);
  }
  return [...groups.values()].sort((a, b) => rank(a.who) - rank(b.who) || (a.who?.name ?? '').localeCompare(b.who?.name ?? ''));
}

/**
 * A name made of what a filter picks, for one left unnamed: `bug · Scrawl`, `This week · p1`.
 * `folderName` words a folder it looks in, `personName` a person or an agent it is given to.
 */
export function filterName(filter: FilterChoices, folderName: (folder: string) => string = basename, personName: (id: string) => string = (id) => id): string {
  const parts: string[] = [];
  if (filter.labels?.length) parts.push(filter.labels.join(', '));
  if (filter.due !== 'any') parts.push(t(`filter.due.${filter.due}`));
  if (filter.priorities.length > 0) {
    parts.push([...filter.priorities].sort().map((p) => (p === 4 ? t('filter.noPriority') : `p${p}`)).join(', '));
  }
  const who = assigneesOf(filter).map((id) => (id === GIVEN.me ? t('filter.mine') : id === GIVEN.others ? t('filter.others') : id === GIVEN.nobody ? t('people.nobody') : personName(id)));
  if (who.length > 0) parts.push(who.join(', '));
  if (filter.folders.length > 0) parts.push(filter.folders.map((f) => folderName(f)).join(', '));
  if (filter.text.trim()) parts.push(`“${filter.text.trim()}”`);
  return parts.join(' · ') || t('filter.everything');
}
