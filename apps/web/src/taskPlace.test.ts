import { INBOX_TASKS } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';
import { addStart, type Place, recordPlace } from './taskPlace';

const inbox: Place = { list: INBOX_TASKS, section: null };
const work: Place = { list: 'Work.tasks.json', section: null };
const team: Place = { list: '@sp-aaaaaaaa/Team.tasks.json', section: null };
const teamSoon: Place = { list: '@sp-aaaaaaaa/Team.tasks.json', section: 's1' };
const other: Place = { list: '@sp-bbbbbbbb/Other.tasks.json', section: null };
const places = [inbox, work, team, teamSoon, other];

describe('where adding from Tasks starts', () => {
  it('is Inbox before anything was added', () => {
    expect(addStart(undefined, places)).toEqual(inbox);
  });

  it('is the place last added to, with its section', () => {
    expect(addStart(teamSoon, places)).toEqual(teamSoon);
  });

  it('is the list when the section is gone, Inbox when the list is', () => {
    expect(addStart({ ...team, section: 'gone' }, places)).toEqual(team);
    expect(addStart({ list: 'Gone.tasks.json', section: null }, places)).toEqual(inbox);
  });
});

describe('where a task about a record goes', () => {
  it('is Inbox for a record of the personal space, wherever adding from Tasks starts', () => {
    expect(recordPlace('Companies', team, places)).toEqual(inbox);
  });

  it('is the place last added to when it is in the record’s space', () => {
    expect(recordPlace('@sp-aaaaaaaa/Companies', teamSoon, places)).toEqual(teamSoon);
  });

  it('is the first list of the record’s space when the place last added to is elsewhere', () => {
    expect(recordPlace('@sp-aaaaaaaa/Companies', work, places)).toEqual(team);
    expect(recordPlace('@sp-bbbbbbbb/Clients/Companies', undefined, places)).toEqual(other);
  });

  it('is none in a space with no task list', () => {
    expect(recordPlace('@sp-cccccccc/Companies', team, places)).toBeNull();
  });
});
