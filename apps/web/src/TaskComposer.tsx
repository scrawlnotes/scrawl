import {
  addDays,
  clockOfWords,
  dayOfWords,
  firstDay,
  listName,
  ordinal,
  parseRepeat,
  readTyped,
  repeatOf,
  repeatText,
  MAX_MINUTES,
  MIN_MINUTES,
  minutesOfWords,
  type NewTask,
  type Priority,
  type Record as CollectionRecord,
  spaceOf,
  type TaskRecord,
  typedDue,
  type TypedTask,
  type TypedWords,
  withoutTyped,
} from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pageBox, pageWindow } from './device';
import { listCrumb, type MenuItem, placesShown, type TaskPlaceChoice } from './dialogs';
import { AttachButton, type DescriptionHost, DescriptionField } from './Description';
import { AtPop, atWord, LabelDot, LabelPop, useAtLabels, withoutWord } from './labels';
import { Icon, type IconName } from './Icon';
import { listLabel, spaceLabel } from './items';
import { MonthDays, monthOf, WeekInitials } from './MonthGrid';
import { priorityItems } from './PhoneTasks';
import { lengthWords, nextWeek, RecordPicker, RepeatMark, repeatWords, TitleField, toDate, whenWords } from './Tasks';
import { clockText } from './text';

// Adding a task on a computer, after the List, add views of the Upcoming mockups: its name and
// description, then chips for its date, priority and record, and at the foot the list it goes in,
// Cancel and Add task. The date opens the quick days and the month, so that any day can be set; the
// list opens every list and section of every space, found by typing.

/** A day as a date: `Mon, Oct 19`, with its year when it is not this year's. */
export function dateWords(day: string, today: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return toDate(day).toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** A day on a chip: Today, Tomorrow, else the date. */
const chipDay = (day: string, today: string) => (day === today ? t('day.today') : day === addDays(today, 1) ? t('day.tomorrow') : dateWords(day, today));

const weekday = (day: string) => toDate(day).toLocaleDateString(locale(), { weekday: 'short' });

/** Where a task goes, as its button says it: its list, and its section after it. */
export function placeName(places: TaskPlaceChoice[], list: string, section: string | null): string {
  const name = listLabel(list);
  const sectionName = section ? places.find((p) => p.list === list && p.section === section)?.label : undefined;
  return sectionName ? `${name} · ${sectionName}` : name;
}

/**
 * Where a picker opens: under the button that opened it, or over it where there is more room
 * below than it needs; as high as it needs, at most, and never off the window.
 */
export function usePopPlace(anchor: HTMLElement, width: number, tall: number): CSSProperties | null {
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const button = pageBox(anchor);
      const page = pageWindow();
      const below = page.height - button.bottom - 12;
      const above = button.top - 12;
      const up = below < tall && above > below;
      const left = Math.max(8, Math.min(button.left, page.width - width - 8));
      setPlace({ left, width, maxHeight: Math.min(tall, up ? above : below), ...(up ? { bottom: page.height - button.top + 4 } : { top: button.bottom + 4 }) });
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [anchor, width, tall]);
  return place;
}

/** A press anywhere but on the picker or the button that opened it closes the picker. */
export function useAway(pop: RefObject<HTMLElement | null>, anchor: HTMLElement, onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const away = (event: globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (!pop.current?.contains(target) && !anchor.contains(target)) latest.current();
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [pop, anchor]);
}

/**
 * A day, picked under the button that opened it, after Todoist's: a box to type it in ("dec 3",
 * "fri"), the day set in it and chosen, so that typing replaces it; then the quick days, each with
 * its day, Later this week only while two days on is before Saturday and This weekend only on a
 * weekday; then the months one under the other, scrolled through, the one at the top named above
 * them. What is set is lit; nothing is when `current` is left out, as for moving many at once.
 * With `onTime`, Time at its foot opens the time and the length in its place (design/day-planning.md 2.2);
 * with `onRepeat`, Repeat beside it the rules made from its day (4.2).
 */
export function DatePop({ anchor, current, today, time, duration, onTime, repeat, onRepeat, onPick, onClose }: {
  anchor: HTMLElement;
  current?: string | null;
  today: string;
  time?: string | null;
  duration?: number | null;
  /** A time and a length saved, with the day they go on: today's for a time where none was set. */
  onTime?: (day: string | null, time: string | null, duration: number | null) => void;
  /** Its rule, in its one spelling. */
  repeat?: string | null;
  /** A rule picked, or null for Never: it applies at once. */
  onRepeat?: (rule: string | null) => void;
  onPick: (day: string | null) => void;
  onClose: () => void;
}) {
  const pop = useRef<HTMLDivElement>(null);
  const place = usePopPlace(anchor, 280, 520);
  const [panel, setPanel] = useState<'time' | 'repeat' | null>(null);
  const [first] = useState(() => (current ? shortDay(current, today) : ''));
  const [typed, setTyped] = useState(first);
  useAway(pop, anchor, onClose);
  // What is typed is read once it is not what the box opened with: "Nov 16", set and gone by, is not next year's.
  const changed = typed.trim() !== first;
  const found = changed ? dayOfWords(typed, today) : null;
  const quick = (icon: IconName, label: string, day: string | null, side: string) => (
    <button type="button" className={day === current ? 'opt on' : 'opt'} aria-pressed={day === current} onClick={() => onPick(day)}>
      <Icon name={icon} />
      <span>{label}</span>
      <small>{side}</small>
    </button>
  );
  const tomorrow = addDays(today, 1);
  const later = addDays(today, 2);
  const day = toDate(today).getDay();
  const saturday = addDays(today, 6 - day);
  const monday = nextWeek(today);
  return createPortal(
    <div
      ref={pop}
      className="pick-pop day-pop"
      role="dialog"
      aria-label={t('tasks.date')}
      style={place ?? { opacity: 0 }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        if (panel) setPanel(null);
        else onClose();
      }}
    >
      {panel === 'repeat' && onRepeat ? (
        <RepeatPanel
          day={current ?? today}
          today={today}
          repeat={repeat ?? null}
          onPick={(rule) => {
            onRepeat(rule);
            setPanel(null);
          }}
        />
      ) : panel === 'time' && onTime ? (
        <TimePanel
          day={current ?? today}
          today={today}
          time={time ?? null}
          duration={duration ?? null}
          onSave={(at, length) => {
            onTime(at ? (current ?? today) : (current ?? null), at, length);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      ) : (
        <>
      <input
        className="day-type"
        autoFocus
        value={typed}
        placeholder={t('tasks.typeDate')}
        aria-label={t('tasks.typeDate')}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (found) onPick(found);
          else if (!changed) onClose();
        }}
      />
      {found && (
        <button type="button" className="opt found" onClick={() => onPick(found)}>
          <Icon name="calendar" />
          <span>{dateWords(found, today)}</span>
          <small>↵</small>
        </button>
      )}
      <div className="quick">
        {current !== today && quick('sun', t('day.today'), today, weekday(today))}
        {quick('rise', t('day.tomorrow'), tomorrow, weekday(tomorrow))}
        {day >= 1 && day <= 3 && quick('laterWeek', t('tasks.laterThisWeek'), later, weekday(later))}
        {day >= 1 && day <= 5 && quick('weekend', t('tasks.thisWeekend'), saturday, weekday(saturday))}
        {quick('week', t('tasks.nextWeek'), monday, dateWords(monday, today))}
        {quick('noDate', t('tasks.noDate'), null, '')}
      </div>
      <MonthScroll today={today} current={current ?? null} onPick={onPick} />
      {onTime && (
        <div className="day-foot">
          <button type="button" className={time || duration ? 'on' : undefined} onClick={() => setPanel('time')}>
            <Icon name="clock" />
            <span>{time || duration ? [time && clockText(time), duration && lengthWords(duration)].filter(Boolean).join(' · ') : t('tasks.time')}</span>
          </button>
          {onRepeat && (
            <button type="button" className={repeat ? 'on' : undefined} onClick={() => setPanel('repeat')}>
              <Icon name="repeat" />
              <span>{repeat ? repeatWords(repeat) : t('tasks.repeat')}</span>
            </button>
          )}
        </div>
      )}
        </>
      )}
    </div>,
    document.body,
  );
}

/** Every quarter of an hour, as the time list gives them. */
const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`);
/** The lengths there are buttons for; any other is typed. */
const LENGTHS = [15, 30, 45, 60, 90, 120, 180];

/**
 * A task's time and length, in the date picker's place, as Todoist's: the time typed ("10", "9:30",
 * "3pm") or picked from the quarters, opened at the one set or at 09:00; the length None, one of the
 * buttons or typed in Other. Save keeps both; an empty box is no time.
 */
function TimePanel({ day, today, time, duration, onSave, onCancel }: {
  day: string;
  today: string;
  time: string | null;
  duration: number | null;
  onSave: (time: string | null, duration: number | null) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState(time ? clockText(time) : '');
  const [length, setLength] = useState(duration);
  const [other, setOther] = useState(duration && !LENGTHS.includes(duration) ? lengthWords(duration) : '');
  const clock = typed.trim() ? clockOfWords(typed) : null;
  const otherMinutes = other.trim() ? minutesOfWords(other) : null;
  const otherBad = other.trim() !== '' && (otherMinutes === null || otherMinutes < MIN_MINUTES || otherMinutes > MAX_MINUTES);
  const bad = (typed.trim() !== '' && !clock) || otherBad;
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const at = list.current?.querySelector<HTMLElement>('.on') ?? list.current?.children[36];
    if (at instanceof HTMLElement) list.current!.scrollTop = at.offsetTop - list.current!.offsetTop;
  }, []);
  const save = () => !bad && onSave(clock, length);
  return (
    <div className="time-pop">
      <div className="time-head">
        <Icon name="clock" />
        {t('tasks.time')} <span>· {dateWords(day, today)}</span>
      </div>
      <label className={typed.trim() && !clock ? 'time-box bad' : 'time-box'}>
        <input
          autoFocus
          value={typed}
          aria-label={t('tasks.time')}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            save();
          }}
        />
        <small>{t('tasks.typeOrPick')}</small>
      </label>
      <div ref={list} className="times" role="listbox" aria-label={t('tasks.time')}>
        {QUARTERS.map((quarter) => (
          <button key={quarter} type="button" role="option" aria-selected={quarter === clock} className={quarter === clock ? 'on' : undefined} onClick={() => setTyped(clockText(quarter))}>
            {clockText(quarter)}
            {quarter === clock && <Icon name="check" />}
          </button>
        ))}
      </div>
      <div className="lab">{t('tasks.duration')}</div>
      <div className="durs">
        <button type="button" className={length === null && !other.trim() ? 'on' : undefined} onClick={() => (setLength(null), setOther(''))}>
          {t('tasks.noLength')}
        </button>
        {LENGTHS.map((minutes) => (
          <button key={minutes} type="button" className={length === minutes && !other.trim() ? 'on' : undefined} onClick={() => (setLength(minutes), setOther(''))}>
            {lengthWords(minutes)}
          </button>
        ))}
        <input
          className={otherBad ? 'bad' : other.trim() ? 'on' : undefined}
          value={other}
          placeholder={t('tasks.otherLength')}
          aria-label={t('tasks.otherLength')}
          onChange={(event) => {
            setOther(event.target.value);
            const minutes = minutesOfWords(event.target.value);
            if (minutes !== null && minutes >= MIN_MINUTES && minutes <= MAX_MINUTES) setLength(minutes);
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            save();
          }}
        />
      </div>
      <div className="btns">
        <button type="button" className="ghost" onClick={onCancel}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={bad} onClick={save}>
          {t('tasks.save')}
        </button>
      </div>
    </div>
  );
}

/** A rule there is a choice for, with its words and what is said beside them. */
export interface RepeatChoice {
  rule: string;
  label: string;
  side?: string;
}

const NTH_WORDS = { 1: 'tasks.repeatFirst', 2: 'tasks.repeatSecond', 3: 'tasks.repeatThird', 4: 'tasks.repeatFourth', [-1]: 'tasks.repeatLast' } as const;

/**
 * The rules a task's day makes (design/day-planning.md 4.2): every day, every weekday, its weekday
 * each week, its date and its nth weekday each month (the last one from the 29th on), its date each year.
 */
export function repeatChoices(day: string): RepeatChoice[] {
  const date = toDate(day);
  const weekday = date.getDay();
  const week = Math.ceil(date.getDate() / 7);
  const nth = (week <= 4 ? week : -1) as keyof typeof NTH_WORDS;
  const name = date.toLocaleDateString(locale(), { weekday: 'long' });
  return [
    { rule: 'every day', label: t('tasks.repeatDay') },
    { rule: 'every weekday', label: t('tasks.repeatWeekday'), side: t('tasks.repeatMonFri') },
    { rule: repeatText({ unit: 'week', every: 1, days: [weekday] }), label: t('tasks.repeatWeekOn', { day: name }) },
    { rule: repeatText({ unit: 'month', every: 1, date: date.getDate() }), label: t('tasks.repeatMonthOn', { date: ordinal(date.getDate()) }) },
    { rule: repeatText({ unit: 'month', every: 1, nth, weekday }), label: t('tasks.repeatMonthOnNth', { nth: t(NTH_WORDS[nth]), day: name }) },
    { rule: 'every year', label: t('tasks.repeatYearOn', { date: date.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) }) },
  ];
}

/**
 * A task's rule, in the date picker's place: the rules its day makes, the one set ticked; Custom…
 * to type one, read as it is typed and said when it is not one; Never when it repeats.
 */
function RepeatPanel({ day, today, repeat, onPick }: { day: string; today: string; repeat: string | null; onPick: (rule: string | null) => void }) {
  const choices = repeatChoices(day);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const found = typed.trim() ? repeatOf(typed) : null;
  const option = (rule: string, label: string, side?: string) => (
    <button key={rule} type="button" className={rule === repeat ? 'opt on' : 'opt'} aria-pressed={rule === repeat} onClick={() => onPick(rule)}>
      <span>{label}</span>
      {rule === repeat ? <Icon name="check" /> : side && <small>{side}</small>}
    </button>
  );
  return (
    <div className="time-pop repeat-pop">
      <div className="time-head">
        <Icon name="repeat" />
        {t('tasks.repeat')} <span>· {t('tasks.repeatFrom', { day: dateWords(day, today) })}</span>
      </div>
      {choices.map((choice) => option(choice.rule, choice.label, choice.side))}
      {repeat && !choices.some((choice) => choice.rule === repeat) && option(repeat, repeatWords(repeat))}
      {typing ? (
        <>
          <input
            className={typed.trim() && !found ? 'day-type bad' : 'day-type'}
            autoFocus
            value={typed}
            placeholder={t('tasks.repeatHint')}
            aria-label={t('tasks.repeatCustom')}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              if (found) onPick(found);
            }}
          />
          {found ? (
            <button type="button" className="opt found" onClick={() => onPick(found)}>
              <Icon name="repeat" />
              <span>{repeatWords(found)}</span>
              <small>↵</small>
            </button>
          ) : (
            typed.trim() && <p className="repeat-bad">{t('tasks.repeatNotRule')}</p>
          )}
        </>
      ) : (
        <button type="button" className="opt" onClick={() => setTyping(true)}>
          <span>{t('tasks.repeatCustom')}</span>
          <small>{t('tasks.repeatHint')}</small>
        </button>
      )}
      {repeat && (
        <>
          <div className="sep" />
          <button type="button" className="opt" onClick={() => onPick(null)}>
            <Icon name="noDate" />
            <span>{t('tasks.repeatNever')}</span>
          </button>
        </>
      )}
    </div>
  );
}

/** A day as the date box shows it: `Nov 17`, with its year when it is not this year's. */
const shortDay = (day: string, today: string) =>
  toDate(day).toLocaleDateString(locale(), { month: 'short', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });

/**
 * The months from this week, or from the day set's when it went by, a year on and past the day set:
 * one under the other, scrolled through. Above them the one at the top, with ‹ and › to the one
 * before and after it and the dot back to this month; it opens at the day set's.
 */
function MonthScroll({ today, current, onPick }: { today: string; current: string | null; onPick: (day: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const from = current && current < today ? current : today;
  const first = monthOf(from);
  // The first month starts at the week of the first day shown.
  const week = addDays(from, -((toDate(from).getDay() + 6) % 7));
  const index = (day: string) => {
    const month = monthOf(day);
    return (month.getFullYear() - first.getFullYear()) * 12 + month.getMonth() - first.getMonth();
  };
  const months = Array.from({ length: Math.max(13, current ? index(current) + 3 : 0) }, (_, i) => new Date(first.getFullYear(), first.getMonth() + i, 1));
  const [top, setTop] = useState(() => (current ? index(current) : 0));
  // A month's days, under its name: gone to, its name goes up out of sight, as it is said above.
  const daysOf = () => [...(box.current?.querySelectorAll<HTMLElement>(':scope > div > .g') ?? [])];
  const go = (i: number, smooth = true) => {
    const days = daysOf()[i];
    if (days) box.current!.scrollTo({ top: days.offsetTop, behavior: smooth ? 'smooth' : 'auto' });
  };
  // It opens at the day set's month, the day itself in sight.
  useLayoutEffect(() => {
    go(top, false);
    const scroll = box.current!;
    const on = scroll.querySelector<HTMLElement>('button.on');
    if (on && on.offsetTop + on.offsetHeight > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = on.offsetTop + on.offsetHeight - scroll.clientHeight;
  }, []);
  // The month named is the last whose days start at the top or above it.
  const onScroll = () => {
    const at = box.current!.scrollTop + 8;
    setTop(Math.max(0, daysOf().filter((days) => days.offsetTop <= at).length - 1));
  };
  const year = today.slice(0, 4);
  return (
    <div className="mini-cal">
      <div className="mh">
        {months[top]!.toLocaleDateString(locale(), { month: 'short', year: 'numeric' })}
        <span>
          <button type="button" aria-label={t('phone.previousMonth')} title={t('phone.previousMonth')} disabled={top === 0} onClick={() => go(top - 1)}>
            <Icon name="back" />
          </button>
          <button type="button" aria-label={t('day.today')} title={t('day.today')} onClick={() => go(index(today))}>
            <span className="dot" />
          </button>
          <button type="button" aria-label={t('phone.nextMonth')} title={t('phone.nextMonth')} disabled={top === months.length - 1} onClick={() => go(top + 1)}>
            <Icon name="chevron" />
          </button>
        </span>
      </div>
      <WeekInitials />
      <div ref={box} className="mini-scroll" onScroll={onScroll}>
        {months.map((month, i) => (
          <div key={i}>
            {i > 0 && (
              <div className="ml">
                {month.toLocaleDateString(locale(), { month: 'short', ...(String(month.getFullYear()) !== year && { year: 'numeric' }) })}
              </div>
            )}
            <MonthDays month={month} today={today} current={current} week={i === 0 ? week : undefined} onPick={onPick} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The list a task goes in, picked under the button that opened it, after the Add, list view of the
 * Upcoming mockups: every list of every space, each space's under its name, the personal one first
 * with Inbox at its top; a list's sections under it. A list shows the folders it is in, so that two
 * of the same name are told apart. Typing finds a list by its name or its folders, or a section.
 */
export function PlacePop({ anchor, places, current, onPick, onClose }: {
  anchor: HTMLElement;
  places: TaskPlaceChoice[];
  current: { list: string; section: string | null };
  onPick: (place: TaskPlaceChoice) => void;
  onClose: () => void;
}) {
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const place = usePopPlace(anchor, 320, 380);
  const [typed, setTyped] = useState('');
  const [at, setAt] = useState<number | null>(null);
  useAway(pop, anchor, onClose);

  const shown = placesShown(places, typed);
  const isCurrent = (p: TaskPlaceChoice) => p.list === current.list && p.section === current.section;
  const selected = Math.min(at ?? Math.max(0, shown.findIndex(isCurrent)), shown.length - 1);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected, typed]);

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') setAt(Math.min(selected + 1, shown.length - 1));
    else if (event.key === 'ArrowUp') setAt(Math.max(selected - 1, 0));
    else if (event.key === 'Enter') {
      if (shown[selected]) onPick(shown[selected]);
    } else if (event.key === 'Escape' || event.key === 'Tab') onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  let group: string | null | undefined;
  const rows = shown.flatMap((p, i) => {
    const out: ReactElement[] = [];
    const space = spaceOf(p.list);
    if (space !== group) {
      group = space;
      out.push(
        <div key={`group:${space ?? ''}`} className="group" role="presentation">
          {spaceLabel(space)}
        </div>,
      );
    }
    const crumb = p.section === null ? listCrumb(p.list) : '';
    out.push(
      <button
        key={`${p.list}\n${p.section ?? ''}`}
        type="button"
        role="option"
        className={p.section === null ? 'folder' : 'sub'}
        aria-selected={i === selected}
        tabIndex={-1}
        onMouseDown={(event) => event.preventDefault()}
        onMouseMove={() => i !== selected && setAt(i)}
        onClick={() => onPick(p)}
      >
        {p.section === null && <Icon name="tasks" />}
        <span className="nm">{p.section === null ? listName(p.list) : p.label}</span>
        {crumb && <small className="crumb">{crumb}</small>}
        {isCurrent(p) && <span className="here">✓</span>}
      </button>,
    );
    return out;
  });

  return createPortal(
    <div ref={pop} className="lbl-picker folder-pop place-pop" style={place ?? { opacity: 0 }}>
      <input
        className="lbl-search"
        autoFocus
        placeholder={t('tasks.findPlace')}
        aria-label={t('tasks.findPlace')}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setAt(0);
        }}
        onKeyDown={onKey}
      />
      <div ref={list} className="choices folder-groups" role="listbox" aria-label={t('moveTask.places')}>
        {rows}
        {shown.length === 0 && <p>{t('moveTask.none')}</p>}
      </div>
    </div>,
    document.body,
  );
}

/** How many lists the `#` list under a name shows at most. */
const HASH_ROWS = 8;

/**
 * `#` in a task's name (design/day-planning.md 5.2), as `@` is for labels: typing `#` at the start
 * of a word opens the task lists of every space under the name, narrowed by what follows it. Enter,
 * Tab or a click sends the task to the list and takes `#word` out of the name; Esc closes the list and
 * leaves the word, as a space after it does. Give the field `onSelect={hash.track}`, call
 * `hash.keyDown` in its keys, and show `hash.list`.
 */
export function useHashLists({ field, value, onValue, places, onPick, inline = false }: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onValue: (value: string) => void;
  places: TaskPlaceChoice[];
  onPick: (place: TaskPlaceChoice) => void;
  /** On a phone the list is under the name, in the sheet, not over everything. */
  inline?: boolean;
}) {
  const [caret, setCaret] = useState<number | null>(null);
  const [closedAt, setClosedAt] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const element = field.current;
  const live = element && document.activeElement === element ? element.selectionStart : caret;
  const word = live === null ? null : atWord(value, Math.min(live, value.length), '#');
  const query = word?.query.toLowerCase() ?? '';
  const named = (p: TaskPlaceChoice) => listName(p.list).toLowerCase();
  // The ones that start with what is typed first, then as the places come: the personal space first.
  const rows = places
    .filter((p) => p.section === null && named(p).includes(query))
    .sort((a, b) => Number(named(b).startsWith(query)) - Number(named(a).startsWith(query)))
    .slice(0, HASH_ROWS);
  const open = word !== null && closedAt !== word.start && rows.length > 0;
  const shown = Math.min(at, rows.length - 1);

  const pick = (row: TaskPlaceChoice) => {
    if (!word || live === null) return;
    const next = withoutWord(value, word.start, Math.min(live, value.length));
    onValue(next.text);
    onPick(row);
    setAt(0);
    setCaret(next.caret);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(next.caret, next.caret);
    });
  };
  /** The field's keys, while the list is open; true when one was the list's. */
  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const last = rows.length - 1;
      setAt(event.key === 'ArrowDown' ? (shown >= last ? 0 : shown + 1) : shown <= 0 ? last : shown - 1);
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      pick(rows[shown]!);
    } else if (event.key === 'Escape') {
      setClosedAt(word!.start);
    } else return false;
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const track = (event: { currentTarget: HTMLTextAreaElement }) => {
    setCaret(event.currentTarget.selectionStart);
    setAt(0);
  };
  const items = rows.map((row, index) => (
    <button
      key={row.list}
      type="button"
      role="option"
      aria-selected={index === shown}
      tabIndex={-1}
      className={index === shown ? 'at' : undefined}
      // The name keeps the keyboard.
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={inline ? undefined : () => setAt(index)}
      onClick={() => pick(row)}
    >
      <Icon name="tasks" />
      <span className="nm">{listName(row.list)}</span>
      <small>{spaceLabel(spaceOf(row.list))}</small>
    </button>
  ));
  const list = open ? (
    inline ? (
      <div className="lbl-at inline" role="listbox" aria-label={t('tasks.lists')}>
        {items}
      </div>
    ) : (
      <AtPop field={field} label={t('tasks.lists')}>
        {items}
      </AtPop>
    )
  ) : null;
  return { keyDown, track, list, open };
}

/** A name being typed with the words read in it lit (design/day-planning.md 5.2), laid over the field. */
export function TypedMarks({ title, read }: { title: string; read: TypedTask }) {
  const marks: TypedWords<unknown>[] = Object.values(read).sort((a, b) => a.from - b.from);
  if (marks.length === 0) return null;
  return (
    <div className="tt-mark" aria-hidden>
      {marks.map((words, i) => (
        <span key={words.from}>
          {title.slice(i === 0 ? 0 : marks[i - 1]!.to, words.from)}
          <mark>{title.slice(words.from, words.to)}</mark>
        </span>
      ))}
      {title.slice(marks[marks.length - 1]!.to)}
    </div>
  );
}

/** The words of readings taken back, small letters, to stay words: a chip's × or a pick over them. */
export const wordsOf = (title: string, ...found: (TypedWords<unknown> | undefined)[]): string[] =>
  found.flatMap((words) => (words ? [title.slice(words.from, words.to).toLowerCase()] : []));

/** The time of day now, `HH:MM`: a time alone in a name is today's until then. */
export const clockNow = () => new Date().toTimeString().slice(0, 5);

// An add row open, and what is typed in it, outlive the view: another tab gone to and back, it is all
// as it was left. Cancel forgets it; a task added leaves the row empty. The page loaded again starts afresh.
const kept = new Map<string, unknown>();

/** As useState, but kept under `key` for the next time the view is made. */
export function useKept<T>(key: string | null, initial: T): [T, (next: T | ((was: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => (key !== null && kept.has(key) ? (kept.get(key) as T) : initial));
  useEffect(() => {
    if (key !== null) kept.set(key, value);
  }, [key, value]);
  return [value, setValue];
}

/** Forgets all kept under keys that start so. */
export function forgetKept(prefix: string) {
  for (const key of kept.keys()) if (key.startsWith(prefix)) kept.delete(key);
}

/** Where adding starts: the day set, and the list and section it goes in. */
export interface ComposerStart {
  due: string | null;
  list: string;
  section: string | null;
  /** In a filtered list, what a new task starts with so that it shows there. */
  priority?: Priority;
  labels?: string[];
  assignee?: NewTask['assignee'];
}

/**
 * A new task, typed where it will show: its name and description, its date, priority, labels and
 * record as chips with Attach after them, the list it goes in, Cancel and Add task. Add task, or Enter
 * in the name or the description, adds it and keeps the row open in the same list and section for the
 * next one, its date, priority and labels back to what the row opened with; Ctrl+Enter is a new line in the description. `@` in the name puts a label on it, `#` sends
 * it to a list, and a day, a time, a length, a repeat or a priority written in it ("Standup every
 * weekday 10am for 15m p2") goes to its chip, lit in the name and gone from it as it is added; a pick
 * over it, or the chip's ×, leaves those words as they are. A record is one of the list's space, as a
 * task's links do not reach another space.
 */
export function TaskComposer({ keep, start, today, places, recordChoices, recordName, menu, description: host, onAdd, onClose: close }: {
  /** Where what is typed is kept while the view is away: the same for the same row. */
  keep?: string;
  start: ComposerStart;
  today: string;
  places: TaskPlaceChoice[];
  recordChoices: () => { dir: string; records: CollectionRecord[] }[];
  recordName: (record: TaskRecord) => string;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  description: DescriptionHost;
  onAdd: (list: string, task: NewTask) => void;
  onClose: () => void;
}) {
  const at0 = keep === undefined ? null : `${keep}\u0000`;
  const k = (name: string) => (at0 === null ? null : at0 + name);
  const onClose = () => {
    if (at0 !== null) forgetKept(at0);
    close();
  };
  const [title, setTitle] = useKept(k('title'), '');
  const [description, setDescription] = useKept(k('description'), '');
  // The description's editor is made anew once a task is added, and for a list in another
  // space, whose attachments its files go to; what was written comes along.
  const [added, setAdded] = useState(0);
  const [due, setDue] = useKept(k('due'), start.due);
  const [timeSet, setTime] = useKept<string | null>(k('time'), null);
  const [durationSet, setDuration] = useKept<number | null>(k('duration'), null);
  const [repeatSet, setRepeat] = useKept<string | null>(k('repeat'), null);
  const [prioritySet, setPriority] = useKept<Priority>(k('priority'), start.priority ?? 4);
  const [record, setRecord] = useKept<TaskRecord | null>(k('record'), null);
  const [labels, setLabels] = useKept<string[]>(k('labels'), start.labels ?? []);
  const [place, setPlace] = useKept(k('place'), { list: start.list, section: start.section });
  const [assignee, setAssignee] = useKept(k('assignee'), start.assignee);
  // Words in the name that are to stay words: what they said was picked over or taken off.
  const [kept, setKept] = useKept<string[]>(k('kept'), []);
  // What the name says goes over what is set, each to its chip (design/day-planning.md 5).
  const read = readTyped(title, today, kept);
  const day = typedDue(read, due, today, clockNow());
  const time = read.time?.value ?? timeSet;
  const duration = read.duration?.value ?? durationSet;
  const repeat = read.repeat?.value ?? repeatSet;
  const priority = read.priority?.value ?? prioritySet;
  const keepWords = (...found: (TypedWords<unknown> | undefined)[]) => {
    const words = wordsOf(title, ...found);
    if (words.length > 0) setKept((was) => [...was, ...words]);
  };
  const [open, setOpen] = useState<{ kind: 'date' | 'place' | 'record' | 'labels'; anchor: HTMLElement } | null>(null);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const labelsChip = useRef<HTMLElement | null>(null);
  labelsChip.current = open?.kind === 'labels' ? open.anchor : null;
  const attacher = useRef<((files: File[]) => void) | null>(null);
  const at = useAtLabels({ path: place.list, field: titleField, value: title, onValue: setTitle, picked: labels, onPick: (name) => setLabels((now) => [...now, name]) });
  const hash = useHashLists({ field: titleField, value: title, onValue: setTitle, places, onPick: (chosen) => choosePlace(chosen) });

  const toggle = (kind: 'date' | 'place' | 'record' | 'labels', anchor: HTMLElement) => setOpen((was) => (was?.kind === kind ? null : { kind, anchor }));
  // A picker closed, by a pick or not, gives the keyboard back to the name.
  const shut = () => {
    setOpen(null);
    titleField.current?.focus();
  };
  const add = () => {
    if (!title.trim()) return;
    // A name that is only what it says ("Tomorrow") stays as it is.
    const name = withoutTyped(title, read) || title;
    onAdd(place.list, { title: name, description: description.trim() || undefined, section: place.section, due: day, ...(day && time && { time }), ...(duration && { duration }), ...(day && repeat && { recurrence: repeat }), priority, record, ...(labels.length > 0 && { labels }), ...(assignee && { assignee }) });
    setTitle('');
    setKept([]);
    setDescription('');
    // The next one starts as this row opened (a date only where the view gives one): a date carried
    // over unseen went on tasks given none. The list and the section stay.
    setDue(start.due);
    setTime(null);
    setDuration(null);
    setRepeat(null);
    setPriority(start.priority ?? 4);
    setRecord(null);
    setLabels(start.labels ?? []);
    setAssignee(start.assignee);
    setAdded((n) => n + 1);
    titleField.current?.focus();
  };
  const choosePlace = (chosen: TaskPlaceChoice) => {
    setPlace({ list: chosen.list, section: chosen.section });
    if (record && spaceOf(record.collection) !== spaceOf(chosen.list)) setRecord(null);
  };
  // The priorities open under their chip, also when it is pressed from the keyboard.
  const priorityMenu = (event: MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const under = { clientX: box.left, clientY: box.bottom + 4, preventDefault: () => event.preventDefault() } as MouseEvent;
    menu(under, priorityItems(priority, choosePriority));
  };
  const choosePriority = (chosen: Priority) => {
    keepWords(read.priority);
    setPriority(chosen);
  };
  // Pressing a button at the foot leaves the keyboard in the name.
  const keepTyping = (event: MouseEvent) => event.preventDefault();
  // A day picked, or none, over one written in the name: its words stay words.
  const setDay = (picked: string | null) => {
    // A time and a repeat are of a day (design/day-planning.md 2.1, 4.2).
    keepWords(read.day, ...(picked ? [] : [read.time, read.repeat]));
    setDue(picked);
    if (!picked) {
      setTime(null);
      setRepeat(null);
    }
  };
  // The date chip's × takes off the day, its time, its length and its repeat, written or set.
  const clearDate = () => {
    keepWords(read.day, read.time, read.duration, read.repeat);
    setDue(null);
    setTime(null);
    setDuration(null);
    setRepeat(null);
  };
  // A rule picked puts the task on its first day from the one set, or from today.
  const chooseRepeat = (rule: string | null) => {
    keepWords(read.repeat);
    setRepeat(rule);
    const base = read.day?.value ?? due;
    const parsed = rule ? parseRepeat(rule) : null;
    const first = parsed && firstDay(parsed, base ?? today);
    if (first && first !== base) setDay(first);
  };

  // Empty, nothing typed and nothing set but what it opened with, a press anywhere else closes it;
  // not one in its pickers and menus.
  const box = useRef<HTMLDivElement>(null);
  const empty =
    !title.trim() &&
    !description.trim() &&
    due === start.due &&
    time === null &&
    duration === null &&
    repeat === null &&
    priority === (start.priority ?? 4) &&
    record === null &&
    labels.join('\u0000') === (start.labels ?? []).join('\u0000') &&
    assignee?.id === start.assignee?.id;
  const away = useRef({ empty, open: !!open, onClose });
  away.current = { empty, open: !!open, onClose };
  useEffect(() => {
    const down = (event: globalThis.MouseEvent) => {
      const target = event.target as Element;
      const now = away.current;
      if (!now.empty || now.open || box.current?.contains(target)) return;
      if (target.closest('.pick-pop, .lbl-picker, [role="menu"], [role="listbox"], [role="dialog"]')) return;
      now.onClose();
    };
    window.addEventListener('mousedown', down);
    return () => window.removeEventListener('mousedown', down);
  }, []);

  return (
    <div
      ref={box}
      className="task-composer"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || open) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="r1">
        <span className="cb" />
        <div className="tt-wrap">
          <TypedMarks title={title} read={read} />
          <TitleField
            ref={titleField}
            className="tt-edit"
            aria-label={t('tasks.name')}
            placeholder={t('tasks.name')}
            autoFocus
            value={title}
            onChange={setTitle}
            onSelect={(event) => {
              at.track(event);
              hash.track(event);
            }}
            onKeyDown={(event) => {
              if (at.keyDown(event) || hash.keyDown(event) || event.key !== 'Enter') return;
              event.preventDefault();
              add();
            }}
          />
        </div>
      </div>
      {at.list}
      {hash.list}
      <DescriptionField
        key={`${spaceOf(place.list) ?? ''}:${added}`}
        home={place.list}
        value={description}
        hint={t('tasks.description')}
        host={host}
        onChange={setDescription}
        onEnter={add}
        attacher={attacher}
      />
      <div className="chips">
        <span className="chip-pair">
          <button
            type="button"
            className={['chip', (day || duration) && 'on', day && day < today && 'late'].filter(Boolean).join(' ')}
            aria-haspopup="dialog"
            aria-expanded={open?.kind === 'date'}
            onClick={(event) => toggle('date', event.currentTarget)}
          >
            <Icon name="calendar" />
            {whenWords({ due: day, time, duration }, today, chipDay) || t('tasks.date')}
            {day && repeat && <RepeatMark rule={repeat} />}
          </button>
          {(day || duration) && (
            // The day, its time and the length go together (design/day-planning.md 5).
            <button
              type="button"
              className="x"
              title={t('tasks.removeDate')}
              aria-label={t('tasks.removeDate')}
              onMouseDown={keepTyping}
              onClick={clearDate}
            >
              <Icon name="close" />
            </button>
          )}
        </span>
        <span className="chip-pair">
          <button type="button" className={priority === 4 ? 'chip' : `chip on p${priority}`} aria-haspopup="menu" onClick={priorityMenu}>
            <Icon name="flag" />
            {priority === 4 ? t('tasks.priority') : t('tasks.priorityShort', { n: priority })}
          </button>
          {priority !== 4 && (
            <button type="button" className="x" title={t('tasks.removePriority')} aria-label={t('tasks.removePriority')} onMouseDown={keepTyping} onClick={() => choosePriority(4)}>
              <Icon name="close" />
            </button>
          )}
        </span>
        <button
          type="button"
          className={labels.length > 0 ? 'chip lbc' : 'chip'}
          aria-haspopup="dialog"
          aria-expanded={open?.kind === 'labels'}
          onClick={(event) => toggle('labels', event.currentTarget)}
        >
          <Icon name="tag" />
          {labels.length > 0 ? labels.map((name) => (
              <span key={name} className="dn">
                <LabelDot path={place.list} name={name} />
                {name}
              </span>
            )) : <span>{t('tasks.labels')}</span>}
        </button>
        <button
          type="button"
          className={record ? 'chip on' : 'chip'}
          aria-haspopup="listbox"
          aria-expanded={open?.kind === 'record'}
          onClick={(event) => toggle('record', event.currentTarget)}
        >
          <Icon name="collection" />
          <span>{record ? recordName(record) : t('tasks.record')}</span>
        </button>
        {assignee && (
          <span className="chip-pair">
            <span className="chip on">
              <Icon name="person" />
              <span>{assignee.name ?? t('card.someone')}</span>
            </span>
            <button type="button" className="x" title={t('tasks.takeOffStart', { what: assignee.name ?? t('card.someone') })} aria-label={t('tasks.takeOffStart', { what: assignee.name ?? t('card.someone') })} onMouseDown={keepTyping} onClick={() => setAssignee(undefined)}>
              <Icon name="close" />
            </button>
          </span>
        )}
        <AttachButton className="chip ic" iconOnly onFiles={(files) => attacher.current?.(files)} />
      </div>
      <div className="foot">
        <button
          type="button"
          className="where"
          aria-haspopup="listbox"
          aria-expanded={open?.kind === 'place'}
          aria-label={`${t('tasks.place')}: ${placeName(places, place.list, place.section)}`}
          onClick={(event) => toggle('place', event.currentTarget)}
        >
          <Icon name="tasks" />
          <span>{placeName(places, place.list, place.section)}</span>
          <span className="chev">
            <Icon name="chevron" />
          </span>
        </button>
        <button type="button" className="ghost" onMouseDown={keepTyping} onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!title.trim()} onMouseDown={keepTyping} onClick={add}>
          {t('tasks.add')}
        </button>
      </div>
      {open?.kind === 'date' && (
        <DatePop
          anchor={open.anchor}
          current={day}
          today={today}
          time={time}
          duration={duration}
          onTime={(on, at, length) => {
            keepWords(read.time, read.duration);
            if (on !== day) setDay(on);
            setTime(at);
            setDuration(length);
          }}
          repeat={day ? repeat : null}
          onRepeat={chooseRepeat}
          onPick={(picked) => {
            setDay(picked);
            shut();
          }}
          onClose={shut}
        />
      )}
      {open?.kind === 'place' && (
        <PlacePop
          anchor={open.anchor}
          places={places}
          current={place}
          onPick={(chosen) => {
            choosePlace(chosen);
            shut();
          }}
          onClose={shut}
        />
      )}
      {open?.kind === 'labels' && <LabelPop anchor={labelsChip} path={place.list} picked={labels} onChange={setLabels} onClose={shut} />}
      {open?.kind === 'record' && (
        <RecordPicker
          anchor={open.anchor}
          current={record}
          choices={recordChoices().filter((choice) => spaceOf(choice.dir) === spaceOf(place.list))}
          align="left"
          onPick={(chosen) => {
            setRecord(chosen);
            shut();
          }}
          onClose={shut}
        />
      )}
    </div>
  );
}
