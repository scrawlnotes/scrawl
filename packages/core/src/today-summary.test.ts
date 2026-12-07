import { describe, expect, it } from 'vitest';
import { type DayMeeting, type DayThing, type TodayFacts, todaySummary, whereOf } from './today-summary';

const TODAY = '2026-12-07';
const facts = (more: Partial<TodayFacts<string, string>> = {}): TodayFacts<string, string> => ({
  today: TODAY,
  now: '09:30',
  open: [],
  done: 0,
  late: [],
  meetings: [],
  allDay: [],
  tomorrow: { open: [], meetings: [] },
  load: null,
  mentions: [],
  names: 3,
  ...more,
});
const task = (title: string, list: string, more: Partial<DayThing<string>> = {}): DayThing<string> => ({ title, ref: title, place: { key: list, name: list }, ...more });
const meeting = (title: string, start: string, end?: string, day = TODAY): DayMeeting<string> => ({ title, ref: title, start: `${day}T${start}`, ...(end && { end: `${day}T${end}` }) });
const many = (n: number, list: string) => Array.from({ length: n }, (_, i) => task(`${list} ${i}`, list));

describe('whereOf', () => {
  it('names the lists with most first, as many as asked, and counts the rest', () => {
    const things = [...many(2, 'Inbox'), ...many(5, 'İşler'), ...many(3, 'Qriva'), ...many(1, 'MBYS'), ...many(1, 'Home')];
    expect(whereOf(things, 3)).toEqual({
      places: [
        { key: 'İşler', name: 'İşler', count: 5 },
        { key: 'Qriva', name: 'Qriva', count: 3 },
        { key: 'Inbox', name: 'Inbox', count: 2 },
      ],
      more: 2,
    });
    expect(whereOf(many(4, 'İşler'), 2)).toEqual({ places: [{ key: 'İşler', name: 'İşler', count: 4 }], more: 0 });
  });
});

describe('todaySummary', () => {
  it('says the day, where its tasks are and its meetings, every one still to come', () => {
    const open = [...many(8, 'İşler'), ...many(6, 'Qriva')];
    const meetings = [meeting('Standup', '10:00', '10:15'), meeting('Demo', '14:00', '15:00')];
    expect(todaySummary(facts({ open, meetings }))).toEqual([
      { kind: 'day', open: 14, done: 0, meetings: 2, left: 2, where: { places: [{ key: 'İşler', name: 'İşler', count: 8 }, { key: 'Qriva', name: 'Qriva', count: 6 }], more: 0 } },
      { kind: 'next', title: 'Standup', time: '10:00', ref: 'Standup' },
    ]);
  });

  it('as the day goes, counts what is done and the meetings left, and names the next timed task or meeting', () => {
    const open = [task('Call the bank', 'Inbox', { time: '11:00' }), task('Earlier', 'Inbox', { time: '08:00' }), ...many(4, 'Inbox')];
    const meetings = [meeting('Standup', '10:00', '10:15'), meeting('Demo', '14:00', '15:00')];
    const [day, next] = todaySummary(facts({ now: '10:30', open, done: 4, meetings }));
    expect(day).toMatchObject({ kind: 'day', open: 6, done: 4, meetings: 2, left: 1 });
    expect(next).toEqual({ kind: 'next', title: 'Call the bank', time: '11:00', ref: 'Call the bank' });
  });

  it('a task said by name says its time beside it, and is not said again as next; a meeting still is', () => {
    const open = [task('Call the bank', 'Inbox', { time: '11:00' }), task('Untimed', 'Inbox')];
    const [day, ...rest] = todaySummary(facts({ now: '10:30', open }));
    expect(day).toMatchObject({ named: [{ title: 'Call the bank', ref: 'Call the bank', time: '11:00' }, { title: 'Untimed', ref: 'Untimed' }] });
    expect(rest).toEqual([]);
    expect(todaySummary(facts({ now: '10:30', open, meetings: [meeting('Sync', '10:45', '11:00')] }))[1]).toEqual({ kind: 'next', title: 'Sync', time: '10:45', ref: 'Sync' });
  });

  it('says no more meetings once they are over, the tasks still open', () => {
    expect(todaySummary(facts({ now: '16:00', open: many(2, 'Inbox'), meetings: [meeting('Demo', '14:00', '15:00')] }))[1]).toEqual({ kind: 'noMore' });
  });

  it('says a day longer than its length, and only then', () => {
    const over = { minutes: 570, none: 0, limit: 480 };
    expect(todaySummary(facts({ open: many(1, 'Inbox'), load: over }))[1]).toEqual({ kind: 'over', load: over });
    expect(todaySummary(facts({ open: many(1, 'Inbox'), load: { minutes: 120, none: 3, limit: 480 } }))).toHaveLength(1);
  });

  it('names five tasks or fewer, a P1 marked beside its name and said no more after', () => {
    const open = [task('Kira öde', 'Home', { p1: true }), task('Bankayı ara', 'İşler')];
    expect(todaySummary(facts({ open }))).toEqual([
      {
        kind: 'day',
        open: 2,
        done: 0,
        meetings: 0,
        left: 0,
        where: { places: [{ key: 'Home', name: 'Home', count: 1 }, { key: 'İşler', name: 'İşler', count: 1 }], more: 0 },
        named: [
          { title: 'Kira öde', ref: 'Kira öde', p1: true },
          { title: 'Bankayı ara', ref: 'Bankayı ara' },
        ],
      },
    ]);
    expect(todaySummary(facts({ open: many(5, 'İşler') }))[0]).toHaveProperty('named');
    expect(todaySummary(facts({ open: many(6, 'İşler') }))[0]).not.toHaveProperty('named');
  });

  it('with more than five tasks, names one or two P1s, counts more', () => {
    const two = [task('Fix login', 'Roadmap', { p1: true }), task('Pay rent', 'Home', { p1: true }), ...many(4, 'Home')];
    expect(todaySummary(facts({ open: two }))[1]).toEqual({ kind: 'p1', items: [{ title: 'Fix login', ref: 'Fix login' }, { title: 'Pay rent', ref: 'Pay rent' }], count: 2 });
    const three = many(6, 'Roadmap').map((each, i) => ({ ...each, p1: i < 3 }));
    expect(todaySummary(facts({ open: three }))[1]).toEqual({ kind: 'p1', items: [], count: 3 });
  });

  it('names what is on all day, two of them, and counts the rest', () => {
    const allDay = ['Bayram', 'Day off', 'Birthday'].map((title) => ({ title, ref: title }));
    expect(todaySummary(facts({ allDay }))).toContainEqual({ kind: 'allDay', items: allDay.slice(0, 2), more: 1 });
  });

  it('names one late task with its days, counts more, then the mentions', () => {
    const one = [{ title: 'Renew the passport', ref: 'p', day: '2026-12-04' }];
    expect(todaySummary(facts({ open: many(1, 'Inbox'), late: one, mentions: ['Eren on KLN-41'] })).slice(1)).toEqual([
      { kind: 'late', count: 1, one: { title: 'Renew the passport', ref: 'p', days: 3 } },
      { kind: 'mention', mention: 'Eren on KLN-41' },
    ]);
    const three = [...one, { title: 'b', ref: 'b', day: TODAY }, { title: 'c', ref: 'c', day: TODAY }];
    expect(todaySummary(facts({ open: many(1, 'Inbox'), late: three, mentions: ['a', 'b'] })).slice(1)).toEqual([
      { kind: 'late', count: 3 },
      { kind: 'mentions', count: 2 },
    ]);
  });

  it('once all is done, says so and tells tomorrow: its tasks, where they are, its meetings from the first', () => {
    const tomorrow = { open: [...many(5, 'İşler'), ...many(3, 'Qriva')], meetings: [meeting('Review', '11:00', undefined, '2026-12-08'), meeting('Sync', '09:30', undefined, '2026-12-08')] };
    expect(todaySummary(facts({ done: 14, meetings: [meeting('Standup', '09:00', '09:15')], tomorrow, names: 2 }))).toEqual([
      { kind: 'allDone', count: 14 },
      {
        kind: 'tomorrow',
        open: 8,
        where: { places: [{ key: 'İşler', name: 'İşler', count: 5 }, { key: 'Qriva', name: 'Qriva', count: 3 }], more: 0 },
        meetings: 2,
        first: '09:30',
      },
    ]);
  });

  it('names tomorrow’s tasks when they are few', () => {
    const tomorrow = { open: [task('Sözleşmeyi oku', 'İşler'), task('Teklif gönder', 'Qriva')], meetings: [] };
    expect(todaySummary(facts({ done: 4, tomorrow }))[1]).toMatchObject({
      kind: 'tomorrow',
      open: 2,
      named: [
        { title: 'Sözleşmeyi oku', ref: 'Sözleşmeyi oku' },
        { title: 'Teklif gönder', ref: 'Teklif gönder' },
      ],
    });
  });

  it('on a day with nothing, says so, what is late and an empty tomorrow', () => {
    expect(todaySummary(facts({ late: [{ title: 'a', ref: 'a', day: '2026-12-01' }, { title: 'b', ref: 'b', day: '2026-12-02' }] }))).toEqual([
      { kind: 'nothing' },
      { kind: 'late', count: 2 },
      { kind: 'tomorrow', open: 0, where: { places: [], more: 0 }, meetings: 0 },
    ]);
  });

  it('says how many cards wait on you after the mentions, before tomorrow, and nothing when none do', () => {
    expect(todaySummary(facts({ open: many(1, 'Inbox'), mentions: ['a', 'b'], waiting: 3 })).slice(-2)).toEqual([
      { kind: 'mentions', count: 2 },
      { kind: 'waiting', count: 3 },
    ]);
    expect(todaySummary(facts({ now: '18:00', waiting: 1 })).map((part) => part.kind)).toEqual(['nothing', 'waiting', 'tomorrow']);
    expect(todaySummary(facts({ open: many(1, 'Inbox'), waiting: 0 })).map((part) => part.kind)).not.toContain('waiting');
  });

  it('with only meetings today and all over, says no more meetings, then tomorrow', () => {
    expect(todaySummary(facts({ now: '18:00', meetings: [meeting('Demo', '14:00', '15:00')] })).map((part) => part.kind)).toEqual(['noMore', 'tomorrow']);
  });
});
