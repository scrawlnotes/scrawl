import { createNote, expect, test } from '../fixtures';

test('a new device opens on the welcome note, and closing it shows the start page', async ({ app, phone }) => {
  test.skip(phone, 'The phone has no tabs or start page.');
  await expect(app.getByRole('tab', { name: /Welcome to Scrawl/ })).toBeVisible();
  await app.getByRole('tab').getByRole('button', { name: /Close/ }).click();
  await expect(app.getByText('Start from a template')).toBeVisible();
  // The start page's Note makes a note.
  await app.getByRole('button', { name: /^Note/ }).first().click();
  await expect(app.getByRole('dialog', { name: 'New note' })).toBeVisible();
});

test('the phone opens on the welcome note, with Browse one tap away', async ({ app, phone }) => {
  test.skip(!phone);
  await app.getByRole('button', { name: 'Back to Browse' }).click();
  await expect(app.getByRole('heading', { name: 'Browse', level: 1 })).toBeVisible();
  for (const row of ['Quick notes', 'Inbox', 'Files', 'Trash']) await expect(app.getByRole('button', { name: row, exact: true })).toBeVisible();
});

test('the personal space syncs to OneDrive, and a note made before goes with it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await createNote(app, phone, 'Before sync');

  await app.getByRole('button', { name: 'Not synced', exact: true }).click();
  await app.getByRole('button', { name: /^Personal/ }).last().click();
  await app.getByRole('button', { name: 'Sync…' }).click();
  // Choosing OneDrive signs in to it, and its folders open; the folder is the last thing asked.
  await app.getByRole('dialog', { name: 'Sync Personal' }).getByRole('button', { name: /^OneDrive/ }).click();
  const choose = app.getByRole('dialog', { name: 'Choose a folder in OneDrive' });
  await choose.getByRole('button', { name: 'Sync to “Scrawl”' }).click();

  // The fake OneDrive of dev holds what was sent.
  await expect
    .poll(() => app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()?.paths('Scrawl').some((p: string) => p.endsWith('Before sync.md'))), { timeout: 20_000 })
    .toBe(true);
});

test('moving the personal space to another folder takes what only the old one had, then deletes the old copy', async ({ app, phone }) => {
  test.skip(phone, 'The move is the same window on a phone, in a sheet.');
  await app.getByRole('button', { name: 'Not synced', exact: true }).click();
  await app.getByRole('button', { name: /^Personal/ }).last().click();
  await app.getByRole('button', { name: 'Sync…' }).click();
  // Choosing OneDrive signs in to it, and its folders open; the folder is the last thing asked.
  await app.getByRole('dialog', { name: 'Sync Personal' }).getByRole('button', { name: /^OneDrive/ }).click();
  await app.getByRole('dialog', { name: 'Choose a folder in OneDrive' }).getByRole('button', { name: 'Sync to “Scrawl”' }).click();
  await expect(app.getByRole('button', { name: 'Change location…' })).toBeVisible();

  // A large file another device attached: a turn leaves it in the cloud, over 10 MB.
  await app.evaluate(async () => {
    const graph = (await import('/src/cloud.ts')).fakeGraph()!;
    await graph.put('Scrawl/_attachments/big.bin', 'x'.repeat(11 * 1024 * 1024));
    await graph.put('Scrawl/Big file.md', '![](_attachments/big.bin)\n');
  });
  await app.getByRole('button', { name: 'Sync now' }).last().click();
  await expect(app.getByRole('button', { name: 'Big file', exact: true })).toBeVisible({ timeout: 20_000 });

  await app.getByRole('button', { name: 'Change location…' }).click();
  await app.getByRole('dialog', { name: 'Sync Personal' }).getByRole('button', { name: /^OneDrive/ }).click();
  const choose = app.getByRole('dialog', { name: 'Choose a folder in OneDrive' });
  await choose.getByRole('option', { name: /Work/ }).click();
  await choose.getByRole('button', { name: 'Use “Work”' }).click();
  await app.getByRole('checkbox').check();
  // Written on another device just now: this one has not seen it yet.
  await app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()!.put('Scrawl/From the phone.md', 'Written on the phone\n'));
  await app.getByRole('button', { name: 'Move to OneDrive' }).click();

  const paths = (folder: string) => app.evaluate(async (at) => (await import('/src/cloud.ts')).fakeGraph()!.paths(at).filter((p: string) => !p.startsWith('.scrawl/')), folder);
  await expect.poll(() => paths('Work'), { timeout: 30_000 }).toEqual(expect.arrayContaining(['From the phone.md', '_attachments/big.bin']));
  // The old folder keeps only the mark that tells other devices where it went.
  await expect.poll(() => app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()!.paths('Scrawl')), { timeout: 20_000 }).toEqual([expect.stringMatching(/^\.scrawl\/moved\/\d+\.json$/)]);
});
