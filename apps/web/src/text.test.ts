import { afterEach, expect, test } from 'vitest';
import { clockText, clockTime, setTwelveHours } from './text';

afterEach(() => setTwelveHours(false));

test('a time is written as the device has it, 24 hours or 12', () => {
  expect(clockText('14:30')).toBe('14:30');
  setTwelveHours(true);
  const said = (time: string) => clockText(time).replace(/\s/, ' ');
  expect(['00:05', '09:00', '12:00', '14:30', '24:00'].map(said)).toEqual(['12:05 AM', '9:00 AM', '12:00 PM', '2:30 PM', '12:00 AM']);
  expect(clockTime(new Date(2026, 11, 31, 20, 15).getTime()).replace(/\s/, ' ')).toBe('8:15 PM');
});
