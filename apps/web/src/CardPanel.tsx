import {
  type Board,
  type Card,
  type CardPatch,
  cardValue,
  columnStatus,
  computerFor,
  dayOf,
  faceFields,
  type Field,
  type FieldValue,
  gaveTo,
  givenTo,
  giveTo,
  isComputed,
  isEmpty,
  isLink,
  keyOf,
  parentOf,
  type Link,
  type NewCard,
  formatNumber,
  currencyOf,
  type PersonRef,
  type Priority,
  refKey,
  remindedBy,
  type Subtask,
  type TimelineEntry,
  valueText,
  workerKey,
  workersOf,
  isFinished,
  BOARD_EXT,
  cardRecord,
  type Collection,
  type Record as CollectionRecord,
} from '@scrawlnotes/core';
import { copyText, type ScrawlEditor, type ScrawlViewer } from '@scrawlnotes/editor';
import { t } from '@scrawlnotes/i18n';
import {
  type CSSProperties,
  type FormEvent,
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Cell, type CollectionActions, FieldInput, LinkedTable, RecordDialog, StepsBar, usedValues, type ValueContext } from './Collection';
import { isPhone, pageBox, pageWindow } from './device';
import { type MenuHead, type MenuItem, selectionIn } from './dialogs';
import { useEscape } from './choices';
import { tookComment, useAskedComment } from './commentFocus';
import { LabelChip, LabelSheet, LabelsField } from './labels';
import { type DescriptionHost, DescriptionField } from './Description';
import { type Attaching, Attachments, type CardFilesActions, DescriptionBox, MarkdownView, type Viewer } from './CardFiles';
import { Reminded, remindLabel, remindOf } from './Remind';
import { Icon, type IconName } from './Icon';
import { boardLabel } from './items';
import { ActivityLine, GaveTo, when, Writer, writerOf, writerText } from './Activity';
import { assigneeLabel, Faces, NameOf, NamesOf, PersonPicker, type SpacePeople, Ticking, WhoOf } from './People';
import { PeopleSheet } from './PhoneSpaces';
import { AssigneeSheet, KindMark, PhaseSheet, StatusSheet } from './PhoneBoard';
import { LinkSheet } from './PhoneCollection';
import { DateSheet, priorityItems } from './PhoneTasks';
import { Sheet } from './sheets';
import { StatusIcon } from './StatusIcon';
import { type CardRows, Subtasks } from './Subtasks';
import { dueClass, dueLabel } from './Tasks';
import { DatePop } from './TaskComposer';
import { ParentLine, type UnderActions, underItems } from './Under';
import { dateLabel } from './TimeInputs';
import { clockTime, pastDayLabel } from './text';

/** What the card panel does, on the board at the path given. */
export interface CardPanelActions {
  updateCard: (board: string, id: string, patch: CardPatch) => void;
  /** Changes a card's subtasks, from the list as it is when it is saved. */
  changeSubtasks: (board: string, id: string, change: (list: Subtask[]) => Subtask[]) => void;
  /** Ticks off a card's subtask, saying so with Undo. */
  completeSubtask: (board: string, id: string, subtask: string) => void;
  /** Asks before a card's subtask is deleted. */
  askSubtask?: (subtask: Subtask, run: () => void) => void;
  /** A subtask was taken off a card: says so, with Undo. */
  removedSubtask?: (undo: () => void) => void;
  /** What is done with cards under a card. */
  under: UnderActions;
  moveToColumn: (board: string, id: string, column: string) => void;
  /** Asks first, then deletes the card. */
  removeCard: (board: string, card: Card) => void;
  addComment: (board: string, id: string, text: string) => void;
  /** The one a card is given to reminded of it; and whether its board is in a space on a server, where Remind is. */
  remindCard?: (board: string, id: string) => void;
  onServer?: (path: string) => boolean;
  editComment: (board: string, id: string, comment: string, text: string) => void;
  removeComment: (board: string, id: string, comment: string) => void;
  /** Puts the card as a Markdown brief on the clipboard. */
  copyBrief: (board: string, id: string) => void;
  /** Opens a menu at the pointer; on a phone an action sheet, `head` saying what it is about. */
  menu: (event: MouseEvent, items: MenuItem[], head?: MenuHead) => void;
  /** What the note at a path is called, or null when it is not there any more. */
  noteTitle: (path: string) => string | null;
  openNote: (path: string) => void;
  /** An editor for the description of a card of the board at `home`, in `parent`; the host wires it to the files of the board's space. */
  editor: (home: string, parent: HTMLElement, doc: string, onChange: (doc: string) => void, hint?: string, onFiles?: (files: File[]) => void) => ScrawlEditor;
  /** Copies files chosen with Attach into a description's editor, where its cursor is. */
  attach: (editor: ScrawlEditor, home: string, files: File[]) => void;
  /** Copies a file into the board's space and attaches it to the card; resolves whether it came. */
  attachFile: (board: string, id: string, file: File, progress: (written: number) => void, signal: AbortSignal) => Promise<boolean>;
  /** What the Attachments do with the files of a card of the board. */
  cardFiles: (board: string, id: string) => CardFilesActions;
  /** A read-only view of Markdown, for comments on a card of the board at `home`. */
  viewer: (home: string, parent: HTMLElement, doc: string) => ScrawlViewer;
  /** A card's description as it reads; a file in it has a menu, with Move to attachments. */
  descriptionViewer: (board: string, id: string, parent: HTMLElement, doc: string) => ScrawlViewer;
  /** The collections the board's link fields point at: their records to pick from, and a record to open over the card. */
  recordActions: CollectionActions;
  /** Opens a card: one a link points at, a deal of an activity. */
  openCard: (board: string, id: string) => void;
  /** Returns the new card's id. */
  addCard: (board: string, input: NewCard) => string;
  /** The people of the space a board is in, to give its cards to; null in the personal space, where a name is typed. */
  people?: (board: string) => SpacePeople | null;
}

/**
 * Who a card is given to in a space with people, after the Card assign view of
 * design/mockups.html: the person, each on a line of their own when there are several
 * (design/card-people.html), or Nobody, in a field that opens the people of the space; `one` for
 * what has a single owner.
 */
function AssigneeField({ team, given, one, onGive }: { team: SpacePeople; given: PersonRef[]; one: boolean; onGive: (people: PersonRef[]) => void }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={field} id="card-assignee" type="button" className={`st-field who-field${open ? ' open' : ''}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {given.map((who) => (
          <span key={refKey(who)} className="p" title={assigneeLabel(who, team.people)}>
            <WhoOf who={who} people={team.people} />
            <span className="nm">
              <NameOf who={who} people={team.people} />
            </span>
          </span>
        ))}
        {given.length === 0 && <span className="nm none">{t('people.nobody')}</span>}
      </button>
      {open && field.current && one && (
        <PersonPicker
          anchor={field.current}
          team={team}
          current={given[0] ?? null}
          onPick={(assignee) => {
            setOpen(false);
            field.current?.focus();
            onGive(assignee ? [assignee] : []);
          }}
          onClose={() => setOpen(false)}
        />
      )}
      {open && field.current && !one && (
        <Ticking given={given} onGive={onGive}>
          {(list) => <PersonPicker anchor={field.current!} team={team} {...list} onClose={() => setOpen(false)} />}
        </Ticking>
      )}
    </>
  );
}

/** The types typed as a line: kept when the box is left or Enter is pressed, not at every key. */
const TYPED: readonly Field['type'][] = ['text', 'number', 'url', 'email', 'phone', 'person'];

/**
 * A box for one of the board's own fields, as a record's form has it. A choice, a link, a day or
 * a tick is kept as soon as it is picked; a line of text when the box is left, when Enter is
 * pressed, or when the card closes.
 */
function CardFieldBox({ field, value, ctx, onSave }: { field: Field; value: FieldValue; ctx: ValueContext; onSave: (value: FieldValue) => void }) {
  const [draft, setDraft] = useState<FieldValue>(value);
  const pending = useRef<{ value: FieldValue } | null>(null);
  const latest = useRef({ value, onSave });
  latest.current = { value, onSave };
  const commit = () => {
    const typed = pending.current;
    pending.current = null;
    if (typed && JSON.stringify(typed.value) !== JSON.stringify(latest.current.value)) latest.current.onSave(typed.value);
  };
  // A value changed elsewhere shows, unless something is being typed over it.
  useEffect(() => {
    if (!pending.current) setDraft(value);
  }, [value]);
  useEffect(() => () => commit(), []);
  if (!TYPED.includes(field.type)) return <FieldInput field={field} value={value} ctx={ctx} onChange={onSave} />;
  return (
    <div className="cfield" onBlur={commit}>
      <FieldInput
        field={field}
        value={draft}
        ctx={ctx}
        onChange={(next) => {
          pending.current = { value: next };
          setDraft(next);
        }}
        onEnter={commit}
      />
    </div>
  );
}

/**
 * The files on their way onto a card, and what adds more: each copied into the board's space with
 * how much of it is written, until it is attached, stopped or fails.
 */
function useAttaching(path: string, id: string, actions: CardPanelActions) {
  const [attaching, setAttaching] = useState<Attaching[]>([]);
  const add = (files: File[]) => {
    for (const file of files) {
      const each: Attaching = { key: crypto.randomUUID(), name: file.name, size: file.size, written: 0, stop: new AbortController() };
      setAttaching((list) => [...list, each]);
      const progress = (written: number) => setAttaching((list) => list.map((x) => (x.key === each.key ? { ...x, written } : x)));
      void actions.attachFile(path, id, file, progress, each.stop.signal).finally(() => setAttaching((list) => list.filter((x) => x.key !== each.key)));
    }
  };
  return { attaching, add };
}

/** What a card's list of subtasks does with the cards under it; nothing on a card that is under another itself. */
const cardRows = (board: Board, path: string, card: Card, actions: CardPanelActions): CardRows | undefined =>
  parentOf(board, card)
    ? undefined
    : {
        path,
        board,
        card,
        open: (id) => actions.openCard(path, id),
        turn: (steps) => actions.under.turn(path, card.id, steps),
        add: (title) => actions.addCard(path, { title, parent: card.id }),
        move: (row, before) => actions.under.move(path, card.id, row, before),
        pick: () => actions.under.ask(path, card.id, true),
      };

/** Whether something dragged over the card is files, from the computer. */
const draggingFiles = (event: { dataTransfer: DataTransfer | null }) => event.dataTransfer?.types.includes('Files') ?? false;

/** How close to the window's edges the label picker may come. */
const EDGE = 8;

/** The card's status, its icon beside it; a click opens the picker of every status under it. */
/** A card's priority, picked under its field from a task's priority menu. */
function PriorityField({ priority, menu, onPick }: { priority: Priority; menu: CardPanelActions['menu']; onPick: (priority: Priority) => void }) {
  return (
    <button
      id="card-priority"
      type="button"
      className={`st-field prio p${priority}`}
      aria-haspopup="menu"
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        menu({ clientX: box.left, clientY: box.bottom + 4, preventDefault: () => event.preventDefault() } as MouseEvent, priorityItems(priority, onPick));
      }}
    >
      <Icon name="flag" />
      <span className="nm">{priority === 4 ? t('tasks.noPriority') : t('tasks.priorityN', { n: priority })}</span>
      <span className="dd" aria-hidden="true">
        ▾
      </span>
    </button>
  );
}

/** A card's day, picked as a task's is: typed, a quick day, or from the months. */
function DueField({ due, today, onPick }: { due: string | null; today: string; onPick: (due: string | null) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button id="card-due" type="button" className={due ? `st-field ${dueClass(due, today)}` : 'st-field'} aria-haspopup="dialog" aria-expanded={!!anchor} onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}>
        <Icon name="calendar" />
        <span className="nm">{due ? dueLabel(due, today) : t('tasks.noDate')}</span>
        <span className="dd" aria-hidden="true">
          ▾
        </span>
      </button>
      {anchor && (
        <DatePop
          anchor={anchor}
          current={due}
          today={today}
          onPick={(day) => {
            setAnchor(null);
            onPick(day);
          }}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}

function StatusField({ board, current, onMove }: { board: Board; current: string; onMove: (column: string) => void }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const column = board.columns.find((c) => c.id === current);
  return (
    <>
      <button ref={field} id="card-status" type="button" className="st-field" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        {column && <StatusIcon status={columnStatus(board, column)} />}
        <span className="nm">{column?.name}</span>
        <span className="dd" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <StatusPicker
          anchor={field}
          board={board}
          current={current}
          onPick={(id) => {
            setOpen(false);
            field.current?.focus();
            if (id !== current) onMove(id);
          }}
          onClose={(refocus) => {
            setOpen(false);
            if (refocus) field.current?.focus();
          }}
        />
      )}
    </>
  );
}

/**
 * Every status of the board, in the order of its columns, with its icon and a tick on the one the
 * card is in; under the field, or above it when there is more room there. The arrow keys move
 * through it and Enter picks.
 */
function StatusPicker({ anchor, board, current, onPick, onClose }: {
  anchor: RefObject<HTMLButtonElement | null>;
  board: Board;
  current: string;
  onPick: (column: string) => void;
  onClose: (refocus: boolean) => void;
}) {
  const [at, setAt] = useState(() => Math.max(0, board.columns.findIndex((c) => c.id === current)));
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const field = anchor.current && pageBox(anchor.current);
      const height = box.current?.offsetHeight ?? 0;
      if (!field) return;
      const page = pageWindow();
      const below = page.height - field.bottom - EDGE - 4;
      const above = field.top - EDGE - 4;
      const width = Math.max(field.width, 220);
      const left = Math.max(EDGE, Math.min(field.left, page.width - width - EDGE));
      setPlace(below >= height || below >= above ? { left, width, top: field.bottom + 4 } : { left, width, bottom: page.height - field.top + 4 });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [anchor]);

  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const away = (event: globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchor.current?.contains(target)) onClose(false);
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [anchor, onClose]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = board.columns.length - 1;
    if (event.key === 'ArrowDown') setAt(at >= last ? 0 : at + 1);
    else if (event.key === 'ArrowUp') setAt(at <= 0 ? last : at - 1);
    else if (event.key === 'Enter') {
      const column = board.columns[at];
      if (column) onPick(column.id);
    } else if (event.key === 'Escape' || event.key === 'Tab') onClose(true);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return createPortal(
    <div ref={box} className="lbl-picker st-picker" role="listbox" aria-label={t('card.status')} tabIndex={-1} style={place ?? { opacity: 0 }} onKeyDown={onKeyDown}>
      {board.columns.map((column, index) => (
        <button
          key={column.id}
          type="button"
          role="option"
          aria-selected={column.id === current}
          tabIndex={-1}
          className={index === at ? 'at' : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onMouseMove={() => index !== at && setAt(index)}
          onClick={() => onPick(column.id)}
        >
          <StatusIcon status={columnStatus(board, column)} />
          <span className="nm">{column.name}</span>
          <span className="tick">{column.id === current ? '✓' : ''}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** The editor a comment is written in: a description's, with @ for the space's people; files pasted in it go to the board's space. */
const commentHost = (actions: CardPanelActions): DescriptionHost => ({ editor: actions.editor, attach: actions.attach, people: actions.people });

/** A text field as tall as what is written in it. */
function GrowingField({ value, onChange, onKeyDown, placeholder, autoFocus, label }: {
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  autoFocus?: boolean;
  label: string;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={field}
      rows={1}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={autoFocus}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

/** A line of text saved when it is left or Enter is pressed. */
function TextField({ id, label, value, placeholder, onSave }: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  onSave: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const save = () => {
    if (text !== value) onSave(text);
  };
  return (
    <span className="tfield">
      <input
        id={id}
        aria-label={label}
        placeholder={placeholder}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
          else if (event.key === 'Escape') setText(value);
        }}
      />
    </span>
  );
}

/**
 * A card's timeline, in one stream (design/activity.md 1.2): who made it, then only what
 * mattered, each on one short line with the face and the name of who did it: a move, who it was
 * given to, the subtasks ticked off; and the comments. An entry of a kind this version does not
 * know is not shown.
 */
function Timeline({ board, path, card, team, today, actions }: { board: Board; path: string; card: Card; team: SpacePeople | null; today: string; actions: CardPanelActions }) {
  const people = team?.people;
  const columnName = (id: string | null) => (id === null ? '' : (board.columns.find((c) => c.id === id)?.name ?? t('card.removedColumn')));
  const line = (key: string, who: PersonRef | null, what: ReactNode, at: string) => (
    <ActivityLine key={key} who={who} team={team} at={at} today={today}>
      {what}
    </ActivityLine>
  );
  // One ticked off here and a card since keeps its id.
  const subtaskTitle = (id: string | undefined) => (card.subtasks?.find((s) => s.id === id) ?? board.cards.find((c) => c.id === id))?.title;
  const made = card.timeline[0]?.kind === 'turned';
  // A notification of a mention opened the card at its comment: it comes into view, lit a moment.
  const asked = useAskedComment(card.id);
  const [lit, setLit] = useState<string | null>(null);
  useEffect(() => {
    if (!asked) return;
    tookComment();
    if (card.timeline.some((entry) => entry.id === asked)) setLit(asked);
  }, [asked]);
  useEffect(() => {
    if (!lit) return;
    // Found anew each time: the card is still being drawn, and the comment's element with it. What
    // is over it (the description, the faces, a part added late) pushes it down meanwhile: while
    // it is lit, it is brought back into view whenever it left it.
    const center = () => {
      const shown = document.querySelector(`[data-comment="${CSS.escape(lit)}"]`);
      if (!shown) return;
      let scroller = shown.parentElement;
      while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
      const at = shown.getBoundingClientRect();
      const box = scroller?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
      if (at.top < box.top || at.bottom > box.bottom) shown.scrollIntoView({ block: 'center' });
    };
    center();
    const keep = window.setInterval(center, 200);
    const timer = window.setTimeout(() => setLit(null), 2000);
    return () => {
      window.clearInterval(keep);
      window.clearTimeout(timer);
    };
  }, [lit]);
  return (
    <>
      {card.author && card.created && !made && line('created', card.author, t('card.createdThis'), card.created)}
      {card.timeline.map((entry) => {
        const who = writerOf(entry);
        if (entry.kind === 'move') return line(entry.id, who, entry.from === null ? t('card.movedIn', { to: columnName(entry.to) }) : t('card.moved', { from: columnName(entry.from), to: columnName(entry.to) }), entry.at);
        if (entry.kind === 'assign') return line(entry.id, who, <GaveTo who={gaveTo(entry)} off={entry.off} team={team} />, entry.at);
        if (entry.kind === 'off') return line(entry.id, who, <GaveTo who={[]} off={entry.off} team={team} />, entry.at);
        if (entry.kind === 'remind') return line(entry.id, who, <Reminded who={remindedBy(entry)} team={team} />, entry.at);
        if (entry.kind === 'tick') {
          const one = entry.subtasks.length === 1 ? subtaskTitle(entry.subtasks[0]) : undefined;
          return line(entry.id, who, one ? t('card.tickedOne', { title: one }) : t('card.ticked', { count: entry.subtasks.length }), entry.at);
        }
        if (entry.kind === 'turned') {
          const from = board.cards.find((c) => c.id === entry.from);
          return line(entry.id, who, from ? t('card.turnedFrom', { key: keyOf(board, from) }) : t('card.turned'), entry.at);
        }
        if (entry.kind === 'attach' && entry.files.length > 0) {
          const [first, ...more] = entry.files;
          return line(entry.id, who, more.length === 0 ? t('card.attachedOne', { name: first! }) : t('card.attachedMore', { name: first!, count: more.length }), entry.at);
        }
        if (entry.kind === 'comment') {
          return (
            <Comment
              key={entry.id}
              entry={entry}
              lit={entry.id === lit}
              who={<Writer who={who} team={team} />}
              whoText={writerText(who, team)}
              face={<WhoOf who={who ?? {}} people={people} />}
              today={today}
              menu={actions.menu}
              viewer={(parent, doc) => actions.viewer(path, parent, doc)}
              home={path}
              host={commentHost(actions)}
              onEdit={(text) => actions.editComment(path, card.id, entry.id, text)}
              onRemove={() => actions.removeComment(path, card.id, entry.id)}
            />
          );
        }
        return null;
      })}
    </>
  );
}

/** Who worked on a card, under its fields: each once, the latest first, with when they last did. */
function WorkedOnList({ card, team, today }: { card: Card; team: SpacePeople | null; today: string }) {
  const workers = workersOf(card);
  if (workers.length === 0) return null;
  return (
    <div className="worked">
      <span className="wl">{t('card.workedOn')}</span>
      {workers.map((worker) => {
        const who = { ...(worker.id && { id: worker.id }), ...(worker.name && { name: worker.name }) };
        return (
          <div key={workerKey(worker)} className="wk" title={assigneeLabel(who, team?.people)}>
            <WhoOf who={who} people={team?.people} />
            <span className="nm">
              <NameOf who={who} people={team?.people} first />
            </span>
            <span className="t">{when(worker.at, today)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** One comment on the timeline, with its menu: edit in place, or delete. */
function Comment({ entry, lit, who, whoText, face, today, onEdit, onRemove, menu, viewer, home, host }: {
  entry: Extract<TimelineEntry, { kind: 'comment' }>;
  /** Lit a moment: a notification opened the card at it. */
  lit: boolean;
  /** Who wrote it, as the timeline shows it. */
  who: ReactNode;
  /** The same in words, for its menu's head on a phone. */
  whoText: string;
  /** Their face. */
  face: ReactNode;
  today: string;
  onEdit: (text: string) => void;
  onRemove: () => void;
  menu: CardPanelActions['menu'];
  viewer: Viewer;
  /** The board, and the editor a comment is written in. */
  home: string;
  host: DescriptionHost;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  // On a phone, an action sheet with who wrote it and when.
  const open = (event: MouseEvent) => {
    // Taken as the menu opens: what is selected in the comment, else the whole of it.
    const text = selectionIn((event.currentTarget as Element).closest('.tl-cm')) || entry.text;
    menu(
      event,
      [
        { label: t('menu.copy'), icon: 'copy', run: () => void copyText(text, text) },
        { label: t('card.editComment'), icon: 'pen', apart: true, run: () => setDraft(entry.text) },
        { label: t('menu.delete'), icon: 'trash', danger: true, run: onRemove },
      ],
      { icon: 'comment', title: whoText, sub: when(entry.at, today) },
    );
  };
  const save = () => {
    if (draft?.trim()) onEdit(draft);
    setDraft(null);
  };
  return (
    <div className={lit ? 'tl-cm lit' : 'tl-cm'} data-comment={entry.id} onContextMenu={open}>
      <div className="h">
        {face}
        <b>{who}</b>
        {entry.edited && <small>{t('card.edited')}</small>}
        <span className="t">{when(entry.at, today)}</span>
        <button type="button" className="more" title={t('tasks.more')} aria-label={t('tasks.more')} onClick={open}>
          ···
        </button>
      </div>
      {draft === null ? (
        <MarkdownView text={entry.text} viewer={viewer} />
      ) : (
        <>
          <DescriptionField home={home} value={draft} hint={t('card.editComment')} host={host} autoFocus attach={false} onChange={setDraft} onEscape={() => setDraft(null)} onSubmit={save} />
          <div className="cp-actions">
            <button type="button" onClick={() => setDraft(null)}>
              {t('dialog.cancel')}
            </button>
            <button type="button" className="primary" onClick={save}>
              {t('card.save')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * A card beside the columns: its title and fields, the description in the note editor, the
 * note it came from, and its timeline of moves and comments with a place to write one.
 */
export function CardPanel({ board, path, card, today, actions, escape = false, onClose }: {
  board: Board;
  path: string;
  card: Card;
  today: string;
  actions: CardPanelActions;
  /** Esc closes it: opened over a record, where no board handles the keys. */
  escape?: boolean;
  onClose: () => void;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  useEscape(backdrop, onClose, escape);
  const [comment, setComment] = useState('');
  const files = useAttaching(path, card.id, actions);
  // Files dragged over the card, to attach to it.
  const [dropping, setDropping] = useState(false);
  // A record a link of the card points at, opened over it.
  const [over, setOver] = useState<{ dir: string; id: string } | null>(null);
  const noteTitle = card.note ? actions.noteTitle(card.note) : null;
  const records = actions.recordActions;
  // The board's own fields, a formula's and a lookup's worked out with the records they read.
  const computer = computerFor(null, records.collections(), { ...records.boards(), [path]: board }, today);
  const shownAs = computer.shown(path);
  const team = actions.people?.(path) ?? null;
  // Remind under Assignee (design/notifications.md 4).
  const remind = remindOf(card, team, isFinished(board, card), actions.onServer?.(path) ?? false);
  const given = givenTo(card);
  // A comment's box is made anew once it is sent: empty again.
  const [sent, setSent] = useState(0);
  const ctx: ValueContext = {
    records: records.records,
    collection: records.collection,
    openLink: records.openLink,
    openRecord: (field: Field, link: Link) => field.collection && (field.collection.endsWith(BOARD_EXT) ? actions.openCard(field.collection, link.id) : setOver({ dir: field.collection, id: link.id })),
    used: (field: Field) => usedValues(board.cards.map((each) => each.values?.[field.key])),
  };
  const overCollection = over ? records.collection(over.dir) : null;
  const overRecord = over ? (overCollection?.records.find((r) => r.id === over.id) ?? null) : null;

  const update = (patch: CardPatch) => actions.updateCard(path, card.id, patch);
  const menu = (event: MouseEvent) =>
    actions.menu(event, [
      ...underItems(path, board, card, actions.under).map(({ label, run }) => ({ label, run })),
      { label: t('card.copyBrief'), run: () => actions.copyBrief(path, card.id) },
      { label: t('menu.delete'), run: () => actions.removeCard(path, card) },
    ]);
  const send = () => {
    if (!comment.trim()) return;
    actions.addComment(path, card.id, comment);
    setComment('');
    setSent((n) => n + 1);
  };
  const columnName = (id: string | null) => (id === null ? '' : (board.columns.find((c) => c.id === id)?.name ?? t('card.removedColumn')));

  return (
    <div ref={backdrop} className="backdrop card-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section
      className={dropping ? 'cpanel dropping' : 'cpanel'}
      role="dialog"
      aria-label={keyOf(board, card)}
      data-drop={t('card.dropToAttach', { key: keyOf(board, card) })}
      onDragOver={(event) => {
        if (!draggingFiles(event)) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(event) => {
        setDropping(false);
        if (event.defaultPrevented || !draggingFiles(event)) return;
        event.preventDefault();
        files.add([...event.dataTransfer.files]);
      }}
    >
      <div className="cp-head">
        <span className="key">{keyOf(board, card)}</span>
        <span className="where">{boardLabel(path)}</span>
        <button type="button" className="more" title={t('card.menu')} aria-label={t('card.menu')} onClick={menu}>
          ···
        </button>
        <button type="button" className="x" title={t('card.close')} aria-label={t('card.close')} onClick={onClose}>
          ×
        </button>
      </div>
      {(board.next || board.press) && <DealHead board={board} path={path} card={card} actions={actions} />}
      <div className="cp-body">
        <div className="cp-main">
        <ParentLine board={board} card={card} onOpen={(id) => actions.openCard(path, id)} />
        <TextField id="card-title" label={t('card.title')} value={card.title} onSave={(title) => update({ title })} />
        <div className="cp-sec">{t('card.description')}</div>
        <DescriptionBox
          key={card.id}
          home={path}
          card={card}
          team={team}
          viewer={(parent, doc) => actions.descriptionViewer(path, card.id, parent, doc)}
          editor={(parent, doc, onChange, onFiles) => actions.editor(path, parent, doc, onChange, undefined, onFiles)}
          onSave={(description) => update({ description })}
          onFiles={files.add}
        />
        <div className="cp-sec">
          {t('card.attachments')}
          {card.attachments?.length ? <small>{card.attachments.length}</small> : null}
        </div>
        <Attachments card={card} today={today} nameOf={(file) => writerText(writerOf(file), team)} attaching={files.attaching} actions={actions.cardFiles(path, card.id)} onAdd={files.add} />
        {board.blocks?.length ? (
          <CardBlocks board={board} path={path} card={card} today={today} actions={actions} onOpen={(source, r) => setOver({ dir: source.dir, id: r.id })} />
        ) : (
          <Subtasks
            list={card.subtasks ?? []}
            change={(change) => actions.changeSubtasks(path, card.id, change)}
            complete={(subtask) => actions.completeSubtask(path, card.id, subtask)}
            removed={actions.removedSubtask}
            ask={actions.askSubtask}
            team={team}
            today={today}
            menu={actions.menu}
            place="card"
            cards={cardRows(board, path, card, actions)}
          />
        )}
        {card.note && (
          <p className="cp-links">
            {noteTitle === null ? (
              <span className="gone">{t('tasks.from', { note: '?' })}</span>
            ) : (
              <button type="button" className="link" onClick={() => actions.openNote(card.note!)}>
                {t('tasks.from', { note: noteTitle })}
              </button>
            )}
          </p>
        )}
        <div className="cp-sec">{t('card.timeline')}</div>
        <div className="tlog">
          <Timeline board={board} path={path} card={card} team={team} today={today} actions={actions} />
          <div className="cp-new">
            <DescriptionField key={sent} home={path} value="" hint={t('card.commentHint')} host={commentHost(actions)} attach={false} onChange={setComment} onSubmit={send} />
            <button type="button" className="go" title={t('card.comment')} aria-label={t('card.comment')} disabled={!comment.trim()} onClick={send}>
              <Icon name="send" />
            </button>
          </div>
        </div>
        </div>
        <aside className="cp-side">
        <div className="fields">
          <label htmlFor="card-status">{t('card.status')}</label>
          <StatusField board={board} current={card.column} onMove={(column) => actions.moveToColumn(path, card.id, column)} />
          {board.phasesOn && (
            <>
              <label htmlFor="card-phase">{t('card.phase')}</label>
              <select id="card-phase" value={card.phase ?? ''} onChange={(event) => update({ phase: event.target.value || null })}>
                <option value="">{t('card.noPhase')}</option>
                {board.phases.map((phase) => (
                  <option key={phase.id} value={phase.id}>
                    {phase.name}
                  </option>
                ))}
              </select>
            </>
          )}
          <label htmlFor="card-priority">{t('card.priority')}</label>
          <PriorityField priority={card.priority} menu={actions.menu} onPick={(priority) => update({ priority })} />
          <label htmlFor="card-labels">{t('card.labels')}</label>
          <LabelsField id="card-labels" path={path} labels={card.labels ?? []} onChange={(labels) => update({ labels })} />
          <label htmlFor="card-due">{closes(board) ? t('card.closes') : t('card.due')}</label>
          <DueField due={card.due ?? null} today={today} onPick={(due) => update({ due })} />
          <label htmlFor="card-assignee">{board.next ? t('card.owner') : given.length > 1 ? t('card.assignees') : t('card.assignee')}</label>
          {team ? (
            <AssigneeField team={team} given={given} one={!!board.next} onGive={(people) => update(giveTo(people))} />
          ) : (
            <TextField
              id="card-assignee"
              label={t('card.assignee')}
              placeholder={t('card.unassigned')}
              value={card.assignee?.name ?? ''}
              onSave={(text) => update({ assignee: text.trim() ? { name: text.trim() } : null })}
            />
          )}
          {remind && (
            <>
              <span />
              <button type="button" className="cp-remind" disabled={remind.ago !== null} onClick={() => actions.remindCard?.(path, card.id)}>
                <Icon name="bell" />
                {remindLabel(remind)}
              </button>
            </>
          )}
        </div>
        {/* The board's own fields, under the card's. */}
        {(board.fields ?? []).length > 0 && (
          <div className="own-fields">
            {board.fields!.map((field) => {
              const value = computer.cardValue(path, card, field);
              return (
                <div key={field.key} className="prop">
                  <label className="pl" htmlFor={`field-${field.key}`}>
                    {field.label}
                    {field.required && <i title={t('collection.required')}>*</i>}
                  </label>
                  <div className="pe">
                    {isComputed(field.type) ? (
                      <span className={isEmpty(value) ? 'st-field formula none' : 'st-field formula'}>{isEmpty(value) ? '–' : <Cell field={shownAs.get(field.key) ?? field} value={value} ctx={ctx} />}</span>
                    ) : (
                      <CardFieldBox field={field} value={value} ctx={ctx} onSave={(next) => update({ values: { [field.key]: next } })} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <WorkedOnList card={card} team={team} today={today} />
        </aside>
      </div>
    </section>
    {over && overCollection && overRecord && (
      <RecordDialog key={overRecord.id} collection={overCollection} record={overRecord} today={today} actions={records} onClose={() => setOver(null)} />
    )}
    </div>
  );
}

/** A pipeline of money's day is when it is expected to close: a deal's, not a candidate's. */
const closes = (board: Board) => !!board.next && faceFields(board).some((f) => f.type === 'number');

/**
 * What presses a button of the record a card's link points at, the card given (Board.press): a
 * deal's Log, its company's, the deal picked in it. Null when the link points at nothing.
 */
function cardPresser(board: Board, card: Card, records: CollectionActions): ((name: string) => void) | null {
  const press = board.press;
  const field = press && board.fields?.find((f) => f.key === press.link && f.type === 'link');
  const link = field ? [card.values?.[field.key]].flat()[0] : null;
  if (!press || !field?.collection || !isLink(link) || !link.id) return null;
  const given: CollectionRecord['values'] = { [press.card]: { id: card.id, name: card.title, code: keyOf(board, card) } };
  for (const [ask, key] of Object.entries(press.fields ?? {})) if (!isEmpty(card.values?.[key] as FieldValue)) given[ask] = card.values![key] as FieldValue;
  return (name) => records.pressButton(field.collection!, link.id, name, given);
}

/**
 * A deal's head as Pipedrive has it (design/scrawl-apps.md 3.1): its stages in a bar, a click
 * moves it; its buttons, its company's Log and Plan (Board.press); Won, and Lost, which asks why.
 */
function DealHead({ board, path, card, actions }: { board: Board; path: string; card: Card; actions: CardPanelActions }) {
  const open = board.columns.filter((c) => c.kind !== 'done' && c.kind !== 'dropped');
  const stages = { key: 'stage', label: t('card.status'), type: 'select', options: open.map((c) => c.name) } as Field;
  const at = board.columns.find((c) => c.id === card.column);
  const press = cardPresser(board, card, actions.recordActions);
  const needs = board.fields?.find((f) => f.key === board.press?.link)?.label ?? '';
  return (
    <div className="cp-deal">
      {open.length > 1 && (
        <StepsBar
          field={stages}
          value={at && open.includes(at) ? at.name : null}
          onChange={(name) => {
            const to = open.find((c) => c.name === name);
            if (to && to.id !== card.column) actions.moveToColumn(path, card.id, to.id);
          }}
          className="steps big"
        />
      )}
      <div className="cp-acts">
        {board.press?.buttons.map((name, i) => (
          <button key={name} type="button" className={i === 0 ? 'go' : undefined} disabled={!press} title={press ? undefined : t('board.pressNeeds', { field: needs })} onClick={() => press?.(name)}>
            {i === 0 && <Icon name="plus" />}
            {name}
          </button>
        ))}
        <span className="gap" />
        {!isFinished(board, card) &&
          (['done', 'dropped'] as const).map((kind) => {
            const to = board.columns.find((c) => c.kind === kind);
            // Hire in place of Won is the position's button, the card given.
            const won = kind === 'done' && board.press?.won;
            return (
              to && (
                <button key={kind} type="button" className={kind === 'done' ? 'won' : 'lost'} disabled={!!won && !press} onClick={() => (won ? press?.(won) : actions.moveToColumn(path, card.id, to.id))}>
                  {kind === 'done' ? won || t('board.won') : board.press?.lost ?? t('board.lost')}
                </button>
              )
            );
          })}
      </div>
    </div>
  );
}

/** What links to a card, as a record's linked blocks show it (Board.blocks): a deal's next steps and its history; + Plan and + Log press its buttons. */
function CardBlocks({ board, path, card, today, actions, onOpen }: { board: Board; path: string; card: Card; today: string; actions: CardPanelActions; onOpen: (source: Collection, record: CollectionRecord) => void }) {
  const records = actions.recordActions;
  const self = cardRecord(path, board, card);
  const press = cardPresser(board, card, records);
  return (
    <>
      {(board.blocks ?? []).map((block, i) => {
        const source = records.collection(block.collection);
        return source ? <LinkedTable key={i} block={block} source={source} dir={path} record={self} today={today} actions={records} onOpen={onOpen} onAdd={() => block.button && press?.(block.button)} /> : null;
      })}
    </>
  );
}

/** On a phone, a menu opens from the bottom wherever it was asked for. */
const NO_POINTER = { preventDefault: () => undefined, clientX: 0, clientY: 0 } as unknown as MouseEvent;

/**
 * A card on a phone, as a page, after the Phone board views of design/mockups.html: its key and
 * board, its title written in place with Cancel and Save while it is changed, its fields as rows
 * whose values are picked in sheets, the board's own fields, its description in the note editor,
 * its timeline, and a comment box at the foot.
 */
export function PhoneCardPage({ board, path, card, today, actions }: {
  board: Board;
  path: string;
  card: Card;
  today: string;
  actions: CardPanelActions;
}) {
  const files = useAttaching(path, card.id, actions);
  const [title, setTitle] = useState(card.title);
  useEffect(() => setTitle(card.title), [card.title]);
  const [comment, setComment] = useState('');
  const [picking, setPicking] = useState<'status' | 'phase' | 'labels' | 'due' | 'assignee' | null>(null);
  /** A field of the board's typed in a sheet, or a link picked from its collection's records. */
  const [editing, setEditing] = useState<Field | null>(null);
  const [linking, setLinking] = useState<Field | null>(null);
  const [over, setOver] = useState<{ dir: string; id: string } | null>(null);
  const records = actions.recordActions;
  const computer = computerFor(null, records.collections(), { ...records.boards(), [path]: board }, today);
  // In a space with people a card is given to one of them; in the personal space a name is typed.
  const team = actions.people?.(path) ?? null;
  const remind = remindOf(card, team, isFinished(board, card), actions.onServer?.(path) ?? false);
  const given = givenTo(card);
  const [sent, setSent] = useState(0);
  const workers = workersOf(card);
  const ctx: ValueContext = {
    records: records.records,
    collection: records.collection,
    openLink: records.openLink,
    openRecord: (field: Field, link: Link) =>
      field.collection && (field.collection.endsWith(BOARD_EXT) ? actions.openCard(field.collection, link.id) : records.show ? records.show(field.collection, link.id) : setOver({ dir: field.collection, id: link.id })),
    used: (field: Field) => usedValues(board.cards.map((each) => each.values?.[field.key])),
  };
  const overCollection = over ? records.collection(over.dir) : null;
  const overRecord = over ? (overCollection?.records.find((r) => r.id === over.id) ?? null) : null;


  const update = (patch: CardPatch) => actions.updateCard(path, card.id, patch);
  const column = board.columns.find((c) => c.id === card.column);
  const phase = card.phase ? board.phases.find((p) => p.id === card.phase) : undefined;
  const noteTitle = card.note ? actions.noteTitle(card.note) : null;
  const columnName = (id: string | null) => (id === null ? '' : (board.columns.find((c) => c.id === id)?.name ?? t('card.removedColumn')));
  const send = () => {
    if (!comment.trim()) return;
    actions.addComment(path, card.id, comment);
    setComment('');
    setSent((n) => n + 1);
  };
  const none = <span className="none">{t('phone.none')}</span>;
  const setValue = (field: Field, value: FieldValue) => update({ values: { [field.key]: value } });
  // A board's field as a row: what is worked out only shows; a tick turns over; a choice is picked
  // from an action sheet, a record from its collection's; the rest is typed in a sheet.
  const fieldRow = (field: Field) => {
    const value = computer.cardValue(path, card, field);
    const links = (Array.isArray(value) ? value : [value]).filter(isLink);
    const shown = isEmpty(value) ? (
      none
    ) : (
      <span className={field.type === 'link' ? 'tx lnk' : 'tx'}>
        {typeof value === 'number'
          ? formatNumber(value, field.format, currencyOf(field.format, card.values))
          : links.length > 0
            ? links.map((link) => link.name || link.code).join(', ')
            : field.type === 'date' && typeof value === 'string'
              ? dateLabel(value, today)
              : valueText(value)}
      </span>
    );
    const label = (
      <>
        {field.label}
        {field.required && <i className="req">*</i>}
      </>
    );
    // A tick is a switch, as on a record's form: on or off, never "None".
    if (field.type === 'checkbox') {
      return (
        <button key={field.key} type="button" className="mb-fr tick" role="switch" aria-checked={value === true} onClick={() => setValue(field, value !== true)}>
          <Icon name={FIELD_ICONS.checkbox} />
          <span className="fl">{label}</span>
          <span className={value === true ? 'mb-sw on' : 'mb-sw'} />
        </button>
      );
    }
    if (isComputed(field.type)) {
      return (
        <div key={field.key} className="mb-fr">
          <Icon name={FIELD_ICONS[field.type]} />
          <span className="fl">{label}</span>
          <span className="val">{shown}</span>
        </div>
      );
    }
    const open = () => {
      if (field.type === 'link' && field.collection) return setLinking(field);
      if (field.type === 'select') {
        return actions.menu(
          NO_POINTER,
          [
            { label: t('collection.none'), icon: 'close', value: isEmpty(value) ? '✓' : undefined, run: () => setValue(field, null) },
            ...(field.options ?? []).map((option) => ({ label: option, icon: 'tag' as const, value: value === option ? '✓' : undefined, run: () => setValue(field, option) })),
          ],
          { icon: 'tag', title: field.label, sub: keyOf(board, card) },
        );
      }
      setEditing(field);
    };
    return <Fragment key={field.key}>{row(FIELD_ICONS[field.type], label, shown, open)}</Fragment>;
  };
  // A row that opens a list has its arrow, as the mockup has them: Status and Phase.
  const row = (icon: IconName, label: ReactNode, value: ReactNode, run: () => void, list = false) => (
    <button type="button" className="mb-fr" onClick={run}>
      <Icon name={icon} />
      <span className="fl">{label}</span>
      <span className="val">
        {value}
        {list && <Icon name="chevron" />}
      </span>
    </button>
  );

  return (
    <div className="mb-cpage">
      <div className="mb-cbody">
        <ParentLine board={board} card={card} onOpen={(id) => actions.openCard(path, id)} />
        <div className="mb-ckey">
          {keyOf(board, card)} · {path.slice(path.lastIndexOf('/') + 1).replace(/\.board\.json$/, '')}
        </div>
        <div className="mb-ctitle">
          <GrowingField value={title} label={t('card.title')} onChange={setTitle} />
        </div>
        {title !== card.title && (
          <div className="mb-cedit">
            <button type="button" onClick={() => setTitle(card.title)}>
              {t('dialog.cancel')}
            </button>
            <button type="button" className="primary" disabled={!title.trim()} onClick={() => update({ title })}>
              {t('card.save')}
            </button>
          </div>
        )}
        {(board.next || board.press) && <DealHead board={board} path={path} card={card} actions={actions} />}
        <div className="mb-form">
          <div className="mb-group">
            {row(
              'board',
              t('card.status'),
              column ? (
                <>
                  <KindMark kind={column.kind} />
                  <span className="tx">{column.name}</span>
                </>
              ) : (
                none
              ),
              () => setPicking('status'),
              true,
            )}
            {board.phasesOn && row('phase', t('card.phase'), phase ? <span className="tx">{phase.name}</span> : none, () => setPicking('phase'), true)}
            {row(
              'flag',
              t('card.priority'),
              card.priority === 4 ? (
                none
              ) : (
                <span className={`prio p${card.priority}`}>
                  <Icon name="flag" />p{card.priority}
                </span>
              ),
              () => actions.menu(NO_POINTER, priorityItems(card.priority, (priority) => update({ priority })), { icon: 'flag', title: t('card.priority') }),
            )}
            {row(
              'tag',
              t('card.labels'),
              card.labels?.length ? (
                <span className="lbls">
                  {card.labels.map((label) => (
                    <LabelChip key={label} path={path} name={label} className="mb-lbl" />
                  ))}
                </span>
              ) : (
                none
              ),
              () => setPicking('labels'),
            )}
            {row('calendar', closes(board) ? t('card.closes') : t('card.due'), card.due ? <span className={dueClass(card.due, today)}>{dueLabel(card.due, today)}</span> : none, () => setPicking('due'))}
            {row(
              'person',
              given.length > 1 ? t('card.assignees') : t('card.assignee'),
              given.length > 0 ? (
                <>
                  <Faces who={given} people={team?.people} />
                  <span className="tx">{given.length > 2 ? t('count.people', { count: given.length }) : <NamesOf who={given} people={team?.people} first={given.length > 1} />}</span>
                </>
              ) : (
                <span className="none">{t('card.unassigned')}</span>
              ),
              () => setPicking('assignee'),
            )}
            {remind && (
              <button type="button" className="mb-fr mb-remind" disabled={remind.ago !== null} onClick={() => actions.remindCard?.(path, card.id)}>
                <Icon name="bell" />
                <span className="fl">{remindLabel(remind)}</span>
              </button>
            )}
            {card.note &&
              row('note', t('phone.from'), <span className="lnk">{noteTitle ?? '?'}</span>, () => {
                if (noteTitle !== null) actions.openNote(card.note!);
              })}
            {(board.fields ?? []).map(fieldRow)}
          </div>
          {workers.length > 0 && (
            <>
              <div className="mb-cap">{t('card.workedOn')}</div>
              <div className="mb-group mb-worked">
                {workers.map((worker) => {
                  const who = { ...(worker.id && { id: worker.id }), ...(worker.name && { name: worker.name }) };
                  return (
                    <div key={workerKey(worker)} className="mb-fr">
                      <WhoOf who={who} people={team?.people} />
                      <span className="fl">
                        <NameOf who={who} people={team?.people} first />
                      </span>
                      <span className="val">{when(worker.at, today)}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div className="mb-cap mb-cpad">{t('card.description')}</div>
        <div className="mb-cdesc">
          <DescriptionBox
            key={card.id}
            home={path}
            card={card}
            team={team}
            viewer={(parent, doc) => actions.descriptionViewer(path, card.id, parent, doc)}
            editor={(parent, doc, onChange, onFiles) => actions.editor(path, parent, doc, onChange, undefined, onFiles)}
            onSave={(description) => update({ description })}
            onFiles={files.add}
            phone
          />
        </div>
        <div className="mb-cap mb-cpad">
          {t('card.attachments')}
          {card.attachments?.length ? ` · ${card.attachments.length}` : ''}
        </div>
        <div className="mb-cfiles">
          <Attachments card={card} today={today} nameOf={(file) => writerText(writerOf(file), team)} attaching={files.attaching} actions={actions.cardFiles(path, card.id)} onAdd={files.add} phone />
        </div>
        {board.blocks?.length ? (
          <div className="mb-cblocks">
            <CardBlocks board={board} path={path} card={card} today={today} actions={actions} onOpen={(source, r) => (records.show ? records.show(source.dir, r.id) : setOver({ dir: source.dir, id: r.id }))} />
          </div>
        ) : (
          <Subtasks
            list={card.subtasks ?? []}
            change={(change) => actions.changeSubtasks(path, card.id, change)}
            complete={(subtask) => actions.completeSubtask(path, card.id, subtask)}
            removed={actions.removedSubtask}
            ask={actions.askSubtask}
            team={team}
            today={today}
            menu={actions.menu}
            place="card"
            cards={cardRows(board, path, card, actions)}
          />
        )}
        {(card.timeline.length > 0 || card.author) && <div className="mb-cap mb-cpad">{t('card.timeline')}</div>}
        <div className="mb-ctl tlog">
          <Timeline board={board} path={path} card={card} team={team} today={today} actions={actions} />
        </div>
      </div>
      <div className="mb-compose">
        <div className="cp-new">
          <DescriptionField key={sent} home={path} value="" hint={t('card.commentHint')} host={commentHost(actions)} attach={false} onChange={setComment} />
          <button type="button" className="go" aria-label={t('card.comment')} disabled={!comment.trim()} onMouseDown={(event) => event.preventDefault()} onClick={send}>
            <Icon name="send" />
          </button>
        </div>
      </div>
      {picking === 'status' && (
        <StatusSheet board={board} title={keyOf(board, card)} current={card.column} onPick={(id) => actions.moveToColumn(path, card.id, id)} onClose={() => setPicking(null)} />
      )}
      {picking === 'phase' && <PhaseSheet board={board} current={card.phase ?? null} onPick={(id) => update({ phase: id })} onClose={() => setPicking(null)} />}
      {picking === 'labels' && <LabelSheet path={path} about={card.title} labels={card.labels ?? []} onChange={(labels) => update({ labels })} onClose={() => setPicking(null)} />}
      {picking === 'due' && <DateSheet title={card.title} current={card.due} today={today} onPick={(due) => update({ due })} onClose={() => setPicking(null)} />}
      {picking === 'assignee' &&
        (team && board.next ? (
          <PeopleSheet about={card.title} team={team} current={card.assignee ?? null} onPick={(assignee) => update({ assignee })} onClose={() => setPicking(null)} />
        ) : team ? (
          <Ticking given={given} onGive={(people) => update(giveTo(people))}>
            {(list) => <PeopleSheet about={card.title} team={team} {...list} onClose={() => setPicking(null)} />}
          </Ticking>
        ) : (
          <AssigneeSheet value={card.assignee?.name ?? ''} onSave={(name) => update({ assignee: name ? { name } : null })} onClose={() => setPicking(null)} />
        ))}
      {editing && <FieldSheet field={editing} value={cardValue(board, card, editing, today)} ctx={ctx} onSave={(next) => setValue(editing, next)} onClose={() => setEditing(null)} />}
      {linking?.collection && (
        <LinkSheet
          field={linking}
          value={cardValue(board, card, linking, today)}
          records={records.records(linking.collection)}
          onChange={(value) => setValue(linking, value)}
          onOpen={
            linking.collection.endsWith(BOARD_EXT)
              ? (link) => {
                  setLinking(null);
                  actions.openCard(linking.collection!, link.id);
                }
              : records.show
                ? (link) => {
                    setLinking(null);
                    records.show!(linking.collection!, link.id);
                  }
                : undefined
          }
          onClose={() => setLinking(null)}
        />
      )}
      {over && overCollection && overRecord && (
        <RecordDialog key={overRecord.id} collection={overCollection} record={overRecord} today={today} actions={records} onClose={() => setOver(null)} />
      )}
    </div>
  );
}

/** A field's icon on a phone, by its type. */
const FIELD_ICONS: { [type in Field['type']]: IconName } = {
  name: 'pen',
  code: 'hash',
  text: 'pen',
  number: 'hash',
  date: 'calendar',
  time: 'clock',
  select: 'tag',
  'multi-select': 'tag',
  checkbox: 'check',
  url: 'link',
  email: 'mail',
  phone: 'person',
  person: 'person',
  link: 'collection',
  formula: 'hash',
  lookup: 'collection',
  rollup: 'hash',
};

/** A field's value typed or picked in a sheet, with Cancel and Save at its top. */
function FieldSheet({ field, value, ctx, onSave, onClose }: {
  field: Field;
  value: FieldValue;
  ctx: ValueContext;
  onSave: (value: FieldValue) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FieldValue>(value);
  const save = (event?: FormEvent) => {
    event?.preventDefault();
    onSave(draft);
    onClose();
  };
  return (
    <Sheet label={field.label} className="mb-create" onClose={onClose}>
      <div className="mb-sh three">
        <button type="button" className="cancel" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <b>{field.label}</b>
        <button type="button" className="ok" onClick={() => save()}>
          {t('card.save')}
        </button>
      </div>
      <form className="mb-form" onSubmit={save}>
        <div className="mb-group mb-fieldin">
          <FieldInput field={field} value={draft} ctx={ctx} autoFocus onChange={setDraft} onEnter={() => save()} />
        </div>
      </form>
    </Sheet>
  );
}
