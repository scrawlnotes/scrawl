import { describe, expect, it } from 'vitest';
import { firstDay, nextDay, parseRepeat, repeatOf, repeatsBetween } from './repeat';

const rule = (text: string) => {
  const read = parseRepeat(text);
  if (!read) throw new Error(`not a rule: ${text}`);
  return read;
};

describe('a repeat rule’s words', () => {
  it('reads each way of the table and writes it one way', () => {
    const cases: [string, string][] = [
      ['every day', 'every day'],
      ['Daily', 'every day'],
      ['every weekday', 'every weekday'],
      ['every week', 'every week'],
      ['weekly', 'every week'],
      ['every mon', 'every mon'],
      ['every Monday, Thursday', 'every mon, thu'],
      ['every thu and mon', 'every mon, thu'],
      ['every 2 weeks', 'every 2 weeks'],
      ['every other week', 'every 2 weeks'],
      ['every 2 weeks on mon', 'every 2 weeks on mon'],
      ['every month', 'every month'],
      ['monthly', 'every month'],
      ['every 15th', 'every 15th'],
      ['every 1st', 'every 1st'],
      ['every 22nd', 'every 22nd'],
      ['every last day', 'every last day'],
      ['every 2nd tue', 'every 2nd tue'],
      ['every second Tuesday', 'every 2nd tue'],
      ['every last fri', 'every last fri'],
      ['every month on the 2nd tue', 'every 2nd tue'],
      ['every 3 months on the 15th', 'every 3 months on the 15th'],
      ['every year', 'every year'],
      ['yearly', 'every year'],
      ['every 3 days after done', 'every 3 days after done'],
      ['every week after done', 'every week after done'],
    ];
    for (const [typed, kept] of cases) expect([typed, repeatOf(typed)]).toEqual([typed, kept]);
  });

  it('is nothing for what is not a rule', () => {
    for (const typed of ['', 'every', 'every 0 days', 'every fun', 'every 32nd', 'every mon after done', 'every 15th after done', 'every 5th mon', 'tomorrow', 'every day on mon']) expect([typed, parseRepeat(typed)]).toEqual([typed, null]);
  });
});

describe('the day a repeating task goes to as it is done', () => {
  // Friday 4 December 2026.
  const TODAY = '2026-12-04';

  it('is the rule’s first day after today: missed ones do not pile up', () => {
    expect(nextDay(rule('every day'), '2026-12-01', TODAY)).toBe('2026-12-05');
    expect(nextDay(rule('every weekday'), TODAY, TODAY)).toBe('2026-12-07');
    expect(nextDay(rule('every fri'), TODAY, TODAY)).toBe('2026-12-11');
    expect(nextDay(rule('every mon, thu'), '2026-11-30', TODAY)).toBe('2026-12-07');
    expect(nextDay(rule('every week'), '2026-12-02', TODAY)).toBe('2026-12-09');
    expect(nextDay(rule('every 2 weeks'), '2026-11-20', TODAY)).toBe('2026-12-18');
    expect(nextDay(rule('every 2 weeks on mon'), '2026-11-23', TODAY)).toBe('2026-12-07');
  });

  it('goes past the day it was for when it is done early', () => {
    expect(nextDay(rule('every fri'), '2026-12-11', TODAY)).toBe('2026-12-18');
    expect(nextDay(rule('every day'), '2026-12-06', TODAY)).toBe('2026-12-07');
  });

  it('keeps a month’s date, or its last day when it has not that date', () => {
    expect(nextDay(rule('every month'), '2026-12-04', TODAY)).toBe('2027-01-04');
    expect(nextDay(rule('every 31st'), '2027-01-31', '2027-01-31')).toBe('2027-02-28');
    expect(nextDay(rule('every 31st'), '2027-02-28', '2027-02-28')).toBe('2027-03-31');
    expect(nextDay(rule('every last day'), '2027-02-28', '2027-02-28')).toBe('2027-03-31');
    expect(nextDay(rule('every 3 months on the 15th'), '2026-11-15', TODAY)).toBe('2027-02-15');
  });

  it('finds the month’s second Tuesday and its last Friday', () => {
    expect(nextDay(rule('every 2nd tue'), '2026-12-08', '2026-12-08')).toBe('2027-01-12');
    expect(nextDay(rule('every last fri'), '2026-12-25', '2026-12-25')).toBe('2027-01-29');
    expect(nextDay(rule('every 1st mon'), '2026-11-02', TODAY)).toBe('2026-12-07');
  });

  it('keeps the 29th of February to the 28th in a year without it', () => {
    expect(nextDay(rule('every year'), '2028-02-29', '2028-02-29')).toBe('2029-02-28');
    expect(nextDay(rule('every year'), TODAY, TODAY)).toBe('2027-12-04');
  });

  it('counts after done from the day it is done', () => {
    expect(nextDay(rule('every 3 days after done'), '2026-11-20', TODAY)).toBe('2026-12-07');
    expect(nextDay(rule('every month after done'), '2026-10-01', '2027-01-31')).toBe('2027-02-28');
  });
});

describe('a rule’s days', () => {
  it('starts on its first day from today, today itself when it falls on it', () => {
    expect(firstDay(rule('every fri'), '2026-12-04')).toBe('2026-12-04');
    expect(firstDay(rule('every mon'), '2026-12-04')).toBe('2026-12-07');
    expect(firstDay(rule('every weekday'), '2026-12-05')).toBe('2026-12-07');
  });

  it('gives the days ahead to show faintly, none after done', () => {
    expect(repeatsBetween(rule('every weekday'), '2026-12-04', '2026-11-30', '2026-12-13')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(repeatsBetween(rule('every 3 days after done'), '2026-12-04', '2026-11-30', '2026-12-31')).toEqual([]);
  });
});
