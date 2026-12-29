import { basename, dirname, type VaultFs } from './fs';
import { splitName } from './paths';
import { isUnder, type TreeNode } from './vault';

// How the items of a folder, or of a space's top, are put in order in the sidebar and in Browse:
// by hand, Custom, as they were dragged; or by name, when they were made or when they were last
// written, one way or the other, the folders on top or not, grouped by their kind (task lists,
// boards, keys files, collections, folders, notes) or not. Each folder is set on its own, on each
// device; the order by hand is the person's, in `.scrawl/order.json` in the personal space, synced
// to their devices as Favorites are: nobody else's sidebar moves. See PLAN.md 4.1.

export interface FolderLook {
  /** By hand, this, `dir` and `foldersFirst` say nothing. */
  group: 'type' | 'none';
  by: 'custom' | 'name' | 'created' | 'modified';
  dir: 'asc' | 'desc';
  /** The folders on top, before everything else; on where it is left out. */
  foldersFirst?: boolean;
}

/** By hand. */
export const DEFAULT_LOOK: FolderLook = { group: 'type', by: 'custom', dir: 'desc', foldersFirst: true };

/** How a folder nobody put in order by hand yet stands: the folders on top, then by kind, the latest made first. */
const START_LOOK: FolderLook = { group: 'type', by: 'created', dir: 'desc', foldersFirst: true };
const NEWEST_LOOK: FolderLook = { group: 'none', by: 'created', dir: 'desc', foldersFirst: false };

/** The orders by hand: a folder's path, a space's key for its top or '' for the personal one's, to the file names in it. */
export type Orders = Record<string, string[]>;
export const ORDER_FILE = '.scrawl/order.json';

/** Whether a look puts the folders on top. */
export const foldersFirst = (look: FolderLook) => look.foldersFirst !== false;

export const isDefaultLook = (look: FolderLook) => look.by === DEFAULT_LOOK.by;

const KIND: Record<TreeNode['kind'], number> = { tasks: 1, board: 2, keys: 3, collection: 4, folder: 5, note: 6 };

// Names compare without their extension, so that `Board 2` comes after `Board`.
const plain = (node: TreeNode) => (node.kind === 'folder' || node.kind === 'collection' ? node.name : splitName(node.name)[0]);
const byName = (a: TreeNode, b: TreeNode) => plain(a).localeCompare(plain(b), undefined, { numeric: true });

/** What is known of when the nodes were made and written, beside what the tree has. */
export interface NodeTimes {
  /** When a node was made, as the app keeps it. */
  created?: (node: TreeNode) => number | undefined;
  /** A collection's files, its schema and its records: when the oldest and the newest were written. */
  written?: (node: TreeNode) => { first: number; last: number } | undefined;
}

/**
 * The nodes in the order `look` asks for. A node was written when its file was, a collection when
 * the newest of its files was, a folder when anything in it was. It was made when `created` says;
 * where that is not known, a folder when the first thing in it was, a collection when its oldest
 * file was written, anything else when it was last written. Nodes that tie go by name. By hand they
 * go as `order` has them; what it does not have, made since or by someone else, comes first, the
 * newest of it first.
 */
export function sortedNodes(nodes: TreeNode[], look: FolderLook, times: NodeTimes = {}, order?: readonly string[]): TreeNode[] {
  if (look.by === 'custom') {
    if (!order) return sortedNodes(nodes, START_LOOK, times);
    const place = new Map(order.map((name, index) => [name, index]));
    const placeOf = (node: TreeNode) => place.get(basename(node.path));
    return [
      ...sortedNodes(nodes.filter((node) => placeOf(node) === undefined), NEWEST_LOOK, times),
      ...nodes.filter((node) => placeOf(node) !== undefined).sort((a, b) => placeOf(a)! - placeOf(b)!),
    ];
  }
  const { created = () => undefined, written = () => undefined } = times;
  const lastWritten = (node: TreeNode): number => {
    const own = written(node)?.last ?? node.modified ?? 0;
    return node.kind === 'folder' ? Math.max(own, ...(node.children ?? []).map(lastWritten)) : own;
  };
  const madeAt = (node: TreeNode): number => {
    const known = created(node);
    if (known !== undefined) return known;
    if (node.kind === 'folder' && node.children?.length) return Math.min(...node.children.map(madeAt));
    return written(node)?.first ?? lastWritten(node);
  };
  const key = look.by === 'created' ? madeAt : look.by === 'modified' ? lastWritten : null;
  const way = look.dir === 'asc' ? 1 : -1;
  const top = foldersFirst(look);
  const rank = (node: TreeNode) => (top && node.kind === 'folder' ? 0 : 10) + (look.group === 'type' ? KIND[node.kind] : 0);
  return [...nodes].sort((a, b) => rank(a) - rank(b) || (key ? key(a) - key(b) : byName(a, b)) * way || byName(a, b));
}

export function parseOrders(text: string): Orders {
  let data: { folders?: unknown } | null;
  try {
    data = JSON.parse(text) as typeof data;
  } catch {
    return {};
  }
  if (!data?.folders || typeof data.folders !== 'object') return {};
  return Object.fromEntries(
    Object.entries(data.folders as Record<string, unknown>).flatMap(([folder, names]) =>
      Array.isArray(names) ? [[folder, [...new Set(names.filter((name): name is string => typeof name === 'string' && name !== ''))]]] : [],
    ),
  );
}

export const serializeOrders = (folders: Orders) => `${JSON.stringify({ version: 1, folders }, null, 2)}\n`;

/** The person's orders by hand; none when there is no file yet. */
export async function loadOrders(fs: VaultFs): Promise<Orders> {
  try {
    return parseOrders(await fs.readText(ORDER_FILE));
  } catch {
    return {};
  }
}

export const saveOrders = (fs: VaultFs, orders: Orders) => fs.writeText(ORDER_FILE, serializeOrders(orders));

/** Where something dragged goes: before or after another of the folder. */
export interface Beside {
  path: string;
  after: boolean;
}

/**
 * The orders with `path` where it was dragged to in its folder, or on top of it without `beside`.
 * `shown` is what the folder holds as it shows now: all of it is in the order from then on.
 */
export function placeNode(orders: Orders, path: string, shown: TreeNode[], beside?: Beside): Orders {
  const names = shown.map((node) => basename(node.path)).filter((name) => name !== basename(path));
  const target = beside ? names.indexOf(basename(beside.path)) : -1;
  names.splice(target < 0 ? 0 : target + (beside!.after ? 1 : 0), 0, basename(path));
  return { ...orders, [dirname(path)]: names };
}

/**
 * What was at `from` is at `to` now, moved or renamed: renamed it keeps its place in its folder,
 * and a folder keeps the order of what is in it. The same orders when none of them had it.
 */
export function moveOrders(orders: Orders, from: string, to: string): Orders {
  const [folder, name] = [dirname(from), basename(from)];
  if (!orders[folder]?.includes(name) && !Object.keys(orders).some((key) => key !== '' && isUnder(key, from))) return orders;
  return Object.fromEntries(
    Object.entries(orders).map(([key, names]) => {
      if (key !== '' && isUnder(key, from)) return [to + key.slice(from.length), names];
      if (key !== folder) return [key, names];
      return [key, dirname(to) === folder ? names.map((each) => (each === name ? basename(to) : each)) : names.filter((each) => each !== name)];
    }),
  );
}

/** The orders from three versions, each folder's as a list's: a name or a folder taken out on one side is out. */
export function mergeOrders(base: Orders, local: Orders, remote: Orders, mergeOrder: (base: string[], local: string[], remote: string[]) => string[]): Orders {
  const merged: Orders = {};
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const [b, l, r] = [base[key], local[key], remote[key]];
    if (l && r) merged[key] = mergeOrder(b ?? [], l, r).filter((name) => !b?.includes(name) || (l.includes(name) && r.includes(name)));
    else if (!b) merged[key] = (l ?? r)!;
  }
  return merged;
}
