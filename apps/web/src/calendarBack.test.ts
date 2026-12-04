import type { Board, Collection, Task } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';
import { writeBack } from './calendarBack';
import type { Session } from './session';

// What the calendar changed, written in Scrawl (design/outlook-calendar.md 2.3): titles without the
// card's key, days, a removed event's work to the trash, and one undo for it all.

function session() {
  const calls: unknown[][] = [];
  const stub = {
    updateTask: (...args: unknown[]) => void calls.push(['updateTask', ...args]),
    updateCard: (...args: unknown[]) => void calls.push(['updateCard', ...args]),
    removeTask: async (...args: unknown[]) => {
      calls.push(['removeTask', ...args]);
      return async () => void calls.push(['putBack', ...args]);
    },
    removeCard: async () => async () => undefined,
    changeCardSubtasks: () => undefined,
    changeRecordSubtasks: async () => null,
    updateRecord: async () => null,
    trashRecord: async () => undefined,
  };
  return { session: stub as unknown as Session, calls };
}

const data = {
  tasks: { 'Inbox.tasks.json': [{ id: 't1', title: 'Pay the bill', due: '2026-11-09' } as Task, { id: 't2', title: 'Old', due: '2026-11-09' } as Task] },
  boards: { 'Roadmap.board.json': { prefix: 'ROA', columns: [], cards: [{ id: 'c1', key: 12, title: 'Fix the login', due: '2026-11-09' }] } as unknown as Board },
  collections: {} as Record<string, Collection>,
};

describe('What comes back from the calendar', () => {
  it('renames and moves a task, takes the card’s key off its title, and trashes work removed there', async () => {
    const { session: stub, calls } = session();
    const result = await writeBack(
      stub,
      data,
      [
        { id: 'task:Inbox.tasks.json#t1', title: 'Pay the electricity bill', day: '2026-11-12' },
        { id: 'card:Roadmap.board.json#c1', title: 'ROA-12 Fix the login page' },
        { id: 'record:Clinic/Visits#gone', day: '2026-11-10' },
      ],
      ['task:Inbox.tasks.json#t2'],
    );
    expect(calls).toEqual([
      ['updateTask', 'Inbox.tasks.json', 't1', { title: 'Pay the electricity bill', due: '2026-11-12' }],
      ['updateCard', 'Roadmap.board.json', 'c1', { title: 'Fix the login page' }],
      ['removeTask', 'Inbox.tasks.json', 't2'],
    ]);
    expect(result.count).toBe(3);
    expect(result.skipped).toEqual(['record:Clinic/Visits#gone']);
    await result.undo();
    expect(calls.slice(3)).toEqual([
      ['putBack', 'Inbox.tasks.json', 't2'],
      ['updateCard', 'Roadmap.board.json', 'c1', { title: 'Fix the login', due: '2026-11-09' }],
      ['updateTask', 'Inbox.tasks.json', 't1', { title: 'Pay the bill', due: '2026-11-09', time: null, duration: null }],
    ]);
  });

  it('moves a task’s time and takes its length from the event, or takes its time off (design/day-planning.md 2.7)', async () => {
    const { session: stub, calls } = session();
    const timed = { tasks: { 'Inbox.tasks.json': [{ id: 't1', title: 'Standup', due: '2026-11-09', time: '10:00' } as Task, { id: 't2', title: 'Review', due: '2026-11-09', time: '11:00', duration: 60 } as Task] }, boards: {}, collections: {} };
    const result = await writeBack(
      stub,
      timed,
      [
        // Moved an hour, still half an hour long: no length is written.
        { id: 'task:Inbox.tasks.json#t1', day: '2026-11-10', start: '2026-11-10T11:00', end: '2026-11-10T11:30' },
        { id: 'task:Inbox.tasks.json#t2', start: null },
      ],
      [],
    );
    expect(calls).toEqual([
      ['updateTask', 'Inbox.tasks.json', 't1', { due: '2026-11-10', time: '11:00' }],
      ['updateTask', 'Inbox.tasks.json', 't2', { time: null }],
    ]);
    await writeBack(stub, timed, [{ id: 'task:Inbox.tasks.json#t2', start: '2026-11-09T11:00', end: '2026-11-09T12:45' }], []);
    expect(calls.at(-1)).toEqual(['updateTask', 'Inbox.tasks.json', 't2', { due: '2026-11-09', time: '11:00', duration: 105 }]);
    await result.undo();
    expect(calls.at(-1)).toEqual(['updateTask', 'Inbox.tasks.json', 't1', { title: 'Standup', due: '2026-11-09', time: '10:00', duration: null }]);
  });
});
