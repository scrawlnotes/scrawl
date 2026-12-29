import { type Board, type Card, gaveTo, isFinished } from './board';
import { givenTo, isAgentId, type PersonRef } from './people';

// What waits on a person (design/agent-tickets.md 3): the cards of their work in a review column,
// left there by an agent, a teammate or themselves, and the cards an agent gave them, wherever
// they are. Tasks shows them first, as it opens, the longest waiting first.

/** A card that waits on the person: who left it to them, what they last said on it, and since when. */
export interface Waiting {
  board: string;
  card: Card;
  /** Who moved it to review, or gave it to them. */
  by: PersonRef;
  /** That one's last comment on it, as written; null when they wrote none. */
  said: string | null;
  /** When it came to review, or was given to them. */
  since: string;
  /** Given to them by an agent, not in review. */
  gave: boolean;
}

/**
 * The cards of `boards` that wait on the person `me`: those not finished in a review column, and
 * those given to `me` by an agent, the longest waiting first. `boards` is the person's work
 * already, as Tasks shows it as it opens.
 */
export function waitingOnYou(boards: Record<string, Board>, me: string | undefined): Waiting[] {
  const found: Waiting[] = [];
  for (const [path, board] of Object.entries(boards)) {
    for (const card of board.cards) {
      if (isFinished(board, card)) continue;
      const latest = [...card.timeline].reverse();
      const review = board.columns.find((each) => each.id === card.column)?.kind === 'review';
      const isMe = (ref: PersonRef) => ref.id === me;
      const given = latest.find((each) => each.kind === 'assign' && gaveTo(each).some(isMe));
      const gave = !review && !!me && givenTo(card).some(isMe) && isAgentId(given?.byId);
      if (!review && !gave) continue;
      const left = review ? latest.find((each) => each.kind === 'move' && each.to === card.column) : given;
      const by: PersonRef = left ? { ...(left.byId && { id: left.byId }), ...(left.by && { name: left.by }) } : (card.author ?? {});
      const theirs = (each: { by?: string; byId?: string }) => (by.id ? each.byId === by.id : !!by.name && each.by === by.name);
      const said = latest.find((each) => each.kind === 'comment' && theirs(each));
      found.push({ board: path, card, by, said: said?.kind === 'comment' ? said.text : null, since: left?.at ?? card.updated, gave });
    }
  }
  return found.sort((a, b) => a.since.localeCompare(b.since));
}

/** The boards without the cards that wait: Tasks shows those once, in Waiting on you. */
export function withoutWaiting(boards: Record<string, Board>, waiting: readonly Waiting[]): Record<string, Board> {
  if (waiting.length === 0) return boards;
  const out = { ...boards };
  for (const path of new Set(waiting.map((each) => each.board))) {
    const ids = new Set(waiting.filter((each) => each.board === path).map((each) => each.card.id));
    out[path] = { ...boards[path]!, cards: boards[path]!.cards.filter((card) => !ids.has(card.id)) };
  }
  return out;
}
