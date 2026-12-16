import { expect, joinSpace, test, typeInto, vaultFile } from '../fixtures';
import { invite, person, spaceWithInvite } from '../server';

// Three devices that join take longer than one.
test.describe.configure({ timeout: 120_000 });

// A name changed in Profile reaches everyone (design/server.md 6): Chat and the space's people on
// another person's device as it stays open, and Profile on the person's own other device, which
// does not sync their personal space, the next time it opens.
test('a new name in Profile shows in chat and in the space, and on the person’s other device', async ({ app, second, third, phone }) => {
  test.skip(phone, 'Profile saves the same way on a phone.');
  const space = await spaceWithInvite('Rename');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada);
  await joinSpace(second, await invite(space.id), person('Ben'));
  await joinSpace(third, await invite(space.id), ada);
  for (const page of [app, second]) await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await typeInto(app.getByRole('textbox', { name: 'Message #general' }), 'Hello from Ada');
  await app.keyboard.press('Enter');
  await expect(second.getByText('Hello from Ada', { exact: true })).toBeVisible({ timeout: 20_000 });

  // Chat has a Settings of its own.
  await app.getByTitle('Settings', { exact: true }).click();
  await app.getByRole('button', { name: /^Profile/ }).first().click();
  await app.locator('#me-name').fill('Grace Hopper');
  await app.keyboard.press('Enter');

  await expect(second.getByText('Grace Hopper', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => vaultFile(second, 'people.json'), { timeout: 20_000 }).toContain('Grace Hopper');

  await third.reload();
  await expect.poll(() => vaultFile(third, 'me.json'), { timeout: 20_000 }).toContain('Grace Hopper');
  // The other device's old name is not written back over it.
  await expect.poll(() => vaultFile(third, 'people.json'), { timeout: 20_000 }).toContain('Grace Hopper');
  await second.waitForTimeout(5_000);
  expect(await vaultFile(second, 'people.json')).toContain('Grace Hopper');
});
