import type { ChatInfo } from '@scrawlnotes/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { alertsElsewhere, chosen, fits, inSpace, loadChip, loadSpace, saveChip, saveSpace, spaceChoices, spaceHues, spaceLetters, within } from './chatFilter';
import type { ChatServer } from './chatStore';

const person = (id: string) => ({ id, name: id.toUpperCase() });

function chat(id: string, over: Partial<ChatInfo>): ChatInfo {
  return {
    id, kind: 'public', space: null, spaceName: '', name: id, topic: '', general: false, createdBy: 'me', createdAt: 0, archived: null,
    members: [], gone: [], lastSeq: 0, last: null, joined: true, readSeq: 0, notify: 'all', hidden: false, unread: 0, alerts: 0, reads: null, ...over,
  };
}

const general = (space: string, name: string, people: string[]) => chat(`g-${space}`, { general: true, space, spaceName: name, name: 'general', members: ['me', ...people].map(person) });
const direct = (id: string, people: string[], over: Partial<ChatInfo> = {}) => chat(id, { kind: 'direct', members: ['me', ...people].map(person), ...over });

function server(url: string, chats: ChatInfo[]): ChatServer {
  return { url, me: 'me', chats } as ChatServer;
}

// Ada is in OZBI and Scrawl, Ben only in Scrawl, Cem only in OZBI.
const one = server('https://a.test', [
  general('ozbi', 'OZBI', ['ada', 'cem']),
  general('scrawl', 'Scrawl', ['ada', 'ben']),
  chat('saglik', { kind: 'private', space: 'ozbi', alerts: 3, unread: 3 }),
  chat('dev', { space: 'scrawl' }),
  direct('d-ada', ['ada']),
  direct('d-ben', ['ben'], { alerts: 1, unread: 1 }),
  direct('d-ada-ben', ['ada', 'ben']),
  direct('d-ben-cem', ['ben', 'cem']),
  direct('d-agent', [], { agent: { id: 'claude', name: 'Claude Code' } }),
  direct('d-hidden', ['cem'], { hidden: true, alerts: 5 }),
]);
const byId = (id: string) => one.chats.find((each) => each.id === id)!;

describe('inSpace', () => {
  it('puts a room in its own space only', () => {
    expect(inSpace(one, byId('saglik'), 'ozbi')).toBe(true);
    expect(inSpace(one, byId('saglik'), 'scrawl')).toBe(false);
  });

  it('puts a two-person direct message in every space shared with that person', () => {
    expect(inSpace(one, byId('d-ada'), 'ozbi')).toBe(true);
    expect(inSpace(one, byId('d-ada'), 'scrawl')).toBe(true);
    expect(inSpace(one, byId('d-ben'), 'ozbi')).toBe(false);
  });

  it('puts a group in a space only when everyone else is in it', () => {
    expect(inSpace(one, byId('d-ada-ben'), 'scrawl')).toBe(true);
    expect(inSpace(one, byId('d-ada-ben'), 'ozbi')).toBe(false);
    // People of two spaces: under All spaces only.
    expect(inSpace(one, byId('d-ben-cem'), 'scrawl')).toBe(false);
    expect(inSpace(one, byId('d-ben-cem'), 'ozbi')).toBe(false);
  });

  it('puts the person’s own agent, and a space whose people are not known, everywhere', () => {
    expect(inSpace(one, byId('d-agent'), 'ozbi')).toBe(true);
    expect(inSpace(one, byId('d-ben'), 'elsewhere')).toBe(true);
  });
});

describe('a space’s mark', () => {
  it('gives no two spaces one colour up to six, on any server, and a new one takes none of the others’', () => {
    const at = (url: string, spaces: [string, number][]) => server(url, spaces.map(([space, createdAt]) => ({ ...general(space, space, []), createdAt })));
    const before = spaceHues([at('https://a.test', [['b', 2], ['a', 1]]), at('https://b.test', [['a', 3], ['c', 3], ['d', 5]])]);
    const after = spaceHues([at('https://b.test', [['d', 5], ['c', 3], ['a', 3]]), at('https://a.test', [['e', 9], ['a', 1], ['b', 2]])]);
    expect(new Set(after.values()).size).toBe(6);
    for (const [key, hue] of before) expect(after.get(key)).toBe(hue);
  });

  it('has two letters of its name', () => {
    expect(['Kuadron', 'E-nabız', 'Design team', '🚀 launch', 'İş', 'X', '🚀'].map(spaceLetters)).toEqual(['KU', 'EN', 'DT', 'LA', 'İŞ', 'X', '🚀']);
  });
});

describe('the chips and the space chosen', () => {
  it('lets a chip pick its kind', () => {
    expect(fits(byId('d-ben'), 'unread')).toBe(true);
    expect(fits(byId('dev'), 'unread')).toBe(false);
    expect(fits(byId('dev'), 'rooms')).toBe(true);
    expect(fits(byId('dev'), 'direct')).toBe(false);
  });

  it('keeps another server’s conversations out of a space', () => {
    const other = server('https://b.test', [general('ozbi', 'OZBI', ['ada']), direct('x', ['ada'])]);
    expect(within({ url: one.url, space: 'ozbi' }, other, other.chats[1]!)).toBe(false);
    expect(within(null, other, other.chats[1]!)).toBe(true);
  });

  it('counts each space’s rooms, people and what tells, leaving hidden ones out', () => {
    expect(spaceChoices([one])).toEqual([
      { url: one.url, space: 'ozbi', name: 'OZBI', alerts: 3, rooms: 2, people: 2 },
      { url: one.url, space: 'scrawl', name: 'Scrawl', alerts: 1, rooms: 2, people: 2 },
    ]);
  });

  it('tells of what is unread outside the space chosen', () => {
    expect(alertsElsewhere([one], { url: one.url, space: 'ozbi' })).toBe(true);
    const quiet = server('https://c.test', [general('ozbi', 'OZBI', ['cem']), chat('r', { space: 'ozbi', alerts: 2 })]);
    expect(alertsElsewhere([quiet], { url: quiet.url, space: 'ozbi' })).toBe(false);
    expect(alertsElsewhere([one], null)).toBe(false);
  });

  it('forgets a space that is gone, and has none with a single space', () => {
    const choices = spaceChoices([one]);
    expect(chosen({ url: one.url, space: 'ozbi' }, choices)).toEqual({ url: one.url, space: 'ozbi' });
    expect(chosen({ url: one.url, space: 'gone' }, choices)).toBeNull();
    expect(chosen({ url: one.url, space: 'ozbi' }, choices.slice(0, 1))).toBeNull();
  });
});

describe('what this device keeps', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    Object.assign(globalThis, {
      localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value), removeItem: (key: string) => kept.delete(key) },
    });
  });

  it('keeps the space and the chip, and a chip not offered here is All', () => {
    saveSpace({ url: 'https://a.test', space: 'ozbi' });
    expect(loadSpace()).toEqual({ url: 'https://a.test', space: 'ozbi' });
    saveSpace(null);
    expect(loadSpace()).toBeNull();
    saveChip('rooms');
    expect(loadChip()).toBe('rooms');
    expect(loadChip(['all', 'unread'])).toBe('all');
  });
});
