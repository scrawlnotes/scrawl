import { readFileSync } from 'node:fs';
import { BOARD_EXT, CREATED_DIR, EVERYONE, filesOf, isSynced, PIECE_EXTS, pathKey as keyOf, TASK_LIST_EXT } from '@scrawlnotes/core';
import { chainOf, checkList, checkShared, derived, listOver, membersOf, type Rules, rulesOf, seersOf, TRASH_DIR, TRASH_INDEX, View } from './access';
import { Refused } from './auth';
import type { Blobs, Taken } from './blobs';
import { type Db, transaction } from './db';

// A space's files as the sync engine knows a remote (packages/core/src/sync/remote.ts): a path
// is the same whatever its case or Unicode form; a file's tag is the digest of its content, so it
// changes when the content does and only then, and stays through a move; a write, a move and a
// removal go through only while the file is as the device last saw it. Every change takes the
// space's next number, and what changed since a number is the list of changes. See
// design/server.md, sections 4 and 5.
//
// Each person lists, reads and writes only what they see (design/permissions.md 4): what is
// restricted away from them is not there for them, and its name is taken. Who stops seeing
// something hears it in `hidden`; who starts seeing it gets it again, its row numbered anew. A
// restriction goes with what is moved, and a move never makes something seen by more people.
// An attached file is seen as what links to it is, an item in the trash as where it came from
// (design/permissions.md 2.5): the server keeps what uses each in `uses`, from the files' text.
// The trash's index and the times things were made name every file of the space: each person
// gets them without what they do not see, and what they write back keeps it (4.6).

/** The file is not as the device last saw it, or not there; nothing was done. */
export class Conflict extends Error {
  constructor(readonly path: string) {
    super(`Changed on the server: ${path}`);
    this.name = 'Conflict';
  }
}

/** A path the server does not keep: empty parts, `..`, control characters, a device's own files. */
export class BadPath extends Error {
  constructor(readonly path: string) {
    super(`Not a path the server keeps: ${path}`);
    this.name = 'BadPath';
  }
}

/** Who made a change, kept with it. */
export interface Actor {
  account: string;
  device: string;
}

export type Entry = { path: string; kind: 'file'; tag: string; size: number; hash: string } | { path: string; kind: 'dir' };

export interface ChangesPage {
  changed: Entry[];
  removed: string[];
  cursor: string;
  /** The listing is everything there is, though a cursor was given: the cursor was older than what the server remembers. */
  full?: true;
  /** More of the listing follows: asked for with `cursor` again, or for an entire listing with `after` and `at`. */
  more?: true;
  after?: string;
  at?: number;
  /** Paths the person stopped seeing: deleted from their devices, not sent to the trash (design/permissions.md 5.1). */
  hidden?: string[];
}

interface Row {
  key: string;
  path: string;
  kind: 'file' | 'dir';
  hash: string | null;
  size: number;
  seq: number;
  deleted: number;
  /** On a restricted item's row deleted or moved away: who saw it then, as JSON; null on any other. */
  seen_by: string | null;
}

/** The most entries one page of a listing has. */
export const PAGE = 1000;
const MAX_PATH = 1024;

/** The path as the server keeps it, or a `BadPath`. */
export function checkPath(asked: string): string {
  // Kept in NFC, as every path in Scrawl is: a letter and its mark apart (NFD) is the same name (design/unicode-names.md 3.3).
  const path = asked.normalize('NFC');
  const parts = path.split('/');
  // eslint-disable-next-line no-control-regex
  const bad = path.length > MAX_PATH || parts.some((p) => p === '' || p === '.' || p === '..' || /[\u0000-\u001f\u007f\\]/.test(p));
  if (bad || !isSynced(path)) throw new BadPath(path);
  return path;
}

const entryOf = (row: Row): Entry =>
  row.kind === 'dir' ? { path: row.path, kind: 'dir' } : { path: row.path, kind: 'file', tag: row.hash!, size: row.size, hash: row.hash! };

/** The keys inside a folder's key, as a range: `/` is followed by `0`, so nothing else falls between. */
const inside = (key: string) => [`${key}/`, `${key}0`] as const;

/** Whether someone hears of a row: of something there, when they see it; of a restricted item gone, when they saw it. */
const heard = (row: Pick<Row, 'path' | 'deleted' | 'seen_by'>, account: string, view: View) =>
  row.deleted ? row.seen_by === null || (JSON.parse(row.seen_by) as string[]).includes(account) : view.sees(row.path);

/** Files whose text links to attached files: notes and records, lists, boards, and tasks, sections and cards in the trash. */
const LINKING = ['.md', BOARD_EXT, TASK_LIST_EXT, ...Object.values(PIECE_EXTS)];
const linking = (key: string) => LINKING.some((ext) => key.endsWith(ext));

/** The files every device of a space writes names into: the trash's index, and when each thing was made. */
const shared = (key: string) => key === TRASH_INDEX || (key.startsWith(`${CREATED_DIR}/`) && key.endsWith('.json'));

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Where a row of the trash's index has its item; null for a row that is not one. */
const itemOf = (row: unknown) => (isObject(row) && typeof row.name === 'string' && typeof row.from === 'string' ? `${TRASH_DIR}/${row.name}` : null);

/** A shared file as one person is to see it, without the rows of what they do not see; null when they see it all, or it cannot be read. */
function sift(key: string, text: string, sees: (path: string) => boolean): string | null {
  const data = json(text);
  if (key === TRASH_INDEX) {
    if (!isObject(data) || !Array.isArray(data.items)) return null;
    const items = data.items.filter((row) => {
      const at = itemOf(row);
      return at !== null && sees(at);
    });
    return items.length === data.items.length ? null : `${JSON.stringify({ ...data, items }, null, 2)}\n`;
  }
  if (!isObject(data)) return null;
  const times = Object.entries(data).filter(([path]) => sees(path));
  return times.length === Object.keys(data).length ? null : JSON.stringify(Object.fromEntries(times), null, 1);
}

/** What a person wrote to a shared file, with the rows of what they do not see as they were: `mine` itself when none are. */
function mergeBack(key: string, mine: string, kept: string, sees: (path: string) => boolean): string {
  const [sent, was] = [json(mine), json(kept)];
  if (key === TRASH_INDEX) {
    const theirs = isObject(was) && Array.isArray(was.items) ? was.items.filter((row) => !(itemOf(row) && sees(itemOf(row)!))) : [];
    const own = isObject(sent) && Array.isArray(sent.items) ? sent.items : null;
    const seen = (own ?? []).filter((row) => itemOf(row) && sees(itemOf(row)!));
    if (theirs.length === 0 && own && seen.length === own.length) return mine;
    return `${JSON.stringify({ ...(isObject(sent) ? sent : { version: 1 }), items: [...seen, ...theirs] }, null, 2)}\n`;
  }
  const theirs = isObject(was) ? Object.entries(was).filter(([path]) => !sees(path)) : [];
  const own = isObject(sent) ? Object.entries(sent) : null;
  const seen = (own ?? []).filter(([path]) => sees(path));
  if (theirs.length === 0 && own && seen.length === own.length) return mine;
  return JSON.stringify(Object.fromEntries([...seen, ...theirs]), null, 1);
}

/** `path` with its first `depth` parts given as `to`: where something inside a moved folder goes. */
const under = (to: string, path: string, depth: number) => [to, ...path.split('/').slice(depth)].join('/');

export class SpaceFiles {
  constructor(
    private readonly db: Db,
    private readonly blobs: Blobs,
    private readonly now: () => number = Date.now,
    private readonly pageSize = PAGE,
    /** Told after every change, with the space's number then and who hears of it, null for everyone in it: for the live channel. */
    private readonly onChange: (space: string, seq: number, to: string[] | null) => void = () => undefined,
  ) {}

  /** Told after a file is written, with the hash it had before (null when it was not there) and has now: for the notifications it makes. */
  onWrite: (space: string, path: string, before: string | null, after: string, by: Actor) => void = () => undefined;

  /** Told after something new is made restricted, with its list: their devices hear that the space's restrictions changed. */
  onRestricted: (space: string, people: string[]) => void = () => undefined;

  /**
   * What changed since `cursor`, a page at a time. Without a cursor, or with one older than what
   * the server remembers, everything there is, in the order of the keys, as it stood at `at`;
   * what changes while it is read comes again in the next listing from that cursor.
   */
  changes(space: string, account: string, cursor: number | null, page: { after?: string; at?: number } = {}): ChangesPage {
    const { seq, oldest_seq } = this.db.prepare('SELECT seq, oldest_seq FROM spaces WHERE id = ?').get(space) as { seq: number; oldest_seq: number };
    const rules = rulesOf(this.db, space);
    const view = new View(rules, account);
    const seen = (row: Row) => entryOf(this.shown(space, row, account, rules));
    // A page is filled before it is sorted out for the person, and its cursor goes by every row: one may come empty, with more after it.
    if (cursor === null || cursor < oldest_seq) {
      const at = page.at ?? seq;
      const rows = this.db
        .prepare('SELECT * FROM entries WHERE space_id = ? AND deleted = 0 AND key > ? ORDER BY key LIMIT ?')
        .all(space, page.after ?? '', this.pageSize + 1) as unknown as Row[];
      const more = rows.length > this.pageSize;
      const shown = rows.slice(0, this.pageSize);
      // A device takes what an entire listing does not have as deleted, to its trash: what the person no longer sees is said apart, with the first page.
      const hidden = page.after === undefined ? [...new Set(this.hiddenOf(space, account).filter((path) => !view.sees(path)))] : [];
      return {
        changed: shown.filter((r) => view.sees(r.path)).map(seen),
        removed: [],
        ...(hidden.length > 0 && { hidden }),
        cursor: String(at),
        ...(cursor !== null && { full: true as const }),
        ...(more && { more: true as const, after: shown.at(-1)!.key, at }),
      };
    }
    const rows = this.db.prepare('SELECT * FROM entries WHERE space_id = ? AND seq > ? ORDER BY seq LIMIT ?').all(space, cursor, this.pageSize + 1) as unknown as Row[];
    const more = rows.length > this.pageSize;
    const shown = rows.slice(0, this.pageSize);
    const upTo = more ? shown.at(-1)!.seq : Math.max(cursor, seq);
    const hidden = (
      this.db.prepare('SELECT path FROM hidden WHERE space_id = ? AND account_id = ? AND seq > ? AND seq <= ? ORDER BY seq').all(space, account, cursor, upTo) as { path: string }[]
    ).map((row) => row.path);
    return {
      changed: shown.filter((r) => !r.deleted && view.sees(r.path)).map(seen),
      removed: shown.filter((r) => r.deleted && heard(r, account, view)).map((r) => r.path),
      ...(hidden.length > 0 && { hidden }),
      cursor: String(upTo),
      ...(more && { more: true as const }),
    };
  }

  /** A file there now that the person sees, or undefined; with null, the server's own look, which sees everything. */
  file(space: string, path: string, account: string | null): { path: string; hash: string; size: number } | undefined {
    const row = this.row(space, keyOf(path));
    if (!row || row.deleted || row.kind !== 'file') return undefined;
    const rules = rulesOf(this.db, space);
    if (account !== null && !new View(rules, account).sees(row.path)) return undefined;
    const seen = this.shown(space, row, account, rules);
    return { path: seen.path, hash: seen.hash!, size: seen.size };
  }

  /** Whether a file the person sees had this content before: a device with no record of its turns asks whether what it has is only old. */
  had(space: string, path: string, hash: string, account: string): boolean {
    const now = this.file(space, path, account);
    return now !== undefined && this.db.prepare('SELECT 1 FROM versions WHERE space_id = ? AND path = ? AND hash = ?').get(space, now.path, hash) !== undefined;
  }

  /**
   * Writes what was taken to `path`, while the file there has the tag `ifMatch`, or with null
   * while there is none; its folders are made as needed. A new file may come restricted to
   * `access`, a list of people, its restriction in the same change (design/permissions.md 4.4); a
   * new attached file put in Files, to everyone (`EVERYONE`), as nothing uses it.
   */
  write(space: string, asked: string, taken: Taken, ifMatch: string | null, by: Actor, access?: unknown): Entry {
    const path = checkPath(asked);
    this.blobs.keep(taken);
    let before: string | null = null;
    let after = taken.hash;
    const everyone = Array.isArray(access) && access.length === 1 && access[0] === EVERYONE;
    let restricted: string[] | null = null;
    const entry = this.telling(space, () => transaction(this.db, () => {
      const key = keyOf(path);
      const start = this.seqOf(space);
      const rules = rulesOf(this.db, space);
      this.checkSees(space, rules, path, by.account);
      const list = access === undefined || everyone ? null : this.newList(space, rules, path, access, ifMatch, by.account);
      const row = this.live(space, key);
      if (row?.kind === 'dir') throw new Conflict(path);
      // A shared file's tag is the one its person has of it.
      if (ifMatch === null ? row !== undefined : (row && this.shown(space, row, by.account, rules).hash) !== ifMatch) throw new Conflict(path);
      before = row?.hash ?? null;
      let size = taken.size;
      if (row && shared(key) && this.sifted(space, rules)) {
        // What they do not see of it stays as it was (design/permissions.md 4.6).
        const mine = this.text(taken.hash);
        const merged = mergeBack(key, mine, this.text(row.hash!), this.seer(space, by.account, rules));
        if (merged !== mine) {
          const bytes = Buffer.from(merged);
          after = this.blobs.keepBytes(bytes);
          size = bytes.length;
        }
      }
      this.makeParents(space, path, by);
      const written: Row = { key, path, kind: 'file', hash: after, size, seq: this.next(space), deleted: 0, seen_by: null };
      this.put(space, written, by);
      if (list) this.restrict(space, path, (restricted = list), by.account);
      if (everyone && ifMatch === null && derived(key) && !key.startsWith(TRASH_DIR)) this.reuse(space, [[key, '']], []);
      this.version(space, 'write', path, null, after, size, by);
      if (this.use(space, path, after) || list) this.reseen(space, rules, start);
      return entryOf(shared(key) ? this.shown(space, written, by.account, rulesOf(this.db, space)) : written);
    }));
    if (before !== after) this.onWrite(space, path, before, after, by);
    if (restricted) this.onRestricted(space, restricted);
    return entry;
  }

  /** Moves a file, while it has the tag `ifMatch`; nothing may be at `to`, but the same file spelt otherwise. */
  move(space: string, from: string, asked: string, ifMatch: string | null, by: Actor): Entry {
    const to = checkPath(asked);
    return this.telling(space, () => transaction(this.db, () => {
      const fromKey = keyOf(from);
      const toKey = keyOf(to);
      const start = this.seqOf(space);
      const rules = rulesOf(this.db, space);
      const row = this.live(space, fromKey);
      if (!row || !new View(rules, by.account).sees(row.path) || row.kind !== 'file' || ifMatch === null || row.hash !== ifMatch) throw new Conflict(from);
      this.checkSees(space, rules, to, by.account);
      if (toKey !== fromKey && this.live(space, toKey)) throw new Conflict(to);
      const members = rules.size > 0 ? membersOf(this.db, space) : [];
      if (toKey !== fromKey) this.put(space, { ...row, seq: this.next(space), deleted: 1, seen_by: this.seenBy(rules, row.path, members) }, by);
      this.makeParents(space, to, by);
      const moved: Row = { ...row, key: toKey, path: to, seq: this.next(space), deleted: 0, seen_by: null };
      this.put(space, moved, by);
      this.version(space, 'move', to, row.path, row.hash, row.size, by);
      const used = this.moveUses(space, row.path, to, [[fromKey, toKey]]);
      const lost = this.carry(space, rules, members, row.path, to, by.account);
      if (lost || used) this.reseen(space, rules, start, lost);
      return entryOf(moved);
    }));
  }

  /**
   * Moves a folder with everything in it as one change, with what the person does not see in it
   * and the restrictions (design/permissions.md 4.5); nothing may be at `to`, but the same folder
   * spelt otherwise.
   */
  moveDir(space: string, askedFrom: string, asked: string, by: Actor) {
    const from = checkPath(askedFrom);
    const to = checkPath(asked);
    this.telling(space, () => transaction(this.db, () => {
      const fromKey = keyOf(from);
      const toKey = keyOf(to);
      const start = this.seqOf(space);
      const rules = rulesOf(this.db, space);
      const root = this.live(space, fromKey);
      if (!root || root.kind !== 'dir' || !new View(rules, by.account).sees(root.path)) throw new Conflict(from);
      if (toKey.startsWith(`${fromKey}/`)) throw new Refused(400, 'bad-move', 'A folder does not go inside itself');
      this.checkSees(space, rules, to, by.account);
      if (toKey !== fromKey && this.live(space, toKey)) throw new Conflict(to);
      const members = rules.size > 0 ? membersOf(this.db, space) : [];
      const [low, high] = inside(fromKey);
      const within = this.db.prepare('SELECT * FROM entries WHERE space_id = ? AND deleted = 0 AND key >= ? AND key < ? ORDER BY key').all(space, low, high) as unknown as Row[];
      const depth = root.path.split('/').length;
      this.makeParents(space, to, by);
      const keys: [string, string][] = [];
      for (const each of [root, ...within]) {
        const path = under(to, each.path, depth);
        const key = keyOf(path);
        keys.push([each.key, key]);
        if (key !== each.key) this.put(space, { ...each, seq: this.next(space), deleted: 1, seen_by: this.seenBy(rules, each.path, members) }, by);
        this.put(space, { ...each, key, path, seq: this.next(space), deleted: 0, seen_by: null }, by);
        if (each.kind === 'file') this.version(space, 'move', path, each.path, each.hash, each.size, by);
      }
      const used = this.moveUses(space, root.path, to, keys);
      const lost = this.carry(space, rules, members, root.path, to, by.account);
      if (lost || used) this.reseen(space, rules, start, lost);
    }));
  }

  /**
   * Removes a file while it has the tag `ifMatch`, or a folder with everything in it; with
   * `emptyOnly`, a folder only while no file is in it, as sync asks: what another device put there
   * since this one looked is not taken along.
   */
  remove(space: string, path: string, ifMatch: string | null, by: Actor, emptyOnly = false) {
    this.telling(space, () => transaction(this.db, () => {
      const key = keyOf(path);
      const start = this.seqOf(space);
      const rules = rulesOf(this.db, space);
      const view = new View(rules, by.account);
      const found = this.live(space, key);
      // What the person does not see is not there for them.
      const row = found && view.sees(found.path) ? found : undefined;
      const members = rules.size > 0 ? membersOf(this.db, space) : [];
      let used = false;
      if (row?.kind === 'dir') {
        const [low, high] = inside(key);
        const within = this.db
          .prepare('SELECT * FROM entries WHERE space_id = ? AND deleted = 0 AND key >= ? AND key < ? ORDER BY key DESC')
          .all(space, low, high) as unknown as Row[];
        if (emptyOnly && within.some((each) => each.kind === 'file' && view.sees(each.path))) throw new Conflict(path);
        // A folder with something in it the person does not see stays, and comes back to their devices without it.
        const kept = new Set(within.filter((each) => !view.sees(each.path)).flatMap((each) => chainOf(each.key).slice(0, -1)));
        for (const each of [...within, row]) {
          if (!view.sees(each.path)) continue;
          if (kept.has(each.key)) {
            this.renumber(space, each.key);
            continue;
          }
          this.put(space, { ...each, seq: this.next(space), deleted: 1, seen_by: this.seenBy(rules, each.path, members) }, by);
          this.unrestrict(space, each.key);
          if (each.kind === 'file') this.version(space, 'remove', each.path, null, each.hash, each.size, by);
          used = this.unuse(space, each) || used;
        }
        if (used) this.reseen(space, rules, start);
        return;
      }
      if (!row && emptyOnly) return;
      if (!row || ifMatch === null || row.hash !== ifMatch) throw new Conflict(path);
      this.put(space, { ...row, seq: this.next(space), deleted: 1, seen_by: this.seenBy(rules, row.path, members) }, by);
      this.unrestrict(space, row.key);
      this.version(space, 'remove', row.path, null, row.hash, row.size, by);
      if (this.unuse(space, row)) this.reseen(space, rules, start);
    }));
  }

  /** An empty folder; nothing happens when it is there. A new one may come restricted to `access`, as a new file does. */
  mkdir(space: string, asked: string, by: Actor, access?: unknown) {
    const path = checkPath(asked);
    let restricted: string[] | null = null;
    this.telling(space, () => transaction(this.db, () => {
      const rules = rulesOf(this.db, space);
      this.checkSees(space, rules, path, by.account);
      const list = access === undefined ? null : this.newList(space, rules, path, access, null, by.account);
      const row = this.live(space, keyOf(path));
      // One asked for restricted is new: a folder there already, seen by others, is not restricted on the way.
      if (row?.kind === 'dir' && !list) return;
      if (row) throw new Conflict(path);
      this.makeParents(space, path, by);
      this.put(space, { key: keyOf(path), path, kind: 'dir', hash: null, size: 0, seq: this.next(space), deleted: 0, seen_by: null }, by);
      if (list) this.restrict(space, path, (restricted = list), by.account);
    }));
    if (restricted) this.onRestricted(space, restricted);
  }

  /** What is at `path` now that the person sees: a file with its tag, or a folder; undefined when nothing is. */
  at(space: string, path: string, account: string | null): Entry | undefined {
    const row = this.live(space, keyOf(path));
    if (!row) return undefined;
    const rules = rulesOf(this.db, space);
    if (account !== null && !new View(rules, account).sees(row.path)) return undefined;
    return entryOf(this.shown(space, row, account, rules));
  }

  /** The entries directly inside `dir` (`''` for the top) that the person sees, as a folder lists them, with when each last changed. */
  listDir(space: string, dir: string, account: string | null): (Entry & { at: number })[] {
    const [low, high] = dir ? inside(keyOf(dir)) : ['', '\uffff'];
    const rows = this.db.prepare('SELECT * FROM entries WHERE space_id = ? AND deleted = 0 AND key >= ? AND key < ? ORDER BY key').all(space, low, high) as unknown as (Row & { at: number })[];
    const depth = dir ? dir.split('/').length + 1 : 1;
    const rules = rulesOf(this.db, space);
    const view = account === null ? null : new View(rules, account);
    return rows.filter((r) => r.path.split('/').length === depth && (!view || view.sees(r.path))).map((r) => ({ ...entryOf(this.shown(space, r, account, rules)), at: r.at }));
  }

  /**
   * Changes a restriction at `path` as one change of the space, `change` writing its rows: who
   * stops seeing it gets a `hidden` line; who starts seeing it gets it again, with what is in it,
   * each row numbered anew, its author and time as they were (design/permissions.md 4.2). Gives
   * who saw it before or sees it now.
   */
  reshape(space: string, path: string, change: () => void): string[] {
    return this.telling(space, () => transaction(this.db, () => {
      const members = membersOf(this.db, space);
      const start = this.seqOf(space);
      const was = rulesOf(this.db, space);
      const before = new Set(seersOf(was, path, members));
      change();
      const rules = rulesOf(this.db, space);
      const after = new Set(seersOf(rules, path, members));
      for (const account of before) if (!after.has(account)) this.hide(space, account, path);
      const gained = [...after].filter((account) => !before.has(account));
      if (gained.length > 0) {
        const key = keyOf(path);
        this.renumberUnder(space, key);
        for (const account of gained) this.unhide(space, account, key, new View(rules, account));
      }
      // What its files use, and what is in the trash from it, follow it.
      this.reseen(space, was, start, gained.length > 0 || [...before].some((account) => !after.has(account)));
      return [...new Set([...before, ...after])];
    }));
  }

  /**
   * Once, at start: what every attached file and item in the trash is used by, read from the files
   * as they are (design/permissions.md 4.2). What nothing uses then stays everyone's, until it is
   * first used.
   */
  fillUses() {
    if (this.db.prepare("SELECT 1 FROM meta WHERE key = 'uses'").get()) return;
    transaction(this.db, () => {
      const files = this.db.prepare("SELECT space_id, key, path, hash FROM entries WHERE deleted = 0 AND kind = 'file' ORDER BY space_id, key").all() as { space_id: string; key: string; path: string; hash: string }[];
      for (const file of files) {
        if (!linking(file.key) && file.key !== TRASH_INDEX) continue;
        try {
          this.use(file.space_id, file.path, file.hash);
        } catch {
          // A file whose content is not here uses nothing.
        }
      }
      const items = this.db
        .prepare('SELECT space_id, key FROM entries e WHERE deleted = 0 AND ((key > ? AND key < ?) OR (key > ? AND key < ?)) AND NOT EXISTS (SELECT 1 FROM uses u WHERE u.space_id = e.space_id AND u.key = e.key)')
        .all('_attachments/', '_attachments0', `${TRASH_DIR}/`, `${TRASH_DIR}0`) as { space_id: string; key: string }[];
      for (const item of items) if (derived(item.key)) this.reuse(item.space_id, [[item.key, '']], []);
      this.db.prepare("INSERT INTO meta (key, value) VALUES ('uses', '1')").run();
    });
  }

  // ---------- inside ----------

  /** Runs a change, and tells it once it is kept, when it changed anything, to those who hear of it. */
  private telling<T>(space: string, change: () => T): T {
    const before = this.seqOf(space);
    const result = change();
    const after = this.seqOf(space);
    if (after !== before) this.onChange(space, after, this.toldOf(space, before, after));
    return result;
  }

  /**
   * Who hears of the changes numbered after `from` up to `to` (design/permissions.md 4.8): those
   * who see what changed, saw what went, or stopped seeing something; null for everyone in the
   * space while nothing in it is restricted.
   */
  private toldOf(space: string, from: number, to: number): string[] | null {
    const rules = rulesOf(this.db, space);
    const rows = this.db.prepare('SELECT path, deleted, seen_by FROM entries WHERE space_id = ? AND seq > ? AND seq <= ?').all(space, from, to) as Pick<Row, 'path' | 'deleted' | 'seen_by'>[];
    const hidden = this.db.prepare('SELECT DISTINCT account_id FROM hidden WHERE space_id = ? AND seq > ? AND seq <= ?').all(space, from, to) as { account_id: string }[];
    if (rules.size === 0 && hidden.length === 0 && rows.every((row) => row.seen_by === null)) return null;
    const told = new Set(hidden.map((row) => row.account_id));
    for (const account of membersOf(this.db, space)) {
      const view = new View(rules, account);
      if (rows.some((row) => heard(row, account, view))) told.add(account);
    }
    return [...told];
  }

  /** A shared file as one person is to see it (design/permissions.md 4.6): its tag is theirs, and its content is kept to be read by it. */
  private shown(space: string, row: Row, account: string | null, rules: Rules): Row {
    if (account === null || row.kind !== 'file' || !shared(row.key) || !this.sifted(space, rules)) return row;
    const text = sift(row.key, this.text(row.hash!), this.seer(space, account, rules));
    if (text === null) return row;
    const bytes = Buffer.from(text);
    return { ...row, hash: this.blobs.keepBytes(bytes), size: bytes.length };
  }

  /** Whether the files that name things are sifted: while something is restricted, or was when it went. */
  private sifted(space: string, rules: Rules): boolean {
    return rules.size > 0 || this.db.prepare('SELECT 1 FROM entries WHERE space_id = ? AND deleted = 1 AND seen_by IS NOT NULL LIMIT 1').get(space) !== undefined;
  }

  /** Whether a person sees what a shared file names: what is there, or not yet, as they see it now; a restricted item gone, when they saw it. */
  private seer(space: string, account: string, rules: Rules): (path: string) => boolean {
    const view = new View(rules, account);
    const gone = this.db.prepare('SELECT key, seen_by FROM entries WHERE space_id = ? AND deleted = 1 AND seen_by IS NOT NULL').all(space) as { key: string; seen_by: string }[];
    const sawThen = new Map(gone.map((row) => [row.key, row.seen_by]));
    return (path) => {
      const seenBy = sawThen.get(keyOf(path));
      return seenBy === undefined ? view.sees(path) : (JSON.parse(seenBy) as string[]).includes(account);
    };
  }

  private text(hash: string): string {
    return readFileSync(this.blobs.pathOf(hash), 'utf8');
  }

  /**
   * Keeps what the file at `path`, written as `hash` or gone with null, uses: the attached files a
   * note, a record, a list, a board or a piece in the trash links to, read by the Files screen's
   * own code; for the trash's index, where each item came from. Gives whether that changed.
   */
  private use(space: string, path: string, hash: string | null): boolean {
    const key = keyOf(path);
    if (key === TRASH_INDEX) return this.useTrash(space, hash);
    if (!linking(key)) return false;
    const now = new Set(hash === null ? [] : [...filesOf(path, this.text(hash))].map((file) => keyOf(file)));
    // Its attached files only: an item in the trash that came from it says so with the same key.
    const was = new Set(
      (this.db.prepare('SELECT key FROM uses WHERE space_id = ? AND by_key = ? AND key > ? AND key < ?').all(space, key, '_attachments/', '_attachments0') as { key: string }[]).map((row) => row.key),
    );
    return this.reuse(
      space,
      [...now].filter((file) => !was.has(file)).map((file) => [file, key]),
      [...was].filter((file) => !now.has(file)).map((file) => [file, key]),
    );
  }

  /** Where each item in the trash came from, by its index: an item still there keeps where it came from until it leaves. */
  private useTrash(space: string, hash: string | null): boolean {
    const now = new Map<string, [string, string]>();
    const data = hash === null ? undefined : json(this.text(hash));
    for (const row of isObject(data) && Array.isArray(data.items) ? data.items : []) {
      const item = itemOf(row);
      if (item) now.set(`${keyOf(item)}\u0000${keyOf((row as { from: string }).from)}`, [keyOf(item), keyOf((row as { from: string }).from)]);
    }
    const was = this.db.prepare("SELECT key, by_key FROM uses WHERE space_id = ? AND key > ? AND key < ? AND by_key <> ''").all(space, `${TRASH_DIR}/`, `${TRASH_DIR}0`) as { key: string; by_key: string }[];
    const known = new Set(was.map((row) => `${row.key}\u0000${row.by_key}`));
    return this.reuse(
      space,
      [...now].filter(([pair]) => !known.has(pair)).map(([, pair]) => pair),
      was.filter((row) => !now.has(`${row.key}\u0000${row.by_key}`) && !this.live(space, row.key)).map((row) => [row.key, row.by_key]),
    );
  }

  /** Adds and takes away uses, `[key, by_key]`: a first use of a file that everyone saw for being used by nothing ends that. */
  private reuse(space: string, added: [string, string][], gone: [string, string][]): boolean {
    for (const [key, by] of gone) this.db.prepare('DELETE FROM uses WHERE space_id = ? AND key = ? AND by_key = ?').run(space, key, by);
    for (const [key, by] of added) {
      this.db.prepare('INSERT INTO uses (space_id, key, by_key) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').run(space, key, by);
      if (by !== '') this.db.prepare("DELETE FROM uses WHERE space_id = ? AND key = ? AND by_key = ''").run(space, key);
    }
    return added.length > 0 || gone.length > 0;
  }

  /** A file gone: what it used is no longer used by it; an item gone from the trash no longer comes from anywhere. */
  private unuse(space: string, row: Row): boolean {
    let changed = row.kind === 'file' && this.use(space, row.path, null);
    if (derived(row.key) && row.key.startsWith(TRASH_DIR)) changed = this.db.prepare('DELETE FROM uses WHERE space_id = ? AND key = ?').run(space, row.key).changes > 0 || changed;
    return changed;
  }

  /**
   * A move, `keys` the old and new key of each thing moved: what they use is used where they went.
   * Something moved into the trash comes from where it was, before the index says so; out of it,
   * it no longer does.
   */
  private moveUses(space: string, from: string, to: string, keys: [string, string][]): boolean {
    let changed = false;
    for (const [was, now] of keys) {
      if (was === now) continue;
      changed = this.db.prepare('UPDATE OR IGNORE uses SET by_key = ? WHERE space_id = ? AND by_key = ?').run(now, space, was).changes > 0 || changed;
      this.db.prepare('DELETE FROM uses WHERE space_id = ? AND by_key = ?').run(space, was);
    }
    const [fromKey, toKey] = [keyOf(from), keyOf(to)];
    if (fromKey === toKey) return changed;
    if (derived(fromKey) && fromKey.startsWith(TRASH_DIR)) changed = this.db.prepare('DELETE FROM uses WHERE space_id = ? AND key = ?').run(space, fromKey).changes > 0 || changed;
    if (derived(toKey) && toKey.startsWith(TRASH_DIR)) changed = this.reuse(space, [[toKey, fromKey]], []) || changed;
    return changed;
  }

  /**
   * After what uses an attached file or an item in the trash changed, or who sees what does:
   * whoever stopped seeing one of them stops, whoever started gets it again (design/permissions.md
   * 4.2); and when anyone's sight changed, the files that name things are numbered anew, so that
   * each device gets them as its person is to see them now (4.6). `start` is the space's number
   * before the change: what came in it was seen by no one before.
   */
  private reseen(space: string, was: Rules, start: number, changed = false) {
    const rules = rulesOf(this.db, space);
    if (was.size > 0 || rules.size > 0) {
      const members = membersOf(this.db, space);
      for (const key of new Set([...was.keys(), ...rules.keys()])) {
        const row = derived(key) ? this.live(space, key) : undefined;
        if (!row) continue;
        const before = new Set(seersOf(was, row.path, members));
        const after = new Set(seersOf(rules, row.path, members));
        for (const account of before) {
          if (after.has(account) || row.seq > start) continue;
          this.hide(space, account, row.path);
          changed = true;
        }
        const gained = [...after].filter((account) => !before.has(account));
        if (gained.length === 0) continue;
        this.renumberUnder(space, key);
        for (const account of gained) this.unhide(space, account, key, new View(rules, account));
        changed = true;
      }
    }
    if (!changed) return;
    const named = this.db.prepare('SELECT key FROM entries WHERE space_id = ? AND deleted = 0 AND kind = ? AND (key = ? OR (key > ? AND key < ?))').all(space, 'file', TRASH_INDEX, `${CREATED_DIR}/`, `${CREATED_DIR}0`) as { key: string }[];
    for (const row of named) if (shared(row.key)) this.renumber(space, row.key);
  }

  /** What is at `key` and in it, each row numbered anew. */
  private renumberUnder(space: string, key: string) {
    const [low, high] = inside(key);
    const rows = this.db.prepare('SELECT key FROM entries WHERE space_id = ? AND deleted = 0 AND (key = ? OR (key >= ? AND key < ?)) ORDER BY key').all(space, key, low, high) as { key: string }[];
    for (const row of rows) this.renumber(space, row.key);
  }

  /** Refuses to write where the person does not see: the name is taken, or no longer theirs (design/permissions.md 4.4). */
  private checkSees(space: string, rules: Rules, path: string, account: string) {
    if (new View(rules, account).sees(path)) return;
    const keys = new Set(chainOf(keyOf(path)));
    if (this.hiddenOf(space, account).some((each) => keys.has(keyOf(each)))) throw new Refused(403, 'no-access', 'You no longer have access to this');
    throw new Refused(403, 'taken', 'This name is taken in this space');
  }

  /** The list asked for something new that `account` makes: in a shared space, with them on it. */
  private newList(space: string, rules: Rules, path: string, access: unknown, ifMatch: string | null, account: string): string[] {
    checkShared(this.db, space);
    if (ifMatch !== null) throw new Refused(400, 'bad-access', 'Only something new is restricted as it is made');
    const list = checkList(this.db, space, rules, path, access);
    if (!list.includes(account)) throw new Refused(400, 'not-on-list', 'Whoever restricts something is on its list');
    return list;
  }

  private restrict(space: string, path: string, list: string[], by: string) {
    const key = keyOf(path);
    this.unrestrict(space, key);
    this.db.prepare('INSERT INTO access (space_id, key, path, set_by, set_at) VALUES (?, ?, ?, ?, ?)').run(space, key, path, by, this.now());
    const on = this.db.prepare("INSERT INTO access_grants (space_id, key, kind, id, added_by, added_at) VALUES (?, ?, 'person', ?, ?, ?)");
    for (const id of list) on.run(space, key, id, by, this.now());
  }

  /** Something gone takes its restriction with it. */
  private unrestrict(space: string, key: string) {
    this.db.prepare('DELETE FROM access WHERE space_id = ? AND key = ?').run(space, key);
    this.db.prepare('DELETE FROM access_grants WHERE space_id = ? AND key = ?').run(space, key);
  }

  /** On the row of a restricted item deleted or moved away, who saw it then: only they hear that it went (design/permissions.md 4.3). */
  private seenBy(rules: Rules, path: string, members: string[]): string | null {
    return chainOf(keyOf(path)).some((key) => rules.has(key)) ? JSON.stringify(seersOf(rules, path, members)) : null;
  }

  /**
   * A move's restrictions go with what moved (design/permissions.md 2.3, 4.4): its own and those
   * inside a folder take the new path; those of the folders it left become its own, as the people
   * on all their lists, unless where it went is as narrow already. Whoever saw it and no longer
   * does stops seeing it where it was.
   */
  private carry(space: string, rules: Rules, members: string[], from: string, to: string, by: string): boolean {
    if (rules.size === 0) return false;
    const fromKey = keyOf(from);
    const toKey = keyOf(to);
    const before = seersOf(rules, from, members);
    const [low, high] = inside(fromKey);
    const depth = from.split('/').length;
    const own = this.db.prepare('SELECT key, path FROM access WHERE space_id = ? AND (key = ? OR (key >= ? AND key < ?))').all(space, fromKey, low, high) as { key: string; path: string }[];
    for (const row of own) {
      const path = under(to, row.path, depth);
      this.db.prepare('UPDATE access SET key = ?, path = ? WHERE space_id = ? AND key = ?').run(keyOf(path), path, space, row.key);
      this.db.prepare('UPDATE access_grants SET key = ? WHERE space_id = ? AND key = ?').run(keyOf(path), space, row.key);
    }
    const over = listOver(rules, fromKey);
    const there = listOver(rules, toKey);
    // In the trash it is seen as where it came from is, as that list changes: not as a copy of it.
    const trashed = derived(toKey) && toKey.startsWith(TRASH_DIR);
    if (over && !trashed && !(there && [...there].every((id) => over.has(id)))) {
      const mine = rules.get(fromKey);
      const list = mine ? [...mine].filter((id) => over.has(id)) : [...over];
      if (!mine) {
        // Set up by whoever set up the nearest folder it left.
        const setBy = chainOf(fromKey)
          .slice(0, -1)
          .reverse()
          .map((key) => (this.db.prepare('SELECT set_by FROM access WHERE space_id = ? AND key = ?').get(space, key) as { set_by: string } | undefined)?.set_by)
          .find((each) => each !== undefined)!;
        this.db.prepare('INSERT INTO access (space_id, key, path, set_by, set_at) VALUES (?, ?, ?, ?, ?)').run(space, toKey, to, setBy, this.now());
      }
      this.db.prepare('DELETE FROM access_grants WHERE space_id = ? AND key = ?').run(space, toKey);
      const on = this.db.prepare("INSERT INTO access_grants (space_id, key, kind, id, added_by, added_at) VALUES (?, ?, 'person', ?, ?, ?)");
      for (const id of list) on.run(space, toKey, id, by, this.now());
    }
    const after = new Set(seersOf(rulesOf(this.db, space), to, members));
    const lost = before.filter((account) => !after.has(account));
    for (const account of lost) this.hide(space, account, from);
    return lost.length > 0;
  }

  /** The person stops seeing `path`: their devices delete it, with what is in it (design/permissions.md 4.2). */
  private hide(space: string, account: string, path: string) {
    this.db.prepare('INSERT INTO hidden (space_id, account_id, seq, path) VALUES (?, ?, ?, ?)').run(space, account, this.next(space), path);
  }

  /** The person sees what is at `key` again: what they stopped seeing there and see now is no longer said to them. */
  private unhide(space: string, account: string, key: string, view: View) {
    const rows = this.db.prepare('SELECT rowid AS id, path FROM hidden WHERE space_id = ? AND account_id = ?').all(space, account) as { id: number; path: string }[];
    for (const row of rows) {
      const at = keyOf(row.path);
      if ((at === key || at.startsWith(`${key}/`)) && view.sees(row.path)) this.db.prepare('DELETE FROM hidden WHERE rowid = ?').run(row.id);
    }
  }

  private hiddenOf(space: string, account: string): string[] {
    return (this.db.prepare('SELECT path FROM hidden WHERE space_id = ? AND account_id = ?').all(space, account) as { path: string }[]).map((row) => row.path);
  }

  /** A row numbered anew, as it is: it comes again in the lists of changes. */
  private renumber(space: string, key: string) {
    this.db.prepare('UPDATE entries SET seq = ? WHERE space_id = ? AND key = ?').run(this.next(space), space, key);
  }

  private seqOf(space: string): number {
    return (this.db.prepare('SELECT seq FROM spaces WHERE id = ?').get(space) as { seq: number }).seq;
  }

  private row(space: string, key: string): Row | undefined {
    return this.db.prepare('SELECT * FROM entries WHERE space_id = ? AND key = ?').get(space, key) as unknown as Row | undefined;
  }

  private live(space: string, key: string): Row | undefined {
    const row = this.row(space, key);
    return row && !row.deleted ? row : undefined;
  }

  private next(space: string): number {
    return (this.db.prepare('UPDATE spaces SET seq = seq + 1 WHERE id = ? RETURNING seq').get(space) as { seq: number }).seq;
  }

  /** The folders a path is in, as on a provider: each one not there yet is made, and listed once. */
  private makeParents(space: string, path: string, by: Actor) {
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const dir = parts.slice(0, i).join('/');
      const row = this.live(space, keyOf(dir));
      if (row?.kind === 'dir') continue;
      if (row) throw new Conflict(dir);
      this.put(space, { key: keyOf(dir), path: dir, kind: 'dir', hash: null, size: 0, seq: this.next(space), deleted: 0, seen_by: null }, by);
    }
  }

  private put(space: string, row: Row, by: Actor) {
    this.db
      .prepare(
        `INSERT INTO entries (space_id, key, path, kind, hash, size, seq, author_id, device_id, at, deleted, seen_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (space_id, key) DO UPDATE SET path = excluded.path, kind = excluded.kind, hash = excluded.hash, size = excluded.size,
           seq = excluded.seq, author_id = excluded.author_id, device_id = excluded.device_id, at = excluded.at, deleted = excluded.deleted, seen_by = excluded.seen_by`,
      )
      .run(space, row.key, row.path, row.kind, row.hash, row.size, row.seq, by.account, by.device, this.now(), row.deleted, row.seen_by);
  }

  private version(space: string, op: 'write' | 'move' | 'remove', path: string, from: string | null, hash: string | null, size: number, by: Actor) {
    this.db
      .prepare('INSERT INTO versions (space_id, path, from_path, op, hash, size, author_id, device_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(space, path, from, op, hash, size, by.account, by.device, this.now());
  }
}
