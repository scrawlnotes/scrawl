import { type Page } from '@playwright/test';
import { expect, joinSpace, test, typeInto } from '../fixtures';
import { directMessage, inGeneral, invite, joinByLink, makeAdmin, person, SERVER, spaceWithInvite } from '../server';

// Report and Block (design/chat.md 37): what someone blocked writes stays closed in a room and does
// not come in a direct message; a message reported is on the server's page for who runs it.
test.describe.configure({ timeout: 120_000 });
test.use({ actionTimeout: 10_000 });

async function openChat(page: Page, phone: boolean, room: RegExp) {
  if (phone) {
    await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
    await page.locator('.chp-c', { hasText: room }).click();
  } else {
    await page.getByRole('button', { name: 'Chat', exact: true }).click();
    await page.locator('.chat-list .chat-row', { hasText: room }).click();
  }
}

const notificationTapped = (page: Page, href: string) =>
  page.evaluate((href) => new BroadcastChannel('scrawl-clicks').postMessage({ type: 'open-chat', href, id: `${Math.random()}` }), href);

test('a message is reported with Block, what Ben writes then is closed in the room and kept from the direct message, and an admin deletes the message', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Report');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await makeAdmin(ada.email);
  await joinSpace(second, await invite(space.id), person('Cem'), phone);
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  await inGeneral(ben.token, space.id, ['You are useless']);

  await openChat(second, phone, /general/);
  const row = (text: string) => second.locator('.ch-m[data-id]', { hasText: text });
  await row('You are useless').locator('.bd').click({ button: 'right' });
  const report = second.getByRole('menuitem', { name: 'Report…' }).or(second.getByRole('button', { name: 'Report…' }));
  await report.click();
  const dialog = second.getByRole('dialog', { name: 'Report this message' });
  await expect(dialog).toContainText('with a copy of this message. Ben is not told.');
  await dialog.getByRole('radio', { name: 'Harassment or bullying' }).check();
  await dialog.getByRole('textbox', { name: 'Add a note (optional)' }).fill('Not the first time');
  await dialog.getByRole(phone ? 'switch' : 'checkbox', { name: 'Block Ben too' }).click();
  await dialog.getByRole('button', { name: phone ? 'Send' : 'Send report' }).click();
  await expect(second.getByText('Report sent, Ben blocked')).toBeVisible();

  // In the room: one line for a run of them, opened with Show.
  await inGeneral(ben.token, space.id, ['Again', 'And again']);
  await expect(second.getByText('3 messages from Ben, whom you blocked')).toBeVisible({ timeout: 20_000 });
  await expect(row('And again')).toHaveCount(0);
  await second.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(row('And again')).toBeVisible();

  // Who runs the server: the notification opens its page, with the report.
  await notificationTapped(app, `scrawl:server/${encodeURIComponent(SERVER)}`);
  const card = app.locator('.rb-rep', { hasText: 'You are useless' }).filter({ hasText: 'Not the first time' }).filter({ hasText: space.name });
  await expect(card).toContainText('Harassment or bullying · reported by Cem');
  await card.getByRole('button', { name: 'Delete message' }).click();
  await expect(card).toContainText('Message deleted');
  await expect(row('You are useless')).toHaveCount(0);
  await card.getByRole('button', { name: 'Close report' }).click();
  await expect(card).toHaveCount(0);
});

test('a direct message with someone blocked says so, takes no message and has Unblock; Info and the server’s page have it too', async ({ app, phone }) => {
  const space = await spaceWithInvite('Block');
  await joinSpace(app, space.link, person('Ada'), phone);
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  const members = (await (await fetch(`${SERVER}/api/v1/spaces/${space.id}/members`, { headers: { authorization: `Bearer ${ben.token}` } })).json()) as { id: string; name: string }[];
  const ada = members.find((each) => each.name === 'Ada')!.id;
  await directMessage(ben.token, [ada], 'Hello Ada');
  await openChat(app, phone, /Ben/);
  await expect(app.getByText('Hello Ada', { exact: true }).last()).toBeVisible({ timeout: 20_000 });

  await app.getByRole('button', { name: phone ? 'Info' : 'Settings', exact: true }).last().click();
  await app.getByRole('button', { name: /^Block Ben/ }).click();
  const ask = app.getByRole(phone ? 'alertdialog' : 'dialog', { name: 'Block Ben?' });
  await expect(ask).toContainText('They are not told.');
  await ask.getByRole('button', { name: 'Block', exact: true }).click();
  if (phone) await app.getByRole('button', { name: 'Back' }).last().click();
  else await app.keyboard.press('Escape');
  await expect(app.getByText('You blocked Ben. What they write here does not reach you.')).toBeVisible();
  await expect(app.getByRole('textbox', { name: /^Message/ })).toHaveCount(0);
  await directMessage(ben.token, [ada], 'Answer me');

  await notificationTapped(app, `scrawl:server/${encodeURIComponent(SERVER)}`);
  await expect(app.getByText('People you blocked')).toBeVisible();
  await app.getByRole('button', { name: 'Unblock' }).last().click();
  await expect(app.getByText('People you blocked')).toHaveCount(0);
  if (phone) await app.getByRole('button', { name: 'Back' }).last().click();
  else await app.keyboard.press('Escape');
  await expect(app.getByRole('textbox', { name: /^Message/ })).toBeVisible();
  // Kept from Ada for good.
  await directMessage(ben.token, [ada], 'Are we good?');
  await expect(app.getByText('Are we good?', { exact: true }).last()).toBeVisible({ timeout: 20_000 });
  await expect(app.getByText('Answer me', { exact: true })).toHaveCount(0);
});

test('a message with a word not allowed is not sent, says which, and goes back in the box', async ({ app, phone }) => {
  test.skip(phone, 'The words are the whole server’s: one run sets them.');
  const space = await spaceWithInvite('Words');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await makeAdmin(ada.email);
  await notificationTapped(app, `scrawl:server/${encodeURIComponent(SERVER)}`);
  await app.getByRole('button', { name: 'Edit…', exact: true }).click();
  const dialog = app.getByRole('dialog', { name: 'Words not allowed' });
  await dialog.getByRole('textbox').fill('zorblat, quuxly');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(app.getByText('2 words')).toBeVisible();
  await app.keyboard.press('Escape');

  await openChat(app, phone, /general/);
  const box = app.getByRole('textbox', { name: 'Message #general' });
  await typeInto(box, 'You Zorblat');
  await app.keyboard.press('Enter');
  const refused = app.locator('.ch-fail');
  await expect(refused).toContainText('“zorblat” is not allowed on this server');
  await refused.getByRole('button', { name: 'Edit' }).click();
  await expect(refused).toHaveCount(0);
  await expect(box).toContainText('You Zorblat');
});
