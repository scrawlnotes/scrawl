import type { CallState, PastCall } from '@scrawlnotes/core';
import { describe, expect, it, vi } from 'vitest';
import type { ChatServer } from '../chatStore';
import type { Meeting } from './meetingStore';

vi.hoisted(() => {
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = globalThis;
  g.addEventListener = () => undefined;
  g.location = { origin: 'https://app.example.com', href: 'https://app.example.com/' };
  g.document = { visibilityState: 'visible', hasFocus: () => true, addEventListener: () => undefined, documentElement: { style: {} } };
  g.matchMedia = () => ({ matches: false, addEventListener: () => undefined });
  g.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

const { withLatest } = await import('./callHistory');
const { isCalling } = await import('./callStore');
const { comingUp, goingOn, isSoon, matesOf } = await import('./callList');

const URL = 'https://chat.example.com';
const NOW = Date.UTC(2026, 11, 30, 10, 0); // a Wednesday
const MINUTE = 60_000;
const KAAN = { id: 'p-kaan', name: 'Kaan' };
const MERT = { id: 'p-mert', name: 'Mert' };
const ELIF = { id: 'p-elif', name: 'Elif' };

const call = (id: string, chat: string, change: Partial<CallState> = {}): CallState => ({ id, chat, video: false, by: MERT.id, startedAt: NOW - 10 * MINUTE, answeredAt: NOW - 9 * MINUTE, endedAt: null, in: [MERT.id], joined: [MERT.id], rung: [], declined: [], ...change });
const chat = (id: string, change: object = {}) => ({ id, kind: 'public', space: 's1', spaceName: 'Scrawl', name: id, general: false, members: [KAAN, MERT, ELIF], gone: [], notify: 'all', hidden: false, last: null, ...change });
const server = (change: object = {}) => ({ url: URL, me: KAAN.id, calls: true, ready: true, active: [], messages: {}, chats: [chat('general', { general: true })], ...change }) as unknown as ChatServer;
const meeting = (id: string, change: Partial<Meeting> = {}): Meeting => ({ id, url: URL, name: id, link: '', by: KAAN.id, startsAt: null, durationMin: 30, repeat: null, tz: 'UTC', password: null, chat: `chat-${id}`, invited: [], people: [KAAN], next: null, times: [], call: null, ...change });
const said = (...calls: CallState[]) => calls.map((each) => ({ call: each }));

it('sounds to a caller only while someone is rung and no one came', () => {
  const ringing = call('c1', 'dm', { by: KAAN.id, answeredAt: null, rung: [MERT.id] });
  const me = { identity: KAAN.id, me: true };
  const current = (change: object = {}) => ({ state: 'in', call: ringing, people: [me], ...change }) as unknown as Parameters<typeof isCalling>[0];
  expect(isCalling(current(), KAAN.id)).toBe(true);
  expect(isCalling(current(), MERT.id)).toBe(false);
  expect(isCalling(current({ people: [me, { identity: MERT.id, me: false }] }), KAAN.id)).toBe(false);
  expect(isCalling(current({ state: 'ended' }), KAAN.id)).toBe(false);
  // A room's call and a meeting ring no one.
  expect(isCalling(current({ call: { ...ringing, rung: [] } }), KAAN.id)).toBe(false);
  expect(isCalling(null, KAAN.id)).toBe(false);
});

describe('the Calls list', () => {
  it('has the people of the spaces, those online first, then the last written to, then by name', () => {
    const people = server({ active: [], chats: [chat('general', { general: true }), chat('g2', { general: true, space: 's2', spaceName: 'Home', members: [KAAN, MERT] }), chat('dm', { kind: 'direct', members: [KAAN, MERT], last: { at: 5 } })] });
    expect(matesOf([people]).map((each) => [each.name, each.spaces])).toEqual([['Mert', ['Home', 'Scrawl']], ['Elif', ['Scrawl']]]);
    expect(matesOf([{ ...people, active: [ELIF.id] }]).map((each) => each.name)).toEqual(['Elif', 'Mert']);
  });

  it('shows what goes on once each, a meeting by its own name, and leaves a ringing call to its card', () => {
    const review = meeting('review', { call: call('c1', 'chat-review', { startedAt: NOW - 20 * MINUTE }) });
    const here = server({
      chats: [chat('general', { general: true }), chat('dev', { notify: 'off' }), chat('dm', { kind: 'direct', members: [KAAN, MERT] }), chat('chat-review', { kind: 'private', meeting: 'review' })],
      messages: { dev: said(call('c0', 'dev', { endedAt: NOW - MINUTE }), call('c2', 'dev')), dm: said(call('c3', 'dm', { answeredAt: null, rung: [KAAN.id] })) },
    });
    expect(goingOn([here], [review], NOW).map((each) => [each.call.id, each.name, each.kind, each.muted])).toEqual([
      ['c1', 'review', 'meeting', false],
      ['c2', 'dev', 'room', true],
    ]);
    // Over, as its conversation says it: the meeting read before does not bring it back.
    expect(goingOn([{ ...here, messages: { 'chat-review': said(call('c1', 'chat-review', { endedAt: NOW })) } } as unknown as ChatServer], [review], NOW)).toEqual([]);
  });

  it('puts the next meeting first and the links for later last, and moves one held already to its next time', () => {
    const at = NOW - 10 * MINUTE;
    const daily = meeting('daily', { startsAt: at, repeat: 'weekdays' });
    const later = meeting('later');
    const soon = meeting('soon', { startsAt: NOW + 4 * MINUTE });
    const here = server();
    const times = (servers: ChatServer[]) => comingUp(servers, [later, soon, daily], [], NOW).map((each) => [each.meeting.id, each.at]);
    expect(times([here])).toEqual([['daily', at], ['soon', NOW + 4 * MINUTE], ['later', null]]);
    const held = server({ messages: { 'chat-daily': said(call('c1', 'chat-daily', { startedAt: at - 3 * MINUTE, endedAt: NOW - MINUTE })) } });
    expect(times([held])).toEqual([['soon', NOW + 4 * MINUTE], ['daily', at + 24 * 60 * MINUTE], ['later', null]]);
  });

  it('offers a meeting everywhere from five minutes before it to ten after its start', () => {
    const at = (minutes: number) => isSoon({ meeting: meeting('m'), at: NOW + minutes * MINUTE }, NOW);
    expect([6, 5, 0, -10, -11].map(at)).toEqual([false, true, true, true, false]);
    expect(isSoon({ meeting: meeting('m'), at: null }, NOW)).toBe(false);
  });
});

describe('the calls that are over', () => {
  const page = (more: boolean, ...times: number[]) => ({ more, calls: times.map((at) => ({ call: call(`c${at}`, 'dm', { startedAt: at }) }) as PastCall) });
  const times = (list: { calls: PastCall[] }) => list.calls.map((each) => each.call.startedAt);

  it('keep the older ones read before when the latest are read again, unless some between were missed', () => {
    const had = page(true, 9, 8, 7, 6, 5);
    const again = withLatest(had, page(true, 10, 9, 8));
    expect([times(again), again.more]).toEqual([[10, 9, 8, 7, 6, 5], true]);
    expect(times(withLatest(had, page(true, 14, 13, 12)))).toEqual([14, 13, 12]);
    expect(withLatest(had, page(false, 9)).more).toBe(false);
  });
});
