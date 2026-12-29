import type { Page } from '@playwright/test';
import { expect, joinSpace, test, vaultFile } from '../fixtures';
import { invite, person, SERVER, spaceWithInvite } from '../server';

// Two devices that join take longer than one.
test.describe.configure({ timeout: 120_000 });

const signIn = async (email: string, password: string) =>
  (await fetch(`${SERVER}/api/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, device: 'e2e' }) })).status;

// An email changed in Profile is the one the person signs in to the server with (design/server.md 6),
// but for one someone else there has, which Profile says; their other device takes it as it opens.
test('a new email in Profile is the one the server signs in with, and another account’s is refused', async ({ app, second, phone }) => {
  test.skip(phone, 'Profile saves the same way on a phone.');
  const space = await spaceWithInvite('Email');
  const ada = person('Ada');
  const ben = person('Ben');
  await joinSpace(app, space.link, ada);
  await joinSpace(second, await invite(space.id), ada);
  const link = await invite(space.id);
  await fetch(`${SERVER}/api/v1/invites/${new URL(link).pathname.split('/').pop()}/accept`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...ben, device: 'e2e' }) });

  await app.getByTitle('Settings', { exact: true }).click();
  await app.getByRole('button', { name: /^Profile/ }).first().click();
  const field = app.locator('#me-email');
  await field.fill(ben.email);
  await app.keyboard.press('Enter');
  await expect(app.getByRole('alert')).toContainText(`You still sign in there with ${ada.email}`);

  const fresh = `new-${ada.email}`;
  await field.fill(fresh);
  await app.keyboard.press('Enter');
  await expect(app.getByRole('alert')).toHaveCount(0);
  await expect.poll(() => signIn(fresh, ada.password), { timeout: 20_000, intervals: [2_000] }).toBe(200);
  expect(await signIn(ada.email, ada.password)).toBe(401);

  await second.reload();
  await expect.poll(() => vaultFile(second, 'me.json'), { timeout: 20_000 }).toContain(fresh);
});

// Out of reach when it is changed, the server hears it once it is back.
test('an email changed while the server is out of reach reaches it later', async ({ app, phone }) => {
  test.skip(phone, 'Profile saves the same way on a phone.');
  const space = await spaceWithInvite('Email');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada);
  await app.route(`${SERVER}/api/v1/me`, (route) => route.abort());
  await app.getByTitle('Settings', { exact: true }).click();
  await app.getByRole('button', { name: /^Profile/ }).first().click();
  const fresh = `new-${ada.email}`;
  await app.locator('#me-email').fill(fresh);
  await app.keyboard.press('Enter');
  await app.waitForTimeout(1_000);
  expect(await signIn(fresh, ada.password)).toBe(401);
  await app.unroute(`${SERVER}/api/v1/me`);
  await app.reload();
  await expect.poll(() => signIn(fresh, ada.password), { timeout: 20_000, intervals: [5_000] }).toBe(200);
});

const profile = async (app: Page, phone: boolean) => {
  if (!phone) {
    await app.getByTitle('Settings', { exact: true }).click();
  } else {
    await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Settings' }).click();
    const back = app.getByRole('button', { name: 'Back to Settings' });
    if (await back.count()) await back.last().click();
  }
  await app.getByRole('button', { name: /^Profile/ }).first().click();
};

// An email changed in Profile before servers followed it: Use makes the server's Profile's. The
// password is changed there too, and on the server's own page.
test('Profile lists the servers with their email, changes an old one with Use, and the password', async ({ app, phone }) => {
  const space = await spaceWithInvite('Signins');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await app.route(`${SERVER}/api/v1/me`, (route) => route.abort());
  await profile(app, phone);
  const fresh = `new-${ada.email}`;
  await app.locator('#me-email').fill(fresh);
  await app.locator('#me-email').press('Enter');
  await expect(app.getByText(`Changes to ${fresh} as soon as the server takes it`)).toBeVisible();
  await expect.poll(() => vaultFile(app, 'me.json')).toContain(fresh);
  // As the versions before left it: another email, and nothing on its way.
  await app.evaluate(() => {
    const list = JSON.parse(localStorage.getItem('scrawl.servers')!) as { emailTo?: string }[];
    for (const server of list) delete server.emailTo;
    localStorage.setItem('scrawl.servers', JSON.stringify(list));
  });
  await app.unroute(`${SERVER}/api/v1/me`);
  await app.reload();
  await profile(app, phone);
  const row = app.locator('.st-li.sign-in');
  await expect(row).toContainText(ada.email);
  if (phone) await row.click();
  await app.getByRole(phone ? 'menuitem' : 'button', { name: `Use ${fresh}` }).click();
  await expect(row).not.toContainText('Use');
  await expect.poll(() => signIn(fresh, ada.password), { intervals: [2_000] }).toBe(200);

  const change = async (current: string, next: string) => {
    const window = app.getByRole('dialog', { name: 'Change password' });
    await window.getByLabel('Current password').fill(current);
    await window.getByLabel('New password').fill(next);
    await window.getByLabel('New password').press('Enter');
    return window;
  };
  if (phone) await row.click();
  await app.getByRole(phone ? 'menuitem' : 'button', { name: 'Change password…' }).click();
  const window = await change('not the password', 'another-password');
  await expect(window.getByRole('alert')).toHaveText('The password is not right.');
  await change(ada.password, 'another-password');
  await expect(window).toHaveCount(0);
  await expect(row).toContainText('The password is changed.');
  expect(await signIn(fresh, 'another-password')).toBe(200);

  // The server's own page has the same.
  if (phone) await app.getByRole('button', { name: 'Back to Settings' }).last().click();
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  await app.getByRole('button', { name: new RegExp(`^${new URL(SERVER).host}`) }).last().click();
  await app.getByRole('button', { name: phone ? /^Password/ : 'Change password…' }).click();
  await change('another-password', 'a-third-password');
  await expect(app.getByRole('status').filter({ hasText: 'The password is changed.' })).toBeVisible();
  expect(await signIn(fresh, 'a-third-password')).toBe(200);
});
