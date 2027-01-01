import { type Page } from '@playwright/test';
import { browse, createNote, editor, expect, holdAndDrag, joinSpace, noteMenu, phoneSettings, test, typeInto, vaultFile, wizardTo } from '../fixtures';
import { agentOf, invite, person, spaceFile, spaceWithInvite } from '../server';

// The phone's own ways of what other tests do on a computer: its pages, sheets and share sheet.
test.describe.configure({ timeout: 90_000 });

/** What the phone hands to its share sheet, as a test sees it: each file's name and text. */
async function catchShares(page: Page) {
  await page.evaluate(() => {
    const shared: { name: string; text: string }[] = ((window as any).__shared = []);
    Object.assign(navigator, {
      canShare: () => true,
      share: async ({ files }: { files: File[] }) => {
        for (const file of files) shared.push({ name: file.name, text: await file.text() });
      },
    });
  });
  return () => page.evaluate(() => (window as any).__shared as { name: string; text: string }[]);
}

test('on a phone History opens as a page on the note, and Back closes it', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Versions');
  await typeInto(editor(app), 'Now');
  await expect.poll(() => vaultFile(app, 'Versions.md')).toBe('Now');
  await noteMenu(app, phone, 'Versions');
  await app.getByRole('menuitem', { name: /^History/ }).click();
  await expect(app.getByText('Current version').first()).toBeVisible();
  await app.getByRole('button', { name: /^Back/ }).first().click();
  await expect(app.getByText('Current version')).toHaveCount(0);
  await expect(editor(app)).toContainText('Now');
});

test('on a phone a note goes out to the share sheet as Markdown and as a PDF', async ({ app, phone }) => {
  test.skip(!phone);
  const shared = await catchShares(app);
  await createNote(app, phone, 'Exported');
  await typeInto(editor(app), '- one\ntwo');
  await expect.poll(() => vaultFile(app, 'Exported.md')).toBe('- one\n- two');
  for (const [kind, ext] of [['Markdown', 'md'], ['PDF', 'pdf']] as const) {
    await noteMenu(app, phone, 'Exported');
    await app.getByRole('menuitem', { name: /^Export/ }).click();
    await app.getByRole('option', { name: new RegExp(`^${kind}`) }).or(app.getByRole('button', { name: new RegExp(`^${kind}`) })).first().click();
    await expect.poll(async () => (await shared()).map((file) => file.name)).toContain(`Exported.${ext}`);
  }
  const files = await shared();
  expect(files.find((file) => file.name === 'Exported.md')?.text).toBe('- one\n- two');
  expect(files.find((file) => file.name === 'Exported.pdf')?.text.startsWith('%PDF-')).toBe(true);
});

test('on a phone the personal space syncs to OneDrive from Settings › Spaces, a note made before going with it', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Before sync');
  await phoneSettings(app);
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  await app.getByRole('button', { name: /^Personal/ }).first().click();
  await app.getByRole('button', { name: /^OneDrive/ }).click();
  // Signed in at once, its folders open; Scrawl, new, is picked, and syncing to it is the last tap.
  await app.getByRole('dialog', { name: 'Choose a folder in OneDrive' }).getByRole('button', { name: 'Sync to “Scrawl”' }).click();
  await expect(app.getByRole('dialog')).toHaveCount(0);
  // The fake OneDrive of dev holds what was sent.
  await expect
    .poll(() => app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()?.paths('Scrawl').some((p: string) => p.endsWith('Before sync.md'))), { timeout: 20_000 })
    .toBe(true);
  // Stopped, only this phone does: the copy there stays.
  await app.getByRole('button', { name: 'Stop syncing…' }).click();
  await app.getByRole('dialog', { name: 'Stop syncing' }).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(app.getByRole('button', { name: 'Stop syncing…' })).toHaveCount(0);
  expect(await app.evaluate(async () => (await import('/src/cloud.ts')).fakeGraph()?.paths('Scrawl').some((p: string) => p.endsWith('Before sync.md')))).toBe(true);
});

async function openInbox(page: Page) {
  await browse(page, true);
  await page.getByRole('button', { name: /^Inbox( \d+)?$/ }).first().click();
}

/** Adds a task from the Inbox's +, the sheet closed after. */
async function addTask(page: Page, title: string) {
  await page.getByRole('button', { name: 'Create', exact: true }).last().click();
  const sheet = page.getByRole('dialog', { name: 'Add task' });
  await sheet.getByRole('textbox', { name: 'Task name' }).fill(title);
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
}

const inboxFile = async (page: Page) => JSON.parse((await vaultFile(page, 'Inbox.tasks.json')) ?? '{"tasks":[],"sections":[]}') as { tasks: { title: string; order: number }[]; sections?: { name: string }[] };

test('on a phone a section is added from the list’s menu', async ({ app, phone }) => {
  test.skip(!phone);
  await openInbox(app);
  await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Add section' }).click();
  await app.getByRole('textbox', { name: 'Section name' }).fill('Errands');
  await app.getByRole('button', { name: /^(Save|Add)$/ }).last().click();
  await expect.poll(async () => ((await inboxFile(app)).sections ?? []).map((section) => section.name)).toEqual(['Errands']);
});

test('on a phone the sections are chips over the list, and + adds to the one picked', async ({ app, phone }) => {
  test.skip(!phone);
  await openInbox(app);
  await addTask(app, 'Call mom');
  await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Add section' }).click();
  await app.getByRole('textbox', { name: 'Section name' }).fill('Errands');
  await app.getByRole('button', { name: /^(Save|Add)$/ }).last().click();
  const chips = app.getByRole('tablist', { name: 'Sections' });
  await chips.getByRole('tab', { name: /^Errands/ }).click();
  await expect(app.getByText('Call mom', { exact: true })).toHaveCount(0);
  await addTask(app, 'Buy milk');
  await expect.poll(async () => {
    const saved = JSON.parse((await vaultFile(app, 'Inbox.tasks.json')) ?? '{}') as { tasks?: { title: string; section?: string | null }[]; sections?: { id: string; name: string }[] };
    return saved.tasks?.find((task) => task.title === 'Buy milk')?.section === saved.sections?.find((section) => section.name === 'Errands')?.id;
  }).toBe(true);
  await chips.getByRole('tab', { name: /^All/ }).click();
  await expect(app.getByText('Call mom', { exact: true })).toBeVisible();
});

test('on a phone a task held and moved above another goes before it', async ({ app, phone }) => {
  test.skip(!phone);
  await openInbox(app);
  await addTask(app, 'Alpha');
  await addTask(app, 'Beta');
  const order = async () => [...(await inboxFile(app)).tasks].sort((a, b) => a.order - b.order).map((task) => task.title);
  await expect.poll(order).toEqual(['Alpha', 'Beta']);
  const beta = (await app.getByText('Beta', { exact: true }).first().boundingBox())!;
  const alpha = (await app.getByText('Alpha', { exact: true }).first().boundingBox())!;
  await holdAndDrag(app, { x: beta.x + 10, y: beta.y + beta.height / 2 }, { x: beta.x + 10, y: alpha.y + 2 });
  await expect.poll(order).toEqual(['Beta', 'Alpha']);
});

test('on a phone a task’s page in a shared space shows its Activity: who made it', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Chores');
  await joinSpace(app, space.link, person('Ada'), phone);
  await browse(app, phone);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Task list/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New task list' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Home');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
  await addTask(app, 'File taxes');
  await app.getByText('File taxes', { exact: true }).first().click();
  const log = app.locator('.tlog');
  await expect(log.getByText(/created this/)).toBeVisible();
  await expect(log.getByText(/You|Ada/).first()).toBeVisible();
});

/** A Simple board from Browse's Create, with one card in Todo, the card's page open. */
async function boardWithCard(page: Page, name: string, card: string) {
  await browse(page, true);
  await page.getByRole('button', { name: 'Create' }).last().click();
  await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
  await page.getByRole('button', { name: /^Template/ }).click();
  await page.getByRole('button', { name: /^Simple/ }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('dialog', { name: 'New board' }).getByRole('button', { name: 'Create' }).click();
  await page.getByRole('button', { name: /Add card$/ }).first().click();
  await page.getByRole('dialog').last().getByRole('textbox', { name: 'Card title' }).fill(card);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByText(card, { exact: true }).first().click();
}

test('on a phone a card’s Priority and Due are picked from its rows', async ({ app, phone }) => {
  test.skip(!phone);
  await boardWithCard(app, 'Launch', 'Book the venue');
  await app.getByRole('button', { name: /^Priority/ }).click();
  await app.getByRole('menuitem', { name: /Priority 1/ }).or(app.getByRole('button', { name: /^Priority 1/ })).first().click();
  await expect(app.getByRole('button', { name: /^Priority/ })).toContainText(/1/);
  await app.getByRole('button', { name: /^Due/ }).click();
  await app.getByRole('button', { name: /^Tomorrow/ }).first().click();
  await expect(app.getByRole('button', { name: /^Due/ })).toContainText('Tomorrow');
  await expect
    .poll(async () => {
      const board = JSON.parse((await vaultFile(app, 'Launch.board.json')) ?? '{"cards":[]}');
      const saved = board.cards.find((each: { title: string }) => each.title === 'Book the venue');
      return saved ? `${saved.priority} ${!!saved.due}` : null;
    })
    .toBe('1 true');
});

async function phoneBoard(page: Page, name: string, template: 'Simple' | 'Software') {
  await browse(page, true);
  await page.getByRole('button', { name: 'Create' }).last().click();
  await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
  await page.getByRole('button', { name: /^Template/ }).click();
  await page.getByRole('button', { name: new RegExp(`^${template}`) }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('dialog', { name: 'New board' }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}
const boardFile = async (page: Page, name: string) =>
  JSON.parse((await vaultFile(page, `${name}.board.json`)) ?? '{"columns":[],"cards":[]}') as { columns: { name: string }[]; phases?: { id: string; name: string; state?: string }[]; cards: { title: string; phase?: string | null }[] };

test('on a phone a column is added from the board’s menu with the name asked, before Done', async ({ app, phone }) => {
  test.skip(!phone);
  await phoneBoard(app, 'Hiring', 'Simple');
  await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Add column' }).click();
  // Its name is asked first, in a sheet (design/e2e-findings.md U11).
  const sheet = app.getByRole('dialog', { name: 'New column' });
  await sheet.getByRole('textbox', { name: 'Column name' }).fill('Interview');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect.poll(async () => (await boardFile(app, 'Hiring')).columns.map((column) => column.name)).toEqual(['Todo', 'Doing', 'Interview', 'Done']);
});

test('on a phone a phase is added from + Phase, and closed with its unfinished card going to the next', async ({ app, phone }) => {
  test.skip(!phone);
  await phoneBoard(app, 'Sprints', 'Software');
  for (const name of ['First', 'Next']) {
    await app.getByRole('button', { name: '+ Phase' }).click();
    await app.getByRole('textbox', { name: 'Phase name' }).fill(name);
    await app.getByRole('button', { name: /^(Add|Save)$/ }).last().click();
  }
  await expect.poll(async () => ((await boardFile(app, 'Sprints')).phases ?? []).map((phase) => phase.name)).toEqual(['First', 'Next']);
  await app.getByRole('button', { name: /Add card$/ }).first().click();
  await app.getByRole('dialog').last().getByRole('textbox', { name: 'Card title' }).fill('Unfinished work');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  // First chosen, its menu is beside its chip.
  await app.getByRole('tab', { name: /^First/ }).click();
  await app.getByRole('button', { name: 'Phase menu' }).click();
  await app.getByRole('menuitem', { name: 'Close phase…' }).click();
  await app.getByRole('button', { name: 'Close', exact: true }).last().click();
  await expect
    .poll(async () => {
      const saved = await boardFile(app, 'Sprints');
      const [first, next] = saved.phases ?? [];
      return saved.cards.find((card) => card.title === 'Unfinished work')?.phase === next?.id && first?.state;
    })
    .toBe('done');
});

async function phoneCompanies(page: Page, name: string) {
  await browse(page, true);
  await page.getByRole('button', { name: 'Create' }).last().click();
  await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Collection/ }).click();
  await page.getByRole('button', { name: /^Template/ }).click();
  await page.getByRole('button', { name: /^Companies/ }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('dialog', { name: /New collection/ }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

test('on a phone rows of a CSV come in from the collection’s menu, and it goes out to the share sheet', async ({ app, phone }) => {
  test.skip(!phone);
  const shared = await catchShares(app);
  await phoneCompanies(app, 'Clients');
  await app.getByRole('button', { name: 'More' }).click();
  const picking = app.waitForEvent('filechooser');
  await app.getByRole('menuitem', { name: 'Import…' }).click();
  const csv = ['Name,Website,Segment,Last contact', 'Acme,acme.example,SMB,2026-11-02', 'Globex,globex.example,Startup,2026-11-03', ''].join('\n');
  await (await picking).setFiles({ name: 'clients.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await app.getByRole('button', { name: 'Import 2 rows' }).click();
  await expect(app.getByText('Acme', { exact: true }).first()).toBeVisible();
  await expect(app.getByText('Globex', { exact: true }).first()).toBeVisible();

  await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Export as CSV' }).click();
  await expect.poll(async () => (await shared()).map((file) => file.name)).toContain('Clients.csv');
  const text = (await shared()).find((file) => file.name === 'Clients.csv')!.text;
  expect(text).toContain('Acme');
  expect(text).toContain('Startup');
});

/** An app set up from Browse's Create, its wizard's sheets gone through to Create. */
async function phoneApp(page: Page, group: 'Business' | 'Personal', template: string) {
  await browse(page, true);
  await page.getByRole('button', { name: 'Create' }).last().click();
  await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^App/ }).click();
  const wizard = page.getByRole('dialog', { name: 'New app' });
  await wizard.getByRole('radio', { name: group }).click();
  await wizard.getByRole('checkbox', { name: new RegExp(`^${template}`) }).click();
  await (await wizardTo(wizard, 'Create')).click();
  await expect(wizard).toBeHidden();
  await browse(page, true);
  await page.getByRole('button', { name: new RegExp(`^${template}`) }).first().click();
}

test('on a phone a collection’s views are chips: Customers shows only customers', async ({ app, phone }) => {
  test.skip(!phone);
  await phoneApp(app, 'Business', 'CRM');
  await app.getByRole('button', { name: /^Companies/ }).first().click();
  await app.getByRole('button', { name: 'Create', exact: true }).last().click();
  const form = app.getByRole('dialog', { name: 'New company' });
  await form.getByRole('textbox', { name: 'Name' }).fill('Acme');
  await form.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(app.getByText('Acme', { exact: true }).first()).toBeVisible();
  // Acme is no customer yet: Customers leaves it out, All has it.
  await app.getByRole('button', { name: 'Customers', exact: true }).or(app.getByRole('tab', { name: 'Customers' })).first().click();
  await expect(app.getByText('Acme', { exact: true })).toHaveCount(0);
  await app.getByRole('button', { name: 'All', exact: true }).or(app.getByRole('tab', { name: 'All' })).first().click();
  await expect(app.getByText('Acme', { exact: true }).first()).toBeVisible();
});

test('on a phone Edit app shows what a change does before Save, and Save writes it', async ({ app, phone }) => {
  test.skip(!phone);
  await phoneApp(app, 'Business', 'CRM');
  await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Edit app…' }).click();
  const edit = app.getByRole('dialog', { name: 'Edit CRM' });
  await edit.getByPlaceholder('Add a currency…').fill('EUR');
  await app.keyboard.press('Enter');
  const save = await wizardTo(edit, 'Save');
  await expect(edit.getByText('Changed').first()).toBeVisible();
  await save.click();
  await expect(app.getByText(/CRM: .*changed/).first()).toBeVisible();
});

test('on a phone Gym sets up from Create and opens on its Home', async ({ app, phone }) => {
  test.skip(!phone);
  await phoneApp(app, 'Personal', 'Gym');
  await expect(app.getByRole('heading', { name: 'Gym', level: 1 })).toBeVisible();
});

test('on a phone a task on Calendar’s day goes to tomorrow from its Date row', async ({ app, phone }) => {
  test.skip(!phone);
  await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Calendar' }).click();
  await app.getByRole('button', { name: 'Create', exact: true }).last().click();
  const sheet = app.getByRole('dialog', { name: 'Add task' });
  await sheet.getByRole('textbox', { name: 'Task name' }).fill('Pay rent');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await app.keyboard.press('Escape');
  await app.getByRole('button', { name: /Pay rent/ }).first().click();
  await app.getByRole('button', { name: /^Date/ }).click();
  await app.getByRole('button', { name: /^Tomorrow/ }).first().click();
  const tomorrow = await app.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
  await expect.poll(async () => (await inboxFile(app)).tasks.find((task) => task.title === 'Pay rent') as unknown as { due: string } | undefined).toMatchObject({ due: tomorrow });
});

test('on a phone a note moved to a shared space from Move to is on the server in a moment', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Team');
  await joinSpace(app, space.link, person('Ada'), phone);
  await createNote(app, phone, 'Minutes');
  await typeInto(editor(app), 'Decisions of the week');
  await expect.poll(() => vaultFile(app, 'Minutes.md')).toBe('Decisions of the week');
  await noteMenu(app, phone, 'Minutes');
  await app.getByRole('menuitem', { name: 'Move to…' }).click();
  await app.getByRole('button', { name: new RegExp(`^${space.name}`) }).or(app.getByRole('option', { name: new RegExp(space.name) })).last().click();
  await expect.poll(() => spaceFile(space.id, 'Minutes.md'), { timeout: 10_000 }).toBe('Decisions of the week');
});

test('on a phone a conflict copy shows beside its note after the same line changed offline', async ({ app, second, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Team');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await createNote(app, phone, 'Plan', space.name);
  await typeInto(editor(app), 'Meet on Monday');
  await expect.poll(() => spaceFile(space.id, 'Plan.md'), { timeout: 20_000 }).toBe('Meet on Monday');
  await browse(second, phone);
  await second.getByRole('button', { name: 'Plan', exact: true }).click({ timeout: 20_000 });
  await expect(editor(second)).toContainText('Meet on Monday', { timeout: 20_000 });

  await second.context().setOffline(true);
  await second.evaluate(() => window.dispatchEvent(new Event('offline')));
  await editor(second).click();
  await second.keyboard.press('End');
  await second.keyboard.type(' at ten');
  await expect.poll(() => vaultFile(second, 'Plan.md')).toBe('Meet on Monday at ten');
  await editor(app).click();
  await app.keyboard.press('End');
  await app.keyboard.type(' at noon');
  await expect.poll(() => spaceFile(space.id, 'Plan.md'), { timeout: 20_000 }).toBe('Meet on Monday at noon');

  await second.context().setOffline(false);
  await second.evaluate(() => window.dispatchEvent(new Event('online')));
  await browse(second, phone);
  await expect(second.getByRole('button', { name: /^Plan \(conflict/ }).first()).toBeVisible({ timeout: 30_000 });
});

/** Ada (`app`) and Ben (`second`) on phones, in a space of their own. */
async function phoneTeam(app: Page, second: Page, name: string) {
  const space = await spaceWithInvite(name);
  await joinSpace(app, space.link, person('Ada'), true);
  await joinSpace(second, await invite(space.id), person('Ben'), true);
  return space;
}

test('on a phone Tasks says whose work it shows, puts others’ under them, and is saved as a filter that opens from Saved', async ({ app, second, phone }) => {
  test.skip(!phone);
  const space = await phoneTeam(app, second, 'Team');
  await browse(app, true);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
  await app.getByRole('button', { name: /^Template/ }).click();
  await app.getByRole('button', { name: /^Simple/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New board' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible();
  await app.getByRole('button', { name: /Add card$/ }).first().click();
  await app.getByRole('dialog').last().getByRole('textbox', { name: 'Card title' }).fill('Book the venue');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  await app.getByText('Book the venue', { exact: true }).first().click();
  await app.getByRole('button', { name: /^Assignee/ }).click();
  await app.getByRole('button', { name: /^Ben/ }).or(app.getByRole('option', { name: /Ben/ })).last().click();
  await app.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(app.getByRole('button', { name: /^Assignee/ })).toContainText('Ben');

  // The card's page and its board's are left for the tab bar.
  const places = app.getByRole('navigation', { name: 'Places' });
  while (!(await places.isVisible())) await app.getByRole('button', { name: /^Back/ }).last().click();
  await places.getByRole('button', { name: 'Tasks' }).click();
  const scope = app.locator('.mb-tk-scope');
  const acts = app.locator('.mb-tk-acts');
  const row = app.locator('.mb-due').getByText('Book the venue');
  // As it opens it shows one's own work, and says so under its title: Ben's card is not there.
  await expect(scope).toHaveText('Mine');
  await expect(row).toHaveCount(0);
  // Whose work is picked in a sheet; others' shows with No date unfolded.
  await scope.click();
  const show = app.getByRole('dialog', { name: 'Show' });
  await show.getByRole('button', { name: 'Given to others' }).click();
  await expect(scope).toHaveText('Given to others');
  await expect(row).toBeVisible();
  // Its menu groups it by person, and saves it.
  await acts.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'By person' }).click();
  await expect(app.locator('.mb-due .up-person')).toContainText('Ben');
  await acts.getByRole('button', { name: 'More' }).click();
  await app.getByRole('menuitem', { name: 'Save as filter' }).click();
  const save = app.getByRole('dialog', { name: 'Save as filter' });
  await expect(save.getByRole('checkbox', { name: 'Add to favorites' })).not.toBeChecked();
  await save.getByRole('textbox', { name: 'Name' }).fill('Waiting on others');
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  // Saved, it opens: the same view under its name.
  const page = app.locator('.mb-tasks-page');
  await expect(app.getByRole('heading', { name: 'Waiting on others', level: 1 })).toBeVisible();
  await expect(page.locator('.mb-tk-scope')).toHaveText('Given to others');
  await expect(page.locator('.up-person')).toContainText('Ben');
  await app.getByRole('button', { name: /^Back/ }).last().click();
  // Filter's sheet asks Labels, Priority and In, and lists what is saved, which opens from there too.
  await acts.getByRole('button', { name: 'Filter' }).click();
  const filter = app.getByRole('dialog', { name: 'Filter' });
  // Three questions: when it is due is what the list is by, and whose it is is asked under the title.
  const questions = filter.locator('.mb-group').first().getByRole('button');
  await expect(questions).toHaveCount(3);
  await expect(questions.nth(0)).toContainText('Labels');
  await expect(questions.nth(1)).toContainText('Priority');
  await expect(questions.nth(2)).toContainText('In');
  await filter.getByRole('button', { name: 'Waiting on others' }).click();
  await expect(app.getByRole('heading', { name: 'Waiting on others', level: 1 })).toBeVisible();
});

test('on a phone a card is given from its Assignee row, Remind is on its page, and @ offers Ben', async ({ app, second, phone }) => {
  test.skip(!phone);
  const space = await phoneTeam(app, second, 'Team');
  await browse(app, true);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
  await app.getByRole('button', { name: /^Template/ }).click();
  await app.getByRole('button', { name: /^Simple/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New board' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible();
  await app.getByRole('button', { name: /Add card$/ }).first().click();
  await app.getByRole('dialog').last().getByRole('textbox', { name: 'Card title' }).fill('Book the venue');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  await app.getByText('Book the venue', { exact: true }).first().click();
  await app.getByRole('button', { name: /^Assignee/ }).click();
  await app.getByRole('button', { name: /^Ben/ }).or(app.getByRole('option', { name: /Ben/ })).last().click();
  await app.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(app.getByRole('button', { name: /^Assignee/ })).toContainText('Ben');
  await app.getByRole('button', { name: 'Remind Ben' }).click();
  await expect(app.getByRole('button', { name: 'Reminded just now' })).toBeDisabled();
  // Ada beside him: the sheet has him ticked, and stays until Done.
  await app.getByRole('button', { name: /^Assignee/ }).click();
  await app.getByRole('dialog', { name: 'Assign to' }).getByRole('button', { name: /^Ada/ }).click();
  await expect(app.getByRole('dialog', { name: 'Assign to' }).locator('.tick .icon')).toHaveCount(2);
  await app.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(app.getByRole('button', { name: /^Assignees/ })).toContainText('Ben and Ada');
  const box = app.getByRole('textbox', { name: 'Write a comment…' });
  await box.click();
  await expect(box).toBeFocused();
  await app.keyboard.type('Ask @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  await app.keyboard.type('about the price');
  await app.getByRole('button', { name: /^(Comment|Send)$/ }).last().click();
  await expect(app.getByText(/Ask @Ben\s+about the price/).first()).toBeVisible();
  // Ben's phone: Browse has Mentions under Files, one new; its row opens the card's page.
  await browse(second, true);
  const mentions = second.getByRole('button', { name: /^Mentions/ });
  await expect(mentions).toContainText('1', { timeout: 30_000 });
  await mentions.click();
  await expect(second.locator('.mn-row.fresh')).toContainText('about the price');
  await second.locator('.mn-row').click();
  await expect(second.getByRole('textbox', { name: 'Card title' })).toHaveValue('Book the venue');
});

async function phoneChat(page: Page) {
  await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  await page.getByRole('button', { name: /general/ }).first().click();
}

test('on a phone a message with @ and a file reach the other person', async ({ app, second, phone }) => {
  test.skip(!phone);
  await phoneTeam(app, second, 'Talk');
  await phoneChat(app);
  await phoneChat(second);
  const box = app.getByRole('textbox', { name: 'Message #general' });
  await box.click();
  await expect(box).toBeFocused();
  await app.keyboard.type('Thanks @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(second.getByText(/Thanks @Ben/).first()).toBeVisible({ timeout: 20_000 });

  const picking = app.waitForEvent('filechooser');
  await app.getByRole('button', { name: 'Add', exact: true }).last().click();
  await app.getByRole('menuitem', { name: /Photos and files|File/ }).first().click();
  await (await picking).setFiles({ name: 'agenda.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(second.getByText('agenda.pdf').first()).toBeVisible({ timeout: 20_000 });
});

test('on a phone a new version opens where the old one was, a conversation or a card; opened anew it is Browse', async ({ app, phone }) => {
  test.skip(!phone);
  app.setDefaultTimeout(15_000);
  await joinSpace(app, (await spaceWithInvite('Updates')).link, person('Ada'), true);
  // Dev has no service worker: a page that has one, and a new one taking over just before the reload.
  await app.addInitScript(() => Object.defineProperty(ServiceWorkerContainer.prototype, 'controller', { get: () => ({}) }));
  await app.reload();
  const newVersion = async () => {
    await app.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await app.reload();
  };
  const place = (name: string) => app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name });

  await phoneChat(app);
  await expect(app.getByRole('textbox', { name: 'Message #general' })).toBeVisible();
  await newVersion();
  await expect(app.getByRole('textbox', { name: 'Message #general' })).toBeVisible({ timeout: 20_000 });
  await app.getByRole('button', { name: 'Back to Chat' }).click();
  await expect(app.getByRole('button', { name: /general/ }).first()).toBeVisible();

  await boardWithCard(app, 'Launch', 'Book the venue');
  await expect.poll(async () => (await vaultFile(app, 'Launch.board.json')) ?? '').toContain('Book the venue');
  await newVersion();
  const title = app.getByRole('textbox', { name: 'Card title' });
  await expect(title).toBeVisible({ timeout: 20_000 });
  // Deleted, its page goes, and the board is under it.
  await app.locator('.mb-page.top').getByRole('button', { name: 'More', exact: true }).click();
  await app.getByRole('menuitem', { name: 'Delete' }).or(app.getByRole('button', { name: 'Delete', exact: true })).first().click();
  await app.getByRole('dialog').or(app.getByRole('alertdialog')).last().getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(title).toHaveCount(0);
  await expect(app.locator('.mb-page.top .mb-back')).toBeVisible();

  // Opened anew, not by a new version.
  await app.reload();
  await expect(place('Browse')).toHaveAttribute('aria-current', 'page', { timeout: 20_000 });
  await expect(app.locator('.mb-page.top .mb-back')).toHaveCount(0);
});

test('on a phone a direct message is started from Ben’s row in Chat and reaches him', async ({ app, second, phone }) => {
  test.skip(!phone);
  await phoneTeam(app, second, 'Direct');
  await second.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  // The space's people are on the list, to say hello to.
  await app.getByRole('button', { name: /^Ben/ }).first().click();
  const box = app.getByRole('textbox', { name: /^Message Ben/ });
  await box.click();
  await expect(box).toBeFocused();
  await app.keyboard.type('Just between us');
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  await second.getByRole('button', { name: /^Ada/ }).first().click({ timeout: 20_000 });
  await expect(second.getByText('Just between us', { exact: true }).first()).toBeVisible();
});

test('on a phone a shared space’s page lists its People', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Crew');
  await joinSpace(app, space.link, person('Ada'), true);
  await phoneSettings(app);
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  await app.getByRole('button', { name: new RegExp(`^${space.name}`) }).first().click();
  // Each with their email; the one signed in here with · you after the name.
  for (const name of [/Olive Owner/, /Ada · you/]) await expect(app.getByText(name).filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
});

test('on a phone an agent’s message to its person is a direct message under its name', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Agent');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, true);
  const call = await agentOf(ada, 'Claude');
  await call('send_message', { to: 'me', text: 'The report is ready' });
  await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  await app.getByRole('button', { name: /Claude/ }).first().click({ timeout: 20_000 });
  await expect(app.getByText('The report is ready', { exact: true }).first()).toBeVisible();
});

test('on a phone a file uploaded in Files is listed there', async ({ app, phone }) => {
  test.skip(!phone);
  await browse(app, true);
  await app.getByRole('button', { name: /^Files/ }).first().click();
  const picking = app.waitForEvent('filechooser');
  await app.getByRole('button', { name: 'Upload' }).click();
  await (await picking).setFiles({ name: 'contract.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(app.getByText('contract.pdf').first()).toBeVisible();
});

test('on a phone a key added from + is kept, its value hidden until shown', async ({ app, phone }) => {
  test.skip(!phone);
  await browse(app, true);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Keys/ }).click();
  await app.getByRole('textbox', { name: 'Name' }).fill('Servers');
  await app.getByRole('dialog').last().getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: 'Servers', level: 1 })).toBeVisible();
  await app.getByRole('button', { name: 'Create', exact: true }).last().click();
  const sheet = app.getByRole('dialog', { name: 'New key' });
  await sheet.getByRole('textbox', { name: 'Name' }).fill('API_TOKEN');
  await sheet.getByRole('textbox', { name: 'Value' }).fill('s3cret-value');
  await sheet.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(app.getByText('API_TOKEN').first()).toBeVisible();
  await expect(app.getByText('s3cret-value')).toHaveCount(0);
  await expect.poll(async () => (await vaultFile(app, 'Servers.env')) ?? '').toContain('API_TOKEN=s3cret-value');
});

test('on a phone a column notifies whoever asks, from its menu: Notify me, and others found by name', async ({ app, second, phone }) => {
  test.skip(!phone);
  const space = await phoneTeam(app, second, 'Team');
  await browse(app, true);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
  await app.getByRole('button', { name: /^Template/ }).click();
  await app.getByRole('button', { name: /^Simple/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New board' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible();

  await app.getByRole('button', { name: 'Column menu' }).first().click();
  await app.getByRole('button', { name: 'Notify me' }).or(app.getByRole('menuitem', { name: 'Notify me' })).first().click();
  await expect(app.getByRole('button', { name: 'Notifies you' }).first()).toBeVisible();
  await app.getByRole('button', { name: 'Column menu' }).first().click();
  await app.getByRole('button', { name: /^Notify others/ }).or(app.getByRole('menuitem', { name: /^Notify others/ })).first().click();
  const sheet = app.getByRole('dialog', { name: 'Notify others' });
  await sheet.getByRole('combobox', { name: 'Add someone by name' }).fill('be');
  await sheet.getByRole('option', { name: /Ben/ }).click();
  await expect(sheet.getByRole('button', { name: /^Stop notifying Ben/ })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(app.getByRole('button', { name: 'Notifies you and Ben' }).first()).toBeVisible();
});

test.describe('in an iPhone’s Safari', () => {
  // Safari's own words about itself. Use insertText in the editor, as Chromium sends different keys.
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });

  test('the first letter in Chat gives the phone no reason to centre the field by scrolling', async ({ app, phone }) => {
    test.skip(!phone);
    const space = await spaceWithInvite('First letter');
    await joinSpace(app, space.link, person('Ada'), phone);
    await phoneChat(app);
    const box = app.getByRole('textbox', { name: 'Message #general' });
    await box.tap();
    await expect(box).toBeFocused();
    const keyboard = (height: number) => app.evaluate((height) => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: height });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, height);
    await keyboard(416);
    const position = () => box.evaluate((field) => {
      const rect = field.getBoundingClientRect();
      const line = field.querySelector('.cm-line')!.getBoundingClientRect();
      return { scroll: (rect.top + rect.bottom - window.visualViewport!.height) / 2, top: line.top, bottom: line.bottom };
    });
    // The line was at 327..351 and the phone scrolled (327 + 351 - 416) / 2 = 131 px.
    await expect.poll(position).toEqual({ scroll: 0, top: 327, bottom: 351 });
    await app.keyboard.insertText('H');
    await expect(box).toHaveText('H');
    expect(await position()).toEqual({ scroll: 0, top: 327, bottom: 351 });
    // A taller keyboard, then a second line. Only the words take room in the box.
    await keyboard(380);
    await expect.poll(position).toEqual({ scroll: 0, top: 291, bottom: 315 });
    await app.keyboard.insertText('ello\nWorld');
    await expect.poll(() => box.locator('.cm-line').count()).toBe(2);
    await expect.poll(position).toEqual({ scroll: 0, top: 267, bottom: 291 });
    expect(await app.locator('.chp-row .in').evaluate((row) => row.scrollHeight)).toBe(68);
    await box.blur();
    await keyboard(app.viewportSize()!.height);
    await expect.poll(() => box.evaluate((field) => field.getBoundingClientRect().height)).toBe(68);
  });

  test('Chat’s box takes a finger up to its edges, and held while empty it keeps the focus, so that Paste shows', async ({ app, phone }) => {
    test.skip(!phone);
    const space = await spaceWithInvite('Paste');
    await joinSpace(app, space.link, person('Ada'), phone);
    await phoneChat(app);
    const box = app.getByRole('textbox', { name: 'Message #general' });
    // How far over and under its words the box is the one touched.
    const room = () =>
      box.evaluate((field) => {
        const line = field.querySelector('.cm-line')!.getBoundingClientRect();
        const touched = (y: number) => field.contains(document.elementFromPoint((line.left + line.right) / 2, y));
        let [over, under] = [0, 0];
        while (touched(line.top - over - 1)) over++;
        while (touched(line.bottom + under + 1)) under++;
        return over + line.height + under;
      });
    // Once the page has come in.
    await expect.poll(room).toBeGreaterThanOrEqual(40);

    await app.evaluate(() => {
      (window as any).__fields = 0;
      document.addEventListener('focusin', (event) => (event.target as Element).matches('.cm-editor > input') && (window as any).__fields++);
    });
    const fields = () => app.evaluate(() => (window as any).__fields as number);
    // Held: an iPhone gives the focus with the finger still down, and no mouse event.
    const cdp = await app.context().newCDPSession(app);
    const at = (await box.boundingBox())!;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: at.x + 60, y: at.y + 4 }] });
    await box.evaluate((field) => field.focus());
    await expect(app.locator('.chp-row.open')).toBeVisible();
    await expect(box).toBeFocused();
    expect(await fields()).toBe(0);
    expect(await room()).toBeGreaterThanOrEqual(43);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });

    // Tapped, the keyboard is still handed over, to start on a capital.
    await box.blur();
    await box.tap();
    await expect(box).toBeFocused();
    expect(await fields()).toBe(1);
    // Nothing written, the editor is under the bar too: the phone's Paste comes from anywhere in the card.
    expect(await room()).toBeGreaterThanOrEqual(80);

    // Closed, an iPhone offers nothing of its own: held, what is copied is asked for and goes in as pasted.
    const holdClosed = async (type: string, base64: string) => {
      await box.blur();
      await expect(app.locator('.chp-row.open')).toHaveCount(0);
      await app.evaluate(([type, base64]) => {
        Object.defineProperty(navigator, 'userAgent', { value: 'iPhone', configurable: true });
        const blob = new Blob([Uint8Array.from(atob(base64!), (c) => c.charCodeAt(0))], { type: type! });
        navigator.clipboard.read = async () => [{ types: [type!], getType: async () => blob }] as unknown as ClipboardItems;
      }, [type, base64]);
      const closed = (await box.boundingBox())!;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: closed.x + 60, y: closed.y + 20 }] });
      await app.waitForTimeout(550);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    // The click of the finger lifted comes once the box is open, on a slow phone: @ is under it by then.
    await app.evaluate(() => {
      const row = document.querySelector('.chp-row')!;
      new MutationObserver((_, watch) => {
        const at = row.querySelector<HTMLElement>('.bar .ib[aria-label^="Mention"]');
        if (at) (watch.disconnect(), at.click());
      }).observe(row, { childList: true, subtree: true });
    });
    await holdClosed('text/plain', Buffer.from('copied words').toString('base64'));
    await expect(box).toHaveText('copied words');
    await expect(box).toBeFocused();
    await box.fill('');
    await holdClosed('image/png', 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
    await expect(app.locator('.chp-row .ch-tray img')).toHaveCount(1);
  });

  test('Add to Home Screen is over the tab bar until closed, stays at Browse’s foot, and tells of Safari’s notes before its steps', async ({ app, phone }) => {
    test.skip(!phone);
    const strip = app.locator('.mb-sstrip.home');
    const steps = app.getByRole('dialog', { name: 'Add to Home Screen' });
    await strip.getByRole('button', { name: /^Add to Home Screen/ }).click();
    await expect(steps).toContainText('Scroll down or tap View More, then Add to Home Screen');
    // Nothing written in Safari yet: nothing to say of it.
    await expect(steps.getByRole('button', { name: 'Open Sync' })).toHaveCount(0);
    await steps.getByRole('button', { name: 'Close' }).click();

    await strip.getByRole('button', { name: 'Close' }).click();
    await expect(strip).toHaveCount(0);
    // Closed for good in this browser.
    await app.reload();
    await browse(app, true);
    await expect(strip).toHaveCount(0);
    await createNote(app, phone, 'Written in Safari');
    await browse(app, true);
    await app.locator('.mb-row.home').click();
    await steps.getByRole('button', { name: 'Open Sync' }).click();
    await expect(steps).toHaveCount(0);
    await expect(app.getByRole('heading', { name: /^(Sync|Personal)$/, level: 1 })).toBeVisible();
  });
});

// An iPhone pushes the whole page up when the keyboard would cover the cursor, and the app then brings it
// back down: the tapped line goes over where the keyboard will be in the tap itself, and nothing moves after.
test('on a phone a line tapped low in a note goes over the keyboard at once, the cursor on it', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Long');
  const lines = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`);
  await typeInto(editor(app), lines.join('\n'));
  await expect.poll(() => vaultFile(app, 'Long.md')).toContain('Line 60');
  const height = app.viewportSize()!.height;
  const keyboard = (seen: number) =>
    app.evaluate((seen) => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: seen });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, seen);
  const tapLow = async (where: 'middle' | 'end') => {
    await editor(app).evaluate((dom: HTMLElement, where) => {
      dom.blur();
      const box = dom.closest('.cm-scroller')!;
      // At the end, the last line at the foot of the note.
      box.scrollTop = where === 'middle' ? 200 : box.scrollHeight - box.clientHeight - parseFloat(getComputedStyle(dom).paddingBottom);
    }, where);
    await expect(editor(app)).not.toBeFocused();
    // The lowest line shown well above the tab bar.
    const low = await app.locator('.cm-line').evaluateAll((all, limit) => {
      const line = all.filter((each) => each.textContent && each.getBoundingClientRect().bottom < limit).pop()!;
      const box = line.getBoundingClientRect();
      return { text: line.textContent!, x: box.left + 20, y: box.top + box.height / 2 };
    }, height - 120);
    expect(low.y).toBeGreaterThan(height / 2);
    await app.touchscreen.tap(low.x, low.y);
    await expect(editor(app)).toBeFocused();
    const bottom = () => app.locator('.cm-line', { hasText: new RegExp(`^${low.text}$`) }).evaluate((line) => line.getBoundingClientRect().bottom);
    const at = await bottom();
    expect(at).toBeLessThan(height / 2);
    // The keyboard comes: the page sees less of the window, the app ends on it, and the line stays.
    await keyboard(height * 0.54);
    await expect(app.locator('.mb.keyboard')).toBeVisible();
    await app.waitForTimeout(400);
    expect(Math.abs((await bottom()) - at)).toBeLessThan(1);
    await keyboard(height);
    return low.text;
  };
  const middle = await tapLow('middle');
  await app.keyboard.press('End');
  await app.keyboard.type(' tapped');
  await expect.poll(() => vaultFile(app, 'Long.md')).toContain(`${middle} tapped`);
  // The last lines have room under them to go up too.
  expect(await tapLow('end')).toMatch(/^Line (5\d|60)/);
});

/** An iPhone's clock over the app and its home indicator under it, which the app draws beneath. */
async function withClock(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59, bottom: 34 } });
}

/** Whether what is fixed over the whole screen is over all of it, the clock's part too. */
const expectWholeScreen = (page: Page, selector: string) =>
  expect
    .poll(() =>
      page.locator(selector).evaluate((element) => {
        const box = element.getBoundingClientRect();
        return [box.top, window.innerHeight - box.bottom].map(Math.round);
      }),
    )
    .toEqual([0, 0]);

test('on a phone a photo opened and a message held are over the whole screen, the clock’s part too', async ({ app, second, phone }) => {
  test.skip(!phone);
  await withClock(app);
  await phoneTeam(app, second, 'Photos');
  await phoneChat(app);
  await app.getByRole('textbox', { name: 'Message #general' }).click();
  // A hidden field has the keyboard for a moment first.
  await expect(app.getByRole('textbox', { name: 'Message #general' })).toBeFocused();
  await app.keyboard.type('Hold me');
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  // Sent, not still on its way: only then does it take a hold.
  const message = app.locator('.ch-m[data-id]', { hasText: 'Hold me' });
  const place = (await message.boundingBox())!;
  await message.locator('.bd').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 5, isPrimary: true, clientX: place.x + 60, clientY: place.y + 12 });
  await expectWholeScreen(app, '.chp-hold-layer');
  await app.locator('.chp-hold-layer').click({ position: { x: 5, y: 5 } });

  const png = await app.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 2000;
    canvas.getContext('2d')!.fillStyle = '#357';
    canvas.getContext('2d')!.fillRect(0, 0, 800, 2000);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const picking = app.waitForEvent('filechooser');
  await app.getByRole('button', { name: 'Add', exact: true }).last().click();
  await app.getByRole('menuitem', { name: /Photos and files|File/ }).first().click();
  await (await picking).setFiles({ name: 'venue.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  await app.getByRole('button', { name: 'venue.png' }).first().click({ timeout: 20_000 });
  await expectWholeScreen(app, '.ch-pv');
  // Its buttons are under the clock; a finger resting on the photo has the same in a menu.
  const view = app.locator('.ch-pv');
  for (const name of ['Back', 'More']) expect((await view.getByRole('button', { name }).boundingBox())!.y).toBeGreaterThanOrEqual(59);
  const height = app.viewportSize()!.height;
  for (const name of ['Share', 'Copy', 'Reply', 'Forward']) {
    const button = (await view.getByRole('button', { name }).boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(height - 34);
  }
  // A photo as tall as a screenshot has the whole screen, under them too.
  const photo = (await view.locator('img').boundingBox())!;
  expect(photo.height).toBeGreaterThan(height * 0.95);
  await view.locator('img').dispatchEvent('pointerdown', { pointerType: 'touch', pointerId: 6, isPrimary: true, clientX: photo.x + 10, clientY: photo.y + 10 });
  await expect(app.getByRole('menuitem')).toHaveText(['Copy image', 'Share', 'Download', 'Reply', 'Forward', 'Show in chat']);
  await view.locator('img').dispatchEvent('pointerup', { pointerType: 'touch', pointerId: 6, isPrimary: true, clientX: photo.x + 10, clientY: photo.y + 10 });
  await app.waitForTimeout(300); // the click a lifted finger leaves is taken for 250 ms
  await app.getByRole('button', { name: 'Cancel' }).click();
  await view.getByRole('button', { name: 'Back' }).click();
  await expect(view).toHaveCount(0);
});

test('on a phone a chat’s photos go by with a finger, drawn down one closes, a tap hides its buttons, Reply answers its message', async ({ app, second, phone }) => {
  test.skip(!phone);
  await phoneTeam(app, second, 'Album');
  await phoneChat(app);
  const send = async (name: string, colour: string) => {
    const png = await app.evaluate((colour) => {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 500;
      canvas.getContext('2d')!.fillStyle = colour;
      canvas.getContext('2d')!.fillRect(0, 0, 800, 500);
      return canvas.toDataURL('image/png').split(',')[1]!;
    }, colour);
    const picking = app.waitForEvent('filechooser');
    await app.getByRole('button', { name: 'Add', exact: true }).last().click();
    await app.getByRole('menuitem', { name: /Photos and files|File/ }).first().click();
    await (await picking).setFiles({ name, mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await app.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(app.locator('.ch-m[data-id]').getByRole('button', { name })).toBeVisible({ timeout: 20_000 });
  };
  await send('one.png', '#357');
  await send('two.png', '#a53');
  await send('three.png', '#5a3');
  const view = app.locator('.ch-pv');
  const shown = view.locator('.cell.on img');
  /** A finger from the photo's middle, by this much, and lifted. */
  const draw = async (x: number, y: number) => {
    await expect(shown).toBeVisible();
    const box = (await shown.boundingBox())!;
    const at = { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
    await shown.dispatchEvent('pointerdown', at);
    for (let part = 1; part <= 4; part++) await shown.dispatchEvent('pointermove', { ...at, clientX: at.clientX + (x * part) / 4, clientY: at.clientY + (y * part) / 4 });
    // It rests before it lifts: how far it went counts, not how fast.
    await app.waitForTimeout(150);
    await shown.dispatchEvent('pointerup', { ...at, clientX: at.clientX + x, clientY: at.clientY + y });
  };
  await app.getByRole('button', { name: 'two.png' }).first().click();
  await expect(shown).toHaveAttribute('alt', 'two.png');
  await expect(view.getByText(/^Today, /)).toBeVisible();
  // The conversation's others, in the order they were sent; at its ends there is none.
  await expect(view.locator('.strip .ch-th')).toHaveCount(3);
  await draw(-200, 0);
  await expect(shown).toHaveAttribute('alt', 'three.png');
  await draw(-200, 0);
  await app.waitForTimeout(400);
  await expect(shown).toHaveAttribute('alt', 'three.png');
  await draw(200, 0);
  await expect(shown).toHaveAttribute('alt', 'two.png');
  await view.locator('.strip .ch-th').first().click();
  await expect(shown).toHaveAttribute('alt', 'one.png');
  // A tap leaves the photo alone, another brings its buttons back; two make it larger.
  await draw(0, 0);
  await expect(view.getByRole('button', { name: 'Reply' })).toBeHidden();
  await expect(shown).toBeVisible();
  await app.waitForTimeout(300);
  await draw(0, 0);
  await expect(view.getByRole('button', { name: 'Reply' })).toBeVisible();
  const fits = (await shown.boundingBox())!.width;
  await app.waitForTimeout(300);
  await shown.evaluate((image) => {
    const box = image.getBoundingClientRect();
    const at = { bubbles: true, pointerType: 'touch', pointerId: 8, isPrimary: true, clientX: box.x + 100, clientY: box.y + 50 };
    for (const type of ['pointerdown', 'pointerup', 'pointerdown', 'pointerup']) image.dispatchEvent(new PointerEvent(type, at));
  });
  await expect.poll(async () => (await shown.boundingBox())!.width).toBeGreaterThan(fits * 2);
  await view.getByRole('button', { name: 'Back' }).click();
  // Drawn a little down it comes back, further down it closes.
  await app.getByRole('button', { name: 'two.png' }).first().click();
  await draw(0, 40);
  await app.waitForTimeout(400);
  await expect(view).toHaveCount(1);
  await draw(0, 260);
  await expect(view).toHaveCount(0);
  // Reply, from a photo gone to, answers that one's message.
  await app.getByRole('button', { name: 'two.png' }).first().click();
  await draw(200, 0);
  await expect(shown).toHaveAttribute('alt', 'one.png');
  await view.getByRole('button', { name: 'Reply' }).click();
  await expect(view).toHaveCount(0);
  await expect(app.getByRole('group', { name: 'Replying to' })).toBeVisible();
  // Forward opens where it goes.
  await app.getByRole('button', { name: 'two.png' }).first().click();
  await view.getByRole('button', { name: 'Forward' }).click();
  await expect(app.getByRole('dialog', { name: 'Forward' })).toBeVisible();
});

test('on a phone a card’s description is written over the whole screen, Save right under the clock', async ({ app, phone }) => {
  test.skip(!phone);
  await withClock(app);
  await boardWithCard(app, 'Launch', 'Book the venue');
  await app.getByRole('button', { name: 'Description' }).first().click();
  await expectWholeScreen(app, '.cd-page');
  expect((await app.locator('.cd-page').getByRole('button', { name: 'Save' }).boundingBox())!.y).toBeLessThan(70);
});

test('on a phone a call’s Join keeps its small icon, the calls’ styles over the phone’s', async ({ app, phone }) => {
  test.skip(!phone);
  const width = await app.locator('.mb').evaluate((frame) => {
    const join = document.createElement('button');
    join.className = 'vc-join';
    join.innerHTML = '<svg class="icon"></svg>';
    frame.append(join);
    const found = getComputedStyle(join.firstElementChild!).width;
    join.remove();
    return found;
  });
  expect(width).toBe('13px');
});

// An iPhone moves the page to what takes the keyboard. Chat's box is at the page's foot, where the keyboard
// comes, and the field that starts it on a capital was at its top: the screen went up and back, opened and sent from.
// From iOS 27.3 on the page itself ends on the keyboard, as the viewport tag asks: an iPhone then has nothing to
// move up for the cursor. The app still knows the keyboard by it, and is not taken for turned on its side.
test('on a phone the page ends on the keyboard, and the app knows it is up', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Short');
  const tag = () => app.locator('meta[name="viewport"]').getAttribute('content');
  expect(await tag()).toContain('interactive-widget=resizes-content');
  const { width, height } = app.viewportSize()!;
  await editor(app).tap();
  await expect(editor(app)).toBeFocused();
  const before = await tag();
  await app.setViewportSize({ width, height: width - 40 });
  await expect(app.locator('.mb.keyboard')).toBeVisible();
  expect(await app.locator('.mb').evaluate((each) => Math.round(each.getBoundingClientRect().bottom))).toBe(width - 40);
  expect(await tag()).toBe(before);
  await app.setViewportSize({ width, height });
  await expect(app.locator('.mb.keyboard')).toHaveCount(0);
});

test('on a phone Chat’s box is over the keyboard as it is tapped, and sending moves nothing', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Still');
  await joinSpace(app, space.link, person('Ada'), phone);
  await phoneChat(app);
  const box = app.getByRole('textbox', { name: 'Message #general' });
  const pill = app.locator('.chp-row');
  const height = app.viewportSize()!.height;
  const over = Math.round(height * 0.54);
  const keyboard = (seen: number) =>
    app.evaluate((seen) => {
      Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: seen });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    }, seen);
  const foot = () => pill.evaluate((each) => each.getBoundingClientRect().bottom);
  const close = async () => {
    await box.blur();
    await keyboard(height);
    await expect(app.locator('.mb.keyboard')).toHaveCount(0);
  };

  // The first time the phone's keyboard is not known yet: room is made once it is there.
  await box.tap();
  await expect(box).toBeFocused();
  await keyboard(over);
  await expect.poll(foot).toBeLessThan(over);
  await close();
  expect(await foot()).toBeGreaterThan(over);

  // Where the keyboard goes each time something takes it, and where the box is then.
  await app.evaluate(() => {
    const taken: { under: number; off: number }[] = ((window as any).__taken = []);
    document.addEventListener('focusin', (event) => {
      if (!(event.target as Element).matches('input, [contenteditable]')) return;
      const at = (event.target as Element).getBoundingClientRect();
      const row = document.querySelector('.chp-row')!.getBoundingClientRect();
      taken.push({ under: at.bottom, off: Math.max(row.top - at.top, at.bottom - row.bottom) });
    });
  });
  const taken = () => app.evaluate(() => (window as any).__taken.splice(0) as { under: number; off: number }[]);

  await box.tap();
  await expect(box).toBeFocused();
  const opened = await taken();
  expect(opened.length).toBeGreaterThan(0);
  for (const each of opened) {
    expect(each.under).toBeLessThan(over);
    expect(each.off).toBeLessThanOrEqual(0);
  }
  const at = await foot();
  await keyboard(over);
  expect(Math.abs((await foot()) - at)).toBeLessThan(1);

  // On the Home Screen an iPhone can move the page for the cursor even with the keyboard already
  // up. Measure in the scroll event itself: by the next frame the box was back in place.
  const shift = (top: number) =>
    pill.evaluate((row, top) => {
      Object.defineProperty(window.visualViewport, 'offsetTop', { configurable: true, value: top });
      window.visualViewport!.dispatchEvent(new Event('scroll'));
      return row.getBoundingClientRect().bottom - top;
    }, top);
  await app.keyboard.type('Hello');
  expect(await shift(131)).toBe(at);
  await app.getByRole('button', { name: 'Send', exact: true }).tap();
  expect(await shift(0)).toBe(at);
  await expect(app.getByText('Hello', { exact: true })).toBeVisible();
  await expect(box).toBeFocused();
  for (const each of await taken()) expect(each.off).toBeLessThanOrEqual(0);
  expect(Math.abs((await foot()) - at)).toBeLessThan(1);

  // Focus can go before the phone puts the page back. Its top stays in sight in between.
  expect(await shift(131)).toBe(at);
  await box.blur();
  await expect(app.locator('.mb.keyboard')).toHaveCount(0);
  const pageTop = () => app.locator('.mb').evaluate((frame) => frame.getBoundingClientRect().top - window.visualViewport!.offsetTop);
  expect(await pageTop()).toBe(0);
  await shift(0);
  await keyboard(height);
  expect(await pageTop()).toBe(0);

  // Reply, with the keyboard down: the same, its quote over the box.
  await taken();
  // Held and swiped by its name: on its words Chromium takes a swipe for a scroll of its own.
  const message = (await app.locator('.ch-m[data-id]', { hasText: 'Hello' }).boundingBox())!;
  const from = { x: message.x + 90, y: message.y + 12 };
  const cdp = await app.context().newCDPSession(app);
  const touch = (type: string, at?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [] });
  const quote = app.getByRole('group', { name: /^Replying to/ });
  const fromMenu = async () => {
    await touch('touchStart', from);
    await app.waitForTimeout(900);
    await touch('touchEnd');
    // The tap that ends a hold is kept from what is under the finger for a moment.
    await app.waitForTimeout(400);
    await app.locator('.chp-hold-layer').getByRole('button', { name: 'Reply', exact: true }).tap();
  };
  const swiped = async () => {
    await touch('touchStart', from);
    for (let x = 10; x <= 120; x += 10) await touch('touchMove', { x: from.x + x, y: from.y });
    await touch('touchEnd');
  };
  for (const reply of [fromMenu, swiped]) {
    await reply();
    await expect(quote).toBeVisible();
    await expect(box).toBeFocused();
    const replied = await taken();
    expect(replied.length).toBeGreaterThan(0);
    for (const each of replied) {
      expect(each.under).toBeLessThan(over);
      expect(each.off).toBeLessThanOrEqual(0);
    }
    await keyboard(over);
    expect(Math.abs((await foot()) - at)).toBeLessThan(1);
    await quote.getByRole('button', { name: 'Cancel' }).tap();
    await close();
    await taken();
  }

  // Tapped with no keyboard coming, as with one of its own connected: the page takes its whole height back.
  await box.tap();
  await expect.poll(foot, { timeout: 3000 }).toBeGreaterThan(over);
});

test('on a phone a note keeps its place over another tab, and shows under one opened from it', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Second');
  await typeInto(editor(app), 'The second one');
  await createNote(app, phone, 'First');
  await typeInto(editor(app), 'Soon');
  await expect.poll(() => vaultFile(app, 'First.md')).toBe('Soon');
  // Written to its file, as sync writes one: typed in the note, a link's marks are only text.
  await app.evaluate(async () => {
    const write = async (dir: FileSystemDirectoryHandle): Promise<void> => {
      // @ts-expect-error entries() is in every browser that has OPFS.
      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === 'directory') await write(handle);
        else if (name === 'First.md') {
          const file = await handle.createWritable();
          await file.write(`[Second](Second.md)\n${Array.from({ length: 60 }, (_, i) => `Line ${i + 1}`).join('\n')}`);
          await file.close();
        }
      }
    };
    await write(await navigator.storage.getDirectory());
  });
  await app.reload();
  await browse(app, phone);
  await app.getByRole('button', { name: 'First', exact: true }).first().click();
  const top = app.locator('.mb-page.top');
  const place = (name: string) => app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name }).click();
  const scrolled = () => top.locator('.cm-scroller').evaluate((el) => Math.round(el.scrollTop));
  await expect(top.locator('.cm-content')).toContainText('Line 1');
  // The note itself, to write in, not the still copy a page keeps under another.
  await expect(top.locator('.mb-holder [inert]')).toHaveCount(0);
  // Once its lines are measured, as they are long before a finger scrolls them.
  const height = () => top.locator('.cm-scroller').evaluate((el) => el.scrollHeight);
  await expect(async () => {
    const was = await height();
    await app.waitForTimeout(200);
    expect(await height()).toBe(was);
  }).toPass();
  await top.locator('.cm-scroller').evaluate((el) => el.scrollTo(0, 400));
  await expect.poll(scrolled).toBe(400);
  await place('Tasks');
  await expect(top.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
  await place('Browse');
  await expect.poll(scrolled).toBe(400);

  await top.locator('.cm-scroller').evaluate((el) => el.scrollTo(0, 0));
  await top.locator('.cm-sl-link').first().click();
  await app.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(top.locator('.cm-content')).toContainText('The second one');
  // What was there is seen as the pages slide and under a swipe back, and takes no touch.
  const under = app.locator('.mb-page.under .mb-holder');
  await expect(under).toContainText('Line 1');
  await expect(under.locator('[inert]')).toHaveCount(1);
  await expect(app.locator('[contenteditable="true"].cm-content')).toHaveCount(1);
  await top.locator('.mb-back').click();
  await expect(top.locator('.cm-content')).toContainText('Line 1');
});

for (const [locale, at, hour] of [['en-US', '2:30 PM', '2 PM'], ['en-GB', '14:30', '14']] as const) {
  test.describe(`a phone set to ${locale}`, () => {
    test.use({ locale });
    test(`writes a task's time as its clock does, ${at}, and is dark once under two sheets`, async ({ app, phone }) => {
      test.skip(!phone, 'A computer writes 24 hours, and its dialogs dim nothing twice.');
      await app.locator('.mb-tabbar').getByRole('button', { name: 'Calendar' }).tap();
      await app.getByRole('button', { name: /^Add a task on/ }).tap();
      const sheet = app.getByRole('dialog', { name: 'Add task' });
      await sheet.getByRole('textbox', { name: 'Task name' }).fill('Call at 14:30');
      const seen = () => app.locator('.mb-sheet-dim, .mb-acts-back').evaluateAll((dims) => dims.reduce((sum, dim) => sum + Number(getComputedStyle(dim).opacity), 0));
      await sheet.getByRole('button', { name: new RegExp(at) }).tap();
      await expect(app.locator('.mb-sheet')).toHaveCount(2);
      await expect.poll(seen).toBe(1);
      await app.locator('.mb-sheet').last().getByRole('button', { name: /^Time/ }).tap();
      await expect(app.getByRole('option', { name: hour, exact: true, selected: true })).toBeVisible();
      await app.getByRole('button', { name: 'Cancel', exact: true }).last().tap();
      await app.locator('.mb-sheet').last().getByRole('button', { name: 'Close' }).tap();
      await expect(app.locator('.mb-sheet')).toHaveCount(1);
      await expect.poll(seen).toBe(1);
      await sheet.getByRole('button', { name: 'Add', exact: true }).tap();
      await expect(app.locator('.tg-box, .mb-hours').getByText(at).first()).toBeVisible();
    });
  });
}
