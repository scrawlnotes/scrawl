import { INBOX_TASKS, spaceOf } from '@scrawlnotes/core';

// Where a new task starts (design/new-task-place.md 3): adding from Tasks starts where a task was last
// added from it on this device, and a task about a record goes in the record's own space.

/** A task list, at its top level or in one of its sections. */
export interface Place {
  list: string;
  section: string | null;
}

const INBOX: Place = { list: INBOX_TASKS, section: null };

/** Where adding from Tasks starts: the place last added to; its list when the section is gone; Inbox when the list is, or before anything was added. */
export function addStart(addTo: Place | undefined, places: Place[]): Place {
  if (!addTo || !places.some((p) => p.list === addTo.list && p.section === null)) return INBOX;
  const sectionThere = addTo.section !== null && places.some((p) => p.list === addTo.list && p.section === addTo.section);
  return { list: addTo.list, section: sectionThere ? addTo.section : null };
}

/**
 * Where a task about a record goes: Inbox for a record of the personal space. In a shared space, the
 * place last added to from Tasks when it is in that space, else the first list of the space in
 * `places`; none when the space has no task list, as a task's links do not leave its space.
 */
export function recordPlace(dir: string, addTo: Place | undefined, places: Place[]): Place | null {
  const space = spaceOf(dir);
  if (space === null) return INBOX;
  const last = addStart(addTo, places);
  if (spaceOf(last.list) === space) return last;
  const first = places.find((p) => p.section === null && spaceOf(p.list) === space);
  return first ? { list: first.list, section: null } : null;
}
