import { type PastCall, ServerError } from '@scrawlnotes/core';
import { useEffect, useSyncExternalStore } from 'react';
import { store as chats, useChat } from '../chatStore';

// The calls and meetings that are over (design/calls.md 18): each server's, the latest first, a
// page at a time. Read as a view showing them opens and again as one of them ends; kept in memory only.

/** A call that is over, with the server it was on. */
export interface Past extends PastCall {
  url: string;
}

interface List {
  calls: PastCall[];
  /** Whether the server has older ones. */
  more: boolean;
}

interface Snapshot {
  lists: Readonly<Record<string, List>>;
  /** The servers that did not answer the last time. */
  failed: readonly string[];
}

let snapshot: Snapshot = { lists: {}, failed: [] };
let watching = 0;
const listeners = new Set<() => void>();
const read = () => snapshot;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The latest page over what is here: older ones stay only with nothing missing between. */
export function withLatest(had: List | undefined, page: List): List {
  const last = page.calls.at(-1);
  if (!had || !last || !page.more || !had.calls.some((each) => each.call.id === last.call.id)) return page;
  return { calls: [...page.calls, ...had.calls.filter((each) => each.call.startedAt < last.call.startedAt)], more: had.more };
}

async function load(url: string, older = false) {
  const client = chats.server(url)?.client;
  if (!client) return;
  const had = snapshot.lists[url];
  const before = older ? had?.calls.at(-1)?.call.startedAt : undefined;
  let failed = snapshot.failed.filter((each) => each !== url);
  let lists = snapshot.lists;
  try {
    const page = await client.pastCalls(before);
    const now = snapshot.lists[url];
    // Another page came meanwhile: this one no longer follows it.
    if (older && now?.calls.at(-1)?.call.startedAt !== before) return;
    lists = { ...snapshot.lists, [url]: older && now ? { calls: [...now.calls, ...page.calls], more: page.more } : withLatest(now, page) };
  } catch (error) {
    // A server from before the list has none to give; one out of reach is said.
    if (!(error instanceof ServerError && error.status === 404)) failed = [...failed, url];
  }
  snapshot = { lists, failed };
  for (const listener of listeners) listener();
}

/** A call ended on a server, or a meeting was renamed or deleted: a view showing them has it at once. */
export const historyChanged = (url: string) => {
  if (watching > 0) void load(url);
};

/** Every server's calls that are over, the latest first; whether there are more; and whether one could not be read. */
export function useCallHistory(): { calls: Past[]; more: boolean; failed: boolean; older: () => void } {
  const { servers } = useChat();
  const { lists, failed } = useSyncExternalStore(subscribe, read);
  const urls = servers.filter((server) => server.calls && server.ready).map((server) => server.url);
  useEffect(() => {
    watching++;
    return () => void watching--;
  }, []);
  useEffect(() => {
    for (const url of urls) void load(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls.join(' ')]);
  const known = urls.flatMap((url) => (lists[url] ? [{ url, ...lists[url] }] : []));
  // With a page left on one server, another's calls older than it wait, so that none comes in between later.
  const edge = Math.max(0, ...known.filter((list) => list.more).map((list) => list.calls.at(-1)?.call.startedAt ?? 0));
  const calls = known
    .flatMap((list) => list.calls.map((each) => ({ ...each, url: list.url })))
    .filter((each) => each.call.startedAt >= edge)
    .sort((a, b) => b.call.startedAt - a.call.startedAt);
  const more = known.filter((list) => list.more);
  return { calls, more: more.length > 0, failed: urls.some((url) => failed.includes(url)), older: () => more.forEach((list) => (list.calls.at(-1)?.call.startedAt ?? 0) >= edge && void load(list.url, true)) };
}
