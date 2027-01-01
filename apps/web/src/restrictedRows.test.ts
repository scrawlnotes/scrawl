import { describe, expect, it, vi } from 'vitest';
import { restrictedRows } from './ServerPeople';

// The page's windows and what they bring need a browser as they load; the rows need none of them.
vi.mock('./AccessWindow', () => ({}));
vi.mock('./dialogs', () => ({}));
vi.mock('./Moderation', () => ({}));
vi.mock('./SyncViews', () => ({}));
vi.mock('./Tasks', () => ({}));
vi.hoisted(() => {
  Object.assign(globalThis, { window: globalThis, addEventListener: () => undefined });
});

const rule = (path: string, kind: 'file' | 'dir' = 'file') => ({ space: 'sp-acme', path, kind, people: ['deniz'], by: 'deniz', at: 0 });

describe('restrictedRows', () => {
  it('names each item without its ending, says where it is, and leaves out what is in the trash', () => {
    const rows = restrictedRows([rule('Finance', 'dir'), rule('Sales/Discounts we can give.md'), rule('Sales/Deals.board.json'), rule('.scrawl/trash/Old.md')], () => 'Acme');
    expect(rows.map(({ icon, name, place, where }) => ({ icon, name, place, where }))).toEqual([
      { icon: 'folder', name: 'Finance', place: 'Acme', where: 'Folder in Acme' },
      { icon: 'note', name: 'Discounts we can give', place: 'Acme › Sales', where: 'Note in Acme › Sales' },
      { icon: 'board', name: 'Deals', place: 'Acme › Sales', where: 'Board in Acme › Sales' },
    ]);
  });
});
