import { addDays, type CalendarEvent, type Card, isAgent, type PersonRef, type Priority, refKey, refOf, sameLabel, type Task } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type ComponentProps, createContext, type MouseEvent, useContext, useState } from 'react';
import { onPage } from './device';
import type { MenuItem } from './dialogs';
import type { Labels } from './labels';
import { assigneeLabel, firstName, givable, type SpacePeople, tickPerson } from './People';
import { priorityItems } from './PhoneTasks';
import { DatePop } from './TaskComposer';
import { dueLabel, nextWeek } from './Tasks';

// The right click on a computer (design/calendar-and-menus.html): a screen's own ground opens the
// screen's menu, what is added there, how it is shown, then what is done with the thing itself; a
// card or a task opens its own, with its status, priority, person, day and labels changed there.
// On text, a link, an image or a field the browser's menu opens as before. A phone has none of it.

/** What the menus are opened with, and what they share; none on a phone. */
export interface RightClick {
  /** A menu at the pointer, its rows with their icons. */
  open: (event: MouseEvent, items: MenuItem[]) => void;
  /** What is done with an item wherever it shows: its star, Move to…, Rename and Delete. */
  own: (path: string) => MenuItem[];
  /** A collection's Export and Import…. */
  files: (path: string) => MenuItem[];
  /** A task's menu; `subtask` starts one under it, where one can be typed. */
  task: (event: MouseEvent, list: string, task: Task, subtask?: () => void) => void;
  /** A card's menu; `open` opens it where it is. */
  card: (event: MouseEvent, board: string, card: Card, open: () => void) => void;
  /** An event's menu in a calendar; `word` says where it opens. */
  event: (event: MouseEvent, shown: CalendarEvent, word: string) => void;
  /** Picks a day where the pointer was. */
  pickDay: (event: MouseEvent, onPick: (day: string | null) => void) => void;
  /** Schedules a meeting on a day; none without a server that has meetings. */
  schedule?: (day: string) => void;
}

export const RightClickContext = createContext<RightClick | null>(null);
export const useRightClick = () => useContext(RightClickContext);

/** What has a menu of its own, or the browser's. */
const NOT_GROUND = [
  'a, button, input, textarea, select, label, img, video, audio, [contenteditable="true"], .cm-editor',
  '.menu, [role="dialog"], [role="button"], [role="tab"], [role="row"], [role="columnheader"], [data-row]',
  '.it, .task, .flrow, .trow, .vc-mr, .kv-row, .rl-row, .qn-card',
].join(', ');

/** Whether an element's own words are under the pointer. */
const onWords = (element: Element, x: number, y: number) =>
  [...element.childNodes].some((node) => {
    if (node.nodeType !== Node.TEXT_NODE || !node.textContent!.trim()) return false;
    const range = document.createRange();
    range.selectNodeContents(node);
    return [...range.getClientRects()].some((box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom);
  });

/** Whether a right click is on the free ground of what it is handled on: not on words, a control or a row, nor on something inside that took it. */
export function isGround(event: MouseEvent): boolean {
  const target = event.target as Element;
  if (event.defaultPrevented || !event.currentTarget.contains(target)) return false;
  const thing = target.closest(NOT_GROUND);
  return !(thing && event.currentTarget.contains(thing)) && !onWords(target, event.clientX, event.clientY);
}

/** Opens a screen's menu on a right click on its ground. */
export function useGround(items: (event: MouseEvent) => MenuItem[]): (event: MouseEvent) => void {
  const right = useRightClick();
  return (event) => {
    if (right && isGround(event)) right.open(event, items(event));
  };
}

const nothing = () => undefined;

/** Due ›: today, tomorrow, next week, a day picked, or none. */
export const dueItem = (label: string, due: string | null | undefined, today: string, set: (due: string | null) => void, pick: () => void): MenuItem => {
  const day = (name: string, value: string): MenuItem => ({ label: name, checked: due === value, run: () => set(value) });
  return {
    label,
    icon: 'calendar',
    run: nothing,
    ...(due && { value: dueLabel(due, today) }),
    items: [
      day(t('day.today'), today),
      day(t('day.tomorrow'), addDays(today, 1)),
      day(t('tasks.nextWeek'), nextWeek(today)),
      { label: t('tasks.pickDate'), run: pick },
      ...(due ? [{ label: t('tasks.noDate'), apart: true, run: () => set(null) }] : []),
    ],
  };
};

/** Priority ›: each with its flag. */
export const priorityItem = (current: Priority, set: (priority: Priority) => void): MenuItem => ({
  label: t('tasks.priority'),
  icon: 'flag',
  run: nothing,
  ...(current < 4 && { value: t('tasks.priorityShort', { n: current }) }),
  items: priorityItems(current, set),
});

/** Give to ›: nobody, the people of the space, then its agents; nothing in the personal space. A task is given to the one picked. */
export const giveItem = (team: SpacePeople | null, current: PersonRef | null | undefined, set: (to: PersonRef | null) => void): MenuItem[] =>
  giveRows(team, current ? [current] : [], (to) => ({ checked: to ? refKey(to) === refKey(current) : !current, run: () => set(to) }));

/** Give to › of a card, which several people can have: a click ticks one and the menu stays; they are written once, as it closes. */
export const giveSeveralItem = (team: SpacePeople | null, given: PersonRef[], set: (people: PersonRef[]) => void): MenuItem[] => {
  let ticked = given;
  const has = (list: PersonRef[], who: PersonRef) => list.some((each) => refKey(each) === refKey(who));
  const rows = giveRows(team, given, (to) => ({ ticked: () => (to ? has(ticked, to) : ticked.length === 0), run: () => (ticked = tickPerson(ticked, to)) }));
  return rows.map((row) => ({ ...row, closed: () => (ticked.length !== given.length || ticked.some((each) => !has(given, each))) && set(ticked) }));
};

const giveRows = (team: SpacePeople | null, given: PersonRef[], row: (to: PersonRef | null) => Pick<MenuItem, 'run' | 'checked' | 'ticked'>): MenuItem[] => {
  if (!team) return [];
  const { humans, agents } = givable(team);
  return [
    {
      label: t('menu.giveTo'),
      icon: 'people',
      run: nothing,
      ...(given.length > 0 && { value: given.length > 2 ? t('count.people', { count: given.length }) : given.map((each) => firstName(each, team.people)).join(', ') }),
      items: [
        { label: t('people.nobody'), ...row(null) },
        ...[...humans, ...agents].map((person, i) => ({
          label: assigneeLabel(refOf(person), team.people),
          apart: i === 0 || (isAgent(person) && i === humans.length),
          ...row(refOf(person)),
        })),
      ],
    },
  ];
};

/** Labels ›: the space's, those it has ticked and first, the most used next; and where they are made. */
export const labelsItem = (labels: Labels, path: string, picked: string[], set: (labels: string[]) => void): MenuItem => {
  const has = (name: string) => picked.some((each) => sameLabel(each, name));
  const rest = labels
    .of(path)
    .filter((use) => !has(use.name))
    .sort((a, b) => b.tasks + b.cards - (a.tasks + a.cards) || a.name.localeCompare(b.name));
  const names = [...picked, ...rest.map((use) => use.name)];
  return {
    label: t('tasks.labels'),
    icon: 'tag',
    run: nothing,
    items: [
      ...names.map((name) => ({ label: name, checked: has(name), run: () => set(has(name) ? picked.filter((each) => !sameLabel(each, name)) : [...picked, name]) })),
      { label: t('labels.edit'), apart: names.length > 0, run: () => labels.edit(path) },
    ],
  };
};

/** View ›: the ways a screen can be looked at, the one it is on ticked. */
export const viewItem = <V extends string>(ways: { value: V; label: string }[], current: V, choose: (view: V) => void): MenuItem => ({
  label: t('side.view'),
  icon: 'eye',
  run: nothing,
  value: ways.find((way) => way.value === current)?.label,
  items: ways.map((way) => ({ label: way.label, checked: way.value === current, run: () => choose(way.value) })),
});

/** The day picker a menu opens, where the pointer was. */
export function DayAt({ at, ...rest }: { at: { x: number; y: number } } & Omit<ComponentProps<typeof DatePop>, 'anchor'>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <span ref={setAnchor} style={{ position: 'fixed', left: onPage(at.x), top: onPage(at.y) }} />
      {anchor && <DatePop anchor={anchor} {...rest} />}
    </>
  );
}
