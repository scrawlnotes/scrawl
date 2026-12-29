import { type Page } from '@playwright/test';
import { browse, expect, test, undoInNotice, vaultFile } from '../fixtures';

// Cards under a card (design/cards-under.html): a card's subtask turned into a card of its own, a
// card put under another and taken out, and what the big one says of them.

interface Saved {
  id: string;
  title: string;
  column: string;
  parent?: string;
  subtasks?: { title: string; done: boolean }[];
}
const cards = async (page: Page) => (JSON.parse((await vaultFile(page, 'Launch.board.json'))!) as { cards: Saved[] }).cards;
const named = async (page: Page, title: string) => (await cards(page)).find((card) => card.title === title);

/** A Simple board with two cards, the first open with three subtasks. */
async function start(page: Page, phone: boolean) {
  if (phone) {
    await browse(page, phone);
    await page.getByRole('button', { name: 'Create' }).last().click();
    await page.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Board/ }).click();
    await page.getByRole('button', { name: /^Template/ }).click();
    await page.getByRole('button', { name: /^Simple/ }).click();
  } else {
    await page.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
    await page.getByRole('option', { name: /^4 Board/ }).click();
    await page.getByRole('radio', { name: /^Simple/ }).click();
  }
  await page.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await page.getByRole('dialog', { name: 'New board' }).getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name: /^Todo/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Add card$/ }).first().click();
  for (const title of ['Test automation', 'Fix the login']) {
    await page.getByRole('textbox', { name: 'Card title' }).fill(title);
    await page.keyboard.press('Enter');
  }
  await page.keyboard.press('Escape');
  await page.getByText('Test automation', { exact: true }).first().click();
  await page.getByRole('button', { name: /Add subtask$/ }).click();
  for (const title of ['Write the flows', 'Pick the accounts', 'Book a day']) {
    await page.getByRole('textbox', { name: 'Subtask name' }).fill(title);
    await page.keyboard.press('Enter');
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
}

test('a subtask becomes a card in its place, opens, and comes back with Undo', async ({ app, phone }) => {
  await start(app, phone);
  const turn = async (title: string) => {
    if (phone) {
      await app.getByText(title, { exact: true }).click();
      await app.getByRole('menuitem', { name: 'Turn into card' }).click();
    } else {
      await app.locator('.task.stk', { hasText: title }).hover();
      await app.locator('.task.stk', { hasText: title }).getByRole('button', { name: 'Turn into card' }).click();
    }
  };
  await turn('Pick the accounts');
  await expect(app.getByText(/Pick the accounts is now /)).toBeVisible();
  await expect.poll(async () => (await named(app, 'Pick the accounts'))?.parent).toBe((await named(app, 'Test automation'))!.id);
  // Still second of the three, now a card with its column.
  await expect(app.locator('.stk').nth(1)).toContainText('Todo');
  await undoInNotice(app).click();
  await expect.poll(async () => (await named(app, 'Test automation'))!.subtasks!.map((s) => s.title)).toEqual(['Write the flows', 'Pick the accounts', 'Book a day']);
  expect(await named(app, 'Pick the accounts')).toBeUndefined();

  // It opens from the list, and says whose it is; a card under a card has subtasks alone.
  await turn('Write the flows');
  await app.locator('.of-open', { hasText: 'Write the flows' }).click();
  const parent = app.locator('.cp-parent');
  await expect(parent).toContainText('Test automation');
  await expect(app.getByRole('button', { name: /Add subtask$/ })).toBeVisible();
  await expect(app.locator('.subtasks, .mb-subtasks').last().getByRole('button', { name: /Add card$/ })).toHaveCount(0);
  // On a phone it is a page over the big one's: back goes there, as its name over the title does.
  if (phone) {
    await app.getByRole('button', { name: /LAU-1$/ }).first().click();
    await app.locator('.of-open', { hasText: 'Write the flows' }).click();
    await expect(parent).toBeVisible();
    await app.waitForTimeout(500);
  }
  await parent.click();
  await expect(parent).toHaveCount(0);
  await expect(app.locator('.of-open', { hasText: 'Write the flows' }).last()).toBeVisible();
});

test('every subtask becomes a card at once, and the last one done offers to finish the big one', async ({ app, phone }) => {
  await start(app, phone);
  await app.getByRole('button', { name: 'Subtasks menu' }).click();
  await app.getByText('Turn all into cards').click();
  await expect(app.getByText('3 subtasks are cards now.')).toBeVisible();
  await expect.poll(async () => (await cards(app)).filter((card) => card.parent).length).toBe(3);
  test.skip(phone, 'A phone finishes each from its Status, as any card.');
  await app.keyboard.press('Escape');
  for (const title of ['Write the flows', 'Pick the accounts', 'Book a day']) {
    await app.locator('.kc', { hasText: title }).click({ button: 'right' });
    await app.getByRole('menuitem', { name: /^Status/ }).hover();
    await app.locator('.menu.sub').getByText('Done', { exact: true }).click();
  }
  await expect(app.getByText('Everything under Test automation is done.')).toBeVisible();
  expect((await named(app, 'Test automation'))!.column).not.toBe((await named(app, 'Book a day'))!.column);
  await app.locator('.toast').getByRole('button', { name: 'Move to Done' }).click();
  await expect(app.getByRole('heading', { name: /^Done 4/ })).toBeVisible();
});

test('a card goes under another and out again, and the board shows only the big one’s cards', async ({ app, phone }) => {
  await start(app, phone);
  await app.keyboard.press('Escape');
  if (phone) await app.getByRole('button', { name: /^Back to Launch|^Launch$/ }).first().click();
  const face = (title: string) => app.locator('.kc, .mb-kc', { hasText: title });
  const menuOf = async (title: string) => {
    if (!phone) return face(title).last().click({ button: 'right' });
    await face(title).last().click();
    // Its page has slid over the board's, whose own menu button is under it.
    await expect(app.locator('.mb-ckey')).toBeVisible();
    await app.waitForTimeout(500);
    await app.getByRole('button', { name: /^(More|Card menu)$/ }).last().click();
  };
  const choose = (name: string | RegExp) => (phone ? app.getByText(name, { exact: true }) : app.getByRole('menuitem', { name })).last().click();
  await menuOf('Fix the login');
  await choose('Move under…');
  const window = app.getByRole('dialog', { name: /^Move .* under$/ });
  await window.getByPlaceholder('Search cards').fill('automation');
  await window.getByText('Test automation').click();
  await expect.poll(async () => (await named(app, 'Fix the login'))!.parent).toBe((await named(app, 'Test automation'))!.id);
  if (phone) await app.getByRole('button', { name: /^Back to Launch|^Launch$/ }).first().click();
  await expect(face('Fix the login').first()).toContainText('Test automation');

  await menuOf('0/4');
  await choose('Show only its cards');
  await expect(app.getByRole('button', { name: /^Under:/ })).toContainText('Test automation');
  await expect(face('Fix the login')).toHaveCount(1);
  await expect(face('0/4')).toHaveCount(0);
  await app.getByRole('button', { name: /Under/ }).last().click();
  await menuOf('Fix the login');
  await choose(/^Take out of /);
  await expect.poll(async () => (await named(app, 'Fix the login'))!.parent).toBeUndefined();
});

test("a subtask's description is written, shown under its name and goes with it into a card", async ({ app: page, phone }) => {
  await start(page, phone);
  const saved = async () => ((JSON.parse((await vaultFile(page, 'Launch.board.json'))!) as { cards: { subtaskNotes?: { [id: string]: string } }[] }).cards.flatMap((card) => Object.values(card.subtaskNotes ?? {})));
  if (phone) {
    await page.getByText('Write the flows').click();
    await page.getByRole('menuitem', { name: 'Description' }).click();
    await page.getByRole('dialog', { name: 'Description' }).getByRole('textbox', { name: 'Description' }).fill('Sign in, book and pay.\nThen cancel.');
    await page.getByRole('dialog', { name: 'Description' }).getByRole('button', { name: 'Save' }).click();
  } else {
    await page.locator('.task.stk').getByRole('button', { name: 'Write the flows', exact: true }).click();
    await page.locator('.task.stk.editing').getByRole('textbox', { name: 'Description' }).fill('Sign in, book and pay.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Then cancel.');
    await page.locator('.task.stk.editing').getByRole('button', { name: 'Save' }).click();
  }
  await expect(page.locator(phone ? '.stk-desc' : '.stk .desc')).toContainText('Sign in, book and pay.');
  await expect.poll(saved).toEqual(['Sign in, book and pay.\nThen cancel.']);
  if (phone) {
    await page.locator('.tx', { hasText: 'Write the flows' }).click();
    await page.getByRole('menuitem', { name: 'Turn into card' }).click();
  } else {
    await page.locator('.task.stk', { hasText: 'Write the flows' }).hover();
    await page.locator('.task.stk', { hasText: 'Write the flows' }).getByRole('button', { name: 'Turn into card' }).click();
  }
  await expect.poll(async () => (await named(page, 'Write the flows')) as { description?: string } | undefined).toMatchObject({ description: 'Sign in, book and pay.\nThen cancel.' });
  await expect.poll(saved).toEqual([]);
});
