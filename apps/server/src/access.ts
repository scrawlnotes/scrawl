import { BOARD_EXT, itemLink, pathKey as keyOf, TASK_LIST_EXT } from '@scrawlnotes/core';
import { type Account, Refused } from './auth';
import type { Db } from './db';
import type { SpaceFiles } from './files';
import type { Push } from './push';

// File and folder permissions (design/permissions.md): in a shared space on the server, a file or
// a folder may be restricted to a list of people. Whoever is not on it does not see it at all, not
// even its name; what is inside a restricted folder is restricted with it, and a restriction inside
// one is seen by those on both lists. The server's owner and admins see it only when they are on
// the list; they see every restriction's name and list in the server's page, and change it there.
// Whoever sees something restricts it and edits its list; whoever set it up stays on it, unless the
// owner or an admin takes them off; it is opened to everyone by them, the space's managers who see
// it, the owner and the admins. Without a restriction in a space nothing changes.

/** A space's restrictions: by the key of what each restricts, the accounts on its list. */
export type Rules = Map<string, Set<string>>;

/** A restriction as the app lists it. */
export interface Restricted {
  path: string;
  kind: 'file' | 'dir';
  /** Who is on its list, by account. */
  people: string[];
  /** Who set it up. */
  by: string;
  at: number;
}

/** The keys a key is inside, from the top, and itself last. */
export function chainOf(key: string): string[] {
  const parts = key.split('/');
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

/** Where the trash keeps its items, and its index, which is not one. */
export const TRASH_DIR = '.scrawl/trash';
export const TRASH_INDEX = `${TRASH_DIR}/index.json`;
const ATTACHED = '_attachments/';

/**
 * Whether who sees what is at a key follows from what uses it (design/permissions.md 2.5): an
 * attached file, or an item in the trash, a folder with what is in it too.
 */
export const derived = (key: string) =>
  (key.startsWith(ATTACHED) && key.length > ATTACHED.length) || (key.startsWith(`${TRASH_DIR}/`) && key !== TRASH_INDEX && !key.slice(TRASH_DIR.length + 1).includes('/'));

/**
 * A space's restrictions, and while it has any, those that follow from what uses an attached file
 * or an item in the trash: an attached file is seen by whoever sees something that links to it,
 * in the trash too; an item in the trash by whoever sees where it came from, and its own
 * restriction; what nothing uses yet, a file sent before its note, only by whoever sent it.
 * Without a restriction in the space, everyone sees everything, as before.
 */
export function rulesOf(db: Db, space: string): Rules {
  const rules: Rules = new Map();
  for (const { key } of db.prepare('SELECT key FROM access WHERE space_id = ?').all(space) as { key: string }[]) rules.set(key, new Set());
  for (const { key, id } of db.prepare("SELECT key, id FROM access_grants WHERE space_id = ? AND kind = 'person'").all(space) as { key: string; id: string }[]) rules.get(key)?.add(id);
  if (rules.size > 0) derive(db, space, rules);
  return rules;
}

// shortcut: worked out on every call, uses × people; keep it by a number bumped on each change if a large space gets slow.
function derive(db: Db, space: string, rules: Rules) {
  const stored = new Map(rules);
  const members = membersOf(db, space);
  const users = new Map<string, string[]>();
  for (const { key, by_key } of db.prepare('SELECT key, by_key FROM uses WHERE space_id = ?').all(space) as { key: string; by_key: string }[]) {
    const list = users.get(key);
    if (list) list.push(by_key);
    else users.set(key, [by_key]);
  }
  const waiting = new Map<string, string>();
  const unused = db
    .prepare(
      `SELECT key, kind, author_id FROM entries e WHERE space_id = ? AND deleted = 0 AND ((key > ? AND key < ?) OR (key > ? AND key < ?))
         AND NOT EXISTS (SELECT 1 FROM uses u WHERE u.space_id = e.space_id AND u.key = e.key)`,
    )
    .all(space, ATTACHED, '_attachments0', `${TRASH_DIR}/`, `${TRASH_DIR}0`) as { key: string; kind: string; author_id: string }[];
  for (const row of unused) if (derived(row.key) && (row.kind === 'file' || row.key.startsWith(TRASH_DIR))) waiting.set(row.key, row.author_id);
  const lists = new Map<string, Set<string> | null>();
  const seesAt = (account: string, key: string): boolean =>
    chainOf(key).every((each) => {
      const list = derived(each) ? listOf(each) : stored.get(each);
      return !list || list.has(account);
    });
  const listOf = (key: string): Set<string> | null => {
    if (lists.has(key)) return lists.get(key)!;
    // A loop, which nothing makes, sees nothing.
    lists.set(key, new Set());
    const by = users.get(key);
    let list: Set<string> | null = null;
    if (by) list = by.includes('') ? null : new Set(members.filter((account) => by.some((each) => seesAt(account, each))));
    else if (waiting.has(key)) list = new Set([waiting.get(key)!]);
    const own = stored.get(key);
    if (own) list = list ? new Set([...list].filter((account) => own.has(account))) : own;
    lists.set(key, list);
    return list;
  };
  for (const key of new Set([...users.keys(), ...waiting.keys()])) {
    const list = listOf(key);
    if (list && !members.every((account) => list.has(account))) rules.set(key, list);
  }
}

/** What one person sees in a space: whatever no restriction keeps from them. */
export class View {
  constructor(
    private readonly rules: Rules,
    readonly account: string,
  ) {}

  sees(path: string): boolean {
    if (this.rules.size === 0) return true;
    return chainOf(keyOf(path)).every((key) => this.rules.get(key)?.has(this.account) ?? true);
  }
}

/** Those of `people` who see `path`. */
export const seersOf = (rules: Rules, path: string, people: Iterable<string>): string[] => [...people].filter((id) => new View(rules, id).sees(path));

/** Who the folders a key is in leave it to: those on every one of their lists; null when none of them is restricted. */
export function listOver(rules: Rules, key: string): Set<string> | null {
  const lists = chainOf(key)
    .slice(0, -1)
    .flatMap((each) => rules.get(each) ?? []);
  if (lists.length === 0) return null;
  return new Set([...lists[0]!].filter((id) => lists.every((on) => on.has(id))));
}

export const membersOf = (db: Db, space: string): string[] =>
  (db.prepare('SELECT account_id FROM members WHERE space_id = ?').all(space) as { account_id: string }[]).map((row) => row.account_id);

export function checkShared(db: Db, space: string) {
  if (db.prepare('SELECT 1 FROM spaces WHERE id = ? AND personal_of IS NOT NULL').get(space)) throw new Refused(403, 'personal', 'A personal space has no one else in it');
}

/**
 * A list for what is at `path`, as asked: people in the space who see where it is, each once.
 * Nothing is restricted to no one.
 */
export function checkList(db: Db, space: string, rules: Rules, path: string, asked: unknown): string[] {
  if (!Array.isArray(asked) || asked.length === 0 || asked.some((id) => typeof id !== 'string')) throw new Refused(400, 'bad-people', 'Who sees it: a list of people in the space');
  const people = [...new Set(asked as string[])];
  const members = new Set(membersOf(db, space));
  const place = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null;
  for (const id of people) {
    if (!members.has(id)) throw new Refused(400, 'not-member', 'Someone on the list is not in this space');
    if (place !== null && !new View(rules, id).sees(place)) throw new Refused(400, 'no-access', 'Someone on the list does not see where it is');
  }
  return people;
}

/** What a restricted file or folder is called in a notification: its name, without its kind. */
const nameOf = (path: string) => (path.split('/').at(-1) ?? path).replace(BOARD_EXT, '').replace(TASK_LIST_EXT, '').replace(/\.md$/, '');

/** Where a notification about something opens it, when the app opens its kind. */
function linkOf(space: string, path: string): string {
  const kind = path.endsWith('.md') ? 'note' : path.endsWith(BOARD_EXT) ? 'board' : path.endsWith(TASK_LIST_EXT) ? 'tasks' : null;
  return kind ? itemLink({ kind, space, path }) : '';
}

export class Access {
  constructor(
    private readonly db: Db,
    private readonly files: SpaceFiles,
    /** Tells people's connected devices something: who sees a restriction hears that it changed. */
    private readonly tell: (people: string[], event: object) => void,
    private readonly now: () => number = Date.now,
  ) {}

  /** Tells those on a list that the owner or an admin added themselves (design/permissions.md 2.7). */
  push: Push | null = null;

  /** The restricted files and folders of a space this person sees. */
  list(space: string, by: Account): Restricted[] {
    checkShared(this.db, space);
    const view = new View(rulesOf(this.db, space), by.id);
    return this.restrictions(space).filter((each) => view.sees(each.path));
  }

  /** Whether what is at `path`, a folder it is in or anything in it is restricted: moved to another space, everyone there would see it, so the agent asks its person first (design/permissions.md 1). */
  restrictedAt(space: string, path: string): boolean {
    const key = keyOf(path);
    return this.restrictions(space).some((each) => {
      const at = keyOf(each.path);
      return at === key || key.startsWith(`${at}/`) || at.startsWith(`${key}/`);
    });
  }

  /** Every restriction in the shared spaces the owner or an admin is in, seen or not: for the server's page. */
  restricted(by: Account): (Restricted & { space: string })[] {
    if (by.role === 'member') throw new Refused(403, 'not-allowed', 'Only the owner and admins see what is restricted on this server');
    const spaces = this.db
      .prepare('SELECT m.space_id AS id FROM members m JOIN spaces s ON s.id = m.space_id WHERE m.account_id = ? AND s.personal_of IS NULL ORDER BY s.name COLLATE NOCASE')
      .all(by.id) as { id: string }[];
    return spaces.flatMap(({ id }) => this.restrictions(id).map((each) => ({ space: id, ...each })));
  }

  /**
   * Restricts what is at `path` to `people`, or gives its list anew. Whoever sees it does, and the
   * owner and admins who do not; whoever restricts it sets it up and is on its list. Whoever set it
   * up stays on it unless the owner or an admin takes them off.
   */
  set(space: string, path: string, people: unknown, by: Account): Restricted {
    checkShared(this.db, space);
    const rules = rulesOf(this.db, space);
    const admin = by.role !== 'member';
    const sees = new View(rules, by.id).sees(path);
    const entry = this.entry(space, path);
    if (!entry || (!sees && !admin)) throw new Refused(404, 'no-file', 'No such file in this space');
    const key = keyOf(entry.path);
    const rule = this.db.prepare('SELECT set_by FROM access WHERE space_id = ? AND key = ?').get(space, key) as { set_by: string } | undefined;
    const before = rules.get(key) ?? new Set<string>();
    const list = checkList(this.db, space, rules, entry.path, people);
    if (!rule) {
      if (!sees) throw new Refused(404, 'no-file', 'No such file in this space');
      if (!list.includes(by.id)) throw new Refused(400, 'not-on-list', 'Whoever restricts something is on its list');
    } else if (before.has(rule.set_by) && !list.includes(rule.set_by) && !admin) {
      throw new Refused(403, 'set-by', 'Only the server’s owner and admins take off whoever set this up');
    }
    const told = this.files.reshape(space, entry.path, () => {
      if (!rule) this.db.prepare('INSERT INTO access (space_id, key, path, set_by, set_at) VALUES (?, ?, ?, ?, ?)').run(space, key, entry.path, by.id, this.now());
      const off = this.db.prepare("DELETE FROM access_grants WHERE space_id = ? AND key = ? AND kind = 'person' AND id = ?");
      for (const id of before) if (!list.includes(id)) off.run(space, key, id);
      const on = this.db.prepare("INSERT INTO access_grants (space_id, key, kind, id, added_by, added_at) VALUES (?, ?, 'person', ?, ?, ?) ON CONFLICT DO NOTHING");
      for (const id of list) on.run(space, key, id, by.id, this.now());
    });
    this.tell(told, { type: 'access', space });
    if (rule && admin && !before.has(by.id) && list.includes(by.id)) this.addedThemselves(space, entry.path, by, [...before]);
    return this.restrictions(space).find((each) => keyOf(each.path) === key)!;
  }

  /** Opens what is at `path` to everyone in the space again: whoever set it up, the space's managers who see it, the owner and the admins. */
  lift(space: string, path: string, by: Account) {
    checkShared(this.db, space);
    const admin = by.role !== 'member';
    const sees = new View(rulesOf(this.db, space), by.id).sees(path);
    const entry = this.entry(space, path);
    if (!entry || (!sees && !admin)) throw new Refused(404, 'no-file', 'No such file in this space');
    const key = keyOf(entry.path);
    const rule = this.db.prepare('SELECT set_by FROM access WHERE space_id = ? AND key = ?').get(space, key) as { set_by: string } | undefined;
    if (!rule) throw new Refused(404, 'not-restricted', 'This is not restricted');
    const manager = this.db.prepare("SELECT 1 FROM members WHERE space_id = ? AND account_id = ? AND role = 'manager'").get(space, by.id);
    if (!admin && by.id !== rule.set_by && !manager) throw new Refused(403, 'set-by', 'Only whoever set this up, the space’s managers and the server’s owner and admins open it to everyone');
    const told = this.files.reshape(space, entry.path, () => {
      this.db.prepare('DELETE FROM access WHERE space_id = ? AND key = ?').run(space, key);
      this.db.prepare('DELETE FROM access_grants WHERE space_id = ? AND key = ?').run(space, key);
    });
    this.tell(told, { type: 'access', space });
  }

  private entry(space: string, path: string): { path: string; kind: 'file' | 'dir' } | undefined {
    return this.db.prepare('SELECT path, kind FROM entries WHERE space_id = ? AND key = ? AND deleted = 0').get(space, keyOf(path)) as { path: string; kind: 'file' | 'dir' } | undefined;
  }

  private restrictions(space: string): Restricted[] {
    const rules = rulesOf(this.db, space);
    const rows = this.db
      .prepare('SELECT a.key, a.path, a.set_by, a.set_at, e.kind FROM access a JOIN entries e ON e.space_id = a.space_id AND e.key = a.key WHERE a.space_id = ? AND e.deleted = 0 ORDER BY a.key')
      .all(space) as { key: string; path: string; set_by: string; set_at: number; kind: 'file' | 'dir' }[];
    return rows.map((row) => ({ path: row.path, kind: row.kind, people: [...(rules.get(row.key) ?? [])], by: row.set_by, at: row.set_at }));
  }

  /** There is no looking in unseen: those on the list hear that the owner or an admin can now see it. */
  private addedThemselves(space: string, path: string, by: Account, people: string[]) {
    const spaceName = (this.db.prepare('SELECT name FROM spaces WHERE id = ?').get(space) as { name: string } | undefined)?.name ?? '';
    // No pronoun: the app does not know theirs.
    const title = `${by.name || by.email}, ${by.role === 'owner' ? 'the server’s owner' : 'an admin'}, can now see ${nameOf(path)}.`;
    for (const to of people) {
      if (to !== by.id) this.push?.notice(to, { title, body: spaceName, href: linkOf(space, path), tag: `access:${space}:${keyOf(path)}`, space, item: `access:${keyOf(path)}` });
    }
  }
}
