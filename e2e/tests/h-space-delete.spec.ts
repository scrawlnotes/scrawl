import { expect, joinSpace, test } from '../fixtures';
import { invite, makeAdmin, person, spaceWithInvite } from '../server';

test.describe.configure({ timeout: 120_000 });

// Deleting a space for everyone in it (design/spaces.md 10): only who manages it sees Delete space;
// it works once the space's name is typed, letter for letter; then the space is gone from this device,
// and another person's device says it is no longer on the server. Ada manages it as an admin of the server.
test('a space is deleted for everyone by who manages it, once its name is typed', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Doomed');
  const ada = person('Ada');
  const ben = person('Ben');
  await joinSpace(app, space.link, ada, phone);
  await makeAdmin(ada.email);
  // One link a person: Ada's is used, Ben gets another.
  await joinSpace(second, await invite(space.id), ben, phone);

  // The space's page in Settings, on a phone its ··· menu open.
  const openPage = async (page: typeof app) => {
    if (phone) await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Settings' }).click();
    else await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: /^Spaces/ }).first().click();
    if (phone) {
      await page.getByRole('button', { name: new RegExp(`^${space.name}`) }).first().click();
      await page.getByRole('button', { name: 'More' }).click();
    } else await page.getByRole('dialog', { name: 'Settings' }).getByText(space.name, { exact: true }).click();
  };

  // Ben, a member, has no Delete space.
  await openPage(second);
  await expect(second.getByText(phone ? 'Remove from this phone' : 'Remove from this device').first()).toBeVisible({ timeout: 15_000 });
  await expect(second.getByText(/^Delete space/)).toHaveCount(0);
  if (phone) await second.keyboard.press('Escape');

  // Ada does: it asks for the name, and works only once it is typed as it is.
  await openPage(app);
  if (phone) await app.getByRole('menuitem', { name: 'Delete space', exact: true }).click({ timeout: 15_000 });
  else await app.getByRole('button', { name: 'Delete space…' }).click({ timeout: 15_000 });
  const ask = app.getByRole('dialog', { name: phone ? 'Delete space' : `Delete “${space.name}”?` });
  const go = ask.getByRole('button', { name: phone ? 'Delete' : 'Delete space', exact: true });
  await expect(ask.getByText(/goes for everyone in it, for good/)).toBeVisible();
  await expect(go).toBeDisabled();
  const field = ask.getByRole('textbox');
  await field.fill(space.name.toUpperCase());
  await expect(go).toBeDisabled();
  await field.fill(`  ${space.name} `);
  await expect(go).toBeEnabled();
  await go.click();
  await expect(ask).toBeHidden({ timeout: 15_000 });

  // Gone from Ada's device: Settings is back on the list of spaces, and the space is in neither it nor the sidebar.
  await expect(app.getByText(space.name, { exact: true })).toHaveCount(0, { timeout: 15_000 });
  await expect(app.getByRole('button', { name: /^Add space/ }).filter({ visible: true })).toBeVisible();

  // Ben's device keeps its copy and says the space is no longer on the server; a phone in two words.
  await expect(second.getByText(phone ? 'Space gone' : /no longer on .*or you were taken out of it/).first()).toBeVisible({ timeout: 30_000 });
  if (!phone) return;

  // On a phone the space's Sync page has Remove in place of Sync now; removed, its pages go with it.
  await second.getByRole('button', { name: /^Sync/ }).first().click();
  await expect(second.getByText(/Its copy stays on this device\. Remove it to take it off this phone\./)).toBeVisible();
  await expect(second.getByRole('button', { name: 'Sync now' })).toHaveCount(0);
  await second.getByRole('button', { name: 'Remove', exact: true }).click();
  await second.getByRole('alertdialog').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Add space' })).toBeVisible({ timeout: 15_000 });
  await expect(second.getByText(space.name, { exact: true })).toHaveCount(0);
});
