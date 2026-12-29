import { type Locator, type Page } from '@playwright/test';
import { expect, joinSpace, test } from '../fixtures';
import { invite, person, spaceFile, spaceWithInvite } from '../server';

// Two people in one space take longer than one device.
test.describe.configure({ timeout: 90_000 });

/** Ada and Ben in a space of their own; Ada's device is `app`, with a Simple board in the space open. */
async function teamBoard(app: Page, second: Page) {
  const space = await spaceWithInvite('Team');
  await joinSpace(app, space.link, person('Ada'), false);
  await joinSpace(second, await invite(space.id), person('Ben'), false);
  await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
  await app.getByRole('option', { name: /^4 Board/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New board' });
  await dialog.getByRole('radio', { name: /^Simple/ }).click();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Launch');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(app.getByRole('heading', { name: /^Todo/ })).toBeVisible({ timeout: 15_000 });
  await app.getByRole('button', { name: /Add card$/ }).first().click();
  await app.locator('main').getByRole('textbox', { name: 'Card title' }).fill('Book the venue');
  await app.keyboard.press('Enter');
  await app.keyboard.press('Escape');
  await app.getByText('Book the venue', { exact: true }).first().click();
  return app.getByRole('dialog', { name: /Book the venue|^LAU-1/ });
}

/** Ticks people in a card's Assignee, or takes them off: they are written as the list closes. */
async function giveTo(app: Page, card: Locator, ...names: string[]) {
  await card.locator('#card-assignee').click();
  for (const name of names) await app.getByRole('option', { name: new RegExp(name) }).first().click();
  await app.keyboard.press('Escape');
  await expect(app.locator('.rpick')).toHaveCount(0);
}

test('a comment that mentions Ben is in his Mentions, new until he opens it there, and opens the card', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const card = await teamBoard(app, second);
  const box = card.getByRole('textbox', { name: 'Write a comment…' });
  await box.click();
  await app.keyboard.type('Ask @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  await app.keyboard.type('about the price');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  // Ben's device: Mentions says one is new once the board has come.
  const row = second.locator('.side-foot [data-path="view:mentions"]');
  await expect(row.locator('.ct')).toHaveText('1', { timeout: 30_000 });
  await row.getByRole('button').click();
  const mention = second.locator('.mn-row');
  await expect(mention).toHaveCount(1);
  await expect(mention).toContainText('Ada');
  await expect(mention).toContainText('about the price');
  await expect(mention).toHaveClass(/fresh/);
  // Mark all as read sees it without opening it; the button goes with nothing new left.
  await second.getByRole('button', { name: 'Mark all as read' }).click();
  await expect(row.locator('.ct')).toHaveText('');
  await expect(mention).not.toHaveClass(/fresh/);
  await expect(second.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
  await mention.click();
  await expect(second.getByRole('dialog', { name: /Book the venue|^LAU-1/ })).toBeVisible();
});

test('Tasks says whose work it shows: one’s own as it opens, and others’ when asked', async ({ app, second, phone }) => {
  test.skip(phone, 'On a phone Tasks has no scope yet (design/tasks.md 12, the third slice).');
  const card = await teamBoard(app, second);
  await app.keyboard.press('Escape');
  const openTasks = () => app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  const scope = app.locator('.th .scope');
  const pick = async (name: string | RegExp) => {
    await scope.click();
    await app.getByRole('option', { name }).click();
  };
  const row = app.locator('.tl').getByRole('button', { name: /Book the venue$/ });
  await openTasks();
  await expect(scope).toHaveText('Mine');
  // Given to no one and made by Ada, the card is hers: under No date, folded as Tasks opens, by its board.
  await expect(row).toHaveCount(0);
  await app.locator('.up-none .fl-name').click();
  await expect(app.locator('.up-grp')).toContainText('Launch');
  await expect(row).toBeVisible();
  // Given to Ben it is his: gone from hers.
  await row.click();
  await giveTo(app, card, 'Ben');
  await expect(card.locator('#card-assignee')).toContainText('Ben');
  await app.keyboard.press('Escape');
  await openTasks();
  await expect(scope).toHaveText('Mine');
  await expect(row).toHaveCount(0);
  // Others' work is asked for beside the title; No date is unfolded while something is asked.
  await pick('Given to others');
  await expect(scope).toHaveText('Given to others');
  await expect(row).toBeVisible();
  await pick(/^Ben/);
  await expect(row).toBeVisible();
  await pick('Given to nobody');
  await expect(app.getByText('No tasks match the filter.')).toBeVisible();
  await pick('Everyone');
  await expect(row).toBeVisible();
  await pick('Mine');
  await expect(row).toHaveCount(0);
});

test('Tasks puts others’ work under whom it is given to, and is saved as a filter that opens from Saved', async ({ app, second, phone }) => {
  test.skip(phone, 'On a phone Tasks has no scope yet (design/tasks.md 12, the third slice).');
  const card = await teamBoard(app, second);
  await giveTo(app, card, 'Ben');
  await expect(card.locator('#card-assignee')).toContainText('Ben');
  await app.keyboard.press('Escape');
  await app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  const scope = app.locator('.th .scope');
  const row = app.locator('.tl').getByRole('button', { name: /Book the venue$/ });
  // One's own work is not grouped by person: there is only one.
  await expect(app.getByRole('tab', { name: 'By person' })).toHaveCount(0);
  await scope.click();
  await app.getByRole('option', { name: 'Given to others' }).click();
  await app.getByRole('tab', { name: 'By person' }).click();
  await expect(app.locator('.up-person')).toContainText('Ben');
  await expect(row).toBeVisible();
  // Saved as it is; nothing goes into Favorites by itself.
  await app.getByRole('button', { name: 'Save as filter' }).click();
  const save = app.getByRole('dialog', { name: 'Save as filter' });
  await expect(save.getByRole('checkbox', { name: 'Add to favorites' })).not.toBeChecked();
  await save.getByRole('textbox', { name: 'Name' }).fill('Waiting on others');
  await save.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(app.getByText('Favorites', { exact: true })).toHaveCount(0);
  // It is under Saved in Filter's menu, and opens as the same view with its name.
  await app.locator('.th').getByRole('button', { name: /^Filter/ }).click();
  await app.getByRole('menuitem', { name: 'Waiting on others' }).click();
  await expect(app.locator('.th b')).toHaveText('Waiting on others');
  await expect(scope).toHaveText('Given to others');
  await expect(app.getByRole('tab', { name: 'By person' })).toHaveAttribute('aria-selected', 'true');
  await expect(row).toBeVisible();
  // Changed, it offers Save and Revert; reverted, it is as it was saved.
  await scope.click();
  await app.getByRole('option', { name: 'Everyone' }).click();
  await expect(app.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await app.getByRole('button', { name: 'Revert' }).click();
  await expect(scope).toHaveText('Given to others');
});

test('a card given to someone can be reminded of, once in a while', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const card = await teamBoard(app, second);
  await giveTo(app, card, 'Ben');
  await expect(card.locator('#card-assignee')).toContainText('Ben');
  // Reminding is told to Ben (by push: the server's tests); here, the button says it was done.
  await card.getByRole('button', { name: 'Remind Ben' }).click();
  await expect(card.getByRole('button', { name: 'Reminded just now' })).toBeDisabled();
});

test('a card is given to several: written once as the list closes, in the Mine of each, and under each by person', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const card = await teamBoard(app, second);
  const field = card.locator('#card-assignee');
  // Ticked, the list stays, and the card is as it was until it closes.
  await field.click();
  const ben = app.getByRole('option', { name: /Ben/ }).first();
  await ben.click();
  await expect(ben).toHaveAttribute('aria-checked', 'true');
  await expect(field).toContainText('Nobody');
  await app.getByRole('option', { name: /Ada/ }).first().click();
  await app.keyboard.press('Escape');
  await expect(field).toContainText('Ben');
  await expect(field).toContainText('Ada');
  await expect(card.getByText('Assignees', { exact: true })).toBeVisible();
  const line = card.locator('.tl-ev', { hasText: 'gave it to' });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText('gave it to Ben and Ada');
  // Remind is for the others.
  await expect(card.getByRole('button', { name: 'Remind Ben' })).toBeVisible();
  // Ticked and unticked again, nothing is written.
  await giveTo(app, card, 'Ben', 'Ben');
  await expect(card.locator('.tl-ev', { hasText: /gave it to|took/ })).toHaveCount(1);
  await app.keyboard.press('Escape');
  await expect(app.locator('.kc', { hasText: 'Book the venue' }).locator('.faces .who')).toHaveCount(2);
  // In Ada's Mine, with who else has it; and in Ben's, on his device.
  for (const [page, other] of [[app, 'Ben'], [second, 'Ada']] as const) {
    await page.getByRole('button', { name: 'Tasks', exact: true }).first().click();
    await expect(async () => {
      if (!(await page.locator('.up-grp').isVisible())) await page.locator('.up-none .fl-name').click();
      await expect(page.locator('.up-grp')).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.locator('.tl .assignee')).toHaveText(new RegExp(`^.${other}$`));
  }
  // By person it is under both, each saying the other; the status bar counts it once.
  await app.locator('.th .scope').click();
  await app.getByRole('option', { name: 'Everyone' }).click();
  await app.getByRole('tab', { name: 'By person' }).click();
  await expect(app.locator('.up-person')).toHaveText([/Ben 1$/, /Me 1$/]);
  await expect(app.locator('.up-theirs .assignee')).toHaveText([/Ada$/, /Ben$/]);
  await expect(app.getByText('1 card', { exact: true })).toBeVisible();
  // Taken off one by one: a line each, and nobody at the end.
  await app.locator('.up-theirs').getByRole('button', { name: /Book the venue$/ }).first().click();
  await giveTo(app, card, 'Ben');
  await expect(card.locator('.tl-ev', { hasText: 'took' })).toContainText('took Ben off it');
  await giveTo(app, card, 'Nobody');
  await expect(field).toContainText('Nobody');
  await expect(card.getByText('Assignee', { exact: true })).toBeVisible();
});

test('a column notifies whoever asks, found by name, and the other device shows its bell', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s menu: m-phone.spec.ts.');
  await teamBoard(app, second);
  await app.keyboard.press('Escape');
  const doing = app.locator('.colm', { has: app.getByRole('heading', { name: /^Doing/ }) });
  await doing.getByRole('button', { name: 'Column menu' }).click();
  await app.getByRole('menuitem', { name: 'Notify me' }).click();
  await expect(doing.getByRole('button', { name: 'Notifies you' })).toBeVisible();

  // Others, found by name: Ben is added, then taken off, then added again.
  await doing.getByRole('button', { name: 'Notifies you' }).click();
  const window = app.getByRole('dialog', { name: 'Notify others' });
  await expect(window.getByText('When a card comes to Doing')).toBeVisible();
  await window.getByRole('combobox', { name: 'Add someone by name' }).fill('be');
  await window.getByRole('option', { name: /Ben/ }).click();
  await expect(window.getByRole('button', { name: /^Stop notifying Ben/ })).toBeVisible();
  await window.getByRole('combobox', { name: 'Add someone by name' }).fill('zz');
  await expect(window.getByText('No one else in this space has that name.')).toBeVisible();
  await window.getByRole('button', { name: /^Stop notifying Ada/ }).click();
  await expect(window.getByRole('button', { name: /^Stop notifying Ada/ })).toHaveCount(0);
  await window.getByRole('button', { name: 'Close' }).click();
  await expect(doing.getByRole('button', { name: 'Notifies Ben' })).toBeVisible();

  // Ben's device has the board as Ada left it: the bell is his, the menu's Notify me ticked.
  await second.getByText('Launch', { exact: true }).first().click();
  const his = second.locator('.colm', { has: second.getByRole('heading', { name: /^Doing/ }) });
  await expect(his.getByRole('button', { name: 'Notifies you' })).toBeVisible({ timeout: 20_000 });
  await his.getByRole('button', { name: 'Column menu' }).click();
  await expect(second.getByRole('menuitem', { name: 'Notify me ✓' })).toBeVisible();
});

test('@ in a comment offers the space’s people, and the one picked is written', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const card = await teamBoard(app, second);
  const box = card.getByRole('textbox', { name: 'Write a comment…' });
  await box.click();
  await expect(box).toBeFocused();
  await app.keyboard.type('Ask @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  await app.keyboard.type('about the price');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card.getByText(/Ask @Ben\s+about the price/).first()).toBeVisible();
});

/** Ada and Ben in a space of their own, both on its #general. */
async function teamChat(app: Page, second: Page) {
  const space = await spaceWithInvite('Talk');
  await joinSpace(app, space.link, person('Ada'), false);
  await joinSpace(second, await invite(space.id), person('Ben'), false);
  for (const page of [app, second]) await page.getByRole('button', { name: 'Chat', exact: true }).click();
  return space;
}

test('a file sent in a message reaches the other person, with its name', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await teamChat(app, second);
  const picking = app.waitForEvent('filechooser');
  // The message box's +; the list of conversations has an Add of its own, for rooms.
  await app.getByRole('button', { name: 'Add', exact: true }).last().click();
  await app.getByRole('menuitem', { name: 'Photos and files' }).click();
  await (await picking).setFiles({ name: 'agenda.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await app.keyboard.press('Enter');
  await expect(second.getByText('agenda.pdf').first()).toBeVisible({ timeout: 20_000 });
});

test('@ in a message offers the room’s people, and the one picked is written', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await teamChat(app, second);
  const box = app.getByRole('textbox', { name: 'Message #general' });
  await box.click();
  await expect(box).toBeFocused();
  await app.keyboard.type('Thanks @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  await app.keyboard.press('Enter');
  await expect(second.getByText(/Thanks @Ben/).first()).toBeVisible({ timeout: 20_000 });
});

test('@ in a message being changed offers the room’s people too', async ({ app, second, phone }) => {
  test.skip(phone, 'Desktop only.');
  await teamChat(app, second);
  const box = app.getByRole('textbox', { name: 'Message #general' });
  await box.click();
  await app.keyboard.type('See you');
  await app.keyboard.press('Enter');
  // Sent, not still on its way: only then is it there to change.
  await expect(second.getByText('See you').first()).toBeVisible({ timeout: 20_000 });
  await app.locator('.ch-m', { hasText: 'See you' }).last().click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(app.locator('.ch-edit-box .cm-content')).toBeFocused();
  await app.keyboard.type(' @Be');
  await app.getByRole('option', { name: /Ben/ }).first().click();
  // The click on the list keeps the change going; Enter keeps it.
  await expect(app.locator('.ch-editing')).toBeVisible();
  await app.keyboard.press('Enter');
  await expect(second.getByText(/See you @Ben/).first()).toBeVisible({ timeout: 20_000 });
});

test('a shared space’s People lists who is in it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const space = await spaceWithInvite('Crew');
  await joinSpace(app, space.link, person('Ada'), false);
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = app.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: /^Spaces/ }).first().click();
  await settings.getByText(space.name, { exact: true }).click();
  // Each with their role or a you after the name.
  for (const name of [/^Olive Owner/, /^Ada/]) await expect(settings.getByText(name).first()).toBeVisible({ timeout: 15_000 });
});

test('a task added on a record of a shared space goes in a list of that space, and the space with none says so', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s record block takes the same place (PhoneCollection.tsx).');
  const space = await spaceWithInvite('Ministry');
  await joinSpace(app, space.link, person('Ada'), false);
  const create = async (kind: RegExp, title: string, name: string, template?: string) => {
    await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
    await app.getByRole('option', { name: kind }).click();
    const dialog = app.getByRole('dialog', { name: title });
    if (template) await dialog.getByRole('radio', { name: new RegExp(`^${template}`) }).click();
    await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
    await dialog.getByRole('button', { name: /^Folder/ }).click();
    await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
    await dialog.getByRole('button', { name: 'Create' }).click();
  };
  await create(/Collection/, 'New collection', 'Companies', 'Companies');
  await app.getByRole('button', { name: 'Add record' }).click();
  const form = app.getByRole('dialog', { name: 'New company' });
  await app.keyboard.type('Acme');
  await form.getByRole('button', { name: 'Create' }).click();
  const openAcme = async () => {
    await app.getByRole('button', { name: /^Companies/ }).first().click();
    await app.getByRole('table', { name: 'Companies' }).getByText('Acme').click();
  };
  await openAcme();
  await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  // No task list in the space: a task here could not stay in it.
  await expect(app.getByText('There is no task list in this space yet. Create one from the + button.')).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(app.locator('.card-backdrop')).toBeHidden();
  await create(/Task list/, 'New task list', 'Errands');
  await openAcme();
  await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  await app.getByRole('textbox', { name: 'New task' }).fill('Call about the contract');
  await app.keyboard.press('Enter');
  await expect(app.getByText(/Task added to Errands/)).toBeVisible();
  // On the server, in the space: the team has it.
  await expect.poll(async () => (await spaceFile(space.id, 'Errands.tasks.json')) ?? '', { timeout: 30_000 }).toContain('Call about the contract');
});
