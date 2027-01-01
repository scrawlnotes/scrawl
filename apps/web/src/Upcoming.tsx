import {
  addDays,
  assigneesOf,
  atMinutes,
  type Given as GivenTo,
  MAX_MINUTES,
  type Board,
  byPerson,
  type CalendarEvent,
  type CalendarLook,
  type CalendarPart,
  type DayLoad,
  dayLoad,
  isOver,
  dayInToday,
  dayOf,
  type DueRecord,
  minutesOfDay,
  movedValues,
  recordLabel,
  refKey,
  stretchedValues,
  timeOf,
  type Card,
  collectionName,
  type DayThing,
  boardName,
  listName,
  type Where,
  dayRuns,
  dueCards,
  dueToday,
  dueUpcoming,
  eventsOn,
  type FilterChoices,
  GIVEN,
  isOpening,
  keyOf,
  matchesFilter,
  monthDays,
  type NewTask,
  parseRepeat,
  type PersonRef,
  repeatDoneOn,
  repeatsBetween,
  spaceOf,
  type Task,
  type TasksLook,
  timedOn,
  todaySummary,
  type Undated,
  type Waiting,
  weekDays,
  withoutWaiting,
} from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type CSSProperties, Fragment, type MouseEvent, type ReactElement, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type CalendarBox, choiceColor, TimeGrid } from './Calendar';
import { type CalendarRange, pageBox, pageWindow } from './device';
import type { TaskPlaceChoice } from './dialogs';
import { type FilterPlace, keepingWho, personText, ScopeButton, scopeItem, SearchBox, useFilter, withWho } from './FilterBar';
import { isBoardPath, isTaskListPath, listLabel, placeHeading, spaceLabel } from './items';
import { StillOpening } from './Loading';
import { Icon } from './Icon';
import { type RightClick, useGround, useRightClick, viewItem } from './rightClick';
import { clockNow, dateWords, DatePop, TaskComposer, useKept } from './TaskComposer';
import { eventsShown, openCalendarEvent, useCalendarAccounts, useCalendarEvents, useCalendarReading, useWorkday } from './calendars';
import { mentionWho, type ShownMention } from './MentionsView';
import { joined, type SpacePeople, WhoOf } from './People';
import { AllDayEvents, EventBox, eventBoxes, eventBoxMenu, EventChip, openEventBox } from './OutlookEvents';
import {
  asAdded,
  CardRow,
  type Dated,
  type DueSubtask,
  filteredStart,
  isSubtaskRef,
  lengthWords,
  placeOf,
  RecordRow,
  recordKey,
  recordsByDay,
  recordWords,
  repeatWords,
  splitDueCards,
  splitDueSubtasks,
  SubtaskRow,
  subtaskRefOf,
  type TaskActions,
  TaskItem,
  TaskPage,
  type TaskStart,
  toDate,
  WhoseContext,
} from './Tasks';
import type { Place } from './taskPlace';
import { clockText } from './text';

// Tasks on a computer (design/tasks.md; Scheduled before, and Today and Upcoming before that): the
// one view over every list and board. Its header says whose work it shows, the user's own as it
// opens, and has Search and Filter; as it opens it is as the Upcoming mockups have it: what is
// late first, with Reschedule, then today, always, with what was completed today under it, then
// only the days that have something, each with its tasks and cards and a row to add one on it; the
// free days between two of them are one faint line, which adds on the first of them. The days as a
// calendar are Calendar, a view of its own. No date, folded, ends the list. With other work than the user's own, or
// something picked or searched for, only the days that match show, without the free days, the rows
// to add on a day, the calendars' events and records; No date is unfolded.

/** What Tasks and Calendar are both given. */
interface Common {
  /** What is shown of every list and board: whose work the look asks for, filtered as it asks. */
  lists: Record<string, Task[]>;
  boards: Record<string, Board>;
  /** How it is looked at: whose work, what it is filtered by, whether No date is unfolded. */
  look: TasksLook;
  onLook: (look: TasksLook) => void;
  /** What Filter asks here: every space's labels, where, and the boards' fields. */
  place: FilterPlace;
  /** Everyone of every space, for whose work is shown; null with no space that has people. */
  team: SpacePeople | null;
  today: string;
  actions: TaskActions;
  /** Every list and section, for the list a new task goes in. */
  places: TaskPlaceChoice[];
  /** Adds a task: `typed.on` the day it was typed on, `typed.hidden` when the filter hides it (design/day-planning.md 6). */
  onAdd: (list: string, task: NewTask, typed: { on: string | null; hidden: boolean }) => void;
  /** Where a task added here starts: where one was last added from Tasks (design/new-task-place.md 3.1). */
  addFrom: Place;
  /** What the status bar says about the view. */
  onStatus: (parts: string[] | null) => void;
  /** The spaces still read as the app opens, said under the days read so far. */
  still?: string | null;
}

interface Props extends Common {
  /** What is shown that has no day, by its list or board. */
  undated: Undated[];
  /** The cards that wait on the person, as Tasks opens: first in the list, and not again by their day (design/agent-tickets.md 3). */
  waiting?: readonly Waiting[];
  /** A saved filter's or a label's view, which is this view kept (design/tasks.md 3 and 4): its name, a label's dot and space. It is never as Tasks opens. */
  page?: { title: string; lead?: ReactNode; detail?: string };
  /** What it asks besides what is picked here: a label's view its label, in its space. */
  base?: Partial<FilterChoices>;
  /** At the chips' end: Save as filter, or Revert and Save. */
  end?: ReactNode;
  /** Opens Calendar on a day, from the summary. */
  onCalendar: (day: string) => void;
  /** The mentions not read yet, for Today's summary. */
  mentions: BriefMentions;
  /** Opens a list, a board or a collection the summary names. */
  onPlace: (key: string) => void;
}

/** What a view of it is given besides: Add task's presses, whether it is as it opens, and what a task added starts with. */
/** In a view, a task is added with the day it was typed on. */
interface Given {
  onAdd: AddOn;
  asked: number;
  plain: boolean;
  start: TaskStart & Place;
}
type ViewProps = Omit<Props, 'onAdd'> & Given;
/** Calendar's month and its days besides: what its Filter turned off. */
type CalendarViewProps = Omit<CalendarProps, 'onAdd'> & Given & { hidden: readonly CalendarPart[]; /** The day adding was asked for. */ askedDay: string };
type AddOn = (list: string, task: NewTask, on: string | null) => void;

export const countOf = (undated: Undated[]) => undated.reduce((sum, group) => sum + group.tasks.length + group.cards.length, 0);

/** A month as `YYYY-MM`, `by` months on. */
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const date = new Date(y, m - 1 + by, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export const monthWords = (month: string) => toDate(`${month}-01`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });

/** A day as it heads its tasks: `Today · Thu, Oct 15`, `Tomorrow · Fri, Oct 16`, else `Mon, Oct 19`. */
export function dayHeading(day: string, today: string): ReactNode {
  if (day !== today && day !== addDays(today, 1)) return dateWords(day, today);
  return (
    <>
      {day === today ? t('tasks.today') : t('day.tomorrow')} <span className="when">· {dateWords(day, today)}</span>
    </>
  );
}

/** How full each day is, only as the view opens, on the user's own work (design/day-planning.md 3.3). */
export function useDayLoads(lists: Record<string, Task[]>, events: readonly CalendarEvent[], plain: boolean): (day: string) => DayLoad | null {
  const workday = useWorkday();
  const all = Object.values(lists).flat();
  return (day) => (plain ? dayLoad(all, events, day, workday) : null);
}

/** A day's load: `4h 15m / 8h` and its bar, red past the workday, a day off's total alone; and how many tasks have no duration, `· 2 with no duration`, or `· 2` where it is narrow. */
export function LoadLine({ load, short = false }: { load: DayLoad; short?: boolean }) {
  const words = load.limit === null ? lengthWords(load.minutes) : t('tasks.load', { minutes: lengthWords(load.minutes), limit: lengthWords(load.limit) });
  const none = t('tasks.noDuration', { count: load.none });
  return (
    <span className={isOver(load) ? 'load over' : 'load'} title={load.none > 0 ? `${words} · ${none}` : words}>
      {load.limit !== null && (
        <span className="lbar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, (load.minutes / load.limit) * 100)}%` }} />
        </span>
      )}
      {words}
      {load.none > 0 && <small> · {short ? load.none : none}</small>}
    </span>
  );
}

/** The free days between two that have something, as their line says them: `2 free days · Sat 17 – Sun 18`. */
export function freeWords({ from, to, count }: { from: string; to: string; count: number }, today: string): string {
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return t('tasks.freeDays', { count, from: freeDay(from, sameMonth, today), to: freeDay(to, sameMonth, today) });
}

/** A free day on its line: `Sat 17`, or the date when the free days run into another month. */
function freeDay(day: string, sameMonth: boolean, today: string): string {
  return sameMonth ? `${toDate(day).toLocaleDateString(locale(), { weekday: 'short' })} ${Number(day.slice(8))}` : dateWords(day, today);
}

/** A task in its list, a card on its board, a subtask of a card or a record, or a record a calendar brings, on a day of the calendar. */
export type Entry = { list: string; task: Task } | { board: string; card: Card } | DueSubtask | { calendar: DueRecord };

/** What a task, a card or a subtask is told apart by. */
const datedKey = (item: Dated) =>
  'calendar' in item ? `${item.calendar}@${item.id}` : isSubtaskRef(item) ? `${'board' in item ? item.board : item.collection}~${item.id}~${item.subtask}` : 'list' in item ? `${item.list}/${item.id}` : `${item.board}#${item.id}`;

const datedOf = (entry: Entry): Dated => ('calendar' in entry ? { calendar: entry.calendar.collection, id: entry.calendar.record.id } : 'subtask' in entry ? subtaskRefOf(entry) : 'task' in entry ? { list: entry.list, id: entry.task.id } : { board: entry.board, id: entry.card.id });

export const entryKey = (entry: Entry) => datedKey(datedOf(entry));

/** An entry as the views over every list show it: a task's row, a card's, a subtask's. */
export function EntryRow({ entry, lists, boards, today, actions }: { entry: Entry; lists: Record<string, Task[]>; boards: Record<string, Board>; today: string; actions: TaskActions }) {
  if ('calendar' in entry) return <RecordRow due={entry.calendar} day={dayInToday(entry.calendar, today)} today={today} actions={actions} />;
  if ('subtask' in entry) return <SubtaskRow due={entry} today={today} actions={actions} byDay />;
  if ('task' in entry) return <TaskItem list={entry.list} task={entry.task} tasks={lists[entry.list] ?? []} today={today} showDone={false} actions={actions} flat byDay />;
  return <CardRow board={entry.board} whole={boards[entry.board]!} card={entry.card} today={today} actions={actions} byDay />;
}

/**
 * Everything open with a day, by day: the tasks by priority, then the cards, then the subtasks of
 * cards and records; and the tasks, the cards and the subtasks apart, to count.
 */
export function datedByDay(lists: Record<string, Task[]>, boards: Record<string, Board>, today: string, subtasks: DueSubtask[], records: readonly DueRecord[] = []) {
  const due = dueToday(lists, today);
  const tasks = [...due.overdue, ...due.today, ...dueUpcoming(lists, today).flatMap((d) => d.tasks)];
  const cards = dueCards(boards);
  const byDay = new Map<string, Entry[]>();
  const put = (day: string, entry: Entry) => {
    const bucket = byDay.get(day);
    if (bucket) bucket.push(entry);
    else byDay.set(day, [entry]);
  };
  for (const each of tasks) put(each.task.due!, each);
  for (const each of cards) put(each.card.due!, each);
  for (const each of subtasks) put(each.subtask.due!, each);
  for (const each of records) put(each.day ?? dayInToday(each, today), { calendar: each });
  return { tasks, cards, subtasks, records, byDay };
}

/** A repeating task on a day ahead it will be on (design/day-planning.md 4.5). */
export interface RepeatAhead {
  list: string;
  task: Task;
  day: string;
}

/** The days from `from` to `to`, after tomorrow's eve, that open repeating tasks will be on past their next: to show faintly. */
export function repeatsAhead(lists: Record<string, Task[]>, today: string, from: string, to: string): Map<string, RepeatAhead[]> {
  const byDay = new Map<string, RepeatAhead[]>();
  const start = from > today ? from : addDays(today, 1);
  for (const [list, tasks] of Object.entries(lists)) {
    for (const task of tasks) {
      const rule = !task.done && task.due && task.recurrence ? parseRepeat(task.recurrence) : null;
      if (rule) {
        for (const day of repeatsBetween(rule, task.due!, start, to)) {
          const bucket = byDay.get(day);
          if (bucket) bucket.push({ list, task, day });
          else byDay.set(day, [{ list, task, day }]);
        }
      }
    }
  }
  return byDay;
}

const aheadKey = (ahead: RepeatAhead) => `rep:${ahead.list}#${ahead.task.id}@${ahead.day}`;
const priorityColor = (task: Task) => (task.priority < 4 ? `var(--sl-p${task.priority})` : 'var(--sl-faint)');

/** A repeating task's box on the hours of a day ahead: faint, not moved. */
export const aheadBox = (ahead: RepeatAhead): CalendarBox => ({
  key: aheadKey(ahead),
  title: ahead.task.title,
  sub: listLabel(ahead.list),
  start: `${ahead.day}T${ahead.task.time}`,
  minutes: ahead.task.duration ?? 30,
  color: priorityColor(ahead.task),
  task: true,
  movable: false,
  repeat: true,
});

/** A repeating task's chip on a day ahead: faint and dashed, only to look at; clicked, it opens. */
export function RepeatChip({ ahead, className = 'cal-t', onOpen }: { ahead: RepeatAhead; className?: string; onOpen: () => void }) {
  const { task } = ahead;
  const right = useRightClick();
  return (
    <button
      type="button"
      className={`${className} rep-ghost`}
      onContextMenu={(event) => right?.task(event, ahead.list, task)}
      style={task.priority < 4 ? ({ '--pc': priorityColor(task) } as CSSProperties) : undefined}
      title={`${task.title} · ${repeatWords(task.recurrence!)}`}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <i />
      {task.time && <em>{clockText(task.time)}</em>}
      <span>{task.title}</span>
    </button>
  );
}

/** A repeating task on a day ahead, in a phone's list: its row, faint, only to look at; tapped, it opens. */
export function RepeatAheadRow({ ahead, lists, today, actions }: { ahead: RepeatAhead; lists: Record<string, Task[]>; today: string; actions: TaskActions }) {
  return (
    <div className="rep-ahead">
      <TaskItem list={ahead.list} task={{ ...ahead.task, due: ahead.day }} tasks={lists[ahead.list] ?? []} today={today} showDone={false} actions={actions} flat byDay />
      <button type="button" className="rep-open" aria-label={`${ahead.task.title} · ${repeatWords(ahead.task.recurrence!)}`} onClick={() => actions.open?.(ahead.list, ahead.task.id)} />
    </div>
  );
}

/** How many tasks and cards, said the status bar's way. */
const countWords = (tasks: number, cards: number, records = 0) => [t('count.tasks', { count: tasks }), ...(cards > 0 ? [t('count.cards', { count: cards })] : []), ...(records > 0 ? [t('count.records', { count: records })] : [])];

/** What was completed today, from every list, the latest first, under today: found again, and opened again with its box. */
/** What was completed today, the last first: a repeating one done today once, done, on the day it was for. */
export function finishedToday(lists: Record<string, Task[]>, today: string): { list: string; task: Task }[] {
  return Object.entries(lists)
    .flatMap(([list, tasks]) =>
      tasks.flatMap((task) => {
        if (task.done && task.completed && dayOf(new Date(task.completed)) === today) return [{ list, task }];
        // A repeating one done today has gone on to its next day: it shows here once, done, on the day it was for.
        const done = repeatDoneOn(task, today);
        return done ? [{ list, task: { ...task, done: true, completed: done.at, due: done.was! } }] : [];
      }),
    )
    .sort((a, b) => (a.task.completed! < b.task.completed! ? 1 : -1));
}

export function CompletedToday({ lists, today, actions }: { lists: Record<string, Task[]>; today: string; actions: TaskActions }) {
  const [shown, setShown] = useState(false);
  const finished = finishedToday(lists, today);
  if (finished.length === 0) return null;
  return (
    <>
      <button type="button" className="qa" aria-expanded={shown} onClick={() => setShown(!shown)}>
        {t(shown ? 'tasks.hideCompletedToday' : 'tasks.showCompletedToday', { count: finished.length })}
      </button>
      {shown && finished.map(({ list, task }) => <TaskItem key={`${list}/${task.id}`} list={list} task={task} tasks={lists[list] ?? []} today={today} showDone={false} actions={actions} flat />)}
    </>
  );
}

/** The mentions not read yet: one opens where it is, `all` the Mentions view. */
export interface BriefMentions {
  fresh: readonly ShownMention[];
  open: (mention: ShownMention) => void;
  all: () => void;
}

/** Where a part of Today's summary goes: a day in the list, Overdue, or a day in the calendar's Day. */
export type BriefGo = 'list' | 'late' | 'calendar' | 'waiting';

type Opens = { list: string; id: string } | { board: string; id: string } | { collection: string; id: string } | { event: CalendarEvent };

/** A name as the summary says it: a long one cut short, said whole on hover. */
const shortName = (name: string) => (name.length > 40 ? `${name.slice(0, 39).trimEnd()}…` : name);

/** The time now, `HH:MM`, as the minutes go by. */
function useClock(): string {
  const [now, setNow] = useState(clockNow);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(clockNow()), 20_000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** A section of the list, `late` or a day, brought to the top once the list is there. */
export function scrollToSection(day: string) {
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector(`.sec[data-day="${day}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })));
}

/** Words with nodes in their `{name}`s. */
const filled = (text: string, nodes: Record<string, ReactNode>): ReactNode => text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? <Fragment key={i}>{nodes[part]}</Fragment> : part));

/** A list's, a board's or a collection's own name. */
const placeName = (key: string) => (isTaskListPath(key) ? listName(key) : isBoardPath(key) ? boardName(key) : collectionName(key));

/**
 * Today's summary, under Tasks' header as it opens, on one's own work (design/day-planning.md 7):
 * the day and where its work is, what is next, the P1s, what is late and the mentions not read;
 * once the day's work is over, tomorrow. Each part opens what it says.
 */
export function TodayBrief({ lists, boards: all, today, actions, mentions, onGo, onPlace, waiting = [] }: {
  lists: Record<string, Task[]>;
  boards: Record<string, Board>;
  /** The cards that wait on the person: said apart, and not among the day's. */
  waiting?: readonly Waiting[];
  today: string;
  actions: TaskActions;
  mentions: BriefMentions;
  onGo: (to: BriefGo, day: string) => void;
  /** Opens a list, a board or a collection. */
  onPlace: (key: string) => void;
}) {
  const boards = withoutWaiting(all, waiting);
  const tomorrow = addDays(today, 1);
  const events = useCalendarEvents(today, tomorrow);
  const reading = useCalendarReading(today, today);
  const timed = events.filter((event) => !!event.start);
  const load = useDayLoads(lists, timed, true)(today);
  const now = useClock();
  const due = dueToday(lists, today);
  const cards = splitDueCards(boards, today);
  const subtasks = splitDueSubtasks(actions.dueSubtasks(), today);
  const records = actions.dueRecords();
  const byDay = recordsByDay(records, today);
  // A list's name, with its space where another list, board or collection has the same.
  const keys = [...Object.keys(lists), ...Object.keys(boards), ...records.map((d) => d.collection)];
  const seen = new Map<string, Set<string>>();
  for (const key of keys) seen.set(placeName(key), (seen.get(placeName(key)) ?? new Set()).add(key));
  const place = (key: string) => ({ key, name: seen.get(placeName(key))!.size > 1 ? `${placeName(key)} · ${spaceLabel(spaceOf(key))}` : placeName(key) });
  const subtask = (d: DueSubtask): DayThing<Opens> => ({
    title: d.subtask.title,
    ref: 'board' in d ? { board: d.board, id: d.card.id } : { collection: d.collection, id: d.record.id },
    place: place(placeOf(d)),
    p1: d.subtask.priority === 1,
  });
  const record = (d: DueRecord, day: string): DayThing<Opens> => {
    const at = d.start.slice(0, 10) === day ? timeOf(d.start) : null;
    return { title: recordLabel(d.record) || t('collection.untitled'), ref: { collection: d.collection, id: d.record.id }, place: place(d.collection), ...(at && { time: at }) };
  };
  const dayOf = (day: string, tasks: { list: string; task: Task }[], dayCards: { board: string; card: Card }[], daySubtasks: DueSubtask[]): DayThing<Opens>[] => [
    ...tasks.map(({ list, task }) => ({ title: task.title, ref: { list, id: task.id }, place: place(list), ...(task.time && { time: task.time }), p1: task.priority === 1 })),
    ...dayCards.map(({ board, card }) => ({ title: card.title, ref: { board, id: card.id }, place: place(board), p1: card.priority === 1 })),
    ...daySubtasks.map(subtask),
    ...(byDay.get(day) ?? []).map((d) => record(d, day)),
  ];
  const meeting = (event: CalendarEvent) => ({ title: event.title || t('outlook.noTitle'), ref: { event }, start: event.start!, ...(event.end && { end: event.end }) });
  const parts = todaySummary<Opens, ShownMention>({
    today,
    now,
    open: dayOf(today, due.today, cards.today, subtasks.today),
    done: finishedToday(lists, today).length,
    late: [
      ...due.overdue.map(({ list, task }) => ({ title: task.title, ref: { list, id: task.id }, day: task.due! })),
      ...cards.overdue.map(({ board, card }) => ({ title: card.title, ref: { board, id: card.id }, day: card.due! })),
      ...subtasks.overdue.map((d) => ({ ...subtask(d), day: d.subtask.due! })),
      ...records.filter((d) => d.late).map((d) => ({ ...record(d, ''), day: d.day ?? d.start.slice(0, 10) })),
    ],
    meetings: timed.filter((event) => timedOn(event, today)).map(meeting),
    allDay: events.filter((event) => !event.start && event.day <= today && today <= event.lastDay).map((event) => ({ title: event.title || t('outlook.noTitle'), ref: { event } })),
    tomorrow: {
      open: dayOf(tomorrow, dueUpcoming(lists, today).find((d) => d.day === tomorrow)?.tasks ?? [], cards.later.get(tomorrow) ?? [], subtasks.later.get(tomorrow) ?? []),
      meetings: timed.filter((event) => event.start!.slice(0, 10) === tomorrow).map(meeting),
    },
    load,
    mentions: mentions.fresh,
    waiting: waiting.length,
    names: 3,
  });
  // A span, not a button: a button stays one box, and a long part would not wrap with the sentence.
  const link = (text: string, run: () => void, late = false, whole?: string) => (
    <span role="button" tabIndex={0} className={late ? 'late' : undefined} title={whole === text ? undefined : whole} onClick={run} onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && (event.preventDefault(), run())}>
      {text}
    </span>
  );
  const named = (title: string, ref: Opens, late = false) => link(shortName(title), () => open(ref), late, title);
  const open = (ref: Opens) =>
    'event' in ref ? openCalendarEvent(ref.event) : 'board' in ref ? actions.openCard(ref.board, ref.id) : 'collection' in ref ? actions.openRecord(ref.collection, ref.id) : actions.show?.(ref.list, ref.id);
  /** A few tasks by name, with the time one has and P1 beside it. */
  const names = (items: { title: string; ref: Opens; p1?: boolean; time?: string }[]) =>
    joined(
      items.map((each) => {
        const name = each.time ? filled(t('brief.at', { time: clockText(each.time) }), { title: named(each.title, each.ref) }) : named(each.title, each.ref);
        return each.p1 ? filled(t('brief.p1Mark'), { title: name }) : name;
      }),
    );
  const where = ({ places, more }: Where) => joined([...places.map((each) => link(shortName(each.name), () => onPlace(each.key), false, each.name)), ...(more > 0 ? [t('brief.moreLists', { count: more })] : [])]);
  const said: ReactNode[] = [];
  const last: ReactNode[] = [];
  /** What is late and the mentions, said together in one sentence. */
  const sayLast = () => {
    if (last.length > 0) said.push(filled(t(last.length > 1 ? 'brief.and' : 'brief.alone'), { a: last[0], b: last[1] }));
    last.length = 0;
  };
  for (const part of parts) {
    if (part.kind === 'day') {
      const tasks = part.open + part.done > 0 && link(t('brief.tasks', { count: part.open + part.done }), () => onGo('list', today));
      const meetings = (text: string) => link(text, () => onGo('calendar', today));
      const fresh = part.left === part.meetings;
      let lead: ReactNode;
      if (tasks && part.meetings > 0 && fresh && part.done === 0) lead = filled(t('brief.day'), { what: filled(t('brief.both'), { tasks, meetings: meetings(t('brief.meetings', { count: part.meetings })) }) });
      else if (tasks) {
        lead = filled(t('brief.day'), { what: tasks });
        if (part.done > 0) lead = filled(t('brief.dayDone', { done: part.done }), { lead });
        if (part.left > 0) lead = filled(t('brief.dayLeft'), { lead, left: meetings(t('brief.left', { count: part.left })) });
      } else lead = filled(t('brief.day'), { what: meetings(t(fresh ? 'brief.meetings' : 'brief.left', { count: part.left })) });
      const words = part.open === 0 ? 'brief.lead' : part.named ? (part.done > 0 ? 'brief.namesLeft' : 'brief.names') : part.where.places.length === 1 && part.where.more === 0 ? (part.done > 0 ? 'brief.restAllIn' : 'brief.allIn') : part.done > 0 ? 'brief.restIn' : 'brief.in';
      said.push(filled(t(words, { count: part.open }), { lead: <b>{lead}</b>, places: where(part.where), names: part.named && names(part.named) }));
    } else if (part.kind === 'allDone') said.push(<b>{t('brief.allDone', { count: part.count })}</b>);
    else if (part.kind === 'nothing') said.push(<b>{t(reading ? 'outlook.reading' : 'brief.nothing')}</b>);
    else if (part.kind === 'noMore') said.push(said.length === 0 ? <b>{t('brief.noMore')}</b> : t('brief.noMore'));
    else if (part.kind === 'over') {
      const { minutes, limit } = part.load;
      said.push(filled(t('brief.alone'), { a: link(t('brief.over', { minutes: lengthWords(minutes), limit: lengthWords(limit!) }), () => onGo('calendar', today), true) }));
    } else if (part.kind === 'next') said.push(filled(t('brief.next'), { what: link(t('brief.at', { title: shortName(part.title), time: clockText(part.time) }), () => open(part.ref), false, part.title) }));
    else if (part.kind === 'allDay') said.push(filled(t('brief.allDay'), { items: joined([...part.items.map((each) => named(each.title, each.ref)), ...(part.more > 0 ? [t('brief.more', { count: part.more })] : [])]) }));
    else if (part.kind === 'p1')
      said.push(part.items.length > 0 ? filled(t('brief.p1', { count: part.count }), { items: joined(part.items.map((each) => named(each.title, each.ref))) }) : filled(t('brief.alone'), { a: link(t('brief.p1s', { count: part.count }), () => onGo('list', today)) }));
    else if (part.kind === 'late') last.push(part.one ? link(t('brief.lateOne', { count: part.one.days, title: shortName(part.one.title) }), () => open(part.one!.ref), true, part.one.title) : link(t('brief.late', { count: part.count }), () => onGo('late', today), true));
    else if (part.kind === 'mention') last.push(link(t('brief.mention', { name: mentionWho(part.mention), where: part.mention.item.key ?? part.mention.item.title }), () => mentions.open(part.mention)));
    else if (part.kind === 'mentions') last.push(link(t('brief.mentions', { count: part.count }), mentions.all));
    else if (part.kind === 'waiting') {
      sayLast();
      said.push(filled(t('brief.alone'), { a: link(t('brief.waiting', { count: part.count }), () => onGo('waiting', today)) }));
    } else {
      sayLast();
      const what = [
        ...(part.named ? [names(part.named)] : part.open > 0 ? [filled(t('brief.tasksIn'), { tasks: link(t('brief.tasks', { count: part.open }), () => onGo('list', tomorrow)), places: where(part.where) })] : []),
        ...(part.meetings > 0 ? [filled(t('brief.from', { time: clockText(part.first!) }), { meetings: link(t('brief.meetings', { count: part.meetings }), () => onGo('calendar', tomorrow)) })] : []),
      ];
      said.push(what.length === 0 ? t('brief.tomorrowNone') : filled(t('brief.tomorrowIs'), { what: what.length > 1 ? filled(t('brief.with'), { a: what[0], b: what[1] }) : what[0] }));
    }
  }
  sayLast();
  return (
    <p className="brief">
      {said.map((each, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          {each}
        </Fragment>
      ))}
    </p>
  );
}

/** The header's Add task, pressed: `asked` counts the presses, and a view opens adding at each new one. */
/** Runs `then` when `value` changes, not when the view is made: a day window kept open comes back with it. */
function useChanged(value: string, then: () => void) {
  const seen = useRef(value);
  useEffect(() => {
    if (value === seen.current) return;
    seen.current = value;
    then();
  }, [value]);
}

function useAsked(asked: number, open: () => void) {
  const seen = useRef(asked);
  useEffect(() => {
    if (asked === seen.current) return;
    seen.current = asked;
    open();
  }, [asked]);
}

/** The tasks, cards and subtasks that are late, to be given another day at once. */
export function overdueOf(lists: Record<string, Task[]>, boards: Record<string, Board>, actions: TaskActions, today: string): Dated[] {
  return [
    ...dueToday(lists, today).overdue.map(({ list, task }) => ({ list, id: task.id })),
    ...splitDueCards(boards, today).overdue.map(({ board, card }) => ({ board, id: card.id })),
    ...splitDueSubtasks(actions.dueSubtasks(), today).overdue.map(subtaskRefOf),
  ];
}

/** A task's or a card's right-click menu, from where a calendar shows it; a subtask and a record have none. */
const entryMenu = (right: RightClick | null, actions: TaskActions, entry: Entry): ((event: MouseEvent) => void) | undefined => {
  if (!right || 'calendar' in entry || 'subtask' in entry) return undefined;
  if ('task' in entry) return (event) => right.task(event, entry.list, entry.task);
  return (event) => right.card(event, entry.board, entry.card, () => actions.openCard(entry.board, entry.card.id));
};

export function Upcoming(props: Props) {
  const { today, onStatus, look, onLook, team, page } = props;
  const chosen = look.choices;
  const plain = !page && isOpening(chosen);
  const who = assigneesOf(chosen);
  const mine = who.length === 1 && who[0] === GIVEN.me;
  // Under whom it is given to, where that is more than the user (design/tasks.md 2.7).
  const people = !!team && !mine && chosen.group === 'person';
  /** Filter and Search leave whose work it is, and how it is grouped, as they were: Clear too. */
  const change = (next: Parameters<typeof keepingWho>[1]) => onLook({ ...look, choices: keepingWho(chosen, next) });
  const groupBy = (group: 'person' | null) => {
    const { group: _group, ...rest } = chosen;
    onLook({ ...look, choices: group ? { ...rest, group } : rest });
  };
  const changeWho = (next: string[]) => onLook({ ...look, choices: withWho(chosen, next) });
  const filter = useFilter(props.place, chosen, change, props.end);
  // A task added while it is filtered starts with what is picked (design/filters.md 2.4); one the view then hides says so.
  const asking: FilterChoices = { ...chosen, ...props.base };
  const start = { ...(plain ? {} : filteredStart(asking, today, null)), ...props.addFrom };
  const onAdd: AddOn = (list, task, on) => props.onAdd(list, task, { on, hidden: !plain && !matchesFilter(asking, list, asAdded(task), today, team?.me) });
  const [asked, setAsked] = useState(0);
  useEffect(() => () => onStatus(null), []);
  const right = useRightClick();
  /** The ground between and under the days. */
  const ground = useGround((event) => {
    const late = overdueOf(props.lists, withoutWaiting(props.boards, props.waiting ?? []), props.actions, today);
    return [
      { label: t('tasks.add'), icon: 'plus', run: () => setAsked(asked + 1) },
      ...(team ? [{ ...scopeItem(team, who, changeWho), apart: true }] : []),
      { label: t('menu.filter'), icon: 'filter', apart: !team, run: filter.openAll },
      ...(late.length > 0 ? [{ label: t('tasks.rescheduleOverdue'), icon: 'calendar' as const, run: () => right?.pickDay(event, (day) => props.actions.reschedule(late, day)) }] : []),
    ];
  });

  const header = (
    <>
      {team && <ScopeButton team={team} who={who} onChange={changeWho} />}
      {!!team && !mine && (
        <span className="vsw" role="tablist" aria-label={t('tasks.grouping')}>
          <button type="button" role="tab" aria-selected={!people} onClick={() => groupBy(null)}>
            {t('tasks.byDay')}
          </button>
          <button type="button" role="tab" aria-selected={people} onClick={() => groupBy('person')}>
            {t('tasks.byPerson')}
          </button>
        </span>
      )}
      <SearchBox value={chosen.text} onChange={(typed) => change({ ...chosen, text: typed })} />
      {filter.button}
    </>
  );
  // A part of the summary: a day or Overdue in the list, a day in Calendar.
  const go = (to: BriefGo, day: string) => (to === 'calendar' ? props.onCalendar(day) : scrollToSection(to === 'list' ? day : to));
  return (
    <TaskPage
      title={page?.title ?? t('side.scheduled')}
      lead={page?.lead}
      {...(page?.detail && { detail: page.detail })}
      extra={header}
      bar={
        <>
          {filter.chips}
          {plain && <TodayBrief lists={props.lists} boards={props.boards} today={today} actions={props.actions} mentions={props.mentions} onGo={go} onPlace={props.onPlace} {...(props.waiting && { waiting: props.waiting })} />}
        </>
      }
      onAddClick={() => setAsked(asked + 1)}
      onGround={ground}
      footer={<StillOpening text={props.still ?? null} />}
    >
      {filter.menu}
      {people ? (
        <UpcomingPeople {...props} onAdd={onAdd} asked={asked} plain={plain} start={start} />
      ) : (
        <WhoseContext.Provider value={mine ? (team?.me ?? null) : null}>
          <UpcomingList {...props} onAdd={onAdd} asked={asked} plain={plain} start={start} />
        </WhoseContext.Provider>
      )}
    </TaskPage>
  );
}

interface CalendarProps extends Omit<Common, 'look' | 'onLook'> {
  /** How it is looked at, apart from Tasks: whose work, what it is filtered by, and what is turned off in its Filter. */
  look: CalendarLook;
  onLook: (look: CalendarLook) => void;
  /** How much it shows, and the day it is on: its week, its month. */
  range: CalendarRange;
  onRange: (range: CalendarRange) => void;
  focus: string;
  onFocus: (day: string) => void;
  /** Opens Settings › Calendars, where Outlook and Google are connected. */
  onCalendars: () => void;
}

/**
 * Calendar on a computer (design/calendar-and-menus.html): the days of everything dated, with the
 * calendars' events and records; Tasks' own calendar before. The month has as many lines a day as
 * fit and +N more; a day opens in a small window, and a task dragged to another day takes that day.
 */
export function CalendarView(props: CalendarProps) {
  const { today, onStatus, look, onLook, team, range, focus, onFocus } = props;
  const chosen = look.choices;
  const plain = isOpening(chosen);
  const change = (next: Parameters<typeof keepingWho>[1]) => onLook({ ...look, choices: keepingWho(chosen, next) });
  const filter = useFilter(props.place, chosen, change);
  const start = { ...(plain ? {} : filteredStart(chosen, today, null)), ...props.addFrom };
  const onAdd: AddOn = (list, task, on) =>
    props.onAdd(list, task, { on, hidden: look.hidden.includes('tasks') || (!plain && !matchesFilter(chosen, list, asAdded(task), today, team?.me)) });
  /** The times adding was asked for, and the day it is for. */
  const [asked, setAsked] = useState({ n: 0, day: today });
  const right = useRightClick();
  const month = focus.slice(0, 7);
  const days = range === 'day' ? [focus] : weekDays(focus);
  const shift = (by: number) => onFocus(range === 'month' ? `${shiftMonth(month, by)}-01` : addDays(focus, range === 'week' ? by * 7 : by));
  const title =
    range === 'month'
      ? monthWords(month)
      : range === 'day'
        ? toDate(focus).toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
        : new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric', year: 'numeric' }).formatRange(toDate(days[0]!), toDate(days[6]!));
  useEffect(() => () => onStatus(null), []);
  const view = { ...props, onAdd, asked: asked.n, askedDay: asked.day, plain, start, hidden: look.hidden };
  /** The calendar's ground: of the day under the pointer, where there is one. */
  const ground = useGround((event) => {
    const day = (event.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day;
    const ahead = day !== undefined && day >= today;
    const { schedule } = right!;
    return [
      ...(ahead ? [{ label: t('menu.addTaskOn', { day: dateWords(day, today) }), icon: 'plus' as const, run: () => setAsked({ n: asked.n + 1, day }) }] : []),
      ...(ahead && schedule ? [{ label: t('menu.scheduleMeeting'), icon: 'video' as const, run: () => schedule(day) }] : []),
      ...(day && range !== 'day'
        ? [
            {
              label: t('tasks.openDay', { day: dateWords(day, today) }),
              icon: 'open' as const,
              apart: true,
              run: () => {
                onFocus(day);
                props.onRange('day');
              },
            },
          ]
        : []),
      {
        ...viewItem(
          (['day', 'week', 'month'] as const).map((value) => ({ value, label: t(`calendar.${value}`) })),
          range,
          (next) => {
            if (day) onFocus(day);
            props.onRange(next);
          },
        ),
        apart: !day || range === 'day',
      },
      { label: t('menu.filter'), icon: 'filter', run: filter.openAll },
      { label: t('menu.calendars'), icon: 'cog', run: props.onCalendars },
    ];
  });
  return (
    <TaskPage
      title={t('calendar.calendar')}
      extra={
        <>
          {team && <ScopeButton team={team} who={assigneesOf(chosen)} onChange={(next) => onLook({ ...look, choices: withWho(chosen, next) })} />}
          <span className="up-month">
            <button type="button" className="up-today" onClick={() => onFocus(today)}>
              {t('day.today')}
            </button>
            <button type="button" aria-label={t(`calendar.previous.${range}`)} title={t(`calendar.previous.${range}`)} onClick={() => shift(-1)}>
              <Icon name="back" />
            </button>
            <button type="button" aria-label={t(`calendar.next.${range}`)} title={t(`calendar.next.${range}`)} onClick={() => shift(1)}>
              <Icon name="chevron" />
            </button>
            <span className="mn">{title}</span>
          </span>
          <span className="vsw up-range" role="tablist" aria-label={t('calendar.range')}>
            {(['day', 'week', 'month'] as const).map((each) => (
              <button key={each} type="button" role="tab" aria-selected={range === each} onClick={() => props.onRange(each)}>
                {t(`calendar.${each}`)}
              </button>
            ))}
          </span>
          <SearchBox value={chosen.text} onChange={(typed) => change({ ...chosen, text: typed })} />
          {filter.button}
        </>
      }
      bar={filter.chips}
      // Add task adds on today, where today is shown.
      onAddClick={() => {
        onFocus(today);
        setAsked({ n: asked.n + 1, day: today });
      }}
      onGround={ground}
      footer={<StillOpening text={props.still ?? null} />}
    >
      {filter.menu}
      {range === 'month' ? <UpcomingCalendar {...view} month={month} /> : <UpcomingWeek key={range} {...view} days={days} />}
    </TaskPage>
  );
}

/**
 * Waiting on you (design/agent-tickets.md 3): the cards that wait on the person, first in Tasks'
 * list as it opens, the longest waiting first; nothing when none do. Its box finishes a card, its
 * row opens it.
 */
export function WaitingOnYou({ waiting, boards, today, actions }: { waiting: readonly Waiting[]; boards: Record<string, Board>; today: string; actions: TaskActions }) {
  if (waiting.length === 0) return null;
  const now = Date.now();
  return (
    <>
      <div className="sec wait" data-day="waiting">
        {t('tasks.waitingOnYou')} <small>{waiting.length}</small>
      </div>
      {waiting.map((each) => (
        <CardRow key={`wait:${each.board}#${each.card.id}`} board={each.board} whole={boards[each.board]!} card={each.card} today={today} actions={actions} waiting={each} now={now} />
      ))}
    </>
  );
}

/** Adding, open where it was started: under the day `at`, or the free days it is one of; `n` tells one opening from the next. */
interface Adding {
  at: string;
  due: string;
  n: number;
}

function UpcomingList({ lists, boards, today, actions, places, onAdd, onStatus, asked, plain, start, look, onLook, undated, waiting = [] }: ViewProps) {
  const [adding, setAdding] = useKept<Adding | null>('open\u0000upcoming', null);
  const [rescheduling, setRescheduling] = useState<HTMLElement | null>(null);
  const due = dueToday(lists, today);
  // What waits on the person comes first, and not again on its day.
  const cards = splitDueCards(withoutWaiting(boards, waiting), today);
  const subtasks = splitDueSubtasks(actions.dueSubtasks(), today);
  const tasksOn = new Map(dueUpcoming(lists, today).map((d) => [d.day, d.tasks]));
  tasksOn.set(today, due.today);
  cards.later.set(today, cards.today);
  subtasks.later.set(today, subtasks.today);
  const recordsOn = recordsByDay(actions.dueRecords(), today);
  // A program's days that went by with nothing written for them stay in Overdue (design/gym.md 4.3).
  const lateRecords = actions.dueRecords().filter((d) => d.late);
  // Outlook's events, as far ahead as the records go: a day with only events is not a free one. They show only as the view opens.
  const fetched = useCalendarEvents(today, addDays(today, 62));
  const events = plain ? fetched : [];
  const loadOn = useDayLoads(lists, events, plain);
  const eventDays = new Set(events.flatMap((event) => (event.lastDay < today ? [] : [event.day < today ? today : event.day])));
  const busy = [...[...tasksOn, ...cards.later, ...subtasks.later, ...recordsOn].filter(([, on]) => on.length > 0).map(([day]) => day), ...eventDays];
  // As it opens today is always there, with its add row and what was completed today; filtered, only the days that have something.
  const runs = plain ? dayRuns([today, ...busy], today) : dayRuns(busy, today).filter((run) => 'day' in run);

  const open = (at: string, day: string) => setAdding({ at, due: day, n: (adding?.n ?? 0) + 1 });
  useAsked(asked, () => open(today, today));
  // What has no day ends the list (design/tasks.md 2.6): folded as the view opens, unfolded while it is filtered.
  const noDate = countOf(undated);
  const { unfolded, fold } = useNoDate(plain, look, onLook);
  // The status bar counts what the list shows: what has no day too, while it is unfolded.
  const shownUndated = unfolded ? undated : [];
  const taskCount =
    due.overdue.length +
    [...tasksOn.values()].reduce((sum, on) => sum + on.length, 0) +
    subtasks.overdue.length +
    [...subtasks.later.values()].reduce((sum, on) => sum + on.length, 0) +
    shownUndated.reduce((sum, group) => sum + group.tasks.length, 0);
  const cardCount = waiting.length + cards.overdue.length + [...cards.later.values()].reduce((sum, on) => sum + on.length, 0) + shownUndated.reduce((sum, group) => sum + group.cards.length, 0);
  const recordCount = [...recordsOn.values()].reduce((sum, on) => sum + on.length, 0) + lateRecords.length;
  useEffect(() => onStatus(countWords(taskCount, cardCount, recordCount)), [taskCount, cardCount, recordCount]);

  const composer = adding && (
    <TaskComposer
      key={`composer:${adding.n}`}
      keep={`upcoming\u0000${adding.at}`}
      start={{ ...start, due: adding.due }}
      today={today}
      places={places}
      recordChoices={actions.recordChoices}
      recordName={actions.recordTitle}
      menu={actions.menu}
      description={actions.description}
      onAdd={(list, task) => onAdd(list, task, adding.due)}
      onClose={() => setAdding(null)}
    />
  );
  // The adding row goes under its day, or the free days it is one of, or at the end.
  let placed = false;
  const place = (here: boolean) => {
    if (!here || !composer || placed) return [];
    placed = true;
    return [composer];
  };

  const item = ({ list, task }: { list: string; task: Task }, clock = false) => (
    <TaskItem key={`${list}/${task.id}`} list={list} task={task} tasks={lists[list] ?? []} today={today} showDone={false} actions={actions} flat byDay clock={clock} />
  );
  const cardItem = ({ board, card }: { board: string; card: Card }) => (
    <CardRow key={`${board}#${card.id}`} board={board} whole={boards[board]!} card={card} today={today} actions={actions} byDay />
  );
  const subtaskItem = (d: DueSubtask) => <SubtaskRow key={`${placeOf(d)}~${d.subtask.id}`} due={d} today={today} actions={actions} byDay />;
  // One list of rows, so that the adding row keeps what is typed in it when a task added moves it.
  const rows: ReactElement[] = [];
  // Filtered, the days have no row to add on: Add task opens it above them.
  if (!plain) rows.push(...place(true));
  else rows.push(<WaitingOnYou key="sec:waiting" waiting={waiting} boards={boards} today={today} actions={actions} />);

  const late = overdueOf(lists, withoutWaiting(boards, waiting), actions, today);
  if (late.length + lateRecords.length > 0) {
    rows.push(
      <div key="sec:late" className="sec" data-day="late">
        {t('tasks.overdue')} <small>{late.length + lateRecords.length}</small>
        {late.length > 0 && (
          <button type="button" className="resch" aria-haspopup="dialog" aria-expanded={!!rescheduling} onClick={(event) => setRescheduling(rescheduling ? null : event.currentTarget)}>
            {t('tasks.reschedule')}
          </button>
        )}
      </div>,
      ...due.overdue.map((d) => item(d)),
      ...cards.overdue.map(cardItem),
      ...subtasks.overdue.map(subtaskItem),
      ...lateRecords.map((d) => <RecordRow key={recordKey(d)} due={d} day={d.day!} today={today} actions={actions} />),
    );
  }

  for (const run of runs) {
    if ('free' in run) {
      const { from, to } = run.free;
      rows.push(
        <div key={`free:${from}`} className="up-gap">
          <span>{freeWords(run.free, today)}</span>
          <button type="button" className="plus" title={t('tasks.addOn', { day: dateWords(from, today) })} onClick={() => open(from, from)}>
            <Icon name="plus" />
            {t('tasks.add')}
          </button>
        </div>,
        ...place(!!adding && adding.at >= from && adding.at <= to),
      );
      continue;
    }
    const { day } = run;
    const dayTasks = tasksOn.get(day) ?? [];
    const dayCards = cards.later.get(day) ?? [];
    const daySubtasks = subtasks.later.get(day) ?? [];
    const dayRecords = recordsOn.get(day) ?? [];
    const count = dayTasks.length + dayCards.length + daySubtasks.length + dayRecords.length;
    // What has a time comes first, tasks and records together by it; then the rest (design/day-planning.md 2.4).
    const recordAt = (due: DueRecord) => (due.start.slice(0, 10) === day ? timeOf(due.start) : null);
    const recordItem = (due: DueRecord) => <RecordRow key={recordKey(due)} due={due} day={day} today={today} actions={actions} />;
    const clock = dayTasks.some((d) => d.task.time);
    const timed = [
      ...dayTasks.filter((d) => d.task.time).map((d) => ({ at: d.task.time!, row: item(d, true) })),
      ...dayRecords.flatMap((due) => {
        const at = recordAt(due);
        return at ? [{ at, row: recordItem(due) }] : [];
      }),
    ].sort((a, b) => a.at.localeCompare(b.at));
    rows.push(
      <div key={`sec:${day}`} className="sec" data-day={day}>
        {dayHeading(day, today)} {count > 0 && <small>{count}</small>}
        {loadOn(day) && <LoadLine load={loadOn(day)!} />}
      </div>,
      ...(plain ? [<EventBox key={`events:${day}`} day={day} today={today} />] : []),
      ...timed.map((each) => each.row),
      ...dayTasks.filter((d) => !d.task.time).map((d) => item(d, clock)),
      ...dayCards.map(cardItem),
      ...daySubtasks.map(subtaskItem),
      ...dayRecords.filter((due) => !recordAt(due)).map(recordItem),
    );
    if (!plain) continue;
    const here = place(adding?.at === day);
    rows.push(
      ...(here.length > 0
        ? here
        : [
            <button key={`add:${day}`} type="button" className="qa" onClick={() => open(day, day)}>
              {t('tasks.addRow')}
            </button>,
          ]),
    );
    if (day === today) rows.push(<CompletedToday key="done:today" lists={lists} today={today} actions={actions} />);
  }
  rows.push(...place(true));

  if (noDate > 0) rows.push(<NoDate key="sec:none" undated={undated} lists={lists} boards={boards} today={today} actions={actions} unfolded={unfolded} onFold={fold} />);
  if (!plain && late.length === 0 && runs.length === 0 && noDate === 0) rows.push(<NoMatch key="none" />);

  return (
    <>
      {rows}
      {rescheduling && (
        <DatePop
          anchor={rescheduling}
          today={today}
          onPick={(day) => {
            setRescheduling(null);
            actions.reschedule(late, day);
          }}
          onClose={() => setRescheduling(null)}
        />
      )}
    </>
  );
}

/**
 * The same work under whom it is given to (design/tasks.md 2.7): each person, then each agent, the
 * user and no one; under each what is late first, then by day, what has no day last, the day said
 * on its row. Add task adds on today, above them.
 */
function UpcomingPeople(props: ViewProps) {
  const { today, actions, places, onAdd, asked, start } = props;
  const [adding, setAdding] = useState<number | null>(null);
  useAsked(asked, () => setAdding((n) => (n ?? 0) + 1));
  return (
    <>
      {adding !== null && (
        <TaskComposer
          key={`composer:${adding}`}
          keep={'upcoming\u0000people'}
          start={{ ...start, due: today }}
          today={today}
          places={places}
          recordChoices={actions.recordChoices}
          recordName={actions.recordTitle}
          menu={actions.menu}
          description={actions.description}
          onAdd={(list, task) => onAdd(list, task, today)}
          onClose={() => setAdding(null)}
        />
      )}
      <PeopleRows {...props} />
    </>
  );
}

/** The work under whom it is given to, each with their picture and how many; on a computer the status bar counts it. */
export function PeopleRows({ lists, boards, today, actions, team, onStatus }: Pick<Props, 'lists' | 'boards' | 'today' | 'actions' | 'team'> & { onStatus?: Props['onStatus'] }) {
  const me = team?.me;
  // In the personal space what is given to no one is the user's.
  const whose = (path: string, item: GivenTo): GivenTo => (item.assignee ? { assignee: item.assignee, coassignees: item.coassignees } : { assignee: me && !spaceOf(path) ? { id: me } : null });
  const work = [
    ...Object.entries(lists).flatMap(([list, tasks]) =>
      tasks
        .filter((task) => !task.done)
        .map((task) => ({
          ...whose(list, task),
          due: task.due,
          priority: task.priority,
          row: <TaskItem key={`${list}/${task.id}`} list={list} task={task} tasks={tasks} today={today} showDone={false} actions={actions} flat />,
        })),
    ),
    ...Object.entries(boards).flatMap(([board, whole]) =>
      whole.cards.map((card) => ({
        ...whose(board, card),
        due: card.due,
        priority: card.priority,
        row: <CardRow key={`${board}#${card.id}`} board={board} whole={whole} card={card} today={today} actions={actions} />,
      })),
    ),
    ...actions.dueSubtasks().map((due) => ({
      ...whose(placeOf(due), due.subtask.assignee || !('card' in due) ? due.subtask : due.card),
      due: due.subtask.due,
      priority: due.subtask.priority,
      row: <SubtaskRow key={`${placeOf(due)}~${due.subtask.id}`} due={due} today={today} actions={actions} />,
    })),
  ];
  const groups = byPerson(work, (each) => each, me);
  const taskCount = work.length - Object.values(boards).reduce((sum, whole) => sum + whole.cards.length, 0);
  const cardCount = work.length - taskCount;
  useEffect(() => onStatus?.(countWords(taskCount, cardCount)), [taskCount, cardCount]);
  const nameOf = (who: PersonRef | null) => {
    if (!who) return t('people.nobody');
    if (who.id === me) return t('filter.me');
    const person = team?.people.find((each) => each.id === who.id);
    return person ? personText(person, team!.people) : (who.name ?? t('card.someone'));
  };
  return (
    <>
      {groups.map(({ who, items }) => (
        <div key={who ? (who.id ?? `name:${who.name}`) : ''}>
          <div className="sec up-person">
            {who && (
              <span className="assignee">
                <WhoOf who={who} {...(team && { people: team.people })} />
              </span>
            )}
            {nameOf(who)} <small>{items.length}</small>
          </div>
          {/* Whom a row is given to is its heading; a card says who else has it. */}
          <div className="up-theirs">
            <WhoseContext.Provider value={who && refKey(who)}>{items.map((each) => each.row)}</WhoseContext.Provider>
          </div>
        </div>
      ))}
      {groups.length === 0 && <NoMatch />}
    </>
  );
}

/** Whether No date is unfolded, and what folds it: as Tasks opens it is folded and the device keeps it; filtered it is unfolded, and folds until the view is left. */
export function useNoDate(plain: boolean, look: TasksLook, onLook: (look: TasksLook) => void) {
  const [folded, setFolded] = useState(false);
  const fold = () => {
    if (!plain) return setFolded(!folded);
    const { noDate: _was, ...rest } = look;
    onLook(look.noDate ? rest : { ...rest, noDate: true });
  };
  return { unfolded: plain ? !!look.noDate : !folded, fold };
}

/** What has no day, at the list's end (design/tasks.md 2.6): how many, and unfolded each under the list or the board it is in. */
export function NoDate({ undated, lists, boards, today, actions, unfolded, onFold }: Pick<Props, 'undated' | 'lists' | 'boards' | 'today' | 'actions'> & { unfolded: boolean; onFold: () => void }) {
  const name = t('tasks.noDate');
  return (
    <>
      <div className={unfolded ? 'sec fold fl-head up-none' : 'sec fold fl-head up-none closed'}>
        <button type="button" className="chev" aria-expanded={unfolded} aria-label={t(unfolded ? 'sections.fold' : 'sections.unfold', { name })} onClick={onFold}>
          {unfolded ? '▾' : '▸'}
        </button>
        <button type="button" className="fl-name" onClick={onFold}>
          {name}
          <small>{countOf(undated)}</small>
        </button>
      </div>
      {unfolded &&
        undated.map((group) => {
          const { where, name: called } = placeHeading(group.path);
          return (
            <Fragment key={group.path}>
              <div className="up-grp">
                <span>
                  {where} › <b>{called}</b>
                </span>
                <span>{group.tasks.length + group.cards.length}</span>
              </div>
              <div className="up-in">
                {group.tasks.map((task) => (
                  <TaskItem key={task.id} list={group.path} task={task} tasks={lists[group.path] ?? []} today={today} showDone={false} actions={actions} flat grouped />
                ))}
                {group.cards.map((card) => (
                  <CardRow key={card.id} board={group.path} whole={boards[group.path]!} card={card} today={today} actions={actions} grouped />
                ))}
              </div>
            </Fragment>
          );
        })}
    </>
  );
}

/** What a filtered view says when nothing matches. */
export function NoMatch() {
  return (
    <div className="up-empty">
      <b>{t('tasks.noMatch')}</b>
      <span>{t('tasks.noMatchHint')}</span>
    </div>
  );
}

/** A day of the calendar in its own window: `adding` it opens with a new task being typed; `n` tells one opening from the next. */
interface Opened {
  day: string;
  adding: boolean;
  n: number;
}

// A day's number is 17px high, each line under it 18px with 3px between, inside 4px above and below.
const NUMBER_HEIGHT = 17;
const LINE_HEIGHT = 21;
const CELL_PADDING = 8;

function UpcomingCalendar({ lists, boards, today, actions, places, onAdd, onStatus, month, asked, askedDay, plain, start, hidden, onCalendars }: CalendarViewProps & { month: string }) {
  const right = useRightClick();
  const grid = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(3);
  const [opened, setOpened] = useKept<Opened | null>('open\u0000month', null);
  const [dragging, setDragging] = useState<{ item: Dated; from: string } | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const days = monthDays(month);

  const { tasks, cards, subtasks, records, byDay } = datedByDay(lists, boards, today, actions.dueSubtasks(), actions.dueRecords());
  const ahead = repeatsAhead(lists, today, days[0]!, days.at(-1)!);
  // Outlook's events of the days shown, after each day's own (design/outlook-calendar.md 2.4).
  const fetched = useCalendarEvents(days[0]!, days[days.length - 1]!);
  const events = plain ? eventsShown(fetched, hidden) : [];
  const reading = useCalendarReading(days[0]!, days[days.length - 1]!);
  const connected = useCalendarAccounts().some((account) => account.status !== 'off');

  // As many lines as a day has room for, however tall the window is.
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => {
      const cell = element.querySelector<HTMLElement>('.cd');
      if (cell) setFit(Math.max(1, Math.floor((cell.clientHeight - CELL_PADDING - NUMBER_HEIGHT) / LINE_HEIGHT)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const openDay = (day: string) => setOpened((was) => (was?.day === day ? was : { day, adding: false, n: (was?.n ?? 0) + 1 }));
  const addOn = (day: string) => setOpened((was) => ({ day, adding: true, n: (was?.n ?? 0) + 1 }));
  // Another month closes the day open in this one; Add task, which may come with this month again, opens today after.
  useChanged(month, () => setOpened(null));
  useAsked(asked, () => addOn(askedDay));

  const inMonth = (day: string) => day.slice(0, 7) === month;
  const taskCount = tasks.filter((each) => inMonth(each.task.due!)).length + subtasks.filter((each) => inMonth(each.subtask.due!)).length;
  const cardCount = cards.filter((each) => inMonth(each.card.due!)).length;
  const recordCount = records.filter((each) => inMonth(dayInToday(each, today))).length;
  useEffect(
    () => onStatus(dragging ? [t('tasks.dropOnDay')] : [t('tasks.inMonth', { what: countWords(taskCount, cardCount, recordCount).join(' · '), month: toDate(`${month}-01`).toLocaleDateString(locale(), { month: 'long' }) })]),
    [dragging, taskCount, cardCount, recordCount, month],
  );

  const end = () => {
    setDragging(null);
    setDropOn(null);
  };
  const line = (entry: Entry, day: string) => (
    <DayChip
      key={entryKey(entry)}
      entry={entry}
      day={day}
      today={today}
      boards={boards}
      lifted={!!dragging && entryKey(entry) === datedKey(dragging.item)}
      onDragStart={() => setDragging({ item: datedOf(entry), from: day })}
      onDragEnd={end}
      onOpen={() => openDay(day)}
      onMenu={entryMenu(right, actions, entry)}
    />
  );

  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }));
  const nothing = plain && !days.some((day) => inMonth(day) && (byDay.has(day) || ahead.has(day) || eventsOn(events, day).length > 0));
  return (
    <>
    <div className="up-cal">
      <div className="wd" aria-hidden="true">
        {weekdays.map((name, i) => (
          <span key={i}>{name}</span>
        ))}
      </div>
      <div ref={grid} className="grid">
        {days.map((day) => {
          const entries = byDay.get(day) ?? [];
          const repeats = ahead.get(day) ?? [];
          const dayEvents = eventsOn(events, day);
          // A day with more than fits shows one line fewer, and how many more there are in its place.
          const lines = entries.length + repeats.length + dayEvents.length;
          const room = lines > fit ? fit - 1 : lines;
          const shown = entries.slice(0, room);
          const shownRepeats = repeats.slice(0, Math.max(0, room - shown.length));
          const shownEvents = dayEvents.slice(0, Math.max(0, room - shown.length - shownRepeats.length));
          const more = lines - shown.length - shownRepeats.length - shownEvents.length;
          const className = [
            'cd',
            !inMonth(day) && 'out',
            lines > 0 && 'busy',
            day < today && 'past',
            day === today && 'today',
            opened?.day === day && 'on',
            dropOn === day && 'drop-on',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <div
              key={day}
              className={className}
              data-day={day}
              onClick={() => openDay(day)}
              onDragOver={(event) => {
                if (!dragging) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (dropOn !== day) setDropOn(day);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropOn((was) => (was === day ? null : was));
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging && dragging.from !== day) actions.reschedule([dragging.item], day);
                end();
              }}
            >
              <button
                type="button"
                className="n"
                aria-label={t('tasks.openDay', { day: dateWords(day, today) })}
                onClick={(event) => {
                  event.stopPropagation();
                  openDay(day);
                }}
              >
                {Number(day.slice(8))}
              </button>
              {day >= today && (
                <button
                  type="button"
                  className="plus"
                  title={t('tasks.addOn', { day: dateWords(day, today) })}
                  aria-label={t('tasks.addOn', { day: dateWords(day, today) })}
                  onClick={(event) => {
                    event.stopPropagation();
                    addOn(day);
                  }}
                >
                  <Icon name="plus" />
                </button>
              )}
              {shown.map((entry) => line(entry, day))}
              {shownRepeats.map((each) => (
                <RepeatChip key={aheadKey(each)} ahead={each} onOpen={() => openDay(day)} />
              ))}
              {shownEvents.map((event) => (
                <EventChip key={`${event.calendar}|${event.id}`} event={event} day={day} today={today} />
              ))}
              {more > 0 && (
                <button
                  type="button"
                  className="cal-more"
                  onClick={(event) => {
                    event.stopPropagation();
                    openDay(day);
                  }}
                >
                  {t('tasks.moreOnDay', { count: more })}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {opened && days.includes(opened.day) && (
        <DayWindow
          key={opened.day}
          grid={grid}
          opened={opened}
          entries={withAhead(byDay.get(opened.day), ahead.get(opened.day))}
          lists={lists}
          boards={boards}
          today={today}
          actions={actions}
          places={places}
          plain={plain}
          hidden={hidden}
          start={start}
          onAdd={onAdd}
          onAdding={(adding) => setOpened({ ...opened, adding, n: adding ? opened.n + 1 : opened.n })}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
    {nothing && (
      <p className="up-foot">
        {reading ? t('outlook.reading') : t('calendar.nothing', { month: toDate(`${month}-01`).toLocaleDateString(locale(), { month: 'long' }) })}{' '}
        {!connected && (
          <button type="button" onClick={onCalendars}>
            {t('calendar.connect')}
          </button>
        )}
      </p>
    )}
    </>
  );
}

/** A day's window lists the repeating tasks that will be on it too, as they are, to open and change. */
const withAhead = (entries: Entry[] = [], repeats: RepeatAhead[] = []): Entry[] => [...entries, ...repeats.map(({ list, task }) => ({ list, task }))];

/** A task, a card or a subtask on a day of the calendar: dragged to another day, it takes that day; clicked, its day opens. */
function DayChip({ entry, day, today, boards, lifted, onDragStart, onDragEnd, onOpen, onMenu }: {
  entry: Entry;
  day: string;
  today: string;
  boards: Record<string, Board>;
  lifted: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onOpen: () => void;
  onMenu?: (event: MouseEvent) => void;
}) {
  if ('calendar' in entry) {
    const due = entry.calendar;
    const name = recordLabel(due.record) || t('collection.untitled');
    const time = due.start.slice(0, 10) === day ? timeOf(due.start) : null;
    // One whose day is worked out is opened, not moved.
    return (
      <button
        type="button"
        draggable={!due.day && !!movedValues(due.schema, due.view.calendar!, due, due.start)}
        className={['cal-t', 'rec', time && 'timed', lifted && 'ghost'].filter(Boolean).join(' ')}
        style={{ '--cc': choiceColor(due.colorField, due.choice) } as CSSProperties}
        title={name}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', name);
          onDragStart();
        }}
        onDragEnd={onDragEnd}
        onClick={(event) => {
          event.stopPropagation();
          onOpen();
        }}
      >
        {time ? <em>{clockText(time)}</em> : <i className="sq" />}
        <span>{name}</span>
      </button>
    );
  }
  const isCard = 'card' in entry && !('subtask' in entry);
  const { title, priority } = 'subtask' in entry ? entry.subtask : 'task' in entry ? entry.task : entry.card;
  const time = 'task' in entry && !('subtask' in entry) ? entry.task.time : undefined;
  return (
    <button
      type="button"
      draggable
      className={['cal-t', time && 'timed', day < today && 'late', lifted && 'ghost'].filter(Boolean).join(' ')}
      style={priority < 4 ? ({ '--pc': `var(--sl-p${priority})` } as CSSProperties) : undefined}
      title={title}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', title);
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onContextMenu={onMenu}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
    >
      <i className={isCard ? 'sq' : undefined} />
      {time && <em>{clockText(time)}</em>}
      {isCard && boards[entry.board] && <span className="key">{keyOf(boards[entry.board]!, entry.card)}</span>}
      <span>{title}</span>
    </button>
  );
}

/**
 * A day or a week, after the Calendar mockups: each day's tasks, cards and subtasks in its all-day
 * cell, as many as fit and +N more, dragged to another day to take it; a day's cell opens its
 * window, as the month's does. The hours hold what has a time.
 */
function UpcomingWeek({ lists, boards, today, actions, places, onAdd, onStatus, days, asked, askedDay, plain, start, hidden }: CalendarViewProps & { days: string[] }) {
  const right = useRightClick();
  const grid = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useKept<Opened | null>('open\u0000week', null);
  const [dragging, setDragging] = useState<{ item: Dated; from: string } | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const { tasks, cards, subtasks, records, byDay } = datedByDay(lists, boards, today, actions.dueSubtasks(), actions.dueRecords());
  // Outlook's events: those with a time hollow on the hours, the rest in the all-day row.
  const fetched = useCalendarEvents(days[0]!, days.at(-1)!);
  const events = plain ? eventsShown(fetched, hidden) : [];
  const loadOn = useDayLoads(lists, events, plain);
  const ahead = repeatsAhead(lists, today, days[0]!, days.at(-1)!);
  const one = days.length === 1;
  // A day shows all it has; a week three a day, and +N more.
  const fit = one ? Number.MAX_SAFE_INTEGER : 3;

  const openDay = (day: string) => setOpened((was) => (was?.day === day ? was : { day, adding: false, n: (was?.n ?? 0) + 1 }));
  const addOn = (day: string) => setOpened((was) => ({ day, adding: true, n: (was?.n ?? 0) + 1 }));
  useChanged(days[0]!, () => setOpened(null));
  useAsked(asked, () => addOn(days.includes(askedDay) ? askedDay : days[0]!));

  const shown = (day: string) => day >= days[0]! && day <= days.at(-1)!;
  const taskCount = tasks.filter((each) => shown(each.task.due!)).length + subtasks.filter((each) => shown(each.subtask.due!)).length;
  const cardCount = cards.filter((each) => shown(each.card.due!)).length;
  const timed = records.filter((each) => minutesOfDay(each.start) !== null && each.start.slice(0, 10) >= today);
  const recordCount = records.filter((each) => shown(dayInToday(each, today))).length;
  const boxes: CalendarBox[] = timed.map((due) => ({
    key: recordKey(due),
    title: recordLabel(due.record) || t('collection.untitled'),
    sub: recordWords(due).join(' · '),
    start: due.start,
    end: due.end,
    minutes: due.minutes,
    color: choiceColor(due.colorField, due.choice),
    movable: !!movedValues(due.schema, due.view.calendar!, due, due.start),
  }));
  boxes.push(...eventBoxes(events, days, today));
  // Tasks with a time, on the hours, in their priority's color (design/day-planning.md 2.2); one with no length is half an hour.
  const taskOf = new Map<string, { list: string; task: Task }>();
  const now = new Date().toTimeString().slice(0, 5);
  for (const each of tasks) {
    const { task } = each;
    if (!task.time || !shown(task.due!)) continue;
    const key = `task:${each.list}#${task.id}`;
    taskOf.set(key, each);
    boxes.push({
      key,
      title: task.title,
      sub: listLabel(each.list),
      start: `${task.due}T${task.time}`,
      minutes: task.duration ?? 30,
      color: task.priority < 4 ? `var(--sl-p${task.priority})` : 'var(--sl-faint)',
      task: true,
      late: task.due! < today || (task.due === today && task.time < now),
    });
  }
  for (const each of [...ahead.values()].flat()) if (each.task.time) boxes.push(aheadBox(each));
  const dueOf = new Map(timed.map((due) => [recordKey(due), due]));
  const moved = (box: CalendarBox, start: string) => t('calendar.moved', { name: box.title, when: `${dateWords(start.slice(0, 10), today)}, ${clockText(timeOf(start)!)}` });
  const moveBox = (box: CalendarBox, start: string) => {
    const task = taskOf.get(box.key);
    if (task) return actions.retime(task.list, task.task.id, { due: start.slice(0, 10), time: timeOf(start) }, moved(box, start));
    const due = dueOf.get(box.key);
    const values = due && movedValues(due.schema, due.view.calendar!, due, start);
    if (due && values) actions.moveRecord(due.collection, due.record.id, values, t('calendar.moved', { name: box.title, when: `${dateWords(start.slice(0, 10), today)}, ${clockText(timeOf(start)!)}` }));
  };
  const stretchBox = (box: CalendarBox, end: string) => {
    const task = taskOf.get(box.key);
    const minutes = Math.min(MAX_MINUTES, Math.round((new Date(end).getTime() - new Date(box.start).getTime()) / 60_000));
    if (task) return actions.retime(task.list, task.task.id, { duration: minutes }, t('calendar.stretched', { name: box.title, time: clockText(timeOf(atMinutes(box.start.slice(0, 10), (minutesOfDay(box.start) ?? 0) + minutes)) ?? '') }));
    const due = dueOf.get(box.key);
    const values = due && stretchedValues(due.schema, due.view.calendar!, due, end);
    if (due && values) actions.moveRecord(due.collection, due.record.id, values, t('calendar.stretched', { name: box.title, time: clockText(timeOf(end) ?? '') }));
  };
  useEffect(
    () =>
      onStatus(
        dragging
          ? [t('tasks.dropOnDay')]
          : [one ? t('tasks.onDay', { what: countWords(taskCount, cardCount, recordCount).join(' · '), day: dateWords(days[0]!, today) }) : t('tasks.inWeek', { what: countWords(taskCount, cardCount, recordCount).join(' · ') })],
      ),
    [dragging, taskCount, cardCount, recordCount, days[0], one],
  );
  const end = () => {
    setDragging(null);
    setDropOn(null);
  };

  // A task's chip let go on the hours takes that time (design/day-planning.md 2.2).
  const draggedTask = dragging && 'list' in dragging.item ? dragging.item : null;
  const dropAt = (day: string, minutes: number) => {
    const name = draggedTask && tasks.find((each) => each.list === draggedTask.list && each.task.id === draggedTask.id)?.task.title;
    const start = atMinutes(day, minutes);
    if (draggedTask && name) actions.retime(draggedTask.list, draggedTask.id, { due: day, time: timeOf(start) }, t('calendar.moved', { name, when: `${dateWords(day, today)}, ${clockText(timeOf(start)!)}` }));
    end();
  };
  // A task's box let go on the all-day row is that day's, with no time.
  const allDayBox = (box: CalendarBox, day: string) => {
    const task = taskOf.get(box.key);
    if (task) actions.retime(task.list, task.task.id, { due: day, time: null }, t('calendar.moved', { name: box.title, when: dateWords(day, today) }));
  };

  const cell = (day: string, dropping: boolean) => {
    // What has a time is on the hours.
    const entries = (byDay.get(day) ?? []).filter((entry) => !('calendar' in entry && dueOf.has(recordKey(entry.calendar))) && !('task' in entry && entry.task.time));
    const repeats = (ahead.get(day) ?? []).filter((each) => !each.task.time);
    const lines = entries.length + repeats.length;
    const visible = lines > fit ? entries.slice(0, fit - 1) : entries;
    const visibleRepeats = repeats.slice(0, Math.max(0, (lines > fit ? fit - 1 : lines) - visible.length));
    const more = lines - visible.length - visibleRepeats.length;
    return (
      <div
        key={day}
        className={['tg-ad', day === today && 'today', day < today && 'past', opened?.day === day && 'on', (dropOn === day || dropping) && 'drop-on'].filter(Boolean).join(' ')}
        data-day={day}
        onClick={() => openDay(day)}
        onDragOver={(event) => {
          if (!dragging) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          if (dropOn !== day) setDropOn(day);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropOn((was) => (was === day ? null : was));
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (dragging && dragging.from !== day) actions.reschedule([dragging.item], day);
          end();
        }}
      >
        {visible.map((entry) => (
          <DayChip
            key={entryKey(entry)}
            entry={entry}
            day={day}
            today={today}
            boards={boards}
            lifted={!!dragging && entryKey(entry) === datedKey(dragging.item)}
            onDragStart={() => setDragging({ item: datedOf(entry), from: day })}
            onDragEnd={end}
            onOpen={() => openDay(day)}
            onMenu={entryMenu(right, actions, entry)}
          />
        ))}
        {visibleRepeats.map((each) => (
          <RepeatChip key={aheadKey(each)} ahead={each} onOpen={() => openDay(day)} />
        ))}
        {more > 0 && (
          <button
            type="button"
            className="cal-more"
            onClick={(event) => {
              event.stopPropagation();
              openDay(day);
            }}
          >
            {t('tasks.moreOnDay', { count: more })}
          </button>
        )}
        <AllDayEvents events={eventsOn(events, day)} day={day} today={today} />
      </div>
    );
  };

  const openBox = (box: CalendarBox) => {
    if (openEventBox(box, events)) return;
    if (box.repeat) return openDay(box.start.slice(0, 10));
    const task = taskOf.get(box.key);
    if (task) return openDay(task.task.due!);
    const due = dueOf.get(box.key);
    if (due) actions.openRecord(due.collection, due.record.id);
  };

  const boxMenu = (event: MouseEvent, box: CalendarBox) => {
    if (!right || eventBoxMenu(event, box, events, right)) return;
    const task = taskOf.get(box.key) ?? [...ahead.values()].flat().find((each) => aheadKey(each) === box.key);
    if (task) right.task(event, task.list, task.task);
  };

  return (
    <div className="up-week">
      <TimeGrid
        days={days}
        today={today}
        allDay={cell}
        boxes={boxes}
        onOpen={openBox}
        onBoxMenu={boxMenu}
        onMove={moveBox}
        onResize={stretchBox}
        onAllDay={allDayBox}
        onDropAt={draggedTask ? dropAt : undefined}
        dayHead={(day) => {
          const load = loadOn(day);
          return load && <LoadLine load={load} short={!one} />;
        }}
        gridRef={grid}
      />
      {opened && days.includes(opened.day) && (
        <DayWindow
          key={opened.day}
          grid={grid}
          opened={opened}
          entries={withAhead(byDay.get(opened.day), ahead.get(opened.day))}
          lists={lists}
          boards={boards}
          today={today}
          actions={actions}
          places={places}
          plain={plain}
          hidden={hidden}
          start={start}
          onAdd={onAdd}
          onAdding={(adding) => setOpened({ ...opened, adding, n: adding ? opened.n + 1 : opened.n })}
          onClose={() => setOpened(null)}
        />
      )}
    </div>
  );
}

// Pickers and menus open from inside a day's window are over it, not away from it.
const OVER = '.menu, .pick-pop, .lbl-picker, .rpick';

/**
 * A day of the calendar in a small window beside it, after the Calendar, a day view of the
 * Upcoming mockups: its date and how many, its tasks and cards as they are in the list, and a row
 * to add one on it.
 */
function DayWindow({ grid, opened, entries, lists, boards, today, actions, places, plain, hidden, start, onAdd, onAdding, onClose }: {
  grid: RefObject<HTMLDivElement | null>;
  opened: Opened;
  entries: Entry[];
  lists: Record<string, Task[]>;
  boards: Record<string, Board>;
  today: string;
  actions: TaskActions;
  places: TaskPlaceChoice[];
  /** As the view opens: the calendars' events show. */
  plain: boolean;
  hidden: readonly CalendarPart[];
  start: TaskStart & Place;
  onAdd: AddOn;
  onAdding: (adding: boolean) => void;
  onClose: () => void;
}) {
  const { day } = opened;
  const pop = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const latest = useRef(onClose);
  latest.current = onClose;
  const width = 340;

  // Beside the day, on its right where there is room, else on its left; never off the window.
  useLayoutEffect(() => {
    const measure = () => {
      const cell = grid.current?.querySelector(`[data-day="${day}"]`);
      if (!cell || !pop.current) return;
      const box = pageBox(cell);
      const page = pageWindow();
      const height = pageBox(pop.current).height;
      let left = box.right + 6;
      if (left + width > page.width - 8) left = box.left - width - 6;
      left = Math.max(8, Math.min(left, page.width - width - 8));
      setPlace({ left, width, top: Math.max(8, Math.min(box.top, page.height - height - 8)), maxHeight: page.height - 16 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (pop.current) observer.observe(pop.current);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [day, grid]);
  useEffect(() => {
    if (!opened.adding) pop.current?.focus();
  }, []);
  useEffect(() => {
    const away = (event: globalThis.MouseEvent) => {
      const target = event.target as Element;
      if (pop.current?.contains(target) || target.closest?.(OVER) || target.closest?.(`[data-day="${day}"]`)) return;
      latest.current();
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [day]);

  return createPortal(
    <div
      ref={pop}
      className="pick-pop day-window"
      role="dialog"
      aria-label={dateWords(day, today)}
      tabIndex={-1}
      style={place ?? { opacity: 0, width }}
      onKeyDown={(event) => {
        // Escape leaves a field typed in first: the new task, or a task's name being changed.
        const target = event.target as HTMLElement;
        if (event.key !== 'Escape' || event.defaultPrevented || target.closest('input, textarea, [contenteditable]')) return;
        event.preventDefault();
        onClose();
      }}
    >
      <h4>
        <span>{dayHeading(day, today)}</span>
        {entries.length > 0 && <small>{entries.length}</small>}
        <button type="button" className="x" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </h4>
      {plain && <EventBox day={day} today={today} narrow hidden={hidden} />}
      <div className="day-rows">
        {entries.map((entry) => (
          <EntryRow key={entryKey(entry)} entry={entry} lists={lists} boards={boards} today={today} actions={actions} />
        ))}
      </div>
      {opened.adding ? (
        <TaskComposer
          key={`composer:${opened.n}`}
          keep={`day\u0000${day}`}
          start={{ ...start, due: day }}
          today={today}
          places={places}
          recordChoices={actions.recordChoices}
          recordName={actions.recordTitle}
          menu={actions.menu}
          description={actions.description}
          onAdd={(list, task) => onAdd(list, task, day)}
          onClose={() => {
            onAdding(false);
            pop.current?.focus();
          }}
        />
      ) : (
        <button type="button" className="qa" onClick={() => onAdding(true)}>
          {t('tasks.addRow')}
        </button>
      )}
    </div>,
    document.body,
  );
}
