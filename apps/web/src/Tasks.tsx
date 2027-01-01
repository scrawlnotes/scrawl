import {
  addDays,
  asksAnything,
  atMinutes,
  basename,
  type Board,
  dayOf,
  daysApart,
  givenTo,
  plainText,
  refKey,
  type Waiting,
  type CalendarRecord,
  collectionName,
  dayInToday,
  DEFAULT_LENGTH,
  type DueRecord,
  minutesOfDay,
  recordLabel,
  valueText,
  timeOf,
  cardRef,
  type DueCardSubtask,
  type DueRecordSubtask,
  type Card,
  childrenOf,
  dueCards,
  depthOf,
  dirname,
  keyOf,
  parseCardRef,
  GIVEN,
  listName,
  type ListLook,
  MAX_DEPTH,
  type NewTask,
  NO_CHOICES,
  type PlaceChoices,
  type Priority,
  progressOf,
  type Section,
  sectionTasks,
  type Task,
  taskMatches,
  taskPicks,
  type TaskList as List,
  type TaskPatch,
  type TaskPlace,
  type TaskRecord,
  type Record as CollectionRecord,
  recordTitle,
  refName,
  dropFile,
  filesIn,
} from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import {
  createContext,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
  type TouchEvent as ReactTouchEvent,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { choiceColor } from './Calendar';
import { isPhone, onPage, pageBox, pageWindow } from './device';
import type { MenuHead, MenuItem, TaskPlaceChoice } from './dialogs';
import { priorityItems } from './PhoneTasks';
import { useGround, useRightClick } from './rightClick';
import { DatePop, forgetKept, PlacePop, placeName, TaskComposer, useKept } from './TaskComposer';
import { AttachButton, type DescriptionHost, DescriptionField } from './Description';
import { remindLabel, remindOf } from './Remind';
import { ContextMenu } from './dialogs';
import { type FilterPlace, type FilterStep, PhoneFilterChips, SearchBox, useFilter } from './FilterBar';
import { LabelChip, LabelDot, LabelPop, useAtLabels } from './labels';
import { Icon, type IconName } from './Icon';
import { ParentMark } from './Under';
import { boardLabel, boardWhere, collectionLabel, collectionWhere, folderLabel, listLabel, listWhere } from './items';
import { TaskActivity } from './Activity';
import { AssigneeChip, AssigneesChip, NameOf, PersonPicker, type SpacePeople, WhoOf } from './People';
import { Empty, liftUntilTouch, suppressClick } from './sheets';
import { useHold } from './Phone';
import { holdToDrag, pressOnField } from './touchDrag';
import { backFromEdge, haptic, rubber, settle, Speed } from './motion';
import { clockText } from './text';

/** A task in its list, or a card on its board: something with a day to move. */
/**
 * A description as a row shows it: its text without the images and files in it, which are
 * counted instead, for a clip beside the task; a link by its words, as the description reads.
 */
export function rowDescription(text: string | undefined): { text: string; files: number } {
  if (!text) return { text: '', files: 0 };
  const files = filesIn(text);
  let plain = text;
  for (const file of files) plain = dropFile(plain, file);
  plain = plain.replace(/(?<!\\)!?\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/g, '$1');
  return { text: plain.trim(), files: files.size };
}

/** A subtask of a card or of a record: what it is in, and its own id. */
export type SubtaskRef = { board: string; id: string; subtask: string } | { collection: string; id: string; subtask: string };

/** Something with a day, to give it another: a task, a card, a subtask of a card or a record, or a record a calendar brings, by its collection. */
export type Dated = { list: string; id: string } | { board: string; id: string } | SubtaskRef | { calendar: string; id: string };

export const isSubtaskRef = (item: Dated): item is SubtaskRef => 'subtask' in item;

/** An open subtask with a day: of a card on its board, or of a record in its collection. */
export type DueSubtask = DueCardSubtask | DueRecordSubtask;

export const subtaskRefOf = (due: DueSubtask): SubtaskRef =>
  'board' in due ? { board: due.board, id: due.card.id, subtask: due.subtask.id } : { collection: due.collection, id: due.record.id, subtask: due.subtask.id };

/** Where a dated subtask is: the board or the collection its card or record is in. */
export const placeOf = (due: DueSubtask) => ('board' in due ? due.board : due.collection);

/** The dated subtasks of every card and record: what is late, due today, and due later by day. */
export function splitDueSubtasks(all: DueSubtask[], today: string) {
  const later = new Map<string, DueSubtask[]>();
  const overdue: DueSubtask[] = [];
  const dueTodayList: DueSubtask[] = [];
  for (const due of all) {
    const day = due.subtask.due!;
    if (day < today) overdue.push(due);
    else if (day === today) dueTodayList.push(due);
    else {
      const bucket = later.get(day);
      if (bucket) bucket.push(due);
      else later.set(day, [due]);
    }
  }
  return { overdue, today: dueTodayList, later };
}

/** What can be done to a task, in the list at the path given. */
export interface TaskActions {
  /** Adds a task; gives its id. */
  add: (list: string, input: NewTask) => string;
  /** Shows a task where it is, its row lit a moment: what a notice's Show does (design/day-planning.md 6). */
  show?: (list: string, id: string) => void;
  update: (list: string, id: string, patch: TaskPatch) => void;
  /** Completes or reopens a task; a completion says so with Undo, unless it is `quiet`. */
  setDone: (list: string, id: string, done: boolean, quiet?: boolean) => void;
  remove: (list: string, id: string) => void;
  /** The one a task is given to reminded of it; and whether its list is in a space on a server, where Remind is. */
  remind?: (list: string, id: string) => void;
  onServer?: (path: string) => boolean;
  /** Opens a menu at the pointer; on a phone an action sheet, `head` saying what it is about. */
  menu: (event: MouseEvent, items: MenuItem[], head?: MenuHead) => void;
  /** Adds a section: at the end, or after the section `after` names, at the top for null. */
  addSection: (list: string, name: string, after?: string | null) => void;
  renameSection: (list: string, id: string, name: string) => void;
  /** Asks first, then deletes the section with its tasks. */
  removeSection: (list: string, section: Section) => void;
  moveTask: (list: string, id: string, place: TaskPlace) => void;
  /** Asks where to, then moves the task to another list or section. */
  moveTo: (list: string, id: string) => void;
  /** Where a task can go: every list of its space and their sections, its own place marked. */
  places: (list: string, id: string) => TaskPlaceChoice[];
  /** Moves a task, with its subtasks, to the end of a list or of one of its sections. */
  moveToPlace: (list: string, id: string, target: string, section: string | null) => void;
  /** What the note at a path is called, or null when it is not there any more. */
  noteTitle: (path: string) => string | null;
  openNote: (path: string) => void;
  moveSection: (list: string, id: string, after: string | null) => void;
  /** The key of the card a task was made from, or null when the card is gone. */
  cardLabel: (ref: string) => string | null;
  /** Opens a card in its board's tab. */
  openCard: (board: string, id: string) => void;
  /** Moves a card to a done column of its board: the one given, else the first. */
  finishCard: (board: string, id: string, column?: string) => void;
  /** The collections whose records a task can be about, those that show by a name or a code, with their records. */
  recordChoices: () => { dir: string; records: CollectionRecord[] }[];
  /** What a task's record is called now: its name or code, else what it was called when linked. */
  recordTitle: (record: TaskRecord) => string;
  /** Opens a record over the view. */
  openRecord: (collection: string, id: string) => void;
  /** The people of the space a list is in, to give its tasks to; null in the personal space, which is only you. */
  people?: (list: string) => SpacePeople | null;
  /** Says something for a moment, with a button that does `action`: in the status bar, on a phone over the page. */
  notify?: (text: string, action?: { label: string; run: () => void }) => void;
  /** On a phone: what a list is filtered by, in a sheet; `step` opens one question's values. */
  pickFilter?: (list: string, step?: FilterStep | null) => void;
  /** On a phone: opens a task as a sheet; `subtask` starts a new subtask in it. */
  open?: (list: string, id: string, subtask?: boolean) => void;
  /** On a phone: the date of a task, picked in a sheet. */
  pickDate?: (list: string, id: string) => void;
  /** On a phone: the record a task is about, picked in a sheet. */
  pickRecord?: (list: string, id: string) => void;
  /** On a phone: who a task is given to, picked among the people of its space in a sheet. */
  pickAssignee?: (list: string, id: string) => void;
  /** On a phone: a task's labels, picked in a sheet. */
  pickLabels?: (list: string, id: string) => void;
  /** On a phone: a new task from Tasks, due on `due`, typed above the keyboard; it starts where adding from Tasks starts (design/new-task-place.md 3.1). */
  quickAdd?: (due: string) => void;
  /** On a phone: a section's name in a sheet, a new section's for null. */
  nameSection?: (list: string, section: Section | null) => void;
  /** Gives the tasks and cards one new day, all at once, with Undo: what is overdue, moved on. */
  reschedule: (items: Dated[], due: string | null) => void;
  /** The records the calendars that show in Today and Upcoming bring there, by their day. */
  dueRecords: () => DueRecord[];
  /** Writes values a calendar moved or stretched a record to, saying so with `text` and Undo. */
  moveRecord: (dir: string, id: string, values: CollectionRecord['values'], text: string) => void;
  /** Writes the day, time or length a calendar moved or stretched a task to, saying so with `text` and Undo (design/day-planning.md 2.2). */
  retime: (list: string, id: string, patch: Pick<TaskPatch, 'due' | 'time' | 'duration'>, text: string) => void;
  /** A program's day (design/gym.md 4.3): its Start opens a new record of what closes it, for that day; its other button closes it at once, with Undo. */
  startDay?: (due: DueRecord) => void;
  skipDay?: (due: DueRecord) => void;
  /** The button its calendar gives a record's row, pressed on the record: Refilled, Done. */
  pressButton?: (due: DueRecord, name: string) => void;
  /** A button pressed on each of a view's records in turn, from its box on an app's Home: Reorder all. */
  pressAll?: (dir: string, ids: string[], name: string) => void;
  /** On a phone: a day chosen in a sheet, about `title`. */
  pickDay?: (title: string, onPick: (due: string | null) => void) => void;
  /** The open subtasks with a day of every card and record, by day then priority. */
  dueSubtasks: () => DueSubtask[];
  /** Ticks off a subtask of a card or a record, with Undo. */
  completeSubtask: (ref: SubtaskRef) => void;
  /** A task's description in the editor notes have, with its images and files. */
  description: DescriptionHost;
}

/** A row of the record picker: unlinking, or a record of a collection. */
type PickRow = { none: true } | { dir: string; record: CollectionRecord };

/**
 * The records a task can be about, under the button that opened it, after the Task record view
 * of design/mockups.html: found by name or code as it is typed, under the collection each is
 * in. The arrows move through them, Enter or a click links one, Esc closes. With a record linked,
 * the first row unlinks it.
 */
export function RecordPicker({ anchor, current, choices, align = 'right', onPick, onClose }: {
  anchor: HTMLElement;
  current: TaskRecord | null;
  choices: { dir: string; records: CollectionRecord[] }[];
  /** Which edge of the button it lines up with: a row's button is at its right, a chip of a new task at its left. */
  align?: 'left' | 'right';
  onPick: (record: TaskRecord | null) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const q = typed.trim().toLowerCase();
  const groups = choices
    .map((c) => ({ dir: c.dir, records: c.records.filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)).slice(0, 8) }))
    .filter((g) => g.records.length > 0);
  const rows: PickRow[] = [...(current ? [{ none: true as const }] : []), ...groups.flatMap((g) => g.records.map((record) => ({ dir: g.dir, record })))];
  const pick = (row: PickRow | undefined) => {
    if (!row) return;
    if ('none' in row) return onPick(null);
    const { record, dir } = row;
    onPick({ collection: dir, id: record.id, name: record.name, ...(record.code && { code: record.code }) });
  };
  useLayoutEffect(() => {
    const button = pageBox(anchor);
    const width = 300;
    setPlace({ top: button.bottom + 4, left: Math.max(8, Math.min(align === 'left' ? button.left : button.right - width, pageWindow().width - width - 8)), width });
  }, [anchor, align]);
  useEffect(() => {
    const away = (event: globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchor.contains(target)) close.current();
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [anchor]);
  useEffect(() => {
    if (at > rows.length - 1) setAt(Math.max(0, rows.length - 1));
  }, [rows.length, at]);
  let index = -1;
  const row = (r: PickRow, label: ReactNode) => {
    index += 1;
    const i = index;
    return (
      <button
        key={'none' in r ? 'none' : `${r.dir}#${r.record.id}`}
        type="button"
        role="option"
        aria-selected={i === at}
        tabIndex={-1}
        className={i === at ? 'rr at' : 'rr'}
        onMouseDown={(event) => event.preventDefault()}
        onMouseMove={() => i !== at && setAt(i)}
        onClick={() => pick(r)}
      >
        {label}
      </button>
    );
  };
  return createPortal(
    <div ref={box} className="opt-list rpick" role="listbox" aria-label={t('tasks.record')} style={place ?? { opacity: 0 }}>
      <input
        autoFocus
        aria-label={t('tasks.findRecord')}
        placeholder={t('tasks.findRecord')}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setAt(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setAt(at >= rows.length - 1 ? 0 : at + 1);
          else if (event.key === 'ArrowUp') setAt(at <= 0 ? rows.length - 1 : at - 1);
          else if (event.key === 'Enter') pick(rows[at]);
          else if (event.key === 'Escape') onClose();
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      {current && row({ none: true }, <span className="none">{t('tasks.noRecord')}</span>)}
      {groups.map((group) => (
        <div key={group.dir} className="rg-list">
          <div className="rg">{collectionLabel(group.dir)}</div>
          {group.records.map((record) =>
            row(
              { dir: group.dir, record },
              <>
                <b>{recordTitle(record)}</b>
                {record.name && record.code && <small>{record.code}</small>}
              </>,
            ),
          )}
        </div>
      ))}
      {groups.length === 0 && <p className="rnone">{t('collection.noRecords')}</p>}
    </div>,
    document.body,
  );
}

/** What a task row or a section header does when its grip is dragged. */
interface DragHandlers {
  grab: (event: DragEvent<HTMLElement>, what: { task: Task } | { section: Section }) => void;
  release: () => void;
  /** A finger held on the row, which lifts it after a moment; let go there without carrying it, `still` is called. */
  hold: (event: ReactPointerEvent<HTMLElement>, what: { task: Task } | { section: Section }, still?: () => void) => void;
}

export const GRIP = (
  <svg viewBox="0 0 10 14" aria-hidden="true">
    <circle cx="2.5" cy="2.5" r="1.3" />
    <circle cx="7.5" cy="2.5" r="1.3" />
    <circle cx="2.5" cy="7" r="1.3" />
    <circle cx="7.5" cy="7" r="1.3" />
    <circle cx="2.5" cy="11.5" r="1.3" />
    <circle cx="7.5" cy="11.5" r="1.3" />
  </svg>
);

/** The handle a row is dragged by; it shows when the row is hovered. */
export function Grip({ title, onGrab, onRelease }: { title: string; onGrab: (event: DragEvent<HTMLElement>) => void; onRelease: () => void }) {
  return (
    <span className="grip" title={title} draggable onDragStart={onGrab} onDragEnd={onRelease}>
      {GRIP}
    </span>
  );
}

const WEEKDAY: Intl.DateTimeFormatOptions = { weekday: 'long' };
const SHORT: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };

export const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/** A due day the way people say it: Today, Tomorrow, a weekday within the week, else a date. */
export function dueLabel(day: string, today: string): string {
  if (day === today) return t('day.today');
  if (day === addDays(today, 1)) return t('day.tomorrow');
  if (day === addDays(today, -1)) return t('day.yesterday');
  const date = toDate(day);
  if (day > today && day < addDays(today, 7)) return date.toLocaleDateString(locale(), WEEKDAY);
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return date.toLocaleDateString(locale(), sameYear ? SHORT : { ...SHORT, year: 'numeric' });
}

export const dueClass = (day: string, today: string) => (day < today ? 'due late' : day === today ? 'due today' : 'due');

/** How long a task takes, as its row says it: `45m`, `1h`, `1h 30m`. */
export function lengthWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours && rest ? `${hours}h ${rest}m` : hours ? `${hours}h` : `${rest}m`;
}

/** A week's days by their short names, as rules write them, Sunday first. */
const RULE_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** A rule as a person reads it: `every mon, thu` is `Every Monday, Thursday`. */
export function repeatWords(rule: string): string {
  // Sunday 6 December 2026, and the days after it.
  const named = rule.replace(/\b(sun|mon|tue|wed|thu|fri|sat)\b/g, (day) => toDate(addDays('2026-12-06', RULE_DAYS.indexOf(day))).toLocaleDateString(locale(), { weekday: 'long' }));
  return named.charAt(0).toUpperCase() + named.slice(1);
}

/** A task's day, time and length as its date chip says them: `Fri 10:00 · 45m`; empty with none of them. */
export const whenWords = (task: { due?: string | null; time?: string | null; duration?: number | null }, today: string, dayWords = dueLabel) =>
  [task.due && `${dayWords(task.due, today)}${task.time ? ` ${clockText(task.time)}` : ''}`, task.duration && lengthWords(task.duration)].filter(Boolean).join(' · ');

/** ⟳ after a repeating task's title; its rule shows over it. */
export const RepeatMark = ({ rule }: { rule: string }) => (
  <span className="rep" title={repeatWords(rule)} aria-label={repeatWords(rule)}>
    <Icon name="repeat" />
  </span>
);

/** Whether a task's time today has gone by; it turns so as it does (design/day-planning.md 2.5). */
export function usePassed(day: string | null, time: string | undefined, today: string): boolean {
  const at = day === today && time ? toDate(day).setHours(Number(time.slice(0, 2)), Number(time.slice(3))) : null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (at === null || at <= Date.now()) return;
    const timer = window.setTimeout(() => tick((n) => n + 1), at - Date.now() + 500);
    return () => window.clearTimeout(timer);
  }, [at]);
  return at !== null && at <= Date.now();
}

/** The next Monday after `today`. */
export function nextWeek(today: string): string {
  const weekday = toDate(today).getDay();
  return addDays(today, (8 - weekday) % 7 || 7);
}

/** The buttons under a row being typed keep the focus in it, so pressing them is not leaving it. */
const keepTyping = (event: MouseEvent) => event.preventDefault();

/** What a task added to a filtered list starts with besides its name, so that it shows there (design/filters.md 2.4). */
export type TaskStart = Pick<NewTask, 'labels' | 'priority' | 'due' | 'assignee'>;

/** The start without its labels, which the row keeps as the ones picked with @. */
const keptOf = ({ labels: _labels, ...kept }: TaskStart = {}): TaskStart => kept;

/**
 * The row a new task is typed into. Add task, or Enter, adds it and keeps the row for the next one.
 * With `labelsAt`, `@` in it puts labels of that list's space on what is added; they show
 * beside its buttons. In a filtered list it starts with what `start` gives, shown there too; a
 * click takes one off.
 */
export function Composer({ keep, placeholder, addLabel = t('tasks.add'), labelsAt, start, people, today, onAdd, onClose: close }: {
  /** Where what is typed is kept while the view is away: the same for the same row. */
  keep?: string;
  placeholder: string;
  addLabel?: string;
  labelsAt?: string;
  start?: TaskStart;
  /** The people a start's assignee is named among. */
  people?: SpacePeople | null;
  /** For a start's day, said as the rows say it. */
  today?: string;
  onAdd: (title: string, labels: string[], kept: TaskStart) => void;
  onClose: () => void;
}) {
  const at0 = keep === undefined ? null : `${keep}\u0000`;
  const onClose = () => {
    if (at0 !== null) forgetKept(at0);
    close();
  };
  const [title, setTitle] = useKept(at0 && `${at0}title`, '');
  const [picked, setPicked] = useKept<string[]>(at0 && `${at0}labels`, start?.labels ?? []);
  const [kept, setKept] = useKept<TaskStart>(at0 && `${at0}start`, keptOf(start));
  const field = useRef<HTMLTextAreaElement>(null);
  const at = useAtLabels({ path: labelsAt ?? '', field, value: title, onValue: setTitle, picked, onPick: (name) => setPicked((now) => [...now, name]) });
  const add = () => {
    if (!title.trim()) return;
    onAdd(title, picked, kept);
    setTitle('');
    setPicked(start?.labels ?? []);
    setKept(keptOf(start));
  };
  const drop = (key: keyof TaskStart) => {
    const { [key]: _gone, ...rest } = kept;
    setKept(rest);
  };
  const keptChip = (key: keyof TaskStart, text: string, className: string) => (
    <button key={key} type="button" className="lbl-off" title={t('tasks.takeOffStart', { what: text })} onMouseDown={keepTyping} onClick={() => drop(key)}>
      <span className={className}>{text}</span>
    </button>
  );
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (labelsAt && at.keyDown(event)) return;
    if (event.key === 'Enter') add();
    else if (event.key === 'Escape') {
      // The row closes; the window it is in stays.
      event.preventDefault();
      onClose();
    }
  };
  return (
    <div className="task composing">
      <span className="cb" />
      <TitleField
        ref={field}
        className="tt-edit"
        aria-label={placeholder}
        placeholder={placeholder}
        autoFocus
        value={title}
        onChange={setTitle}
        onSelect={labelsAt ? at.track : undefined}
        onKeyDown={onKey}
        onBlur={() => !title.trim() && picked.length === (start?.labels?.length ?? 0) && onClose()}
      />
      {labelsAt && at.list}
      <div className="edit-foot">
        {((labelsAt && picked.length > 0) || Object.keys(kept).length > 0) && (
          <span className="lbls">
            {kept.priority && kept.priority < 4 && keptChip('priority', `p${kept.priority}`, `kept p${kept.priority}`)}
            {kept.due && keptChip('due', dueLabel(kept.due, today ?? kept.due), 'kept')}
            {kept.assignee && keptChip('assignee', refName(kept.assignee, people?.people ?? []) ?? t('card.someone'), 'kept')}
            {labelsAt &&
              picked.map((name) => (
                <button key={name} type="button" className="lbl-off" title={t('tasks.takeOffLabel', { label: name })} onMouseDown={keepTyping} onClick={() => setPicked(picked.filter((each) => each !== name))}>
                  <LabelChip path={labelsAt} name={name} />
                </button>
              ))}
          </span>
        )}
        <button type="button" className="ghost" onMouseDown={keepTyping} onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!title.trim()} onMouseDown={keepTyping} onClick={add}>
          {addLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * A task's or a subtask's title being typed: one line of words that wraps and grows as long as it
 * is, so that a long title is seen whole while it is written. Enter never breaks it: it does what
 * the field's own keys say, or else sends its form; a pasted line break becomes a space.
 * With `lines` it is a text of more than one line, a subtask's description, and Enter breaks it.
 */
export function TitleField({ value, onChange, onKeyDown, ref, lines, ...props }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string;
  lines?: boolean;
  onChange: (value: string) => void;
  ref?: Ref<HTMLTextAreaElement>;
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  // Opened to change what is there, the caret comes after it, where typing goes on.
  useLayoutEffect(() => {
    const element = field.current;
    if (element && props.autoFocus) element.setSelectionRange(element.value.length, element.value.length);
    // Only as it opens; after that the caret is where it is put.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hold = (element: HTMLTextAreaElement | null) => {
    field.current = element;
    if (typeof ref === 'function') ref(element);
    else if (ref) ref.current = element;
  };
  return (
    <textarea
      ref={hold}
      rows={1}
      value={value}
      onChange={(event) => onChange(lines ? event.target.value : event.target.value.replace(/[ \t]*\r?\n[ \t]*/g, ' '))}
      onKeyDown={(event) => {
        if (!lines && event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (onKeyDown) onKeyDown(event);
          else event.currentTarget.form?.requestSubmit();
          return;
        }
        onKeyDown?.(event);
      }}
      {...props}
    />
  );
}

export function IconButton({ icon, title, onClick }: { icon: IconName; title: string; onClick: (event: MouseEvent) => void }) {
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

interface ItemProps {
  /** The path of the list the task is in. */
  list: string;
  task: Task;
  /** The whole list the task is in. */
  tasks: Task[];
  today: string;
  showDone: boolean;
  actions: TaskActions;
  /** In the views over all lists: the task alone, with the list it is in. */
  flat?: boolean;
  /** In a view that groups its tasks by list: the list is not named again. */
  grouped?: boolean;
  /** In a view that groups its tasks by day: the day is not said again, unless it is past. */
  byDay?: boolean;
  /** In a day some of whose tasks have a time: each task's time, or its room, before its title. */
  clock?: boolean;
  /** In a list, where tasks can be dragged to another place. */
  drag?: DragHandlers;
  /** In a filtered list, the tasks it shows: true for one that matches, false for one shown only for a subtask under it that does. */
  picks?: Map<string, boolean> | null;
  /** In a list's All, the section the task is in. */
  section?: string;
}

/** A task's title and description while they are edited. */
interface Draft {
  title: string;
  description: string;
}

/** A task: on a phone a row of its own, else the desktop's. */
export function TaskItem(props: ItemProps) {
  return isPhone() ? <PhoneTaskItem {...props} /> : <DesktopTaskItem {...props} />;
}

/** On a phone, a menu opens from the bottom wherever it was asked for. */
const NO_POINTER = { preventDefault: () => undefined, clientX: 0, clientY: 0 } as unknown as MouseEvent;
/** How far a row is pulled right before letting go finishes the task. */
const DONE_PULL = 96;
/** How wide Date and More are, behind a row pulled left. */
const ACTIONS_WIDTH = 152;
/** How far a finger moves before it is scrolling or pulling a row rather than holding it. */
const TOUCH_SLOP = 8;
/** How long a finger rests on a row, where it cannot be dragged, before its actions open. */
const HOLD_MS = 450;
/** How fast a row is flicked, pixels a millisecond: right to finish it from halfway, either way to open or close Date and More. */
const ROW_FLICK = 0.8;
const ROW_OPEN_FLICK = 0.3;

/**
 * A task on a phone, after the Phone tasks views of design/mockups.html: its box, its name, its
 * description and a line of what it has; its subtasks a step in. A tap opens it as a sheet.
 * Pulled right it is done; pulled left it shows Date and More. Held, it lifts: let go where it is,
 * its actions open; carried, it moves.
 */
function PhoneTaskItem({ list, task, tasks, today, showDone, actions, flat, grouped, byDay, drag, picks, section }: ItemProps) {
  const row = useRef<HTMLDivElement>(null);
  const slide = useRef<HTMLDivElement>(null);
  const doneBadge = useRef<HTMLSpanElement>(null);
  /** Pulled left and let go: Date and More stay out. */
  const [opened, setOpened] = useState(false);
  const touch = useRef<{ x: number; y: number; way: 'across' | 'down' | null; from: number; pulled: number | null; width: number; timer: number; held: boolean; speed: Speed; done: boolean } | null>(null);
  /** The tap that ends a pull or a hold is not a tap on the row. */
  const swallow = useRef(false);

  const children = flat ? [] : childrenOf(tasks, task.id).filter((child) => (showDone || !child.done) && (!picks || picks.has(child.id)));
  const progress = progressOf(tasks, task.id);
  const canNest = !flat && depthOf(tasks, task.id) < MAX_DEPTH;
  const head: MenuHead = { icon: 'tasks', title: task.title, sub: t('phone.taskIn', { list: listLabel(list) }) };

  const priorityMenu = () =>
    actions.menu(
      NO_POINTER,
      ([1, 2, 3, 4] as Priority[]).map((priority) => ({
        label: priority === 4 ? t('tasks.noPriority') : t('tasks.priorityN', { n: priority }),
        icon: 'flag' as const,
        className: `p${priority}`,
        value: priority === task.priority ? '✓' : undefined,
        run: () => actions.update(list, task.id, { priority }),
      })),
      head,
    );
  const more = () =>
    actions.menu(
      NO_POINTER,
      [
        ...(canNest ? [{ label: t('tasks.addSubtask'), icon: 'plus' as const, run: () => actions.open?.(list, task.id, true) }] : []),
        { label: t('tasks.dateMenu'), icon: 'calendar', run: () => actions.pickDate?.(list, task.id) },
        { label: t('tasks.priorityMenu'), icon: 'flag', run: priorityMenu },
        { label: t('tasks.labelsMenu'), icon: 'tag', run: () => actions.pickLabels?.(list, task.id) },
        { label: t('tasks.recordMenu'), icon: 'collection', run: () => actions.pickRecord?.(list, task.id) },
        { label: t('tasks.moveTo'), icon: 'move', run: () => actions.moveTo(list, task.id) },
        { label: t('tasks.delete'), icon: 'trash', danger: true, run: () => actions.remove(list, task.id) },
      ],
      head,
    );
  /** Held and let go: the row lifts over the dim and its actions open. */
  const held = () => {
    if (row.current) liftUntilTouch(row.current);
    more();
  };

  // Out, Date and More go back in at a touch anywhere else.
  useEffect(() => {
    if (!opened) return;
    const away = (event: PointerEvent) => !row.current?.contains(event.target as Node) && setOpened(false);
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [opened]);

  const start = (event: ReactTouchEvent) => {
    if (event.touches.length > 1) return;
    const point = event.touches[0]!;
    swallow.current = false;
    // From the screen's edge the finger goes back, as in Mail: the row stays.
    if (backFromEdge(point.clientX)) return;
    // Where the row cannot be dragged, a finger resting on it opens its actions.
    const timer = drag
      ? 0
      : window.setTimeout(() => {
          if (!touch.current || touch.current.way) return;
          touch.current.held = true;
          swallow.current = true;
          haptic();
          held();
        }, HOLD_MS);
    touch.current = { x: point.clientX, y: point.clientY, way: null, from: opened ? -ACTIONS_WIDTH : 0, pulled: null, width: row.current?.clientWidth ?? 375, timer, held: false, speed: new Speed(), done: false };
  };
  const paintPull = (offset: number | null, ease?: string) => {
    const rowEl = row.current;
    const slideEl = slide.current;
    if (!rowEl || !slideEl) return;
    const active = offset !== null;
    rowEl.classList.toggle('pulling', active);
    rowEl.classList.toggle('pulling-r', active && offset > 0);
    slideEl.classList.toggle('moving', active);
    slideEl.style.transition = !active && ease ? ease : '';
    const x = active ? offset : opened ? -ACTIONS_WIDTH : 0;
    slideEl.style.transform = x !== 0 ? `translate3d(${x}px, 0, 0)` : '';
    doneBadge.current?.classList.toggle('on', active && offset > DONE_PULL);
  };
  const move = (event: ReactTouchEvent) => {
    const at = touch.current;
    if (!at || at.held || row.current?.classList.contains('lifted')) return;
    const point = event.touches[0]!;
    const x = point.clientX - at.x;
    const y = point.clientY - at.y;
    if (!at.way && Math.max(Math.abs(x), Math.abs(y)) > TOUCH_SLOP) {
      at.way = Math.abs(x) > Math.abs(y) ? 'across' : 'down';
      window.clearTimeout(at.timer);
    }
    if (at.way !== 'across') return;
    swallow.current = true;
    // Past where it finishes, or past Date and More, the row comes along less and less.
    const wanted = at.from + x;
    const pulled = wanted > DONE_PULL ? DONE_PULL + rubber(wanted - DONE_PULL, at.width) : wanted < -ACTIONS_WIDTH ? -ACTIONS_WIDTH - rubber(-ACTIONS_WIDTH - wanted, at.width) : wanted;
    // The phone taps as the row crosses where letting go finishes it, either way.
    if (pulled > DONE_PULL !== at.done) {
      at.done = pulled > DONE_PULL;
      haptic();
    }
    at.pulled = pulled;
    at.speed.add(pulled);
    paintPull(pulled);
  };
  const end = (event: ReactTouchEvent) => {
    const at = touch.current;
    touch.current = null;
    if (!at) return;
    window.clearTimeout(at.timer);
    if (at.held) {
      event.preventDefault();
      // Nor on the menu now under the finger.
      suppressClick();
    }
    if (at.way === 'across' && at.pulled !== null) {
      const pullNow = at.pulled;
      const speed = at.speed.read();
      // Pulled past where it finishes, or flicked right from halfway there: done. Else a flick opens or closes Date and More.
      const done = pullNow > DONE_PULL || (speed > ROW_FLICK && pullNow > DONE_PULL / 2);
      const open = !done && (speed < -ROW_OPEN_FLICK || (speed <= ROW_OPEN_FLICK && pullNow < -ACTIONS_WIDTH / 2));
      const to = open ? -ACTIONS_WIDTH : 0;
      const ease = settle(Math.abs(to - pullNow), to < pullNow ? -speed : speed);
      const transition = `transform ${ease.ms}ms ${ease.easing}`;
      const rowEl = row.current;
      const slideEl = slide.current;
      if (rowEl && slideEl) {
        rowEl.classList.remove('pulling', 'pulling-r');
        slideEl.classList.remove('moving');
        slideEl.style.transition = transition;
        slideEl.style.transform = to !== 0 ? `translate3d(${to}px, 0, 0)` : '';
      }
      doneBadge.current?.classList.remove('on');
      if (done) actions.setDone(list, task.id, !task.done);
      setOpened(open);
      return;
    }
    paintPull(null);
  };

  // What the task has, on a line under it: its date, its list in the views over all lists, how
  // many subtasks are done, its record, the note or card it came from.
  const noteName = task.note ? actions.noteTitle(task.note) : null;
  const cardKey = task.card ? actions.cardLabel(task.card) : null;
  const due = task.due && !(byDay && task.due >= today) ? task.due : null;
  const passed = usePassed(task.due, task.time, today);
  const length = task.duration ? lengthWords(task.duration) : null;
  const described = rowDescription(task.description);
  const meta = [
    due && (
      <span key="due" className={passed ? 'due late' : dueClass(due, today)}>
        <Icon name="calendar" />
        {dueLabel(due, today)}
        {task.time && ` ${clockText(task.time)}`}
      </span>
    ),
    // Under a day's heading, its time and length (design/day-planning.md 2.3).
    !due && (task.time || length) && (
      <span key="when" className={passed ? 'late' : undefined}>
        {[task.time && clockText(task.time), length].filter(Boolean).join(' · ')}
      </span>
    ),
    due && length && <span key="length">{length}</span>,
    !!task.labels?.length && (
      <span key="labels" className="lbls">
        {task.labels.map((name) => (
          <LabelChip key={name} path={list} name={name} className="mb-lbl" />
        ))}
      </span>
    ),
    flat && !grouped && (
      <span key="list">
        <Icon name="tasks" />
        {listWhere(list)}
      </span>
    ),
    section && <span key="section">{section}</span>,
    progress.total > 0 && <span key="progress">{t('tasks.progress', { done: progress.done, total: progress.total })}</span>,
    described.files > 0 && (
      <span key="files" className="clips" title={t('count.files', { count: described.files })}>
        <Icon name="clip" />
        {described.files}
      </span>
    ),
    task.assignee && (
      <span key="who" className="given">
        <Icon name="person" />
        <NameOf who={task.assignee} people={actions.people?.(list)?.people} first />
      </span>
    ),
    task.record && (
      <span key="record">
        <Icon name="collection" />
        {actions.recordTitle(task.record)}
      </span>
    ),
    noteName && (
      <span key="note">
        <Icon name="note" />
        {noteName}
      </span>
    ),
    cardKey && (
      <span key="card">
        <Icon name="board" />
        {cardKey}
      </span>
    ),
  ].filter(Boolean);

  return (
    <>
      <div
        ref={row}
        className={['mb-task', task.done && 'done', opened && 'opened', picks?.get(task.id) === false && 'kin'].filter(Boolean).join(' ')}
        data-row="task"
        data-id={task.id}
        data-depth={depthOf(tasks, task.id)}
        onPointerDown={drag ? (event) => !pressOnField(event) && drag.hold(event, { task }, held) : undefined}
        onContextMenu={(event) => {
          // A long press where the phone sends one; while it is dragged, the drag has it.
          event.preventDefault();
          if (!drag && !touch.current?.held) held();
        }}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
        onTouchCancel={end}
        onClickCapture={(event) => {
          if ((event.target as HTMLElement).closest('.mb-swa')) return;
          if (swallow.current || opened) {
            event.preventDefault();
            event.stopPropagation();
            swallow.current = false;
            setOpened(false);
          }
        }}
      >
        <span className="mb-swa l" aria-hidden="true">
          <span ref={doneBadge} className="done">
            <Icon name="check" />
            {t(task.done ? 'phone.reopen' : 'phone.done')}
          </span>
        </span>
        <span className="mb-swa r" aria-hidden={!opened}>
          <button
            type="button"
            className="date"
            tabIndex={opened ? 0 : -1}
            onClick={() => {
              setOpened(false);
              actions.pickDate?.(list, task.id);
            }}
          >
            <Icon name="calendar" />
            {t('tasks.date')}
          </button>
          <button
            type="button"
            className="more"
            tabIndex={opened ? 0 : -1}
            onClick={() => {
              setOpened(false);
              more();
            }}
          >
            <Icon name="more" />
            {t('tasks.more')}
          </button>
        </span>
        <div ref={slide} className="slide" style={opened ? { transform: `translate3d(${-ACTIONS_WIDTH}px, 0, 0)` } : undefined}>
          <button
            type="button"
            className={`cb p${task.priority}`}
            role="checkbox"
            aria-checked={task.done}
            aria-label={t(task.done ? 'tasks.reopen' : 'tasks.complete', { name: task.title })}
            onClick={() => {
              if (!task.done) haptic();
              actions.setDone(list, task.id, !task.done);
            }}
          />
          <button type="button" className="tx" onClick={() => actions.open?.(list, task.id)}>
            <b>
              {task.title}
              {task.recurrence && <RepeatMark rule={task.recurrence} />}
            </b>
            {described.text && <span className="desc">{described.text}</span>}
            {meta.length > 0 && <span className="meta">{meta}</span>}
          </button>
        </div>
      </div>
      {children.length > 0 && (
        <div className="subs">
          {children.map((child) => (
            <TaskItem key={child.id} list={list} task={child} tasks={tasks} today={today} showDone={showDone} actions={actions} drag={drag} picks={picks} />
          ))}
        </div>
      )}
    </>
  );
}

function DesktopTaskItem({ list, task, tasks, today, showDone, actions, flat, grouped, byDay, clock, drag, picks, section }: ItemProps) {
  // A name or description being changed, and a subtask being typed, outlive the view too.
  const [editing, setEditing] = useKept<Draft | null>(`edit\u0000${list}\u0000${task.id}`, null);
  // The record button, while its list of records is open under it.
  const [picking, setPicking] = useState<HTMLElement | null>(null);
  const [adding, setAdding] = useKept(`open\u0000${list}\u0000sub\u0000${task.id}`, false);
  const [open, setOpen] = useState(true);
  const datePicker = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // The labels' picker, under the button or the chips that opened it.
  const labelAnchor = useRef<HTMLElement | null>(null);
  const [labeling, setLabeling] = useState(false);
  // While it is edited: the picker open from its bar, and the button that opened it.
  const [pop, setPop] = useState<{ kind: 'date' | 'priority' | 'labels' | 'assignee' | 'record' | 'place'; anchor: HTMLElement } | null>(null);
  const popAnchor = useRef<HTMLElement | null>(null);
  popAnchor.current = pop?.anchor ?? null;
  // A press outside the row while a picker is open is leaving it: once the picker closes, it saves.
  const leaving = useRef(false);
  const attacher = useRef<((files: File[]) => void) | null>(null);

  const children = flat ? [] : childrenOf(tasks, task.id).filter((child) => (showDone || !child.done) && (!picks || picks.has(child.id)));
  const progress = progressOf(tasks, task.id);
  const canNest = !flat && depthOf(tasks, task.id) < MAX_DEPTH;
  const labels = task.labels ?? [];

  // In a space with people a task is given to one of them, from the button that opened the list.
  const team = actions.people?.(list) ?? null;
  // Remind, before Activity… in its menus (design/notifications.md 4); greyed while it was pressed in the last hour.
  const remind = remindOf(task, team, task.done, actions.onServer?.(list) ?? false);
  const remindItem = remind ? [{ label: remindLabel(remind), run: () => actions.remind?.(list, task.id), ...(remind.ago !== null && { disabled: t('remind.wait') }) }] : [];
  const [assigning, setAssigning] = useState<HTMLElement | null>(null);
  // Its activity, in a window: who worked on it and what mattered on it.
  const [activity, setActivity] = useState(false);
  const right = useRightClick();
  const startEditing = () => setEditing({ title: task.title, description: task.description ?? '' });
  const save = () => {
    if (!editing) return;
    const patch: TaskPatch = {};
    if (editing.title.trim() && editing.title !== task.title) patch.title = editing.title;
    if (editing.description.trim() !== (task.description ?? '')) patch.description = editing.description;
    if (Object.keys(patch).length > 0) actions.update(list, task.id, patch);
    setEditing(null);
    setPop(null);
  };
  const cancel = () => {
    setEditing(null);
    setPop(null);
  };
  // Cancel and the bar keep the focus in the fields, so pressing them is not leaving the editor, which saves.
  const keepFocus = (event: MouseEvent) => event.preventDefault();
  const setDue = (due: string | null) => actions.update(list, task.id, { due });
  const setLabels = (next: string[]) => actions.update(list, task.id, { labels: next });
  const at = useAtLabels({
    path: list,
    field: titleRef,
    value: editing?.title ?? '',
    onValue: (title) => setEditing((now) => now && { ...now, title }),
    picked: labels,
    onPick: (name) => setLabels([...labels, name]),
  });

  useEffect(() => {
    if (!pop) return;
    const down = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      // The picker's own menu, list or window is not elsewhere.
      leaving.current = !!target.closest('.app') && !rowRef.current?.contains(target) && !target.closest('[role="menu"], [role="listbox"], [role="dialog"], .place-pop');
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [pop]);
  /** A picker of the bar closed: the name has the keyboard again, unless a press elsewhere left the editor. */
  const closePop = () => {
    setPop(null);
    requestAnimationFrame(() => {
      if (leaving.current) save();
      else titleRef.current?.focus();
      leaving.current = false;
    });
  };
  const openPop = (kind: NonNullable<typeof pop>['kind']) => (event: MouseEvent<HTMLElement>) => {
    const anchor = event.currentTarget;
    setPop((was) => (was?.kind === kind ? null : { kind, anchor }));
  };

  const dateMenu = (event: MouseEvent) =>
    actions.menu(event, [
      { label: t('day.today'), run: () => setDue(today) },
      { label: t('day.tomorrow'), run: () => setDue(addDays(today, 1)) },
      { label: t('tasks.nextWeek'), run: () => setDue(nextWeek(today)) },
      { label: t('tasks.pickDate'), run: () => datePicker.current?.showPicker() },
      ...(task.due ? [{ label: t('tasks.noDate'), run: () => setDue(null) }] : []),
    ]);
  const openLabels = (element: HTMLElement) => {
    labelAnchor.current = element;
    setLabeling(true);
  };
  // On a touch screen one button opens everything the row's buttons do. The date and priority
  // menus it leads to open where it was pressed.
  const moreMenu = (event: MouseEvent) => {
    const point = { clientX: event.clientX, clientY: event.clientY, preventDefault: () => undefined } as MouseEvent;
    // Where a touch screen shows only this button, the record is picked from here too, under it.
    const button = event.currentTarget as HTMLElement;
    actions.menu(event, [
      ...(canNest
        ? [
            {
              label: t('tasks.addSubtask'),
              run: () => {
                setOpen(true);
                setAdding(true);
              },
            },
          ]
        : []),
      { label: t('tasks.dateMenu'), run: () => dateMenu(point) },
      { label: t('tasks.priorityMenu'), run: () => priorityMenu(point) },
      { label: t('tasks.labelsMenu'), run: () => openLabels(button) },
      ...(team ? [{ label: t('tasks.assignMenu'), run: () => setAssigning(button) }] : []),
      { label: t('tasks.recordMenu'), run: () => setPicking(button) },
      { label: t('tasks.moveTo'), run: () => actions.moveTo(list, task.id) },
      ...remindItem,
      { label: t('tasks.activityMenu'), run: () => setActivity(true) },
      { label: t('tasks.delete'), run: () => actions.remove(list, task.id) },
    ]);
  };
  const priorityMenu = (event: MouseEvent) => actions.menu(event, priorityItems(task.priority, (priority) => actions.update(list, task.id, { priority })));

  // The note the task was made from: a link to it, or only its name once the note is gone.
  const noteName = task.note ? actions.noteTitle(task.note) : null;
  const from =
    task.note &&
    (noteName !== null ? (
      <button type="button" className="from" onClick={() => actions.openNote(task.note!)}>
        {t('tasks.from', { note: noteName })}
      </button>
    ) : (
      <span className="from gone">{t('tasks.from', { note: basename(task.note).replace(/\.md$/, '') })}</span>
    ));
  // The card the task was made from, by its key, or its reference once the card is gone.
  const cardKey = task.card ? actions.cardLabel(task.card) : null;
  const ref = task.card ? parseCardRef(task.card) : null;
  const fromCard =
    task.card &&
    (cardKey !== null && ref ? (
      <button type="button" className="from" onClick={() => actions.openCard(ref.board, ref.id)}>
        {t('tasks.fromCard', { card: cardKey })}
      </button>
    ) : (
      <span className="from gone">{t('tasks.fromCard', { card: '?' })}</span>
    ));
  // The record the task is about, by what it is called now; a click opens it.
  const about = task.record && (
    <button type="button" className="from rec" title={t('collection.openRecord')} onClick={() => actions.openRecord(task.record!.collection, task.record!.id)}>
      <Icon name="collection" />
      {actions.recordTitle(task.record)}
    </button>
  );
  const due = task.due && !(byDay && task.due >= today) ? task.due : null;
  const passed = usePassed(task.due, task.time, today);
  const length = task.duration ? lengthWords(task.duration) : null;
  // Under a day's heading with no times before the titles, the time is said with the rest.
  const loneTime = !due && !clock && task.time;
  const described = rowDescription(task.description);
  // While it is edited its files show in it; in its row they are counted.
  const clips = !editing && described.files > 0 && (
    <span className="clips" title={t('count.files', { count: described.files })}>
      <Icon name="clip" />
      {described.files}
    </span>
  );
  // Its labels after its day; a click on them opens their picker.
  const chips = labels.length > 0 && (
    <button type="button" className="lbls" title={t('tasks.labels')} onClick={(event) => openLabels(event.currentTarget)}>
      {labels.map((name) => (
        <LabelChip key={name} path={list} name={name} />
      ))}
    </button>
  );
  const meta = (due || loneTime || length || chips || progress.total > 0 || (flat && !grouped) || clips || task.assignee || from || fromCard || about) && (
    <div className="meta">
      {due && (
        <button type="button" className={passed ? 'due late' : dueClass(due, today)} title={t('tasks.changeDate')} onClick={dateMenu}>
          {dueLabel(due, today)}
          {task.time && ` ${clockText(task.time)}`}
        </button>
      )}
      {loneTime && <span className={passed ? 'late' : undefined}>{loneTime}</span>}
      {length && <span className="dur">{length}</span>}
      {chips}
      {progress.total > 0 &&
        (flat ? (
          <span>{t('tasks.progress', { done: progress.done, total: progress.total })}</span>
        ) : (
          <button type="button" aria-expanded={open} title={t(open ? 'tasks.hideSubtasks' : 'tasks.showSubtasks')} onClick={() => setOpen(!open)}>
            {open ? '▾' : '▸'} {t('tasks.progress', { done: progress.done, total: progress.total })}
          </button>
        ))}
      {flat && !grouped && <span>{listWhere(list)}</span>}
      {clips}
      {task.assignee && <AssigneeChip assignee={task.assignee} people={team?.people} />}
      {from}
      {fromCard}
      {about}
    </div>
  );
  // While it is edited the bar has its day, priority, labels, who and record: what stays under the
  // name and the description is how many subtasks are done and where it came from.
  const editMeta = (progress.total > 0 || from || fromCard) && (
    <div className="meta">
      {progress.total > 0 && (
        <button type="button" aria-expanded={open} title={t(open ? 'tasks.hideSubtasks' : 'tasks.showSubtasks')} onClick={() => setOpen(!open)}>
          {open ? '▾' : '▸'} {t('tasks.progress', { done: progress.done, total: progress.total })}
        </button>
      )}
      {from}
      {fromCard}
    </div>
  );
  const chipClass = (on: boolean, extra?: string | false) => ['chip', on && 'on', extra].filter(Boolean).join(' ');
  // Where it is, as the new task box says it: its list, and its section, its top task's for a subtask.
  const places = editing ? actions.places(list, task.id) : [];
  let top = task;
  for (let up = tasks.find((each) => each.id === top.parent); up; up = tasks.find((each) => each.id === top.parent)) top = up;
  const here = { list, section: top.section && places.some((each) => each.list === list && each.section === top.section) ? top.section : null };
  const bar = editing && (
    <div className="edit-bar">
      <button
        type="button"
        className={chipClass(!!(task.due || task.duration), !!task.due && task.due < today && 'late')}
        aria-haspopup="dialog"
        aria-expanded={pop?.kind === 'date'}
        onMouseDown={keepFocus}
        onClick={openPop('date')}
      >
        <Icon name="calendar" />
        <span>{whenWords(task, today) || t('tasks.date')}</span>
      </button>
      <button
        type="button"
        className={task.priority === 4 ? 'chip' : `chip on p${task.priority}`}
        aria-haspopup="menu"
        aria-expanded={pop?.kind === 'priority'}
        onMouseDown={keepFocus}
        onClick={openPop('priority')}
      >
        <Icon name="flag" />
        <span>{task.priority === 4 ? t('tasks.priority') : t('tasks.priorityShort', { n: task.priority })}</span>
      </button>
      <button
        type="button"
        className={labels.length > 0 ? 'chip lbc' : 'chip'}
        aria-haspopup="dialog"
        aria-expanded={pop?.kind === 'labels'}
        onMouseDown={keepFocus}
        onClick={openPop('labels')}
      >
        <Icon name="tag" />
        {labels.length > 0 ? labels.map((name) => (
              <span key={name} className="dn">
                <LabelDot path={list} name={name} />
                {name}
              </span>
            )) : <span>{t('tasks.labels')}</span>}
      </button>
      {team && (
        <button
          type="button"
          className={chipClass(!!task.assignee, !!task.assignee && 'who')}
          aria-haspopup="listbox"
          aria-expanded={pop?.kind === 'assignee'}
          onMouseDown={keepFocus}
          onClick={openPop('assignee')}
        >
          {task.assignee ? (
            <>
              <WhoOf who={task.assignee} people={team.people} />
              <span>
                <NameOf who={task.assignee} people={team.people} first />
              </span>
            </>
          ) : (
            <>
              <Icon name="person" />
              <span>{t('tasks.assignee')}</span>
            </>
          )}
        </button>
      )}
      <button
        type="button"
        className={chipClass(!!task.record)}
        aria-haspopup="listbox"
        aria-expanded={pop?.kind === 'record'}
        onMouseDown={keepFocus}
        onClick={openPop('record')}
      >
        <Icon name="collection" />
        <span>{task.record ? actions.recordTitle(task.record) : t('tasks.record')}</span>
      </button>
      <AttachButton className="chip ic" iconOnly onFiles={(files) => attacher.current?.(files)} />
      <button type="button" className="chip" aria-haspopup="listbox" aria-expanded={pop?.kind === 'place'} onMouseDown={keepFocus} onClick={openPop('place')}>
        <Icon name="tasks" />
        <span>{placeName(places, here.list, here.section)}</span>
      </button>
      {/* What the row's buttons do besides: a subtask, its menu, Delete; then Cancel. */}
      <span className="eb-end">
        {canNest && (
          <button
            type="button"
            className="chip ic"
            title={t('tasks.addSubtask')}
            aria-label={t('tasks.addSubtask')}
            onMouseDown={keepFocus}
            onClick={() => {
              save();
              setOpen(true);
              setAdding(true);
            }}
          >
            <Icon name="subtask" />
          </button>
        )}
        <button
          type="button"
          className="chip ic"
          title={t('tasks.more')}
          aria-label={t('tasks.more')}
          onMouseDown={keepFocus}
          onClick={(event) => actions.menu(event, [...remindItem, { label: t('tasks.activityMenu'), run: () => setActivity(true) }])}
        >
          ···
        </button>
        <button
          type="button"
          className="chip ic del"
          title={t('tasks.delete')}
          aria-label={t('tasks.delete')}
          onMouseDown={keepFocus}
          onClick={() => {
            cancel();
            actions.remove(list, task.id);
          }}
        >
          <Icon name="trash" />
        </button>
        <button type="button" className="ghost" onMouseDown={keepFocus} onClick={cancel}>
          {t('dialog.cancel')}
        </button>
      </span>
    </div>
  );
  const className = ['task', task.done && 'done', editing && 'editing', picks?.get(task.id) === false && 'kin'].filter(Boolean).join(' ');
  // A day's times stand in a column of their own before the titles (design/day-planning.md 2.3).
  const bodyClass = clock ? 'task-body timed' : 'task-body';
  const tm = clock && <span className={passed ? 'tm past' : 'tm'}>{task.time && clockText(task.time)}</span>;

  return (
    <>
      <div
        ref={rowRef}
        className={className}
        data-row="task"
        data-id={task.id}
        data-depth={depthOf(tasks, task.id)}
        // A click on the open task's own ground keeps the focus in it, so it does not close.
        tabIndex={editing ? -1 : undefined}
        onPointerDown={drag && !editing ? (event) => !pressOnField(event) && drag.hold(event, { task }) : undefined}
        onContextMenu={
          editing
            ? undefined
            : (event) =>
                right?.task(
                  event,
                  list,
                  task,
                  canNest
                    ? () => {
                        setOpen(true);
                        setAdding(true);
                      }
                    : undefined,
                )
        }
        // Leaving the editor, by a click elsewhere or by Tab, saves it; not the window losing the
        // focus, as to the file window Attach opens, nor a picker of its bar or a menu taking it, as
        // an image's right-click menu in the description.
        onBlur={
          editing
            ? (event) =>
                !pop &&
                document.hasFocus() &&
                !event.currentTarget.contains(event.relatedTarget as Node | null) &&
                !(event.relatedTarget instanceof Element && event.relatedTarget.closest('.menu')) &&
                save()
            : undefined
        }
      >
        {drag && !editing && <Grip title={t('tasks.drag')} onGrab={(event) => drag.grab(event, { task })} onRelease={drag.release} />}
        <button
          type="button"
          className={`cb p${task.priority}`}
          role="checkbox"
          aria-checked={task.done}
          aria-label={t(task.done ? 'tasks.reopen' : 'tasks.complete', { name: task.title })}
          onClick={() => actions.setDone(list, task.id, !task.done)}
        />
        {editing ? (
          <>
            <div className={bodyClass}>
              {tm}
              <TitleField
                ref={titleRef}
                className="tt-edit"
                aria-label={t('tasks.title')}
                autoFocus
                value={editing.title}
                onChange={(title) => setEditing({ ...editing, title })}
                onSelect={at.track}
                onKeyDown={(event) => {
                  if (at.keyDown(event)) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    save();
                  } else if (event.key === 'Escape') cancel();
                }}
              />
              {at.list}
              <DescriptionField
                home={list}
                value={editing.description}
                hint={t('tasks.description')}
                host={actions.description}
                onChange={(description) => setEditing((now) => now && { ...now, description })}
                onEscape={cancel}
                onEnter={save}
                attacher={attacher}
              />
              {editMeta}
            </div>
            {bar}
          </>
        ) : (
          <div className={bodyClass}>
            {tm}
            <button type="button" className="tt" onClick={startEditing}>
              {task.title}
              {task.recurrence && <RepeatMark rule={task.recurrence} />}
            </button>
            {described.text && (
              <div className="desc" onClick={startEditing}>
                {described.text}
              </div>
            )}
            {meta}
          </div>
        )}
        {/* Where the actions show on hover: in a list's All, the section it is in. */}
        {section && !editing && <span className="task-where">{section}</span>}
        <div className="task-actions">
          {canNest && (
            <IconButton
              icon="subtask"
              title={t('tasks.addSubtask')}
              onClick={() => {
                setOpen(true);
                setAdding(true);
              }}
            />
          )}
          <IconButton icon="calendar" title={t('tasks.date')} onClick={dateMenu} />
          <IconButton icon="flag" title={t('tasks.priority')} onClick={priorityMenu} />
          <IconButton icon="tag" title={t('tasks.labels')} onClick={(event) => openLabels(event.currentTarget as HTMLElement)} />
          {team && <IconButton icon="person" title={t('tasks.assignee')} onClick={(event) => setAssigning(assigning ? null : (event.currentTarget as HTMLElement))} />}
          <IconButton icon="collection" title={t('tasks.record')} onClick={(event) => setPicking(picking ? null : (event.currentTarget as HTMLElement))} />
          <IconButton icon="move" title={t('tasks.moveTo')} onClick={() => actions.moveTo(list, task.id)} />
          <button type="button" className="task-more" title={t('tasks.more')} aria-label={t('tasks.more')} onClick={moreMenu}>
            ···
          </button>
          <IconButton icon="trash" title={t('tasks.delete')} onClick={() => actions.remove(list, task.id)} />
          <input
            ref={datePicker}
            className="date-picker"
            type="date"
            aria-label={t('tasks.dueDate')}
            tabIndex={-1}
            value={task.due ?? ''}
            onChange={(event) => setDue(event.target.value || null)}
          />
        </div>
      </div>
      {picking && (
        <RecordPicker
          anchor={picking}
          current={task.record ?? null}
          choices={actions.recordChoices()}
          onPick={(record) => {
            setPicking(null);
            actions.update(list, task.id, { record });
          }}
          onClose={() => setPicking(null)}
        />
      )}
      {assigning && team && (
        <PersonPicker
          anchor={assigning}
          team={team}
          current={task.assignee ?? null}
          onPick={(assignee) => {
            setAssigning(null);
            actions.update(list, task.id, { assignee });
          }}
          onClose={() => setAssigning(null)}
        />
      )}
      {labeling && <LabelPop anchor={labelAnchor} path={list} picked={labels} onChange={setLabels} onClose={() => setLabeling(false)} />}
      {pop?.kind === 'date' && (
        <DatePop
          anchor={pop.anchor}
          current={task.due}
          today={today}
          time={task.time}
          duration={task.duration}
          onTime={(due, time, duration) => actions.update(list, task.id, { due, time, duration })}
          repeat={task.recurrence}
          onRepeat={(recurrence) => actions.update(list, task.id, { recurrence })}
          onPick={(day) => {
            setDue(day);
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'priority' && (
        <ContextMenu
          at={{ x: pop.anchor.getBoundingClientRect().left, y: pop.anchor.getBoundingClientRect().bottom + 4 }}
          items={priorityItems(task.priority, (priority) => actions.update(list, task.id, { priority }))}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'labels' && <LabelPop anchor={popAnchor} path={list} picked={labels} onChange={setLabels} onClose={closePop} />}
      {pop?.kind === 'assignee' && team && (
        <PersonPicker
          anchor={pop.anchor}
          team={team}
          current={task.assignee ?? null}
          onPick={(assignee) => {
            actions.update(list, task.id, { assignee });
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'place' && (
        <PlacePop
          anchor={pop.anchor}
          places={places}
          current={here}
          onPick={(chosen) => {
            // Its own place, for a task at the top level, is where it is already.
            if (chosen.list === here.list && chosen.section === here.section && task.parent === null) return closePop();
            save();
            actions.moveToPlace(list, task.id, chosen.list, chosen.section);
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === 'record' && (
        <RecordPicker
          anchor={pop.anchor}
          current={task.record ?? null}
          choices={actions.recordChoices()}
          align="left"
          onPick={(record) => {
            actions.update(list, task.id, { record });
            closePop();
          }}
          onClose={closePop}
        />
      )}
      {activity && <TaskActivity task={task} team={team} today={today} onClose={() => setActivity(false)} />}
      {(children.length > 0 || adding) && open && (
        <div className="subs">
          {children.map((child) => (
            <TaskItem key={child.id} list={list} task={child} tasks={tasks} today={today} showDone={showDone} actions={actions} drag={drag} picks={picks} />
          ))}
          {adding && (
            <Composer
              keep={`${list}\u0000sub\u0000${task.id}`}
              placeholder={t('tasks.subtaskName')}
              labelsAt={list}
              onAdd={(title, picked) => actions.add(list, { title, parent: task.id, ...(picked.length > 0 && { labels: picked }) })}
              onClose={() => setAdding(false)}
            />
          )}
        </div>
      )}
    </>
  );
}

/** The header and list frame the task views share, with the add row at the end of the list. */
export function TaskPage({ title, lead, detail, sub, extra, bar, onAdd, onAddClick, onGround, footer, bare, adding, children }: {
  title: string;
  /** Before the title: a label's dot. */
  lead?: ReactNode;
  detail?: string;
  /** A detail a phone shows too, under the title: a label's space. */
  sub?: string;
  /** More in the header, after the detail. */
  extra?: ReactNode;
  /** Under the header: what the view is filtered by. */
  bar?: ReactNode;
  /** Without it the view cannot add tasks. */
  onAdd?: (title: string) => void;
  /** Instead of `onAdd`: the header's Add task button only says it was pressed; the view adds the row itself. */
  onAddClick?: () => void;
  /** A right click on the page's ground, on a computer. */
  onGround?: (event: MouseEvent) => void;
  /** Shown under the add row. */
  footer?: ReactNode;
  /** Without the header: a phone's page has its own title, and its + adds. */
  bare?: boolean;
  /** Counts the times something outside asked for the add row, a phone's + button. */
  adding?: number;
  children: ReactNode;
}) {
  const [composing, setComposing] = useState(false);
  useEffect(() => {
    if (adding) setComposing(true);
  }, [adding]);
  if (isPhone()) {
    return (
      <section className="tasks mb-tasks">
        {!bare && (
          <header className="mb-head">
            <h1>
              {lead}
              {title}
            </h1>
            {sub && <small>{sub}</small>}
            {extra && <div className="mb-chips">{extra}</div>}
          </header>
        )}
        {bar}
        <div className="tl">
          {children}
          {footer}
        </div>
      </section>
    );
  }
  return (
    <section className="tasks" onContextMenu={onGround}>
      {!bare && (
        <header className="th">
          <b>
            {lead}
            {title}
          </b>
          {(detail ?? sub) && <span>{detail ?? sub}</span>}
          {extra}
          {(onAdd || onAddClick) && (
            <button type="button" className="add" onClick={onAddClick ?? (() => setComposing(true))}>
              {t('tasks.add')}
            </button>
          )}
        </header>
      )}
      {bar}
      <div className="tl">
        {children}
        {onAdd &&
          (composing ? (
            <Composer placeholder={t('tasks.name')} onAdd={onAdd} onClose={() => setComposing(false)} />
          ) : (
            <button type="button" className="qa" onClick={() => setComposing(true)}>
              {t('tasks.addRow')}
            </button>
          ))}
        {footer}
      </div>
    </section>
  );
}

const DRAG_TYPE = 'application/x-scrawl-task';
/** How far a subtask sits to the right of its parent; dragging that far right or left changes the level. */
const INDENT = 28;

/** A task or a section being dragged by its grip. */
interface Dragging {
  kind: 'task' | 'section';
  id: string;
  /** A task's level where it was picked up. */
  depth: number;
  /** How many levels of subtasks go with it. */
  height: number;
  startX: number;
  /** Its own rows, which are no place to drop it. */
  lifted: HTMLElement[];
}

/** Where a drag would land: the line among the rows that shows it, or a section of the rail. */
interface Drop {
  line?: { top: number; left: number };
  /** For a task: the place among the rows. */
  place?: TaskPlace;
  /** For a task let go on a section of the rail: its id, null for no section. */
  to?: string | null;
  /** For a section: the one it would follow, null for the top. */
  after?: string | null;
  /** For a section: the line between two of the rail's, from the rail's top. */
  railLine?: number;
}

const sameDrop = (a: Drop | null, b: Drop) =>
  a !== null &&
  a.line?.top === b.line?.top &&
  a.line?.left === b.line?.left &&
  a.to === b.to &&
  a.after === b.after &&
  a.railLine === b.railLine &&
  a.place?.parent === b.place?.parent &&
  a.place?.section === b.place?.section &&
  a.place?.after === b.place?.after;

function subtaskLevels(tasks: Task[], id: string): number {
  const children = tasks.filter((t) => t.parent === id);
  return children.length === 0 ? 0 : 1 + Math.max(...children.map((child) => subtaskLevels(tasks, child.id)));
}

/** The picture that follows the pointer: the task's checkbox and title, or the section's name. */
function dragImage(event: DragEvent<HTMLElement>, label: string, checkbox?: string) {
  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  if (checkbox) ghost.append(Object.assign(document.createElement('span'), { className: `cb ${checkbox}` }));
  ghost.append(label);
  document.body.append(ghost);
  event.dataTransfer.setDragImage(ghost, 14, 16);
  requestAnimationFrame(() => ghost.remove());
}

/** The task rows a drag can land between, in order, not its own. */
function dropRows(container: HTMLElement, d: Dragging): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('[data-row]')].filter(
    (row) => !d.lifted.some((lifted) => lifted === row || lifted.contains(row)),
  );
}

const depthOfRow = (row: HTMLElement) => Number(row.dataset.depth ?? 0);

/** Where the rows start inside the drop area, which reaches into the list's margin. */
const margin = (container: HTMLElement) => parseFloat(getComputedStyle(container).paddingLeft) || 0;

/**
 * Where a dragged task would land among `rows`, at the top level in `section`. The pointer's height
 * picks the gap between two rows; how far it moved right or left since the task was picked up picks
 * the level, from the top level up to one below the task above.
 */
function taskDrop(container: HTMLElement, rows: HTMLElement[], d: Dragging, event: { clientX: number; clientY: number }, section: string | null): Drop {
  const box = container.getBoundingClientRect();
  let index = rows.findIndex((row) => {
    const r = row.getBoundingClientRect();
    return event.clientY < r.top + r.height / 2;
  });
  if (index < 0) index = rows.length;
  const above = rows.slice(0, index);
  const prev = above[above.length - 1];
  const next = rows[index];
  const max = prev ? Math.min(depthOfRow(prev) + 1, MAX_DEPTH - d.height) : 0;
  const min = Math.min(next ? depthOfRow(next) : 0, max);
  const level = Math.max(min, Math.min(max, d.depth + Math.round(onPage(event.clientX - d.startX) / INDENT)));

  // Walking up from the gap: the first row at the level is the task it follows, the first one
  // above the level is its parent.
  let parent: string | null = null;
  let after: string | null = null;
  for (let i = above.length - 1; i >= 0; i--) {
    const row = above[i]!;
    const depth = depthOfRow(row);
    if (depth === level && after === null) after = row.dataset.id!;
    if (depth < level) {
      parent = row.dataset.id!;
      break;
    }
  }
  // Before a task the line is at its top; after the last one, right under it.
  const edge = next ? next.getBoundingClientRect().top : (prev?.getBoundingClientRect().bottom ?? box.top);
  return { line: { top: onPage(edge - box.top), left: margin(container) + level * INDENT }, place: { parent, section: level === 0 ? section : null, after } };
}

/**
 * Where a section dragged in the rail would land: before the one under the pointer's half, or at
 * the end; across, when a narrow list has the rail as a row.
 */
function railSectionDrop(rail: HTMLElement, d: Dragging, event: { clientX: number; clientY: number }): Drop {
  const items = [...rail.querySelectorAll<HTMLElement>('[data-rail-section]')].filter((item) => !d.lifted.includes(item));
  const across = getComputedStyle(rail).flexDirection === 'row';
  let index = items.findIndex((item) => {
    const r = item.getBoundingClientRect();
    return across ? event.clientX < r.left + r.width / 2 : event.clientY < r.top + r.height / 2;
  });
  if (index < 0) index = items.length;
  const last = items[items.length - 1];
  const railLine = index < items.length ? items[index]!.offsetTop : last ? last.offsetTop + last.offsetHeight : 0;
  return { after: index > 0 ? items[index - 1]!.dataset.railSection! : null, railLine };
}

/** The row a new section's name is typed into. */
function SectionComposer({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const done = () => {
    if (name.trim()) onAdd(name);
    onClose();
  };
  return (
    <div className="sec fold composing">
      <span className="chev" aria-hidden="true">
        ▾
      </span>
      <input
        className="sec-edit"
        aria-label={t('sections.name')}
        placeholder={t('sections.name')}
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={done}
        onKeyDown={(event) => {
          if (event.key === 'Enter') done();
          else if (event.key === 'Escape') onClose();
        }}
      />
      <div className="edit-foot">
        <button type="button" className="ghost" onMouseDown={keepTyping} onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!name.trim()} onMouseDown={keepTyping} onClick={done}>
          {t('sections.add')}
        </button>
      </div>
    </div>
  );
}

/** The part of a list with sections that shows: a section's id, null for the tasks in none, undefined for All. */
type Picked = string | null | undefined;

/** How many top-level tasks of a list are open: in all, in no section, and in each section by its id. */
interface OpenCounts {
  all: number;
  none: number;
  by: Map<string, number>;
}

/** A section's name typed in the rail: Enter or leaving it keeps it, Esc drops it. */
function RailField({ initial, onDone, onCancel }: { initial: string; onDone: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial);
  const finished = useRef(false);
  const finish = (keep: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (keep && name.trim() && name.trim() !== initial) onDone(name.trim());
    else onCancel();
  };
  return (
    <input
      className="rl-edit"
      aria-label={t('sections.name')}
      placeholder={t('sections.name')}
      autoFocus
      value={name}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') finish(true);
        else if (event.key === 'Escape') finish(false);
      }}
    />
  );
}

/** A section's menu: Rename, then Delete in red. */
function sectionMenu(list: string, section: Section, actions: TaskActions, rename: () => void): [MenuItem[], MenuHead] {
  return [
    [
      { label: t('menu.rename'), icon: 'pen', run: rename },
      { label: t('sections.delete'), icon: 'trash', danger: true, run: () => actions.removeSection(list, section) },
    ],
    { icon: 'tasks', title: section.name, sub: t('phone.sectionIn', { list: listLabel(list) }) },
  ];
}

/**
 * The sections of a list with any, in a rail beside its tasks: All, the tasks in no section while
 * there are any, each section with how many of its tasks are open, and Add section. A click shows
 * one; a task dragged onto one goes into it; a section is dragged to another place among them.
 */
function SectionRail({ list, sections, open, picked, carrying, drop, drag, actions, railRef, onPick }: {
  list: string;
  sections: Section[];
  open: OpenCounts;
  picked: Picked;
  /** A task is being carried: no section shows then, to drop it there. */
  carrying: boolean;
  drop: Drop | null;
  drag: DragHandlers;
  actions: TaskActions;
  railRef: Ref<HTMLElement>;
  onPick: (picked: Picked) => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const dropOn = (pick: Picked) => drop?.to !== undefined && drop.to === pick;
  const row = (key: string, label: string, count: number, pick: Picked) => (
    <button key={key} type="button" className={dropOn(pick) ? 'rl drop-on' : 'rl'} data-rail={key} aria-current={picked === pick} onClick={() => onPick(pick)}>
      <span className="nm">{label}</span>
      {count > 0 && <small>{count}</small>}
    </button>
  );
  return (
    <nav ref={railRef} className="sec-rail" aria-label={t('sections.title')}>
      {row('all', t('sections.all'), open.all, undefined)}
      <div className="sep" />
      {(open.none > 0 || picked === null || carrying) && row('none', t('sections.none'), open.none, null)}
      {sections.map((section) => {
        if (renaming === section.id) {
          return (
            <RailField
              key={section.id}
              initial={section.name}
              onDone={(name) => {
                actions.renameSection(list, section.id, name);
                setRenaming(null);
              }}
              onCancel={() => setRenaming(null)}
            />
          );
        }
        const count = open.by.get(section.id) ?? 0;
        const menu = (event: MouseEvent) => actions.menu(event, ...sectionMenu(list, section, actions, () => setRenaming(section.id)));
        return (
          <div
            key={section.id}
            className={['rl-row', dropOn(section.id) && 'drop-on'].filter(Boolean).join(' ')}
            data-rail={section.id}
            data-rail-section={section.id}
            draggable
            onDragStart={(event) => drag.grab(event, { section })}
            onDragEnd={drag.release}
            onContextMenu={menu}
          >
            <button type="button" className="rl" aria-current={picked === section.id} onClick={() => onPick(section.id)}>
              <span className="nm">{section.name}</span>
              {count > 0 && <small>{count}</small>}
            </button>
            <button type="button" className="more" title={t('sections.menu')} aria-label={t('sections.menu')} onClick={menu}>
              ···
            </button>
          </div>
        );
      })}
      {adding ? (
        <RailField
          initial=""
          onDone={(name) => {
            actions.addSection(list, name);
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="rl add" onClick={() => setAdding(true)}>
          {t('sections.addRow')}
        </button>
      )}
      {drop?.railLine !== undefined && <div className="drop-line" style={{ top: drop.railLine, left: 6 }} />}
    </nav>
  );
}

/** A section as a chip over a phone's list; held, its menu opens. The one picked scrolls into sight. */
function SectionChip({ label, count, on, onPick, onHold }: { label: string; count: number; on: boolean; onPick: () => void; onHold?: () => void }) {
  const chip = useRef<HTMLButtonElement>(null);
  const hold = useHold(onHold && (() => onHold()));
  useEffect(() => {
    if (on) chip.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [on]);
  return (
    <button ref={chip} type="button" role="tab" aria-selected={on} className={on ? 'on' : undefined} onClick={onPick} {...hold}>
      {label}
      {count > 0 && <small>{count}</small>}
    </button>
  );
}

/** The sections of a list with any, over its tasks on a phone: All, no section while it has tasks, then each section. */
function SectionChips({ list, sections, open, picked, actions, onPick }: {
  list: string;
  sections: Section[];
  open: OpenCounts;
  picked: Picked;
  actions: TaskActions;
  onPick: (picked: Picked) => void;
}) {
  return (
    <div className="mb-secchips" role="tablist" aria-label={t('sections.title')}>
      <SectionChip label={t('sections.all')} count={open.all} on={picked === undefined} onPick={() => onPick(undefined)} />
      {(open.none > 0 || picked === null) && <SectionChip label={t('sections.none')} count={open.none} on={picked === null} onPick={() => onPick(null)} />}
      {sections.map((section) => (
        <SectionChip
          key={section.id}
          label={section.name}
          count={open.by.get(section.id) ?? 0}
          on={picked === section.id}
          onPick={() => onPick(section.id)}
          onHold={() => actions.menu(NO_POINTER, ...sectionMenu(list, section, actions, () => actions.nameSection?.(list, section)))}
        />
      ))}
    </div>
  );
}

/** How a list's add rows add a task, and what it starts with while the list is filtered. */
interface Adding {
  start?: TaskStart;
  add: (input: NewTask) => void;
  /** The add box, as Todoist's: in this list and `section`, with what a filtered list starts with. */
  box: (section: string | null, key: string | number, onClose: () => void) => ReactNode;
}

/**
 * What a task added to a filtered list starts with, so that it shows there: the labels picked,
 * the priority and whom it is given to when one alone is, and today when it is asked for.
 */
export function filteredStart(choices: PlaceChoices, today: string, team: SpacePeople | null): TaskStart {
  const [only] = choices.assignees?.length === 1 ? choices.assignees : [];
  const id = only === GIVEN.me ? team?.me : only === GIVEN.others || only === GIVEN.nobody ? undefined : only;
  const person = id ? team?.people.find((each) => each.id === id) : undefined;
  return {
    ...(choices.labels?.length && { labels: choices.labels }),
    ...(choices.priorities.length === 1 && { priority: choices.priorities[0] }),
    ...(choices.due === 'today' && { due: today }),
    ...(person && { assignee: { id: person.id, ...(person.name && { name: person.name }) } }),
  };
}

/** A task as it would be once added, to ask whether a filter shows it. */
export const asAdded = (input: NewTask): Task => ({
  id: '',
  title: input.title,
  done: false,
  priority: input.priority ?? 4,
  due: input.due ?? null,
  parent: input.parent ?? null,
  order: 0,
  created: '',
  updated: '',
  completed: null,
  ...(input.description && { description: input.description }),
  ...(input.labels && { labels: input.labels }),
  ...(input.assignee && { assignee: input.assignee }),
});

/**
 * One task list, with the folder it is in beside its name. With sections, they are a rail beside
 * the tasks on a computer and chips over them on a phone: All shows every task, those in no section
 * first and then section by section, each with its section's name; a section picked shows its own,
 * and a task added there goes in it. The device keeps the one picked. Search and Filter in the
 * header narrow it where it is (design/filters.md 2): a task shows when it matches or a subtask
 * under it does.
 */
export function TaskList({ list, tasks, sections, today, actions, places, reveal = null, look, onLook, onStatus }: {
  list: string;
  tasks: Task[];
  sections: Section[];
  today: string;
  actions: TaskActions;
  /** Every list and section a task can go in, for the add box's place. */
  places?: TaskPlaceChoice[];
  /** A task found by the search window: shown, done or in another section as it may be, brought into sight and marked for a moment. `at` tells one ask from the next. */
  reveal?: { id: string; at: number } | null;
  /** How the list is looked at: what it is filtered by, the text searched for and the section picked; the device keeps the first and the last. */
  look?: ListLook;
  onLook?: (look: ListLook) => void;
  /** What the status bar says while the list is filtered; null when it is not. */
  onStatus?: (status: string[] | null) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const phone = isPhone();
  // What the list is filtered by, with the text searched for: the device's look, which a phone's sheet changes too.
  const asked = look?.filter ?? NO_CHOICES;
  const team = actions.people?.(list) ?? null;
  const place: FilterPlace = { path: list, team };
  const choose = (next: PlaceChoices) => onLook?.({ filter: next });
  const filter = useFilter(place, asked, choose);
  // A done task matches only while what is done shows, so that a task is not kept for a subtask that is hidden.
  const picks = asksAnything(asked) ? taskPicks(tasks, (task) => (showDone || !task.done) && taskMatches(asked, task, today, team?.me)) : null;
  const clear = () => choose(NO_CHOICES);

  // The section shown: All until one is picked, and All again once the one picked is gone.
  const known = new Set(sections.map((section) => section.id));
  const wanted = look?.section;
  const picked: Picked = sections.length === 0 || wanted === undefined ? undefined : wanted === null || known.has(wanted) ? wanted : undefined;
  const pick = (next: Picked) => onLook?.({ section: next });
  const byId = new Map(tasks.map((task) => [task.id, task]));
  /** The section a task is in, its top task's; null for none. */
  const sectionOf = (id: string): string | null => {
    let task = byId.get(id);
    while (task?.parent) task = byId.get(task.parent);
    return task?.section && known.has(task.section) ? task.section : null;
  };
  const inView = (task: Task) => picked === undefined || sectionOf(task.id) === picked;

  const adding: Adding = {
    start: picks ? filteredStart(asked, today, team) : undefined,
    add: (input) => {
      actions.add(list, input);
      if (picks && !taskMatches(asked, asAdded(input), today, team?.me)) actions.notify?.(t('filter.hidden', { list: listName(list) }), { label: t('filter.clearFilter'), run: clear });
    },
    box: (section, key, onClose) => {
      const start = adding.start;
      return (
        <TaskComposer
          key={key}
          // Kept by its place: opened there again, what was typed is back.
          keep={`${list}\u0000${key}`}
          start={{ due: start?.due ?? null, list, section, priority: start?.priority, labels: start?.labels, assignee: start?.assignee }}
          today={today}
          places={places ?? []}
          recordChoices={actions.recordChoices}
          recordName={actions.recordTitle}
          menu={actions.menu}
          description={actions.description}
          onAdd={(target, task) => {
            if (target === list) return adding.add(task);
            // Sent to another list with # or its place: said, with Show (design/day-planning.md 6).
            const id = actions.add(target, task);
            const show = actions.show;
            actions.notify?.(t('phone.addedTo', { name: task.title.trim(), place: listLabel(target) }), show && { label: t('tasks.show'), run: () => show(target, id) });
          }}
          onClose={onClose}
        />
      );
    },
  };
  // The status bar says how many of the open tasks show.
  const unfinished = tasks.filter((task) => !task.done);
  const status = picks ? [t('filter.shownOf', { shown: unfinished.filter((task) => picks.get(task.id)).length, all: t('count.tasks', { count: unfinished.length }) })] : null;
  const statusKey = status?.join('\u0000') ?? '';
  useEffect(() => onStatus?.(status), [statusKey]);
  useEffect(() => () => onStatus?.(null), []);
  const [composing, setComposing] = useKept(`open\u0000${list}\u0000end`, false);
  // The first section's name, from the header's Add section; after it the rail adds them.
  const [addingSection, setAddingSection] = useState(false);
  const whole: List = { sections, tasks };
  const shown = (task: Task) => (showDone || !task.done) && (!picks || picks.has(task.id));
  const rows = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const task = tasks.find((each) => each.id === reveal.id);
    if (!task) return;
    if (task.done) setShowDone(true);
    // A task the filter hides is found all the same: the filter goes.
    if (picks && !picks.has(task.id)) clear();
    // One in another section than the one picked shows in All.
    if (!inView(task)) pick(undefined);
    let row: Element | null = null;
    const timer = window.setTimeout(() => {
      row = rows.current?.querySelector(`[data-row="task"][data-id="${CSS.escape(reveal.id)}"]`) ?? null;
      row?.scrollIntoView({ block: 'center' });
      row?.classList.add('found');
    }, 50);
    const unmark = window.setTimeout(() => row?.classList.remove('found'), 1850);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(unmark);
      row?.classList.remove('found');
    };
    // Each ask once; the list is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal?.at]);
  const dragging = useRef<Dragging | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // The same, for a finger letting go, which comes before the state is drawn.
  const dropping = useRef<Drop | null>(null);
  // A task is being carried: the rail shows no section, to drop it there.
  const [carrying, setCarrying] = useState(false);

  const release = () => {
    dragging.current = null;
    dropping.current = null;
    setDrop(null);
    setCarrying(false);
    for (const lifted of [...(rows.current?.querySelectorAll('.lifted') ?? []), ...(rail.current?.querySelectorAll('.lifted') ?? [])]) lifted.classList.remove('lifted');
  };
  /** Picks up a task from an element of its row, or a section from the rail, the pointer or the finger at `x`. */
  const pickUp = (handle: HTMLElement, x: number, what: { task: Task } | { section: Section }) => {
    if ('task' in what) {
      const { task } = what;
      // The row and the subtasks under it are lifted; none of them is a place to drop it.
      const row = handle.closest<HTMLElement>('[data-row]')!;
      const subs = row.nextElementSibling?.classList.contains('subs') ? (row.nextElementSibling as HTMLElement) : null;
      const lifted = [row, ...(subs ? [subs] : [])];
      dragging.current = { kind: 'task', id: task.id, depth: depthOf(tasks, task.id), height: subtaskLevels(tasks, task.id), startX: x, lifted };
      setCarrying(true);
    } else {
      const item = handle.closest<HTMLElement>('[data-rail]')!;
      dragging.current = { kind: 'section', id: what.section.id, depth: 0, height: 0, startX: x, lifted: [item] };
    }
  };
  const lift = () => {
    for (const element of dragging.current?.lifted ?? []) element.classList.add('lifted');
  };
  /** Where it would land, the pointer or the finger here: a section of the rail, or a gap among the rows. */
  const over = (point: { clientX: number; clientY: number }) => {
    const d = dragging.current;
    if (!d) return;
    let next: Drop = {};
    if (d.kind === 'section') {
      if (rail.current) next = railSectionDrop(rail.current, d, point);
    } else {
      const onRail = document.elementFromPoint(point.clientX, point.clientY)?.closest<HTMLElement>('[data-rail]');
      if (onRail) {
        if (onRail.dataset.rail !== 'all') next = { to: onRail.dataset.rail === 'none' ? null : onRail.dataset.rail! };
      } else if (rows.current) {
        // In All a task keeps to its own section's tasks; to another section it goes by the rail.
        const own = picked === undefined ? sectionOf(d.id) : picked;
        const among = dropRows(rows.current, d).filter((row) => picked !== undefined || sectionOf(row.dataset.id!) === own);
        next = taskDrop(rows.current, among, d, point, own);
      }
    }
    dropping.current = next;
    setDrop((current) => (sameDrop(current, next) ? current : next));
  };
  const land = () => {
    const d = dragging.current;
    const at = dropping.current;
    if (d && at) {
      if (d.kind === 'task' && at.to !== undefined) {
        if (at.to !== sectionOf(d.id)) actions.moveTask(list, d.id, { parent: null, section: at.to, after: sectionTasks(whole, at.to).filter((task) => task.id !== d.id).pop()?.id ?? null });
      } else if (d.kind === 'task' && at.place) actions.moveTask(list, d.id, at.place);
      if (d.kind === 'section' && at.after !== undefined) actions.moveSection(list, d.id, at.after);
    }
    release();
  };
  const drag: DragHandlers = {
    grab(event, what) {
      pickUp(event.currentTarget, event.clientX, what);
      if ('task' in what) dragImage(event, what.task.title, `p${what.task.priority}`);
      else dragImage(event, what.section.name);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(DRAG_TYPE, dragging.current!.id);
      // Lifted after the browser has taken its picture of the row.
      requestAnimationFrame(lift);
    },
    release,
    hold(event, what, still) {
      const row = event.currentTarget;
      holdToDrag(event, {
        element: row,
        onLift: (x, y) => {
          pickUp(row, x, what);
          lift();
          over({ clientX: x, clientY: y });
        },
        onMove: (x, y) => over({ clientX: x, clientY: y }),
        onDrop: land,
        onCancel: release,
        onStill: still
          ? () => {
              release();
              still();
            }
          : undefined,
      });
    },
  };

  const dropHandlers = {
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      over(event);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      if (!dragging.current || !dropping.current) return;
      event.preventDefault();
      land();
    },
    onDragLeave: (event: DragEvent<HTMLDivElement>) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDrop(null),
  };

  const item = (task: Task, section?: string) => (
    <TaskItem key={task.id} list={list} task={task} tasks={tasks} today={today} showDone={showDone} actions={actions} drag={drag} picks={picks} section={section} />
  );
  // In All, the tasks in no section and then each section's, each named; else the section picked.
  const groups: { id: string | null; name?: string }[] = picked === undefined ? [{ id: null }, ...sections.map((section) => ({ id: section.id, name: section.name }))] : [{ id: picked }];
  const top = groups.flatMap((group) => sectionTasks(whole, group.id).filter(shown).map((task) => item(task, picked === undefined ? group.name : undefined)));
  const open: OpenCounts = { all: 0, none: 0, by: new Map() };
  for (const task of childrenOf(tasks, null)) {
    if (task.done) continue;
    const section = sectionOf(task.id);
    open.all++;
    if (section === null) open.none++;
    else open.by.set(section, (open.by.get(section) ?? 0) + 1);
  }
  const completed = tasks.filter((task) => task.done && inView(task)).length;
  const nothing = !tasks.some((task) => shown(task) && inView(task));
  const railed = !phone && sections.length > 0;
  const right = useRightClick();
  /** The list's ground, under its tasks. */
  const ground = useGround(() => [
    { label: t('tasks.add'), icon: 'plus', run: () => setComposing(true) },
    { label: t('sections.add'), icon: 'list', run: () => setAddingSection(true) },
    { label: t('menu.filter'), icon: 'filter', apart: true, run: filter.openAll },
    ...(completed > 0 ? [{ label: t(showDone ? 'tasks.hideCompleted' : 'tasks.showCompleted', { count: completed }), icon: 'check' as const, run: () => setShowDone(!showDone) }] : []),
    ...(right?.own(list) ?? []),
  ]);
  const showCompleted = completed > 0 && (
    <button type="button" className="qa" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
      {t(showDone ? 'tasks.hideCompleted' : 'tasks.showCompleted', { count: completed })}
    </button>
  );
  const rowsEl = (
    <div ref={rows} className="rows" {...(railed ? {} : dropHandlers)}>
      {!phone && nothing && picks && (
        <p className="task-empty fx-empty">
          {t('filter.nothingHere')}
          <button type="button" onClick={clear}>
            {t('filter.clearFilter')}
          </button>
        </p>
      )}
      {top}
      {!phone && nothing && !picks && picked !== undefined && !composing && <p className="task-empty">{t('sections.empty')}</p>}
      {!phone &&
        (composing ? (
          adding.box(picked ?? null, `end-${picked === undefined ? 'all' : (picked ?? 'none')}`, () => setComposing(false))
        ) : (
          <button type="button" className="qa" onClick={() => setComposing(true)}>
            {t('tasks.addRow')}
          </button>
        ))}
      {drop?.line && <div className="drop-line" style={{ top: drop.line.top, left: drop.line.left }} />}
    </div>
  );
  return (
    <TaskPage
      title={listName(list)}
      detail={folderLabel(dirname(list))}
      extra={
        !phone && (
          <>
            <SearchBox value={asked.text} onChange={(text) => choose({ ...asked, text })} />
            {filter.button}
            {/* The first section; once there are sections, the rail adds them. */}
            {sections.length === 0 && (
              <button type="button" className="ghost" onClick={() => setAddingSection(true)}>
                {t('sections.add')}
              </button>
            )}
          </>
        )
      }
      bar={
        phone ? (
          <>
            {sections.length > 0 && <SectionChips list={list} sections={sections} open={open} picked={picked} actions={actions} onPick={pick} />}
            <PhoneFilterChips place={place} choices={asked} onChange={choose} onOpen={(step) => actions.pickFilter?.(list, step)} />
          </>
        ) : (
          filter.chips
        )
      }
      onAddClick={() => setComposing(true)}
      onGround={ground}
      footer={!railed && showCompleted}
    >
      {filter.menu}
      {phone && nothing && (
        picks ? (
          <Empty icon="filter" title={t('filter.nothingHere')} text={t('filter.nothingHereText')} action={{ label: t('filter.clearFilter'), run: clear }} />
        ) : picked !== undefined ? (
          <Empty icon="tasks" title={t('sections.empty')} />
        ) : (
          <Empty
            icon="tasks"
            title={t(completed > 0 ? 'phone.allDone' : 'phone.emptyList')}
            text={t(completed > 0 ? 'phone.allDoneText' : 'phone.emptyListText')}
          />
        )
      )}
      {railed ? (
        <div className="sec-split" {...dropHandlers}>
          <SectionRail list={list} sections={sections} open={open} picked={picked} carrying={carrying} drop={drop} drag={drag} actions={actions} railRef={rail} onPick={pick} />
          <div className="sec-main">
            {rowsEl}
            {showCompleted}
          </div>
        </div>
      ) : (
        rowsEl
      )}
      {addingSection && <SectionComposer onAdd={(name) => actions.addSection(list, name)} onClose={() => setAddingSection(false)} />}
    </TaskPage>
  );
}

/** Whose work the rows are, by their `refKey`, where a list is of one person's alone; null where it is of everyone's. */
export const WhoseContext = createContext<string | null>(null);

/**
 * A card among tasks, in the views over everything: its key and title, with a square box that
 * moves it to its board's done column, or asks which one when the board has more than one. The
 * board is named unless the rows are grouped by it.
 */
export function CardRow({ board, whole, card, today, actions, grouped, byDay, waiting, now = Date.now() }: {
  board: string;
  whole: Board;
  card: Card;
  today: string;
  actions: TaskActions;
  grouped?: boolean;
  /** Among the cards of a day: its day is not said again, unless it is past. */
  byDay?: boolean;
  /** In Waiting on you (design/agent-tickets.md 3.3): who left it and what they said under its title; its column, where it is and how long it waited at its side. */
  waiting?: Waiting;
  now?: number;
}) {
  const right = useRightClick();
  const due = card.due && !(byDay && card.due >= today) ? card.due : null;
  const column = whole.columns.find((c) => c.id === card.column);
  const people = actions.people?.(board)?.people;
  // Among one person's work it says who else it is given to.
  const whose = useContext(WhoseContext);
  const who = givenTo(card).filter((ref) => refKey(ref) !== whose);
  const said = waiting && <Said waiting={waiting} column={column?.name ?? ''} people={people} />;
  const waited = waiting && waitedWords(waiting.since, now, today);
  const phase = card.phase ? whole.phases.find((p) => p.id === card.phase) : undefined;
  const doneColumns = whole.columns.filter((c) => c.kind === 'done');
  if (isPhone()) {
    const finishCard = () =>
      doneColumns.length < 2
        ? actions.finishCard(board, card.id)
        : actions.menu(
            NO_POINTER,
            doneColumns.map((done) => ({ label: t('board.moveToColumn', { column: done.name }), run: () => actions.finishCard(board, card.id, done.id) })),
            { icon: 'board', title: card.title, sub: boardLabel(board) },
          );
    return (
      <div className="mb-task card-row" data-row="card">
        <div className="slide">
          <button type="button" className={`cb sq p${card.priority}`} role="checkbox" aria-checked={false} aria-label={t('tasks.finishCard', { name: card.title })} onClick={finishCard} />
          <button type="button" className="tx" onClick={() => actions.openCard(board, card.id)}>
            <b>
              <span className="key">{keyOf(whole, card)}</span>
              {card.title}
            </b>
            {said}
            {waiting ? (
              <span className="meta">
                {column && <span>{column.name}</span>}
                <span>{boardWhere(board)}</span>
                <ParentMark board={whole} card={card} />
                <span>{waited}</span>
              </span>
            ) : (
            <span className="meta">
              {due && (
                <span className={dueClass(due, today)}>
                  <Icon name="calendar" />
                  {dueLabel(due, today)}
                </span>
              )}
              {!grouped && (
                <span>
                  <Icon name="board" />
                  {boardWhere(board)}
                </span>
              )}
              <ParentMark board={whole} card={card} />
              {column && <span>{column.name}</span>}
              {phase && <span>{phase.name}</span>}
              <AssigneesChip who={who} people={people} />
            </span>
            )}
          </button>
        </div>
      </div>
    );
  }
  const finish = (event: MouseEvent<HTMLButtonElement>) => {
    if (doneColumns.length < 2) return actions.finishCard(board, card.id);
    // The menu opens under the box, also when the box is pressed from the keyboard.
    const box = event.currentTarget.getBoundingClientRect();
    const under = { clientX: box.left, clientY: box.bottom + 4, preventDefault: () => event.preventDefault() } as MouseEvent;
    actions.menu(
      under,
      doneColumns.map((column) => ({ label: t('board.moveToColumn', { column: column.name }), run: () => actions.finishCard(board, card.id, column.id) })),
    );
  };
  return (
    <div className={`task card-row${waiting ? ' waiting' : ''}`} data-row="card" onContextMenu={(event) => right?.card(event, board, card, () => actions.openCard(board, card.id))}>
      <button
        type="button"
        className={`cb sq p${card.priority}`}
        role="checkbox"
        aria-checked={false}
        aria-haspopup={doneColumns.length > 1 ? 'menu' : undefined}
        aria-label={t('tasks.finishCard', { name: card.title })}
        onClick={finish}
      />
      <div className="task-body">
        <button type="button" className="tt card-title" onClick={() => actions.openCard(board, card.id)}>
          <span className="key">{keyOf(whole, card)}</span>
          {card.title}
        </button>
        {said ?? (
          <div className="meta">
            {due && <span className={dueClass(due, today)}>{dueLabel(due, today)}</span>}
            {!grouped && <span>{boardWhere(board)}</span>}
            <ParentMark board={whole} card={card} />
            {column && <span>{column.name}</span>}
            {phase && <span>{phase.name}</span>}
            <AssigneesChip who={who} people={people} />
          </div>
        )}
      </div>
      {waiting && (
        <div className="meta waited">
          {column && <span>{column.name}</span>}
          <span>{boardWhere(board)}</span>
          <ParentMark board={whole} card={card} />
          <span className="for">{waited}</span>
        </div>
      )}
    </div>
  );
}

/** Under a waiting card's title: the face and name of who left it, and their last comment, or what they did. */
function Said({ waiting, column, people }: { waiting: Waiting; column: string; people: SpacePeople['people'] | undefined }) {
  const words = waiting.said ? plainText(waiting.said) : '';
  const did = waiting.gave ? (words ? t('tasks.gaveYouSaid', { said: words }) : t('tasks.gaveYou')) : words || t('tasks.movedTo', { column });
  return (
    <span className="said">
      <WhoOf who={waiting.by} people={people} small />
      <span className="w">
        <b>
          <NameOf who={waiting.by} people={people} first />
        </b>
        <span className="t">{did}</span>
      </span>
    </span>
  );
}

/** How long a card has waited: `12 min`, `5h`, then by days, `yesterday`, `3 days`. */
export function waitedWords(since: string, now: number, today: string): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  if (minutes < 60) return t('tasks.waitedMinutes', { count: Math.max(1, minutes) });
  if (minutes < 24 * 60) return t('tasks.waitedHours', { count: Math.floor(minutes / 60) });
  const days = Math.max(1, daysApart(dayOf(new Date(since)), today));
  return days === 1 ? t('tasks.waitedYesterday') : t('tasks.waitedDays', { count: days });
}

/**
 * A subtask with a day, in the views over every list, after a task's row: its box ticks it off, its
 * title opens the card or the record it is in, which its row names, with the board or collection
 * unless the rows are grouped by it.
 */
export function SubtaskRow({ due, today, actions, grouped, byDay }: {
  due: DueSubtask;
  today: string;
  actions: TaskActions;
  grouped?: boolean;
  /** Among the subtasks of a day: its day is not said again, unless it is past. */
  byDay?: boolean;
}) {
  const { subtask } = due;
  const day = subtask.due && !(byDay && subtask.due >= today) ? subtask.due : null;
  const onCard = 'board' in due;
  const owner = onCard ? `${actions.cardLabel(cardRef(due.board, due.card.id)) ?? ''} ${due.card.title}`.trim() : recordTitle(due.record);
  const where = onCard ? boardWhere(due.board) : collectionWhere(due.collection);
  const open = () => (onCard ? actions.openCard(due.board, due.card.id) : actions.openRecord(due.collection, due.record.id));
  const people = actions.people?.(placeOf(due))?.people;
  const box = (
    <button
      type="button"
      className={`cb p${subtask.priority}`}
      role="checkbox"
      aria-checked={false}
      aria-label={t('tasks.complete', { name: subtask.title })}
      onClick={() => actions.completeSubtask(subtaskRefOf(due))}
    />
  );
  if (isPhone()) {
    return (
      <div className="mb-task sub-row" data-row="subtask">
        <div className="slide">
          {box}
          <button type="button" className="tx" onClick={open}>
            <b>{subtask.title}</b>
            <span className="meta">
              {day && (
                <span className={dueClass(day, today)}>
                  <Icon name="calendar" />
                  {dueLabel(day, today)}
                </span>
              )}
              <span title={t('subtasks.of', { owner })}>
                <Icon name="subtask" />
                {owner}
              </span>
              {!grouped && <span>{where}</span>}
              {subtask.assignee && (
                <span>
                  <Icon name="person" />
                  <NameOf who={subtask.assignee} people={people} first />
                </span>
              )}
            </span>
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="task sub-row" data-row="subtask">
      {box}
      <div className="task-body">
        <button type="button" className="tt" onClick={open}>
          {subtask.title}
        </button>
        <div className="meta">
          {day && <span className={dueClass(day, today)}>{dueLabel(day, today)}</span>}
          <button type="button" className="from" title={t('subtasks.of', { owner })} onClick={open}>
            <Icon name="subtask" />
            {owner}
          </button>
          {!grouped && <span>{where}</span>}
          {subtask.assignee && <AssigneeChip assignee={subtask.assignee} people={people} />}
        </div>
      </div>
    </div>
  );
}

/** The dated cards of every board that are not finished: what is late, due today, and due later by day. */
export function splitDueCards(boards: Record<string, Board>, today: string) {
  const all = dueCards(boards);
  const later = new Map<string, typeof all>();
  for (const due of all) {
    if (due.card.due! <= today) continue;
    later.set(due.card.due!, [...(later.get(due.card.due!) ?? []), due]);
  }
  return {
    overdue: all.filter((d) => d.card.due! < today),
    today: all.filter((d) => d.card.due === today),
    later,
  };
}

/** What tells a record a calendar brings apart: its collection and its id. */
export const recordKey = (due: DueRecord) => `${due.collection}@${due.record.id}${due.day ? `@${due.day}` : ''}`;

/** The records the calendars bring, by the day each is under: its own, or today when it began before and goes on. */
export function recordsByDay(records: readonly DueRecord[], today: string): Map<string, DueRecord[]> {
  const byDay = new Map<string, DueRecord[]>();
  for (const due of records) {
    // A day that repeats and went by is in Overdue, not today.
    if (due.late) continue;
    const day = dayInToday(due, today);
    byDay.set(day, [...(byDay.get(day) ?? []), due]);
  }
  return byDay;
}

/** When a record is, as its row says it: all day, its start's time, or its start's and its end's. */
export function recordWhen(due: Pick<CalendarRecord, 'start' | 'end' | 'minutes'>, day: string): string {
  const from = timeOf(due.start);
  if (!from || due.start.slice(0, 10) < day) return t('collection.allDay');
  const end = due.end ? (due.end.slice(0, 10) === day ? timeOf(due.end) : null) : due.minutes ? timeOf(atMinutes(day, (minutesOfDay(due.start) ?? 0) + due.minutes)) : null;
  return end ? `${clockText(from)} – ${clockText(end)}` : clockText(from);
}

/** What a record's row says after its time: its collection, then the fields its calendar names, or its first person and its first link. */
export function recordWords(due: DueRecord): string[] {
  const words = due.view.calendar?.words;
  if (words) return [collectionName(due.collection), ...words.map((key) => valueText(due.record.values[key]))].filter(Boolean);
  const person = due.schema.fields.find((f) => f.type === 'person');
  const link = due.schema.fields.find((f) => f.type === 'link');
  const linked = link ? due.record.values[link.key] : null;
  const first = Array.isArray(linked) ? linked[0] : linked;
  return [
    collectionName(due.collection),
    person && typeof due.record.values[person.key] === 'string' ? (due.record.values[person.key] as string) : '',
    first && typeof first === 'object' && 'name' in first ? first.name : '',
  ].filter(Boolean);
}

/**
 * A record a calendar brings to Today or Upcoming, after the Today mockup of stage 15 slice 3: its
 * color where a task has its box, its name, then when it is and where it is from; one whose time
 * has passed today is faint, never late. It opens in its collection.
 */
export function RecordRow({ due, day, today, actions }: { due: DueRecord; day: string; today: string; actions: TaskActions }) {
  const repeat = due.day ? due.view.calendar?.repeat : undefined;
  // A program's day, today's or one gone by, is started or closed from its row; one to come only opens.
  // A record its calendar presses by itself (paid automatically) has no button of its own.
  const auto = due.view.calendar?.auto;
  const button = !repeat && !(auto && due.record.values[auto] === true) && due.view.calendar?.button;
  // With no Start, the day's one button is its skip, done at once (a habit's Done).
  const only = repeat?.start === false && repeat.skip;
  const buttons = button && actions.pressButton ? (
    <span className="racts">
      <button type="button" className="rstart" onClick={(event) => (event.stopPropagation(), actions.pressButton!(due, button))}>
        {button}
      </button>
    </span>
  ) : only && due.day! <= today && actions.skipDay ? (
    <span className="racts">
      <button type="button" className="rstart" onClick={(event) => (event.stopPropagation(), actions.skipDay!(due))}>
        {only.label}
      </button>
    </span>
  ) : repeat && due.day! <= today && (
    <span className="racts">
      {repeat.skip && actions.skipDay && (
        <button type="button" className="rskip" onClick={(event) => (event.stopPropagation(), actions.skipDay!(due))}>
          {repeat.skip.label}
        </button>
      )}
      {actions.startDay && (
        <button type="button" className="rstart" onClick={(event) => (event.stopPropagation(), actions.startDay!(due))}>
          {repeat.start ?? t('repeat.start')}
        </button>
      )}
    </span>
  );
  const lateDay = due.late && <span className="late">{toDate(due.day!).toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' })}</span>;
  const when = recordWhen(due, day);
  const ends = due.end ?? (minutesOfDay(due.start) !== null ? atMinutes(due.start.slice(0, 10), (minutesOfDay(due.start) ?? 0) + (due.minutes ?? DEFAULT_LENGTH)) : null);
  const past = day === today && !!ends && ends <= nowValue(today);
  const title = recordLabel(due.record) || t('collection.untitled');
  const style = { '--cc': choiceColor(due.colorField, due.choice) } as CSSProperties;
  const open = () => actions.openRecord(due.collection, due.record.id);
  if (isPhone()) {
    return (
      <div className={[past ? 'mb-rrow past' : 'mb-rrow', buttons && 'rep'].filter(Boolean).join(' ')} style={style} role="button" tabIndex={0} onClick={open} onKeyDown={(event) => event.key === 'Enter' && open()}>
        <em>{minutesOfDay(due.start) === null || due.start.slice(0, 10) < day ? t('collection.allDay') : clockText(timeOf(due.start)!)}</em>
        <span>
          <b>{title}</b>
          <small>
            {lateDay}
            {lateDay && ' · '}
            {recordWords(due).join(' · ')}
          </small>
        </span>
        {buttons}
      </div>
    );
  }
  return (
    <div className={past ? 'task rec-row past' : 'task rec-row'} style={style} role="button" tabIndex={0} onClick={open} onKeyDown={(event) => event.key === 'Enter' && open()}>
      <span className="rbar" />
      <div>
        <div className="tt">{title}</div>
        <div className="meta">
          {lateDay}
          <span className="when">{when}</span>
          {recordWords(due).map((word, i) => (
            <span key={i}>
              {i === 0 && <Icon name="collection" />}
              {word}
            </span>
          ))}
        </div>
        {buttons}
      </div>
    </div>
  );
}

/** The day and the time it is now, as a value with its time. */
const nowValue = (today: string) => {
  const now = new Date();
  return `${today}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};
