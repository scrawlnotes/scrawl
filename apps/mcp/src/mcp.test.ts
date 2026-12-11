import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { loadAgents, loadList, NfcFs, saveMe, saveSpace } from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import { agentOf, machineName, parseArgs } from './main';
import { NodeFs } from './nodefs';
import { configDir, dataDir, settingsFile, spacesOf, vaultsFromFolders, vaultsFromSettings } from './vaults';

// The stdio command: a vault on disk through Node, finding the vaults the desktop app is set to,
// the command line, and the built command talking to a real MCP client over stdio.

const made: string[] = [];
const temp = (name: string) => {
  const dir = mkdtempSync(join(tmpdir(), `scrawl-${name}-`));
  made.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('a vault on disk', () => {
  it('lists, reads, writes into new folders, stats files only, moves, removes and stays inside', async () => {
    const root = temp('vault');
    const fs = new NodeFs(root);
    await fs.writeText('Plans/Roadmap.md', '# Roadmap\n');
    await fs.mkdir('Empty');
    expect((await fs.list('')).map((e) => `${e.kind}:${e.path}`).sort()).toEqual(['dir:Empty', 'dir:Plans']);
    const listed = await fs.list('Plans');
    expect(listed).toMatchObject([{ name: 'Roadmap.md', path: 'Plans/Roadmap.md', kind: 'file', size: 10 }]);
    expect(listed[0]!.modified).toBeGreaterThan(0);
    expect(await fs.readText('Plans/Roadmap.md')).toBe('# Roadmap\n');
    expect(await fs.stat('Plans/Roadmap.md')).toMatchObject({ kind: 'file', size: 10 });
    expect(await fs.stat('Plans')).toBeNull();
    expect(await fs.stat('Nowhere.md')).toBeNull();
    expect(await fs.list('Nowhere')).toEqual([]);
    await fs.move('Plans/Roadmap.md', 'Archive/Old.md');
    expect(await fs.readText('Archive/Old.md')).toBe('# Roadmap\n');
    await fs.writeBlob('Pics/a.bin', new Blob([new Uint8Array([1, 2, 3])]));
    expect((await fs.readBlob('Pics/a.bin')).size).toBe(3);
    await fs.remove('Archive');
    expect(await fs.list('Archive')).toEqual([]);
    await expect(fs.readText('../outside.md')).rejects.toThrow('Not inside the vault');
    await expect(fs.writeText('a/../../b.md', 'x')).rejects.toThrow('Not inside the vault');
  });

  it('shows a name kept in NFD on the disk in NFC, and reaches it so (design/unicode-names.md 3.1)', async () => {
    const root = temp('nfd');
    const name = 'Kaan İş Takibi.md';
    writeFileSync(join(root, name.normalize('NFD')), 'board');
    const fs = new NfcFs(new NodeFs(root));
    expect((await fs.list('')).map((e) => e.path)).toEqual([name]);
    expect(await fs.readText(name)).toBe('board');
    await fs.writeText(name, 'board, changed');
    expect((await new NodeFs(root).list('')).map((e) => e.name)).toEqual([name.normalize('NFD')]);
  });
});

describe('finding the vaults', () => {
  it('knows where the app keeps its settings on each system', () => {
    const home = '/home/kaan';
    expect(settingsFile({ platform: 'linux', env: {}, home })).toBe(join('/home/kaan/.config', 'app.scrawlnotes.desktop', 'settings.json'));
    expect(dataDir({ platform: 'linux', env: {}, home })).toBe(join('/home/kaan/.local/share', 'app.scrawlnotes.desktop'));
    expect(configDir({ platform: 'darwin', env: {}, home })).toBe(join('/home/kaan/Library/Application Support', 'app.scrawlnotes.desktop'));
    expect(configDir({ platform: 'win32', env: { APPDATA: 'C:\\Users\\kaan\\AppData\\Roaming' }, home: 'C:\\Users\\kaan' })).toBe(join('C:\\Users\\kaan\\AppData\\Roaming', 'app.scrawlnotes.desktop'));
  });

  it('reads the app’s settings: the personal vault, the spaces with where they live, and nothing for folders that are gone', async () => {
    const home = temp('home');
    const host = { platform: 'linux' as const, env: { XDG_CONFIG_HOME: join(home, 'config'), XDG_DATA_HOME: join(home, 'data') }, home };
    expect(await vaultsFromSettings(host)).toBeNull();
    const personal = join(home, 'Notes');
    const acme = join(home, 'Acme');
    const gone = join(home, 'Gone');
    mkdirSync(personal, { recursive: true });
    mkdirSync(acme, { recursive: true });
    await saveSpace(new NodeFs(acme), { id: 'sp-k7f3m2qa', name: 'Acme' });
    mkdirSync(configDir(host), { recursive: true });
    writeFileSync(
      settingsFile(host),
      JSON.stringify({
        vault: personal,
        spaces: [
          { id: 'sp-k7f3m2qa', name: 'Old name', folder: acme, source: { provider: 'onedrive', account: 'kaan@outlook.com', place: { drive: 'd', item: 'i' } } },
          { id: 'sp-abcdefgh', name: 'Team', folder: gone, source: { provider: 'server', place: { url: 'https://scrawl.kaanarslan.dev', space: 'sp-abcdefgh' } } },
        ],
      }),
    );
    const found = await vaultsFromSettings(host);
    expect(found).toEqual([
      { folder: personal, id: 'personal', name: 'Personal', where: 'this computer', personal: true },
      { folder: acme, id: 'sp-k7f3m2qa', name: 'Acme', where: 'OneDrive', personal: false },
    ]);
    // Without a chosen folder, the personal vault is the default one in the data folder.
    mkdirSync(join(dataDir(host), 'Personal'), { recursive: true });
    writeFileSync(settingsFile(host), JSON.stringify({ spaces: [] }));
    expect((await vaultsFromSettings(host))![0]!.folder).toBe(join(dataDir(host), 'Personal'));
  });

  it('takes folders as spaces, the one with a space file as that space and the first without as the personal one', async () => {
    const home = temp('folders');
    const a = join(home, 'A');
    const b = join(home, 'B');
    const c = join(home, 'C');
    for (const dir of [a, b, c]) mkdirSync(dir);
    await saveSpace(new NodeFs(b), { id: 'sp-k7f3m2qa', name: 'Acme' });
    const { found, missing } = await vaultsFromFolders([a, b, c, join(home, 'Nope')]);
    expect(found.map((f) => [f.id, f.name, f.personal])).toEqual([
      ['personal', 'Personal', true],
      ['sp-k7f3m2qa', 'Acme', false],
      ['folder:C', 'C', false],
    ]);
    expect(missing).toEqual([join(home, 'Nope')]);
    expect(spacesOf(found).map((s) => s.fs instanceof NfcFs)).toEqual([true, true, true]);
    // A space of its own may be a server's: what is restricted there this computer cannot tell.
    expect(spacesOf(found).map((s) => s.restricted?.('Plans'))).toEqual([undefined, null, undefined]);
    expect(parseArgs([a, '--vault', b, '', '--client', 'Claude'])).toEqual({ folders: [a, b], client: 'Claude' });
    expect(() => parseArgs(['--nope'])).toThrow('Unknown option');
    expect(parseArgs(['--help']).help).toBe(true);
    expect((await agentOf(found, 'Claude').person())).toBeNull();
  });
});

describe('the agent on this computer', () => {
  it('is made the first time it is asked for, in the personal space, and is the same after', async () => {
    const home = temp('self');
    const personal = join(home, 'Personal');
    mkdirSync(personal);
    const { found } = await vaultsFromFolders([personal]);
    // With no person yet, nobody's agent: nothing is made.
    expect(await agentOf(found, undefined, 'KAAN-PC').self!({ name: 'Claude Code' })).toBeNull();
    await saveMe(new NodeFs(personal), { id: 'k', name: 'Kaan' });
    const agent = agentOf(found, undefined, 'KAAN-PC');
    // What only reads asks without making: before it first writes, it is no one, and nothing is written.
    expect(await agent.self!({ name: 'Claude Code' }, false)).toBeNull();
    expect(await loadAgents(new NodeFs(personal))).toEqual([]);
    const self = await agent.self!({ name: 'Claude Code' });
    expect(self).toMatchObject({ name: 'Claude Code (KAAN-PC)', client: 'Claude Code', place: 'KAAN-PC', owner: 'Kaan' });
    expect(self!.id).toMatch(/^k:[0-9a-f]{8}$/);
    expect(await loadAgents(new NodeFs(personal))).toEqual([expect.objectContaining({ id: self!.id, machine: 'KAAN-PC' })]);
    expect((await agent.self!({ name: 'Claude Code' }))!.id).toBe(self!.id);
    expect((await agent.self!({ name: 'Claude Code' }, false))!.id).toBe(self!.id);
    // Another client, or the same one on another computer, is another agent; the client the command was started with stands in for one that says no name.
    expect((await agent.self!({ name: 'Cursor' }))!.id).not.toBe(self!.id);
    expect((await agentOf(found, undefined, 'MAC-MINI').self!({ name: 'Claude Code' }))!.name).toBe('Claude Code (MAC-MINI)');
    expect((await agentOf(found, 'Tester', 'KAAN-PC').self!({}))!.name).toBe('Tester (KAAN-PC)');
  });

  it('names this computer as the desktop app does, without its domain', () => {
    expect(machineName({ COMPUTERNAME: 'KAAN-PC' }, 'x')).toBe('KAAN-PC');
    expect(machineName({ HOSTNAME: 'mini.local' }, 'x')).toBe('mini');
    expect(machineName({}, 'Kaans-Mac-mini.local')).toBe('Kaans-Mac-mini');
  });
});

describe('the built command', () => {
  it('serves the tools over stdio to a client and writes into the folder', async () => {
    await import('../scripts/build.mjs');
    const vault = temp('cmd');
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, '..', 'dist', 'scrawl-mcp.mjs'), vault, '--client', 'Tester'], stderr: 'pipe' });
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(transport);
    expect((await client.listTools()).tools.length).toBe(15);
    const spaces = await client.callTool({ name: 'spaces', arguments: {} });
    expect(spaces.structuredContent).toMatchObject({ person: null, spaces: [{ id: 'personal', name: 'Personal', where: 'this computer', personal: true }] });
    expect((spaces.content as { text: string }[])[0]!.text).toContain('# Scrawl for agents');
    expect(client.getInstructions()).toContain('## What each tool is for');
    const added = await client.callTool({ name: 'save_task', arguments: { title: 'Try the command', due: '2026-10-16' } });
    expect(added.isError).toBeFalsy();
    const list = await loadList(new NodeFs(vault), 'Inbox.tasks.json');
    expect(list.tasks.map((t) => [t.title, t.due, t.author?.name])).toEqual([['Try the command', '2026-10-16', 'test-client']]);
    await client.close();
  }, 30000);
});
