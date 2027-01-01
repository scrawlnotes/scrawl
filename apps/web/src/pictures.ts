import { isAgentId, MY_PICTURE, pictureFile } from '@scrawlnotes/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { type ChatSnapshot, store } from './chatStore';
import { serverAccount } from './servers';
import type { Session } from './session';

// People's pictures, as each sets one in Settings › Profile (design/chat.md, Profile picture). A
// face shows its person's picture where the app has one, else the person's initial. A picture is
// found, by the person's id and its version, in the person's own Profile, on a server they are on
// (their account's), or among a space's people (its file beside them), and read once.

/** The side of a picture, in pixels: a square, made from the middle of the image picked. */
const SIDE = 256;

let session: Session | null = null;

/** The session pictures are read from: the person's own, and the spaces'. */
export function pictureSession(made: Session) {
  session = made;
}

/** The part of an image that becomes a picture: a square, in the image's own pixels, as Move and Scale leaves it. */
export interface PictureCut {
  x: number;
  y: number;
  side: number;
}

/** Sets the person's picture from the part of an image they picked, or takes it away with null. */
export async function setMyPicture(image: Blob | null, cut?: PictureCut) {
  await session?.setPicture(image ? await squarePicture(image, cut) : null);
}

/** Where someone's picture is read from: what it is known by, its version with it, and how it is read. */
interface Source {
  key: string;
  read: () => Promise<Blob>;
}

/** Maximum cached avatar object URLs before oldest entries are evicted and revoked. */
const MAX_PICTURES = 200;

/** The pictures read, by key: an address to show them at. */
const read = new Map<string, Promise<string>>();
/** Reference count of avatar object URLs currently mounted on screen; pinned entries are never revoked. */
const pinned = new Map<string, number>();

const trimPictures = (keep?: string) => {
  if (read.size <= MAX_PICTURES) return;
  for (const key of [...read.keys()]) {
    if (read.size <= MAX_PICTURES) break;
    if (key === keep || (pinned.get(key) ?? 0) > 0) continue;
    const evicted = read.get(key);
    read.delete(key);
    void evicted?.then((href) => URL.revokeObjectURL(href)).catch(() => undefined);
  }
};

const load = (source: Source) => {
  let url = read.get(source.key);
  if (url) {
    // Refresh LRU order.
    read.delete(source.key);
    read.set(source.key, url);
    return url;
  }
  url = source.read().then((blob) => URL.createObjectURL(blob));
  // One that could not be read is tried again the next time it is asked for.
  url.catch(() => read.delete(source.key));
  read.set(source.key, url);
  trimPictures(source.key);
  return url;
};

/** Who has a picture, by id, as the chat and the spaces say now: made again when either changes. */
let index: { chat: ChatSnapshot; spaces: unknown; me: unknown; sources: Map<string, Source> } | null = null;

function sourcesNow(): Map<string, Source> {
  const chat = store.read();
  const snapshot = session?.getSnapshot();
  if (index && index.chat === chat && index.spaces === snapshot?.spaces && index.me === snapshot?.me) return index.sources;
  const prev = index?.sources;
  const sources = new Map<string, Source>();
  const put = (id: string, key: string, readFn: () => Promise<Blob>) => {
    // Preserve Source object identity when key is unchanged so useSyncExternalStore skips avatar re-renders.
    const kept = prev?.get(id);
    sources.set(id, kept && kept.key === key ? kept : { key, read: readFn });
  };
  // Spaces first, servers over them, the person's own over all: what is nearer is newer.
  for (const space of snapshot?.spaces ?? []) {
    for (const person of space.people) {
      if (person.picture && !isAgentId(person.id)) put(person.id, `${space.id} ${person.id} ${person.picture}`, () => session!.readSpaceFile(space.id, pictureFile(person.id)));
    }
  }
  for (const server of chat.servers) {
    for (const each of server.chats) {
      for (const person of each.members) {
        if (person.picture) put(person.id, `${server.url} ${person.id} ${person.picture}`, () => serverAccount(server.url).picture(person.id, person.picture));
      }
    }
  }
  const me = snapshot?.me;
  if (me?.picture) put(me.id, `me ${me.picture}`, () => session!.readPersonalFile(MY_PICTURE));
  index = { chat, spaces: snapshot?.spaces, me: snapshot?.me, sources };
  return sources;
}

/** Someone's picture itself, as the iPhone app's own call screen takes it: base64, or null without one. */
export async function pictureData(id: string): Promise<string | null> {
  const source = sourcesNow().get(id);
  if (!source) return null;
  const bytes = new Uint8Array(await (await source.read()).arrayBuffer());
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

const subscribe = (listener: () => void) => {
  const fromChat = store.subscribe(listener);
  const fromSession = session?.subscribe(listener);
  return () => {
    fromChat();
    fromSession?.();
  };
};

/** The address of someone's picture to show, once it is read; null without one, and until then. */
export function usePicture(id: string | undefined): string | null {
  return useRead(useSyncExternalStore(subscribe, () => (id ? (sourcesNow().get(id) ?? null) : null)));
}

/** The same for the logo of an app that posts in rooms (design/chat.md 36), on its server. */
export function useAppLogo(url: string, id: string): string | null {
  return useRead({ key: `app ${url} ${id}`, read: () => serverAccount(url).connectionPicture(id) });
}

function useRead(source: Source | null): string | null {
  const [shown, setShown] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!source) return;
    let live = true;
    const key = source.key;
    pinned.set(key, (pinned.get(key) ?? 0) + 1);
    load(source)
      .then((url) => live && setShown({ key, url }))
      .catch(() => undefined);
    return () => {
      live = false;
      const next = (pinned.get(key) ?? 1) - 1;
      if (next <= 0) pinned.delete(key);
      else pinned.set(key, next);
      trimPictures();
    };
  }, [source?.key]);
  return source && shown?.key === source.key ? shown.url : null;
}

/**
 * A picture made from an image picked: the part cut from it, a square from its middle without one,
 * 256 pixels a side, as a JPEG, which every browser writes; what has no colour of its own is white.
 */
export async function squarePicture(image: Blob, cut?: PictureCut): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  const side = cut?.side ?? Math.min(bitmap.width, bitmap.height);
  const x = cut?.x ?? (bitmap.width - side) / 2;
  const y = cut?.y ?? (bitmap.height - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const draw = canvas.getContext('2d');
  if (!draw) throw new Error('No canvas');
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, SIDE, SIDE);
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(bitmap, x, y, side, side, 0, 0, SIDE, SIDE);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/jpeg', 0.86));
}
