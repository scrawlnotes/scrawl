import {
  AwayFilesError,
  carryCreated,
  copyToSpace,
  dirname,
  isUnder,
  loadBoard,
  loadList,
  loadSchema,
  markCreated,
  moveCollection,
  moveFolder,
  moveHistory,
  moveItem,
  relinkBoard,
  relinkBoardNote,
  relinkNote,
  relinkNotes,
  relinkTaskRecords,
  relinkTrash,
  renameCollection,
  renameFolder,
  renameInRules,
  renameItem,
  retargetBoardLinks,
  retargetLinks,
  saveBoard,
  saveList,
  saveSchema,
  trashFolder,
  trashItem,
  type VaultFs,
} from '@scrawlnotes/core';
import { checkOpen, cleanPath, Refusal } from './paths';
import { type Agent, AGENT_DEVICE, type AgentSpace, type Element, type ElementKind, elementsOf, exists, nowOf, pickAcross, pickSpace } from './space';

// Moving and renaming: a note, a task list, a board, a collection or a folder with everything in
// it goes into another folder, gets another name, or both; what points at it, and at what is in it
// (tasks, cards, link fields, rollups, the links of notes), points at it where it is now, as the
// app does when a person drags or renames. To another space it goes as the app sends it there: a
// copy in that space, with the files it links to, and the original in its own space's trash.

const MOVABLE: ElementKind[] = ['note', 'tasks', 'board', 'keys', 'collection', 'folder'];

/** One thing that moved: what it is, where it was and where it is. */
interface Moved {
  kind: ElementKind;
  from: string;
  to: string;
}

export async function moveTool(agent: Agent, args: { space?: string; path: string; folder?: string; name?: string; toSpace?: string; confirm?: boolean }) {
  const { space, element } = await pickAcross(agent, args.space, args.path, MOVABLE, 'note, task list, board, keys file, collection or folder');
  // A keys file moves whole: its text never comes to the agent.
  checkOpen(element.path, { keys: true });
  const into = args.toSpace?.trim() ? await pickSpace(agent, args.toSpace) : space;
  const across = into.id !== space.id;
  // To another space with no folder named, it goes at its top.
  const folder = args.folder === undefined ? (across ? '' : undefined) : checkOpen(cleanPath(args.folder));
  const name = args.name?.trim();
  if (folder === undefined && !name) throw new Refusal('Give `folder` to move it, `name` to rename it, `toSpace` to move it to another space, or more than one', { path: element.path });
  if (folder !== undefined) {
    const entry = await exists(into.fs, folder);
    if (entry?.kind !== 'dir') throw new Refusal(`No folder at ${folder}${across ? ` in ${into.name}` : ''}; create it first or give one that is there`, { folders: (await elementsOf(into.fs, ['folder'])).map((f) => f.path) });
    const collections = await elementsOf(into.fs, ['collection']);
    if (collections.some((c) => isUnder(folder, c.path))) throw new Refusal(`${folder} is a collection; only its records go in it`, { folder });
    if (!across && (element.kind === 'collection' || element.kind === 'folder') && isUnder(folder, element.path)) throw new Refusal(`A ${element.kind} cannot be moved into itself or a folder inside it`, { path: element.path });
  }
  if (across) return moveAcross(agent, space, element, into, folder!, name, args.confirm === true);
  const from = element.path;
  const fs = space.fs;
  const to = await moveHere(fs, element.kind, from, folder, name);
  let links: string[] = [];
  if (to !== from) {
    // A folder's things moved with it, each where it was under the folder.
    const moves: Moved[] =
      element.kind === 'folder'
        ? (await elementsOf(fs)).filter((each) => each.kind !== 'folder' && isUnder(each.path, to)).map((each) => ({ kind: each.kind, from: from + each.path.slice(to.length), to: each.path }))
        : [{ kind: element.kind, from, to }];
    links = await relink(fs, moves, { from, to }, !space.versioned);
    await carryCreated(fs, AGENT_DEVICE, from, to).catch(() => undefined);
  }
  return { data: { space: space.id, kind: element.kind, from, to, moved: to !== from, ...(links.length > 0 && { links: `The links of ${links.length === 1 ? 'a note' : `${links.length} notes`} point at it where it is now: ${links.join(', ')}` }) } };
}

/** Moves into `folder` and renames to `name`, in one space, either when given; returns where it is now. */
async function moveHere(fs: VaultFs, kind: ElementKind, from: string, folder: string | undefined, name: string | undefined): Promise<string> {
  let to = from;
  const [move, rename] = kind === 'folder' ? [moveFolder, renameFolder] : kind === 'collection' ? [moveCollection, renameCollection] : [moveItem, renameItem];
  if (folder !== undefined && folder !== dirname(to)) to = await move(fs, to, folder);
  if (name) to = await rename(fs, to, name);
  return to;
}

/**
 * To another space, as the app moves it there: copied into `folder` of `into` with the attached
 * files it links to, then renamed there when `name` is given; the original goes to its own space's
 * trash, where what pointed at it points at it now, as at anything deleted. What is, or may be,
 * restricted to some people moves to a shared space only once the person says yes (`confirm`):
 * its restriction does not go with it, and everyone there sees it (design/permissions.md 1).
 */
async function moveAcross(agent: Agent, space: AgentSpace, element: Element, into: AgentSpace, folder: string, name: string | undefined, confirm: boolean) {
  const from = element.path;
  // Into the personal space no one else sees it: nothing to ask.
  const restricted = into.personal || !space.restricted ? false : space.restricted(from);
  if (restricted !== false && !confirm) {
    const what = restricted ? `${from} is restricted to some people, or has something in it that is` : `${from} may be restricted to some people: this computer cannot tell`;
    throw new Refusal(
      `${what}. Its restriction does not go with it: in ${into.name} everyone there would see it. Ask the person; only when they say yes, call move again with confirm: true. Nothing was moved`,
      { path: from, toSpace: into.id, ask: true },
    );
  }
  let to: string;
  try {
    to = await copyToSpace(space.fs, from, into.fs, folder);
  } catch (error) {
    if (!(error instanceof AwayFilesError)) throw error;
    throw new Refusal(`Files it links to are not on this computer yet: ${error.paths.join(', ')}. The person opens it in the app once, and then it can move. Nothing was moved`, { path: from, away: error.paths });
  }
  if (name) to = await moveHere(into.fs, element.kind, to, undefined, name);
  const now = nowOf(agent);
  await markCreated(into.fs, AGENT_DEVICE, { [to]: now }).catch(() => undefined);
  const whole = element.kind === 'collection' || element.kind === 'folder';
  if (whole) await trashFolder(space.fs, from, now);
  else await trashItem(space.fs, from, now);
  return {
    data: {
      space: space.id,
      toSpace: into.id,
      kind: element.kind,
      from,
      to,
      moved: true,
      trashed: `The original is in the trash of ${space.name}, where the person can restore it; what pointed at it there points at it in the trash`,
    },
  };
}

/**
 * What pointed at what moved points at it where it is now, the links of notes too, which it
 * returns. `whole` is what was moved: the thing, or the folder it moved in. The history of its
 * notes, a collection's records among them, goes along on a computer, where it is kept beside them.
 */
async function relink(fs: VaultFs, moves: Moved[], whole: { from: string; to: string }, history: boolean): Promise<string[]> {
  if (history) await moveHistory(fs, whole.from, whole.to).catch(() => undefined);
  const kinds = new Set(moves.map((m) => m.kind));
  if (kinds.has('note') || kinds.has('board') || kinds.has('collection')) {
    for (const list of await elementsOf(fs, ['tasks'])) {
      const current = await loadList(fs, list.path);
      const changed = moves.reduce(
        (each, m) => (m.kind === 'note' ? relinkNote(each, m.from, m.to) : m.kind === 'board' ? relinkBoard(each, m.from, m.to) : m.kind === 'collection' ? relinkTaskRecords(each, m.from, m.to) : each),
        current,
      );
      if (changed !== current) await saveList(fs, list.path, changed);
    }
  }
  if (kinds.has('note') || kinds.has('collection')) {
    for (const board of await elementsOf(fs, ['board'])) {
      const current = await loadBoard(fs, board.path);
      const changed = moves.reduce((each, m) => (m.kind === 'note' ? relinkBoardNote(each, m.from, m.to) : m.kind === 'collection' ? retargetBoardLinks(each, m.from, m.to) : each), current);
      if (changed !== current) await saveBoard(fs, board.path, changed);
    }
  }
  // What was deleted from a list or a board goes back to it where it is now.
  for (const m of moves) if (m.kind === 'tasks' || m.kind === 'board') await relinkTrash(fs, m.from, m.to);
  if (kinds.has('board') || kinds.has('collection')) {
    for (const collection of await elementsOf(fs, ['collection'])) {
      const current = await loadSchema(fs, collection.path);
      const changed = moves.reduce((each, m) => (m.kind === 'board' || m.kind === 'collection' ? retargetLinks(each, m.from, m.to) : each), current);
      if (changed !== current) await saveSchema(fs, collection.path, changed);
    }
  }
  // Rules name what they read and write; a note is none of it.
  if (moves.some((m) => m.kind !== 'note' && m.kind !== 'keys')) await renameInRules(fs, whole.from, whole.to);
  // A note that links to what moved, and the links of what moved when it is a note or holds notes.
  return relinkNotes(fs, [whole]);
}
