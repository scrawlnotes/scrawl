import { actorIn, type By, stampOf, workedBy } from './activity';
import { addCard, type Board, type Card, columnOf, firstColumn, isFinished, updateCard } from './board';
import type { Subtask } from './subtasks';

// Cards under a card (design/cards-under.html): a big piece of work and what is followed on its
// own in it. One under another is a card like any other that says whose it is by `parent`; the big
// one has nothing of its own but what is under it. One level, on one board. Its plain subtasks and
// the cards under it make one list, in the order `rows` keeps on the big card. Everything here is a
// pure function over the board value.

type Clock = () => Date;

interface Ties {
  parents: Map<string, Card>;
  under: Map<string, Card[]>;
}

/** Who is under whom on a board, worked out once for each board value: every card on screen asks. */
const known = new WeakMap<Board, Ties>();

function tiesOf(board: Board): Ties {
  const had = known.get(board);
  if (had) return had;
  const byId = new Map(board.cards.map((card) => [card.id, card]));
  const above = (card: Card) => (card.parent && card.parent !== card.id ? byId.get(card.parent) : undefined);
  const ties: Ties = { parents: new Map(), under: new Map() };
  for (const card of board.cards) {
    const parent = above(card);
    // One level, also when two devices made more of it: what is under a card that is under another itself is under none.
    if (!parent || above(parent)) continue;
    ties.parents.set(card.id, parent);
    ties.under.set(parent.id, [...(ties.under.get(parent.id) ?? []), card]);
  }
  known.set(board, ties);
  return ties;
}

/** The big card a card is under; none when it is under none, or that one is deleted. */
export const parentOf = (board: Board, card: Pick<Card, 'id'>): Card | undefined => tiesOf(board).parents.get(card.id);

/** The cards under a card, in no order; `rowsUnder` has them in theirs. */
export const cardsUnder = (board: Board, id: string): readonly Card[] => tiesOf(board).under.get(id) ?? [];

/** One line under a card: a small step to tick off, or a card of its own. */
export type UnderRow = { id: string; subtask: Subtask; card?: undefined } | { id: string; card: Card; subtask?: undefined };

/** What is under a card in its order: the plain subtasks and the cards together; what `rows` does not name comes last. */
export function rowsUnder(board: Board, card: Card): UnderRow[] {
  const cards = [...cardsUnder(board, card.id)].sort((a, b) => a.key - b.key);
  const rows: UnderRow[] = [...(card.subtasks ?? []).map((subtask) => ({ id: subtask.id, subtask })), ...cards.map((each) => ({ id: each.id, card: each }))];
  if (cards.length === 0 || !card.rows) return rows;
  const at = new Map(card.rows.map((id, i) => [id, i]));
  const last = card.rows.length;
  return rows.sort((a, b) => (at.get(a.id) ?? last) - (at.get(b.id) ?? last));
}

/** Whether a line under a card is done; null for a dropped card, which counts as neither. */
export function isRowDone(board: Board, row: UnderRow): boolean | null {
  if (row.subtask) return row.subtask.done;
  const kind = columnOf(board, row.card)?.kind;
  return kind === 'dropped' ? null : kind === 'done';
}

/** How much of what is under a card is done, of how many: plain subtasks and cards together. */
export function underProgress(board: Board, card: Card): { done: number; total: number } {
  const marks = rowsUnder(board, card).map((row) => isRowDone(board, row));
  return { done: marks.filter((mark) => mark === true).length, total: marks.filter((mark) => mark !== null).length };
}

/** Whether a card with cards under it has them all done, and its steps, while it is not finished itself. */
export function isReadyToFinish(board: Board, card: Card): boolean {
  const { done, total } = underProgress(board, card);
  return cardsUnder(board, card.id).length > 0 && total > 0 && done === total && !isFinished(board, card);
}

/** Whether a card can go under another: not one with cards under it, nor under one that is under another. */
export const canGoUnder = (board: Board, card: Pick<Card, 'id'>, to: Pick<Card, 'id'>): boolean =>
  card.id !== to.id && cardsUnder(board, card.id).length === 0 && !parentOf(board, to) && board.cards.some((c) => c.id === to.id);

/** A card with the order of what is under it as given; without any, the field is left out. */
function withRows(card: Card, rows: string[] | undefined): Card {
  const { rows: _old, ...rest } = card;
  return rows?.length ? { ...rest, rows } : rest;
}

/** Puts a card under another, last there, or with null takes it out. It keeps its column, its day and whose it is. */
export function putUnder(board: Board, id: string, to: string | null, now: Clock = () => new Date(), by?: By): Board {
  const card = board.cards.find((c) => c.id === id);
  if (!card || (card.parent ?? null) === to || (to !== null && !canGoUnder(board, card, { id: to }))) return board;
  const stamp = now().toISOString();
  return {
    ...board,
    cards: board.cards.map((c) => {
      if (c.id === id) {
        const { parent: _old, ...rest } = c;
        return workedBy({ ...rest, ...(to && { parent: to }), updated: stamp }, actorIn(by), stamp);
      }
      if (c.id === to) return { ...withRows(c, [...rowsUnder(board, c).map((row) => row.id), id]), updated: stamp };
      return c.id === card.parent && c.rows ? { ...withRows(c, c.rows.filter((each) => each !== id)), updated: stamp } : c;
    }),
  };
}

/** Moves what is under a card to just before another line of it, or to the end with null. */
export function moveUnder(board: Board, id: string, row: string, before: string | null, now: Clock = () => new Date(), by?: By): Board {
  const card = board.cards.find((c) => c.id === id);
  if (!card || row === before) return board;
  const was = rowsUnder(board, card).map((each) => each.id);
  const rest = was.filter((each) => each !== row);
  const at = before === null ? rest.length : rest.indexOf(before);
  if (rest.length === was.length || at === -1) return board;
  const rows = [...rest.slice(0, at), row, ...rest.slice(at)];
  // The steps keep the same order in their own list, which is all an older version reads.
  const subtasks = rows.flatMap((each) => card.subtasks?.find((s) => s.id === each) ?? []);
  const moved = updateCard(board, id, { subtasks }, now, by);
  return cardsUnder(board, id).length === 0 ? moved : { ...moved, cards: moved.cards.map((c) => (c.id === id ? withRows(c, rows) : c)) };
}

/**
 * Turns steps of a card into cards under it. Each keeps its name, day, priority, who it is given to
 * and its place among the others, and lands in the board's first column, one ticked off in its
 * first done column. It keeps its id too: two devices that turn the same one make one card, not two.
 */
export function turnIntoCards(board: Board, id: string, steps: readonly string[], now: Clock = () => new Date(), by?: By): Board {
  const parent = board.cards.find((c) => c.id === id);
  if (!parent || parentOf(board, parent)) return board;
  const turned = (parent.subtasks ?? []).filter((s) => steps.includes(s.id) && !board.cards.some((c) => c.id === s.id));
  if (turned.length === 0) return board;
  const stamp = now().toISOString();
  const rows = rowsUnder(board, parent).map((row) => row.id);
  const added = turned.reduce(
    (next, step) =>
      addCard(
        next,
        {
          title: step.title,
          description: step.description,
          column: step.done ? firstColumn(board, 'done')?.id : undefined,
          phase: parent.phase ?? null,
          priority: step.priority,
          due: step.due,
          assignee: step.assignee,
        },
        now,
        by,
        step.id,
      ),
    board,
  );
  const made = new Map(turned.map((step) => [step.id, step]));
  return {
    ...added,
    cards: added.cards.map((c) => {
      const step = made.get(c.id);
      if (step) return { ...c, parent: id, completed: c.completed && (step.completed ?? c.completed), timeline: [{ id: crypto.randomUUID(), at: stamp, ...stampOf(actorIn(by)), kind: 'turned' as const, from: id }] };
      if (c.id !== id) return c;
      const { subtasks: _old, ...rest } = c;
      const left = (c.subtasks ?? []).filter((s) => !made.has(s.id));
      return workedBy({ ...withRows(rest, rows), ...(left.length > 0 && { subtasks: left }), updated: stamp }, actorIn(by), stamp);
    }),
  };
}

/** Undoes `turnIntoCards`: the cards made go and the steps are back in their places on the card, as it was then. */
export function turnBack(board: Board, was: Card, steps: readonly string[], now: Clock = () => new Date()): Board {
  return {
    ...board,
    cards: board.cards
      .filter((c) => !steps.includes(c.id))
      .map((c) => {
        if (c.id !== was.id) return c;
        const old = was.subtasks ?? [];
        const subtasks = [
          ...old.flatMap((s) => (steps.includes(s.id) ? s : (c.subtasks?.find((each) => each.id === s.id) ?? []))),
          ...(c.subtasks ?? []).filter((s) => !old.some((each) => each.id === s.id)),
        ];
        return { ...withRows(c, was.rows), subtasks, updated: now().toISOString() };
      }),
  };
}
