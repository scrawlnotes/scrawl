import { describe, expect, it } from 'vitest';
import { remindedBy } from './activity';
import { addCard, type Board, cardBrief, gaveTo, moveCardToKind, newBoard, parseBoard, remindCard, serializeBoard, updateCard } from './board';
import { byPerson, GIVEN, matchesFilterCard, matchesFilterSubtask, NO_CHOICES } from './filters';
import { noticesFrom } from './notices';
import { type Given, giveTo, givenTo, type PersonRef } from './people';
import { mergeFile } from './sync/merge-files';
import type { Subtask } from './subtasks';

// A card given to several people (design/card-people.html): all alike, in its file, on its
// timeline, in a sync, in Tasks and in what tells them.

const ADA = { id: 'ada', name: 'Ada' };
const BEN = { id: 'ben', name: 'Ben' };
const KEREM = { id: 'kerem', name: 'Kerem' };
const BOT = { id: 'ada:laptop', name: 'Claude Code' };
const at = (minutes: number) => () => new Date(Date.UTC(2026, 11, 30, 9, minutes));
const PATH = '@sp-acmeacme/Launch.board.json';

const made = (...people: PersonRef[]) => addCard(newBoard('Launch', 'software'), { title: 'Venue', ...giveTo(people) }, at(0), ADA, 'x');
const give = (board: Board, minutes: number, ...people: PersonRef[]) => updateCard(board, 'x', giveTo(people), at(minutes), ADA);
const cardOf = (board: Board) => board.cards.find((c) => c.id === 'x')!;
const ids = (item: Given) => givenTo(item).map((ref) => ref.id);

describe('a card given to several people', () => {
  it('keeps them in its file, the first where an older version reads it, each once', () => {
    const read = cardOf(parseBoard(serializeBoard(made(ADA, BEN, KEREM))));
    expect(read).toMatchObject({ assignee: ADA, coassignees: [BEN, KEREM] });
    expect(cardOf(made(ADA))).not.toHaveProperty('coassignees');
    const raw = JSON.parse(serializeBoard(made(ADA, BEN))) as { cards: { assignee?: unknown; coassignees: unknown[] }[] };
    raw.cards[0]!.coassignees.push(ADA, BEN, { id: ' ' });
    expect(ids(cardOf(parseBoard(JSON.stringify(raw))))).toEqual(['ada', 'ben']);
    // An older version that gave it to nobody took off the first alone: the next one is the first.
    delete raw.cards[0]!.assignee;
    raw.cards[0]!.coassignees = [BEN];
    expect(cardOf(parseBoard(JSON.stringify(raw)))).toMatchObject({ assignee: BEN });
  });

  it('is given to one alone by an assignee alone, and to no one by none', () => {
    expect(ids(cardOf(updateCard(made(ADA, BEN), 'x', { assignee: KEREM }, at(1), ADA)))).toEqual(['kerem']);
    expect(cardOf(give(made(ADA, BEN), 1))).not.toHaveProperty('coassignees');
    expect(cardBrief(made(ADA, BEN), cardOf(made(ADA, BEN)))).toContain('Assignees: Ada, Ben');
  });

  it('says on its timeline who was added and who was taken off, once for each change', () => {
    let board = give(made(ADA), 1, ADA, BEN, KEREM);
    board = give(board, 2, KEREM, ADA, BEN);
    board = give(board, 3, ADA, BEN);
    board = give(board, 4, ADA, KEREM);
    board = give(board, 5);
    const said = (b: Board) => cardOf(b).timeline.map((e) => (e.kind === 'assign' ? [gaveTo(e).map((r) => r.name), (e.off ?? []).map((r) => r.name)] : e.kind === 'off' ? ['off', e.off.map((r) => r.name)] : e.kind));
    const all = [
      [['Ada'], []],
      [['Ben', 'Kerem'], []],
      ['off', ['Kerem']],
      [['Kerem'], ['Ben']],
      [[], []],
    ];
    expect(said(board)).toEqual(all);
    expect(said(parseBoard(serializeBoard(board)))).toEqual(all);
  });
});

describe('a card given to several people, in a sync', () => {
  const merged = (base: Board, mine: Board, theirs: Board) => cardOf(parseBoard(mergeFile('board', serializeBoard(base), serializeBoard(mine), serializeBoard(theirs)).text));

  it('keeps who each device added, and takes off who one of them did', () => {
    const base = made(ADA);
    expect(ids(merged(base, give(base, 1, ADA, BEN), give(base, 2, ADA, KEREM))).sort()).toEqual(['ada', 'ben', 'kerem']);
    const two = made(ADA, BEN);
    expect(ids(merged(two, give(two, 1, BEN), give(two, 2, ADA, BEN, KEREM)))).toEqual(['ben', 'kerem']);
  });

  it('leaves a deal the one owner of the later change', () => {
    const base: Board = { ...made(), next: { collection: 'Acme/Activities', day: 'when', done: 'done' } };
    expect(merged(base, give(base, 1, BEN), give(base, 2, KEREM))).toMatchObject({ assignee: KEREM });
    expect(merged(base, give(base, 1, BEN), give(base, 2, KEREM))).not.toHaveProperty('coassignees');
  });
});

describe('a card given to several people, in Tasks', () => {
  const board = made(ADA, BEN);
  const shows = (assignees: string[], me = 'ada') => matchesFilterCard({ ...NO_CHOICES, folders: [], assignees }, PATH, board, cardOf(board), '2026-12-30', me);

  it('is the work of each, and not others’ for one of them', () => {
    expect([shows([GIVEN.me]), shows([GIVEN.me], 'ben'), shows([GIVEN.me], 'kerem')]).toEqual([true, true, false]);
    expect([shows([GIVEN.others]), shows([GIVEN.others], 'kerem')]).toEqual([false, true]);
    expect([shows(['ada']), shows(['ben']), shows(['kerem']), shows([GIVEN.nobody])]).toEqual([true, true, false, false]);
  });

  it('has its subtasks given to no one be the work of each too', () => {
    const subtask = { id: 's', title: 'Call', done: false, priority: 4, due: '2026-12-30', created: '2026-12-30T09:00:00.000Z' } as Subtask;
    const of = (s: Subtask, who: string) => matchesFilterSubtask({ ...NO_CHOICES, folders: [], assignees: [who] }, PATH, s, cardOf(board), '2026-12-30', 'kerem');
    expect([of(subtask, 'ben'), of({ ...subtask, assignee: ADA }, 'ben'), of({ ...subtask, assignee: ADA }, 'ada')]).toEqual([true, false, true]);
  });

  it('is under each of them by person', () => {
    const groups = byPerson([{ title: 'both', ...giveTo([ADA, BEN]) }, { title: 'none', ...giveTo([]) }], (each) => ({ ...each, due: null, priority: 4 as const }), 'ada');
    expect(groups.map(({ who, items }) => [who?.id ?? null, items.map((i) => i.title)])).toEqual([['ben', ['both']], ['ada', ['both']], [null, ['none']]]);
  });
});

describe('a card given to several people, and who is told', () => {
  const told = (before: Board, after: Board) =>
    noticesFrom({ space: 'sp-1', path: PATH, before: serializeBoard(before), after: serializeBoard(after), writer: ADA }).map((notice) => `${notice.kind} ${notice.to}`);

  it('tells only those it is newly given to', () => {
    const board = made(ADA, BEN);
    expect(told(board, give(board, 1, ADA, BEN, KEREM))).toEqual(['assign kerem']);
    expect(told(board, give(board, 1, BEN))).toEqual([]);
  });

  it('reminds everyone but the one who asks, and no agent, each once an hour', () => {
    const board = made(ADA, BEN, BOT);
    const once = remindCard(board, 'x', at(5), ADA);
    expect(cardOf(once).timeline.at(-1)).toMatchObject({ kind: 'remind', to: BEN });
    expect(told(board, once)).toEqual(['remind ben']);
    // One added since is reminded alone; then no one is left to remind.
    const more = give(once, 6, ADA, BEN, KEREM);
    const twice = remindCard(more, 'x', at(7), ADA);
    expect(told(more, twice)).toEqual(['remind kerem']);
    expect(remindCard(twice, 'x', at(8), ADA)).toBe(twice);
    const later = parseBoard(serializeBoard(remindCard(twice, 'x', at(90), ADA)));
    const last = cardOf(later).timeline.at(-1)!;
    expect(last.kind === 'remind' && remindedBy(last).map((ref) => ref.id)).toEqual(['ben', 'kerem']);
    expect(remindCard(moveCardToKind(twice, 'x', 'done', at(89), ADA), 'x', at(90), ADA).cards[0]!.timeline.at(-1)!.kind).toBe('move');
  });
});
