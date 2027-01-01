import { addDays, assigneesOf, type Board, type CalendarPart, type Card, dayOf, dayRuns, dueToday, dueUpcoming, eventsOn, GIVEN, keyOf, minutesOfDay, monthDays, movedValues, recordLabel, type Task, type TasksLook, timedOn, type Undated, type Waiting, weekDays, withoutWaiting } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type CSSProperties, Fragment, useState } from 'react';
import { type CalendarBox, choiceColor, PhoneHours } from './Calendar';
import { Icon } from './Icon';
import { StillOpening } from './Loading';
import { Empty } from './sheets';
import { dateWords } from './TaskComposer';
import { CardRow, type Dated, type DueSubtask, placeOf, RecordRow, recordKey, recordsByDay, splitDueCards, splitDueSubtasks, SubtaskRow, subtaskRefOf, type TaskActions, TaskItem, TaskPage, WhoseContext } from './Tasks';
import type { SpacePeople } from './People';
import { aheadBox, CompletedToday, countOf, datedByDay, RepeatAheadRow, RepeatChip, repeatsAhead, dayHeading, type Entry, entryKey, EntryRow, freeWords, LoadLine, monthWords, NoDate, NoMatch, PeopleRows, useDayLoads, useNoDate, WaitingOnYou } from './Upcoming';
import { calendarColor, eventsShown, openCalendarEvent, useCalendarEvents, useCalendarReading } from './calendars';
import { EventBox, eventBoxes, openEventBox } from './OutlookEvents';
import { clockText } from './text';

// Tasks on a phone (design/tasks.md 5; Scheduled before, and Today and Upcoming before that): what
// its look asks for, as on a computer. Not as it opens, only what matches shows, without the
// calendars' events and records, and No date is unfolded; other work than one's own can go under
// whom it is given to. As it opens it is after the Phone views of the Upcoming and
// Calendar mockups: what is late first, with Reschedule, then today, always, with what was
// completed today, then only the days that have something, the free days between them in one faint
// line. Calendar is a tab of its own (design/calendar-and-menus.html), a day or the month. Day: the
// week's strip, the day's tasks and cards, then its hours with what has a time; swiped to the next
// day. Month: the month with a dot under each day that has something, and under it the tasks of the
// day chosen. + adds to the day it is on.

interface Shown {
  /** What is shown of every list and board: whose work the look asks for, filtered as it asks. */
  lists: Record<string, Task[]>;
  boards: Record<string, Board>;
  /** As it opens: the user's own work with nothing picked. */
  plain: boolean;
  today: string;
  actions: TaskActions;
  /** The spaces still read as the app opens, said under the days read so far. */
  still?: string | null;
}

interface Props extends Shown {
  /** How it is looked at; it keeps whether No date is unfolded. */
  look: TasksLook;
  onLook: (look: TasksLook) => void;
  /** What is shown that has no day, by its list or board. */
  undated: Undated[];
  /** The cards that wait on the person, first in the list as it opens (design/agent-tickets.md 3). */
  waiting?: readonly Waiting[];
  /** The list goes under whom the work is given to. */
  people: boolean;
  /** Everyone of every space, for whom work is given to. */
  team: SpacePeople | null;
}

/** What a phone's Calendar shows. */
export type PhoneCalendarView = 'day' | 'month';

interface CalendarProps extends Shown {
  /** What its Filter turned off. */
  hidden: readonly CalendarPart[];
  /** The day it is on, which + adds to. */
  day: string;
  onDay: (day: string) => void;
}

export const PhoneCalendar = ({ view, ...props }: CalendarProps & { view: PhoneCalendarView }) => (view === 'month' ? <PhoneMonth {...props} /> : <PhoneDay {...props} />);

export function PhoneUpcoming(props: Props) {
  const who = assigneesOf(props.look.choices);
  const mine = who.length === 1 && who[0] === GIVEN.me;
  if (!props.people)
    return (
      <WhoseContext.Provider value={mine ? (props.team?.me ?? null) : null}>
        <PhoneDays {...props} />
      </WhoseContext.Provider>
    );
  return (
    <TaskPage title={t('side.scheduled')} bare footer={<StillOpening text={props.still ?? null} />}>
      <PeopleRows lists={props.lists} boards={props.boards} today={props.today} actions={props.actions} team={props.team} />
    </TaskPage>
  );
}

/** Back to today, at the bottom left across from +, as a phone's calendar has it; shown only away from today. */
function TodayButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="mb-today" onClick={onClick}>
      {t('day.today')}
    </button>
  );
}

/** A day on a phone: its week's strip, a dot under each day that has something; the day's tasks and cards; its hours. */
function PhoneDay({ lists, boards, today, actions, day, onDay, plain, hidden, still = null }: CalendarProps) {
  const { byDay, records, tasks } = datedByDay(lists, boards, today, actions.dueSubtasks(), actions.dueRecords());
  const [target, setTarget] = useState<string | null>(null);
  // Outlook's events of the week shown: hollow on the hours, all day above them, a dot under their day.
  const week = weekDays(day);
  const fetched = useCalendarEvents(week[0]!, week.at(-1)!);
  const events = plain ? eventsShown(fetched, hidden) : [];
  const load = useDayLoads(lists, events, plain)(day);
  // What has a time is on the hours; the rest above them.
  const timed = records.filter((due) => minutesOfDay(due.start) !== null && due.start.slice(0, 10) === day);
  const entries = (byDay.get(day) ?? []).filter((entry) => !('calendar' in entry && timed.includes(entry.calendar)) && !('task' in entry && entry.task.time));
  const boxes: CalendarBox[] = timed.map((due) => ({
    key: `${due.collection}@${due.record.id}`,
    title: recordLabel(due.record) || t('collection.untitled'),
    start: due.start,
    end: due.end,
    minutes: due.minutes,
    color: choiceColor(due.colorField, due.choice),
    movable: !!movedValues(due.schema, due.view.calendar!, due, due.start),
  }));
  boxes.push(...eventBoxes(events, [day], today));
  // Tasks with a time, in their priority's color; one with no length is half an hour (design/day-planning.md 2.2).
  const now = new Date().toTimeString().slice(0, 5);
  const timedTasks = new Map(tasks.filter((each) => each.task.due === day && each.task.time).map((each) => [`task:${each.list}#${each.task.id}`, each]));
  for (const [key, { task }] of timedTasks) {
    boxes.push({
      key,
      title: task.title,
      start: `${day}T${task.time}`,
      minutes: task.duration ?? 30,
      color: task.priority < 4 ? `var(--sl-p${task.priority})` : 'var(--sl-faint)',
      task: true,
      late: day < today || (day === today && task.time! < now),
    });
  }
  const openBox = (box: CalendarBox) => {
    if (openEventBox(box, events)) return;
    const repeat = box.repeat && ahead.find((each) => aheadBox(each).key === box.key);
    if (repeat) return actions.open?.(repeat.list, repeat.task.id);
    const task = timedTasks.get(box.key);
    if (task) return actions.open?.(task.list, task.task.id);
    const due = timed.find((each) => `${each.collection}@${each.record.id}` === box.key);
    if (due) actions.openRecord(due.collection, due.record.id);
  };
  const allDay = eventsOn(events, day).filter((event) => !timedOn(event, day));
  // Repeating tasks that will be on it: faint, opened with a tap (design/day-planning.md 4.5).
  const ahead = repeatsAhead(lists, today, day, day).get(day) ?? [];
  boxes.push(...ahead.filter((each) => each.task.time).map(aheadBox));
  const aheadChips = ahead.filter((each) => !each.task.time);
  const move = (box: CalendarBox, start: string) => {
    const task = timedTasks.get(box.key);
    const when = t('calendar.moved', { name: box.title, when: `${dateWords(start.slice(0, 10), today)}, ${clockText(start.slice(11))}` });
    if (task) return actions.retime(task.list, task.task.id, { due: start.slice(0, 10), time: start.slice(11, 16) }, when);
    const due = timed.find((each) => `${each.collection}@${each.record.id}` === box.key);
    const values = due && movedValues(due.schema, due.view.calendar!, due, start);
    if (due && values) actions.moveRecord(due.collection, due.record.id, values, when);
  };
  // A task opens as its sheet, a card on its board, a subtask in its card or its record.
  const open = (entry: Entry) => {
    if ('calendar' in entry) return actions.openRecord(entry.calendar.collection, entry.calendar.record.id);
    if ('subtask' in entry) return 'board' in entry ? actions.openCard(entry.board, entry.card.id) : actions.openRecord(entry.collection, entry.record.id);
    if ('task' in entry) return actions.open?.(entry.list, entry.task.id);
    actions.openCard(entry.board, entry.card.id);
  };
  const chip = (entry: Entry) => {
    if ('calendar' in entry) {
      return (
        <button key={entryKey(entry)} type="button" className="mb-chip rec" style={{ '--cc': choiceColor(entry.calendar.colorField, entry.calendar.choice) } as CSSProperties} onClick={() => open(entry)}>
          <i className="sq" />
          <span>{recordLabel(entry.calendar.record) || t('collection.untitled')}</span>
        </button>
      );
    }
    const isCard = 'card' in entry && !('subtask' in entry);
    const { title, priority } = 'subtask' in entry ? entry.subtask : 'task' in entry ? entry.task : entry.card;
    return (
      <button key={entryKey(entry)} type="button" className={day < today ? 'mb-chip late' : 'mb-chip'} style={priority < 4 ? ({ '--pc': `var(--sl-p${priority})` } as CSSProperties) : undefined} onClick={() => open(entry)}>
        <i className={isCard ? 'sq' : undefined} />
        {isCard && boards[entry.board] && <span className="key">{keyOf(boards[entry.board]!, entry.card)}</span>}
        <span>{title}</span>
      </button>
    );
  };
  const reading = useCalendarReading(day, day) && plain;
  const nothing = entries.length + aheadChips.length + allDay.length + boxes.length === 0;
  return (
    <TaskPage title={t('calendar.calendar')} bare footer={<StillOpening text={still} />}>
      <div className="mb-wstrip">
        {week.map((each) => {
          const busy = byDay.has(each) || eventsOn(events, each).length > 0;
          return (
            <button key={each} type="button" data-day={each} className={[each === day && 'on', each === today && 'today', target === each && 'drop'].filter(Boolean).join(' ') || undefined} aria-pressed={each === day} aria-label={dateWords(each, today)} onClick={() => onDay(each)}>
              <small>{new Date(`${each}T12:00:00`).toLocaleDateString(locale(), { weekday: 'narrow' })}</small>
              <b>{Number(each.slice(8))}</b>
              <i className={busy ? undefined : 'no'} />
            </button>
          );
        })}
      </div>
      {load && !nothing && (
        <div className="mb-dload">
          <LoadLine load={load} />
        </div>
      )}
      {entries.length + aheadChips.length + allDay.length > 0 && (
        <div className="mb-allday">
          {entries.map(chip)}
          {aheadChips.map((each) => (
            <RepeatChip key={each.task.id} ahead={each} className="mb-chip" onOpen={() => actions.open?.(each.list, each.task.id)} />
          ))}
          {allDay.map((event) => (
            <button key={`${event.calendar}|${event.id}`} type="button" className="mb-chip ol" style={{ '--cc': calendarColor(event) } as CSSProperties} onClick={() => openCalendarEvent(event)}>
              <i />
              <span>{event.title || t('outlook.noTitle')}</span>
            </button>
          ))}
        </div>
      )}
      <PhoneHours day={day} today={today} boxes={boxes} onOpen={openBox} onSwipe={(by) => onDay(addDays(day, by))} onMove={move} onTarget={setTarget} empty={nothing && <NothingOn day={day} today={today} reading={reading} actions={actions} />} />
      {day !== today && <TodayButton onClick={() => onDay(today)} />}
    </TaskPage>
  );
}

function PhoneDays({ lists, boards, today, actions, plain, look, onLook, undated, waiting = [], still = null }: Props) {
  const due = dueToday(lists, today);
  // What waits on the person comes first, and not again on its day.
  const cards = splitDueCards(withoutWaiting(boards, waiting), today);
  const subtasks = splitDueSubtasks(actions.dueSubtasks(), today);
  const tasksOn = new Map(dueUpcoming(lists, today).map((d) => [d.day, d.tasks]));
  tasksOn.set(today, due.today);
  cards.later.set(today, cards.today);
  subtasks.later.set(today, subtasks.today);
  const recordsOn = recordsByDay(actions.dueRecords(), today);
  // Outlook's events, as far ahead as the records go: a day with only events is not a free one.
  const fetched = useCalendarEvents(today, addDays(today, 62));
  const events = plain ? fetched : [];
  const reading = useCalendarReading(today, addDays(today, 62));
  const loadOn = useDayLoads(lists, events, plain);
  const eventDays = events.flatMap((event) => (event.lastDay < today ? [] : [event.day < today ? today : event.day]));
  const busy = [...[...tasksOn, ...cards.later, ...subtasks.later, ...recordsOn].filter(([, on]) => on.length > 0).map(([day]) => day), ...eventDays];
  // A program's days that went by with nothing written for them stay in Overdue (design/gym.md 4.3).
  const lateRecords = actions.dueRecords().filter((d) => d.late);
  const finishedToday = Object.values(lists).some((tasks) => tasks.some((task) => task.done && task.completed && dayOf(new Date(task.completed)) === today));
  const late: Dated[] = [
    ...due.overdue.map(({ list, task }) => ({ list, id: task.id })),
    ...cards.overdue.map(({ board, card }) => ({ board, id: card.id })),
    ...subtasks.overdue.map(subtaskRefOf),
  ];
  const noDate = countOf(undated);
  const { unfolded, fold } = useNoDate(plain, look, onLook);
  const nothing = busy.length + late.length + lateRecords.length + waiting.length === 0 && !finishedToday && noDate === 0;
  // As it opens today is always there once anything is: what is due today, or that nothing is, and what was completed today. Filtered, only the days that have something.
  const runs = plain ? dayRuns(nothing ? [] : [today, ...busy], today) : dayRuns(busy, today).filter((run) => 'day' in run);
  const countOn = (day: string) => (tasksOn.get(day)?.length ?? 0) + (cards.later.get(day)?.length ?? 0) + (subtasks.later.get(day)?.length ?? 0) + (recordsOn.get(day)?.length ?? 0);

  const item = ({ list, task }: { list: string; task: Task }) => (
    <TaskItem key={`${list}/${task.id}`} list={list} task={task} tasks={lists[list] ?? []} today={today} showDone={false} actions={actions} flat byDay />
  );
  const cardItem = ({ board, card }: { board: string; card: Card }) => (
    <CardRow key={`${board}#${card.id}`} board={board} whole={boards[board]!} card={card} today={today} actions={actions} byDay />
  );
  const subtaskItem = (d: DueSubtask) => <SubtaskRow key={`${placeOf(d)}~${d.subtask.id}`} due={d} today={today} actions={actions} byDay />;
  const reschedule = () => actions.pickDay?.(t('tasks.rescheduleTitle', { count: late.length }), (day) => actions.reschedule(late, day));

  return (
    <TaskPage title={t('side.scheduled')} bare footer={<StillOpening text={still} />}>
      {plain && <WaitingOnYou waiting={waiting} boards={boards} today={today} actions={actions} />}
      {late.length + lateRecords.length > 0 && (
        <>
          <div className="sec" data-day="late">
            {t('tasks.overdue')} <small>{late.length + lateRecords.length}</small>
            {late.length > 0 && (
              <button type="button" className="resch" onClick={reschedule}>
                {t('tasks.reschedule')}
              </button>
            )}
          </div>
          {due.overdue.map(item)}
          {cards.overdue.map(cardItem)}
          {subtasks.overdue.map(subtaskItem)}
          {lateRecords.map((d) => (
            <RecordRow key={recordKey(d)} due={d} day={d.day!} today={today} actions={actions} />
          ))}
        </>
      )}
      {runs.map((run) =>
        'free' in run ? (
          <div key={`free:${run.free.from}`} className="mb-gap">
            {freeWords(run.free, today)}
          </div>
        ) : (
          <Fragment key={run.day}>
            <div className="sec" data-day={run.day}>
              {dayHeading(run.day, today)} {countOn(run.day) > 0 && <small>{countOn(run.day)}</small>}
              {loadOn(run.day) && <LoadLine load={loadOn(run.day)!} />}
            </div>
            {plain && <EventBox day={run.day} today={today} />}
            {(tasksOn.get(run.day) ?? []).map(item)}
            {(cards.later.get(run.day) ?? []).map(cardItem)}
            {(subtasks.later.get(run.day) ?? []).map(subtaskItem)}
            {(recordsOn.get(run.day) ?? []).map((due) => (
              <RecordRow key={recordKey(due)} due={due} day={run.day} today={today} actions={actions} />
            ))}
            {plain && run.day === today && countOn(today) === 0 && <p className="task-empty">{t('tasks.nothingToday')}</p>}
            {plain && run.day === today && <CompletedToday lists={lists} today={today} actions={actions} />}
          </Fragment>
        ),
      )}
      {noDate > 0 && <NoDate undated={undated} lists={lists} boards={boards} today={today} actions={actions} unfolded={unfolded} onFold={fold} />}
      {nothing && (plain && reading ? <p className="task-empty">{t('outlook.reading')}</p> : plain ? <Empty icon="week" title={t('phone.emptyUpcoming')} text={t('phone.emptyUpcomingText')} /> : <NoMatch />)}
    </TaskPage>
  );
}

/** What a day with nothing on it says, or that the calendars are still being read, and the row that adds a task to it. */
function NothingOn({ day, today, reading, actions }: { day: string; today: string; reading: boolean; actions: TaskActions }) {
  return (
    <>
      <p className="task-empty">{t(reading ? 'outlook.reading' : 'tasks.nothingOnDay')}</p>
      <button type="button" className="qa mb-addday" onClick={() => actions.quickAdd?.(day)}>
        <Icon name="plus" />
        {t('tasks.addOn', { day: dateWords(day, today) })}
      </button>
    </>
  );
}

function PhoneMonth({ lists, boards, today, actions, day, onDay, plain, hidden, still = null }: CalendarProps) {
  const [month, setMonth] = useState(day.slice(0, 7));
  const { byDay } = datedByDay(lists, boards, today, actions.dueSubtasks(), actions.dueRecords());
  const entries = byDay.get(day) ?? [];
  const ahead = repeatsAhead(lists, today, day, day).get(day) ?? [];
  // Outlook's events: a dot under their days, and the chosen day's at the head of its list.
  const shown = monthDays(month);
  const fetched = useCalendarEvents(shown[0]! < day ? shown[0]! : day, shown.at(-1)! > day ? shown.at(-1)! : day);
  const events = plain ? eventsShown(fetched, hidden) : [];
  const dayEvents = eventsOn(events, day);
  const reading = useCalendarReading(day, day) && plain;
  const shift = (by: number) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const first = new Date(y, m - 1 + by, 1);
    setMonth(`${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`);
  };
  const initials = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }));
  const row = (entry: Entry) => <EntryRow key={entryKey(entry)} entry={entry} lists={lists} boards={boards} today={today} actions={actions} />;

  return (
    <TaskPage title={t('calendar.calendar')} bare footer={<StillOpening text={still} />}>
      <div className="mb-month">
        <div className="mh">
          {monthWords(month)}
          <span>
            <button type="button" aria-label={t('phone.previousMonth')} onClick={() => shift(-1)}>
              <Icon name="back" />
            </button>
            <button type="button" aria-label={t('phone.nextMonth')} onClick={() => shift(1)}>
              <Icon name="chevron" />
            </button>
          </span>
        </div>
        <div className="wd" aria-hidden="true">
          {initials.map((initial, i) => (
            <span key={i}>{initial}</span>
          ))}
        </div>
        <div className="days">
          {shown.map((each) => {
            const busy = byDay.has(each) || eventsOn(events, each).length > 0;
            const className = [each.slice(0, 7) !== month && 'out', busy && 'busy', each === today && 'today', each === day && 'on'].filter(Boolean).join(' ');
            return (
              <button key={each} type="button" className={className || undefined} aria-pressed={each === day} aria-label={dateWords(each, today)} onClick={() => onDay(each)}>
                <b>{Number(each.slice(8))}</b>
                <i className={busy ? undefined : 'no'} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="sec">
        {dayHeading(day, today)} {entries.length > 0 && <small>{entries.length}</small>}
      </div>
      {plain && <EventBox day={day} today={today} hidden={hidden} />}
      {entries.map(row)}
      {ahead.map((each) => (
        <RepeatAheadRow key={each.task.id} ahead={each} lists={lists} today={today} actions={actions} />
      ))}
      {entries.length === 0 && ahead.length === 0 && dayEvents.length === 0 && <NothingOn day={day} today={today} reading={reading} actions={actions} />}
      {(day !== today || month !== today.slice(0, 7)) && (
        <TodayButton
          onClick={() => {
            setMonth(today.slice(0, 7));
            onDay(today);
          }}
        />
      )}
    </TaskPage>
  );
}

/** Whose work Tasks shows, under its title on a phone: a touch opens the sheet that picks it. */
export function PhoneScope({ text, onOpen }: { text: string; onOpen: () => void }) {
  return (
    <button type="button" className="mb-tk-scope" aria-haspopup="dialog" onClick={onOpen}>
      {text}
      <Icon name="chevron" />
    </button>
  );
}

/** Day or Month, as chips in a row of their own under Calendar's title. */
export function PhoneViews({ view, onView }: { view: PhoneCalendarView; onView: (view: PhoneCalendarView) => void }) {
  return (
    <div className="mb-tk-views" role="tablist">
      {(['day', 'month'] as const).map((each) => (
        <button key={each} type="button" role="tab" aria-selected={view === each} onClick={() => onView(each)}>
          {t(`calendar.${each}`)}
        </button>
      ))}
    </div>
  );
}
