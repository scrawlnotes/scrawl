import { describe, expect, it } from 'vitest';
import {
  asksAnything,
  choosesAnything,
  endOfWeek,
  type FilterChoices,
  filterName,
  filterTasks,
  GIVEN,
  loadFilters,
  matchesFilter,
  NO_CHOICES,
  parseFilters,
  readChoices,
  saveFilters,
  serializeFilters,
  taskMatches,
  taskPicks,
  clearPresetFilters,
  byPerson,
  isOpening,
  matchesFilterSubtask,
  TASKS_OPENING,
  undatedByPlace,
} from './filters';
import { MemoryFs } from './fs';
import { addTask, type Task, updateTask } from './tasks';

const now = () => new Date('2026-10-05T12:00:00.000Z');
// A Wednesday.
const today = '2026-10-07';
const all: FilterChoices = { due: 'any', priorities: [], folders: [], text: '' };
const all0 = (): FilterChoices => ({ ...all });

function task(id: string, extra: Partial<Task> = {}): Task {
  return { ...addTask([], { title: id }, now, id)[0]!, ...extra };
}

describe('filters', () => {
  it('ends the week on Sunday', () => {
    expect(endOfWeek('2026-10-05')).toBe('2026-10-11');
    expect(endOfWeek('2026-10-07')).toBe('2026-10-11');
    expect(endOfWeek('2026-10-11')).toBe('2026-10-11');
  });

  it('picks open tasks by when they are due, overdue ones counting as due by today', () => {
    const due = (d: string | null) => task('t', { due: d });
    const on = (rule: FilterChoices['due'], d: string | null) => matchesFilter({ ...all, due: rule }, 'Work/T.tasks.json', due(d), today);
    expect(on('overdue', '2026-10-06')).toBe(true);
    expect(on('overdue', today)).toBe(false);
    expect(on('today', '2026-10-01')).toBe(true);
    expect(on('today', '2026-10-08')).toBe(false);
    expect(on('week', '2026-10-11')).toBe(true);
    expect(on('week', '2026-10-12')).toBe(false);
    expect(on('next7', '2026-10-13')).toBe(true);
    expect(on('next7', '2026-10-14')).toBe(false);
    expect(on('none', null)).toBe(true);
    expect(on('none', today)).toBe(false);
    expect(matchesFilter(all, 'Work/T.tasks.json', task('done', { done: true }), today)).toBe(false);
  });

  it('picks by priority, by folder with the folders inside it, and by text in the title or description', () => {
    const list = 'Work/Client/Tasks.tasks.json';
    const t1 = { ...updateTask([task('Call the bank')], 'Call the bank', { priority: 1, description: 'About the LOAN' }, now)[0]! };
    expect(matchesFilter({ ...all, priorities: [1, 2] }, list, t1, today)).toBe(true);
    expect(matchesFilter({ ...all, priorities: [4] }, list, t1, today)).toBe(false);
    expect(matchesFilter({ ...all, folders: ['Work'] }, list, t1, today)).toBe(true);
    expect(matchesFilter({ ...all, folders: ['Home', 'Inbox'] }, list, t1, today)).toBe(false);
    // The personal space as a whole: its top and every folder in it, but no other space.
    expect(matchesFilter({ ...all, folders: [''] }, 'Inbox.tasks.json', t1, today)).toBe(true);
    expect(matchesFilter({ ...all, folders: [''] }, list, t1, today)).toBe(true);
    expect(matchesFilter({ ...all, folders: [''] }, '@sp-acmeacme/Sales/Leads.tasks.json', t1, today)).toBe(false);
    expect(matchesFilter({ ...all, folders: ['@sp-acmeacme'] }, '@sp-acmeacme/Sales/Leads.tasks.json', t1, today)).toBe(true);
    expect(matchesFilter({ ...all, text: 'loan' }, list, t1, today)).toBe(true);
    expect(matchesFilter({ ...all, text: 'bank' }, list, t1, today)).toBe(true);
    expect(matchesFilter({ ...all, text: 'groceries' }, list, t1, today)).toBe(false);
  });

  it('groups what it shows by list, by due day with the undated last, then by priority', () => {
    const lists = {
      'Work/A.tasks.json': [task('later', { due: '2026-10-09' }), task('undated', { priority: 1 }), task('soon-p2', { due: today, priority: 2 }), task('soon-p1', { due: today, priority: 1 })],
      'Home/B.tasks.json': [task('done', { done: true })],
      'Inbox.tasks.json': [task('inbox')],
    };
    expect(filterTasks(all, lists, today).map((g) => [g.list, g.tasks.map((t) => t.id)])).toEqual([
      ['Work/A.tasks.json', ['soon-p1', 'soon-p2', 'later', 'undated']],
      ['Inbox.tasks.json', ['inbox']],
    ]);
  });

  it('names a filter after what it picks', () => {
    expect(filterName({ ...all, due: 'week', priorities: [2, 1] })).toBe('This week · p1, p2');
    expect(filterName({ ...all, priorities: [4], folders: ['Work/Client'], text: ' loan ' })).toBe('No priority · Client · “loan”');
    expect(filterName(all)).toBe('All open tasks');
  });

  it('round-trips through its file and skips what it cannot use', async () => {
    const fs = new MemoryFs();
    const filters = [{ id: 'f', name: 'This week · p1', due: 'week' as const, priorities: [1 as const], folders: [], text: '' }];
    await saveFilters(fs, filters);
    expect(await loadFilters(fs)).toEqual(filters);
    expect(await loadFilters(new MemoryFs())).toEqual([]);
    const broken = JSON.stringify({ filters: [null, { id: 'x' }, { id: 'y', name: 'Y', due: 'someday', priorities: [1, 9], folders: [3, 'Work'], folder: 7 }] });
    expect(parseFilters(broken)).toEqual([{ id: 'y', name: 'Y', due: 'any', priorities: [1], folders: ['Work'], text: '' }]);
    // Where a filter sits goes with it; one in no folder sits in the inbox.
    const placed = [{ ...filters[0]!, folder: 'Work/Client' }];
    await saveFilters(fs, placed);
    expect(await loadFilters(fs)).toEqual(placed);
    expect(serializeFilters([])).toContain('"filters": []');
  });
});

import { addCard, moveCardToKind, newBoard, updateCard } from './board';
import { cardMatches, filterCards, filterFields } from './filters';

describe('filtering a list where it is (design/filters.md)', () => {
  const kaan = { id: 'u-kaan', name: 'Kaan' };
  const mert = { id: 'u-mert', name: 'Mert' };
  const claude = { id: 'a-claude', name: 'Claude Code' };

  it('takes a task with any one of the labels asked, whatever their case, done or not', () => {
    const bug = task('crash', { labels: ['Bug', 'phone'] });
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'] }, bug, today)).toBe(true);
    expect(taskMatches({ ...NO_CHOICES, labels: ['waiting', 'PHONE'] }, bug, today)).toBe(true);
    expect(taskMatches({ ...NO_CHOICES, labels: ['waiting'] }, bug, today)).toBe(false);
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'] }, task('none'), today)).toBe(false);
    // Unlike a saved filter, a list shows what is done when it is asked to.
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'] }, { ...bug, done: true }, today)).toBe(true);
  });

  it('takes a task by who it is given to: me, others, a person or an agent by id, or no one', () => {
    const mine = task('mine', { assignee: kaan });
    const his = task('his', { assignee: mert });
    const agents = task('agents', { assignee: claude });
    const nobodys = task('nobodys');
    const by = (assignees: string[]) => [mine, his, agents, nobodys].filter((each) => taskMatches({ ...NO_CHOICES, assignees }, each, today, kaan.id)).map((each) => each.id);
    // What is given to no one and made by no one known is the user's too.
    expect(by([GIVEN.me])).toEqual(['mine', 'nobodys']);
    expect(by([GIVEN.others])).toEqual(['his', 'agents']);
    expect(by([GIVEN.nobody])).toEqual(['nobodys']);
    expect(by([mert.id, claude.id])).toEqual(['his', 'agents']);
    expect(by([GIVEN.me, GIVEN.nobody])).toEqual(['mine', 'nobodys']);
    expect(by([])).toEqual(['mine', 'his', 'agents', 'nobodys']);
    // An older filter's mine is the user.
    expect(taskMatches({ ...NO_CHOICES, mine: true }, his, today, kaan.id)).toBe(false);
    // One given by a name alone is the user's, as Tasks has it.
    expect(taskMatches({ ...NO_CHOICES, assignees: [GIVEN.others] }, task('named', { assignee: { name: 'Mina' } }), today, kaan.id)).toBe(false);
  });

  it("takes as the user's what Tasks' Mine does: their agent's, and what they made and gave to no one", () => {
    const agent = { id: `${kaan.id}:claude`, name: 'Claude Code' };
    const his = { id: `${mert.id}:claude`, name: 'Claude Code' };
    const all = [
      task('agents', { assignee: agent }),
      task('made', { author: kaan }),
      task('agentMade', { author: agent }),
      task('hisMade', { author: mert }),
      task('hisAgents', { assignee: his }),
      task('givenAway', { assignee: mert, author: kaan }),
    ];
    const by = (assignees: string[], me: string | null = kaan.id) => all.filter((each) => taskMatches({ ...NO_CHOICES, assignees }, each, today, me ?? undefined)).map((each) => each.id);
    expect(by([GIVEN.me])).toEqual(['agents', 'made', 'agentMade']);
    expect(by([GIVEN.others])).toEqual(['hisAgents', 'givenAway']);
    expect(by([GIVEN.nobody])).toEqual(['made', 'agentMade', 'hisMade']);
    // Without a person to ask for, everything is the user's and nothing another's.
    expect(by([GIVEN.me], null)).toHaveLength(6);
    expect(by([GIVEN.others], null)).toEqual([]);
    // In the personal space too, whoever is asked for; in a space, by the person.
    const mine = { ...all0(), assignees: [GIVEN.me] };
    expect(matchesFilter(mine, 'Inbox.tasks.json', all[3]!, today, kaan.id)).toBe(true);
    expect(matchesFilter(mine, '@sp-00000001/Work.tasks.json', all[3]!, today, kaan.id)).toBe(false);
    expect(matchesFilter({ ...all0(), assignees: [GIVEN.others] }, 'Inbox.tasks.json', all[5]!, today, kaan.id)).toBe(false);
  });

  it("asks a card's or a record's subtask as a task without labels, whose its card is when given to no one", () => {
    const sub = { id: 's', title: 'Call back', done: false, priority: 2 as const, due: null, created: '2026-10-05T12:00:00.000Z', completed: null };
    const card = { assignee: mert, author: kaan };
    const asked = (choices: Partial<FilterChoices>, of = card) => matchesFilterSubtask({ ...all0(), ...choices }, '@sp-00000001/Plan.board.json', sub, of, today, kaan.id);
    expect(asked({ assignees: [GIVEN.others] })).toBe(true);
    expect(asked({ assignees: [GIVEN.me] })).toBe(false);
    expect(asked({ assignees: [GIVEN.me] }, { author: kaan } as typeof card)).toBe(true);
    expect(matchesFilterSubtask({ ...all0(), assignees: [GIVEN.me] }, '@sp-00000001/Plan.board.json', { ...sub, assignee: kaan }, card, today, kaan.id)).toBe(true);
    expect(asked({ priorities: [2] })).toBe(true);
    expect(asked({ priorities: [1] })).toBe(false);
    expect(asked({ labels: ['bug'] })).toBe(false);
    expect(asked({ text: 'call' })).toBe(true);
    expect(asked({ folders: ['Home'] })).toBe(false);
  });

  it('puts work under whom it is given to: people, agents, the user, no one; each by day, the late first, the undated last', () => {
    const agent = { id: `${mert.id}:claude`, name: 'Claude Code' };
    const work = [
      task('later', { assignee: mert, due: '2026-10-09' }),
      task('nobodys'),
      task('mine', { assignee: kaan }),
      task('late', { assignee: mert, due: '2026-10-01', priority: 3 }),
      task('undated', { assignee: mert, priority: 1 }),
      task('lateToo', { assignee: mert, due: '2026-10-01', priority: 1 }),
      task('agents', { assignee: agent }),
      task('named', { assignee: { name: 'Ada' } }),
    ];
    const groups = byPerson(work, (each) => each, kaan.id);
    expect(groups.map((g) => [g.who?.name ?? null, ...g.items.map((each) => each.id)])).toEqual([
      ['Ada', 'named'],
      ['Mert', 'lateToo', 'late', 'later', 'undated'],
      ['Claude Code', 'agents'],
      ['Kaan', 'mine'],
      [null, 'nobodys'],
    ]);
  });

  it('keeps that a filter is by person, and nothing else for how it is grouped', () => {
    expect(readChoices({ group: 'person' }).group).toBe('person');
    expect('group' in readChoices({ group: 'day' })).toBe(false);
    const saved = parseFilters(JSON.stringify({ filters: [{ id: 'f', name: 'Waiting', due: 'any', priorities: [], folders: [], text: '', assignees: [GIVEN.others], group: 'person' }, { id: 'g', name: 'Odd', group: 'week' }] }));
    expect(saved[0]!.group).toBe('person');
    expect('group' in saved[1]!).toBe(false);
    expect(parseFilters(serializeFilters(saved))[0]!.group).toBe('person');
  });

  it('knows Tasks as it opens: the user’s own work and nothing else', () => {
    expect(isOpening(TASKS_OPENING)).toBe(true);
    expect(isOpening({ ...TASKS_OPENING, text: ' ' })).toBe(true);
    expect(isOpening({ ...all0(), mine: true })).toBe(true);
    expect(isOpening(all0())).toBe(false);
    expect(isOpening({ ...TASKS_OPENING, assignees: [GIVEN.others] })).toBe(false);
    expect(isOpening({ ...TASKS_OPENING, labels: ['bug'] })).toBe(false);
    expect(isOpening({ ...TASKS_OPENING, folders: [''] })).toBe(false);
    expect(isOpening({ ...TASKS_OPENING, text: 'sync' })).toBe(false);
  });

  it('asks all its choices at once, the text with them', () => {
    const t1 = task('Fix the sync crash', { labels: ['bug'], priority: 1, due: '2026-10-06' });
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'], priorities: [1], due: 'overdue', text: 'SYNC' }, t1, today)).toBe(true);
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'], priorities: [2] }, t1, today)).toBe(false);
    expect(taskMatches({ ...NO_CHOICES, labels: ['bug'], text: 'editor' }, t1, today)).toBe(false);
    // A condition on a board's field takes no task.
    expect(taskMatches({ ...NO_CHOICES, fields: [{ field: 'estimate', op: 'gt', value: 3 }] }, t1, today)).toBe(false);
  });

  it('says whether choices ask anything', () => {
    expect(asksAnything(NO_CHOICES)).toBe(false);
    expect(asksAnything({ ...NO_CHOICES, text: '  ' })).toBe(false);
    expect(asksAnything({ ...NO_CHOICES, labels: [] })).toBe(false);
    expect(asksAnything({ ...NO_CHOICES, labels: ['bug'] })).toBe(true);
    expect(asksAnything({ ...NO_CHOICES, assignees: [GIVEN.nobody] })).toBe(true);
    expect(asksAnything({ ...NO_CHOICES, due: 'none' })).toBe(true);
    expect(asksAnything({ ...NO_CHOICES, text: 'loan' })).toBe(true);
    // A condition still without its value asks nothing, but is chosen: the look keeps it while it is picked.
    const picking = { ...NO_CHOICES, fields: [{ field: 'value', op: 'gt' as const }] };
    expect(asksAnything(picking)).toBe(false);
    expect(choosesAnything(picking)).toBe(true);
    expect(choosesAnything(NO_CHOICES)).toBe(false);
  });

  it('shows a matching subtask under its task, the task kept but not matching', () => {
    const tasks = [
      task('release'),
      task('notes', { parent: 'release', labels: ['bug'] }),
      task('upload', { parent: 'release' }),
      task('crash', { labels: ['bug'] }),
      task('steps', { parent: 'crash' }),
      task('other'),
    ];
    const picks = taskPicks(tasks, (each) => !!each.labels?.includes('bug'));
    expect(Object.fromEntries(picks)).toEqual({ release: false, notes: true, crash: true });
  });

  it('reads choices from a file, leaving out what is not one of them', () => {
    expect(readChoices(undefined)).toEqual(NO_CHOICES);
    expect(readChoices({ due: 'soon', priorities: [1, 7, '2'], labels: ['bug', '', 3, ' '], assignees: [GIVEN.me], text: 4 })).toEqual({
      due: 'any',
      priorities: [1],
      text: '',
      labels: ['bug'],
      assignees: [GIVEN.me],
    });
    expect(readChoices({ due: 'week', labels: [], mine: true })).toEqual({ due: 'week', priorities: [], text: '', mine: true });
  });

  it('keeps a saved filter’s labels and who it asks for through its file', () => {
    const filters = parseFilters(
      JSON.stringify({ filters: [{ id: 'f1', name: 'Bugs', due: 'any', priorities: [], folders: [], text: '', labels: ['bug'], assignees: [GIVEN.others], later: 'kept' }] }),
    );
    expect(filters).toEqual([{ id: 'f1', name: 'Bugs', due: 'any', priorities: [], folders: [], text: '', labels: ['bug'], assignees: [GIVEN.others], later: 'kept' }]);
    expect(parseFilters(serializeFilters(filters))).toEqual(filters);
    expect(filterName({ ...all, labels: ['bug', 'waiting'], priorities: [1] })).toBe('bug, waiting · p1');
    expect(filterName({ ...all, labels: ['bug'], folders: ['@sp-acme'] }, () => 'Acme')).toBe('bug · Acme');
    expect(filterName({ ...all, assignees: [GIVEN.me, 'u-mert'] }, undefined, () => 'Mert')).toBe('Mine, Mert');
  });

  it('takes the ready filters away once: those still as given and not starred go, the others stay', async () => {
    const ready = { due: 'any' as const, priorities: [], folders: [], text: '' };
    const given = [
      { ...ready, id: 'p1', name: 'Priority 1', priorities: [1 as const] },
      { ...ready, id: 'p2', name: 'Priority 2', priorities: [2 as const], labels: ['bug'] },
      { ...ready, id: 'p3', name: 'Urgent', priorities: [3 as const] },
      { ...ready, id: 'given-me', name: 'Given to me', assignees: [GIVEN.me] },
      { ...ready, id: 'given-others', name: 'Given to others', assignees: [GIVEN.others] },
      { ...ready, id: 'no-date', name: 'No date', due: 'none' as const },
      { ...ready, id: 'mine', name: 'Priority 1', priorities: [1 as const] },
    ];
    const fs = new MemoryFs();
    await fs.writeText('.scrawl/filters.json', serializeFilters(given, 1));
    // Changed, renamed, starred, and one of the person's own that only looks like one: they stay.
    const left = await clearPresetFilters(fs, (id) => id === 'given-others');
    expect(left?.map((f) => f.id)).toEqual(['p2', 'p3', 'given-others', 'mine']);
    expect(await loadFilters(fs)).toEqual(left);
    expect(JSON.parse(await fs.readText('.scrawl/filters.json')).presets).toBe(2);
    // Once: one put back by a device that had them still is the person's now.
    await saveFilters(fs, [...left!, given[0]!]);
    expect(await clearPresetFilters(fs, () => false)).toBe(null);
    expect((await loadFilters(fs)).map((f) => f.id)).toContain('p1');
    // A file from before the ready filters is cleaned too; with no file there is nothing to do, and none is made.
    const older = new MemoryFs();
    await older.writeText('.scrawl/filters.json', serializeFilters([given[0]!, given[6]!]));
    expect((await clearPresetFilters(older, () => false))?.map((f) => f.id)).toEqual(['mine']);
    const none = new MemoryFs();
    expect(await clearPresetFilters(none, () => false)).toBe(null);
    await expect(none.readText('.scrawl/filters.json')).rejects.toThrow();
  });

});

describe('filterCards', () => {
  it('shows the cards that match, not finished ones, by board', () => {
    let board = newBoard('Plan', 'software');
    board = addCard(board, { title: 'Soon', due: '2026-10-08', priority: 1 }, () => new Date('2026-10-07T12:00:00Z'), undefined, 'a');
    board = addCard(board, { title: 'Later', due: '2026-10-20' }, () => new Date('2026-10-07T12:00:00Z'), undefined, 'b');
    board = addCard(board, { title: 'Done soon', due: '2026-10-08' }, () => new Date('2026-10-07T12:00:00Z'), undefined, 'c');
    board = moveCardToKind(board, 'c', 'done');
    board = updateCard(board, 'b', { description: 'needle here' });
    const boards = { 'Work/Plan.board.json': board };
    const base = { due: 'any' as const, priorities: [], folders: [], text: '' };
    expect(filterCards(base, boards, '2026-10-07').map((g) => g.cards.map((c) => c.id))).toEqual([['a', 'b']]);
    expect(filterCards({ ...base, due: 'next7' }, boards, '2026-10-07')[0]!.cards.map((c) => c.id)).toEqual(['a']);
    expect(filterCards({ ...base, priorities: [1] }, boards, '2026-10-07')[0]!.cards.map((c) => c.id)).toEqual(['a']);
    expect(filterCards({ ...base, folders: ['Work'] }, boards, '2026-10-07')).toHaveLength(1);
    expect(filterCards({ ...base, folders: ['Home'] }, boards, '2026-10-07')).toHaveLength(0);
    expect(filterCards({ ...base, text: 'NEEDLE' }, boards, '2026-10-07')[0]!.cards.map((c) => c.id)).toEqual(['b']);
  });

  it('shows only what is given to the user, tasks and cards, by their id', () => {
    let board = newBoard('Plan', 'software');
    const at = () => new Date('2026-10-07T12:00:00Z');
    board = addCard(board, { title: 'Mine', assignee: { id: 'me', name: 'Kaan' } }, at, undefined, 'a');
    board = addCard(board, { title: 'Lena’s', assignee: { id: 'lena', name: 'Lena' } }, at, undefined, 'b');
    board = addCard(board, { title: 'By name', assignee: { name: 'Kaan' } }, at, undefined, 'c');
    const base = { due: 'any' as const, priorities: [], folders: [], text: '', mine: true as const };
    // One given by a name alone is the user's.
    expect(filterCards(base, { '@sp-acme0001/Plan.board.json': board }, '2026-10-07', 'me')[0]!.cards.map((c) => c.id)).toEqual(['a', 'c']);
    // With no one to ask for, and in the personal space, everything is.
    expect(filterCards(base, { '@sp-acme0001/Plan.board.json': board }, '2026-10-07')[0]!.cards).toHaveLength(3);
    expect(filterCards(base, { 'Acme/Plan.board.json': board }, '2026-10-07', 'me')[0]!.cards).toHaveLength(3);
    const lists = { '@sp-acme0001/T.tasks.json': [task('mine', { assignee: { id: 'me' } }), task('theirs', { assignee: { id: 'lena' } }), task('nobody'), task('lenaMade', { author: { id: 'lena' } })] };
    expect(filterTasks(base, lists, '2026-10-07', 'me')[0]!.tasks.map((t) => t.id)).toEqual(['mine', 'nobody']);

    // What has no day, by its place in the order given, in each by priority then as it is there.
    const undated = undatedByPlace(
      { 'B.tasks.json': [task('b2', { priority: 3 }), task('b1', { priority: 1 }), task('dated', { due: '2026-10-09' }), task('done', { done: true })], 'A.tasks.json': [task('a1')], 'Empty.tasks.json': [task('d', { due: '2026-10-09' })] },
      { '@sp-acme0001/Plan.board.json': board },
      ['@sp-acme0001/Plan.board.json', 'B.tasks.json'],
    );
    expect(undated.map((g) => [g.path, ...g.tasks.map((t) => t.id), ...g.cards.map((c) => c.id)])).toEqual([
      ['@sp-acme0001/Plan.board.json', 'a', 'b', 'c'],
      ['B.tasks.json', 'b1', 'b2'],
      ['A.tasks.json', 'a1'],
    ]);
    expect(filterName(base)).toBe('Mine');
    expect(parseFilters(serializeFilters([{ ...base, id: 'f', name: 'Mine' }]))[0]?.mine).toBe(true);
    expect(parseFilters(serializeFilters([{ ...all, id: 'g', name: 'All' }]))[0]).not.toHaveProperty('mine');
  });
});

describe("filters on boards' fields", () => {
  const deals = () => {
    let board = newBoard('Deals', 'crm', undefined, { company: 'Scrawl/Companies', contact: 'Scrawl/People' });
    board = addCard(board, { title: 'Pilot', values: { company: { id: 'a1', name: 'Acme Corp' }, value: 12000, next_step: '2026-10-09' } }, now, undefined, 'k1');
    board = addCard(board, { title: 'Annual plan', values: { company: { id: 'b2', name: 'Globex' }, value: 24000 } }, now, undefined, 'k2');
    return board;
  };

  it('show the cards whose fields match, and no tasks', () => {
    const boards = { 'Scrawl/Deals.board.json': deals(), 'Scrawl/Plan.board.json': newBoard('Plan', 'simple') };
    const acme: FilterChoices = { ...all, fields: [{ field: 'company', op: 'is', value: ['Acme Corp'] }] };
    expect(filterCards(acme, boards, today).flatMap((g) => g.cards.map((c) => c.title))).toEqual(['Pilot']);
    const big: FilterChoices = { ...all, fields: [{ field: 'value', op: 'gt', value: 10000 }, { field: 'next_step', op: 'before', value: '2026-10-15' }] };
    expect(filterCards(big, boards, today).flatMap((g) => g.cards.map((c) => c.title))).toEqual(['Pilot']);
    expect(matchesFilter(acme, 'Inbox', task('a'), today)).toBe(false);
    // A condition still without its value asks nothing.
    expect(matchesFilter({ ...all, fields: [{ field: 'company', op: 'is' }] }, 'Inbox', task('a'), today)).toBe(true);
    expect(filterFields({ folders: [] }, boards).map((f) => f.key)).toEqual(['company', 'contact', 'value', 'next_step']);
    expect(filterFields({ folders: ['Home'] }, boards)).toEqual([]);
    const read = parseFilters(serializeFilters([{ ...big, id: 'f', name: 'Big' }]))[0]!;
    expect(read.fields).toEqual(big.fields);
    expect('fields' in parseFilters(serializeFilters([{ ...all, id: 'g', name: 'All' }]))[0]!).toBe(false);
  });

  it('filter a board where it is: its fields, labels and who, finished cards too', () => {
    let board = deals();
    board = updateCard(board, 'k1', { labels: ['Pilot'], assignee: { id: 'u-mert', name: 'Mert' } }, now);
    board = moveCardToKind(board, 'k2', 'done', now);
    const titles = (choices: Parameters<typeof cardMatches>[0]) => board.cards.filter((card) => cardMatches(choices, board, card, today, 'u-kaan')).map((card) => card.title);
    expect(titles({ ...NO_CHOICES, fields: [{ field: 'value', op: 'gt', value: 20000 }] })).toEqual(['Annual plan']);
    expect(titles({ ...NO_CHOICES, labels: ['pilot'] })).toEqual(['Pilot']);
    expect(titles({ ...NO_CHOICES, assignees: [GIVEN.others] })).toEqual(['Pilot']);
    expect(titles({ ...NO_CHOICES, assignees: [GIVEN.nobody], text: 'plan' })).toEqual(['Annual plan']);
    // A field the board does not have leaves every card out.
    expect(titles({ ...NO_CHOICES, fields: [{ field: 'estimate', op: 'empty' }] })).toEqual([]);
  });
});
