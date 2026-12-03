import { expect, joinSpace, test } from '../fixtures';
import { joinByLink, makeAdmin, person, spaceWithInvite } from '../server';

// A space's invite link from Invite… (design/server.md 6): off until turned on; on, one link for
// everyone it is sent to; Works for sets how long; Reset puts a new one in its place; turned off,
// it no longer works. Ada manages the space as an admin of the server.
test('a space’s invite link is off until turned on, lets everyone in, and stops with Reset or turned off', async ({ app, phone }) => {
  const space = await spaceWithInvite('Door');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await makeAdmin(ada.email);
  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Settings' }).click();
  else await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  if (phone) await app.getByRole('button', { name: new RegExp(`^${space.name}`) }).first().click();
  else await app.getByRole('dialog', { name: 'Settings' }).getByText(space.name, { exact: true }).click();
  await app.getByRole('button', { name: 'Invite…' }).filter({ visible: true }).click({ timeout: 15_000 });

  const invite = app.getByRole('dialog', { name: `Invite to ${space.name}` });
  const on = invite.getByRole('switch', { name: 'Invite link' });
  await expect(on).toHaveAttribute('aria-checked', 'false');
  await expect(invite.getByText(`Off: nobody can join ${space.name} with a link. Turn it on to get one.`)).toBeVisible();

  await on.click();
  await expect(on).toHaveAttribute('aria-checked', 'true');
  const link = phone ? invite.locator('.srv-l') : invite.getByRole('textbox', { name: 'Invite link' });
  const read = async () => (phone ? await link.innerText() : await link.inputValue());
  await expect.poll(read).toContain('/join/');
  const first = await read();
  // One link, more than one person.
  await joinByLink(first, person('Ben'));
  await joinByLink(first, person('Cem'));

  // Works for: no end, the link the same.
  if (phone) {
    await invite.getByRole('button', { name: /^Works for/ }).click();
    await app.getByRole('dialog', { name: 'Works for' }).getByRole('button', { name: 'No end' }).click();
    await expect(invite.getByRole('button', { name: /^Works for/ })).toContainText('No end');
  } else {
    await invite.getByLabel('Works for').selectOption({ label: 'No end' });
    await expect(invite.getByText('Then it turns off by itself.')).toBeHidden();
  }
  expect(await read()).toBe(first);

  // Reset: the old link stops, a new one in its place.
  await invite.getByRole('button', { name: 'Reset link' }).click();
  await expect.poll(read).not.toBe(first);
  const second = await read();
  await expect(joinByLink(first, person('Deniz'))).rejects.toThrow(/invite-ended/);

  // Off: no link, and the one sent no longer works; opened again, still off.
  await on.click();
  await expect(on).toHaveAttribute('aria-checked', 'false');
  await expect(link).toHaveCount(0);
  await expect(joinByLink(second, person('Elif'))).rejects.toThrow(/invite-ended/);
  await invite.getByRole('button', { name: 'Done' }).click();
  await app.getByRole('button', { name: 'Invite…' }).filter({ visible: true }).click();
  await expect(invite.getByRole('switch', { name: 'Invite link' })).toHaveAttribute('aria-checked', 'false');
});
