import { describe, expect, it } from 'vitest';
import { type Ahead, type TodayFacts, todaySummary } from './today-summary';

const TODAY = '2026-12-07';
const facts = (more: Partial<TodayFacts<string, string>> = {}): TodayFacts<string, string> => ({
  today: TODAY,
  now: '09:30',
  open: 0,
  done: 0,
  late: 0,
  meetings: 0,
  load: null,
  ahead: [],
  mentions: [],
  ...more,
});
const at = (day: string, time: string | undefined, title: string): Ahead<string> => ({ day, ...(time && { time }), title, ref: title });

describe('todaySummary', () => {
  it('says the day, its meetings and its load', () => {
    const load = { minutes: 570, none: 1, limit: 480 };
    expect(todaySummary(facts({ open: 6, meetings: 2, load }))).toEqual([{ kind: 'day', tasks: 6, meetings: 2, load }]);
  });

  it('names the next timed thing still to come today, past and untimed ones left out', () => {
    const ahead = [at(TODAY, '09:00', 'Past'), at(TODAY, undefined, 'Untimed'), at(TODAY, '15:00', 'Review'), at(TODAY, '10:00', 'Standup'), at('2026-12-08', '08:00', 'Tomorrow')];
    expect(todaySummary(facts({ open: 3, ahead }))[1]).toEqual({ kind: 'next', item: ahead[3] });
  });

  it('names nothing next when today has nothing timed left, though later days do', () => {
    expect(todaySummary(facts({ open: 2, ahead: [at(TODAY, '08:00', 'Past'), at('2026-12-08', '10:00', 'Later')] }))).toEqual([{ kind: 'day', tasks: 2, meetings: 0, load: null }]);
  });

  it('on a day with nothing, says so and names the first thing after it', () => {
    const ahead = [at('2026-12-10', '09:00', 'Dentist'), at('2026-12-09', undefined, 'Report'), at('2026-12-09', '16:00', 'Call')];
    expect(todaySummary(facts({ ahead }))).toEqual([{ kind: 'nothing' }, { kind: 'next', item: ahead[2] }]);
  });

  it('says all is done once nothing due today is open', () => {
    expect(todaySummary(facts({ done: 6, ahead: [at('2026-12-08', '10:00', 'Later')] }))).toEqual([{ kind: 'allDone', count: 6 }]);
  });

  it('says meetings alone when no task is due today', () => {
    expect(todaySummary(facts({ meetings: 2, ahead: [at(TODAY, '11:00', 'Sync')] }))).toEqual([
      { kind: 'day', tasks: 0, meetings: 2, load: null },
      { kind: 'next', item: at(TODAY, '11:00', 'Sync') },
    ]);
  });

  it('ends with what is late and one mention by itself, or how many', () => {
    expect(todaySummary(facts({ open: 1, late: 3, mentions: ['Eren on KLN-41'] })).slice(1)).toEqual([
      { kind: 'late', count: 3 },
      { kind: 'mention', mention: 'Eren on KLN-41' },
    ]);
    expect(todaySummary(facts({ mentions: ['a', 'b', 'c'] }))).toEqual([{ kind: 'nothing' }, { kind: 'mentions', count: 3 }]);
  });
});
