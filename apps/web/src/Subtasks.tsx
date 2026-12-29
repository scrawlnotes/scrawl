import {
  addDays,
  addSubtask,
  type Board,
  type Card,
  cardsUnder,
  columnOf,
  columnStatus,
  isRowDone,
  keyOf,
  moveSubtask,
  type PersonRef,
  type Priority,
  removeSubtask,
  rowsUnder,
  type Subtask,
  type SubtaskPatch,
  subtaskProgress,
  underProgress,
  type UnderRow,
  updateSubtask,
} from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type DragEvent, type FormEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, useRef, useState } from 'react';
import { isPhone } from './device';
import type { MenuHead, MenuItem } from './dialogs';
import { Icon } from './Icon';
import { AssigneeChip, assigneeLabel, PersonPicker, type SpacePeople, WhoOf } from './People';
import { PeopleSheet } from './PhoneSpaces';
import { DateSheet, priorityItems } from './PhoneTasks';
import { useRightClick } from './rightClick';
import { Sheet } from './sheets';
import { StatusIcon } from './StatusIcon';
import { Composer, dueClass, dueLabel, Grip, IconButton, nextWeek, TitleField } from './Tasks';
import { holdToDrag } from './touchDrag';

// A card's or a record's own subtasks, after the task rows of a list: one level, a box, the title,
// its day and who it is given to; each changed in place, dragged into another order, ticked off.
// The open ones come first in their order, the done ones under Show completed. A card saves them as
// they change; a record's form keeps them with the rest of what is typed, saved by its Save.
// On a card some of them may be cards of their own (design/cards-under.html), in the same list.

/** What a card's list has that a record's does not: the cards under it, and what turns a subtask into one. */
export interface CardRows {
  path: string;
  board: Board;
  card: Card;
  open: (id: string) => void;
  /** Turns subtasks into cards, in their places. */
  turn: (steps: string[]) => void;
  /** Adds a card under this one. */
  add: (title: string) => void;
  /** Puts a line of the list, a subtask or a card, before another; null for the end. */
  move: (row: string, before: string | null) => void;
  /** Asks which card that is there already goes under this one. */
  pick: () => void;
}

export interface SubtasksProps {
  list: Subtask[];
  /** Changes the list. */
  change: (fn: (list: Subtask[]) => Subtask[]) => void;
  /** Ticks one off where that is saved at once, saying so with Undo; without it ticking off is a change like the others. */
  complete?: (id: string) => void;
  /** Where taking one off is saved at once: says so, with what puts it back for Undo. */
  removed?: (undo: () => void) => void;
  /** Where it is saved at once: asks before one is deleted. */
  ask?: (subtask: Subtask, run: () => void) => void;
  /** The people of the space, to give a subtask to; null in the personal space, where none is given. */
  team: SpacePeople | null;
  today: string;
  /** Opens a menu at the pointer; on a phone an action sheet. */
  menu: (event: MouseEvent, items: MenuItem[], head?: MenuHead) => void;
  /** Where it is: a card panel's section, or an element of a record's screen. */
  place: 'card' | 'record';
  /** On a card that can have cards under it: one that is under another has subtasks alone. */
  cards?: CardRows;
  /** On a phone, in a sheet's form, whose parts are set in from its edges already. */
  inSheet?: boolean;
  /** What they are called where they are, and the line that adds one: a goal's Steps, + Add step. */
  title?: string;
  add?: string;
}

/** On a phone, a sheet opened for a subtask: its day or who it is given to. */
type Picking = { id: string; what: 'date' | 'description' | 'person' };

const NO_POINTER = { preventDefault: () => undefined, clientX: 0, clientY: 0 } as unknown as MouseEvent;

export function Subtasks(props: SubtasksProps) {
  return isPhone() ? <PhoneSubtasks {...props} /> : <DesktopSubtasks {...props} />;
}

/** What each subtask's menu and buttons do, the same on a phone and a desktop. */
function useSubtaskActions({ list: shown, change, complete, removed, ask, today }: SubtasksProps) {
  const update = (id: string, patch: SubtaskPatch) => change((list) => updateSubtask(list, id, patch));
  const toggle = (subtask: Subtask) => (!subtask.done && complete ? complete(subtask.id) : update(subtask.id, { done: !subtask.done }));
  const remove = (id: string) => {
    const subtask = shown.find((s) => s.id === id);
    if (ask && subtask) ask(subtask, () => take(id));
    else take(id);
  };
  const take = (id: string) => {
    let gone: { subtask: Subtask; at: number } | null = null;
    change((list) => {
      const at = list.findIndex((s) => s.id === id);
      if (at >= 0) gone = { subtask: list[at]!, at };
      return removeSubtask(list, id);
    });
    const taken = gone as { subtask: Subtask; at: number } | null;
    if (taken && removed) removed(() => change((list) => (list.some((s) => s.id === taken.subtask.id) ? list : [...list.slice(0, taken.at), taken.subtask, ...list.slice(taken.at)])));
  };
  const dateItems = (subtask: Subtask, pick: () => void): MenuItem[] => [
    { label: t('day.today'), run: () => update(subtask.id, { due: today }) },
    { label: t('day.tomorrow'), run: () => update(subtask.id, { due: addDays(today, 1) }) },
    { label: t('tasks.nextWeek'), run: () => update(subtask.id, { due: nextWeek(today) }) },
    { label: t('tasks.pickDate'), run: pick },
    ...(subtask.due ? [{ label: t('tasks.noDate'), run: () => update(subtask.id, { due: null }) }] : []),
  ];
  const priorities = (subtask: Subtask) => priorityItems(subtask.priority, (priority: Priority) => update(subtask.id, { priority }));
  return { update, toggle, remove, dateItems, priorities };
}

/** The lines of the list in their order, open and finished apart; a card dropped is with the finished ones. */
function rowsOf({ list, cards }: SubtasksProps) {
  const rows: UnderRow[] = cards ? rowsUnder(cards.board, cards.card) : list.map((subtask) => ({ id: subtask.id, subtask }));
  const isOpen = (row: UnderRow) => (cards ? isRowDone(cards.board, row) === false : !row.subtask?.done);
  return { open: rows.filter(isOpen), done: rows.filter((row) => !isOpen(row)), progress: cards ? underProgress(cards.board, cards.card) : subtaskProgress(list) };
}

/** What the menu of a card's list does: every subtask into a card, or a card that is there put under it. */
const listItems = (list: Subtask[], cards: CardRows): MenuItem[] => [
  ...(list.length > 0 ? [{ label: t('under.turnAll'), icon: 'board' as const, run: () => cards.turn(list.map((s) => s.id)) }] : []),
  { label: t('under.putHere'), icon: 'under', run: cards.pick },
];

/** The count of a list's subtasks done, for the head of the list. */
function Progress({ done, total }: { done: number; total: number }) {
  if (total === 0) return null;
  return <small title={t('subtasks.progressTitle', { done, total })}>{t('subtasks.progress', { done, total })}</small>;
}

/** How much of a card with cards under it is done, as a thin line: under its list's head, and at the foot of its face on a board. */
export function UnderLine({ board, card }: { board: Board; card: Card }) {
  const { done, total } = underProgress(board, card);
  if (total === 0 || cardsUnder(board, card.id).length === 0) return null;
  return (
    <span className="under-line" aria-hidden="true">
      <i style={{ width: `${(100 * done) / total}%` }} />
    </span>
  );
}

/** How much of what is under a card is done, on its face and its row: 2/5, with a tick once all is; nothing when nothing is under it. */
export function SubtaskCount({ board, card }: { board: Board; card: Card }) {
  const progress = underProgress(board, card);
  if (progress.total === 0) return null;
  return (
    <span className={progress.done === progress.total ? 'stk-count all' : 'stk-count'} title={t('subtasks.progressTitle', progress)}>
      <Icon name="subtask" />
      {t('subtasks.progress', progress)}
    </span>
  );
}

/** Whose a line is, as their face alone. */
const Face = ({ who, team }: { who: PersonRef; team: SpacePeople | null }) => (
  <span title={assigneeLabel(who, team?.people ?? [])}>
    <WhoOf who={who} people={team?.people} />
  </span>
);

// ---------- desktop ----------

/** Where a dragged subtask would go: before this one, or at the end with null. */
type Drop = { before: string | null; line: string | null };

function DesktopSubtasks(props: SubtasksProps) {
  const { list, change, team, today, menu, place } = props;
  const act = useSubtaskActions(props);
  const { cards } = props;
  const right = useRightClick();
  const [adding, setAdding] = useState<'subtask' | 'card' | null>(null);
  const [showDone, setShowDone] = useState(false);
  /** The subtask just turned into a card: its row is lit a moment. */
  const [turned, setTurned] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; description: string } | null>(null);
  const [assigning, setAssigning] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  const pickers = useRef(new Map<string, HTMLInputElement>());

  const { open, done, progress } = rowsOf(props);
  const hasCards = !!cards && cardsUnder(cards.board, cards.card.id).length > 0;
  const turn = (id: string) => {
    setTurned(id);
    cards?.turn([id]);
  };

  const edit = ({ id, title, description = '' }: Subtask) => setEditing({ id, title, description });
  const save = () => {
    if (!editing) return;
    act.update(editing.id, { ...(editing.title.trim() && { title: editing.title }), description: editing.description });
    setEditing(null);
  };
  /** The row closes; what it is in stays. */
  const cancel = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setEditing(null);
  };
  const dateMenu = (event: MouseEvent, subtask: Subtask) => menu(event, act.dateItems(subtask, () => pickers.current.get(subtask.id)?.showPicker()));
  const priorityMenu = (event: MouseEvent, subtask: Subtask) => menu(event, act.priorities(subtask));
  const rowMenu = (event: MouseEvent, subtask: Subtask) => {
    const point = { clientX: event.clientX, clientY: event.clientY, preventDefault: () => undefined } as MouseEvent;
    const anchor = event.currentTarget as HTMLElement;
    menu(event, [
      ...(cards ? [{ label: t('under.turn'), run: () => turn(subtask.id) }] : []),
      { label: t('tasks.dateMenu'), run: () => dateMenu(point, subtask) },
      { label: t('tasks.priorityMenu'), run: () => priorityMenu(point, subtask) },
      ...(team ? [{ label: t('tasks.assignMenu'), run: () => setAssigning({ id: subtask.id, anchor }) }] : []),
      { label: t('tasks.delete'), run: () => act.remove(subtask.id) },
    ]);
  };

  // An open line is dragged by its handle among the open ones; where it would go shows as a line.
  const over = (event: DragEvent<HTMLElement>, index: number) => {
    if (!dragging) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > box.top + box.height / 2;
    const before = after ? (open[index + 1]?.id ?? null) : open[index]!.id;
    setDrop({ before, line: after ? open[index]!.id : `^${open[index]!.id}` });
  };
  const dropHere = (event: DragEvent) => {
    event.preventDefault();
    if (dragging && drop) {
      const id = dragging;
      // Before the next open one; at the end of the open ones, before the first done one.
      const before = drop.before ?? done[0]?.id ?? null;
      if (cards) cards.move(id, before);
      else change((current) => moveSubtask(current, id, before));
    }
    setDragging(null);
    setDrop(null);
  };

  /** How a line looks while one is dragged: lifted itself, or with where the other would go. */
  const dragClass = (id: string) => `${dragging === id ? ' lifted' : ''}${drop?.line === `^${id}` ? ' drop-above' : drop?.line === id ? ' drop-below' : ''}`;
  const grip = (id: string, title: string) => (
    <Grip
      title={t('tasks.drag')}
      onGrab={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', title);
        setDragging(id);
      }}
      onRelease={() => {
        setDragging(null);
        setDrop(null);
      }}
    />
  );

  const cardRow = (card: Card, index: number, { board, path, open: openCard }: CardRows) => {
    const column = columnOf(board, card);
    const finished = index >= open.length;
    return (
      <div
        key={card.id}
        className={`task stk of-card${finished ? ' done' : ''}${dragClass(card.id)}${turned === card.id ? ' found' : ''}`}
        onContextMenu={(event) => right?.card(event, path, card, () => openCard(card.id))}
        onDragOver={finished ? undefined : (event) => over(event, index)}
        onDrop={finished ? undefined : dropHere}
      >
        {!finished && grip(card.id, card.title)}
        <button type="button" className="of-open" onClick={() => openCard(card.id)}>
          {column && <StatusIcon status={columnStatus(board, column)} />}
          <span className="key">{keyOf(board, card)}</span>
          <span className="tt">{card.title}</span>
          <span className="meta">
            {card.due && <span className={dueClass(card.due, today)}>{dueLabel(card.due, today)}</span>}
            <span className="face">{card.assignee && <Face who={card.assignee} team={team} />}</span>
            <span className="col">{column?.name}</span>
          </span>
        </button>
      </div>
    );
  };

  const row = ({ subtask, card }: UnderRow, index: number) => {
    if (card) return cardRow(card, index, cards!);
    const isEditing = editing?.id === subtask.id;
    const className = `task stk${subtask.done ? ' done' : ''}${isEditing ? ' editing' : ''}${dragClass(subtask.id)}`;
    const meta = (subtask.due || subtask.assignee) && (
      <div className="meta">
        {subtask.due && (
          <button type="button" className={dueClass(subtask.due, today)} title={t('tasks.changeDate')} onClick={(event) => dateMenu(event, subtask)}>
            {dueLabel(subtask.due, today)}
          </button>
        )}
        {/* Beside cards, under whose day and face they line up. */}
        {hasCards ? (
          <>
            <span className="face">{subtask.assignee && <Face who={subtask.assignee} team={team} />}</span>
            <span className="col" />
          </>
        ) : (
          subtask.assignee && <AssigneeChip assignee={subtask.assignee} people={team?.people} />
        )}
      </div>
    );
    return (
      <div
        key={subtask.id}
        className={className}
        onContextMenu={isEditing ? undefined : (event) => rowMenu(event, subtask)}
        onDragOver={subtask.done ? undefined : (event) => over(event, index)}
        onDrop={subtask.done ? undefined : dropHere}
        onBlur={isEditing ? (event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && save() : undefined}
      >
        {!subtask.done && !isEditing && grip(subtask.id, subtask.title)}
        <button
          type="button"
          className={`cb p${subtask.priority}`}
          role="checkbox"
          aria-checked={subtask.done}
          aria-label={t(subtask.done ? 'tasks.reopen' : 'tasks.complete', { name: subtask.title })}
          onClick={() => act.toggle(subtask)}
        />
        {isEditing ? (
          <>
            <div className="task-body">
              <TitleField
                className="tt-edit"
                aria-label={t('tasks.subtaskName')}
                autoFocus
                value={editing.title}
                onChange={(title) => setEditing({ ...editing, title })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    save();
                  } else if (event.key === 'Escape') cancel(event);
                }}
              />
              <TitleField
                className="tt-edit desc-edit"
                lines
                aria-label={t('tasks.description')}
                placeholder={t('tasks.description')}
                value={editing.description}
                onChange={(description) => setEditing({ ...editing, description })}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') cancel(event);
                }}
              />
              {meta}
            </div>
            <div className="edit-foot">
              <button type="button" className="ghost" onMouseDown={(event) => event.preventDefault()} onClick={() => setEditing(null)}>
                {t('dialog.cancel')}
              </button>
              <button type="button" className="primary" onMouseDown={(event) => event.preventDefault()} onClick={save}>
                {t('card.save')}
              </button>
            </div>
          </>
        ) : (
          <div className="task-body">
            <div className="stk-nm">
              <button type="button" className="tt" onClick={() => edit(subtask)}>
                {subtask.title}
              </button>
              {subtask.description && (
                <div className="desc" onClick={() => edit(subtask)}>
                  {subtask.description}
                </div>
              )}
            </div>
            {meta}
          </div>
        )}
        <div className="task-actions">
          {cards && (
            <button type="button" className="to-card" onClick={() => turn(subtask.id)}>
              <Icon name="board" />
              {t('under.turn')}
            </button>
          )}
          <IconButton icon="calendar" title={t('tasks.date')} onClick={(event) => dateMenu(event, subtask)} />
          <IconButton icon="flag" title={t('tasks.priority')} onClick={(event) => priorityMenu(event, subtask)} />
          {team && (
            <IconButton
              icon="person"
              title={t('tasks.assignee')}
              onClick={(event) => setAssigning(assigning ? null : { id: subtask.id, anchor: event.currentTarget as HTMLElement })}
            />
          )}
          <button type="button" className="task-more" title={t('tasks.more')} aria-label={t('tasks.more')} onClick={(event) => rowMenu(event, subtask)}>
            ···
          </button>
          <IconButton icon="trash" title={t('tasks.delete')} onClick={() => act.remove(subtask.id)} />
          <input
            ref={(element) => {
              if (element) pickers.current.set(subtask.id, element);
              else pickers.current.delete(subtask.id);
            }}
            className="date-picker"
            type="date"
            aria-label={t('tasks.dueDate')}
            tabIndex={-1}
            value={subtask.due ?? ''}
            onChange={(event) => act.update(subtask.id, { due: event.target.value || null })}
          />
        </div>
      </div>
    );
  };

  const assigned = assigning && list.find((s) => s.id === assigning.id);
  return (
    <div className={`subtasks on-${place}${hasCards ? ' has-cards' : ''}`}>
      {place === 'card' ? (
        <div className="cp-sec stk-head">
          {t('subtasks.title')}
          <Progress {...progress} />
          {cards && (
            <button type="button" className="stk-more" title={t('under.menu')} aria-label={t('under.menu')} onClick={(event) => menu(event, listItems(list, cards))}>
              ···
            </button>
          )}
        </div>
      ) : (
        <div className="blk-h">
          <span>{props.title ?? t('subtasks.title')}</span>
          <Progress {...progress} />
        </div>
      )}
      {cards && <UnderLine board={cards.board} card={cards.card} />}
      <div className="stk-rows" onDragLeave={(event) => !event.currentTarget.contains(event.relatedTarget as Node | null) && setDrop(null)}>
        {open.map(row)}
        {adding ? (
          <Composer
            key={adding}
            placeholder={t(adding === 'card' ? 'board.cardName' : 'tasks.subtaskName')}
            addLabel={t(adding === 'card' ? 'board.addCard' : 'tasks.addSubtask')}
            onAdd={(title) => (adding === 'card' ? cards?.add(title) : change((current) => addSubtask(current, { title })))}
            onClose={() => setAdding(null)}
          />
        ) : (
          <div className="stk-adds">
            <button type="button" className="qa" onClick={() => setAdding('subtask')}>
              {props.add ?? t('subtasks.addRow')}
            </button>
            {cards && (
              <button type="button" className="qa" onClick={() => setAdding('card')}>
                {t('under.addRow')}
              </button>
            )}
          </div>
        )}
        {done.length > 0 && (
          <button type="button" className="qa stk-done" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {t(showDone ? 'tasks.hideCompleted' : 'tasks.showCompleted', { count: done.length })}
          </button>
        )}
        {showDone && done.map((each, i) => row(each, open.length + i))}
      </div>
      {assigning && assigned && team && (
        <PersonPicker
          anchor={assigning.anchor}
          team={team}
          current={assigned.assignee ?? null}
          onPick={(assignee: PersonRef | null) => {
            setAssigning(null);
            act.update(assigned.id, { assignee });
          }}
          onClose={() => setAssigning(null)}
        />
      )}
    </div>
  );
}

// ---------- phone ----------

/** What a subtask's description is written in on a phone: Cancel, Save, and the words. */
function DescriptionSheet({ title, value, onSave, onClose }: { title: string; value: string; onSave: (value: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value);
  return (
    <Sheet label={t('tasks.description')} className="mb-create stk-write" onClose={onClose}>
      <div className="mb-sh three">
        <button type="button" className="cancel" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <b>{t('tasks.description')}</b>
        <button
          type="button"
          className="ok"
          onClick={() => {
            onSave(text);
            onClose();
          }}
        >
          {t('card.save')}
        </button>
      </div>
      <div className="mb-form">
        <div className="mb-cap">{title}</div>
        <div className="mb-group">
          <label className="mb-fr">
            <TitleField className="in" lines autoFocus aria-label={t('tasks.description')} placeholder={t('tasks.description')} value={text} onChange={setText} />
          </label>
        </div>
      </div>
    </Sheet>
  );
}

function PhoneSubtasks(props: SubtasksProps) {
  const { list, change, team, today, menu, inSheet, cards } = props;
  const act = useSubtaskActions(props);
  const [adding, setAdding] = useState<'subtask' | 'card' | null>(null);
  const [typed, setTyped] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [carried, setCarried] = useState<{ id: string; before: string | null } | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const { open, done, progress } = rowsOf(props);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!typed.trim()) return;
    if (adding === 'card') cards?.add(typed);
    else change((current) => addSubtask(current, { title: typed }));
    setTyped('');
  };
  const rename = (event: FormEvent) => {
    event.preventDefault();
    if (editing?.title.trim()) act.update(editing.id, { title: editing.title });
    setEditing(null);
  };
  // A tap on a subtask opens what can be done with it.
  const options = (subtask: Subtask) =>
    menu(
      NO_POINTER,
      [
        ...(cards ? [{ label: t('under.turn'), icon: 'board' as const, run: () => cards.turn([subtask.id]) }] : []),
        { label: t('menu.rename'), icon: 'pen', apart: !!cards, run: () => setEditing({ id: subtask.id, title: subtask.title }) },
        { label: t('tasks.description'), icon: 'note', run: () => setPicking({ id: subtask.id, what: 'description' }) },
        { label: t('tasks.date'), icon: 'calendar', value: subtask.due ? dueLabel(subtask.due, today) : undefined, run: () => setPicking({ id: subtask.id, what: 'date' }) },
        {
          label: t('tasks.priority'),
          icon: 'flag',
          value: subtask.priority < 4 ? `p${subtask.priority}` : undefined,
          run: () => menu(NO_POINTER, act.priorities(subtask), { icon: 'flag', title: t('tasks.priority') }),
        },
        ...(team
          ? [{ label: t('tasks.assignee'), icon: 'person' as const, value: subtask.assignee ? assigneeLabel(subtask.assignee, team.people) : undefined, run: () => setPicking({ id: subtask.id, what: 'person' }) }]
          : []),
        { label: t('tasks.delete'), icon: 'trash', danger: true, run: () => act.remove(subtask.id) },
      ],
      { icon: 'subtask', title: subtask.title },
    );

  // Held, an open line lifts and is carried among the open ones; let go where it was, a subtask's options open.
  const hold = (event: PointerEvent<HTMLElement>, id: string, still?: () => void) => {
    if (editing) return;
    let before: string | null = null;
    holdToDrag(event, {
      element: event.currentTarget,
      onLift: () => setCarried({ id, before: null }),
      onMove: (_x, y) => {
        const others = [...(rows.current?.querySelectorAll<HTMLElement>('[data-open]') ?? [])].filter((el) => el.dataset.open !== id);
        const next = others.find((el) => {
          const box = el.getBoundingClientRect();
          return y < box.top + box.height / 2;
        });
        before = next?.dataset.open ?? null;
        setCarried((prev) => (prev?.id === id && prev.before === before ? prev : { id, before }));
      },
      onDrop: () => {
        const to = before ?? done[0]?.id ?? null;
        if (cards) cards.move(id, to);
        else change((current) => moveSubtask(current, id, to));
        setCarried(null);
      },
      onCancel: () => setCarried(null),
      onStill: () => {
        setCarried(null);
        still?.();
      },
    });
  };
  const carryClass = (id: string) => `${carried?.id === id ? ' lifted' : ''}${carried && carried.id !== id && carried.before === id ? ' drop-above' : ''}`;

  const cardRow = (card: Card, finished: boolean, { board, open: openCard }: CardRows) => {
    const column = columnOf(board, card);
    return (
      <div key={card.id} data-open={finished ? undefined : card.id} className={`mb-fr sub stk of-card${finished ? ' done' : ''}${carryClass(card.id)}`} onPointerDown={finished ? undefined : (event) => hold(event, card.id, () => openCard(card.id))}>
        <button type="button" className="of-open" onClick={() => openCard(card.id)}>
          {column && <StatusIcon status={columnStatus(board, column)} />}
          <span className="in">
            <span className="tx">{card.title}</span>
            <span className="meta">
              <span className="key">{keyOf(board, card)}</span>
              <span>{column?.name}</span>
              {card.due && <span className={dueClass(card.due, today)}>{dueLabel(card.due, today)}</span>}
            </span>
          </span>
          {card.assignee && <Face who={card.assignee} team={team} />}
          <Icon name="chevron" />
        </button>
      </div>
    );
  };

  const row = ({ subtask, card }: UnderRow, finished: boolean) =>
    card ? (
      cardRow(card, finished, cards!)
    ) : editing?.id === subtask.id ? (
      <form key={subtask.id} className="mb-fr add-sub" onSubmit={rename}>
        <TitleField
          className="in"
          autoFocus
          enterKeyHint="done"
          aria-label={t('tasks.subtaskName')}
          value={editing.title}
          onChange={(title) => setEditing({ id: subtask.id, title })}
          onBlur={() => setEditing(null)}
        />
        <button type="submit" className="go" disabled={!editing.title.trim()} onMouseDown={(event) => event.preventDefault()}>
          {t('card.save')}
        </button>
      </form>
    ) : (
      <div
        key={subtask.id}
        data-open={subtask.done ? undefined : subtask.id}
        className={`mb-fr sub stk${subtask.done ? ' done' : ''}${carryClass(subtask.id)}`}
        onPointerDown={subtask.done ? undefined : (event) => hold(event, subtask.id, () => options(subtask))}
      >
        <button
          type="button"
          className={`cb p${subtask.priority}`}
          role="checkbox"
          aria-checked={subtask.done}
          aria-label={t(subtask.done ? 'tasks.reopen' : 'tasks.complete', { name: subtask.title })}
          onClick={() => act.toggle(subtask)}
        />
        <button type="button" className="in" onClick={() => options(subtask)}>
          <span className="tx">{subtask.title}</span>
          {subtask.description && <span className="stk-desc">{subtask.description}</span>}
          {(subtask.due || subtask.assignee) && (
            <span className="meta">
              {subtask.due && <span className={dueClass(subtask.due, today)}>{dueLabel(subtask.due, today)}</span>}
              {subtask.assignee && <AssigneeChip assignee={subtask.assignee} people={team?.people} />}
            </span>
          )}
        </button>
      </div>
    );

  const picked = picking && list.find((s) => s.id === picking.id);
  const group = (
    <div ref={rows} className="mb-group mb-subtasks">
      {open.map((each) => row(each, false))}
      {carried && carried.before === null && <div className="stk-end" />}
      {adding ? (
        <form className="mb-fr add-sub" onSubmit={add}>
          <TitleField
            className="in"
            autoFocus
            enterKeyHint="send"
            aria-label={t(adding === 'card' ? 'board.cardName' : 'tasks.subtaskName')}
            placeholder={t(adding === 'card' ? 'board.cardName' : 'tasks.subtaskName')}
            value={typed}
            onChange={setTyped}
            onBlur={() => !typed.trim() && setAdding(null)}
          />
          <button type="submit" className="go" disabled={!typed.trim()} onMouseDown={(event) => event.preventDefault()}>
            {t('phone.add')}
          </button>
        </form>
      ) : (
        <>
          <button type="button" className="mb-fr add" onClick={() => setAdding('subtask')}>
            <Icon name="plus" />
            <span className="in">{t('tasks.addSubtask')}</span>
          </button>
          {cards && (
            <button type="button" className="mb-fr add" onClick={() => setAdding('card')}>
              <Icon name="plus" />
              <span className="in">{t('board.addCard')}</span>
            </button>
          )}
        </>
      )}
      {done.length > 0 && (
        <button type="button" className="mb-fr add stk-done" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
          <span className="in">{t(showDone ? 'tasks.hideCompleted' : 'tasks.showCompleted', { count: done.length })}</span>
        </button>
      )}
      {showDone && done.map((each) => row(each, true))}
    </div>
  );
  return (
    <>
      <div className={inSheet ? 'mb-cap' : 'mb-cap mb-cpad'}>{props.title ? `${props.title}${progress.total > 0 ? ` · ${progress.done}/${progress.total}` : ''}` : progress.total > 0 ? t('phone.subtasksDone', { done: progress.done, total: progress.total }) : t('subtasks.title')}
        {cards && (
          <button type="button" className="stk-more" aria-label={t('under.menu')} onClick={() => menu(NO_POINTER, listItems(list, cards), { icon: 'subtask', title: t('subtasks.title'), sub: keyOf(cards.board, cards.card) })}>
            ···
          </button>
        )}
      </div>
      {cards && <UnderLine board={cards.board} card={cards.card} />}
      {/* Set in from the page's edges as its fields are; a sheet's form is already. */}
      {inSheet ? group : <div className="mb-form mb-stk">{group}</div>}
      {picking?.what === 'date' && picked && (
        <DateSheet title={picked.title} current={picked.due} today={today} onPick={(due) => act.update(picked.id, { due })} onClose={() => setPicking(null)} />
      )}
      {picking?.what === 'description' && picked && (
        <DescriptionSheet title={picked.title} value={picked.description ?? ''} onSave={(description) => act.update(picked.id, { description })} onClose={() => setPicking(null)} />
      )}
      {picking?.what === 'person' && picked && team && (
        <PeopleSheet about={picked.title} team={team} current={picked.assignee ?? null} onPick={(assignee) => act.update(picked.id, { assignee })} onClose={() => setPicking(null)} />
      )}
    </>
  );
}
