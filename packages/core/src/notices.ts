import { BOARD_EXT, type Board, gaveTo, isFinished, parseBoard, type TimelineEntry } from './board';
import { lastReminded, REMIND_EVERY_MS, remindedBy, type WorkedOn } from './activity';
import { type Given, givenTo, isAgentId, isMyWork, ownerOf } from './people';
import { itemLink, mentionsOf, plainText } from './sync/chat';
import { parseList, TASK_LIST_EXT, type Task, type TaskEntry } from './tasks';

// What a change to a board or a task list tells people (design/notifications.md): someone was
// mentioned in a card's comment or description, or a task's description; a card or a task was
// given to someone; someone was reminded of one given to them; a card someone opened is finished. The server sees the file before and after a write and tells those it names;
// the change is read from the files alone, so the app, an agent and an older device all count.
// Who did it comes from what the file says of it: a comment's or a giving's stamp, else the last
// one who worked on it, else whoever wrote the file. No one is told of what they did themselves.

/** Someone, by the id the file has them under, with the name it has. */
export interface NoticeBy {
  id?: string;
  name?: string;
}

/** One thing that tells one person. */
export interface Notice {
  /** `back`: a card of an agent's sent back to it from review (design/agent-tickets.md 4). `finish`: a card the one told opened, done or dropped. */
  kind: 'mention' | 'assign' | 'remind' | 'column' | 'back' | 'finish';
  /** The person told, by the id of their `me.json`; on a server, their account. */
  to: string;
  by: NoticeBy;
  item: { kind: 'card' | 'task'; id: string; title: string; key?: string; due?: string | null };
  /** Where a mention was: in a comment, by its id, or in the description. */
  in?: { comment: string } | 'description';
  /** A comment's words, plain: what a notification of a mention in it says under its title. */
  text?: string;
  /** Where someone was mentioned, as written: the comment or the description; what an agent woken by it is shown (design/agent-wake.md 6.4). */
  said?: string;
  /** The column a card came to, and whether it was made there rather than moved there; sent back, the one it left. */
  column?: { name: string; added: boolean; from?: string };
  /** Given to an agent by someone else: the agent, its owner told (design/agent-tickets.md 5). */
  agent?: { id: string; name: string };
  /** What a click opens: the card or the task, at the comment. */
  href: string;
}

/** What a person on a server is told of (design/notifications.md 7): all of it until they turn some off. */
export interface NotifyChoices {
  mentions: boolean;
  assignments: boolean;
  reminders: boolean;
  /** The morning's notification. */
  due: boolean;
  /** A card come to a column that tells them. */
  columns: boolean;
  /** A card they opened, done or dropped. */
  finished: boolean;
}

export const NOTIFY_CHOICES = ['mentions', 'assignments', 'reminders', 'due', 'columns', 'finished'] as const satisfies readonly (keyof NotifyChoices)[];

/** The choice each kind of notice follows. */
export const CHOICE_OF: Record<Notice['kind'], keyof NotifyChoices> = { mention: 'mentions', assign: 'assignments', remind: 'reminders', column: 'columns', back: 'assignments', finish: 'finished' };

/** Whether a path's file is one whose changes can tell someone: a board or a task list. */
export const tellsPeople = (path: string) => path.endsWith(BOARD_EXT) || path.endsWith(TASK_LIST_EXT);

/** The one who worked on it last, from `workedOn`. */
function lastWorker(workedOn: WorkedOn[] | undefined): NoticeBy | null {
  const last = [...(workedOn ?? [])].sort((a, b) => b.at.localeCompare(a.at))[0];
  return last && (last.id || last.name) ? { ...(last.id && { id: last.id }), ...(last.name && { name: last.name }) } : null;
}

const stampBy = (stamp: { by?: string; byId?: string }): NoticeBy | null => (stamp.byId || stamp.by ? { ...(stamp.byId && { id: stamp.byId }), ...(stamp.by && { name: stamp.by }) } : null);

/** Those a card or a task is given to now and was not before. */
function newlyGiven(before: Given | undefined, after: Given): { id: string; name?: string }[] {
  const had = new Set(givenTo(before ?? {}).map((ref) => ref.id));
  return givenTo(after).flatMap(({ id, name }) => (id && !had.has(id) ? [{ id, name }] : []));
}

/** A giving: the one given it told, and, given to an agent by someone not of its owner's, its owner too. */
function givings(to: string, by: NoticeBy, item: Notice['item'], href: string, name: string | undefined): Notice[] {
  const told: Notice = { kind: 'assign', to, by, item, href };
  if (!isAgentId(to) || !by.id || ownerOf(by.id) === ownerOf(to)) return [told];
  return [told, { ...told, to: ownerOf(to), agent: { id: to, name: name ?? '' } }];
}

/**
 * The reminders new on a timeline, each telling the one reminded; one within an hour of the same
 * person's last to the same, written by hand, tells no one.
 */
function newReminders(before: readonly (TimelineEntry | TaskEntry)[] | undefined, after: readonly (TimelineEntry | TaskEntry)[] | undefined) {
  const had = new Set((before ?? []).map((entry) => entry.id));
  return (after ?? []).flatMap((entry) => {
    if (entry.kind !== 'remind' || had.has(entry.id)) return [];
    const remind = entry;
    return remindedBy(remind).flatMap(({ id }) => {
      if (!id) return [];
      const last = lastReminded(before, remind.byId, id);
      return last && Date.parse(remind.at) - Date.parse(last) < REMIND_EVERY_MS ? [] : [{ to: id, by: stampBy(remind) }];
    });
  });
}

/** Those mentioned in `after` and not in `before`. */
const newMentions = (before: string | undefined, after: string | undefined) => {
  const had = new Set(mentionsOf(before ?? ''));
  return mentionsOf(after ?? '').filter((id) => !had.has(id));
};

function readable(text: string): boolean {
  try {
    const data: unknown = JSON.parse(text);
    return typeof data === 'object' && data !== null && !Array.isArray(data);
  } catch {
    return false;
  }
}

const short = (text: string) => {
  const words = plainText(text);
  return words.length > 140 ? `${words.slice(0, 139)}…` : words;
};

/**
 * What a write of a board or a task list tells people: `before` and `after` its text, `space`
 * the space's id, `path` the file's path in it, `writer` whoever wrote it. A file new to the
 * place tells no one: what it holds was done somewhere else already.
 */
export function noticesFrom(input: { space: string; path: string; before: string | null; after: string; writer: NoticeBy }): Notice[] {
  // One that cannot be read is no before: everything in it would look new.
  if (input.before === null || !readable(input.before) || !readable(input.after)) return [];
  const found = input.path.endsWith(BOARD_EXT) ? boardNotices(input) : input.path.endsWith(TASK_LIST_EXT) ? taskNotices(input) : [];
  const seen = new Set<string>();
  return found.filter((notice) => {
    // Nobody is told of what they did themselves.
    if (notice.by.id && notice.by.id === notice.to) return false;
    const key = `${notice.kind}\n${notice.to}\n${notice.item.id}\n${typeof notice.in === 'object' ? notice.in.comment : (notice.in ?? '')}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function boardNotices(input: { space: string; path: string; before: string | null; after: string; writer: NoticeBy }): Notice[] {
  let was: Board;
  let now: Board;
  try {
    was = parseBoard(input.before!);
    now = parseBoard(input.after);
  } catch {
    return [];
  }
  const out: Notice[] = [];
  const before = new Map(was.cards.map((card) => [card.id, card]));
  for (const card of now.cards) {
    const old = before.get(card.id);
    const item = { kind: 'card' as const, id: card.id, title: card.title, key: `${now.prefix}-${card.key}`, due: card.due };
    const href = (comment?: string) => itemLink({ kind: 'card', space: input.space, path: input.path, id: card.id, ...(comment && { comment }) });
    const worker = lastWorker(card.workedOn) ?? input.writer;
    for (const given of newlyGiven(old, card)) {
      const entry = [...card.timeline].reverse().find((each) => each.kind === 'assign' && gaveTo(each).some((ref) => ref.id === given.id));
      out.push(...givings(given.id, (entry && stampBy(entry)) ?? worker, item, href(), given.name));
    }
    const oldComments = new Map((old?.timeline ?? []).flatMap((each) => (each.kind === 'comment' ? [[each.id, each.text] as const] : [])));
    for (const entry of card.timeline) {
      if (entry.kind !== 'comment') continue;
      for (const to of newMentions(oldComments.get(entry.id), entry.text)) {
        out.push({ kind: 'mention', to, by: stampBy(entry) ?? worker, item, in: { comment: entry.id }, text: short(entry.text), said: entry.text, href: href(entry.id) });
      }
    }
    for (const to of newMentions(old?.description, card.description)) out.push({ kind: 'mention', to, by: worker, item, in: 'description', said: card.description, href: href() });
    for (const { to, by } of newReminders(old?.timeline, card.timeline)) out.push({ kind: 'remind', to, by: by ?? worker, item, href: href() });
    const column = now.columns.find((each) => each.id === card.column);
    // An agent's card sent back to it from review: what its owner asked since it came there goes with it (design/agent-tickets.md 4).
    const left = old && was.columns.find((each) => each.id === old.column);
    const sentBack = left?.kind === 'review' && (column?.kind === 'backlog' || column?.kind === 'active');
    for (const { id: agent } of givenTo(card)) {
      if (!sentBack || !agent || !isAgentId(agent)) continue;
      const latest = [...card.timeline].reverse();
      const moved = latest.find((each) => each.kind === 'move' && each.to === card.column);
      const came = latest.findIndex((each) => each.kind === 'move' && each.to === left.id);
      const asked = latest.slice(0, came < 0 ? undefined : came).find((each) => each.kind === 'comment' && each.byId === ownerOf(agent));
      const words = asked?.kind === 'comment' ? asked : undefined;
      out.push({
        kind: 'back',
        to: agent,
        by: (moved && stampBy(moved)) ?? worker,
        item,
        column: { name: column.name, added: false, from: left.name },
        ...(words && { in: { comment: words.id }, text: short(words.text), said: words.text }),
        href: href(words?.id),
      });
    }
    // Come to a column: whoever opened the card hears that it is finished (design/notifications.md 21), and those the column tells that it came, moved or made there (20).
    const finished = old && column && isFinished(now, card) && left?.kind !== column.kind;
    const opener = finished && card.author?.id && !isAgentId(card.author.id) ? card.author.id : undefined;
    if (column && old?.column !== card.column && (opener || column.notify?.length)) {
      const moved = old ? [...card.timeline].reverse().find((each) => each.kind === 'move' && each.to === card.column) : undefined;
      const by = (moved && stampBy(moved)) ?? worker;
      // One told by a giving in the same write hears of that alone.
      const told = new Set(out.filter((each) => each.kind === 'assign' && each.item.id === card.id).map((each) => each.to));
      if (opener && !told.has(opener)) out.push({ kind: 'finish', to: opener, by, item, column: { name: column.name, added: false }, href: href() });
      for (const person of column.notify ?? []) {
        if (person.id && !told.has(person.id)) out.push({ kind: 'column', to: person.id, by, item, column: { name: column.name, added: !old }, href: href() });
      }
    }
  }
  return out;
}

function taskNotices(input: { space: string; path: string; before: string | null; after: string; writer: NoticeBy }): Notice[] {
  const before = new Map<string, Task>(parseList(input.before!).tasks.map((task) => [task.id, task]));
  const out: Notice[] = [];
  for (const task of parseList(input.after).tasks) {
    const old = before.get(task.id);
    const item = { kind: 'task' as const, id: task.id, title: task.title, due: task.due };
    const href = itemLink({ kind: 'task', space: input.space, path: input.path, id: task.id });
    const worker = lastWorker(task.workedOn) ?? input.writer;
    for (const given of newlyGiven(old, task)) {
      const entry = [...(task.timeline ?? [])].reverse().find((each) => each.kind === 'assign' && each.given?.id === given.id);
      out.push(...givings(given.id, (entry && stampBy(entry)) ?? worker, item, href, given.name));
    }
    for (const to of newMentions(old?.description, task.description)) out.push({ kind: 'mention', to, by: worker, item, in: 'description', said: task.description, href });
    for (const { to, by } of newReminders(old?.timeline, task.timeline)) out.push({ kind: 'remind', to, by: by ?? worker, item, href });
  }
  return out;
}

/**
 * What a notification of a notice says (design/notifications.md 2 and 3, design/mentions.html): its
 * title says first what it is about, a card by its key and title, a task by its title, as Help
 * marks them (📋, ✅); under it who did what, a comment's words after a mention, and where it is
 * (`where`) when nothing else says it. A person goes by their first name, as `nameOf` has it now;
 * an agent by its name and whose it is: "Claude Code (Laptop) · Kaan".
 */
export function noticeWords(notice: Notice, where: string, nameOf: (id: string) => string | undefined = () => undefined): { title: string; body: string } {
  const first = (name: string | undefined) => name?.trim().split(/\s+/)[0];
  const by = notice.by.id;
  // An agent's stamp has whose it is after its name already ("Claude Code · Kaan Arslan"): its own part only.
  const who = by && isAgentId(by)
    ? [notice.by.name?.split(' · ')[0]?.trim() || 'An agent', first(nameOf(ownerOf(by)))].filter(Boolean).join(' · ')
    : first((by && nameOf(by)) || notice.by.name) || 'Someone';
  const title = notice.item.kind === 'card' ? `📋 ${[notice.item.key, notice.item.title].filter(Boolean).join(' ')}` : `✅ ${notice.item.title}`;
  // An agent goes by its own name, without whose: it is the one told's.
  if (notice.kind === 'assign') return { title, body: `${who} gave it to ${notice.agent ? notice.agent.name.split(' · ')[0]?.trim() || 'your agent' : 'you'} · ${where}` };
  if (notice.kind === 'back') return { title, body: `${who} moved it back to ${notice.column?.name ?? 'a column'}` };
  if (notice.kind === 'column' || notice.kind === 'finish') return { title, body: `${who} ${notice.column?.added ? 'added' : 'moved'} it to ${notice.column?.name ?? 'a column'}` };
  if (notice.kind === 'remind') {
    const due = notice.item.due && new Date(`${notice.item.due}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return { title, body: `${who} reminded you · ${due ? `Due ${due}` : where}` };
  }
  // The words without the mention of the one told at their start: the title says it is them.
  const told = nameOf(notice.to);
  const said = told && notice.text?.startsWith(`@${told}`) ? notice.text.slice(told.length + 1).replace(/^[\s,:]+/, '') : notice.text;
  return { title, body: said ? `${who} mentioned you: ${said}` : `${who} mentioned you in the description · ${where}` };
}

// ---------- the morning's due work ----------

/** A piece of work due, as the morning's notification names it: a card by its key, a task by its name. */
export interface DueWork {
  name: string;
  due: string;
  /** A task's time on its day (design/day-planning.md 2.6). */
  time?: string;
}

/**
 * The work of the person `me` in a board or a task list that is due on one of `days` and not
 * finished (design/notifications.md 5): Today's rule, given to them or to an agent of theirs, or
 * given to no one and made by them. A file that cannot be read has none.
 */
export function dueWorkIn(path: string, text: string, me: string, days: string[]): DueWork[] {
  if (!readable(text)) return [];
  const on = new Set(days);
  if (path.endsWith(BOARD_EXT)) {
    const board = parseBoard(text);
    return board.cards
      .filter((card) => card.due && on.has(card.due) && !isFinished(board, card) && isMyWork(card, me))
      .map((card) => ({ name: `${board.prefix}-${card.key}`, due: card.due! }));
  }
  if (path.endsWith(TASK_LIST_EXT)) {
    return parseList(text)
      .tasks.filter((task) => task.due && on.has(task.due) && !task.done && isMyWork(task, me))
      .map((task) => ({ name: task.title, due: task.due!, ...(task.time && { time: task.time }) }));
  }
  return [];
}

/** A list's tasks that have a day and a time and are not done: those that tell at their time (design/day-planning.md 2.6). */
export function timedTasksIn(text: string): Task[] {
  if (!readable(text)) return [];
  return parseList(text).tasks.filter((task) => task.due && task.time && !task.done);
}

/**
 * What the morning's notification says: 📅 Today, then "2 due today, 1 due tomorrow" and the first
 * of them by name (design/mentions.html); null when nothing is due.
 */
export function dueWords(work: DueWork[], today: string): { title: string; body: string } | null {
  if (!work.length) return null;
  // What has a time first, by it, said with it (design/day-planning.md 2.6).
  const byTime = (a: DueWork, b: DueWork) => (a.time ? 0 : 1) - (b.time ? 0 : 1) || (a.time ?? '').localeCompare(b.time ?? '');
  const now = work.filter((each) => each.due === today).sort(byTime);
  const later = work.filter((each) => each.due !== today).sort(byTime);
  const count = [now.length && `${now.length} due today`, later.length && `${later.length} due tomorrow`].filter(Boolean).join(', ');
  const names = [...now, ...later].map((each) => (each.time ? `${each.name} at ${each.time}` : each.name));
  const which = names.length <= 3 ? names.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
  return { title: '📅 Today', body: `${count}: ${which}` };
}
