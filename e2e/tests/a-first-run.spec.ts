import { connectWays, createNote, expect, phoneSettings, test, vaultFile } from '../fixtures';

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

  // Choosing OneDrive signs in to it, and its folders open; the folder is the last thing asked.
  await (await connectWays(app, phone)).getByRole('button', { name: /^Sync with OneDrive/ }).click();
  const choose = app.getByRole('dialog', { name: 'Choose a folder in OneDrive' });
  await choose.getByRole('button', { name: 'Sync to “Scrawl”' }).click();

  // The fake OneDrive of dev holds what was sent.
  await expect
    .poll(() => app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()?.paths('Scrawl').some((p: string) => p.endsWith('Before sync.md'))), { timeout: 20_000 })
    .toBe(true);
});

test('moving the personal space to another folder takes what only the old one had, then deletes the old copy', async ({ app, phone }) => {
  test.skip(phone, 'The move is the same window on a phone, in a sheet.');
  // Choosing OneDrive signs in to it, and its folders open; the folder is the last thing asked.
  await (await connectWays(app, phone)).getByRole('button', { name: /^Sync with OneDrive/ }).click();
  await app.getByRole('dialog', { name: 'Choose a folder in OneDrive' }).getByRole('button', { name: 'Sync to “Scrawl”' }).click();
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  await app.getByRole('button', { name: /^Personal/ }).last().click();
  await expect(app.getByRole('button', { name: 'Move to another place…' })).toBeVisible();

  // A large file another device attached: a turn leaves it in the cloud, over 10 MB.
  await app.evaluate(async () => {
    const graph = (await import('/src/cloud.ts')).fakeGraph()!;
    await graph.put('Scrawl/_attachments/big.bin', 'x'.repeat(11 * 1024 * 1024));
    await graph.put('Scrawl/Big file.md', '![](_attachments/big.bin)\n');
  });
  await app.getByRole('button', { name: 'Sync now' }).last().click();
  await expect(app.getByRole('button', { name: 'Big file', exact: true })).toBeVisible({ timeout: 20_000 });

  await app.getByRole('button', { name: 'Move to another place…' }).click();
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

  // Moved back, the mark goes: a device connecting here now is in the right place.
  await app.getByRole('button', { name: 'Move to another place…' }).click();
  await app.getByRole('dialog', { name: 'Sync Personal' }).getByRole('button', { name: /^OneDrive/ }).click();
  await choose.getByRole('option', { name: /Scrawl/ }).click();
  await choose.getByRole('button', { name: 'Use “Scrawl”' }).click();
  await app.getByRole('button', { name: 'Move to OneDrive' }).click();
  await expect.poll(() => paths('Scrawl'), { timeout: 30_000 }).toEqual(expect.arrayContaining(['From the phone.md']));
  await expect.poll(() => app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()!.paths('Scrawl').filter((p: string) => p.startsWith('.scrawl/moved'))), { timeout: 20_000 }).toEqual([]);
});

// A device set up after Personal moved: the mark in the old folder is from before it connected.
test('a device connected to the folder Personal moved from is told so before anything comes, and may use it all the same', async ({ app, phone }) => {
  const connect = async () => {
    await (await connectWays(app, phone)).getByRole('button', { name: /^Sync with OneDrive/ }).click();
    await app.getByRole('dialog', { name: 'Choose a folder in OneDrive' }).getByRole('button', { name: 'Sync to “Scrawl”' }).click();
  };
  const openPersonal = async () => {
    if (phone) await phoneSettings(app);
    else await app.getByRole('button', { name: 'Settings', exact: true }).click();
    await app.getByRole('button', { name: /^Spaces/ }).first().click();
    await app.getByRole('button', { name: /^Personal/ }).last().click();
  };
  const at = Date.now() - 14 * 24 * 60 * 60 * 1000;
  await app.evaluate(async (when) => {
    const { oneDrive, fakeGraph } = await import('/src/cloud.ts');
    oneDrive();
    const graph = fakeGraph()!;
    await graph.put('Scrawl/Old plan.md', 'From before\n');
    await graph.put(`Scrawl/.scrawl/moved/${when}.json`, JSON.stringify({ to: { provider: 'server', account: 'ada@scrawl.test', place: { url: 'https://team.example.com', space: 'sp-mine' } }, by: 'Desktop PC', at: when }));
  }, at);

  await connect();
  await openPersonal();
  await expect(app.getByText(phone ? /Moved/ : 'Moved to team.example.com on Desktop PC · syncing here stopped').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
  expect(await vaultFile(app, 'Old plan.md')).toBeNull();
  expect(await app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()!.paths('Scrawl'))).toEqual([`.scrawl/moved/${at}.json`, 'Old plan.md']);

  // Told once, connecting there again is the person's choice.
  await app.getByRole('button', { name: 'Stop syncing…' }).click();
  await app.getByRole('dialog', { name: 'Stop syncing' }).getByRole('button', { name: phone ? 'Stop' : 'Stop syncing' }).click();
  await app.getByRole('button', { name: /^OneDrive/ }).filter({ visible: true }).click();
  await app.getByRole('dialog', { name: 'Choose a folder in OneDrive' }).getByRole('button', { name: 'Sync to “Scrawl”' }).click();
  await expect.poll(() => vaultFile(app, 'Old plan.md'), { timeout: 20_000 }).toBe('From before\n');
});
