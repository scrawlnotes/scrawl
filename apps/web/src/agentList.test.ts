import type { ComputerAgent, ServerAgent } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';
import { addedAs, type AgentLink, appOf, oneEach } from './agentList';

const ONE = 'https://scrawl.kaanarslan.dev';
const TWO = 'https://team.epulse.dev';
const on = (url: string, id: string, client: string, seen: number, name?: string): AgentLink => ({ url, agent: { id, client, connected: 1, seen, name: name ?? null } as ServerAgent });
const here = (client: string, name = `${client} (KAAN-PC)`): AgentLink => ({ url: null, agent: { id: 'a:1', client, name, machine: 'KAAN-PC', created: '2026-10-17T10:00:00.000Z' } as ComputerAgent });

describe('oneEach', () => {
  it('shows an agent once, on two servers and on the computer', () => {
    const agents = oneEach([on(ONE, '1', 'Claude', 5), on(TWO, '2', 'Claude', 9), on(ONE, '3', 'ChatGPT', 7), on(ONE, '4', 'Claude Code', 1), here('claude-code')]);
    expect(agents.map((agent) => [agent.name, agent.links.length])).toEqual([
      ['Claude Code', 2],
      ['Claude', 2],
      ['ChatGPT', 1],
    ]);
    expect(agents[1]!.seen).toBe(9);
  });

  it('keeps two of an app apart once they have names of their own', () => {
    const agents = oneEach([on(ONE, '1', 'Claude Code', 5), on(ONE, '2', 'Claude Code', 4, 'Claude Code (2)'), on(ONE, '3', 'Claude Code', 3, 'Claude Code')]);
    expect(agents.map((agent) => [agent.name, agent.links.length])).toEqual([
      ['Claude Code', 2],
      ['Claude Code (2)', 1],
    ]);
  });

  it('says an app by its own name, and keeps one given to it', () => {
    expect(oneEach([on(ONE, '1', 'antigravity-client', 1)])[0]!.name).toBe('Antigravity');
    expect(oneEach([here('claude-code', 'Builder')])[0]!.name).toBe('Builder');
    expect(oneEach([on(ONE, '1', 'OzBI', 1)])[0]).toMatchObject({ name: 'OzBI', app: null });
  });
});

describe('appOf', () => {
  it('tells Claude from Claude Code', () => {
    expect(['Claude', 'claude-ai', 'Claude Desktop', 'Claude Code', 'claude-code', 'codex-mcp-client', 'Claudette'].map(appOf)).toEqual(['claude', 'claude', 'claude', 'claude-code', 'claude-code', 'codex', null]);
  });
});

describe('addedAs', () => {
  it('names each server apart only where there is more than one place', () => {
    expect(addedAs(ONE, false)).toBe('scrawl');
    expect(addedAs(null, true)).toBe('scrawl');
    expect([ONE, TWO].map((url) => addedAs(url, true))).toEqual(['scrawl-kaanarslan-dev', 'scrawl-team-epulse-dev']);
  });
});
