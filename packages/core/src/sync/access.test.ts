import { describe, expect, it } from 'vitest';
import { createCollection } from '../collection';
import { MemoryFs } from '../fs';
import { createNote } from '../vault';
import { readPendingAccess, restrictingFirst } from './access';

describe('what Create makes restricted (design/permissions.md 5.4)', () => {
  it('asks for the restriction of the first thing made, before it is written, and of nothing after it', async () => {
    // What the sync would see as the note is written: its restriction there already.
    const seen: string[] = [];
    class Watched extends MemoryFs {
      override async writeText(path: string, text: string) {
        if (!path.startsWith('.scrawl/')) seen.push((await readPendingAccess(this)).map((each) => each.path).join());
        return super.writeText(path, text);
      }
    }
    const fs = new Watched();
    await fs.mkdir('Sales');
    const path = await createNote(restrictingFirst(fs, ['deniz', 'mert']), 'Sales', 'Pricing');
    expect(path).toBe('Sales/Pricing.md');
    expect(seen).toEqual(['Sales/Pricing.md']);
    expect((await readPendingAccess(fs)).map((each) => [each.path, each.people])).toEqual([['Sales/Pricing.md', ['deniz', 'mert']]]);
  });

  it('restricts a collection by its folder, not by the files written in it', async () => {
    const fs = new MemoryFs();
    const dir = await createCollection(restrictingFirst(fs, ['kaan']), '', 'Payments', 'payments');
    expect((await readPendingAccess(fs)).map((each) => each.path)).toEqual([dir]);
  });
});
