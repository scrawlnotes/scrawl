import { localPath, pathKey, type ServerAccountInfo, type ServerMember, type ServerRestriction, spaceOf } from '@scrawlnotes/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { noteRole, serverAccount } from './servers';
import type { SpaceView } from './session';

// Who sees what in the shared spaces on a server (design/permissions.md 3): the restrictions this
// person sees, by space, for the lock beside a restricted item's name and for Access…. They are
// asked when a space opens, when the server says a list changed, after a turn of sync that changed
// the space, and after Access… saves. A space whose server does not restrict has none listed.

/** Where a space is on its server; null for a space elsewhere. */
export function serverPlaceOf(space: Pick<SpaceView, 'source'> | null | undefined): { url: string; space: string } | null {
  const place = space?.source?.provider === 'server' ? space.source.place : null;
  return place?.url && place.space ? { url: place.url, space: place.space } : null;
}

/** By the app's space id: what is restricted there, as this person sees it. */
export type AccessLists = Readonly<Record<string, readonly ServerRestriction[]>>;

let lists: AccessLists = {};
/** The app's space id of each space on a server, by its address and its id there. */
const ids = new Map<string, string>();
/** Where each space on a server is, and its name, by the app's space id: for Create, which has only a folder. */
const places = new Map<string, { place: { url: string; space: string }; name: string }>();
const listeners = new Set<() => void>();
const placeKey = (url: string, space: string) => `${url} ${space}`;

/** Asks the server again what is restricted in a space; one out of reach, or from before permissions, leaves it as it was. */
export async function loadAccess(space: Pick<SpaceView, 'id' | 'source'>) {
  const place = serverPlaceOf(space);
  if (!place) return;
  ids.set(placeKey(place.url, place.space), space.id);
  try {
    const list = await serverAccount(place.url).restrictions(place.space);
    lists = { ...lists, [space.id]: list };
    for (const listener of listeners) listener();
  } catch {
    // Asked again with the next change.
  }
}

/** The spaces open now: one on a server not asked yet is asked. */
export function followAccess(spaces: readonly Pick<SpaceView, 'id' | 'source' | 'name'>[]) {
  for (const space of spaces) {
    const place = serverPlaceOf(space);
    if (place) places.set(space.id, { place, name: space.name });
    if (place && !(space.id in lists)) void loadAccess(space);
  }
}

/** Where the space of a path is on its server, and its name, when Access… is offered there. */
export const accessSpaceOf = (all: AccessLists, path: string) => {
  const space = spaceOf(path);
  return space !== null && all[space] !== undefined ? places.get(space) : undefined;
};

/** The server said a list changed in one of its spaces. */
export function heardAccess(url: string, space: string) {
  const id = ids.get(placeKey(url, space));
  if (id) void loadAccess({ id, source: { provider: 'server', account: '', place: { url, space } } });
}

export const useAccessLists = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => lists,
  );

/** Whether Access… is offered for what is in a space: a shared space on a server that restricts. */
export const accessIn = (all: AccessLists, path: string) => {
  const space = spaceOf(path);
  return space !== null && all[space] !== undefined;
};

/** The restriction on this very file or folder, by its path in the app. */
export function restrictionOf(all: AccessLists, path: string): ServerRestriction | undefined {
  const space = spaceOf(path);
  const key = pathKey(localPath(path));
  return space ? all[space]?.find((each) => pathKey(each.path) === key) : undefined;
}

/** Whether something is restricted or inside what is: for a list that shows it apart from its folder, as Files and Search do. */
export function isUnderRestriction(all: AccessLists, path: string): boolean {
  const space = spaceOf(path);
  const key = pathKey(localPath(path));
  return space !== null && (all[space]?.some((each) => key === pathKey(each.path) || key.startsWith(`${pathKey(each.path)}/`)) ?? false);
}

/** Who is in a space and who this person is on its server, for Access…: undefined while asked. */
export interface AccessPeople {
  members: ServerMember[];
  me: string;
  role: ServerAccountInfo['role'];
}

const people = new Map<string, AccessPeople>();

/** A space's people on its server, kept from the last time they were asked and asked again. */
export function useAccessPeople(place: { url: string; space: string } | null): { people: AccessPeople | undefined; failed: unknown } {
  const key = place ? placeKey(place.url, place.space) : '';
  const [shown, setShown] = useState(() => people.get(key));
  const [failed, setFailed] = useState<unknown>(null);
  useEffect(() => {
    if (!place) return;
    let live = true;
    setShown(people.get(key));
    const account = serverAccount(place.url);
    Promise.all([account.members(place.space), account.me()]).then(
      ([members, me]) => {
        noteRole(place.url, me.role);
        const found = { members, me: me.id, role: me.role };
        people.set(key, found);
        if (live) setShown(found);
      },
      (error: unknown) => live && setFailed(error),
    );
    return () => {
      live = false;
    };
    // The place is read by its key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { people: shown, failed };
}
