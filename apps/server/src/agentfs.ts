import { readFileSync, rmSync } from 'node:fs';
import { basename, type Entry, mergeFile, mergeKindOf, type PartsOptions, pathKey, type VaultFs } from '@scrawlnotes/core';
import type { Blobs } from './blobs';
import { type Actor, Conflict, type SpaceFiles } from './files';

// A space's files on the server as the agent's tools read and write them: the VaultFs the core
// works on, over the same SpaceFiles store the sync engine fills. Every write is a write of the
// store, with the actor, so it is versioned, numbered and told to the live channel like any
// other. See design/agent.md, 7.1.

/** The version of each file a request's tools read, by space and path: what their write changed. */
export type Reads = Map<string, string>;

export class ServerFs implements VaultFs {
  constructor(
    private readonly files: SpaceFiles,
    private readonly blobs: Blobs,
    private readonly space: string,
    private readonly by: Actor,
    private readonly maxBytes: number,
    // Shared by the request's ServerFs: a tool may read through one and write through another.
    private readonly reads: Reads = new Map(),
  ) {}

  async list(dir: string): Promise<Entry[]> {
    return this.files.listDir(this.space, dir).map((e) => ({
      name: basename(e.path),
      path: e.path,
      kind: e.kind,
      ...(e.kind === 'file' && { size: e.size, modified: e.at }),
    }));
  }

  async stat(path: string): Promise<Entry | null> {
    const entry = this.files.at(this.space, path);
    if (!entry) return null;
    return { name: basename(entry.path), path: entry.path, kind: entry.kind, ...(entry.kind === 'file' && { size: entry.size }) };
  }

  async readText(path: string): Promise<string> {
    return this.bytesOf(path).toString('utf8');
  }

  async writeText(path: string, text: string): Promise<void> {
    await this.put(path, new Blob([text]));
  }

  async readBlob(path: string): Promise<Blob> {
    return new Blob([Uint8Array.from(this.bytesOf(path))]);
  }

  async writeBlob(path: string, data: Blob): Promise<void> {
    await this.put(path, data);
  }

  async writeBlobInParts(path: string, data: Blob, options: PartsOptions = {}): Promise<void> {
    options.signal?.throwIfAborted();
    await this.put(path, data);
    options.onProgress?.(data.size);
  }

  async move(from: string, to: string): Promise<void> {
    const file = this.files.file(this.space, from);
    if (!file) throw new Error(`No file at ${from}`);
    this.files.move(this.space, from, to, file.hash, this.by);
  }

  async remove(path: string): Promise<void> {
    const entry = this.files.at(this.space, path);
    if (!entry) return;
    this.files.remove(this.space, path, entry.kind === 'file' ? entry.hash : null, this.by);
  }

  async mkdir(path: string): Promise<void> {
    if (path) this.files.mkdir(this.space, path, this.by);
  }

  private bytesOf(path: string): Buffer {
    const file = this.files.file(this.space, path);
    if (!file) throw new Error(`No file at ${path}`);
    this.reads.set(this.keyOf(path), file.hash);
    return readFileSync(this.blobs.pathOf(file.hash));
  }

  private keyOf(path: string): string {
    return `${this.space}\u0000${pathKey(path)}`;
  }

  /**
   * Writes a file the tools read, changed and now write whole, over the version they read. When
   * the app wrote it in between, the two are merged as sync merges a file changed on two devices
   * (design/agent-tickets.md 6.4): a board or a list keeps both changes, a note both where they
   * are on different lines. What cannot be merged, an attachment or the same words of a note
   * changed on both, is the tools' write, the later of two whole writes.
   */
  private async put(path: string, data: Blob): Promise<void> {
    const key = this.keyOf(path);
    const read = this.reads.get(key) ?? this.files.file(this.space, path)?.hash ?? null;
    let ifMatch = read;
    let out = data;
    for (let attempt = 0; ; attempt++) {
      const taken = await this.blobs.take(out.stream(), this.maxBytes);
      try {
        this.files.write(this.space, path, taken, ifMatch, this.by);
        this.reads.set(key, taken.hash);
        return;
      } catch (error) {
        if (!(error instanceof Conflict) || attempt > 2) throw error;
      } finally {
        rmSync(taken.temp, { force: true });
      }
      const now = this.files.file(this.space, path) ?? null;
      ifMatch = now?.hash ?? null;
      out = await this.merged(path, read, data, now?.hash ?? null);
    }
  }

  /** The tools' write merged with what is there now, from the version they read. */
  private async merged(path: string, read: string | null, mine: Blob, now: string | null): Promise<Blob> {
    const kind = mergeKindOf(path);
    if (!kind || !read || !now) return mine;
    let base: string;
    try {
      base = readFileSync(this.blobs.pathOf(read), 'utf8');
    } catch {
      return mine;
    }
    const merged = mergeFile(kind, base, await mine.text(), readFileSync(this.blobs.pathOf(now), 'utf8'));
    return merged.clean ? new Blob([merged.text]) : mine;
  }
}
