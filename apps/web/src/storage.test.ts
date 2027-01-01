import { beforeAll, describe, expect, it, vi } from 'vitest';

// The desktop app's window, its shell answering with where the default notes folder is.
const shell = vi.hoisted(() => {
  const answers: Record<string, unknown> = { settings_load: {}, default_vault_folder: 'C:\\Users\\ada\\AppData\\Roaming\\scrawl\\Personal', folder_exists: true };
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    window: globalThis,
    __TAURI_INTERNALS__: { invoke: async (command: string) => answers[command] },
    localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) },
  });
  return { answers };
});

import { inChosenFolder, keepLeftSpaces, leftSpaces, openVault } from './storage';

describe('inChosenFolder', () => {
  beforeAll(async () => void (await openVault()));

  it('is false for a copy Scrawl made beside the default folder, and with no folder at all', () => {
    expect(inChosenFolder('C:\\Users\\ada\\AppData\\Roaming\\scrawl\\Acme')).toBe(false);
    expect(inChosenFolder(null)).toBe(false);
  });

  it('is true for a folder the person chose, whose files stay as its space leaves', () => {
    expect(inChosenFolder('D:\\Documents\\Acme')).toBe(true);
    expect(inChosenFolder('C:\\Users\\ada\\AppData\\Roaming\\scrawl\\Acme\\deeper')).toBe(true);
  });

  it('knows the same on a Mac', async () => {
    shell.answers.default_vault_folder = '/Users/ada/Library/Application Support/scrawl/Personal';
    await openVault();
    expect(inChosenFolder('/Users/ada/Library/Application Support/scrawl/Acme')).toBe(false);
    expect(inChosenFolder('/Users/ada/Documents/Acme')).toBe(true);
  });
});

it('keeps the spaces that left with each server apart, until they are back', () => {
  const left = { spaces: [{ id: 'sp-ab12cd34', name: 'Acme' }], order: ['sp-ab12cd34'] };
  keepLeftSpaces('https://a.example', left);
  keepLeftSpaces('https://b.example', { spaces: [], order: [] });
  expect(leftSpaces('https://a.example')).toEqual(left);
  keepLeftSpaces('https://a.example', null);
  expect(leftSpaces('https://a.example')).toBeNull();
  expect(leftSpaces('https://b.example')).not.toBeNull();
});
