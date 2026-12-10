import { describe, expect, it } from 'vitest';
import { clockOfWords, dayInText, dayOfWords, minutesOfWords, readTyped, typedDue, withoutTyped } from './typed-day';

// Tuesday, 17 November 2026.
const today = '2026-11-17';
const day = (text: string) => dayInText(text, today)?.day ?? null;

describe('a day written in words', () => {
  it('is read from the words Todoist knows', () => {
    expect(day('today')).toBe('2026-11-17');
    expect(day('Tomorrow')).toBe('2026-11-18');
    expect(day('next week')).toBe('2026-11-23');
    expect(day('this weekend')).toBe('2026-11-21');
    expect(day('weekend')).toBe('2026-11-21');
    expect(day('next month')).toBe('2026-12-01');
    expect(day('in 3 days')).toBe('2026-11-20');
    expect(day('in a week')).toBe('2026-11-24');
    expect(day('in two weeks')).toBe('2026-12-01');
    expect(day('in 1 month')).toBe('2026-12-17');
    expect(day('2027-01-05')).toBe('2027-01-05');
  });

  it('takes a weekday as the next one, never today', () => {
    expect(day('wed')).toBe('2026-11-18');
    expect(day('fri')).toBe('2026-11-20');
    expect(day('Friday')).toBe('2026-11-20');
    expect(day('tue')).toBe('2026-11-24');
    expect(day('mon')).toBe('2026-11-23');
    expect(day('next fri')).toBe('2026-11-27');
    expect(day('next monday')).toBe('2026-11-23');
  });

  it('takes a date either way round, next year once it went by', () => {
    expect(day('dec 3')).toBe('2026-12-03');
    expect(day('3 dec')).toBe('2026-12-03');
    expect(day('December 3rd')).toBe('2026-12-03');
    expect(day('3rd of december')).toBe('2026-12-03');
    expect(day('nov 17')).toBe('2026-11-17');
    expect(day('nov 16')).toBe('2027-11-16');
    expect(day('jan 5 2028')).toBe('2028-01-05');
    expect(day('feb 29')).toBe('2028-02-29');
    expect(day('feb 30')).toBeNull();
    expect(day('apr 31 2027')).toBeNull();
  });

  it('is found in a name, with "on" before it, and not inside other words', () => {
    expect(dayInText('Call Ana on fri', today)).toEqual({ day: '2026-11-20', from: 9, to: 15 });
    expect(dayInText('Pay rent dec 1 please', today)).toEqual({ day: '2026-12-01', from: 9, to: 14 });
    for (const text of ['Fried rice', 'Sundays off', "Today's agenda", 'Monitor the logs', 'Decide', 'May I', 'Buy 3 dec']) {
      expect(day(text), text).toBe(text === 'Buy 3 dec' ? '2026-12-03' : null);
    }
  });

  it('takes the first day written, the longest where two start together', () => {
    expect(dayInText('next fri or tomorrow', today)).toEqual({ day: '2026-11-27', from: 0, to: 8 });
  });

  it('is a whole date box only when all of it is a day', () => {
    expect(dayOfWords('  dec 3 ', today)).toBe('2026-12-03');
    expect(dayOfWords('dec 3 x', today)).toBeNull();
    expect(dayOfWords('', today)).toBeNull();
  });

});

describe('a time and a length written in a box', () => {
  it('reads a time of day as the box takes it', () => {
    expect(['10', '9:30', '930', '15:00', '10am', '3:30 pm', '12am', '12pm', 'noon', '7 p.m.'].map(clockOfWords)).toEqual(['10:00', '09:30', '09:30', '15:00', '10:00', '15:30', '00:00', '12:00', '12:00', '19:00']);
    expect(['24:00', '9:75', '13pm', '0am', 'ten', ''].map(clockOfWords)).toEqual([null, null, null, null, null, null]);
  });

  it('reads how many minutes', () => {
    expect(['45', '45m', '45 min', '1h', '1h30', '1h 30m', '1.5h', '2 hours', '90 minutes'].map(minutesOfWords)).toEqual([45, 45, 45, 60, 90, 90, 90, 120, 90]);
    expect(['', 'h', 'soon', '0', '1h x'].map(minutesOfWords)).toEqual([null, null, null, null, null]);
  });
});

describe('what a task name says, as it is typed', () => {
  const read = (text: string, kept: string[] = []) => readTyped(text, today, kept);
  const values = (text: string) => Object.fromEntries(Object.entries(read(text)).map(([kind, words]) => [kind, words.value]));

  it('reads a day, a time, a length, a repeat and a priority, each where its words are', () => {
    const text = 'Standup every weekday 10am for 15m #Roadmap p2';
    expect(read(text)).toEqual({
      repeat: { value: 'every weekday', from: 8, to: 21 },
      time: { value: '10:00', from: 22, to: 26 },
      duration: { value: 15, from: 27, to: 34 },
      priority: { value: 2, from: 44, to: 46 },
    });
    expect(withoutTyped(text, read(text))).toBe('Standup #Roadmap');
    expect(values('Dentist fri at 3pm for 1h30 P1')).toEqual({ day: '2026-11-20', time: '15:00', duration: 90, priority: 1 });
  });

  it('reads a time as 10am, 10:30, at 3pm, 14:00 or at 10', () => {
    expect(['Call 10am', 'Call 10:30', 'Call at 3pm', 'Call 14:00', 'Call at 10', 'Call 7 p.m.', 'Call at 9:15 am'].map((text) => read(text).time?.value)).toEqual(['10:00', '10:30', '15:00', '14:00', '10:00', '19:00', '09:15']);
  });

  it('reads a length as for 45m, 45 min, 1h, 1h30 or for 2 hours', () => {
    expect(['Write for 45m', 'Write 45 min', 'Write 1h', 'Write 1h30', 'Write 1h 30m', 'Write for 2 hours', 'Write 1.5h', 'Write 90 minutes'].map((text) => read(text).duration?.value)).toEqual([45, 45, 60, 90, 90, 120, 90, 90]);
    // Longer than a working day, or shorter than five minutes, is no length.
    expect(read('Fly 14h').duration).toBeUndefined();
    expect(read('Wait 2 min').duration).toBeUndefined();
  });

  it('reads a repeat from every or daily, the most words that are a rule', () => {
    expect(values('Pay rent every 1st')).toEqual({ repeat: 'every 1st' });
    expect(values('Water every 3 days after done')).toEqual({ repeat: 'every 3 days after done' });
    expect(values('Sync every mon, thu 9:30')).toEqual({ repeat: 'every mon, thu', time: '09:30' });
    expect(values('Daily standup')).toEqual({ repeat: 'every day' });
    expect(values('Read every evening')).toEqual({});
  });

  it('does not misread a name', () => {
    for (const text of ['Room 10', 'Fix p4', 'Take 5 days off', 'Run 100m', 'Version 1.10', 'Score 3:1', 'Everyone in', 'Top10am']) expect(values(text), text).toEqual({});
  });

  it('leaves the words taken back as words, and reads no others in their place', () => {
    expect(values('Call Fri Motors')).toEqual({ day: '2026-11-20' });
    expect(read('Call Fri Motors', ['fri'])).toEqual({});
    expect(values('Call Fri Motors on mon')).toEqual({ day: '2026-11-20' });
    expect(read('Call Fri Motors on mon', ['fri']).day).toEqual({ value: '2026-11-23', from: 16, to: 22 });
  });

  it('keeps a name that is only what it says', () => {
    expect(withoutTyped('tomorrow', read('tomorrow'))).toBe('');
  });
});

describe('a task name in Turkish, as it is often dictated', () => {
  const read = (text: string) => readTyped(text, today);
  const values = (text: string) => Object.fromEntries(Object.entries(read(text)).map(([kind, words]) => [kind, words.value]));

  it('reads a day from its words and their endings', () => {
    const days = ['bugün', 'Yarın', 'yarına', 'haftaya', 'gelecek hafta', 'hafta sonu', 'bu haftasonu', 'gelecek ay', '3 gün sonra', 'bir hafta sonra', 'İki hafta sonra', '1 ay sonra'];
    expect(days.map(day)).toEqual(['2026-11-17', '2026-11-18', '2026-11-18', '2026-11-23', '2026-11-23', '2026-11-21', '2026-11-21', '2026-12-01', '2026-11-20', '2026-11-24', '2026-12-01', '2026-12-17']);
    const weekdays = ['çarşamba', 'Cuma', 'cumaya', "Cuma'ya", 'cuma günü', 'bu cuma', 'salı', 'pazartesiye', 'cumartesi', 'pazar', 'haftaya cuma'];
    expect(weekdays.map(day)).toEqual(['2026-11-18', '2026-11-20', '2026-11-20', '2026-11-20', '2026-11-20', '2026-11-20', '2026-11-24', '2026-11-23', '2026-11-21', '2026-11-22', '2026-11-27']);
    expect(['3 aralık', "3 Aralık'ta", '12 mayısta', '16 kasım', '5 ocak 2028'].map(day)).toEqual(['2026-12-03', '2026-12-03', '2027-05-12', '2027-11-16', '2028-01-05']);
  });

  it('reads a time with its "saat" or its ending, 1 to 6 unsaid as the afternoon', () => {
    const times = ['Ara saat 15.00', 'Ara saat 9:30', "Ara 3'te", "Ara 15.30'da", 'Ara saat üçte', 'Ara saat on birde', 'Ara saat 3 buçukta', "Ara saat 7'de", "Ara sabah 3'te", "Ara akşam 7'de", "Ara sabah 9'da", "Ara öğleden sonra 2'de", "Ara gece 11'de", "Ara gece 2'de"];
    expect(times.map((text) => read(text).time?.value)).toEqual(['15:00', '09:30', '15:00', '15:30', '15:00', '11:00', '15:30', '07:00', '03:00', '19:00', '09:00', '14:00', '23:00', '02:00']);
  });

  it('reads a length with its word', () => {
    const lengths = ['Yaz 2 saat', 'Yaz iki saat', 'Yaz 45 dakika', 'Yaz 45 dk', 'Yaz yarım saat', 'Yaz 1 saat 30 dakika', 'Yaz 1,5 saat', 'Yaz bir buçuk saat'];
    expect(lengths.map((text) => read(text).duration?.value)).toEqual([120, 120, 45, 45, 30, 90, 90, 90]);
  });

  it('reads a repeat as the English rule it is', () => {
    expect(values('Spor her gün')).toEqual({ repeat: 'every day' });
    expect(values('Plan her hafta')).toEqual({ repeat: 'every week' });
    expect(values('Rapor her pazartesi')).toEqual({ repeat: 'every mon' });
    expect(values("Toplantı her pazartesi ve perşembe saat 10'da")).toEqual({ repeat: 'every mon, thu', time: '10:00' });
    expect(values('Standup hafta içi her gün')).toEqual({ repeat: 'every weekday' });
    expect(values("Kira her ayın 1'i")).toEqual({ repeat: 'every 1st' });
    expect(values('Sula 3 günde bir')).toEqual({ repeat: 'every 3 days' });
  });

  it('leaves the name, and does not misread one', () => {
    const text = "Yarın saat 3'te Ahmet'i ara 1 saat";
    expect(values(text)).toEqual({ day: '2026-11-18', time: '15:00', duration: 60 });
    expect(withoutTyped(text, read(text))).toBe("Ahmet'i ara");
    for (const name of ['Pazarlama planı', 'Cumhuriyet', 'Saatçiye git', 'Yarınlar', 'Bugünkü işler', 'Ekim ayı raporu', 'On numara', 'Fiyat 15.00', 'Her ayakkabı']) expect(values(name), name).toEqual({});
  });
});

describe('the day a typed task goes on', () => {
  it('is the day written, else the one chosen', () => {
    expect(typedDue(readTyped('Call fri', today), '2026-11-18', today, '09:00')).toBe('2026-11-20');
    expect(typedDue(readTyped('Call', today), '2026-11-18', today, '09:00')).toBe('2026-11-18');
    expect(typedDue(readTyped('Call', today), null, today, '09:00')).toBeNull();
  });

  it('is a repeat’s first day from it', () => {
    expect(typedDue(readTyped('Report every fri', today), today, today, '09:00')).toBe('2026-11-20');
    expect(typedDue(readTyped('Plan every mon', today), null, today, '09:00')).toBe('2026-11-23');
  });

  it('is today for a time alone, tomorrow once it went by; a chosen day stays', () => {
    expect(typedDue(readTyped('Call 10am', today), null, today, '09:00')).toBe(today);
    expect(typedDue(readTyped('Call 10am', today), null, today, '10:00')).toBe('2026-11-18');
    expect(typedDue(readTyped('Call 10am', today), today, today, '11:00')).toBe(today);
  });
});
