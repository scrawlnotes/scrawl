import { foldersNest, inOneDrive, localPath, NfcFs, readSpaceEntries, type SpaceEntry, spaceOf, type VaultFs } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { convertFileSrc } from '@tauri-apps/api/core';
import { openBrowserVault, openBrowserVaultAt, removeBrowserVaultAt } from './opfsFs';
import { TauriFs } from './tauriFs';

/** True inside an app of Scrawl's own, on a computer or an iPhone: notes are files in a folder on disk, keys are in the system's store. */
export const isTauri = '__TAURI_INTERNALS__' in window;
/** True inside the iOS app (design/mobile.md). An iPad's web view says it is a Mac; no Mac has a touch screen. */
export const isIosApp = isTauri && (/iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** Whether Scrawl is on screen and in front. The iPhone app's page says it has no focus until it is touched, and has only the one window. */
export const inFront = () => document.visibilityState === 'visible' && (isIosApp || document.hasFocus());
/** True inside the desktop app: the tray, updates of its own, folders the person chooses. */
export const isDesktop = isTauri && !isIosApp;

interface Settings {
  vault: string | null;
  /** The spaces beside the personal one, as `readSpaceEntries` reads them. */
  spaces: SpaceEntry[];
}

// Desktop settings live in a file the shell owns, so they survive whatever the web view does
// with its own storage.
async function invoke<T>(command: string, args?: Record<string, unknown> | Uint8Array, options?: { headers: Record<string, string> }): Promise<T> {
  return (await import('@tauri-apps/api/core')).invoke<T>(command, args, options);
}

let folder: string | null = null;
let defaultFolder: string | null = null;
let settings: Settings = { vault: null, spaces: [] };

/** Desktop: each folder's files as the app reads them, every name in NFC (design/unicode-names.md 3.1), by the folder. */
const opened = new Map<string, NfcFs>();
const inNfc = (fs: VaultFs, root?: string) => {
  const nfc = new NfcFs(fs);
  if (root) opened.set(root, nfc);
  return nfc;
};

/** The folder the desktop app keeps its notes in, as of the last `openVault`. */
export const vaultFolder = () => folder;

/** Desktop: where the notes go unless another folder is chosen, `Personal` in the app's data folder. */
export const defaultVaultFolder = () => defaultFolder;

/** Opens the vault: the browser's own storage, or on desktop the folder chosen or the default one, made by the shell. */
export async function openVault(): Promise<VaultFs> {
  if (!isTauri) return inNfc(await openBrowserVault());
  const [loaded, fallback] = await Promise.all([invoke<{ vault?: string | null; spaces?: unknown }>('settings_load'), invoke<string>('default_vault_folder')]);
  settings = { vault: loaded.vault ?? null, spaces: readSpaceEntries(loaded.spaces) };
  defaultFolder = fallback;
  folder = settings.vault ?? fallback;
  return inNfc(new TauriFs(folder), folder);
}

async function saveSettings(next: Settings): Promise<void> {
  settings = next;
  await invoke('settings_save', { settings: next });
}

/** Goes back to the default folder; the shell makes it if it is gone. */
export async function useDefaultVaultFolder(): Promise<void> {
  await saveSettings({ ...settings, vault: null });
}

/** What is answered about a folder chosen in OneDrive: use it, choose another, or nothing (the window closed). */
export type OneDriveAnswer = 'use' | 'another' | null;
/** Asks what to do with a folder chosen in OneDrive, whose app would sync it a second time. */
export type AskOneDrive = () => Promise<OneDriveAnswer>;

/**
 * Desktop: the folder window, checked by `check`, which throws to refuse one; a folder in OneDrive
 * is asked about, and the window comes again while another is wanted. Null when it was cancelled.
 */
async function chooseChecked(title: string, check: (chosen: string) => Promise<void>, ask: AskOneDrive): Promise<string | null> {
  for (;;) {
    const chosen = await chooseFolder(title);
    if (!chosen) return null;
    await check(chosen);
    if (!inOneDrive(chosen)) return chosen;
    const answer = await ask();
    if (answer !== 'another') return answer === 'use' ? chosen : null;
  }
}

/**
 * Asks for the notes folder and remembers it. Returns false when the dialog was cancelled.
 * A folder that holds a space's copy, or is inside one, is refused: spaces never nest.
 */
export async function chooseVaultFolder(ask: AskOneDrive): Promise<boolean> {
  const chosen = await chooseChecked(
    t('settings.folderDialog'),
    async (path) => {
      if (settings.spaces.some((space) => space.folder && foldersNest(space.folder, path))) throw new Error(t('error.spaceNests'));
    },
    ask,
  );
  if (!chosen) return false;
  await saveSettings({ ...settings, vault: chosen });
  return true;
}

/** Desktop: the system's folder window; null when it was cancelled. */
export async function chooseFolder(title: string): Promise<string | null> {
  const { open } = await import('@tauri-apps/plugin-dialog');
  const chosen = await open({ directory: true, title });
  return typeof chosen === 'string' ? chosen : null;
}

// ---------- the other spaces ----------

const SPACES_KEY = 'scrawl.spaces';
const REMOVED_KEY = 'scrawl.spacesRemoved';
const CARRIED_SEEN_KEY = 'scrawl.carriedSeen';
const LEFT_KEY = 'scrawl.spacesLeft';

/** The spaces removed from this device, by id: what the personal space carries does not bring them back here. */
export function removedSpaces(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(REMOVED_KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** Remembers a space removed from this device, or forgets that it was, once it is added again. */
export function markSpaceRemoved(id: string, removed: boolean) {
  const ids = removedSpaces();
  if (removed) ids.add(id);
  else ids.delete(id);
  try {
    localStorage.setItem(REMOVED_KEY, JSON.stringify([...ids]));
  } catch {
    // Not kept: the space may come back here with what the personal space carries.
  }
}

/** The spaces that left this device with the sign-out of their server, and the order all of them had: signing in to it again brings them back. */
export interface LeftSpaces {
  spaces: SpaceEntry[];
  order: string[];
}

function allLeft(): Record<string, LeftSpaces> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(LEFT_KEY) ?? '{}');
    return kept && typeof kept === 'object' ? (kept as Record<string, LeftSpaces>) : {};
  } catch {
    return {};
  }
}

/** Those that left with the server at `url`; null when none did. */
export function leftSpaces(url: string): LeftSpaces | null {
  const left = allLeft()[url];
  return left ? { spaces: readSpaceEntries(left.spaces), order: Array.isArray(left.order) ? left.order : [] } : null;
}

/** Keeps those that leave with the server at `url`, or with null forgets them, once they are back. */
export function keepLeftSpaces(url: string, left: LeftSpaces | null) {
  const { [url]: _, ...others } = allLeft();
  try {
    localStorage.setItem(LEFT_KEY, JSON.stringify(left ? { ...others, [url]: left } : others));
  } catch {
    // Not kept: they are added again by hand, in Add space.
  }
}

/** When what the personal space carries was last taken in or written here, as an ISO time; '' before. */
export function carriedSeen(): string {
  try {
    return localStorage.getItem(CARRIED_SEEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setCarriedSeen(written: string) {
  try {
    localStorage.setItem(CARRIED_SEEN_KEY, written);
  } catch {
    // Not kept: it is taken in again, which changes nothing.
  }
}

/** The spaces beside the personal one, in the order the sidebar shows them. */
export function spaceEntries(): SpaceEntry[] {
  if (isTauri) return settings.spaces;
  try {
    return readSpaceEntries(JSON.parse(localStorage.getItem(SPACES_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

async function saveSpaceEntries(entries: SpaceEntry[]): Promise<void> {
  if (isTauri) await saveSettings({ ...settings, spaces: entries });
  else localStorage.setItem(SPACES_KEY, JSON.stringify(entries));
}

// In the browser a space's copy is a folder of its own under `.spaces/` of the browser's storage.
const browserFolder = (id: string) => `.spaces/${id}`;

/**
 * The files of a space's copy on this device; null when they are not there to open: on desktop
 * a folder that is gone (a drive not plugged in, say) or one that would hold the personal space
 * or sit in it. Nothing is made for a space that is not there.
 */
export async function openSpaceVault(entry: SpaceEntry): Promise<VaultFs | null> {
  if (!isTauri) return inNfc(await openBrowserVaultAt(browserFolder(entry.id)));
  if (!entry.folder || (folder && foldersNest(entry.folder, folder))) return null;
  return (await invoke<boolean>('folder_exists', { folder: entry.folder })) ? inNfc(new TauriFs(entry.folder), entry.folder) : null;
}

/** A folder of its own for a new space: named after it in the app's data folder on desktop, under the browser's storage in the browser. */
export async function newSpaceFolder(id: string, name: string): Promise<SpaceEntry> {
  if (!isTauri) return { id, name };
  const made = await invoke<string>('space_folder_new', { name });
  if (folder && foldersNest(made, folder)) throw new Error(t('error.spaceNests'));
  return { id, name, folder: made };
}

/** Remembers a space, last in the order. One whose id is listed already is refused: it is a copy of that space's folder. */
export async function addSpaceEntry(entry: SpaceEntry): Promise<void> {
  const entries = spaceEntries();
  if (entries.some((each) => each.id === entry.id)) throw new Error(t('error.spaceThere'));
  await saveSpaceEntries([...entries, entry]);
}

const parentOf = (path: string) => path.replace(/[\\/]+[^\\/]*[\\/]*$/, '');

/** Desktop: whether a space's copy is in a folder the person chose, not one Scrawl made for it beside the default notes folder. */
export const inChosenFolder = (at: string | null | undefined): boolean => !!at && !!defaultFolder && parentOf(at) !== parentOf(defaultFolder);

/**
 * Forgets a space on this device; with `deleteFiles`, its copy here goes too. The shell deletes
 * only a copy the app made in its data folder, or moved into a folder chosen for it: any other
 * folder stays where it is.
 */
export async function removeSpaceEntry(id: string, deleteFiles: boolean): Promise<void> {
  const entry = spaceEntries().find((each) => each.id === id);
  // Deleted while the settings still list it, which the shell asks for.
  if (deleteFiles && entry) {
    if (!isTauri) await removeBrowserVaultAt(browserFolder(id));
    else if (entry.folder) await invoke('space_folder_delete', { folder: entry.folder }).catch(() => undefined);
  }
  await saveSpaceEntries(spaceEntries().filter((each) => each.id !== id));
}

/**
 * Desktop: asks for the folder a space's copy on this device moves to. It has to be empty, and
 * neither hold the personal space or another space nor be inside one. Null when the dialog was
 * cancelled.
 */
export async function chooseSpaceFolder(ask: AskOneDrive): Promise<string | null> {
  return chooseChecked(
    t('settings.spaceFolderDialog'),
    async (chosen) => {
      const taken = [folder, ...settings.spaces.map((space) => space.folder)].filter((each): each is string => !!each);
      if (taken.some((each) => foldersNest(each, chosen))) throw new Error(t('error.spaceNests'));
      if ((await new TauriFs(chosen).list('')).length > 0) throw new Error(t('error.folderNotEmpty'));
    },
    ask,
  );
}

/** Desktop: moves a space's copy on this device into the folder chosen for it, and remembers it there. */
export async function moveSpaceEntry(id: string, to: string): Promise<void> {
  await invoke('space_folder_move', { id, to });
  await saveSpaceEntries(spaceEntries().map((each) => (each.id === id ? { ...each, folder: to } : each)));
}

/** Puts the spaces in this order. */
export async function orderSpaceEntries(ids: string[]): Promise<void> {
  const entries = spaceEntries();
  const ordered = ids.map((id) => entries.find((each) => each.id === id)).filter((each): each is SpaceEntry => !!each);
  await saveSpaceEntries([...ordered, ...entries.filter((each) => !ids.includes(each.id))]);
}

/** Desktop: the folder on disk a path of the app is in, and the path inside it. */
function onDisk(path: string): [string, string] | null {
  const space = spaceOf(path);
  if (!space) return folder ? [folder, path] : null;
  const root = settings.spaces.find((each) => each.id === space)?.folder;
  return root ? [root, localPath(path)] : null;
}

/** Desktop: as `onDisk`, with the path inside the folder as the disk spells it, which may be NFD (design/unicode-names.md 3.1). */
async function speltOnDisk(path: string): Promise<[string, string] | null> {
  const at = onDisk(path);
  return at && [at[0], (await opened.get(at[0])?.onDisk(at[1])) ?? at[1]];
}

/** Desktop: whether a path of the app is in a folder on this device, where the file manager can show it. */
export function isOnDisk(path: string): boolean {
  return onDisk(path) !== null;
}

/** Desktop: opens a file of a space with the program the system uses for it. */
export async function openFileOnDesktop(path: string): Promise<void> {
  const at = await speltOnDisk(path);
  // iOS opens no file for an app: its share sheet shows it, saves it or hands it on.
  if (at && isIosApp) return downloadBlob(at[1].split('/').pop()!, await new TauriFs(at[0]).readBlob(at[1]));
  if (at) await invoke('open_file', { root: at[0], path: at[1] });
}

/** Desktop: shows a file of a space selected in its folder, in the system's file manager. */
export async function revealFileOnDesktop(path: string): Promise<void> {
  const at = await speltOnDisk(path);
  if (at) await invoke('reveal_file', { root: at[0], path: at[1] });
}

/** Desktop, on Windows: puts a file of a space on the clipboard as Explorer's Ctrl+C does, to paste in a folder or a mail. */
export async function copyFileOnDesktop(path: string): Promise<void> {
  const at = await speltOnDisk(path);
  if (!at) throw new Error('Not on this device');
  await invoke('copy_file', { root: at[0], path: at[1] });
}

/**
 * A picture onto the clipboard, to paste anywhere. As PNG: a browser puts no other picture there.
 * The picture is given as it comes, so the click that asked for it still counts as the person's.
 */
export async function copyPicture(picture: Promise<Blob>): Promise<void> {
  const png = picture.then(async (blob) => {
    if (blob.type === 'image/png') return blob;
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return new Promise<Blob>((done, fail) => canvas.toBlob((made) => (made ? done(made) : fail(new Error('no png'))), 'image/png'));
  });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** The type of a file read from the clipboard, by its name's end: an image goes into a note as an image. */
const PASTED_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  heic: 'image/heic',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  webm: 'video/webm',
  zip: 'application/zip',
};

/** Desktop: the files copied in Explorer, read, for a paste into a note; what cannot be read, a folder among them, is left out. */
export async function clipboardFilesOnDesktop(): Promise<File[]> {
  const paths = await invoke<string[]>('clipboard_files');
  const read = await Promise.all(
    paths.map(async (path) => {
      try {
        const bytes = await invoke<ArrayBuffer>('clipboard_file', { path });
        const name = path.split(/[\\/]/).pop() || 'file';
        const end = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
        return new File([bytes], name, { type: PASTED_TYPES[end] ?? '' });
      } catch {
        return null;
      }
    }),
  );
  return read.filter((file): file is File => file !== null);
}

/** In the app: opens a web or mail address or a phone number in the default browser, mail program or phone program; on the iPhone a link of Scrawl's own opens here. */
export async function openUrlOnDesktop(url: string): Promise<void> {
  if (isIosApp && (await (await import('./links')).openAppLink(url))) return;
  await invoke('open_url', { url });
}

/** Desktop: an address the web view reads a file of a space from, straight from disk. */
export const fileUrl = (path: string): string | Promise<string> => {
  const at = onDisk(path);
  if (!at) return path;
  const url = ([root, local]: [string, string]) => convertFileSrc(`${root}/${local}`);
  // A name of plain letters is spelt one way: the disk need not be asked.
  return /^[\x00-\x7f]*$/.test(at[1]) ? url(at) : speltOnDisk(path).then((spelt) => url(spelt ?? at));
};

/**
 * Saves a text file where the user says: on desktop the system's Save window asks where, in a
 * browser it is downloaded. Returns false when the Save window was cancelled.
 */
/** Downloads a file in the browser, where downloads go. */
export function downloadBlob(name: string, blob: Blob) {
  // The iOS app has no downloads: the share sheet has Save to Files.
  if (isIosApp) return void navigator.share({ files: [new File([blob], name, { type: blob.type })] }).catch(() => undefined);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves a file where the user says: on desktop the system's Save window asks where, in a browser
 * it is downloaded. Returns false when the Save window was cancelled.
 */
export async function saveFile(name: string, blob: Blob, extension: string): Promise<boolean> {
  if (!isDesktop) {
    downloadBlob(name, blob);
    return true;
  }
  const { save } = await import('@tauri-apps/plugin-dialog');
  const chosen = await save({ defaultPath: name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
  if (typeof chosen !== 'string') return false;
  const at = Math.max(chosen.lastIndexOf('/'), chosen.lastIndexOf('\\'));
  await invoke('fs_write_bytes', new Uint8Array(await blob.arrayBuffer()), {
    headers: { 'x-root': encodeURIComponent(chosen.slice(0, at)), 'x-path': encodeURIComponent(chosen.slice(at + 1)) },
  });
  return true;
}

export async function saveTextFile(name: string, text: string, type: string, extension: string): Promise<boolean> {
  if (!isDesktop) {
    downloadBlob(name, new Blob([text], { type }));
    return true;
  }
  const { save } = await import('@tauri-apps/plugin-dialog');
  const chosen = await save({ defaultPath: name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
  if (typeof chosen !== 'string') return false;
  const at = Math.max(chosen.lastIndexOf('/'), chosen.lastIndexOf('\\'));
  await invoke('fs_write_text', { root: chosen.slice(0, at), path: chosen.slice(at + 1), text });
  return true;
}
