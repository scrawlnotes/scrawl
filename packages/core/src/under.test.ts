import { describe, expect, it } from 'vitest';
import { addCard, type Board, type Card, cardBrief, moveCardToKind, newBoard, parseBoard, removeCard, serializeBoard, updateCard } from './board';
import { cardMatches, NO_CHOICES } from './filters';
import { cardPiece, putBackCard } from './pieces';
import { mergeFile } from './sync/merge-files';
import { canGoUnder, cardsUnder, isReadyToFinish, moveUnder, parentOf, putUnder, rowsUnder, turnBack, turnIntoCards, underProgress } from './under';

const at = (minute: number) => () => new Date(Date.UTC(2026, 11, 29, 9, minute));
const ADA = { id: 'ada', name: 'Ada' };

/** A board with a big card of four steps, `big`, and an ordinary one, `other`. */
function start(): Board {
  let n = 0;
  let board = newBoard('Studio', 'software', () => `c${++n}`);
  board = addCard(board, { title: 'Test automation', subtasks: [{ title: 'one' }, { title: 'two', due: '2027-01-05', priority: 2, assignee: ADA }, { title: 'three' }, { title: 'four' }] }, at(0), ADA, 'big');
  board = addCard(board, { title: 'Price page' }, at(1), ADA, 'other');
  const names = ['one', 'two', 'three', 'four'];
  return { ...board, cards: board.cards.map((c) => (c.subtasks ? { ...c, subtasks: c.subtasks.map((s, i) => ({ ...s, id: names[i]!, ...(i === 2 && { done: true, completed: at(2)().toISOString() }) })) } : c)) };
}
const card = (board: Board, id: string): Card => board.cards.find((c) => c.id === id)!;
const titles = (board: Board, id = 'big') => rowsUnder(board, card(board, id)).map((row) => (row.card ? `[${row.card.title}]` : row.subtask.title));
/** Written to its file and read back, as the app always does. */
const through = (board: Board) => parseBoard(serializeBoard(board));

describe('turning steps into cards', () => {
  it('keeps what a step has and its place, and starts it in the first column', () => {
    const board = through(turnIntoCards(start(), 'big', ['two'], at(5), ADA));
    expect(titles(board)).toEqual(['one', '[two]', 'three', 'four']);
    const two = card(board, 'two');
    expect(two).toMatchObject({ parent: 'big', key: 3, column: board.columns[0]!.id, due: '2027-01-05', priority: 2, assignee: ADA, completed: null });
    expect(two.timeline).toMatchObject([{ kind: 'turned', from: 'big', by: 'Ada' }]);
    expect(card(board, 'big').subtasks!.map((s) => s.id)).toEqual(['one', 'three', 'four']);
  });

  it('puts one ticked off in Done, done when it was', () => {
    const board = turnIntoCards(start(), 'big', ['three'], at(5), ADA);
    expect(board.columns.find((c) => c.id === card(board, 'three').column)!.kind).toBe('done');
    expect(card(board, 'three').completed).toBe(at(2)().toISOString());
  });

  it('gives the card the phase of the big one, or none as it has', () => {
    let board = start();
    board = { ...board, phases: [{ id: 'p1', name: 'One', state: 'current' }, { id: 'p2', name: 'Two', state: 'upcoming' }] };
    board = updateCard(board, 'big', { phase: 'p2' }, at(3));
    board = turnIntoCards(board, 'big', ['one'], at(5));
    expect(card(board, 'one').phase).toBe('p2');
    expect(card(addCard(board, { title: 'New', parent: 'big' }, at(6), undefined, 'new'), 'new').phase).toBe('p2');
    expect(card(turnIntoCards(updateCard(board, 'big', { phase: null }), 'big', ['two']), 'two').phase).toBeUndefined();
  });

  it('is undone: the steps are back where they were, with what changed since', () => {
    const before = start();
    const all = ['one', 'two', 'three', 'four'];
    let board = turnIntoCards(before, 'big', all, at(5), ADA);
    expect(cardsUnder(board, 'big')).toHaveLength(4);
    expect(card(board, 'big').subtasks).toBeUndefined();
    board = turnBack(board, card(before, 'big'), all, at(6));
    expect(titles(through(board))).toEqual(all);
    expect(board.cards.map((c) => c.id)).toEqual(['big', 'other']);
    expect(card(board, 'big').rows).toBeUndefined();
  });

  it('leaves a card under another with its steps: one level', () => {
    let board = turnIntoCards(start(), 'big', ['one'], at(5));
    board = updateCard(board, 'one', { subtasks: [{ id: 's', title: 'step', done: false, priority: 4, due: null, created: '', completed: null }] });
    expect(turnIntoCards(board, 'one', ['s'])).toBe(board);
  });
});

describe('putting a card under another', () => {
  it('goes last there and comes out again', () => {
    let board = through(putUnder(start(), 'other', 'big', at(5), ADA));
    expect(titles(board)).toEqual(['one', 'two', 'three', 'four', '[Price page]']);
    expect(parentOf(board, card(board, 'other'))?.id).toBe('big');
    board = putUnder(board, 'other', null, at(6), ADA);
    expect(parentOf(board, card(board, 'other'))).toBeUndefined();
    expect(card(board, 'other').parent).toBeUndefined();
    expect(card(board, 'big').rows).toEqual(['one', 'two', 'three', 'four']);
  });

  it('is one level: not under itself, one that is under another, nor with cards of its own', () => {
    const board = addCard(putUnder(start(), 'other', 'big'), { title: 'Third' }, at(2), undefined, 'third');
    expect(canGoUnder(board, { id: 'third' }, { id: 'big' })).toBe(true);
    for (const [id, to] of [['big', 'big'], ['third', 'other'], ['big', 'third'], ['third', 'gone']] as const) {
      expect(canGoUnder(board, { id }, { id: to })).toBe(false);
      expect(putUnder(board, id, to)).toBe(board);
    }
  });

  it('reads deeper ties, made by two devices at once, as one level', () => {
    const board = addCard(putUnder(start(), 'other', 'big'), { title: 'Third' }, at(2), undefined, 'third');
    const deep = { ...board, cards: board.cards.map((c) => (c.id === 'third' ? { ...c, parent: 'other' } : c)) };
    expect(parentOf(deep, { id: 'third' })).toBeUndefined();
    expect(parentOf(deep, { id: 'other' })?.id).toBe('big');
    const loop = { ...board, cards: board.cards.map((c) => (c.id === 'big' ? { ...c, parent: 'other' } : c)) };
    expect(loop.cards.map((c) => parentOf(loop, c))).toEqual([undefined, undefined, undefined]);
  });

  it('stays when the big one is deleted, and is under it again once it is back', () => {
    const board = turnIntoCards(start(), 'big', ['two'], at(5));
    const piece = cardPiece(board, 'big')!;
    const gone = through(removeCard(board, 'big'));
    expect(parentOf(gone, card(gone, 'two'))).toBeUndefined();
    expect(titles(putBackCard(gone, piece))).toEqual(['one', '[two]', 'three', 'four']);
  });
});

describe('what is under a card', () => {
  it('is put in another order, steps and cards alike', () => {
    let board = turnIntoCards(start(), 'big', ['two'], at(5));
    board = through(moveUnder(board, 'big', 'four', 'two', at(6)));
    expect(titles(board)).toEqual(['one', 'four', '[two]', 'three']);
    expect(card(board, 'big').subtasks!.map((s) => s.id)).toEqual(['one', 'four', 'three']);
    expect(titles(moveUnder(board, 'big', 'one', null, at(7)))).toEqual(['four', '[two]', 'three', 'one']);
    // Without cards the order is the steps' own, as an older version keeps it.
    const plain = moveUnder(start(), 'big', 'four', 'one');
    expect(titles(plain)).toEqual(['four', 'one', 'two', 'three']);
    expect(card(plain, 'big').rows).toBeUndefined();
  });

  it('counts steps and cards together, a dropped card not at all', () => {
    let board = turnIntoCards(start(), 'big', ['one', 'two'], at(5));
    expect(underProgress(board, card(board, 'big'))).toEqual({ done: 1, total: 4 });
    board = moveCardToKind(board, 'one', 'done');
    expect(underProgress(board, card(board, 'big'))).toEqual({ done: 2, total: 4 });
    board = { ...board, columns: [...board.columns, { id: 'no', name: 'Canceled', kind: 'dropped' }] };
    board = moveCardToKind(board, 'two', 'dropped');
    expect(underProgress(board, card(board, 'big'))).toEqual({ done: 2, total: 3 });
    expect(isReadyToFinish(board, card(board, 'big'))).toBe(false);
    board = updateCard(board, 'big', { subtasks: card(board, 'big').subtasks!.map((s) => ({ ...s, done: true })) });
    expect(isReadyToFinish(board, card(board, 'big'))).toBe(true);
    expect(isReadyToFinish(moveCardToKind(board, 'big', 'done'), card(board, 'big'))).toBe(true);
    const finished = moveCardToKind(board, 'big', 'done');
    expect(isReadyToFinish(finished, card(finished, 'big'))).toBe(false);
  });

  it('is what a board filtered to it shows, and is said in briefs', () => {
    const board = turnIntoCards(start(), 'big', ['two'], at(5));
    const shown = board.cards.filter((c) => cardMatches({ ...NO_CHOICES, under: ['big'] }, board, c, '2026-12-29'));
    expect(shown.map((c) => c.id)).toEqual(['two']);
    expect(cardBrief(board, card(board, 'two'))).toContain('- Part of: STU-1 Test automation');
    expect(cardBrief(board, card(board, 'big'))).toContain('- [ ] one\n- [ ] STU-3 two · Backlog (due 2027-01-05) (p2)\n- [x] three');
  });
});

describe('two devices', () => {
  const merge = (base: Board, mine: Board, theirs: Board) => {
    const [b, m, t] = [base, mine, theirs].map(serializeBoard) as [string, string, string];
    const { text } = mergeFile('board', b, m, t);
    expect(mergeFile('board', b, t, m).text).toBe(text);
    return parseBoard(text);
  };

  it('that turn the same step make one card of it', () => {
    const base = start();
    const board = merge(base, turnIntoCards(base, 'big', ['two'], at(5)), turnIntoCards(base, 'big', ['two', 'four'], at(6)));
    expect(titles(board)).toEqual(['one', '[two]', 'three', '[four]']);
    expect(new Set(board.cards.map((c) => c.key)).size).toBe(board.cards.length);
  });

  it('one turning a step the other changed have the card alone', () => {
    const base = start();
    const renamed = updateCard(base, 'big', { subtasks: card(base, 'big').subtasks!.map((s) => (s.id === 'two' ? { ...s, title: 'second' } : s)) }, at(6));
    expect(titles(merge(base, turnIntoCards(base, 'big', ['two'], at(5)), renamed))).toEqual(['one', '[two]', 'three', 'four']);
  });
});
