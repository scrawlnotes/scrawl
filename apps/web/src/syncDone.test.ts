import type { SyncJob } from '@scrawlnotes/core';
import { describe, expect, it } from 'vitest';
import { doneGroups, takenWhy } from './syncWords';

const job = (path: string, o: Partial<SyncJob> = {}): SyncJob => ({ path, kind: 'up', size: 0, state: 'done', result: 'sent', ...o });

describe('the Done tab with what this person no longer sees (design/permissions.md 3.3)', () => {
  it('puts what went from this device on top and what took another name apart from the rest', () => {
    const finance = job('Finance', { kind: 'hidden', result: 'hidden', items: 2 });
    const renamed = job('Sales/Discounts we can give 2.md', { from: 'Sales/Discounts we can give.md', taken: true });
    const brought = job('meetings/Standup 10-23.md', { kind: 'down', result: 'brought' });
    const groups = doneGroups([brought, renamed, finance], (each) => each);
    expect(groups).toEqual({ gone: [finance], taken: [renamed], rest: [brought] });
  });

  it('says why a file was renamed, by its new name without the extension', () => {
    expect(takenWhy('Acme', job('Sales/Discounts we can give 2.md', { taken: true }))).toBe('Acme has something by this name that you can’t see, so this was renamed Discounts we can give 2.');
    expect(takenWhy('Acme', job('Tasks 2.tasks.json', { taken: true }))).toMatch(/renamed Tasks 2\.$/);
    // A folder's name is all of it.
    expect(takenWhy('Acme', job('Plans v1.2', { taken: true, folder: true }))).toMatch(/renamed Plans v1\.2\.$/);
  });
});
