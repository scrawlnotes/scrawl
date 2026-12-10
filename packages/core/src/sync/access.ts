import type { VaultFs } from '../fs';
import { keyOf } from './paths';

// What was made restricted on this device and is not on the server yet (design/permissions.md
// 5.4): a new file or folder goes there with who sees it, in the same change, so that no one else
// sees it on the way. Kept on the device; only a Scrawl server takes it.

/**
 * Who sees a file put in Files, used by nothing: everyone in the space, as `people`. An attached
 * file nothing uses is otherwise seen only by whoever sent it, as it goes before the note that
 * uses it (design/permissions.md 2.5).
 */
export const EVERYONE = '*';

/** Where it is kept: never synced. */
export const ACCESS_FILE = '.scrawl/sync-access.json';
/** An entry whose file or folder is not here for this long was given up: one made by that name later is not restricted by it. */
const GIVEN_UP_MS = 24 * 60 * 60 * 1000;

export interface PendingAccess {
  path: string;
  /** Who sees it, by account, its maker among them. */
  people: string[];
  /** When it was asked, in milliseconds. */
  at: number;
}

export async function readPendingAccess(fs: VaultFs): Promise<PendingAccess[]> {
  try {
    const items = (JSON.parse(await fs.readText(ACCESS_FILE)) as { items?: unknown }).items;
    if (!Array.isArray(items)) return [];
    return items.filter((item): item is PendingAccess => typeof item?.path === 'string' && Array.isArray(item.people) && item.people.every((id: unknown) => typeof id === 'string') && typeof item.at === 'number');
  } catch {
    return [];
  }
}

/** Changes the list as it is on the device now, so that one asked for meanwhile stays. */
export async function changePendingAccess(fs: VaultFs, change: (items: PendingAccess[]) => PendingAccess[]): Promise<void> {
  const items = change(await readPendingAccess(fs));
  if (items.length === 0) await fs.remove(ACCESS_FILE).catch(() => undefined);
  else await fs.writeText(ACCESS_FILE, `${JSON.stringify({ version: 1, items }, null, 2)}\n`);
}

/**
 * Asks that a new file or folder go to the server seen by `people` only. Written before the item
 * itself, so that no turn of sync finds the item without it.
 */
export function restrictWhenSent(fs: VaultFs, path: string, people: string[], now = Date.now()): Promise<void> {
  const key = keyOf(path);
  return changePendingAccess(fs, (items) => [...items.filter((item) => keyOf(item.path) !== key), { path, people, at: now }]);
}

/**
 * The files of a space, where the first file or folder made through them goes to the server seen by
 * `people` only: for Create, which learns the item's name only as it writes it (design/permissions.md 5.4).
 */
export function restrictingFirst(fs: VaultFs, people: string[]): VaultFs {
  let first = true;
  const before = async (path: string) => {
    if (!first) return;
    first = false;
    await restrictWhenSent(fs, path, people);
  };
  // Each call goes to `fs` itself: a class's methods need it as `this`.
  return {
    list: (dir) => fs.list(dir),
    readText: (path) => fs.readText(path),
    readBlob: (path) => fs.readBlob(path),
    move: (from, to) => fs.move(from, to),
    remove: (path) => fs.remove(path),
    writeText: async (path, text) => (await before(path), fs.writeText(path, text)),
    writeBlob: async (path, data) => (await before(path), fs.writeBlob(path, data)),
    writeBlobInParts: async (path, data, options) => (await before(path), fs.writeBlobInParts(path, data, options)),
    mkdir: async (path) => (await before(path), fs.mkdir(path)),
    ...(fs.moveDir && { moveDir: (from: string, to: string) => fs.moveDir!(from, to) }),
    ...(fs.stat && { stat: (path: string) => fs.stat!(path) }),
  };
}

/** Whether an entry was given up: its item not here, and asked long ago. */
export const givenUp = (item: PendingAccess, here: boolean, now: number) => !here && now - item.at > GIVEN_UP_MS;
