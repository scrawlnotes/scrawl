import { type Page } from '@playwright/test';
import { createNote, expect, joinSpace, test, vaultFile } from '../fixtures';
import { invite, person, spaceWithInvite } from '../server';

// The right click on a computer (design/calendar-and-menus.html): the ground of a screen opens the
// screen's menu; a card and a task are changed from their own; on text the browser's menu stays.

test.beforeEach(({ phone }) => test.skip(phone, 'A phone has no right click.'));

/** Makes a file of a kind from the + of the tabs. */
async function make(page: Page, kind: RegExp, name: string, template?: RegExp) {
  await page.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
  await page.getByRole('option', { name: kind }).click();
  if (template) await page.getByRole('radio', { name: template }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
}
const items = (page: Page) => page.locator('.menu').first().getByRole('menuitem').evaluateAll((rows) => rows.map((row) => [...row.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent).join('')));
/** A right click low in an element, on its ground, and the menu it opens. */
async function ground(page: Page, on: string) {
  const box = (await page.locator(on).first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 12, { button: 'right' });
  return items(page);
}
const pick = async (page: Page, row: string, choice: string | RegExp) => {
  await page.getByRole('menuitem', { name: new RegExp(`^${row}`) }).hover();
  await page.locator('.menu.sub').getByText(choice, { exact: typeof choice === 'string' }).click();
};

test('a board’s ground adds a card and a column, and a card is changed from its own menu', async ({ app }) => {
  await make(app, /^4 Board/, 'Launch', /^Simple/);
  await expect(app.getByRole('heading', { name: /^Todo/ })).toBeVisible({ timeout: 15_000 });
  expect(await ground(app, '.bv')).toEqual(['Add card', 'Add column', 'View', 'Filter…', 'Show phases', 'Fields…', 'Add to favorites', 'Move to…', 'Rename', 'Delete']);
  await app.getByRole('menuitem', { name: 'Add card' }).click();
  await app.getByRole('textbox', { name: 'Card title' }).fill('Book the venue');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');

  const card = app.locator('.kc', { hasText: 'Book the venue' });
  const saved = async () => (JSON.parse((await vaultFile(app, 'Launch.board.json'))!) as { cards: { column: string; priority: number; due?: string }[] }).cards[0]!;
  await card.click({ button: 'right' });
  expect(await items(app)).toEqual(['Open', 'Status', 'Priority', 'Due', 'Labels', 'Move under…', 'Copy as brief', 'Delete']);
  await pick(app, 'Status', 'Doing');
  await expect(app.getByRole('heading', { name: /^Doing 1/ })).toBeVisible();
  await card.click({ button: 'right' });
  await pick(app, 'Priority', /1/);
  await card.click({ button: 'right' });
  await pick(app, 'Due', 'Tomorrow');
  await expect.poll(async () => [(await saved()).priority, !!(await saved()).due]).toEqual([1, true]);
  // A day picked by hand opens where the pointer was.
  await card.click({ button: 'right' });
  await pick(app, 'Due', 'Pick a date…');
  await expect(app.getByRole('dialog', { name: 'Date' })).toBeVisible();
  await app.keyboard.press('Escape');

  // A column's own, on its name and on its free part.
  await app.getByRole('heading', { name: /^Todo/ }).click({ button: 'right' });
  expect(await items(app)).toEqual(['Add card', 'Rename', 'Kind', 'Add column after', 'Move right', 'Delete column…']);
  await pick(app, 'Kind', 'Review');
  await expect.poll(async () => JSON.parse((await vaultFile(app, 'Launch.board.json'))!).columns[0].kind).toBe('review');

  await ground(app, '.bv');
  await pick(app, 'View', 'List');
  await expect(app.getByRole('row').filter({ hasText: 'Book the venue' })).toBeVisible();
});

test('a task’s menu gives it a day, a subtask and its activity, and a list’s ground a section', async ({ app }) => {
  await make(app, /^3 Task list/, 'Errands');
  await app.getByRole('button', { name: /Add task$/ }).last().click();
  await app.locator('main').getByRole('textbox').first().click();
  await app.keyboard.type('Buy stamps');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  const saved = async () => (JSON.parse((await vaultFile(app, 'Errands.tasks.json'))!) as { tasks: { title: string; due?: string; parent?: string }[]; sections?: { name: string }[] });
  const task = app.locator('.task', { hasText: 'Buy stamps' });
  await task.click({ button: 'right' });
  expect(await items(app)).toEqual(['Due date', 'Priority', 'Labels', 'Add subtask', 'Move to…', 'Activity…', 'Delete']);
  await pick(app, 'Due date', 'Today');
  await expect.poll(async () => !!(await saved()).tasks[0]!.due).toBe(true);
  await task.click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Activity…' }).click();
  await expect(app.getByRole('dialog', { name: 'Activity' })).toBeVisible();
  await app.keyboard.press('Escape');
  await task.click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Add subtask' }).click();
  await app.keyboard.type('Find the post office');
  await app.keyboard.press('Enter');
  await expect.poll(async () => (await saved()).tasks.find((each) => each.title === 'Find the post office')?.parent).toBeTruthy();
  await app.keyboard.press('Escape');

  expect(await ground(app, '.tasks')).toEqual(['Add task', 'Add section', 'Filter…', 'Add to favorites', 'Move to…', 'Rename', 'Delete']);
  await app.getByRole('menuitem', { name: 'Filter…' }).click();
  await expect(app.locator('.fx-menu, .fx')).toBeVisible();
  await app.keyboard.press('Escape');

  // In Tasks, the days' ground, and the same menu on the task.
  await app.locator('.side').getByRole('button', { name: /^Tasks/ }).first().click();
  expect(await ground(app, '.tasks')).toEqual(['Add task', 'Filter…']);
  await app.keyboard.press('Escape');
  await app.locator('.task', { hasText: 'Buy stamps' }).first().click({ button: 'right' });
  expect((await items(app))[0]).toBe('Due date');
});

test('a day of Calendar adds a task on itself and opens; its task has its own menu', async ({ app }) => {
  await app.locator('.side').getByRole('button', { name: 'Calendar', exact: true }).click();
  const day = app.locator('.cd.today');
  const box = (await day.boundingBox())!;
  const at = async () => app.mouse.click(box.x + box.width / 2, box.y + box.height - 8, { button: 'right' });
  await at();
  const rows = await items(app);
  expect(rows.map((row) => row.replace(/ \w+, \w+ \d+$/, ''))).toEqual(['Add task on', 'Open', 'View', 'Filter…', 'Calendars…']);
  await app.getByRole('menuitem', { name: /^Add task on/ }).click();
  await app.keyboard.type('Water the plants');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  await app.keyboard.press('Escape');
  await day.getByRole('button', { name: 'Water the plants' }).click({ button: 'right' });
  expect((await items(app))[0]).toBe('Due date');
  await app.keyboard.press('Escape');
  await at();
  await pick(app, 'View', 'Week');
  await expect(app.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');
});

test('the ground of the sidebar, the tabs, keys, a collection, quick notes and files each open their own', async ({ app }) => {
  await createNote(app, false, 'Plan');
  expect(await ground(app, '.side .tree')).toEqual(['Add new', 'New quick note', 'Add a space…', 'Settings…']);
  await app.keyboard.press('Escape');

  await make(app, /^5 Keys/, 'Servers');
  await expect(app.locator('.keys-view')).toBeVisible();
  expect(await ground(app, '.keys-view')).toEqual(['Add key', 'Add group', 'View', 'Add to favorites', 'Move to…', 'Rename', 'Delete']);
  await app.getByRole('menuitem', { name: 'Add group' }).click();
  await app.keyboard.type('Production');
  await app.keyboard.press('Enter');
  await expect(app.getByText('Production').first()).toBeVisible();

  await make(app, /^6 Collection/, 'Suppliers');
  await expect(app.locator('.collection-view')).toBeVisible();
  const rows = await ground(app, '.collection-view');
  expect(rows[0]).toMatch(/^New |^Add record/);
  expect(rows.slice(rows.indexOf('Fields…'))).toEqual(['Fields…', 'Export', 'Import…', 'Add to favorites', 'Move to…', 'Rename', 'Delete']);
  await app.keyboard.press('Escape');

  await app.locator('.side').getByRole('button', { name: /^Quick notes/ }).click();
  expect(await ground(app, '.qn')).toEqual(['New quick note', 'Sort']);
  await app.keyboard.press('Escape');
  await app.locator('.side').getByRole('button', { name: /^Files/ }).click();
  // On words the browser's own menu stays.
  await app.locator('.files-view .th').getByText('Files', { exact: true }).click({ button: 'right' });
  await expect(app.locator('.menu')).toHaveCount(0);
  expect(await ground(app, '.files-view')).toEqual(['Upload…']);
  await app.keyboard.press('Escape');

  const tabs = (await app.locator('.tabs').first().boundingBox())!;
  await app.mouse.click(tabs.x + tabs.width - 20, tabs.y + tabs.height / 2, { button: 'right' });
  expect(await items(app)).toEqual(['New note', 'Close All']);
  await app.getByRole('menuitem', { name: 'Close All' }).click();
  await expect(app.locator('.tabs .tab')).toHaveCount(0);
});

test('in a shared space a card is given to someone from its menu, and the ground of Chat’s list writes', async ({ app, second }) => {
  test.setTimeout(90_000);
  const space = await spaceWithInvite('Studio');
  await joinSpace(app, space.link, person('Ada'));
  await joinSpace(second, await invite(space.id), person('Ben'));
  await app.locator('.side .it.space', { hasText: 'Studio' }).click({ button: 'right' });
  await pick(app, 'Add new', 'Board…');
  await app.getByRole('radio', { name: /^Simple/ }).click();
  await app.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await app.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  await app.getByRole('button', { name: /Add card$/ }).first().click();
  await app.getByRole('textbox', { name: 'Card title' }).fill('Book the venue');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  const card = app.locator('.kc', { hasText: 'Book the venue' });
  await expect(async () => {
    await app.keyboard.press('Escape');
    await card.click({ button: 'right' });
    // The menu has whoever was there as it opened: without Ben yet, it is opened again.
    await app.getByRole('menuitem', { name: /^Give to/ }).hover();
    await app.getByRole('menuitemcheckbox', { name: 'Ben' }).click({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  // The menu stays for more; what is ticked is written as it closes.
  await expect(app.getByRole('menuitemcheckbox', { name: 'Ben' })).toHaveAttribute('aria-checked', 'true');
  await app.getByRole('menuitemcheckbox', { name: 'Ada' }).click();
  await expect(card.locator('.faces')).toHaveCount(0);
  await app.keyboard.press('Escape');
  await expect(card.locator('.faces .who')).toHaveCount(2);
  await card.click({ button: 'right' });
  await expect(app.getByRole('menuitem', { name: /^Give to/ })).toContainText('Ben, Ada');
  await app.keyboard.press('Escape');

  await app.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(app.locator('.chat-row', { hasText: 'general' })).toBeVisible({ timeout: 20_000 });
  expect(await ground(app, '.chat-list')).toEqual(['New message…', 'New room…', 'Browse rooms…', 'Settings…']);
  await app.getByRole('menuitem', { name: 'New room…' }).click();
  await expect(app.getByRole('dialog', { name: /New room/ })).toBeVisible();
});
