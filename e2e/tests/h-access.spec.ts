import { browse, expect, joinSpace, test } from '../fixtures';
import { invite, person, spaceWithInvite } from '../server';

// File and folder permissions (design/permissions.md 3): who sees what in a shared space.
test.describe.configure({ timeout: 90_000 });

test('a note kept to Only you is not on the other’s device; Access opens it to them, and taking them off deletes it there', async ({ app, second, phone }) => {
  test.skip(phone, 'The phone’s own way: below.');
  const space = await spaceWithInvite('Access');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);

  // Ada makes Salaries for herself alone, and Plan for everyone, from Create.
  for (const [name, onlyYou] of [['Salaries', true], ['Plan', false]] as const) {
    await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
    await app.getByRole('option', { name: /^2 Note/ }).click();
    const dialog = app.getByRole('dialog', { name: 'New note' });
    await dialog.getByPlaceholder('Optional · Named by its first line').fill(name);
    await dialog.getByRole('button', { name: /^Folder/ }).click();
    await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
    // The menu says who everyone is: the server's owner, who made the space, Ada and Ben.
    await dialog.getByRole('button', { name: /^Everyone in/ }).click();
    await expect(app.getByRole('menuitem', { name: /Everyone in .*All 3 people/ })).toBeVisible();
    await app.getByRole('menuitem', { name: onlyYou ? /^Only you/ : /^Everyone in/ }).click();
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toBeHidden();
  }
  const salaries = (page: typeof app) => page.getByRole('complementary').getByRole('button', { name: /^Salaries/ });
  await expect(salaries(app).getByRole('img', { name: 'Only some people see this' })).toBeVisible({ timeout: 15_000 });

  // Ben gets Plan, and not Salaries.
  await expect(second.getByRole('complementary').getByRole('button', { name: /^Plan/ })).toBeVisible({ timeout: 20_000 });
  await expect(salaries(second)).toHaveCount(0);

  // Ada opens it to Ben.
  await salaries(app).click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Access…' }).click();
  const access = app.getByRole('dialog', { name: 'Access' });
  await expect(access.getByRole('radio', { name: /^Only you/ })).toHaveAttribute('aria-checked', 'true');
  await access.getByRole('radio', { name: /^Only these people/ }).click();
  await access.getByRole('button', { name: /Ben/ }).click();
  await expect(access.getByText('Gets access')).toBeVisible();
  await access.getByRole('button', { name: 'Save' }).click();
  await expect(access).toBeHidden({ timeout: 15_000 });
  await expect(salaries(second)).toBeVisible({ timeout: 20_000 });

  // And takes him off: she is told what that does on his devices.
  await salaries(app).click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Access…' }).click();
  await access.getByRole('button', { name: /Ben/ }).click();
  await expect(access.getByText('Loses access')).toBeVisible();
  await expect(access.getByText(/Ben will no longer see Salaries\. It is deleted from their devices/)).toBeVisible();
  await access.getByRole('button', { name: 'Save' }).click();
  await expect(access).toBeHidden({ timeout: 15_000 });
  await expect(salaries(second)).toHaveCount(0, { timeout: 20_000 });
  // It went from his device for good, not to his Trash.
  await second.getByRole('button', { name: 'Trash', exact: true }).click();
  await expect(second.getByText('Salaries', { exact: true })).toHaveCount(0);
});

test('on a phone Create’s Access keeps a new note to you, and its action sheet says how many see it', async ({ app, phone }) => {
  test.skip(!phone);
  const space = await spaceWithInvite('Access');
  await joinSpace(app, space.link, person('Ada'), phone);
  await browse(app, phone);
  await app.getByRole('button', { name: 'Create' }).last().click();
  await app.getByRole('dialog', { name: 'Create' }).getByRole('button', { name: /^Note/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New note' });
  await dialog.getByPlaceholder('Optional · Named by its first line').fill('Salaries');
  await dialog.getByRole('button', { name: /^Folder/ }).click();
  await app.getByRole('option', { name: space.name }).or(app.getByRole('button', { name: space.name })).last().click();
  // Access is a step of Create: its sheet, then back.
  await dialog.getByRole('button', { name: /^Access/ }).click();
  const access = app.getByRole('dialog', { name: 'Access' });
  await access.getByRole('radio', { name: /^Only you/ }).click();
  await access.getByRole('button', { name: 'Done' }).click();
  await expect(dialog.getByRole('button', { name: /^Access/ })).toContainText('Only you');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
  // Browse locks it once it went to the server.
  await browse(app, phone);
  const row = app.getByRole('button', { name: /^Salaries/ });
  await expect(row.getByRole('img', { name: 'Only some people see this' })).toBeVisible({ timeout: 15_000 });
  await row.click();
  await app.getByRole('button', { name: 'More' }).click();
  await expect(app.getByRole('menuitem', { name: 'Access… 1 person' })).toBeVisible({ timeout: 15_000 });
});
