import { addCard, newBoard, parseBoard, serializeBoard } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';

// Session reads `window` and `localStorage` as it is imported; nothing here draws.
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: () => {},
  removeEventListener: () => {},
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
});

const { Session } = await import('./session');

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
});
