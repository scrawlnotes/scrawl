import { type Page } from '@playwright/test';
import { browse, createNote, expect, holdAndDrag, test, vaultFile } from '../fixtures';

// The order by hand (Custom) of the sidebar and of Browse: the person's own, in .scrawl/order.json.

const NOTES = ['Alpha', 'Beta', 'Gamma'];
const row = (page: Page, phone: boolean, name: string) => page.locator(phone ? '.mb-row[data-node]' : '.side .it[data-path]').filter({ hasText: name });
/** The three notes and the folder as they stand, top to bottom. */
const shown = async (page: Page, phone: boolean) =>
  (await page.locator(phone ? '.mb-row[data-node]' : '.side .it[data-path]').allInnerTexts()).map((text) => text.split('\n')[0]!.trim()).filter((name) => [...NOTES, 'Work'].includes(name));
const saved = async (page: Page) => (JSON.parse((await vaultFile(page, '.scrawl/order.json')) ?? '{}') as { folders?: Record<string, string[]> }).folders ?? {};

/** Drags a row to a part of another's height: 0 its top, 1 its bottom. */
async function drag(page: Page, phone: boolean, name: string, onto: string, at: number) {
  const [from, to] = [(await row(page, phone, name).boundingBox())!, (await row(page, phone, onto).boundingBox())!];
  const y = to.y + Math.min(to.height - 2, Math.max(2, to.height * at));
  if (phone) {
    await holdAndDrag(page, { x: from.x + 90, y: from.y + from.height / 2 }, { x: to.x + 90, y });
    // A tap right after the finger let go is taken for its end.
    await page.waitForTimeout(450);
  } else await row(page, phone, name).dragTo(row(page, phone, onto), { targetPosition: { x: 90, y: y - to.y } });
}

test('a row dragged between two stands there, what is made after comes on top, and a reload keeps it', async ({ app, phone }) => {
  for (const name of NOTES) await createNote(app, phone, name);
  await browse(app, phone);
  // As it was before: the newest first.
  expect(await shown(app, phone)).toEqual(['Gamma', 'Beta', 'Alpha']);
  await drag(app, phone, 'Alpha', 'Gamma', 0);
  await expect.poll(() => shown(app, phone)).toEqual(['Alpha', 'Gamma', 'Beta']);
  await drag(app, phone, 'Alpha', 'Beta', 1);
  await expect.poll(() => shown(app, phone)).toEqual(['Gamma', 'Beta', 'Alpha']);
  await drag(app, phone, 'Beta', 'Gamma', 0);
  await expect.poll(async () => (await saved(app))['']).toEqual(expect.arrayContaining(['Beta.md', 'Gamma.md', 'Alpha.md']));
  await app.reload();
  await browse(app, phone);
  await expect.poll(() => shown(app, phone)).toEqual(['Beta', 'Gamma', 'Alpha']);
});

test('over a folder’s middle a row goes in it, and another order keeps rows from between', async ({ app, phone }) => {
  await createNote(app, phone, 'Alpha');
  await createNote(app, phone, 'Beta');
  await browse(app, phone);
  // A computer shows a heading's buttons under the pointer.
  if (!phone) await app.locator('.side .it.space').first().hover();
  await app.getByRole('button', { name: phone ? 'Create' : 'Add', exact: true }).first().click();
  await app.getByRole('menuitem', { name: /folder/i }).first().click();
  await app.getByRole('textbox', { name: 'Folder name' }).fill('Work');
  await app.keyboard.press('Enter');
  await expect(row(app, phone, 'Work')).toBeVisible();
  await drag(app, phone, 'Alpha', 'Work', 0.5);
  await expect.poll(async () => await vaultFile(app, 'Work/Alpha.md')).not.toBeNull();
  // Custom is where Sort by starts; by name, nothing goes between two rows.
  if (!phone) await app.locator('.side .it.space').first().hover();
  await app.getByRole('button', { name: 'View', exact: true }).first().click();
  await app.getByRole('menuitem', { name: /^Sort by/ }).click();
  const choice = (name: string) => app.getByRole(phone ? 'menuitem' : 'menuitemradio', { name });
  await expect(choice('Custom')).toBeVisible();
  await expect(choice('Ascending')).toBeDisabled();
  await choice('Name').click();
  await drag(app, phone, 'Beta', 'Work', 0);
  await expect.poll(async () => await vaultFile(app, 'Work/Beta.md')).not.toBeNull();
});

test('on a phone a row held and let go where it was opens its menu', async ({ app, phone }) => {
  test.skip(!phone);
  await createNote(app, phone, 'Alpha');
  await browse(app, phone);
  const box = (await row(app, phone, 'Alpha').boundingBox())!;
  const at = { x: box.x + 90, y: box.y + box.height / 2 };
  await holdAndDrag(app, at, at);
  await expect(app.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
});
