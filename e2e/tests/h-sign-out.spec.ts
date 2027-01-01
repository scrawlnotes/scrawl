import type { Page } from '@playwright/test';
import { browse, connectAnother, createNote, editor, expect, joinSpace, phoneSettings, test, typeInto, vaultFile } from '../fixtures';
import { PASSWORD, person, SERVER, spaceFile, spaceWithInvite } from '../server';

test.describe.configure({ timeout: 150_000 });

const HOST = new URL(SERVER).host;

async function openSpaces(page: Page, phone: boolean) {
  if (phone) await phoneSettings(page);
  else if (!(await page.getByRole('dialog', { name: 'Settings' }).isVisible())) await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /^Spaces/ }).first().click();
}

/** Connect a server… in Add space, from Settings › Spaces; `address` is the server's or an invite link. */
async function connect(page: Page, phone: boolean, address: string) {
  await openSpaces(page, phone);
  await page.getByRole('button', { name: /^Add space/ }).filter({ visible: true }).click();
  await page.getByRole('dialog', { name: 'Add space' }).getByRole('button', { name: /^Scrawl server/ }).click();
  await connectAnother(page);
  const form = page.getByRole('dialog', { name: phone ? 'Connect a server' : 'Add space' });
  await form.getByRole('textbox', { name: 'Invite link or server address' }).fill(address);
  return form;
}

async function askSignOut(page: Page, phone: boolean) {
  await openSpaces(page, phone);
  await page.getByRole('button').filter({ hasText: HOST }).filter({ hasText: phone ? '@scrawl.test' : /spaces? here/ }).first().click();
  await page.getByRole('button', { name: phone ? 'Sign out on this phone' : 'Sign out on this device…' }).click();
  const ask = page.getByRole(phone ? 'alertdialog' : 'dialog', { name: `Sign out of ${HOST}?` });
  await expect(ask).toBeVisible();
  // In the page's scrolled part an iPhone keeps it under the tab bar; this browser does not.
  await expect(page.locator('.mb-body .mb-acts')).toHaveCount(0);
  return ask;
}

// Signing out of a server asks whether its spaces here leave too (design/server.md 6): they do,
// with their files, and signing in again brings them back, one removed by itself before too.
test('signing out of a server takes its spaces along, and signing in brings them back', async ({ app, phone }) => {
  const [one, two] = [await spaceWithInvite('First'), await spaceWithInvite('Second')];
  const ada = person('Ada');
  await joinSpace(app, one.link, ada, phone);
  const join = await connect(app, phone, two.link);
  // Signed in there already, the account is known.
  await expect(join.getByRole('radio', { name: 'I have an account' })).toBeChecked();
  await expect(join.getByRole('textbox', { name: 'Email' })).toHaveValue(ada.email);
  await join.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await join.getByRole('button', { name: /^Join/ }).click();
  await expect(join).toBeHidden({ timeout: 20_000 });
  if (!phone) await app.keyboard.press('Escape');

  await createNote(app, phone, 'Plan', one.name);
  await typeInto(editor(app), 'Sent');
  await expect.poll(() => spaceFile(one.id, 'Plan.md'), { timeout: 20_000 }).toBe('Sent');

  // Offline, what is typed cannot go: the question says it would be lost, unless the spaces stay.
  await app.context().setOffline(true);
  await app.evaluate(() => window.dispatchEvent(new Event('offline')));
  await editor(app).click();
  await app.keyboard.press('Control+End');
  await app.keyboard.type(' later');
  await expect.poll(() => vaultFile(app, 'Plan.md')).toBe('Sent later');
  let ask = await askSignOut(app, phone);
  const lost = ask.getByText(new RegExp(`1 change in ${one.name} has not reached the server`));
  await expect(lost).toBeVisible();
  const keep = ask.getByRole(phone ? 'switch' : 'checkbox');
  await expect(keep).toBeChecked();
  await keep.click();
  await expect(lost).toBeHidden();
  await expect(ask.getByText('They stay here and sync again once you sign in.')).toBeVisible();
  await keep.click();
  await expect(lost).toBeVisible();
  // Online again it goes, and nothing is lost any more.
  await app.context().setOffline(false);
  await app.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(lost).toBeHidden({ timeout: 20_000 });
  expect(await spaceFile(one.id, 'Plan.md')).toBe('Sent later');

  await ask.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(app.getByText(HOST)).toHaveCount(0, { timeout: 20_000 });
  for (const space of [one, two]) await expect(app.getByText(space.name, { exact: true })).toHaveCount(0);
  await expect.poll(() => vaultFile(app, 'Plan.md')).toBeNull();

  const signIn = async () => {
    const form = await connect(app, phone, SERVER);
    await form.getByRole('textbox', { name: 'Email' }).fill(ada.email);
    await form.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
    await form.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(form.getByRole('textbox', { name: 'Password' })).toHaveCount(0, { timeout: 20_000 });
  };
  const entries = () => app.evaluate(() => (JSON.parse(localStorage.getItem('scrawl.spaces') ?? '[]') as { id: string }[]).map((each) => each.id));
  await signIn();
  // Closed before they are all back, the rest come as the app opens again.
  await app.reload();
  await expect.poll(entries, { timeout: 20_000 }).toEqual([one.id, two.id]);
  await expect.poll(() => vaultFile(app, 'Plan.md'), { timeout: 20_000 }).toBe('Sent later');

  // One removed by itself is not among those that leave; signing in brings it too, last.
  await openSpaces(app, phone);
  await app.getByRole('button').filter({ hasText: two.name }).filter({ visible: true }).last().click();
  if (phone) await app.getByRole('button', { name: 'More' }).click();
  await app.getByRole(phone ? 'menuitem' : 'button', { name: phone ? 'Remove from this phone' : 'Remove from this device' }).click();
  await app.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(entries).toEqual([one.id]);
  ask = await askSignOut(app, phone);
  await expect(ask.getByText(phone ? `Remove ${one.name} too` : `Remove ${one.name} from this device too`)).toBeVisible();
  await ask.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect.poll(entries).toEqual([]);
  await signIn();
  await expect.poll(entries, { timeout: 20_000 }).toEqual([one.id, two.id]);
  await app.reload();
  await browse(app, phone);
  await expect(app.getByText(one.name, { exact: true }).first()).toBeVisible();
});

// Turned off, the spaces stay with their files and wait for the next sign-in, as they always did.
test('signing out with the spaces kept leaves them here', async ({ app, phone }) => {
  const space = await spaceWithInvite('Kept');
  await joinSpace(app, space.link, person('Ada'), phone);
  const ask = await askSignOut(app, phone);
  await ask.getByRole(phone ? 'switch' : 'checkbox').click();
  await ask.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(app.getByText(space.name, { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect.poll(() => app.evaluate(() => localStorage.getItem('scrawl.servers'))).toBe('[]');
  expect(await app.evaluate(() => JSON.parse(localStorage.getItem('scrawl.spaces')!).length)).toBe(1);
});
