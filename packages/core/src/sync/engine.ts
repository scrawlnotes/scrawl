import { basename, dirname, type Entry, join, type VaultFs } from '../fs';
import { moveHistory } from '../history';
import { relinkNotes } from '../links';
import { freePath, moveTree, splitName } from '../paths';
import { deletedSince, trashedHere, trashItem } from '../vault';
import { changePendingAccess, givenUp, type PendingAccess, readPendingAccess } from './access';
import { finishAwayOps, mayStayAway, readAwayOps } from './away';
import { sha256 } from './hash';
import { LEVEL_FILE, parseLevel, serializeLevel, SYNC_LEVEL } from './level';
import { mergeFile, mergeKindOf } from './merge-files';
import { isSynced, keyOf } from './paths';
import { movedAt, parseMoved } from './moved';
import { type RemoteChanges, RemoteConflict, type RemoteFile, RemoteForbidden, RemoteMoved, RemoteNeedsNewer, type RemoteStore } from './remote';
import { dropBase, type FileRecord, loadSyncState, moveBase, readBase, saveSyncState, type SyncState, writeBase } from './state';

// One turn of syncing a space with its remote. Each path is told against the base it had when it
// was last synced: what changed on one side goes to the other, what changed on both is merged,
// and nothing is written over blindly. See design/sync.md.

export interface SyncDevice {
  /** Kept in the state; a state written for another device is not used. */
  id: string;
  /** Goes into the names of conflict copies. */
  name: string;
}

export interface SyncReport {
  uploaded: string[];
  downloaded: string[];
  /** Files changed on both sides whose changes were merged. */
  merged: string[];
  /** Conflict copies made: another version of a file, put beside it. */
  conflicts: string[];
  moved: string[];
  /** Moved on this device because they moved on the other side: what is open there follows them. */
  followed: { from: string; to: string }[];
  /** Deleted on this device because they went on the other side. */
  removedHere: string[];
  /** Deleted on the other side because they went on this device. */
  removedThere: string[];
  /**
   * Changed while the turn ran, on the other side or here (the user saving): left for the next
   * turn, nothing written over.
   */
  skipped: string[];
  /** Here, but named as the other side does not take: not synced. */
  refused: string[];
  /** Over this device's limit: left on the other side until they are asked for. */
  left: string[];
  /** Gone from this device for good, as this person no longer sees them (design/permissions.md 2.4); a folder as one. */
  hidden: string[];
  /** Renamed here, as the space has something by that name this person does not see, and sent by the new name (2.6). */
  renamed: { from: string; to: string }[];
  /** Folders made or taken away here because the other side has them or not: empty ones, which no file of the turn names. */
  folders: string[];
}

/**
 * One thing a turn does to one file, for showing the turn as it goes: sent up, brought down,
 * changed on both sides, moved, taken to this device's trash, deleted on the other side, a
 * conflict copy made, or a name the other side does not take.
 */
export type SyncJobKind = 'up' | 'down' | 'both' | 'moved' | 'trash' | 'removeThere' | 'copy' | 'name' | 'hidden';
/** How a job ended: sent, brought, merged, found alike (nothing moved), moved, a copy, to the trash, deleted there. */
export type SyncJobResult = 'sent' | 'brought' | 'merged' | 'alike' | 'moved' | 'copy' | 'trashed' | 'removedThere' | 'hidden';

export interface SyncJob {
  path: string;
  kind: SyncJobKind;
  /** The bytes it moves; 0 for what moves none. */
  size: number;
  /** Waiting for its turn, done, left for the next turn (changed meanwhile), or refused (its name). */
  state: 'waiting' | 'done' | 'skipped' | 'refused';
  result?: SyncJobResult;
  /** Where a moved file was. */
  from?: string;
  /** Where it changed while the turn ran, for one left for the next turn. */
  reason?: 'here' | 'there';
  /** Renamed from `from`, as the space has something by that name this person does not see. */
  taken?: true;
  /** A folder, not a file: one sent by another name. */
  folder?: true;
  /** For a folder gone from this device for good: how many files went with it. */
  items?: number;
}

/** How a turn stands: reading what changed there, checking what changed here, then the jobs one by one. */
export interface SyncProgress {
  stage: 'reading' | 'checking' | 'sending';
  /** How much is done, 0 to 1; below 1 until the turn ends. */
  share: number;
  /** While reading and checking: how many files were looked at. */
  looked: number;
  /** Every job of the turn, the planned ones in the order they go; the same array all turn long, changed in place. */
  jobs: readonly SyncJob[];
  files: { done: number; total: number };
  bytes: { done: number; total: number };
  /** The job going now, with how many of its bytes went. */
  current: { path: string; kind: SyncJobKind; done: number; size: number } | null;
}

export interface SyncOptions {
  now?: () => Date;
  /** How often the state is written while a turn runs; a turn cut short resumes from it. */
  saveEveryMs?: number;
  /** Told how the turn stands, often: a caller showing it draws at its own pace. */
  onProgress?: (progress: SyncProgress) => void;
  /**
   * An attached file larger than this many bytes that is not here stays on the other side until
   * it is asked for (`fetchAway`); unset, every file comes.
   */
  leaveOver?: number;
  /**
   * The personal space: a mark of it moving away, left in this place after this moment, stops the
   * turn before anything is done (`RemoteMoved`). One from before is of a move this device has
   * followed, or chose past. Unset, no mark is looked for, as for a shared space.
   */
  movedSince?: number;
}

/** `away`: on the other side only, left there over this device's limit; not here, and not deleted here. */
type LocalStatus = 'same' | 'changed' | 'new' | 'deleted' | 'none' | 'away';
type RemoteStatus = 'same' | 'changed' | 'new' | 'deleted' | 'none';

const TRASH = '.scrawl/trash';
const HISTORY = '.scrawl/history';
/** How many names a file or folder whose name is taken there tries, "Plan 2" and on, before it is told as not synced. */
const NAME_TRIES = 10;
/** Reading and checking count for this share of a turn; the jobs for the rest. */
const CHECKING = 0.1;
/** A job counts as at least this many bytes, so that hundreds of small notes move the share too. */
const LEAST_WEIGHT = 64 * 1024;
const weightOf = (job: { kind: SyncJobKind; size: number }) => (job.kind === 'up' || job.kind === 'down' || job.kind === 'both' ? Math.max(job.size, LEAST_WEIGHT) : LEAST_WEIGHT);

/** Every synced file and folder of the space, by key. */
async function walk(fs: VaultFs, dir = '', files = new Map<string, Entry>(), dirs = new Map<string, string>()) {
  for (const entry of await fs.list(dir)) {
    if (!isSynced(entry.path)) continue;
    if (entry.kind === 'dir') {
      dirs.set(keyOf(entry.path), entry.path);
      await walk(fs, entry.path, files, dirs);
    } else files.set(keyOf(entry.path), entry);
  }
  return { files, dirs };
}

/** How a file here stands against the base: what the last turn left of it, and what is here now. */
async function localStatusOf(record: FileRecord | undefined, entry: Entry | undefined, hash: () => Promise<string>): Promise<LocalStatus> {
  // A file here where one is away came here otherwise than by syncing: `adopt` tells which it is.
  if (record?.away) return entry ? 'changed' : 'away';
  if (!entry) return record ? 'deleted' : 'none';
  if (!record) return 'new';
  if (samePath(entry.path, record.path) && entry.size === record.size && entry.modified !== undefined && entry.modified === record.modified) return 'same';
  return (await hash()) === record.hash ? 'same' : 'changed';
}

/**
 * How many files of the space this device added, changed or deleted since its last turn, as a
 * turn would find them: what is waiting to go. Asks nothing of the other side, so it can tell
 * while offline (design/sync-strip.md 3.2). Not while a turn of the same space runs.
 */
export async function changedHere(fs: VaultFs, deviceId: string): Promise<number> {
  const state = await loadSyncState(fs, deviceId);
  const { files } = await walk(fs);
  for (const path of await trashedHere(fs)) files.delete(keyOf(path));
  let count = 0;
  for (const key of new Set([...files.keys(), ...Object.keys(state.files)])) {
    const entry = files.get(key);
    const status = await localStatusOf(state.files[key], entry, async () => sha256(await fs.readBlob(entry!.path)));
    if (status === 'new' || status === 'changed' || status === 'deleted') count++;
  }
  return count;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** A moment as a conflict copy's name carries it, in local time: `2026-10-07 1432`. */
const moment = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
/** A device name as it can stand in a file name anywhere. */
const safeName = (name: string) => name.replace(/[\\/:*?"<>|]/g, '-').trim() || 'another device';
const isUnder = (key: string, dir: string) => key.startsWith(`${dir}/`);
/** One name spelt in one Unicode form or another (design/unicode-names.md 3.2); a change of case is still a rename. */
const samePath = (a: string, b: string) => a === b || a.normalize('NFC') === b.normalize('NFC');

/**
 * Where another version of a file goes beside it, made on `device` at `at`: `Plan (conflict,
 * Kaan's laptop, 2026-10-07 1432).md`, or with a number after it when `taken` has that path.
 */
export function conflictPath(path: string, device: string, at: Date, taken: ReadonlySet<string>): string {
  const [name, ext] = splitName(basename(path));
  return freePath(dirname(path), `${name} (conflict, ${safeName(device)}, ${moment(at)})`, ext, taken);
}

class Turn {
  readonly report: SyncReport = { uploaded: [], downloaded: [], merged: [], conflicts: [], moved: [], followed: [], removedHere: [], removedThere: [], skipped: [], refused: [], left: [], hidden: [], renamed: [], folders: [] };
  private local = { files: new Map<string, Entry>(), dirs: new Map<string, string>() };
  private readonly remoteFiles = new Map<string, RemoteFile>();
  private readonly remoteDirs = new Map<string, string>();
  private readonly removed = new Set<string>();
  private readonly hashes = new Map<string, string>();
  private savedAt = Date.now();
  // How the turn stands, for `onProgress`.
  private readonly jobs: SyncJob[] = [];
  private stage: SyncProgress['stage'] = 'reading';
  private looked = 0;
  private checked = 0;
  private readonly files = { done: 0, total: 0 };
  private readonly bytes = { done: 0, total: 0 };
  private readonly weight = { done: 0, total: 0 };
  private current: SyncProgress['current'] = null;
  /** How the job going now ended, as the step that did it says. */
  private result: SyncJobResult | null = null;
  /** Where each file left for the next turn changed, by key. */
  private readonly skipReasons = new Map<string, 'here' | 'there'>();
  /** The files the listing told of, changed or gone, by key. */
  private readonly listed = new Set<string>();
  /** Files away the other side refused to move or delete, by key, before the listing was read. */
  private readonly refusedAway: string[] = [];
  /**
   * The other side refused a file the listing told nothing of: this device's record of it is not
   * as it is there, and no listing from the cursor will tell otherwise.
   */
  private stale = false;
  /** The space's level as the turn found it, from its level file there. */
  private levelThere = 0;
  /** The level file as read there to tell the level, so that bringing it here does not read it again. */
  private levelRead: { tag: string; data: Blob } | null = null;
  /** What waits to go restricted, as the turn read it (design/permissions.md 5.4). */
  private pending: PendingAccess[] = [];
  /** The job going now: a file sent by another name is told by it. */
  private working: SyncJob | null = null;

  constructor(
    private readonly fs: VaultFs,
    private readonly remote: RemoteStore,
    private readonly device: SyncDevice,
    private readonly state: SyncState,
    private readonly now: () => Date,
    private readonly saveEveryMs: number,
    private readonly onProgress?: (progress: SyncProgress) => void,
    private readonly leaveOver?: number,
    private readonly movedSince?: number,
  ) {}

  async run(): Promise<void> {
    const startCursor = this.state.cursor;
    const initialState = startCursor !== null ? JSON.stringify(this.state) : null;
    this.tell();
    // What was asked of files away goes first, so that the listing already has them where they went.
    await this.awayOps();
    const listing = await this.remote.changes(startCursor, (count) => {
      this.looked = count;
      this.tell();
    });
    await this.stopIfMoved(listing);
    await this.stopIfNewer(listing);
    // What this person no longer sees goes first: a path used again comes back after it.
    await this.unsee(listing.hidden ?? []);
    for (const entry of listing.changed) {
      if (!isSynced(entry.path)) continue;
      if (entry.kind === 'dir') this.remoteDirs.set(keyOf(entry.path), entry.path);
      else this.remoteFiles.set(keyOf(entry.path), entry);
    }
    for (const path of listing.removed) {
      const key = keyOf(path);
      if (isSynced(path) && !this.remoteFiles.has(key) && !this.remoteDirs.has(key)) this.removed.add(key);
    }
    // A first listing holds everything there is: what the base has and the listing lacks is gone.
    if (startCursor === null || listing.full) {
      for (const key of Object.keys(this.state.files)) if (!this.remoteFiles.has(key)) this.removed.add(key);
      for (const key of Object.keys(this.state.dirs)) if (!this.remoteDirs.has(key)) this.removed.add(key);
    }
    for (const key of [...this.remoteFiles.keys(), ...this.removed]) this.listed.add(key);
    if (this.refusedAway.some((key) => !this.listed.has(key))) this.stale = true;
    this.stage = 'checking';
    this.looked = 0;
    await this.walkHere();
    this.refuseNames();
    await this.readPending();
    this.tell();

    await this.folderMoves();
    await this.newFolders();
    await this.moves();
    const keys = [...new Set([...this.local.files.keys(), ...this.remoteFiles.keys(), ...Object.keys(this.state.files), ...[...this.removed].filter((k) => !(k in this.state.dirs))])].sort();
    const status = new Map<string, [LocalStatus, RemoteStatus]>();
    for (const [index, key] of keys.entries()) {
      status.set(key, [await this.localStatus(key), this.remoteStatus(key)]);
      this.looked = index + 1;
      this.checked = (index + 1) / keys.length;
      if (index % 20 === 19) this.tell();
    }

    // The turn's jobs, in the order they go. What comes from the other side first, the trash's new
    // files among it; then what goes up; deletions last, so that "is it in the trash already?" is
    // asked with the trash complete.
    const plan: { job: SyncJob | null; run: () => Promise<void> }[] = [];
    for (const [key, [here, there]] of status) {
      if (there !== 'new' && there !== 'changed') continue;
      const file = this.remoteFiles.get(key)!;
      if ((here === 'none' || here === 'away') && this.leaves(file.path, file.size)) {
        plan.push({ job: null, run: () => this.leave(key) });
        continue;
      }
      const both = here === 'new' || here === 'changed';
      // A file gone from there since the listing is left for the next turn, which lists it gone.
      plan.push({ job: this.planned(file.path, both ? 'both' : 'down', file.size), run: () => this.attempt(file.path, () => (both ? this.both(key) : this.download(key))) });
    }
    // A file away that this device takes now, its limit raised.
    for (const [key, [here, there]] of status) {
      const record = this.state.files[key];
      if (here !== 'away' || there !== 'same' || !record || this.leaves(record.path, record.size)) continue;
      plan.push({ job: this.planned(record.path, 'down', record.size), run: () => this.attempt(record.path, () => this.bring(key)) });
    }
    for (const [key, [here, there]] of status) {
      if (here === 'changed' && there === 'same' && this.state.files[key]?.away) {
        plan.push({ job: null, run: () => this.adopt(key) });
        continue;
      }
      if ((here === 'new' || here === 'changed') && (there === 'same' || there === 'none' || there === 'deleted')) {
        const entry = this.local.files.get(key)!;
        const job = this.planned(entry.path, 'up', entry.size ?? 0);
        // With no record of this device's turns, a file here alone that the trash, come over by
        // now, says was deleted after it last changed here is an old copy: it goes to this
        // device's trash rather than back to the other side (a device whose record was lost).
        const old = startCursor === null && here === 'new' && there === 'none';
        plan.push({
          job,
          run: async () => {
            if (old && (await deletedSince(this.fs, entry.path, entry.modified))) {
              job.kind = 'trash';
              return this.keepHere(key);
            }
            return this.upload(key, there === 'same' ? this.state.files[key]!.tag : null);
          },
        });
      }
    }
    for (const [key, [here, there]] of status) {
      if (there !== 'deleted') continue;
      if (here === 'same') plan.push({ job: this.planned(this.local.files.get(key)!.path, 'trash', 0), run: () => this.removeHere(key) });
      else if (here === 'deleted' || here === 'none' || here === 'away') plan.push({ job: null, run: () => this.drop(key) });
    }
    for (const [key, [here, there]] of status) {
      if (here === 'deleted' && there === 'same') plan.push({ job: this.planned(this.state.files[key]!.path, 'removeThere', 0), run: () => this.removeThere(key) });
    }

    this.stage = 'sending';
    for (const { job } of plan) {
      if (!job) continue;
      this.files.total++;
      this.bytes.total += job.size;
      this.weight.total += weightOf(job);
    }
    this.tell();
    for (const { job, run } of plan) {
      if (job) await this.work(job, run);
      else await run();
    }
    const dirsUnchanged =
      plan.length === 0 &&
      this.remoteDirs.size === 0 &&
      this.removed.size === 0 &&
      this.report.moved.length === 0 &&
      this.report.refused.length === 0 &&
      this.report.folders.length === 0 &&
      Object.keys(this.state.dirs).length === this.local.dirs.size &&
      [...this.local.dirs].every(([k, p]) => this.state.dirs[k] === p);
    if (!dirsUnchanged) await this.folders();
    await this.raiseLevel();

    // Files that are the same but were touched keep their new time, so they are not read again.
    for (const [key, [here]] of status) {
      const record = this.state.files[key];
      const entry = this.local.files.get(key);
      if (here === 'same' && record && entry?.modified !== undefined && samePath(entry.path, record.path)) record.modified = entry.modified;
    }
    // A change of the other side left for later is listed again next turn: the cursor stays. A
    // record the other side does not bear out is told right by a listing of everything there is.
    this.state.cursor = this.stale ? null : this.report.skipped.length > 0 ? startCursor : listing.cursor;
    if (initialState === null || JSON.stringify(this.state) !== initialState) await saveSyncState(this.fs, this.state);
  }

  /** The space's synced files and folders here, but for what a turn put in this device's trash only, which stays here. */
  private async walkHere(): Promise<void> {
    this.local = await walk(this.fs);
    for (const path of await trashedHere(this.fs)) this.local.files.delete(keyOf(path));
  }

  /** Paths the other side does not take stay here only; they are told, not renamed. */
  private refuseNames(): void {
    const accepts = this.remote.accepts?.bind(this.remote);
    if (!accepts) return;
    for (const [key, entry] of this.local.files) {
      if (accepts(entry.path)) continue;
      this.local.files.delete(key);
      if (this.state.files[key]) continue;
      this.report.refused.push(entry.path);
      this.jobs.push({ path: entry.path, kind: 'name', size: 0, state: 'refused' });
    }
    for (const [key, path] of this.local.dirs) if (!accepts(path)) this.local.dirs.delete(key);
  }

  // ---------- how the turn stands ----------

  private planned(path: string, kind: SyncJobKind, size: number): SyncJob {
    const job: SyncJob = { path, kind, size, state: 'waiting' };
    this.jobs.push(job);
    return job;
  }

  /** A job done in passing, before the plan or beside a job of it: a move, a conflict copy. */
  private did(path: string, kind: SyncJobKind, result: SyncJobResult, size = 0, from?: string): void {
    this.jobs.push({ path, kind, size, state: 'done', result, ...(from !== undefined && { from }) });
    this.tell();
  }

  /** Runs one job of the plan, and tells how it ended: done, or left for the next turn. */
  private async work(job: SyncJob, run: () => Promise<void>): Promise<void> {
    this.current = { path: job.path, kind: job.kind, done: 0, size: job.size };
    this.result = null;
    this.tell();
    const key = keyOf(job.path);
    const before = this.report.skipped.length;
    const refused = this.report.refused.length;
    this.working = job;
    await run();
    this.working = null;
    if (this.report.skipped.slice(before).some((path) => keyOf(path) === key)) {
      job.state = 'skipped';
      job.reason = this.skipReasons.get(key) ?? 'there';
    } else if (this.report.refused.length > refused) job.state = 'refused';
    else {
      job.state = 'done';
      job.result = this.result ?? 'alike';
    }
    this.files.done++;
    this.weight.done += weightOf(job);
    this.bytes.done += job.size;
    this.current = null;
    this.tell();
  }

  /** How many bytes of the job going now went, as the remote tells while it sends or brings a file. */
  private readonly sent = (done: number) => {
    if (!this.current) return;
    this.current.done = done;
    this.tell();
  };

  private tell(): void {
    if (!this.onProgress) return;
    let share = 0;
    if (this.stage === 'checking') share = CHECKING * this.checked;
    else if (this.stage === 'sending') {
      const current = this.current;
      const part = current && current.size > 0 ? weightOf(current) * Math.min(1, current.done / current.size) : 0;
      share = CHECKING + (1 - CHECKING) * (this.weight.total > 0 ? (this.weight.done + part) / this.weight.total : 1);
    }
    this.onProgress({
      stage: this.stage,
      share: Math.min(share, 0.99),
      looked: this.looked,
      jobs: this.jobs,
      files: { ...this.files },
      bytes: { done: this.bytes.done + (this.current?.done ?? 0), total: this.bytes.total },
      current: this.current && { ...this.current },
    });
  }

  private skip(path: string, reason: 'here' | 'there'): void {
    this.report.skipped.push(path);
    this.skipReasons.set(keyOf(path), reason);
    if (reason === 'there' && !this.listed.has(keyOf(path))) this.stale = true;
  }

  // ---------- telling what changed ----------

  private async hashOf(key: string): Promise<string> {
    let hash = this.hashes.get(key);
    if (hash === undefined) {
      hash = await sha256(await this.fs.readBlob(this.local.files.get(key)!.path));
      this.hashes.set(key, hash);
    }
    return hash;
  }

  private localStatus(key: string): Promise<LocalStatus> {
    return localStatusOf(this.state.files[key], this.local.files.get(key), () => this.hashOf(key));
  }

  private remoteStatus(key: string): RemoteStatus {
    const record = this.state.files[key];
    const file = this.remoteFiles.get(key);
    if (file) return !record ? 'new' : file.tag !== record.tag ? 'changed' : 'same';
    if (this.removed.has(key)) return record ? 'deleted' : 'none';
    return record ? 'same' : 'none';
  }

  // ---------- moves ----------

  /**
   * A file deleted at one path and added at another with the same content was moved: it is
   * moved on the other side too, so that a large file is not sent again.
   */
  /**
   * The personal space moved away on another device: its newest mark left here after `movedSince`
   * is read and the turn stops, before anything is done here or there. Doing nothing first is the
   * point: the device that moved it may have deleted the copy here, and a turn that applied that
   * would delete this device's notes too.
   */
  private async stopIfMoved(listing: RemoteChanges): Promise<void> {
    if (this.movedSince === undefined) return;
    let newest: { path: string; at: number } | null = null;
    for (const entry of listing.changed) {
      const at = entry.kind === 'file' ? movedAt(entry.path) : null;
      if (at !== null && at > this.movedSince && (!newest || at > newest.at)) newest = { path: entry.path, at };
    }
    if (!newest) return;
    const mark = parseMoved(await (await this.remote.read(newest.path)).text());
    if (mark) throw new RemoteMoved(mark);
  }

  /**
   * A newer Scrawl synced the space: its level file says a level above this version's, and the
   * turn stops before anything is done, here or there. The file is read there when the listing
   * tells it changed since this device synced it, and here otherwise, where it is as last synced.
   */
  private async stopIfNewer(listing: RemoteChanges): Promise<void> {
    const key = keyOf(LEVEL_FILE);
    const entry = listing.changed.find((e): e is RemoteFile => e.kind === 'file' && keyOf(e.path) === key);
    let text: string;
    if (entry !== undefined && entry.tag !== this.state.files[key]?.tag) {
      this.levelRead = { tag: entry.tag, data: await this.remote.read(entry.path) };
      text = await this.levelRead.data.text();
    } else text = await this.fs.readText(LEVEL_FILE).catch(() => '');
    this.levelThere = parseLevel(text);
    if (this.levelThere > SYNC_LEVEL) throw new RemoteNeedsNewer(this.levelThere);
  }

  private async moves(): Promise<void> {
    const records = this.state.files;
    // Moved here: a record whose file is gone, and a new file with its digest.
    const goneHere = Object.keys(records).filter((key) => !records[key]!.away && !this.local.files.has(key) && this.remoteStatus(key) === 'same');
    for (const key of [...this.local.files.keys()].sort()) {
      if (records[key] || this.remoteStatus(key) !== 'none' || goneHere.length === 0) continue;
      const entry = this.local.files.get(key)!;
      const candidates = goneHere.filter((old) => records[old]!.size === entry.size);
      if (candidates.length === 0) continue;
      const hash = await this.hashOf(key);
      const old = candidates.find((k) => records[k]!.hash === hash);
      if (!old) continue;
      goneHere.splice(goneHere.indexOf(old), 1);
      const record = records[old]!;
      await this.attempt(entry.path, async () => {
        const sent = await this.sendFreely(entry.path, 'file', (to) => this.remote.move(record.path, to, record.tag));
        if (!sent) return;
        await this.refile(old, keyOf(sent.path), { ...record, path: sent.path, tag: sent.result.tag, ...(sent.path === entry.path && entry.modified !== undefined && { modified: entry.modified }) });
        // The listing was taken before the move: what it says of either path is past.
        this.remoteFiles.delete(old);
        this.remoteFiles.delete(key);
        this.report.moved.push(sent.path);
        this.did(sent.path, 'moved', 'moved', 0, record.path);
      });
    }
    // Moved there: a record gone from the remote, and a new remote file with its tag.
    const goneThere = Object.keys(records).filter((key) => this.removed.has(key) && this.local.files.has(key));
    for (const [key, file] of [...this.remoteFiles].sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (records[key] || this.local.files.has(key)) continue;
      const old = goneThere.find((k) => records[k]!.tag === file.tag && records[k]!.size === file.size);
      if (!old || (await this.localStatus(old)) !== 'same') continue;
      goneThere.splice(goneThere.indexOf(old), 1);
      const entry = this.local.files.get(old)!;
      await this.fs.move(entry.path, file.path);
      this.local.files.delete(old);
      this.local.files.set(key, { ...entry, name: basename(file.path), path: file.path });
      this.removed.delete(old);
      this.remoteFiles.delete(key);
      await this.refile(old, key, { ...records[old]!, path: file.path });
      this.report.moved.push(file.path);
      this.report.followed.push({ from: entry.path, to: file.path });
      this.did(file.path, 'moved', 'moved', 0, entry.path);
    }
    // Renamed in case only: the key is the same, the spelling not. A name in another Unicode form
    // is not renamed: one device's store giving it so would turn it on every device.
    for (const [key, entry] of [...this.local.files]) {
      const record = records[key];
      if (!record || record.away) continue;
      const there = this.remoteFiles.get(key);
      // Spelt there in another form only: the record takes it, for what is asked there; nothing moves.
      if (there && there.tag === record.tag && there.path !== record.path && samePath(there.path, record.path)) record.path = there.path;
      const renamedHere = !samePath(entry.path, record.path);
      const renamedThere = there !== undefined && there.tag === record.tag && !samePath(there.path, record.path);
      if (renamedThere && !renamedHere) {
        await this.fs.move(entry.path, there.path);
        await moveBase(this.fs, record.path, there.path);
        this.local.files.set(key, { ...entry, name: basename(there.path), path: there.path });
        record.path = there.path;
        this.report.moved.push(there.path);
        this.report.followed.push({ from: entry.path, to: there.path });
        this.did(there.path, 'moved', 'moved', 0, entry.path);
      } else if (renamedHere && (!there || there.tag === record.tag) && !this.removed.has(key)) {
        await this.attempt(entry.path, async () => {
          const sent = await this.sendFreely(entry.path, 'file', (to) => this.remote.move(record.path, to, record.tag));
          if (!sent) return;
          const from = record.path;
          if (sent.path === entry.path) {
            await moveBase(this.fs, record.path, entry.path);
            Object.assign(record, { path: entry.path, tag: sent.result.tag });
          } else await this.refile(key, keyOf(sent.path), { ...record, path: sent.path, tag: sent.result.tag });
          this.report.moved.push(sent.path);
          this.did(sent.path, 'moved', 'moved', 0, from);
        });
      }
    }
  }

  // ---------- what this person sees (design/permissions.md 5) ----------

  /**
   * Paths this person no longer sees go from this device for good, not to its trash: unsent
   * changes with them, their records, bases and history, and what was asked of files away there.
   * Only what the server names goes; one this device never had is passed over.
   */
  private async unsee(paths: string[]): Promise<void> {
    if (paths.length === 0) return;
    const ops = await readAwayOps(this.fs);
    const dropped = new Set<string>();
    for (const path of paths) {
      if (!isSynced(path)) continue;
      const key = keyOf(path);
      const at = (other: string) => other === key || isUnder(other, key);
      const records = Object.entries(this.state.files).filter(([other]) => at(other));
      const dirs = Object.entries(this.state.dirs).filter(([other]) => at(other));
      const here = (await this.fs.stat?.(path)) ?? null;
      // A folder here that the device never synced is known by what is in it, where a store tells no folder's state.
      const folder = here?.kind === 'dir' || dirs.some(([other]) => other === key) || (!here && (await this.fs.list(path).catch(() => [])).length > 0);
      if (records.length === 0 && dirs.length === 0 && !here && !folder) continue;
      const local = here?.path ?? dirs.find(([other]) => other === key)?.[1] ?? records.find(([other]) => other === key)?.[1].path ?? path;
      const items = folder ? Math.max((await walk(this.fs, local)).files.size, records.length) : 0;
      for (const [other, record] of records) {
        delete this.state.files[other];
        await dropBase(this.fs, record.path);
      }
      for (const [other] of dirs) delete this.state.dirs[other];
      await this.fs.remove(local).catch(() => undefined);
      await this.fs.remove(join(HISTORY, local)).catch(() => undefined);
      for (const op of ops) if (op.kind === 'move' ? at(keyOf(op.from)) || at(keyOf(op.to)) : at(keyOf(op.path))) dropped.add(op.id);
      this.report.hidden.push(local);
      this.jobs.push({ path: local, kind: 'hidden', size: 0, state: 'done', result: 'hidden', ...(folder && { items }) });
    }
    await finishAwayOps(this.fs, dropped);
    await this.saveNowAndThen();
  }

  /**
   * A folder renamed or moved here goes there as one move (5.3), so that its restriction stays on
   * it: the folder it was is gone here, the new one is new, and every file of the old one is in the
   * new by the same name. One that changed there since, or holds a file away, has its files moved
   * one by one, as with a provider that cannot move a folder.
   */
  private async folderMoves(): Promise<void> {
    if (!this.remote.moveDir) return;
    // A listing tells again what this device sent last turn, by the same tag: that is not a change there.
    const changedThere = [
      ...[...this.remoteFiles].filter(([key, file]) => file.tag !== this.state.files[key]?.tag).map(([key]) => key),
      ...this.removed,
      ...[...this.remoteDirs.keys()].filter((key) => !(key in this.state.dirs)),
    ];
    const fresh = [...this.local.dirs].filter(([key]) => !(key in this.state.dirs) && !this.remoteDirs.has(key));
    const done: string[] = [];
    let renamed = false;
    for (const [oldKey, oldPath] of Object.entries(this.state.dirs).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (this.local.dirs.has(oldKey) || done.some((key) => isUnder(oldKey, key))) continue;
      const records = Object.entries(this.state.files).filter(([key]) => isUnder(key, oldKey));
      if (records.length === 0 || records.some(([, record]) => record.away) || changedThere.some((key) => key === oldKey || isUnder(key, oldKey))) continue;
      const at = fresh.findIndex(([newKey]) => records.every(([key]) => this.local.files.has(newKey + key.slice(oldKey.length))));
      if (at < 0) continue;
      const [, newPath] = fresh.splice(at, 1)[0]!;
      const sent = await this.attempt(newPath, () => this.sendFreely(newPath, 'dir', (to) => this.remote.moveDir!(oldPath, to)));
      if (!sent) continue;
      done.push(oldKey);
      renamed ||= sent.path !== newPath;
      const depth = oldPath.split('/').length;
      const moved = (path: string) => [sent.path, ...path.split('/').slice(depth)].join('/');
      for (const [key, record] of records) await this.refile(key, keyOf(moved(record.path)), { ...record, path: moved(record.path) });
      // What the listing, taken before the move, told of the old folder is past.
      for (const map of [this.remoteFiles, this.remoteDirs]) for (const key of [...map.keys()]) if (key === oldKey || isUnder(key, oldKey)) map.delete(key);
      for (const [key, path] of Object.entries(this.state.dirs)) {
        if (key !== oldKey && !isUnder(key, oldKey)) continue;
        delete this.state.dirs[key];
        this.state.dirs[keyOf(moved(path))] = moved(path);
      }
      this.report.moved.push(sent.path);
      this.did(sent.path, 'moved', 'moved', 0, oldPath);
    }
    // A folder that took another name here has its files there now.
    if (renamed) await this.walkHere();
  }

  /**
   * Folders new here go there before what is in them (5.4): one made restricted with its
   * restriction, and one whose name the space has for something this person does not see by the
   * next free name, which it takes here too (2.6), its files with it. What is in one not synced is
   * not sent this turn.
   */
  private async newFolders(): Promise<void> {
    const tried = new Set<string>();
    const refused: string[] = [];
    for (let rounds = 0; rounds < NAME_TRIES; rounds++) {
      const fresh = [...this.local.dirs].filter(([key]) => !(key in this.state.dirs) && !this.remoteDirs.has(key) && !tried.has(key)).sort(([a], [b]) => (a < b ? -1 : 1));
      let renamed = false;
      for (const [key, path] of fresh) {
        tried.add(key);
        if (refused.some((dir) => isUnder(key, dir))) continue;
        const access = this.accessOf(path);
        const sent = await this.attempt(path, () => this.sendFreely(path, 'dir', (to) => this.remote.mkdir(to, access)));
        if (!sent) {
          if (this.report.refused.includes(path)) refused.push(key);
          continue;
        }
        this.state.dirs[keyOf(sent.path)] = sent.path;
        await this.dropPending(sent.path);
        if (sent.path !== path) {
          renamed = true;
          break;
        }
      }
      if (!renamed) break;
      await this.walkHere();
    }
    for (const key of [...this.local.files.keys()]) if (refused.some((dir) => isUnder(key, dir))) this.local.files.delete(key);
  }

  /**
   * Sends a new file or folder by its name or, when the space has it for something this person does
   * not see (2.6), by the next free one: "Plan 2.md", which it takes here once it went. Null when no
   * name was free in a few tries: it is not synced this turn.
   */
  private async sendFreely<T>(path: string, kind: 'file' | 'dir', send: (to: string) => Promise<T>): Promise<{ path: string; result: T } | null> {
    // A path once seen and seen no longer is not this person's either, for a new item.
    const kept = (error: unknown) => error instanceof RemoteForbidden && error.why !== 'access';
    try {
      return { path, result: await send(path) };
    } catch (error) {
      if (!kept(error)) throw error;
    }
    const [name, ext] = kind === 'dir' ? [basename(path), ''] : splitName(basename(path));
    const there = [...[...this.remoteFiles.values()].map((file) => file.path), ...this.remoteDirs.values()];
    const taken = new Set([...(await this.fs.list(dirname(path))).map((entry) => entry.path), ...there].map((each) => each.toLowerCase()));
    for (let tries = 0; tries < NAME_TRIES; tries++) {
      const to = freePath(dirname(path), name, ext, taken);
      taken.add(to.toLowerCase());
      let result: T;
      try {
        result = await send(to);
      } catch (error) {
        if (kept(error)) continue;
        throw error;
      }
      await this.renameHere(path, to, kind);
      return { path: to, result };
    }
    this.refuse(path);
    return null;
  }

  /**
   * A file or folder sent by another name takes it here: its links, history and waiting
   * restriction follow, and the app is told of it as of a move, so that its tabs follow too.
   */
  private async renameHere(from: string, to: string, kind: 'file' | 'dir'): Promise<void> {
    const files = kind === 'dir' ? [...(await walk(this.fs, from)).files.values()].map((entry) => entry.path) : [from];
    if (kind === 'dir') {
      await moveTree(this.fs, from, to);
      await this.fs.remove(from);
    } else await this.fs.move(from, to);
    await moveHistory(this.fs, from, to).catch(() => undefined);
    await relinkNotes(this.fs, [{ from, to }]).catch(() => undefined);
    await this.movePending(from, to);
    const entry = this.local.files.get(keyOf(from));
    if (kind === 'file' && entry) {
      this.local.files.delete(keyOf(from));
      this.local.files.set(keyOf(to), { ...entry, name: basename(to), path: to });
    }
    if (this.working && keyOf(this.working.path) === keyOf(from)) Object.assign(this.working, { path: to, from, taken: true });
    // A folder is no job of the plan: it is told as one done, so that the turn says why its name changed.
    if (kind === 'dir') {
      this.jobs.push({ path: to, kind: 'up', size: 0, state: 'done', result: 'sent', from, taken: true, folder: true });
      this.tell();
    }
    this.report.renamed.push({ from, to });
    for (const path of files) this.report.followed.push({ from: path, to: to + path.slice(from.length) });
  }

  /** What waits to go restricted; one long given up, or gone already, waits no more. */
  private async readPending(): Promise<void> {
    const now = this.now().getTime();
    const keep = (item: PendingAccess) => {
      const key = keyOf(item.path);
      return !(key in this.state.files) && !(key in this.state.dirs) && !givenUp(item, this.local.files.has(key) || this.local.dirs.has(key), now);
    };
    const items = await readPendingAccess(this.fs);
    this.pending = items.filter(keep);
    if (this.pending.length < items.length) await changePendingAccess(this.fs, (all) => all.filter(keep));
  }

  private accessOf(path: string): string[] | undefined {
    const key = keyOf(path);
    return this.pending.find((item) => keyOf(item.path) === key)?.people;
  }

  /** Gone with its restriction: it waits no more. */
  private async dropPending(path: string): Promise<void> {
    const key = keyOf(path);
    if (!this.pending.some((item) => keyOf(item.path) === key)) return;
    const change = (items: PendingAccess[]) => items.filter((item) => keyOf(item.path) !== key);
    this.pending = change(this.pending);
    await changePendingAccess(this.fs, change);
  }

  /** Renamed here before it went: what waits to restrict it, or what is in it, follows. */
  private async movePending(from: string, to: string): Promise<void> {
    const fromKey = keyOf(from);
    const moved = (path: string) => (keyOf(path) === fromKey || isUnder(keyOf(path), fromKey) ? to + path.slice(from.length) : path);
    if (!this.pending.some((item) => moved(item.path) !== item.path)) return;
    const change = (items: PendingAccess[]) => items.map((item) => ({ ...item, path: moved(item.path) }));
    this.pending = change(this.pending);
    await changePendingAccess(this.fs, change);
  }

  // ---------- one file ----------

  private async download(key: string): Promise<void> {
    const file = this.remoteFiles.get(key)!;
    const path = this.local.files.get(key)?.path ?? file.path;
    const data = this.levelRead?.tag === file.tag && key === keyOf(LEVEL_FILE) ? this.levelRead.data : await this.remote.read(file.path, this.sent);
    if (!(await this.untouched(key, path))) return;
    await this.fs.writeBlob(path, data);
    await this.keep(key, path, file.tag, data);
    this.report.downloaded.push(path);
    this.result = 'brought';
  }

  private async upload(key: string, ifMatch: string | null): Promise<void> {
    const entry = this.local.files.get(key)!;
    const data = await this.fs.readBlob(entry.path);
    // A new file goes with its restriction, if it was made restricted, and by a free name when the space has its own for something this person does not see.
    const access = ifMatch === null ? this.accessOf(entry.path) : undefined;
    await this.attempt(entry.path, async () => {
      const sent =
        ifMatch === null
          ? await this.sendFreely(entry.path, 'file', (to) => this.remote.write(to, data, null, this.sent, access))
          : { path: entry.path, result: await this.remote.write(entry.path, data, ifMatch, this.sent) };
      if (!sent) return;
      await this.keep(keyOf(sent.path), sent.path, sent.result.tag, data, sent.path === entry.path ? entry.modified : undefined);
      await this.dropPending(sent.path);
      this.report.uploaded.push(sent.path);
      this.result = 'sent';
    });
  }

  /** Changed on both sides: the same content is only linked; otherwise it is merged by its kind. */
  private async both(key: string): Promise<void> {
    const entry = this.local.files.get(key)!;
    const file = this.remoteFiles.get(key)!;
    const mine = await this.fs.readBlob(entry.path);
    if (file.hash !== undefined && this.remote.hashOf && (await this.remote.hashOf(mine)) === file.hash) {
      await this.keep(key, entry.path, file.tag, mine, entry.modified);
      return;
    }
    // No record of this device's turns, and what is here the file there once was: an old copy, not a change.
    if (!this.state.files[key] && (await this.remote.had?.(file.path, mine))) return this.download(key);
    const theirs = await this.remote.read(file.path, this.sent);
    if ((await sha256(theirs)) === (await sha256(mine))) {
      await this.keep(key, entry.path, file.tag, mine, entry.modified);
      return;
    }
    const kind = mergeKindOf(entry.path);
    if (!kind) {
      // Not mergeable: the other side's keeps the name, this one goes beside it.
      if (!(await this.untouched(key, entry.path))) return;
      if (await this.conflictCopy(entry.path, mine)) {
        await this.fs.writeBlob(entry.path, theirs);
        await this.keep(key, entry.path, file.tag, theirs);
        this.report.downloaded.push(entry.path);
        this.result = 'brought';
      }
      return;
    }
    const record = this.state.files[key];
    const base = (record && (await readBase(this.fs, record.path))) ?? '';
    const [localText, remoteText] = [await mine.text(), await theirs.text()];
    const merged = mergeFile(kind, base, localText, remoteText);
    if (merged.text === remoteText) {
      if (!(await this.untouched(key, entry.path))) return;
      await this.fs.writeBlob(entry.path, theirs);
      await this.keep(key, entry.path, file.tag, theirs);
      this.report.merged.push(entry.path);
      this.result = 'merged';
      return;
    }
    // Up first: if the other side changed again meanwhile nothing is written here, and two
    // devices settling the same conflict at once cannot both make a copy.
    const result = new Blob([merged.text]);
    if (merged.text !== localText && !(await this.untouched(key, entry.path))) return;
    await this.attempt(entry.path, async () => {
      const sent = await this.remote.write(file.path, result, file.tag);
      // The other side's lines that clashed go beside the file whatever happens here next.
      if (!merged.clean) await this.conflictCopy(entry.path, theirs);
      if (merged.text !== localText) {
        // Saved here while the merge went up: the next turn merges that saving with what went up.
        if (!(await this.untouched(key, entry.path))) return;
        await this.fs.writeBlob(entry.path, result);
      }
      await this.keep(key, entry.path, sent.tag, result, merged.text === localText ? entry.modified : undefined);
      this.report.merged.push(entry.path);
      this.result = 'merged';
    });
  }

  /**
   * Another version of a file, put beside it and sent up: `Plan (conflict, Kaan's laptop,
   * 2026-10-07 1432).md`. A copy with the same content already there is enough.
   */
  private async conflictCopy(path: string, data: Blob): Promise<boolean> {
    const dir = dirname(path);
    const [name] = splitName(basename(path));
    const hash = await sha256(data);
    const siblings = await this.fs.list(dir);
    for (const sibling of siblings) {
      if (sibling.kind !== 'file' || !sibling.name.startsWith(`${name} (conflict`) || sibling.size !== data.size) continue;
      if ((await sha256(await this.fs.readBlob(sibling.path))) === hash) return true;
    }
    const taken = new Set(siblings.map((s) => s.path.toLowerCase()));
    const copy = conflictPath(path, this.device.name, this.now(), taken);
    let sent = false;
    await this.attempt(copy, async () => {
      const file = await this.remote.write(copy, data, null);
      await this.fs.writeBlob(copy, data);
      await this.keep(keyOf(copy), copy, file.tag, data);
      this.report.conflicts.push(copy);
      this.did(copy, 'copy', 'copy', data.size);
      sent = true;
    });
    return sent;
  }

  // ---------- files away ----------

  /** Whether a file that is not here stays on the other side: an attached file over the limit. */
  private leaves(path: string, size: number): boolean {
    return this.leaveOver !== undefined && size > this.leaveOver && mayStayAway(path);
  }

  /** Left on the other side: known by its tag and size there, not brought here. */
  private async leave(key: string): Promise<void> {
    const file = this.remoteFiles.get(key)!;
    this.state.files[key] = {
      path: file.path,
      tag: file.tag,
      size: file.size,
      hash: '',
      away: true,
      ...(file.hash !== undefined && { remoteHash: file.hash }),
      ...(file.width && file.height && { width: file.width, height: file.height }),
    };
    for (let dir = dirname(file.path); dir; dir = dirname(dir)) this.state.dirs[keyOf(dir)] ??= dir;
    this.report.left.push(file.path);
    await this.saveNowAndThen();
  }

  /** Brings a file away here, as it is on the other side. */
  private async bring(key: string): Promise<void> {
    const record = this.state.files[key]!;
    const data = await this.remote.read(record.path, this.sent);
    if (!(await this.untouched(key, record.path))) return;
    await this.fs.writeBlob(record.path, data);
    await this.keep(key, record.path, record.tag, data);
    this.report.downloaded.push(record.path);
    this.result = 'brought';
  }

  /**
   * A file came here where one is away, otherwise than by syncing it. With the same content as
   * the other side's it is that file, now here; otherwise it goes beside it as another version,
   * and the one away stays away.
   */
  private async adopt(key: string): Promise<void> {
    const entry = this.local.files.get(key)!;
    const record = this.state.files[key]!;
    const data = await this.fs.readBlob(entry.path);
    if (record.remoteHash !== undefined && this.remote.hashOf && (await this.remote.hashOf(data)) === record.remoteHash) {
      await this.keep(key, entry.path, record.tag, data, entry.modified);
      return;
    }
    if (!(await this.untouched(key, entry.path))) return;
    if (await this.conflictCopy(entry.path, data)) await this.fs.remove(entry.path);
  }

  /**
   * Does what was asked of files away: moves them (to the trash, and back) and deletes them on
   * the other side. One that came here meanwhile, or is gone, needs nothing; one the other side
   * refuses (changed there) waits for a turn whose listing has it as it is.
   */
  private async awayOps(): Promise<void> {
    const ops = await readAwayOps(this.fs);
    if (ops.length === 0) return;
    const done = new Set<string>();
    for (const op of ops) {
      const key = keyOf(op.kind === 'move' ? op.from : op.path);
      const record = this.state.files[key];
      if (!record?.away) {
        done.add(op.id);
        continue;
      }
      try {
        if (op.kind === 'move') {
          const moved = await this.remote.move(record.path, op.to, record.tag);
          await this.refile(key, keyOf(op.to), { ...record, path: op.to, tag: moved.tag });
          for (let dir = dirname(op.to); dir; dir = dirname(dir)) this.state.dirs[keyOf(dir)] ??= dir;
          this.report.moved.push(op.to);
        } else {
          await this.remote.remove(record.path, record.tag);
          this.report.removedThere.push(record.path);
          await this.drop(key);
        }
        done.add(op.id);
      } catch (error) {
        if (!(error instanceof RemoteConflict)) throw error;
        this.refusedAway.push(key);
      }
    }
    await finishAwayOps(this.fs, done);
  }

  /**
   * Gone on the other side. What is in the trash already is removed: a file of the trash itself,
   * or one whose content came into the trash, as the app moved it there and the trash came over.
   * Anything else goes to this device's trash, as everything sync deletes does, and stays there:
   * found here alone, it is not sent up. Nothing is deleted for good that is nowhere else, though
   * a device back after a long time may so find in its trash what was deleted meanwhile.
   */
  private async removeHere(key: string): Promise<void> {
    const entry = this.local.files.get(key)!;
    const record = this.state.files[key]!;
    if (!(await this.untouched(key, entry.path))) return;
    if (isUnder(key, TRASH) || (await this.inTrash(record))) await this.fs.remove(entry.path);
    else await trashItem(this.fs, entry.path, this.now(), { here: true });
    this.report.removedHere.push(entry.path);
    this.result = 'trashed';
    await this.drop(key);
  }

  /** An old copy of a file deleted elsewhere, found here alone: to this device's trash, never sent up. */
  private async keepHere(key: string): Promise<void> {
    const entry = this.local.files.get(key)!;
    if (!(await this.untouched(key, entry.path))) return;
    await trashItem(this.fs, entry.path, this.now(), { here: true });
    this.report.removedHere.push(entry.path);
    this.result = 'trashed';
  }

  private trashed: Map<string, Entry> | null = null;

  /** Whether the trash holds a file with this content. */
  private async inTrash(record: FileRecord): Promise<boolean> {
    this.trashed ??= (await walk(this.fs, TRASH)).files;
    for (const entry of this.trashed.values()) {
      if (entry.size !== record.size) continue;
      if ((await sha256(await this.fs.readBlob(entry.path))) === record.hash) return true;
    }
    // Its copy in the trash left on the other side, over this device's limit, as the provider's digest tells it.
    const away = Object.values(this.state.files).filter((r) => r.away && r.remoteHash !== undefined && r.size === record.size && isUnder(keyOf(r.path), TRASH));
    if (away.length === 0 || !this.remote.hashOf) return false;
    const digest = await this.remote.hashOf(await this.fs.readBlob(record.path));
    return away.some((r) => r.remoteHash === digest);
  }

  private async removeThere(key: string): Promise<void> {
    const record = this.state.files[key]!;
    await this.attempt(record.path, async () => {
      await this.remote.remove(record.path, record.tag);
      this.report.removedThere.push(record.path);
      this.result = 'removedThere';
      await this.drop(key);
    });
  }

  // ---------- folders ----------

  /**
   * Empty folders are synced too. A folder goes on the other side only when nothing synced is
   * left in it; one that still holds something stays, or comes back. An empty folder in it that
   * went on the other side too holds nothing: on a disk the folders stay when their files go,
   * and they go with it rather than bringing it back there. One deleted here while the turn ran
   * is still known by what was in it: it is kept until a later turn takes that away there, and
   * then goes there too, rather than staying there empty and coming back.
   */
  private async folders(): Promise<void> {
    const now = await walk(this.fs);
    const goes = (dir: string) => this.removed.has(dir) && this.state.dirs[dir] !== undefined;
    const holds = (dir: string) =>
      [...Object.keys(this.state.files), ...now.files.keys()].some((k) => isUnder(k, dir)) || [...now.dirs.keys()].some((k) => isUnder(k, dir) && !goes(k));
    const keys = new Set([...now.dirs.keys(), ...this.remoteDirs.keys(), ...Object.keys(this.state.dirs)]);
    for (const key of [...keys].sort()) {
      const here = now.dirs.get(key);
      const known = this.state.dirs[key];
      const there = this.remoteDirs.has(key) || (known !== undefined && !this.removed.has(key));
      if (here && there) this.state.dirs[key] = here;
      else if (here && known === undefined) {
        await this.remote.mkdir(here);
        this.state.dirs[key] = here;
      } else if (here && this.removed.has(key)) {
        if (holds(key)) {
          await this.remote.mkdir(here);
          this.state.dirs[key] = here;
        } else {
          await this.fs.remove(here);
          delete this.state.dirs[key];
          this.report.folders.push(here);
        }
      } else if (!here && there && known === undefined) {
        const path = this.remoteDirs.get(key)!;
        await this.fs.mkdir(path);
        this.state.dirs[key] = path;
        this.report.folders.push(path);
      } else if (!here && known !== undefined) {
        if (holds(key)) continue;
        // Only while nothing is in it there: a file another device put in it since stays, and
        // comes here with the next turn, the folder with it.
        if (there) await this.remote.removeDir(known).catch(() => undefined);
        delete this.state.dirs[key];
      }
    }
  }

  /**
   * A turn that went through raises the space's level to this version's: a version below it does
   * nothing there from then on. It is written there first, while the file is as this device last
   * saw it, so that two devices raising it at once cannot both write; the one refused finds it
   * raised the next turn. A level is never lowered.
   */
  private async raiseLevel(): Promise<void> {
    if (this.levelThere >= SYNC_LEVEL) return;
    const key = keyOf(LEVEL_FILE);
    const data = new Blob([serializeLevel(SYNC_LEVEL)]);
    await this.attempt(LEVEL_FILE, async () => {
      const sent = await this.remote.write(LEVEL_FILE, data, this.state.files[key]?.tag ?? null);
      await this.fs.writeBlob(LEVEL_FILE, data);
      await this.keep(key, LEVEL_FILE, sent.tag, data);
    });
  }

  // ---------- the state ----------

  /**
   * The file at `path` as synced: its tag on the other side, its size, time and digest here, and
   * its text if it merges. A file just written here has no time yet: the next turn reads it once
   * and keeps its time then, rather than this turn listing its folder after every file.
   */
  private async keep(key: string, path: string, tag: string, data: Blob, modified?: number): Promise<void> {
    const written = modified ?? (this.fs.stat ? (await this.fs.stat(path))?.modified : undefined);
    this.state.files[key] = { path, tag, size: data.size, ...(written !== undefined && { modified: written }), hash: await sha256(data) };
    if (mergeKindOf(path)) await writeBase(this.fs, path, await data.text());
    for (let dir = dirname(path); dir; dir = dirname(dir)) this.state.dirs[keyOf(dir)] ??= dir;
    await this.saveNowAndThen();
  }

  /** A record that moved to another key, its base text with it. */
  private async refile(from: string, to: string, record: FileRecord): Promise<void> {
    const old = this.state.files[from];
    delete this.state.files[from];
    this.state.files[to] = record;
    if (old && old.path !== record.path) await moveBase(this.fs, old.path, record.path);
    await this.saveNowAndThen();
  }

  private async drop(key: string): Promise<void> {
    const record = this.state.files[key];
    if (!record) return;
    delete this.state.files[key];
    await dropBase(this.fs, record.path);
    await this.saveNowAndThen();
  }

  /**
   * Whether the file at `path` is still as the turn found it (or still not there). One the user
   * saved meanwhile is not written over: it is left for the next turn, which tells it anew.
   */
  private async untouched(key: string, path: string): Promise<boolean> {
    const was = this.local.files.get(key);
    let now: Entry | null;
    if (this.fs.stat) now = await this.fs.stat(path);
    else now = await this.fs.readBlob(path).then((data) => ({ name: basename(path), path, kind: 'file' as const, size: data.size }), () => null);
    let same: boolean;
    if (!was || !now) same = !was && !now;
    else if (now.size !== was.size) same = false;
    else if (now.modified !== undefined && was.modified !== undefined) same = now.modified === was.modified;
    else same = (await sha256(await this.fs.readBlob(path))) === (await this.hashOf(key));
    if (!same) this.skip(path, 'here');
    return same;
  }

  /**
   * Runs a write to the other side, and gives what it gave. One it refuses because the file changed
   * there is left for the next turn; so is one at a path this person no longer sees, which the next
   * listing takes away (design/permissions.md 5.2), and one it keeps from them otherwise is not synced.
   */
  private async attempt<T>(path: string, write: () => Promise<T>): Promise<T | undefined> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof RemoteForbidden) {
        if (error.why !== 'no-access') this.refuse(path);
        else {
          // The cursor stays, and the listing from it says the path is hidden.
          this.report.skipped.push(path);
          this.skipReasons.set(keyOf(path), 'there');
        }
        return undefined;
      }
      if (!(error instanceof RemoteConflict)) throw error;
      this.skip(path, 'there');
      return undefined;
    }
  }

  /** Not synced this turn, as the other side keeps it from this person; the next turn asks again. */
  private refuse(path: string): void {
    this.report.refused.push(path);
    if (!this.working) this.jobs.push({ path, kind: 'name', size: 0, state: 'refused' });
  }

  private async saveNowAndThen(): Promise<void> {
    if (Date.now() - this.savedAt < this.saveEveryMs) return;
    this.savedAt = Date.now();
    await saveSyncState(this.fs, this.state);
  }
}

/** One turn of syncing the space in `fs` with `remote`. Two turns of one space must not run at once. */
export async function syncOnce(fs: VaultFs, remote: RemoteStore, device: SyncDevice, options: SyncOptions = {}): Promise<SyncReport> {
  const state = await loadSyncState(fs, device.id);
  const turn = new Turn(fs, remote, device, state, options.now ?? (() => new Date()), options.saveEveryMs ?? 2000, options.onProgress, options.leaveOver, options.movedSince);
  await turn.run();
  return turn.report;
}

/**
 * Brings here a file left on the other side, told how many of its bytes came so far. Returns
 * false when it is not away (here already, or gone). Not while a turn of the same space runs:
 * both write the sync state.
 */
export async function fetchAway(fs: VaultFs, remote: RemoteStore, device: SyncDevice, path: string, onBytes?: (done: number) => void): Promise<boolean> {
  const state = await loadSyncState(fs, device.id);
  const key = keyOf(path);
  const record = state.files[key];
  if (!record?.away) return false;
  const data = await remote.read(record.path, onBytes);
  await fs.writeBlob(record.path, data);
  const written = fs.stat ? await fs.stat(record.path) : null;
  state.files[key] = { path: record.path, tag: record.tag, size: data.size, ...(written?.modified !== undefined && { modified: written.modified }), hash: await sha256(data) };
  await saveSyncState(fs, state);
  return true;
}
