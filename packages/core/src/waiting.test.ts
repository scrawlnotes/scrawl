import { describe, expect, it } from 'vitest';
import { addCard, addComment, moveCardToKind, newBoard, updateCard } from './board';
import { waitingOnYou, withoutWaiting } from './waiting';

const KAAN = { id: 'kaan', name: 'Kaan Arslan' };
const MERT = { id: 'mert', name: 'Mert Kaya' };
const CLAUDE = { id: 'kaan:pc', name: 'Claude Code (KAAN-PC)' };
const WEB = { id: 'kaan:web', name: 'Claude' };
const at = (hour: number) => () => new Date(Date.UTC(2026, 11, 7, hour));

function roadmap() {
  let n = 0;
  return newBoard('Roadmap', 'software', () => `c${++n}`);
}

describe('waitingOnYou', () => {
  it('has the cards in review and the ones an agent gave you, who left each and what they last said, the longest waiting first', () => {
    let board = roadmap();
    // Claude left ROA-1 in review with a question; Mert put ROA-2 there for a look; Claude on the web gave Kaan ROA-3.
    board = addCard(board, { title: 'Invite link', assignee: CLAUDE }, at(1), KAAN, 'a');
    board = addComment(board, 'a', 'Started on the picker.', at(2), CLAUDE, 'c1');
    board = addComment(board, 'a', 'One week or 30 days?', at(4), CLAUDE, 'c2');
    board = moveCardToKind(board, 'a', 'review', at(5), CLAUDE);
    board = addCard(board, { title: 'Booking review', assignee: KAAN }, at(1), MERT, 'b');
    board = moveCardToKind(board, 'b', 'review', at(3), MERT);
    board = addCard(board, { title: 'SMS words', column: board.columns[1]!.id }, at(1), KAAN, 'c');
    board = updateCard(board, 'c', { assignee: KAAN }, at(6), WEB);
    const found = waitingOnYou({ 'Roadmap.board.json': board }, 'kaan');
    expect(found.map((each) => [each.card.id, each.by.id, each.said, each.gave])).toEqual([
      ['b', 'mert', null, false],
      ['a', 'kaan:pc', 'One week or 30 days?', false],
      ['c', 'kaan:web', null, true],
    ]);
    expect(found[0]!.since).toBe(at(3)().toISOString());
  });

  it('leaves out what is finished, what a person gave you outside review, and the cards of others it is not given', () => {
    let board = roadmap();
    board = addCard(board, { title: 'Done one', assignee: CLAUDE }, at(1), KAAN, 'a');
    board = moveCardToKind(board, 'a', 'done', at(2), CLAUDE);
    board = addCard(board, { title: 'From Mert' }, at(1), KAAN, 'b');
    board = updateCard(board, 'b', { assignee: KAAN }, at(2), MERT);
    board = addCard(board, { title: 'For Mert' }, at(1), KAAN, 'c');
    board = updateCard(board, 'c', { assignee: MERT }, at(2), WEB);
    expect(waitingOnYou({ 'Roadmap.board.json': board }, 'kaan')).toEqual([]);
  });

  it('takes the waiting cards out of the boards, the others left as they are', () => {
    let board = roadmap();
    board = addCard(board, { title: 'Review me', assignee: KAAN }, at(1), KAAN, 'a');
    board = moveCardToKind(board, 'a', 'review', at(2), MERT);
    board = addCard(board, { title: 'Plain' }, at(1), KAAN, 'b');
    const boards = { 'Roadmap.board.json': board, 'Other.board.json': roadmap() };
    const rest = withoutWaiting(boards, waitingOnYou(boards, 'kaan'));
    expect(rest['Roadmap.board.json']!.cards.map((card) => card.id)).toEqual(['b']);
    expect(rest['Other.board.json']).toBe(boards['Other.board.json']);
    expect(withoutWaiting(boards, [])).toBe(boards);
  });
});
