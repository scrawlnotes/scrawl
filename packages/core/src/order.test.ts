import { describe, expect, it } from 'vitest';
import { createCollection, loadCollection } from './collection';
import { carryCreated, guessCreated, markCreated, readCreated } from './created';
import { MemoryFs } from './fs';
import { keepVersion } from './history';
import { DEFAULT_LOOK, mergeOrders, moveOrders, parseOrders, placeNode, serializeOrders, sortedNodes } from './order';
import { mergeOrder } from './sync/merge-records';
import { loadWorkspace, readTree, saveWorkspace, type TreeNode } from './vault';

const node = (kind: TreeNode['kind'], name: string, modified: number, children?: TreeNode[]): TreeNode => ({
  kind,
  name,
  path: `Work/${name}`,
  modified,
  ...(children && { children }),
});
const names = (nodes: TreeNode[]) => nodes.map((each) => each.name);

describe('a folder’s order', () => {
  const items = [
    node('note', 'Brief.md', 300),
    node('tasks', 'Sprint.tasks.json', 100),
    node('folder', 'Old', 50, [node('note', 'Kept.md', 900)]),
    node('board', 'Roadmap.board.json', 200),
    node('note', 'Agenda 10.md', 400),
    node('note', 'Agenda 2.md', 150),
  ];
  const made: Record<string, number> = { 'Work/Brief.md': 10, 'Work/Agenda 10.md': 30, 'Work/Agenda 2.md': 20 };
  const created = (each: TreeNode) => made[each.path];

  it('puts the folders on top, then the kinds, the latest made first, unless it is set otherwise', () => {
    expect(names(sortedNodes(items, DEFAULT_LOOK, { created }))).toEqual(['Old', 'Sprint.tasks.json', 'Roadmap.board.json', 'Agenda 10.md', 'Agenda 2.md', 'Brief.md']);
    // Without the folders on top, a folder is among the kinds.
    expect(names(sortedNodes(items, { group: 'type', by: 'name', dir: 'asc', foldersFirst: false }))).toEqual(['Sprint.tasks.json', 'Roadmap.board.json', 'Old', 'Agenda 2.md', 'Agenda 10.md', 'Brief.md']);
    expect(names(sortedNodes(items, { group: 'type', by: 'name', dir: 'desc' }))).toEqual(['Old', 'Sprint.tasks.json', 'Roadmap.board.json', 'Brief.md', 'Agenda 10.md', 'Agenda 2.md']);
    // Not grouped and without the folders on top, everything goes together.
    expect(names(sortedNodes(items, { group: 'none', by: 'name', dir: 'asc', foldersFirst: false }))).toEqual(['Agenda 2.md', 'Agenda 10.md', 'Brief.md', 'Old', 'Roadmap.board.json', 'Sprint.tasks.json']);
  });

  it('goes by hand as it was dragged, what came since on top, the newest first', () => {
    const start = sortedNodes(items, DEFAULT_LOOK, { created });
    // Nothing moves until something is dragged: then all of it is in the order, as it shows.
    const orders = placeNode({}, 'Work/Brief.md', start, { path: 'Work/Sprint.tasks.json', after: false });
    expect(orders).toEqual({ Work: ['Old', 'Brief.md', 'Sprint.tasks.json', 'Roadmap.board.json', 'Agenda 10.md', 'Agenda 2.md'] });
    const now = [...items, node('note', 'New.md', 1), node('board', 'Newer.board.json', 1)];
    const since = (each: TreeNode) => ({ 'Work/New.md': 50, 'Work/Newer.board.json': 60 })[each.path] ?? created(each);
    expect(names(sortedNodes(now, DEFAULT_LOOK, { created: since }, orders.Work))).toEqual(['Newer.board.json', 'New.md', ...orders.Work!]);
    // On top of the folder without a place, after another at its end.
    expect(placeNode(orders, 'Work/New.md', start).Work![0]).toBe('New.md');
    expect(placeNode(orders, 'Work/Old', sortedNodes(items, DEFAULT_LOOK, { created }, orders.Work), { path: 'Work/Agenda 2.md', after: true }).Work!.at(-1)).toBe('Old');
  });

  it('keeps the order by hand through a rename and a move, and from both devices', () => {
    const orders = { '': ['Work', 'Home'], Work: ['a.md', 'b.md', 'Old'], 'Work/Old': ['c.md'] };
    expect(moveOrders(orders, 'Work/b.md', 'Work/z.md').Work).toEqual(['a.md', 'z.md', 'Old']);
    expect(moveOrders(orders, 'Work/b.md', 'Home/b.md').Work).toEqual(['a.md', 'Old']);
    expect(moveOrders(orders, 'Work', 'Office')).toEqual({ '': ['Office', 'Home'], Office: ['a.md', 'b.md', 'Old'], 'Office/Old': ['c.md'] });
    expect(moveOrders(orders, 'Home/x.md', 'Home/y.md')).toBe(orders);
    expect(parseOrders(serializeOrders(orders))).toEqual(orders);
    expect(parseOrders('{"folders":{"Work":["a.md","a.md",3],"Home":7}}')).toEqual({ Work: ['a.md'] });
    // One device dragged, the other made something and renamed a folder.
    const merged = mergeOrders(orders, { ...orders, Work: ['b.md', 'a.md', 'Old'] }, { '': ['Work', 'Home'], Work: ['n.md', 'a.md', 'b.md', 'Older'], 'Work/Older': ['c.md'] }, mergeOrder);
    expect(merged).toEqual({ '': ['Work', 'Home'], Work: ['n.md', 'b.md', 'Older', 'a.md'], 'Work/Older': ['c.md'] });
  });

  it('goes by when things were last written, a folder by what is in it', () => {
    expect(names(sortedNodes(items, { group: 'none', by: 'modified', dir: 'desc' }, { created }))).toEqual(['Old', 'Agenda 10.md', 'Brief.md', 'Roadmap.board.json', 'Agenda 2.md', 'Sprint.tasks.json']);
  });

  it('goes by when things were made, what is not known by when it was written', () => {
    expect(names(sortedNodes(items, { group: 'none', by: 'created', dir: 'asc' }, { created }))).toEqual(['Old', 'Brief.md', 'Agenda 2.md', 'Agenda 10.md', 'Sprint.tasks.json', 'Roadmap.board.json']);
    expect(names(sortedNodes(items, { group: 'type', by: 'created', dir: 'desc' }, { created }))).toEqual(['Old', 'Sprint.tasks.json', 'Roadmap.board.json', 'Agenda 10.md', 'Agenda 2.md', 'Brief.md']);
  });

  it('takes a collection’s times from its files: the newest written, the oldest for when it was made', async () => {
    const fs = new MemoryFs();
    // A memory vault counts the writes as their times: the collection first, then the note, then a record.
    const dir = await createCollection(fs, 'Work', 'Leads', 'blank');
    await fs.writeText('Work/Brief.md', 'brief');
    await fs.writeText(`${dir}/acme.md`, '---\nid: acme\n---\n');
    const leads = await loadCollection(fs, dir);
    const [work] = await readTree(fs);
    const brief = work!.children!.find((each) => each.kind === 'note')!;
    expect(leads.written!.first).toBeLessThan(brief.modified!);
    expect(leads.written!.last).toBeGreaterThan(brief.modified!);
    const written = (each: TreeNode) => (each.kind === 'collection' ? leads.written : undefined);
    expect(names(sortedNodes(work!.children!, { group: 'none', by: 'modified', dir: 'desc' }, { written }))).toEqual(['Leads', 'Brief.md']);
    expect(names(sortedNodes(work!.children!, { group: 'none', by: 'created', dir: 'desc' }, { written }))).toEqual(['Brief.md', 'Leads']);
  });

  it('is kept on the device by folder, the default left out', async () => {
    const fs = new MemoryFs();
    await saveWorkspace(fs, {
      tabs: [],
      active: null,
      boards: {},
      keys: {},
      collections: {},
      folders: { Work: { group: 'none', by: 'name', dir: 'asc', foldersFirst: false }, Old: { group: 'type', by: 'created', dir: 'desc', foldersFirst: true }, Bad: { group: 'x' } as never },
    });
    expect((await loadWorkspace(fs)).folders).toEqual({ Work: { group: 'none', by: 'name', dir: 'asc', foldersFirst: false }, Old: { group: 'type', by: 'created', dir: 'desc' } });
  });
});

describe('when things were made', () => {
  it('is the earliest time any device wrote, and follows a rename or a move', async () => {
    const fs = new MemoryFs();
    await markCreated(fs, 'laptop', { 'Work/Plan.md': new Date(2026, 9, 1), Work: new Date(2026, 8, 1) });
    await markCreated(fs, 'phone', { 'work/plan.md': new Date(2026, 9, 2), 'Work/List.tasks.json': new Date(2026, 9, 3) });
    // A device does not write a time over the one it has.
    await markCreated(fs, 'laptop', { 'Work/Plan.md': new Date(2026, 9, 5) });
    let times = await readCreated(fs);
    expect(times.get('work/plan.md')).toBe(new Date(2026, 9, 1).getTime());
    expect(times.get('work/list.tasks.json')).toBe(new Date(2026, 9, 3).getTime());

    await carryCreated(fs, 'phone', 'Work', 'Clients/Work');
    times = await readCreated(fs);
    expect(times.get('clients/work')).toBe(new Date(2026, 8, 1).getTime());
    expect(times.get('clients/work/plan.md')).toBe(new Date(2026, 9, 1).getTime());
    expect(times.get('clients/work/list.tasks.json')).toBe(new Date(2026, 9, 3).getTime());
  });

  it('is worked out once for what was made before: a note’s name, its first version, else when it was written', async () => {
    const fs = new MemoryFs();
    await fs.writeText('Inbox/2026-10-05 143207.md', 'scratch');
    await fs.writeText('Work/Call.md', 'now');
    await keepVersion(fs, 'Work/Call.md', 'before', { now: new Date(2026, 9, 3, 9, 0) });
    const guessed = await guessCreated(fs, 'laptop', [
      { path: 'Inbox/2026-10-05 143207.md', modified: Date.UTC(2026, 9, 10) },
      { path: 'Work/Call.md', modified: Date.UTC(2026, 9, 10) },
      { path: 'Work/Board.board.json', modified: 1000 },
    ]);
    expect(guessed).toEqual({
      'inbox/2026-10-05 143207.md': new Date(2026, 9, 5, 14, 32, 7).getTime(),
      'work/call.md': new Date(2026, 9, 3, 9, 0).getTime(),
      'work/board.board.json': 1000,
    });
    // Written down, it is not worked out again.
    expect(await guessCreated(fs, 'laptop', [{ path: 'Work/Call.md', modified: 5 }])).toEqual({});
    expect((await readCreated(fs)).get('work/call.md')).toBe(new Date(2026, 9, 3, 9, 0).getTime());
  });
});
