import { describe, expect, it } from 'vitest';
import { MemoryFs } from './fs';
import { mergeFile } from './sync/merge-files';
import {
  addDays,
  addSection,
  addTask,
  childrenOf,
  dayOf,
  dayRuns,
  daysApart,
  depthOf,
  dueToday,
  dueUpcoming,
  foldSection,
  loadList,
  loadTasks,
  moveSection,
  moveTask,
  moveTaskToList,
  MAX_DEPTH,
  monthDays,
  openCount,
  parseList,
  parseTasks,
  progressOf,
  relinkNote,
  relinkBoard,
  removeSection,
  removeTask,
  renameSection,
  saveList,
  sectionTasks,
  serializeList,
  serializeTasks,
  reopenTasks,
  repeatDoneOn,
  setDone,
  type Task,
  type TaskList,
  updateTask,
  cardRef,
  parseCardRef,
  recordTasks,
  relinkTaskRecords,
} from './tasks';

const now = () => new Date('2026-10-05T12:00:00.000Z');

/** Builds a list from `[id, parent]` pairs, with ids that are easy to read in assertions. */
function list(...items: [id: string, parent?: string | null, extra?: Partial<Task>][]): Task[] {
  let tasks: Task[] = [];
  for (const [id, parent, extra] of items) {
    tasks = addTask(tasks, { title: id, parent }, now, id);
    if (extra) tasks = tasks.map((t) => (t.id === id ? { ...t, ...extra } : t));
  }
  return tasks;
}
const titles = (tasks: Task[]) => tasks.map((t) => t.id);

describe('days', () => {
  it('uses the local calendar day', () => {
    expect(dayOf(new Date(2026, 9, 5, 23, 59))).toBe('2026-10-05');
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('adding and editing', () => {
  it('adds tasks in order, each at the end of its siblings', () => {
    const tasks = list(['a'], ['b'], ['a1', 'a'], ['a2', 'a']);
    expect(titles(childrenOf(tasks, null))).toEqual(['a', 'b']);
    expect(titles(childrenOf(tasks, 'a'))).toEqual(['a1', 'a2']);
    expect(tasks[0]).toMatchObject({ done: false, priority: 4, due: null, parent: null, order: 0 });
  });

  it('ignores an empty title and a parent that does not exist', () => {
    expect(addTask([], { title: '   ' }, now)).toEqual([]);
    expect(addTask([], { title: 'x', parent: 'missing' }, now)).toEqual([]);
  });

  it('nests subtasks down to the depth limit and no further', () => {
    let tasks = list(['0']);
    for (let depth = 1; depth <= MAX_DEPTH + 1; depth++) {
      tasks = addTask(tasks, { title: String(depth), parent: String(depth - 1) }, now, String(depth));
    }
    expect(titles(tasks)).toEqual(['0', '1', '2', '3', '4']);
    expect(depthOf(tasks, '4')).toBe(MAX_DEPTH);
  });

  it('changes title, due day and priority, and keeps the old title when the new one is empty', () => {
    let tasks = list(['a']);
    tasks = updateTask(tasks, 'a', { title: ' Buy milk ', due: '2026-10-06', priority: 1 }, now);
    expect(tasks[0]).toMatchObject({ title: 'Buy milk', due: '2026-10-06', priority: 1 });
    expect(updateTask(tasks, 'a', { title: ' ' }, now)[0]!.title).toBe('Buy milk');
  });

  it('gives a task a time and a duration, the time only with a day; null or out of range takes them off (design/day-planning.md 2.1)', () => {
    let tasks = addTask([], { title: 'Standup', due: '2026-10-06', time: '10:00', duration: 15 }, now, 'a');
    expect(tasks[0]).toMatchObject({ due: '2026-10-06', time: '10:00', duration: 15 });
    expect(addTask([], { title: 'No day', time: '10:00', duration: 45 }, now, 'b')[0]).toMatchObject({ duration: 45 });
    expect(addTask([], { title: 'No day', time: '10:00' }, now, 'b')[0]!.time).toBeUndefined();
    tasks = updateTask(tasks, 'a', { time: '9:00', duration: 721 }, now);
    expect(tasks[0]).toMatchObject({ time: '10:00', duration: 15 });
    tasks = updateTask(tasks, 'a', { time: '14:30', duration: 90 }, now);
    expect(tasks[0]).toMatchObject({ time: '14:30', duration: 90 });
    // The day taken off takes its time with it; the duration stays.
    tasks = updateTask(tasks, 'a', { due: null }, now);
    expect(tasks[0]!.time).toBeUndefined();
    expect(tasks[0]!.duration).toBe(90);
    tasks = updateTask(tasks, 'a', { duration: null }, now);
    expect(serializeTasks(tasks)).not.toMatch(/"time"|"duration"/);
  });

  it('reads a time and a duration back from the file, and drops ones that are not', () => {
    const text = JSON.stringify({ tasks: [
      { id: 'a', title: 'a', due: '2026-10-06', time: '10:00', duration: 30 },
      { id: 'b', title: 'b', due: '2026-10-06', time: '10am', duration: 2 },
      { id: 'c', title: 'c', due: null, time: '10:00', duration: 12.5 },
    ] });
    expect(parseTasks(text).map((t) => [t.time, t.duration])).toEqual([['10:00', 30], [undefined, undefined], [undefined, undefined]]);
    const kept = parseTasks(text)[0]!;
    expect(parseTasks(serializeTasks([kept]))[0]).toMatchObject({ time: '10:00', duration: 30 });
  });

  it('keeps a description with its line breaks, and leaves an empty one out of the file', () => {
    let tasks = updateTask(list(['a']), 'a', { description: '\n  Ask the owner first.\n  Else @scrawlnotes.\n\n' }, now);
    expect(tasks[0]!.description).toBe('Ask the owner first.\n  Else @scrawlnotes.');
    expect(parseTasks(serializeTasks(tasks))[0]!.description).toBe('Ask the owner first.\n  Else @scrawlnotes.');
    tasks = updateTask(tasks, 'a', { description: '  \n ' }, now);
    expect(tasks[0]!.description).toBeUndefined();
    expect(serializeTasks(tasks)).not.toContain('description');
  });
});

describe('completing', () => {
  const tree = () => list(['a'], ['a1', 'a'], ['a1x', 'a1'], ['a2', 'a'], ['b']);
  const doneIds = (tasks: Task[]) => tasks.filter((t) => t.done).map((t) => t.id);

  it('completes a task with all its subtasks', () => {
    expect(doneIds(setDone(tree(), 'a', true, now))).toEqual(['a', 'a1', 'a1x', 'a2']);
  });

  it('completing a subtask leaves its parent open', () => {
    expect(doneIds(setDone(tree(), 'a1x', true, now))).toEqual(['a1x']);
  });

  it('reopening a subtask reopens the tasks above it', () => {
    const done = setDone(tree(), 'a', true, now);
    expect(doneIds(setDone(done, 'a1x', false, now))).toEqual(['a2']);
  });

  it('undoes a completion: the ones it completed open again, one done before stays done', () => {
    const before = setDone(tree(), 'a2', true, now);
    const done = setDone(before, 'a', true, now);
    const closed = done.filter((t) => t.done && !before.find((b) => b.id === t.id)!.done).map((t) => t.id);
    const undone = reopenTasks(done, closed, now);
    expect(doneIds(undone)).toEqual(['a2']);
    expect(undone.find((t) => t.id === 'a')!.completed).toBeNull();
  });

  it('counts direct subtasks and open tasks', () => {
    const tasks = setDone(tree(), 'a1', true, now);
    expect(progressOf(tasks, 'a')).toEqual({ done: 1, total: 2 });
    expect(openCount(tasks)).toBe(3);
  });

  it('moves a repeating task to its rule’s next day as it is done, its subtasks open again (design/day-planning.md 4.3)', () => {
    // Monday 5 October 2026: a rule given puts the task on its first day, Friday the 9th.
    let tasks = addTask([], { title: 'Report', due: '2026-10-05', recurrence: 'Every Friday' }, now, 'r');
    expect(tasks[0]).toMatchObject({ due: '2026-10-09', recurrence: 'every fri' });
    tasks = addTask(tasks, { title: 'Draft', parent: 'r' }, now, 'r1');
    tasks = setDone(setDone(tasks, 'r1', true, now), 'r', true, now);
    const r = tasks.find((t) => t.id === 'r')!;
    expect(r).toMatchObject({ done: false, completed: null, due: '2026-10-16' });
    expect(r.timeline!.at(-1)).toMatchObject({ kind: 'done', was: '2026-10-09' });
    expect(tasks.find((t) => t.id === 'r1')!.done).toBe(false);
    expect(repeatDoneOn(r, dayOf(now()))).toMatchObject({ was: '2026-10-09' });
    // Opened again, as from Completed today, it goes back to the day it was done for.
    const back = setDone(tasks, 'r', false, now).find((t) => t.id === 'r')!;
    expect(back.due).toBe('2026-10-09');
    expect(back.timeline).toBeUndefined();
  });

  it('keeps a repeat only with a day and a rule; a day moved by hand keeps it, null takes it off', () => {
    expect(addTask([], { title: 'Nope', recurrence: 'every so often' }, now, 'a')[0]).not.toHaveProperty('recurrence');
    // No day: its first is the rule's first from today.
    expect(addTask([], { title: 'Daily', recurrence: 'daily' }, now, 'a')[0]).toMatchObject({ due: '2026-10-05', recurrence: 'every day' });
    let tasks = addTask([], { title: 'Rent', due: '2026-10-05' }, now, 'a');
    tasks = updateTask(tasks, 'a', { recurrence: 'every 1st' }, now);
    expect(tasks[0]).toMatchObject({ due: '2026-11-01', recurrence: 'every 1st' });
    tasks = updateTask(tasks, 'a', { due: '2026-11-03' }, now);
    expect(tasks[0]).toMatchObject({ due: '2026-11-03', recurrence: 'every 1st' });
    expect(updateTask(tasks, 'a', { recurrence: 'every fun' }, now)[0]!.recurrence).toBe('every 1st');
    expect(updateTask(tasks, 'a', { recurrence: null }, now)[0]).not.toHaveProperty('recurrence');
    expect(updateTask(tasks, 'a', { due: null }, now)[0]).not.toHaveProperty('recurrence');
    const read = parseTasks(serializeTasks([{ ...tasks[0]!, recurrence: 'Weekly' }]));
    expect(read[0]!.recurrence).toBe('every week');
  });

  it('removes a task together with its subtasks', () => {
    expect(titles(removeTask(tree(), 'a'))).toEqual(['b']);
  });
});

describe('task file', () => {
  it('round-trips through its file', async () => {
    const fs = new MemoryFs();
    const tasks = list(['a'], ['a1', 'a']);
    await saveList(fs, 'Work/Sprint.tasks.json', { sections: [], tasks });
    expect(await fs.readText('Work/Sprint.tasks.json')).toBe(serializeTasks(tasks));
    expect(await loadTasks(fs, 'Work/Sprint.tasks.json')).toEqual(tasks);
    expect(await loadTasks(fs, 'Work/Other.tasks.json')).toEqual([]);
    expect(await loadList(fs, 'Work/Other.tasks.json')).toEqual({ sections: [], tasks: [] });
  });

  it('survives a broken file and broken entries', () => {
    expect(parseTasks('not json')).toEqual([]);
    expect(parseTasks('{"tasks": "nope"}')).toEqual([]);
    const tasks = parseTasks(
      JSON.stringify({ tasks: [null, { id: 'a' }, { id: 'b', title: 'ok', priority: 9, due: 'tomorrow', parent: 'gone' }] }),
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ id: 'b', title: 'ok', priority: 4, due: null, parent: null, done: false });
  });

  it('gives a task to someone by id and name, and to nobody again', () => {
    let tasks = addTask([], { title: 'Call Lena', assignee: { id: 'p1', name: 'Lena' }, author: { id: 'p2', name: 'Kaan' } }, () => new Date(), 'a');
    expect(parseTasks(serializeTasks(tasks))[0]).toMatchObject({ assignee: { id: 'p1', name: 'Lena' }, author: { id: 'p2', name: 'Kaan' } });
    tasks = updateTask(tasks, 'a', { assignee: null });
    expect(tasks[0]).not.toHaveProperty('assignee');
    expect(parseTasks(JSON.stringify({ tasks: [{ id: 'b', title: 'Old', assignee: 'Kaan' }] }))[0]?.assignee).toEqual({ name: 'Kaan' });
  });

  it('keeps fields it does not know', () => {
    const text = JSON.stringify({ tasks: [{ id: 'a', title: 'x', section: 'Phase 1', future: { any: 1 } }] });
    expect(parseTasks(text)[0]).toMatchObject({ section: 'Phase 1', future: { any: 1 } });
  });
});

describe('sections', () => {
  const titles = (tasks: Task[]) => tasks.map((t) => t.title);
  /** A list with two sections and tasks in none, in each and under one of them. */
  function sample(): TaskList {
    let list: TaskList = addSection(addSection({ sections: [], tasks: [] }, ' Phase 0 ', 's0'), 'Phase 1', 's1');
    let tasks = addTask(list.tasks, { title: 'loose' }, now, 'loose');
    tasks = addTask(tasks, { title: 'p0 first', section: 's0' }, now, 'p0a');
    tasks = addTask(tasks, { title: 'p1 first', section: 's1' }, now, 'p1a');
    tasks = addTask(tasks, { title: 'p0 second', section: 's0' }, now, 'p0b');
    tasks = addTask(tasks, { title: 'under p0', parent: 'p0a', section: 's1' }, now, 'p0a1');
    list = { ...list, tasks };
    return list;
  }

  it('puts each task at the end of its own section, and subtasks under their parent only', () => {
    const list = sample();
    expect(list.sections.map((s) => s.name)).toEqual(['Phase 0', 'Phase 1']);
    expect(titles(sectionTasks(list, null))).toEqual(['loose']);
    expect(titles(sectionTasks(list, 's0'))).toEqual(['p0 first', 'p0 second']);
    expect(titles(sectionTasks(list, 's1'))).toEqual(['p1 first']);
    expect(list.tasks.find((t) => t.id === 'p0a1')).toMatchObject({ parent: 'p0a' });
    expect(list.tasks.find((t) => t.id === 'p0a1')!.section).toBeUndefined();
  });

  it('round-trips sections through the file, and keeps a list without them as it was', () => {
    const list = foldSection(sample(), 's1', true);
    expect(parseList(serializeList(list))).toEqual(list);
    expect(serializeList({ sections: [], tasks: [] })).not.toContain('sections');
    expect(JSON.parse(serializeList(foldSection(list, 's1', false))).sections[1]).toEqual({ id: 's1', name: 'Phase 1' });
  });

  it('renames a section, and keeps the name when the new one is empty', () => {
    expect(renameSection(sample(), 's0', ' Design ').sections[0]!.name).toBe('Design');
    expect(renameSection(sample(), 's0', '  ').sections[0]!.name).toBe('Phase 0');
    expect(addSection(sample(), ' ').sections).toHaveLength(2);
  });

  it('adds a section at the end, at the top, or after another', () => {
    const ids = (list: TaskList) => list.sections.map((s) => s.id);
    expect(ids(addSection(sample(), 'Phase 2', 's2'))).toEqual(['s0', 's1', 's2']);
    expect(ids(addSection(sample(), 'First', 'sx', null))).toEqual(['sx', 's0', 's1']);
    expect(ids(addSection(sample(), 'Between', 'sx', 's0'))).toEqual(['s0', 'sx', 's1']);
    // After a section that is not there, it stays at the end.
    expect(ids(addSection(sample(), 'Lost', 'sx', 'gone'))).toEqual(['s0', 's1', 'sx']);
  });

  it('deletes a section with its tasks and their subtasks', () => {
    const list = removeSection(sample(), 's0');
    expect(list.sections.map((s) => s.id)).toEqual(['s1']);
    expect(titles(list.tasks)).toEqual(['loose', 'p1 first']);
  });

  it('shows a task whose section is gone among the tasks in none', () => {
    const list = { ...sample(), sections: [] };
    expect(titles(sectionTasks(list, null))).toEqual(['loose', 'p0 first', 'p1 first', 'p0 second']);
  });

  it('moves a task with its subtasks into another section, at the place given', () => {
    const list = moveTask(sample(), 'p0a', { parent: null, section: 's1', after: 'p1a' }, now);
    expect(titles(sectionTasks(list, 's0'))).toEqual(['p0 second']);
    expect(titles(sectionTasks(list, 's1'))).toEqual(['p1 first', 'p0 first']);
    expect(titles(childrenOf(list.tasks, 'p0a'))).toEqual(['under p0']);
    const first = moveTask(list, 'p0b', { parent: null, section: 's1', after: null }, now);
    expect(titles(sectionTasks(first, 's1'))).toEqual(['p0 second', 'p1 first', 'p0 first']);
    expect(titles(sectionTasks(moveTask(list, 'p1a', { parent: null, section: null, after: 'loose' }, now), null))).toEqual(['loose', 'p1 first']);
  });

  it('makes a task a subtask, and a subtask a top-level task without a section of its own', () => {
    let list = moveTask(sample(), 'loose', { parent: 'p0b', section: 's0', after: null }, now);
    expect(list.tasks.find((t) => t.id === 'loose')).toMatchObject({ parent: 'p0b' });
    expect(list.tasks.find((t) => t.id === 'loose')!.section).toBeUndefined();
    list = moveTask(list, 'p0a1', { parent: null, section: null, after: null }, now);
    expect(titles(sectionTasks(list, null))).toEqual(['under p0']);
  });

  it('does not move a task into itself, or its subtasks deeper than allowed', () => {
    const list = sample();
    expect(moveTask(list, 'p0a', { parent: 'p0a1', section: null, after: null }, now)).toBe(list);
    expect(moveTask(list, 'p0a', { parent: 'p0a', section: null, after: null }, now)).toBe(list);
    // A chain as deep as allowed cannot take a task that has a subtask of its own.
    let deep: TaskList = { sections: [], tasks: [] };
    let parent: string | null = null;
    for (let i = 0; i <= MAX_DEPTH; i++) {
      deep = { ...deep, tasks: addTask(deep.tasks, { title: `d${i}`, parent }, now, `d${i}`) };
      parent = `d${i}`;
    }
    deep = { ...deep, tasks: addTask(addTask(deep.tasks, { title: 'x' }, now, 'x'), { title: 'x1', parent: 'x' }, now, 'x1') };
    expect(moveTask(deep, 'x', { parent: `d${MAX_DEPTH - 1}`, section: null, after: null }, now)).toBe(deep);
    expect(moveTask(deep, 'x1', { parent: `d${MAX_DEPTH - 1}`, section: null, after: null }, now)).not.toBe(deep);
  });

  it('leaves the list as it is when a task is dropped where it was', () => {
    const list = sample();
    expect(moveTask(list, 'p0b', { parent: null, section: 's0', after: 'p0a' }, now)).toBe(list);
    expect(moveTask(list, 'p0a', { parent: null, section: 's0', after: null }, now)).toBe(list);
  });

  it('moves a task with its subtasks to another list, at the end of a section there', () => {
    const other: TaskList = addSection({ sections: [], tasks: addTask([], { title: 'there' }, now, 'there') }, 'Later', 'later');
    const withDetail = updateTask(sample().tasks, 'p0a', { due: '2026-10-09', priority: 2, description: 'kept' }, now);
    const { from, to } = moveTaskToList({ ...sample(), tasks: withDetail }, other, 'p0a', 'later', now);
    expect(titles(sectionTasks(from, 's0'))).toEqual(['p0 second']);
    expect(from.tasks.some((t) => t.id === 'p0a1')).toBe(false);
    expect(titles(sectionTasks(to, 'later'))).toEqual(['p0 first']);
    expect(titles(childrenOf(to.tasks, 'p0a'))).toEqual(['under p0']);
    expect(to.tasks.find((t) => t.id === 'p0a')).toMatchObject({ due: '2026-10-09', priority: 2, description: 'kept', parent: null });
    // A subtask becomes a top-level task; a section that is not there means none.
    const sub = moveTaskToList(sample(), other, 'p0a1', 'gone', now);
    expect(titles(sectionTasks(sub.to, null))).toEqual(['there', 'under p0']);
    expect(sub.to.tasks.find((t) => t.id === 'p0a1')!.section).toBeUndefined();
  });

  it('makes a task from a note, and follows the note when it moves', () => {
    const tasks = addTask([], { title: 'Ask first', description: '  on the remote \n', note: 'Scrawl/Sync.md' }, now, 't');
    expect(tasks[0]).toMatchObject({ title: 'Ask first', description: 'on the remote', note: 'Scrawl/Sync.md' });
    const list = relinkNote({ sections: [], tasks }, 'Scrawl/Sync.md', 'Scrawl/Sync engine.md');
    expect(list.tasks[0]!.note).toBe('Scrawl/Sync engine.md');
    expect(relinkNote(list, 'Other.md', 'Elsewhere.md')).toBe(list);
    expect(addTask([], { title: 'plain' }, now, 'p')[0]).not.toHaveProperty('note');
  });

  it('moves a section with its tasks', () => {
    const list = addSection(sample(), 'Phase 2', 's2');
    expect(moveSection(list, 's2', null).sections.map((s) => s.id)).toEqual(['s2', 's0', 's1']);
    expect(moveSection(list, 's0', 's1').sections.map((s) => s.id)).toEqual(['s1', 's0', 's2']);
    expect(moveSection(list, 's0', 'gone')).toBe(list);
  });

  it('skips broken sections', () => {
    const text = JSON.stringify({ sections: [{ id: 'a', name: 'A' }, { id: 'a', name: 'again' }, { name: 'no id' }, null], tasks: [] });
    expect(parseList(text).sections).toEqual([{ id: 'a', name: 'A' }]);
  });
});

describe('due views', () => {
  const lists = {
    'Work/Tasks.tasks.json': list(
      ['late', null, { due: '2026-10-03' }],
      ['today-p3', null, { due: '2026-10-05', priority: 3 }],
      ['today-at-14', null, { due: '2026-10-05', time: '14:00', priority: 4 }],
      ['today-at-9', null, { due: '2026-10-05', time: '09:00', priority: 4 }],
      ['done-today', null, { due: '2026-10-05', done: true }],
      ['next', null, { due: '2026-10-09' }],
      ['undated'],
    ),
    'Home/Tasks.tasks.json': list(['today-p1', null, { due: '2026-10-05', priority: 1 }], ['tomorrow', null, { due: '2026-10-06' }]),
  };
  const ids = (due: { list: string; task: Task }[]) => due.map((d) => `${d.list.split('/')[0]}/${d.task.id}`);

  it('collects what is due today from every list, late tasks apart, what has a time first by it, then by priority', () => {
    const { overdue, today } = dueToday(lists, '2026-10-05');
    expect(ids(overdue)).toEqual(['Work/late']);
    expect(ids(today)).toEqual(['Work/today-at-9', 'Work/today-at-14', 'Home/today-p1', 'Work/today-p3']);
  });

  it('groups what comes later by day', () => {
    expect(dueUpcoming(lists, '2026-10-05').map((g) => [g.day, ids(g.tasks)])).toEqual([
      ['2026-10-06', ['Home/tomorrow']],
      ['2026-10-09', ['Work/next']],
    ]);
  });
});

describe('the days of Upcoming', () => {
  it('counts days apart across a month, a year and a change of the clocks', () => {
    expect(daysApart('2026-10-15', '2026-10-15')).toBe(0);
    expect(daysApart('2026-10-30', '2026-11-02')).toBe(3);
    expect(daysApart('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysApart('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysApart('2026-10-20', '2026-10-15')).toBe(-5);
  });

  it('puts the free days before each day that has something in one run', () => {
    expect(dayRuns(['2026-10-15', '2026-10-16', '2026-10-19', '2026-10-20', '2026-10-22'], '2026-10-15')).toEqual([
      { day: '2026-10-15' },
      { day: '2026-10-16' },
      { free: { from: '2026-10-17', to: '2026-10-18', count: 2 } },
      { day: '2026-10-19' },
      { day: '2026-10-20' },
      { free: { from: '2026-10-21', to: '2026-10-21', count: 1 } },
      { day: '2026-10-22' },
    ]);
  });

  it('starts the first run today when today is free, across the end of a month', () => {
    expect(dayRuns(['2026-11-02'], '2026-10-30')).toEqual([{ free: { from: '2026-10-30', to: '2026-11-01', count: 3 } }, { day: '2026-11-02' }]);
  });

  it('shows a month as six weeks from the Monday on or before its first day', () => {
    const october = monthDays('2026-10');
    expect(october).toHaveLength(42);
    expect([october[0], october[3], october[41]]).toEqual(['2026-09-28', '2026-10-01', '2026-11-08']);
    // A month that starts on a Monday starts on its first day; February 2027 does.
    expect(monthDays('2027-02')[0]).toBe('2027-02-01');
    expect(monthDays('2027-02')[41]).toBe('2027-03-14');
    // December runs into the next year.
    expect([monthDays('2026-12')[0], monthDays('2026-12')[41]]).toEqual(['2026-11-30', '2027-01-10']);
  });

  it('leaves out what is late, a day twice, and anything after the last day', () => {
    expect(dayRuns(['2026-10-17', '2026-10-13', '2026-10-17'], '2026-10-15')).toEqual([
      { free: { from: '2026-10-15', to: '2026-10-16', count: 2 } },
      { day: '2026-10-17' },
    ]);
    expect(dayRuns([], '2026-10-15')).toEqual([]);
  });
});

describe('cards a task was made from', () => {
  it('are referred to by board and id, and follow the board when it moves', () => {
    expect(parseCardRef(cardRef('Work/Plan.board.json', 'c1'))).toEqual({ board: 'Work/Plan.board.json', id: 'c1' });
    expect(parseCardRef('nothing')).toBeNull();
    expect(parseCardRef('x#')).toBeNull();
    let tasks = addTask([], { title: 'A', card: cardRef('Work/Plan.board.json', 'c1') }, now, 'A');
    tasks = addTask(tasks, { title: 'B' }, now, 'B');
    const list: TaskList = { sections: [], tasks };
    expect(relinkBoard(list, 'Other.board.json', 'x')).toBe(list);
    const moved = relinkBoard(list, 'Work/Plan.board.json', 'Done/Plan.board.json');
    expect(moved.tasks[0]!.card).toBe('Done/Plan.board.json#c1');
    expect(moved.tasks[1]).not.toHaveProperty('card');
    // A card reference that is not a string is dropped when the file is read.
    expect(parseTasks(JSON.stringify({ tasks: [{ id: 'k', title: 'T', card: 3 }] }))[0]).not.toHaveProperty('card');
    expect(parseTasks(serializeTasks(moved.tasks))).toEqual(moved.tasks);
  });
});

describe('a task about a record', () => {
  const acme = { collection: 'Scrawl/Companies', id: 'a1', name: 'Acme Corp', code: 'CUS-0012' };

  it('keeps the record through the file, and lets it go', () => {
    let tasks = addTask([], { title: 'Send the offer', record: acme }, undefined, 't1');
    tasks = addTask(tasks, { title: 'Renew domain' }, undefined, 't2');
    const read = parseList(serializeTasks(tasks)).tasks;
    expect(read[0]!.record).toEqual(acme);
    expect('record' in read[1]!).toBe(false);
    // A record written badly is no record.
    expect(parseTasks(JSON.stringify({ tasks: [{ id: 'x', title: 'x', record: { id: 'a1' } }] }))[0]!.record).toBeUndefined();
    const unlinked = updateTask(read, 't1', { record: null });
    expect('record' in unlinked[0]!).toBe(false);
    expect(updateTask(read, 't2', { record: acme })[1]!.record).toEqual(acme);
  });

  it('is found from the record, the open ones first, and follows its collection when it moves', () => {
    let inbox = addTask([], { title: 'Call Lena', record: acme, due: '2026-10-14' }, undefined, 't1');
    inbox = addTask(inbox, { title: 'Send the offer', record: acme, due: '2026-10-08' }, undefined, 't2');
    inbox = setDone(addTask(inbox, { title: 'Send the deck', record: acme }, undefined, 't3'), 't3', true);
    const other = addTask([], { title: 'Book the room', record: { ...acme, id: 'b2', name: 'Globex' } }, undefined, 't4');
    const found = recordTasks({ Inbox: inbox, 'Scrawl/Tasks': other }, 'Scrawl/Companies', 'a1');
    expect(found.map((f) => f.task.title)).toEqual(['Send the offer', 'Call Lena', 'Send the deck']);
    const moved = relinkTaskRecords({ sections: [], tasks: inbox }, 'Scrawl/Companies', 'Work/Companies');
    expect(moved.tasks.every((t) => t.record?.collection === 'Work/Companies')).toBe(true);
  });
});

describe('what mattered on a task, and who worked on it', () => {
  const kaan = { name: 'Kaan', id: 'k' };
  const agent = { name: 'ChatGPT · Kaan', id: 'k:ba44b6c4' };
  const at = (minutes: number) => () => new Date(Date.parse('2026-10-20T09:00:00.000Z') + minutes * 60_000);
  const kinds = (task: { timeline?: { kind: string; byId?: string }[] } | undefined) => (task?.timeline ?? []).map((e) => `${e.kind}:${e.byId}`);

  it('writes who it is given to, done and opened again, each with who did it', () => {
    let tasks = addTask([], { title: 'Collect the October feedback', assignee: { id: 'k:ba44b6c4', name: 'ChatGPT' } }, at(0), 'x', kaan);
    expect(tasks[0]!.timeline).toEqual([expect.objectContaining({ kind: 'assign', by: 'Kaan', byId: 'k', given: { id: 'k:ba44b6c4', name: 'ChatGPT' } })]);
    tasks = setDone(tasks, 'x', true, at(60), agent);
    tasks = setDone(tasks, 'x', false, at(120), kaan);
    tasks = updateTask(tasks, 'x', { assignee: { id: 'k:4f2a9c1e', name: 'Claude Code (Laptop)' } }, at(121), kaan);
    tasks = updateTask(tasks, 'x', { title: 'Collect the feedback' }, at(122), agent);
    expect(kinds(tasks[0])).toEqual(['assign:k', 'done:k:ba44b6c4', 'reopen:k', 'assign:k']);
    expect(tasks[0]!.workedOn!.map((w) => [w.id, w.at])).toEqual([
      ['k', '2026-10-20T11:01:00.000Z'],
      ['k:ba44b6c4', '2026-10-20T11:02:00.000Z'],
    ]);
  });

  it('writes done on each subtask a done task closes, and an Undo takes back its own entry', () => {
    let tasks = addTask([], { title: 'Release' }, at(0), 'p', kaan);
    tasks = addTask(tasks, { title: 'Notes', parent: 'p' }, at(0), 'c', kaan);
    tasks = setDone(tasks, 'p', true, at(5), agent);
    expect(kinds(tasks.find((t) => t.id === 'c'))).toEqual(['done:k:ba44b6c4']);
    // Undo right after, by the same one: as if it was never done.
    tasks = reopenTasks(tasks, ['p', 'c'], at(6), agent);
    expect(tasks.every((t) => !t.done && t.timeline === undefined)).toBe(true);
    // Done by one and opened by another: that is written.
    tasks = setDone(tasks, 'c', true, at(7), agent);
    tasks = reopenTasks(tasks, ['c'], at(8), kaan);
    expect(kinds(tasks.find((t) => t.id === 'c'))).toEqual(['done:k:ba44b6c4', 'reopen:k']);
  });

  it('reads and writes back what it wrote, an entry it does not know as it came, and goes to another list with it', () => {
    let list: TaskList = { sections: [], tasks: setDone(addTask([], { title: 'A' }, at(0), 'a', kaan), 'a', true, at(1), agent) };
    const text = serializeList(list).replace('"timeline": [', '"timeline": [{ "id": "z", "at": "2026-10-21T00:00:00.000Z", "kind": "snooze", "until": "2026-10-22" },');
    list = parseList(text);
    expect(kinds(list.tasks[0])).toEqual(['unknown:undefined', 'done:k:ba44b6c4']);
    expect((JSON.parse(serializeList(list)) as { tasks: { timeline: { kind: string; until?: string }[] }[] }).tasks[0]!.timeline[0]).toEqual({ id: 'z', at: '2026-10-21T00:00:00.000Z', kind: 'snooze', until: '2026-10-22' });
    expect(parseList(serializeList(list))).toEqual(list);
    const moved = moveTaskToList(list, { sections: [], tasks: [] }, 'a', null, at(2));
    expect(moved.to.tasks[0]!.timeline).toEqual(list.tasks[0]!.timeline);
    expect(moved.to.tasks[0]!.workedOn).toEqual(list.tasks[0]!.workedOn);
  });

  it('merges the timeline and who worked on it from two devices', () => {
    const base = serializeList({ sections: [], tasks: addTask([], { title: 'A' }, at(0), 'a', kaan) });
    const local = serializeList({ sections: [], tasks: updateTask(parseList(base).tasks, 'a', { assignee: { id: 'm', name: 'Mert' } }, at(5), kaan) });
    const remote = serializeList({ sections: [], tasks: setDone(parseList(base).tasks, 'a', true, at(6), agent) });
    const merged = parseList(mergeFile('tasks', base, local, remote).text).tasks[0]!;
    expect(kinds(merged)).toEqual(['assign:k', 'done:k:ba44b6c4']);
    expect(merged.workedOn!.map((w) => w.id).sort()).toEqual(['k', 'k:ba44b6c4']);
    expect(merged.done).toBe(true);
    expect(merged.assignee).toEqual({ id: 'm', name: 'Mert' });
  });
});

describe('a task’s labels', () => {
  const at = () => new Date('2026-10-23T10:00:00.000Z');

  it('come with a new task, trimmed and once each, and are left out when there are none', () => {
    const [task] = addTask([], { title: 'Call the accountant', labels: [' call ', 'Waiting', 'waiting', ''] }, at, 't1');
    expect(task!.labels).toEqual(['call', 'Waiting']);
    expect(addTask([], { title: 'Plain', labels: [' '] }, at, 't2')[0]).not.toHaveProperty('labels');
  });

  it('change with an edit, and go when it leaves none', () => {
    const tasks = addTask([], { title: 'Call the accountant', labels: ['call'] }, at, 't1');
    expect(updateTask(tasks, 't1', { labels: ['call', 'Waiting', 'CALL'] }, at)[0]!.labels).toEqual(['call', 'Waiting']);
    expect(updateTask(tasks, 't1', { labels: [] }, at)[0]).not.toHaveProperty('labels');
  });

  it('are read from the file, leaving out what is not one', () => {
    const text = JSON.stringify({ version: 1, sections: [], tasks: [{ id: 'a', title: 'A', labels: ['call', 7, '', 'waiting'] }, { id: 'b', title: 'B', labels: 'call' }] });
    const tasks = parseList(text).tasks;
    expect(tasks[0]!.labels).toEqual(['call', 'waiting']);
    expect(tasks[1]).not.toHaveProperty('labels');
  });
});
