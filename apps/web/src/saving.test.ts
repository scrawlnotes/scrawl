import { addCard, FAVORITES_FILE, LABELS_FILE, MemoryFs, MultiFs, newBoard, parseBoard, parseFavorites, parseLabels, saveFavorites, serializeBoard } from '@scrawlnotes/core';
import { describe, expect, it, vi } from 'vitest';

// Session reads `window` and `localStorage` as it is imported; nothing here draws.
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: () => {},
  removeEventListener: () => {},
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
});

// A space's copy in the browser's storage, made a moment later as there.
vi.mock('./opfsFs', async (real) => ({ ...(await real<object>()), openBrowserVaultAt: () => new Promise((made) => setTimeout(() => made(new MemoryFs()))) }));

const { Session } = await import('./session');
const { UPCOMING } = await import('./items');

describe('saving a note', () => {
  it('does not take its own save, still being written, for another program’s (no conflict copy)', async () => {
    const files = new Map([['Plan.md', 'One']]);
    let written!: () => void;
    const writing = new Promise<void>((done) => (written = done));
    let release!: () => void;
    const released = new Promise<void>((done) => (release = done));
    let slow = true;
    const copies: string[] = [];
    const s = new Session() as any;
    Object.assign(s, {
      fs: {
        readText: async (path: string) => files.get(path)!,
        // The first save lands on disk at once but its call comes back late, as over IPC.
        writeText: async (path: string, text: string) => {
          files.set(path, text);
          if (slow) {
            slow = false;
            written();
            await released;
          }
        },
      },
      keep: async () => {},
      conflictCopy: async (_: string, text: string) => void copies.push(text),
      readWritten: async () => {},
      trashUnlinkedFiles: async () => {},
      flushKeys: () => {},
      markSaved: () => {},
    });
    s.disk.set('Plan.md', 'One');

    s.pending.set('Plan.md', 'One two');
    const first = s.flush();
    await writing;
    // Typed on while the first save is being written; a rescan saves it.
    s.pending.set('Plan.md', 'One two three');
    const second = s.flush();
    release();
    await Promise.all([first, second]);

    expect(copies).toEqual([]);
    expect(files.get('Plan.md')).toBe('One two three');
  });
});

describe('a change made here', () => {
  it('asks for a sync turn soon, as a save does: a note moved to another space (H13)', async () => {
    const s = new Session() as any;
    const seen: boolean[] = [];
    s.subscribe(() => seen.push(s.getSnapshot().saved));
    Object.assign(s, {
      at: (path: string) => ({ space: path.startsWith('sp-team/') ? 'sp-team' : null, fs: {}, local: path }),
      isFolder: () => false,
      moveAcross: async () => 'sp-team/Plan.md',
    });
    await s.move('Plan.md', 'sp-team/');
    // Unsaved, then saved again: the sync service starts a turn on that.
    expect(seen).toEqual([false, true]);
  });
});

describe('a page that goes away before a change is in its file', () => {
  const path = 'Launch.board.json';
  const empty = newBoard('Launch', 'simple');
  const titles = (text: string) => parseBoard(text).cards.map((card) => card.title).sort();
  /** A session with the board open, its writes ending or cut off. */
  const session = (files: Map<string, string>, writes: boolean) => {
    const s = new Session() as any;
    Object.assign(s, {
      fs: {
        at: (at: string) => ({ local: at }),
        readText: async (at: string) => files.get(at)!,
        writeText: async (at: string, text: string) => (writes ? void files.set(at, text) : new Promise<void>(() => {})),
      },
      trashUnlinkedFiles: async () => {},
    });
    s.set({ boards: { [path]: parseBoard(files.get(path)!) } });
    s.records.set(path, files.get(path)!);
    return s;
  };

  it('keeps the card added, and the next opening puts it beside what was written meanwhile', async () => {
    const files = new Map([[path, serializeBoard(empty)]]);
    const cut = session(files, false);
    cut.changeBoard(path, (board: typeof empty) => addCard(board, { title: 'Press release' }));
    cut.goingAway();
    expect(titles(files.get(path)!)).toEqual([]);

    // Sync, or the app in another tab, wrote to the board before it is opened again.
    files.set(path, serializeBoard(addCard(empty, { title: 'From elsewhere' })));
    await session(files, true).writeUnsaved();
    expect(titles(files.get(path)!)).toEqual(['From elsewhere', 'Press release']);
    expect(store.get('scrawl.unwritten')).toBeUndefined();
  });

  it('keeps nothing once the change is written: a card deleted since does not come back', async () => {
    const files = new Map([[path, serializeBoard(empty)]]);
    const s = session(files, true);
    s.changeBoard(path, (board: typeof empty) => addCard(board, { title: 'Press release' }));
    // Shown again after it went away, as a page Back brings: its write ends.
    s.goingAway();
    expect(store.get('scrawl.unwritten')).toContain('Press release');
    await s.taskWrites;
    expect(titles(files.get(path)!)).toEqual(['Press release']);
    expect(store.get('scrawl.unwritten')).toBeUndefined();
    s.goingAway();
    expect(store.get('scrawl.unwritten')).toBeUndefined();
  });

  it('leaves what the app closed in another tab kept, for the next opening to write', async () => {
    const files = new Map([[path, serializeBoard(empty)]]);
    const cut = session(files, false);
    cut.changeBoard(path, (board: typeof empty) => addCard(board, { title: 'Press release' }));
    cut.goingAway();

    const other = session(files, true);
    other.changeBoard(path, (board: typeof empty) => addCard(board, { title: 'From this tab' }));
    await other.taskWrites;
    expect(store.get('scrawl.unwritten')).toContain('Press release');

    await session(files, true).writeUnsaved();
    expect(titles(files.get(path)!)).toEqual(['From this tab', 'Press release']);
  });
});

describe('settings changed as the page goes away', () => {
  /** A session with these files, its writes ending or, once `cut`, never. */
  const session = (personal: MemoryFs, team: MemoryFs) => {
    const s = new Session() as any;
    Object.assign(s, { personal, opened: new Map([['sp-0a1b2c3d', { fs: team }]]), fs: new MultiFs(personal, new Map([['sp-0a1b2c3d', team]])) });
    return s;
  };
  const cut = (fs: MemoryFs) => Object.assign(fs, { writeText: () => new Promise<void>(() => {}) });
  const uncut = (fs: MemoryFs) => delete (fs as Partial<MemoryFs>).writeText;
  const starred = async (fs: MemoryFs) => parseFavorites(await fs.readText(FAVORITES_FILE)).map((each) => 'item' in each && each.item);

  it('keeps the star and the label, and the next opening puts them beside what was written meanwhile', async () => {
    const [personal, team] = [cut(new MemoryFs()), cut(new MemoryFs())];
    const s = session(personal, team);
    s.star({ item: 'Plan.md' }, true);
    s.addLabel('@sp-0a1b2c3d/Launch.board.json', 'urgent');
    s.goingAway();
    // The writes begin, and are cut off.
    await new Promise((done) => setTimeout(done));

    uncut(personal);
    uncut(team);
    await saveFavorites(personal, [{ item: 'Elsewhere.md' }]);
    await session(personal, team).writeUnsaved();
    expect((await starred(personal)).sort()).toEqual(['Elsewhere.md', 'Plan.md']);
    expect(parseLabels(await team.readText(LABELS_FILE)).map((label) => label.name)).toEqual(['urgent']);
    expect(store.get('scrawl.unwritten')).toBeUndefined();
  });

  it('keeps only what is not written yet: a star put on, written, and taken off again stays off', async () => {
    const [personal, team] = [new MemoryFs(), new MemoryFs()];
    const s = session(personal, team);
    s.star({ item: 'Plan.md' }, true);
    s.star({ item: 'Plan.md' }, false);
    const write = personal.writeText.bind(personal);
    // The first is written, the second is cut off.
    let writes = 0;
    personal.writeText = (path, text) => (writes++ === 0 ? write(path, text) : new Promise<void>(() => {}));
    await expect.poll(() => writes).toBe(2);
    s.goingAway();

    uncut(personal);
    expect(await starred(personal)).toEqual(['Plan.md']);
    await session(personal, team).writeUnsaved();
    expect(await starred(personal)).toEqual([]);
  });

  it('keeps nothing once all is written', async () => {
    const s = session(new MemoryFs(), new MemoryFs());
    s.star({ item: 'Plan.md' }, true);
    await s.taskWrites;
    s.goingAway();
    expect(store.get('scrawl.unwritten')).toBeUndefined();
  });
});

describe('opening', () => {
  it('leaves on screen what was opened while a note was still being read, as Tasks while the app opens', async () => {
    let read!: (text: string) => void;
    const s = new Session() as any;
    Object.assign(s, { fs: { readText: () => new Promise<string>((done) => (read = done)) }, editor: { createState: () => ({}) }, saveWorkspace: () => {} });
    s.set({ tabs: ['Plan.md'], active: null });
    const first = s.open('Plan.md');
    await s.open(UPCOMING);
    read('Plan');
    await first;
    expect(s.getSnapshot()).toMatchObject({ active: UPCOMING, tabs: ['Plan.md', UPCOMING] });
  });
});

describe('adding a space', () => {
  it('adds one once when a sign-in and the personal space’s list bring it at the same time', async () => {
    const s = new Session() as any;
    s.reloadSpaces = async () => {};
    const source = (space: string) => ({ provider: 'server', account: 'mert@scrawl.test', place: { url: 'https://acme.test', space } });
    const add = (id: string) => s.addSpace('Acme', source(id), id, true);
    expect(await Promise.all([add('sp-acme0001'), add('sp-acme0001'), add('sp-north001')])).toEqual(['sp-acme0001', 'sp-acme0001', 'sp-north001']);
    expect(JSON.parse(store.get('scrawl.spaces')!).map((each: { id: string }) => each.id)).toEqual(['sp-acme0001', 'sp-north001']);
  });
});
