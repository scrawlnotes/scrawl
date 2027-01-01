import {
  addDays,
  childrenOf,
  depthOf,
  firstDay,
  listName,
  MAX_DEPTH,
  parseCardRef,
  parseRepeat,
  type Priority,
  progressOf,
  readTyped,
  type Record as CollectionRecord,
  recordTitle,
  repeatOf,
  type Section,
  spaceOf,
  type Task,
  type TaskRecord,
  typedDue,
  type TypedWords,
  withoutTyped,
} from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type FormEvent, type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { haptic } from './motion';
import { type DescriptionHost, DescriptionField } from './Description';
import { remindLabel, remindOf } from './Remind';
import { listCrumb, type MenuHead, type MenuItem, placesShown, type TaskPlaceChoice } from './dialogs';
import { LabelChip, LabelSheet, useAtLabels } from './labels';
import { Icon, type IconName } from './Icon';
import { collectionLabel, listLabel, spaceLabel } from './items';
import { MonthGrid, useMonth } from './MonthGrid';
import { hasTaskActivity, TaskEntries } from './Activity';
import { NameOf, WhoOf } from './People';
import { ActionSheet, Sheet, SheetClose, useAdded } from './sheets';
import { dueClass, dueLabel, lengthWords, RepeatMark, repeatWords, type TaskActions, TitleField, whenWords } from './Tasks';
import { clockNow, dateWords, repeatChoices, TypedMarks, useHashLists, wordsOf } from './TaskComposer';
import { clockText } from './text';
import { hourWords } from './TimeInputs';

// Tasks on a phone, after the Phone tasks views of design/mockups.html: a task opens as a sheet
// with everything about it; its date, its record and the list a new task goes in are picked in
// sheets; + types a new task above the keyboard, with its date, priority and record as chips.

const toDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
/** The next Monday after `today`. */
const nextWeek = (today: string) => addDays(today, (8 - toDate(today).getDay()) % 7 || 7);
const weekday = (day: string) => toDate(day).toLocaleDateString(locale(), { weekday: 'short' });
const shortDay = (day: string) => toDate(day).toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' });

const Tick = ({ on }: { on: boolean }) => <span className="tick">{on && <Icon name="check" />}</span>;

/** A priority's flag in its colour, and how it reads. */
const priorityLabel = (priority: Priority) => (priority === 4 ? t('tasks.noPriority') : `p${priority}`);

/** The priorities as an action sheet, the one set ticked. */
export const priorityItems = (current: Priority, pick: (priority: Priority) => void): MenuItem[] =>
  ([1, 2, 3, 4] as Priority[]).map((priority) => ({
    label: priority === 4 ? t('tasks.noPriority') : t('tasks.priorityN', { n: priority }),
    icon: 'flag',
    className: `p${priority}`,
    flag: priority,
    value: priority === current ? '✓' : undefined,
    run: () => pick(priority),
  }));

/**
 * A due date in a sheet: Today, Tomorrow, Next week and No date, each with its day, then the month
 * to pick any other. What is set is ticked. With `onTime`, a Time row under the days, its value on
 * its right, opens the time and the length in the sheet's place (design/day-planning.md 2.2); with
 * `onRepeat`, a Repeat row under it the rules made from its day (4.2).
 */
export function DateSheet({ label = t('tasks.date'), title, current, today, time, duration, onTime, repeat, onRepeat, onPick, onClose }: {
  /** The sheet's name: Date, or the field's. */
  label?: string;
  /** What the date is for, under the sheet's name. */
  title: string;
  current: string | null;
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
  const [month, setMonth] = useMonth(current ?? today);
  const [panel, setPanel] = useState<'time' | 'repeat' | null>(null);
  const pick = (day: string | null) => {
    onPick(day);
    onClose();
  };
  const quick = (icon: IconName, label: string, day: string | null, side: string) => (
    <button key={label} type="button" className="mb-row" onClick={() => pick(day)}>
      <Icon name={icon} />
      <span className="tx">
        <b>{label}</b>
      </span>
      <span className="wd">{side}</span>
      <Tick on={current === day} />
    </button>
  );
  if (panel === 'repeat' && onRepeat) {
    return (
      <Sheet label={t('tasks.repeat')} className="mb-create mb-date" onClose={onClose}>
        <RepeatSheet
          day={current ?? today}
          today={today}
          repeat={repeat ?? null}
          onPick={(rule) => {
            onRepeat(rule);
            setPanel(null);
          }}
          onBack={() => setPanel(null)}
        />
      </Sheet>
    );
  }
  if (panel === 'time' && onTime) {
    return (
      <Sheet label={t('tasks.time')} className="mb-create mb-date" onClose={onClose}>
        <TimeSheet
          day={current ?? today}
          time={time ?? null}
          duration={duration ?? null}
          onSave={(at, length) => {
            onTime(at ? (current ?? today) : current, at, length);
            setPanel(null);
          }}
          onCancel={() => setPanel(null)}
        />
      </Sheet>
    );
  }
  return (
    <Sheet label={label} className="mb-create mb-date" onClose={onClose}>
      <div className="mb-sh">
        <b>{label}</b>
        <small>{title}</small>
        <SheetClose onClose={onClose} />
      </div>
      <div className="mb-kinds">
        {quick('sun', t('day.today'), today, weekday(today))}
        {quick('rise', t('day.tomorrow'), addDays(today, 1), weekday(addDays(today, 1)))}
        {quick('week', t('tasks.nextWeek'), nextWeek(today), shortDay(nextWeek(today)))}
        {quick('noDate', t('tasks.noDate'), null, '')}
      </div>
      {onTime && (
        <div className="mb-kinds mb-time-row">
          <button type="button" className="mb-row" onClick={() => setPanel('time')}>
            <Icon name="clock" />
            <span className="tx">
              <b>{t('tasks.time')}</b>
            </span>
            <span className="wd">{[time && clockText(time), duration && lengthWords(duration)].filter(Boolean).join(' · ')}</span>
            <span className="go">
              <Icon name="back" />
            </span>
          </button>
          {onRepeat && (
            <button type="button" className="mb-row" onClick={() => setPanel('repeat')}>
              <Icon name="repeat" />
              <span className="tx">
                <b>{t('tasks.repeat')}</b>
              </span>
              <span className="wd">{repeat ? repeatWords(repeat) : ''}</span>
              <span className="go">
                <Icon name="back" />
              </span>
            </button>
          )}
        </div>
      )}
      <div className="mb-cal">
        <MonthGrid month={month} onMonth={setMonth} today={today} current={current} onPick={pick} />
      </div>
    </Sheet>
  );
}

/**
 * A task's rule in the date sheet's place, the rules of the date picker as rows: the one set ticked,
 * Custom… to type one, read as it is typed and said when it is not one, Never when it repeats.
 */
function RepeatSheet({ day, today, repeat, onPick, onBack }: { day: string; today: string; repeat: string | null; onPick: (rule: string | null) => void; onBack: () => void }) {
  const choices = repeatChoices(day);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const found = typed.trim() ? repeatOf(typed) : null;
  const row = (rule: string, label: string, side?: string) => (
    <button key={rule} type="button" className="mb-row" onClick={() => onPick(rule)}>
      <span className="tx">
        <b>{label}</b>
      </span>
      {side && <span className="wd">{side}</span>}
      <Tick on={rule === repeat} />
    </button>
  );
  return (
    <>
      <div className="mb-sh">
        <b>{t('tasks.repeat')}</b>
        <small>{t('tasks.repeatFrom', { day: dateWords(day, today) })}</small>
        <SheetClose onClose={onBack} />
      </div>
      <div className="mb-kinds mb-repeat">
        {choices.map((choice) => row(choice.rule, choice.label, choice.side))}
        {repeat && !choices.some((choice) => choice.rule === repeat) && row(repeat, repeatWords(repeat))}
        {!typing && (
          <button type="button" className="mb-row" onClick={() => setTyping(true)}>
            <span className="tx">
              <b>{t('tasks.repeatCustom')}</b>
              <small>{t('tasks.repeatHint')}</small>
            </span>
          </button>
        )}
      </div>
      {typing && (
        <div className="mb-repeat-type">
          <label className={typed.trim() && !found ? 'mb-search bad' : 'mb-search'}>
            <Icon name="repeat" />
            <input
              autoFocus
              value={typed}
              enterKeyHint="done"
              placeholder={t('tasks.repeatHint')}
              aria-label={t('tasks.repeatCustom')}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                if (found) onPick(found);
              }}
            />
          </label>
          {found ? (
            <button type="button" className="mb-row" onClick={() => onPick(found)}>
              <span className="tx">
                <b>{repeatWords(found)}</b>
              </span>
            </button>
          ) : (
            typed.trim() && <p>{t('tasks.repeatNotRule')}</p>
          )}
        </div>
      )}
      {repeat && (
        <div className="mb-kinds mb-time-row">
          <button type="button" className="mb-row" onClick={() => onPick(null)}>
            <Icon name="noDate" />
            <span className="tx">
              <b>{t('tasks.repeatNever')}</b>
            </span>
          </button>
        </div>
      )}
    </>
  );
}

/** Every hour, and the quarters of one, as the wheels give them. */
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const QUARTER_MINUTES = ['00', '15', '30', '45'];
/** The lengths there are buttons for; one set otherwise has its own. */
const LENGTHS = [15, 30, 45, 60, 90, 120, 180];
/** How tall a wheel's row is, in pixels. */
const WHEEL_ROW = 40;

/** A column of a time's wheel, scrolled and stopping on a row; the row in the middle is the value. */
function Wheel({ label, values, value, words, onChange }: { label: string; values: string[]; value: string; words?: (value: string) => string; onChange: (value: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = values.indexOf(value) * WHEEL_ROW;
    // Only as it opens: after that the wheel is where the finger left it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      ref={box}
      className="mb-wheel-col"
      role="listbox"
      aria-label={label}
      onScroll={(event) => {
        const at = values[Math.max(0, Math.min(values.length - 1, Math.round(event.currentTarget.scrollTop / WHEEL_ROW)))]!;
        if (at !== value) onChange(at);
      }}
    >
      {values.map((each, i) => (
        <button key={each} type="button" role="option" aria-selected={each === value} className={each === value ? 'on' : undefined} onClick={() => box.current?.scrollTo({ top: i * WHEEL_ROW, behavior: 'smooth' })}>
          {words ? words(each) : each}
        </button>
      ))}
    </div>
  );
}

/**
 * A task's time and length in a sheet, after the mockup: Cancel, Time over its day, Save; the hour
 * and the minutes on wheels, opened at the time set or at 09:00; the lengths under them; No time
 * takes the time away and keeps the length.
 */
function TimeSheet({ day, time, duration, onSave, onCancel }: {
  day: string;
  time: string | null;
  duration: number | null;
  onSave: (time: string | null, duration: number | null) => void;
  onCancel: () => void;
}) {
  const [hour, setHour] = useState(time?.slice(0, 2) ?? '09');
  const [minute, setMinute] = useState(time?.slice(3) ?? '00');
  const [length, setLength] = useState(duration);
  // A time set to a minute off the quarters keeps its minute on the wheel.
  const minutes = QUARTER_MINUTES.includes(minute) ? QUARTER_MINUTES : [...QUARTER_MINUTES, minute].sort();
  const lengths = length && !LENGTHS.includes(length) ? [...LENGTHS, length].sort((a, b) => a - b) : LENGTHS;
  return (
    <>
      <div className="mb-sh three">
        <button type="button" className="cancel" onClick={onCancel}>
          {t('dialog.cancel')}
        </button>
        <span className="mid">
          <b>{t('tasks.time')}</b>
          <small>{shortDay(day)}</small>
        </span>
        <button type="button" className="ok" onClick={() => onSave(`${hour}:${minute}`, length)}>
          {t('tasks.save')}
        </button>
      </div>
      <div className="mb-wheel">
        <Wheel label={t('tasks.hour')} values={HOURS} value={hour} words={(each) => hourWords(Number(each))} onChange={setHour} />
        <Wheel label={t('tasks.minutes')} values={minutes} value={minute} onChange={setMinute} />
      </div>
      <div className="mb-cap">{t('tasks.duration')}</div>
      <div className="mb-durs">
        <button type="button" className={length === null ? 'on' : undefined} onClick={() => setLength(null)}>
          {t('tasks.noLength')}
        </button>
        {lengths.map((minutes) => (
          <button key={minutes} type="button" className={length === minutes ? 'on' : undefined} onClick={() => setLength(minutes)}>
            {lengthWords(minutes)}
          </button>
        ))}
      </div>
      {time && (
        <div className="mb-group mb-notime">
          <button type="button" className="mb-fr pick" onClick={() => onSave(null, length)}>
            <span className="in">{t('tasks.noTime')}</span>
          </button>
        </div>
      )}
    </>
  );
}

/** The record a task is about, found by name or code in a sheet; No record takes it away. A link field's names it by its own name. */
export function RecordSheet({ title = t('tasks.record'), current, choices, onPick, onClose }: {
  title?: string;
  current: TaskRecord | null;
  choices: { dir: string; records: CollectionRecord[] }[];
  onPick: (record: TaskRecord | null) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const q = typed.trim().toLowerCase();
  const groups = choices
    .map((choice) => ({ dir: choice.dir, records: choice.records.filter((r) => !q || r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q)).slice(0, 30) }))
    .filter((group) => group.records.length > 0);
  const pick = (record: TaskRecord | null) => {
    onPick(record);
    onClose();
  };
  return (
    <Sheet label={title} className="mb-create" onClose={onClose}>
      <div className="mb-sh">
        <b>{title}</b>
        <SheetClose onClose={onClose} />
      </div>
      <div className="mb-form">
        <label className="mb-search">
          <Icon name="search" />
          <input aria-label={t('tasks.findRecord')} placeholder={t('tasks.findRecord')} enterKeyHint="search" value={typed} onChange={(event) => setTyped(event.target.value)} />
        </label>
        {current && (
          <div className="mb-group">
            <button type="button" className="mb-fr pick" onClick={() => pick(null)}>
              <Icon name="close" />
              <span className="in">{t('tasks.noRecord')}</span>
            </button>
          </div>
        )}
        {groups.map((group) => (
          <div key={group.dir}>
            <div className="mb-cap">{collectionLabel(group.dir)}</div>
            <div className="mb-group">
              {group.records.map((record) => (
                <button
                  key={record.id}
                  type="button"
                  className="mb-fr pick"
                  onClick={() => pick({ collection: group.dir, id: record.id, name: record.name, ...(record.code && { code: record.code }) })}
                >
                  <Icon name="collection" />
                  <span className="in">
                    {recordTitle(record)}
                    {record.name && record.code && <small>{record.code}</small>}
                  </span>
                  <Tick on={current?.collection === group.dir && current.id === record.id} />
                </button>
              ))}
            </div>
          </div>
        ))}
        {groups.length === 0 && <p className="mb-hint">{t('collection.noRecords')}</p>}
      </div>
    </Sheet>
  );
}

/**
 * A list or a section of it, picked in a sheet, found by typing; the one chosen is ticked. Each
 * space's lists are under its name, the personal space's first with Inbox at their top, and a list
 * shows the folders it is in, so that two of the same name are told apart.
 */
export function PlaceSheet({ places, current, onPick, onClose }: {
  places: TaskPlaceChoice[];
  current: { list: string; section: string | null };
  onPick: (place: TaskPlaceChoice) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const shown = placesShown(places, typed);
  const groups = [...new Set(shown.map((place) => spaceOf(place.list)))].map((space) => ({ space, places: shown.filter((place) => spaceOf(place.list) === space) }));
  const row = (place: TaskPlaceChoice) => {
    const crumb = place.section === null ? listCrumb(place.list) : '';
    return (
      <button
        key={`${place.list}\n${place.section ?? ''}`}
        type="button"
        className={place.section === null ? 'mb-fr pick' : 'mb-fr pick sub'}
        onClick={() => {
          onPick(place);
          onClose();
        }}
      >
        {place.section === null && <Icon name="tasks" />}
        <span className="in">
          {place.section === null ? listName(place.list) : place.label}
          {crumb && <small>{crumb}</small>}
        </span>
        <Tick on={place.list === current.list && place.section === current.section} />
      </button>
    );
  };
  return (
    <Sheet label={t('moveTask.places')} className="mb-create" onClose={onClose}>
      <div className="mb-sh">
        <b>{t('moveTask.places')}</b>
        <SheetClose onClose={onClose} />
      </div>
      <div className="mb-form">
        <label className="mb-search">
          <Icon name="search" />
          <input aria-label={t('moveTask.search')} placeholder={t('moveTask.search')} enterKeyHint="search" value={typed} onChange={(event) => setTyped(event.target.value)} />
        </label>
        {groups.map((group) => (
          <div key={group.space ?? ''}>
            <div className="mb-cap">{spaceLabel(group.space)}</div>
            <div className="mb-group">{group.places.map(row)}</div>
          </div>
        ))}
        {shown.length === 0 && (
          <div className="mb-group">
            <p className="mb-fr none">{t('moveTask.none')}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Where a task goes, as its row says it: its list, and its section after it. */
function placeLabel(places: TaskPlaceChoice[], list: string, section: string | null): string {
  const name = listLabel(list);
  const sectionName = section ? places.find((p) => p.list === list && p.section === section)?.label : undefined;
  return sectionName ? `${name} · ${sectionName}` : name;
}

/**
 * + on a phone: a new task typed above the keyboard, its description under it, its date,
 * priority and record as chips, and at the foot where it goes and Add. It stays for the next one.
 */
/**
 * A section's name on a phone, new or to rename, in a sheet of its own: the name the whole width,
 * Cancel on the left and Add or Save on the right, over the keyboard.
 */
export function SectionSheet({ list, start, onSave, onClose }: { list: string; start: string | null; onSave: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState(start ?? '');
  const title = start === null ? t('sections.new') : t('sections.rename');
  const save = (event?: FormEvent) => {
    event?.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim());
    onClose();
  };
  return (
    <Sheet label={title} className="mb-create" onClose={onClose}>
      <div className="mb-sh three">
        <button type="button" className="cancel" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <b>{title}</b>
        <button type="button" className="ok" disabled={!name.trim() || name.trim() === start} onMouseDown={(event) => event.preventDefault()} onClick={() => save()}>
          {start === null ? t('phone.add') : t('sections.save')}
        </button>
      </div>
      <form className="mb-form" onSubmit={save}>
        <div className="mb-group">
          <label className="mb-fr">
            <input className="in" autoFocus enterKeyHint="done" aria-label={t('sections.name')} placeholder={t('sections.name')} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
        </div>
        <p className="mb-hint">{t('phone.sectionIn', { list: listLabel(list) })}</p>
      </form>
    </Sheet>
  );
}

export function QuickAdd({ initial, places, today, recordChoices, recordName, description: host, onAdd, onClose }: {
  /** Where it adds and on what day; from a filtered Tasks, the labels and the priority that make the task show there. */
  initial: { list: string; section: string | null; due: string | null; priority?: Priority; labels?: string[] };
  places: TaskPlaceChoice[];
  today: string;
  recordChoices: () => { dir: string; records: CollectionRecord[] }[];
  recordName: (record: TaskRecord) => string;
  description: DescriptionHost;
  onAdd: (list: string, task: { title: string; description?: string; section: string | null; due: string | null; time?: string | null; duration?: number | null; recurrence?: string; priority: Priority; record: TaskRecord | null; labels?: string[] }) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState(initial.due);
  const [timeSet, setTime] = useState<string | null>(null);
  const [durationSet, setDuration] = useState<number | null>(null);
  const [repeatSet, setRepeat] = useState<string | null>(null);
  const [prioritySet, setPriority] = useState<Priority>(initial.priority ?? 4);
  const [record, setRecord] = useState<TaskRecord | null>(null);
  const [labels, setLabels] = useState<string[]>(initial.labels ?? []);
  const [place, setPlace] = useState({ list: initial.list, section: initial.section });
  const [picking, setPicking] = useState<'date' | 'priority' | 'labels' | 'record' | 'place' | null>(null);
  // What the name says goes over what is set, as on a computer (design/day-planning.md 5.3).
  const [kept, setKept] = useState<string[]>([]);
  const read = readTyped(title, today, kept);
  const day = typedDue(read, due, today, clockNow());
  const time = read.time?.value ?? timeSet;
  const duration = read.duration?.value ?? durationSet;
  const repeat = read.repeat?.value ?? repeatSet;
  const priority = read.priority?.value ?? prioritySet;
  const keep = (...found: (TypedWords<unknown> | undefined)[]) => {
    const words = wordsOf(title, ...found);
    if (words.length > 0) setKept((was) => [...was, ...words]);
  };
  const added = useAdded();
  // The description's editor is made anew once a task is added, and for a list in another space.
  const [count, setCount] = useState(0);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const at = useAtLabels({ path: place.list, field: titleField, value: title, onValue: setTitle, picked: labels, onPick: (name) => setLabels((now) => [...now, name]), inline: true });
  const hash = useHashLists({ field: titleField, value: title, onValue: setTitle, places, onPick: (chosen) => setPlace({ list: chosen.list, section: chosen.section }), inline: true });
  const add = (event?: FormEvent) => {
    event?.preventDefault();
    if (!title.trim()) return;
    const name = withoutTyped(title, read) || title.trim();
    onAdd(place.list, { title: name, description: description.trim() || undefined, section: place.section, due: day, time, duration, ...(day && repeat && { recurrence: repeat }), priority, record, ...(labels.length > 0 && { labels }) });
    // The next one starts as the sheet opened: a date carried over unseen went on tasks given none.
    setDue(initial.due);
    setTime(null);
    setDuration(null);
    setRepeat(null);
    setPriority(initial.priority ?? 4);
    setRecord(null);
    setLabels(initial.labels ?? []);
    setKept([]);
    // Where it went, and its day when it is not the one the sheet opened on (design/day-planning.md 6).
    const where = placeLabel(places, place.list, place.section);
    added.say(day && day !== initial.due ? t('tasks.addedOn', { name, day: dateWords(day, today), place: where }) : t('phone.addedTo', { name, place: where }));
    setTitle('');
    setDescription('');
    setCount((n) => n + 1);
    titleField.current?.focus();
  };
  // A day picked, or none, over one written in the name: its words stay words; a time and a repeat are of a day.
  const setDay = (picked: string | null) => {
    keep(read.day, ...(picked ? [] : [read.time, read.repeat]));
    setDue(picked);
    if (!picked) {
      setTime(null);
      setRepeat(null);
    }
  };
  const choosePriority = (chosen: Priority) => {
    keep(read.priority);
    setPriority(chosen);
  };
  const clearDate = () => {
    keep(read.day, read.time, read.duration, read.repeat);
    setDue(null);
    setTime(null);
    setDuration(null);
    setRepeat(null);
  };
  /** A chip that opens its sheet; set, with its × after it when it has one. */
  const chip = (icon: IconName, label: string, set: boolean, kind: typeof picking, className?: string, after?: ReactNode, clear?: { label: string; run: () => void }) => {
    const button = (
      <button type="button" className={['mb-chip', set && 'set', className].filter(Boolean).join(' ')} onClick={() => setPicking(kind)}>
        <Icon name={icon} />
        {label}
        {after}
      </button>
    );
    if (!set || !clear) return button;
    return (
      <span className="mb-chip-pair">
        {button}
        <button type="button" className="x" aria-label={clear.label} onMouseDown={(event) => event.preventDefault()} onClick={clear.run}>
          <Icon name="close" />
        </button>
      </span>
    );
  };
  return (
    <>
      <Sheet label={t('tasks.add')} className="mb-qa" toast={added.line} onClose={onClose}>
        <form onSubmit={add}>
          <div className="tt-wrap">
            <TypedMarks title={title} read={read} />
            <TitleField
              ref={titleField}
              className="tt"
              aria-label={t('tasks.name')}
              placeholder={t('tasks.name')}
              autoFocus
              enterKeyHint="send"
              value={title}
              onChange={setTitle}
              onSelect={(event) => {
                at.track(event);
                hash.track(event);
              }}
              onKeyDown={(event) => {
                if (at.keyDown(event) || hash.keyDown(event)) return;
                if (event.key === 'Enter') add();
              }}
            />
          </div>
          {at.list}
          {hash.list}
          <DescriptionField
            key={`${spaceOf(place.list) ?? ''}:${count}`}
            home={place.list}
            value={description}
            hint={t('tasks.description')}
            host={host}
            onChange={setDescription}
          />
          <div className="mb-chips">
            {chip('calendar', whenWords({ due: day, time, duration }, today) || t('tasks.date'), !!(day || duration), 'date', day ? dueClass(day, today) : undefined, day && repeat && <RepeatMark rule={repeat} />, { label: t('tasks.removeDate'), run: clearDate })}
            {chip('flag', priority === 4 ? t('tasks.priority') : priorityLabel(priority), priority !== 4, 'priority', `p${priority}`, undefined, { label: t('tasks.removePriority'), run: () => choosePriority(4) })}
            {chip('tag', labels.length > 0 ? labels.join(', ') : t('tasks.labels'), labels.length > 0, 'labels')}
            {chip('collection', record ? recordName(record) : t('tasks.record'), !!record, 'record')}
          </div>
          <div className="foot">
            <button type="button" className="where" onClick={() => setPicking('place')}>
              <Icon name="tasks" />
              <span>{placeLabel(places, place.list, place.section)}</span>
              <Icon name="chevron" />
            </button>
            <button type="submit" className="addb" disabled={!title.trim()}>
              {t('phone.add')}
            </button>
          </div>
        </form>
      </Sheet>
      {picking === 'date' && (
        <DateSheet
          title={title.trim() || t('tasks.name')}
          current={day}
          today={today}
          time={time}
          duration={duration}
          onTime={(on, at, length) => {
            keep(read.time, read.duration);
            if (on !== day) setDay(on);
            setTime(at);
            setDuration(length);
          }}
          repeat={day ? repeat : null}
          onRepeat={(rule) => {
            keep(read.repeat);
            setRepeat(rule);
            // A rule picked puts the task on its first day from the one set, or from today.
            const base = read.day?.value ?? due;
            const parsed = rule ? parseRepeat(rule) : null;
            const first = parsed && firstDay(parsed, base ?? today);
            if (first && first !== base) setDay(first);
          }}
          onPick={setDay}
          onClose={() => setPicking(null)}
        />
      )}
      {picking === 'priority' && <ActionSheet head={{ icon: 'flag', title: t('tasks.priority') }} items={priorityItems(priority, choosePriority)} onClose={() => setPicking(null)} />}
      {picking === 'labels' && <LabelSheet path={place.list} about={title.trim() || undefined} labels={labels} onChange={setLabels} onClose={() => setPicking(null)} />}
      {picking === 'record' && <RecordSheet current={record} choices={recordChoices()} onPick={setRecord} onClose={() => setPicking(null)} />}
      {picking === 'place' && (
        <PlaceSheet places={places} current={place} onPick={(chosen) => setPlace({ list: chosen.list, section: chosen.section })} onClose={() => setPicking(null)} />
      )}
    </>
  );
}

/**
 * A task as a sheet: where it is, which opens Move to; its name and description, written in
 * place, with Cancel and Save at the top while they are changed; its date, priority, record and
 * the note or card it came from; its subtasks and Add subtask. ··· has what its row's menu has.
 */
export function TaskSheet({ list, task, tasks, sections, today, actions, subtask, onOpen, onClose }: {
  list: string;
  task: Task;
  tasks: Task[];
  sections: Section[];
  today: string;
  actions: TaskActions;
  /** A new subtask is typed in it at once. */
  subtask: boolean;
  /** Opens another task of the list, a subtask, in its place. */
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  // Discard puts the description's editor back as the task has it.
  const [resets, setResets] = useState(0);
  const [adding, setAdding] = useState(subtask);
  const [newSub, setNewSub] = useState('');
  const [labeling, setLabeling] = useState(false);
  const titleField = useRef<HTMLTextAreaElement>(null);
  const labels = task.labels ?? [];
  const at = useAtLabels({ path: list, field: titleField, value: title, onValue: setTitle, picked: labels, onPick: (name) => actions.update(list, task.id, { labels: [...labels, name] }), inline: true });
  const changed = (title.trim() && title !== task.title) || description.trim() !== (task.description ?? '');
  const children = childrenOf(tasks, task.id);
  const progress = progressOf(tasks, task.id);
  const canNest = depthOf(tasks, task.id) < MAX_DEPTH;
  const section = task.parent === null && task.section ? sections.find((s) => s.id === task.section) : undefined;
  const head: MenuHead = { icon: 'tasks', title: task.title, sub: t('phone.taskIn', { list: listLabel(list) }) };
  const NO_POINTER = { preventDefault: () => undefined, clientX: 0, clientY: 0 } as unknown as MouseEvent;

  const save = () => {
    const patch: { title?: string; description?: string } = {};
    if (title.trim() && title !== task.title) patch.title = title;
    if (description.trim() !== (task.description ?? '')) patch.description = description;
    if (Object.keys(patch).length > 0) actions.update(list, task.id, patch);
  };
  const discard = () => {
    setTitle(task.title);
    setDescription(task.description ?? '');
    setResets((n) => n + 1);
  };
  const priorityMenu = () => actions.menu(NO_POINTER, priorityItems(task.priority, (priority) => actions.update(list, task.id, { priority })), head);
  // In a space with people a task is given to one of them; the personal space has only the user.
  const team = actions.people?.(list) ?? null;
  // Remind under Given to (design/notifications.md 4).
  const remind = remindOf(task, team, task.done, actions.onServer?.(list) ?? false);
  const more = () =>
    actions.menu(
      NO_POINTER,
      [
        ...(canNest ? [{ label: t('tasks.addSubtask'), icon: 'plus' as const, run: () => setAdding(true) }] : []),
        { label: t('tasks.dateMenu'), icon: 'calendar', run: () => actions.pickDate?.(list, task.id) },
        { label: t('tasks.priorityMenu'), icon: 'flag', run: priorityMenu },
        { label: t('tasks.labelsMenu'), icon: 'tag', run: () => setLabeling(true) },
        ...(team ? [{ label: t('tasks.assignMenu'), icon: 'person' as const, run: () => actions.pickAssignee?.(list, task.id) }] : []),
        { label: t('tasks.recordMenu'), icon: 'collection', run: () => actions.pickRecord?.(list, task.id) },
        { label: t('tasks.moveTo'), icon: 'move', run: () => actions.moveTo(list, task.id) },
        { label: t('tasks.delete'), icon: 'trash', danger: true, run: () => actions.remove(list, task.id) },
      ],
      head,
    );
  const addSub = (event?: FormEvent) => {
    event?.preventDefault();
    if (!newSub.trim()) return;
    actions.add(list, { title: newSub, parent: task.id });
    setNewSub('');
  };
  const field = (icon: IconName, label: string, value: ReactNode, run: () => void) => (
    <button type="button" className="mb-fr" onClick={run}>
      <Icon name={icon} />
      <span className="fl">{label}</span>
      <span className="val">{value}</span>
    </button>
  );
  const noteName = task.note ? actions.noteTitle(task.note) : null;
  const cardKey = task.card ? actions.cardLabel(task.card) : null;

  return (
    <>
    <Sheet label={task.title} className="mb-create mb-tsheet" onClose={onClose}>
      {changed ? (
        <div className="mb-sh three">
          <button type="button" className="cancel" onClick={discard}>
            {t('dialog.cancel')}
          </button>
          <span />
          <button type="button" className="ok" onClick={save}>
            {t('card.save')}
          </button>
        </div>
      ) : (
        <div className="mb-sh">
          <button type="button" className="mb-crumb" onClick={() => actions.moveTo(list, task.id)}>
            <Icon name="tasks" />
            <span>{listLabel(list)}</span>
            {section && (
              <>
                <Icon name="chevron" />
                <span>{section.name}</span>
              </>
            )}
          </button>
          <button type="button" className="mb-x dots" aria-label={t('tasks.more')} title={t('tasks.more')} onClick={more}>
            <Icon name="more" />
          </button>
          <SheetClose onClose={onClose} />
        </div>
      )}
      <div className="mb-tbig">
        <button
          type="button"
          className={`cb p${task.priority}`}
          role="checkbox"
          aria-checked={task.done}
          aria-label={t(task.done ? 'tasks.reopen' : 'tasks.complete', { name: task.title })}
          onClick={() => {
            if (!task.done) haptic();
            actions.setDone(list, task.id, !task.done);
            // Completed, it goes, as in a list: Task completed and Undo show over the page.
            if (!task.done) onClose();
          }}
        />
        <div className="tx">
          <TitleField ref={titleField} className="tt" aria-label={t('tasks.title')} value={title} onChange={setTitle} onSelect={at.track} onKeyDown={(event) => void at.keyDown(event)} />
          {at.list}
          <DescriptionField key={`${task.id}:${resets}`} home={list} value={description} hint={t('tasks.description')} host={actions.description} onChange={setDescription} />
        </div>
      </div>
      <div className="mb-form">
        <div className="mb-group">
          {field(
            'calendar',
            t('tasks.date'),
            task.due || task.duration ? <span className={task.due ? dueClass(task.due, today) : undefined}>{whenWords(task, today)}</span> : <span className="none">{t('phone.none')}</span>,
            () => actions.pickDate?.(list, task.id),
          )}
          {field(
            'flag',
            t('tasks.priority'),
            task.priority === 4 ? (
              <span className="none">{t('phone.none')}</span>
            ) : (
              <span className={`prio p${task.priority}`}>
                <Icon name="flag" />
                {priorityLabel(task.priority)}
              </span>
            ),
            priorityMenu,
          )}
          {field(
            'tag',
            t('tasks.labels'),
            labels.length > 0 ? (
              <span className="lbls">
                {labels.map((name) => (
                  <LabelChip key={name} path={list} name={name} className="mb-lbl" />
                ))}
              </span>
            ) : (
              <span className="none">{t('phone.none')}</span>
            ),
            () => setLabeling(true),
          )}
          {team &&
            field(
              'person',
              t('tasks.assignee'),
              task.assignee ? (
                <>
                  <WhoOf who={task.assignee} people={team.people} />
                  <span className="tx">
                    <NameOf who={task.assignee} people={team.people} first />
                  </span>
                </>
              ) : (
                <span className="none">{t('people.nobody')}</span>
              ),
              () => actions.pickAssignee?.(list, task.id),
            )}
          {remind && (
            <button type="button" className="mb-fr mb-remind" disabled={remind.ago !== null} onClick={() => actions.remind?.(list, task.id)}>
              <Icon name="bell" />
              <span className="fl">{remindLabel(remind)}</span>
            </button>
          )}
          {field(
            'collection',
            t('tasks.record'),
            task.record ? actions.recordTitle(task.record) : <span className="none">{t('phone.none')}</span>,
            () => actions.pickRecord?.(list, task.id),
          )}
          {task.note &&
            field('note', t('phone.from'), <span className="lnk">{noteName ?? task.note}</span>, () => {
              if (noteName === null) return;
              onClose();
              actions.openNote(task.note!);
            })}
          {task.card &&
            field('board', t('phone.card'), <span className="lnk">{cardKey ?? '?'}</span>, () => {
              const ref = parseCardRef(task.card!);
              if (cardKey === null || !ref) return;
              onClose();
              actions.openCard(ref.board, ref.id);
            })}
        </div>
        {(children.length > 0 || canNest) && (
          <>
            <div className="mb-cap">{progress.total > 0 ? t('phone.subtasksDone', { done: progress.done, total: progress.total }) : t('phone.subtasks')}</div>
            <div className="mb-group">
              {children.map((child) => (
                <div key={child.id} className={child.done ? 'mb-fr sub done' : 'mb-fr sub'}>
                  <button
                    type="button"
                    className={`cb p${child.priority}`}
                    role="checkbox"
                    aria-checked={child.done}
                    aria-label={t(child.done ? 'tasks.reopen' : 'tasks.complete', { name: child.title })}
                    // A subtask is ticked where it is, in sight: no Undo over the sheet.
                    onClick={() => {
                      if (!child.done) haptic();
                      actions.setDone(list, child.id, !child.done, true);
                    }}
                  />
                  <button type="button" className="in" onClick={() => onOpen(child.id)}>
                    {child.title}
                  </button>
                </div>
              ))}
              {canNest &&
                (adding ? (
                  <form className="mb-fr add-sub" onSubmit={addSub}>
                    <TitleField
                      className="in"
                      autoFocus
                      enterKeyHint="send"
                      aria-label={t('tasks.subtaskName')}
                      placeholder={t('tasks.subtaskName')}
                      value={newSub}
                      onChange={setNewSub}
                    />
                    <button type="submit" className="go" disabled={!newSub.trim()}>
                      {t('phone.add')}
                    </button>
                  </form>
                ) : (
                  <button type="button" className="mb-fr add" onClick={() => setAdding(true)}>
                    <Icon name="plus" />
                    <span className="in">{t('tasks.addSubtask')}</span>
                  </button>
                ))}
            </div>
          </>
        )}
        {hasTaskActivity(task) && (
          <>
            <div className="mb-cap">{t('tasks.activity')}</div>
            <div className="mb-group mb-act tlog">
              <TaskEntries task={task} team={team} today={today} />
            </div>
          </>
        )}
      </div>
    </Sheet>
      {labeling && <LabelSheet path={list} about={task.title} labels={labels} onChange={(next) => actions.update(list, task.id, { labels: next })} onClose={() => setLabeling(false)} />}
    </>
  );
}
