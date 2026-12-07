import { type Page } from '@playwright/test';
import { browse, expect, test, vaultFile } from '../fixtures';

// An Agents board made from the Create window (design/agent-board.md 9).
async function createAgentsBoard(page: Page, phone: boolean, name: string) {
  if (phone) {
    await browse(page, phone);
    await page.getByRole('button', { name: 'Create' }).last().click();
    await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
    await page.getByRole('button', { name: /^Template/ }).click();
    await page.getByRole('button', { name: /^Agents/ }).click();
  } else {
    await page.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
    await page.getByRole('option', { name: /^4 Board/ }).click();
    await page.getByRole('radio', { name: /^Agents/ }).click();
  }
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await expect(page.getByRole('dialog', { name: 'New board' })).toContainText(`rules go in a note beside it: ${name} rules`);
  await page.getByRole('dialog', { name: 'New board' }).getByRole('button', { name: 'Create' }).click();
}

// The note's first line, as its editor shows it.
const rulesHeading = (page: Page, board: string) => page.locator('.cm-content').getByText(`Rules for agents on ${board}`).first();

test('a board from Agents has its six columns, and its rules note beside it opens from its menu', async ({ app, phone }) => {
  await createAgentsBoard(app, phone, 'Website');
  const saved = async () => JSON.parse((await vaultFile(app, 'Website.board.json')) || '{"columns":[]}') as { columns: { name: string; role?: string }[]; rules?: string };
  await expect.poll(async () => (await saved()).columns.map((column) => column.name)).toEqual(['Inbox', 'Ready', 'Working', 'Checking', 'Needs you', 'Done']);
  expect((await saved()).rules).toMatch(/Website rules\.md$/);
  expect(await vaultFile(app, 'Website rules.md')).toContain('# Rules for agents on Website');

  if (phone) {
    // A phone stays on the board; the rules are in its ··· menu.
    await expect(app.getByRole('heading', { name: 'Website', level: 1 })).toBeVisible({ timeout: 15_000 });
    await app.getByRole('button', { name: 'More' }).click();
    await app.getByRole('menuitem', { name: 'Rules' }).click();
  } else {
    // A computer opens the rules in front, to be filled in first; the board is in the tab beside it.
    await expect(rulesHeading(app, 'Website')).toBeVisible({ timeout: 15_000 });
    await app.getByRole('tab', { name: /^Website/ }).first().click();
    await expect(app.getByRole('heading', { name: /^Inbox/ })).toBeVisible();
    await app.getByRole('tab', { name: /^Website rules/ }).getByRole('button', { name: /^Close/ }).click();
    await app.getByRole('button', { name: 'Board…' }).click();
    await app.getByRole('menuitem', { name: 'Rules' }).click();
  }
  await expect(rulesHeading(app, 'Website')).toBeVisible({ timeout: 15_000 });
});

test('Run agents… gives the commands with the board’s name, a team first, and Copy copies one', async ({ app, phone }) => {
  test.skip(phone, 'The commands are pasted on a computer: a phone has no Run agents….');
  await createAgentsBoard(app, phone, 'Website');
  await expect(rulesHeading(app, 'Website')).toBeVisible({ timeout: 15_000 });
  await app.getByRole('tab', { name: /^Website/ }).first().click();
  await app.getByRole('button', { name: 'Board…' }).click();
  await app.getByRole('menuitem', { name: 'Run agents…' }).click();

  const dialog = app.getByRole('dialog', { name: 'Run agents on Website' });
  await expect(dialog.getByRole('radio', { name: 'A team' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog).toContainText('/loop 30m Plan the next card in Inbox on the Website board, as its rules say. If there is none, stop.');
  await expect(dialog).toContainText('/loop 15m Check the next card in Checking on the Website board, as its rules say. If there is none, stop.');

  await app.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const builder = dialog.locator('.ra-role', { hasText: 'Builder' });
  await builder.getByRole('button', { name: 'Copy' }).click();
  await expect(builder.getByRole('button', { name: 'Copied' })).toBeVisible();
  await expect.poll(() => app.evaluate(() => navigator.clipboard.readText())).toBe('/loop 15m Build the next card in Ready on the Website board, as its rules say. If there is none, stop.');

  await dialog.getByRole('radio', { name: 'One agent' }).click();
  await expect(dialog).toContainText('/loop 15m Run the Website board as its rules say: check a card in Checking, else build the next card in Ready, else plan the next card in Inbox.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a board made with another template has no Rules and no Run agents…', async ({ app, phone }) => {
  test.skip(phone, 'The same menu on a computer says it.');
  await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
  await app.getByRole('option', { name: /^4 Board/ }).click();
  await app.getByRole('radio', { name: /^Simple/ }).click();
  await app.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await app.getByRole('dialog', { name: 'New board' }).getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: /^Todo/ })).toBeVisible({ timeout: 15_000 });
  await app.getByRole('button', { name: 'Board…' }).click();
  await expect(app.getByRole('menuitem', { name: 'Add column' })).toBeVisible();
  await expect(app.getByRole('menuitem', { name: 'Rules' })).toHaveCount(0);
  await expect(app.getByRole('menuitem', { name: 'Run agents…' })).toHaveCount(0);
});
