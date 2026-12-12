import { expect, joinSpace, test } from '../fixtures';
import { directMessage, joinByLink, invite, PASSWORD, person, SERVER, spaceWithInvite } from '../server';

test.describe.configure({ timeout: 120_000 });

// Deleting one's own account on a server (design/mobile.md 2.8): on the server's page, once the
// account's email is typed; the server's spaces leave the device, the account can no longer sign
// in, and what it said in chat is gone for the others.
test('someone deletes their own account on a server, once its email is typed', async ({ app, phone }) => {
  const space = await spaceWithInvite('Leaving');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  // Ben is in the space too, and Ada wrote to him.
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  const adaKey = await (await fetch(`${SERVER}/api/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ada.email, password: PASSWORD, device: 'e2e' }) })).json();
  const dm = await directMessage(adaKey.token, [ben.id], 'something Ada said');

  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Settings' }).click();
  else await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await app.getByRole('button', { name: /^Spaces/ }).first().click();
  // The server's row: on a phone it says the account, on a computer how many of its spaces are here.
  await app.getByRole('button').filter({ hasText: new URL(SERVER).host }).filter({ hasText: phone ? ada.email : /spaces? here/ }).first().click();
  await app.getByRole('button', { name: phone ? 'Delete Account' : 'Delete account…' }).click({ timeout: 15_000 });

  const ask = app.getByRole('dialog', { name: phone ? 'Delete account' : `Delete your account on ${new URL(SERVER).host}?` });
  const go = ask.getByRole('button', { name: phone ? 'Delete' : 'Delete account', exact: true });
  await expect(ask.getByText(/every message you sent in its chat/)).toBeVisible();
  await expect(go).toBeDisabled();
  const field = ask.getByRole('textbox');
  await field.fill('someone@else.test');
  await expect(go).toBeDisabled();
  await field.fill(ada.email.toUpperCase());
  await expect(go).toBeEnabled();
  await go.click();
  await expect(ask).toBeHidden({ timeout: 15_000 });

  // The space is off this device, and the account no longer signs in.
  await expect(app.getByText(space.name, { exact: true })).toHaveCount(0, { timeout: 15_000 });
  const signIn = await fetch(`${SERVER}/api/v1/sessions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ada.email, password: PASSWORD, device: 'e2e' }) });
  expect(signIn.status).toBe(401);
  // What Ada wrote to Ben is gone, its place kept.
  const page = await (await fetch(`${SERVER}/api/v1/chat/${dm}/messages`, { headers: { authorization: `Bearer ${ben.token}` } })).json();
  expect(page.messages.map((each: { body: string; deleted: number | null }) => [each.body, each.deleted !== null])).toEqual([['', true]]);
});
