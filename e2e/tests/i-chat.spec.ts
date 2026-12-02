import { type Page } from '@playwright/test';
import { expect, joinSpace, test, typeInto } from '../fixtures';
import { directMessage, invite, joinByLink, person, spaceWithInvite } from '../server';

// Two people who join and talk take longer than one device.
test.describe.configure({ timeout: 90_000 });

// Chat: the sidebar's on a computer; on a phone its tab, then the room from the list.
async function openChat(page: Page, phone: boolean) {
  if (!phone) return page.getByRole('button', { name: 'Chat', exact: true }).click();
  await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  await page.getByRole('button', { name: /general/ }).first().click();
}

// Enter sends on a computer; on a phone it is a new line, and Send sends.
async function send(page: Page, phone: boolean, room: string, text: string) {
  const box = page.getByRole('textbox', { name: `Message ${room}` });
  await typeInto(box, text);
  if (phone) await page.getByRole('button', { name: 'Send', exact: true }).click();
  else await page.keyboard.press('Enter');
}

test('a message in #general reaches the other person, and their answer comes back', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await openChat(app, phone);
  await openChat(second, phone);

  await send(app, phone, '#general', 'Lunch at noon?');
  await expect(second.getByText('Lunch at noon?', { exact: true })).toBeVisible({ timeout: 20_000 });
  await send(second, phone, '#general', 'Yes, see you there');
  await expect(app.getByText('Yes, see you there', { exact: true })).toBeVisible({ timeout: 20_000 });
});

test('a message is found by a word in it', async ({ app, phone }) => {
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await openChat(app, phone);
  await send(app, phone, '#general', 'The invoice for Atlas is ready');
  await expect(app.getByText('The invoice for Atlas is ready', { exact: true })).toBeVisible();
  // On a phone the search is on the list of conversations.
  if (phone) await app.getByRole('button', { name: /^(Back to )?Chat$/ }).first().click();
  // On a phone it is a row that opens the search, which takes the keyboard.
  if (phone) {
    await app.getByText('Search messages').first().click();
    await app.keyboard.type('atlas');
  } else await app.getByRole('textbox', { name: 'Search messages' }).fill('atlas');
  await app.keyboard.press('Enter');
  await expect(app.getByRole('mark', { name: /Atlas/i }).or(app.locator('mark', { hasText: /atlas/i })).first()).toBeVisible({ timeout: 15_000 });
});

test('a message’s menu copies it as it reads or as Markdown, and Copy copies what is selected', async ({ app, phone }) => {
  test.skip(phone, 'A phone selects no words in a message; its menu has Copy message.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await openChat(app, phone);
  // Bold as the box makes it: what is typed with ** is kept as it was typed.
  await app.getByRole('textbox', { name: 'Message #general' }).click();
  await app.keyboard.type('The ');
  await app.keyboard.press('Control+b');
  await app.keyboard.type('plan');
  await app.keyboard.press('Control+b');
  await app.keyboard.type(' is ready');
  await app.keyboard.press('Enter');
  // Sent, not still on its way (that row has no data-id): only then has it a menu.
  const message = app.locator('.ch-m[data-id]', { hasText: 'The plan is ready' }).last();
  await expect(message).toBeVisible({ timeout: 20_000 });
  // What the page put on the clipboard.
  await app.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const copied = () => app.evaluate(() => navigator.clipboard.readText());

  await message.locator('.bd').click({ button: 'right' });
  await expect(app.getByRole('menuitem', { name: 'Copy', exact: true })).toHaveCount(0);
  await app.getByRole('menuitem', { name: 'Copy message', exact: true }).click();
  await expect.poll(copied).toBe('The plan is ready');

  await message.locator('.bd').click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Copy message as Markdown' }).click();
  await expect.poll(copied).toBe('The **plan** is ready');

  await message.locator('.bd strong').dblclick();
  await message.locator('.bd strong').click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Copy', exact: true }).click();
  // A double click on Windows takes the space after the word too, as Ctrl+C would copy it.
  await expect.poll(copied).toMatch(/^plan ?$/);
});

test('@here and @everyone are offered in a room, and mention everyone as @room does', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await openChat(app, phone);
  await openChat(second, phone);

  const box = app.getByRole('textbox', { name: 'Message #general' });
  await typeInto(box, '@');
  const list = app.getByRole('listbox');
  for (const word of ['@room', '@here', '@everyone']) await expect(list.getByRole('option', { name: new RegExp(word) })).toBeVisible();
  await app.keyboard.type('he');
  await list.getByRole('option', { name: /@here/ }).click();
  await app.keyboard.type('lunch is here');
  if (phone) await app.getByRole('button', { name: 'Send', exact: true }).click();
  else await app.keyboard.press('Enter');
  await expect(second.locator('.msg-at.room', { hasText: '@here' })).toBeVisible({ timeout: 20_000 });
});

test('a conversation’s right click has Settings…, Add to favorites, what it tells, and mutes it for an hour', async ({ app, phone }) => {
  test.skip(phone, 'A phone holds the row: tried by hand.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await openChat(app, phone);

  const row = app.locator('.chat-row', { hasText: 'general' });
  await row.click({ button: 'right' });
  const menu = app.getByRole('menu').first();
  await expect(menu.getByText('Notify me about')).toBeVisible();
  for (const item of ['Settings…', 'Add to favorites', 'All messages', 'Mentions', 'Mute', 'More options']) await expect(menu.getByRole('menuitem', { name: item })).toBeVisible();
  // A public room tells of every message unless chosen otherwise; the general room is not left.
  await expect(menu.getByRole('menuitem', { name: 'All messages' })).toContainText('✓');
  await expect(menu.getByRole('menuitem', { name: 'Leave room' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'More options' }).hover();
  await app.getByRole('menuitem', { name: '1 hour' }).click();
  await expect(row.locator('.until')).toContainText('until');

  await row.click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Add to favorites' }).click();
  await expect(app.locator('.side .it.fav', { hasText: 'general' })).toBeVisible();

  await row.click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Settings…' }).click();
  const settings = app.getByRole('dialog');
  await expect(settings.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true');
  await expect(settings.getByText(/Muted until/)).toBeVisible();
  await settings.getByRole('button', { name: 'Unmute' }).click();
  await expect(settings.getByText(/Muted until/)).toHaveCount(0);
});

test('a conversation held on a phone has its menu, and More options goes back to it', async ({ app, phone }) => {
  test.skip(!phone, 'A computer right clicks the row.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  // A finger resting on the row, as Chromium sends a touch.
  const box = (await app.locator('.chp-c', { hasText: 'general' }).boundingBox())!;
  const cdp = await app.context().newCDPSession(app);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 40, y: box.y + box.height / 2 }] });
  await app.waitForTimeout(900);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  // The tap that ends a hold is kept from what is under the finger for a moment.
  await app.waitForTimeout(400);
  const sheet = app.getByRole('menu');
  await sheet.getByRole('menuitem', { name: 'More options' }).click();
  await expect(sheet.getByRole('menuitem', { name: '1 hour' })).toBeVisible();
  // Both: Back to the menu, and Cancel.
  await expect(app.getByRole('button', { name: 'Cancel', exact: true })).toBeVisible();
  await sheet.getByRole('menuitem', { name: 'Back', exact: true }).click();
  await expect(sheet.getByRole('menuitem', { name: 'Settings…' })).toBeVisible();
  await expect(sheet.getByRole('menuitem', { name: 'Back', exact: true })).toHaveCount(0);
  await app.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(sheet).toHaveCount(0);
});

// Chat's list with many spaces and people (design/chat.md 30). Ada is in Alpha and Beta; Ben only in Beta.
async function twoSpaces(app: Page, phone: boolean) {
  const alpha = await spaceWithInvite('Alpha');
  const beta = await spaceWithInvite('Beta');
  const ada = person('Ada');
  await joinSpace(app, alpha.link, ada, phone);
  const me = await joinByLink(await invite(beta.id), ada);
  const ben = await joinByLink(beta.link, person('Ben'));
  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  else await openChat(app, phone);
  return { alpha, beta, me, ben };
}

/** Chooses a space over the list: from the menu on a computer, from the Spaces sheet on a phone. */
async function chooseSpace(app: Page, phone: boolean, name: string) {
  await app.locator(phone ? '.chp-chips .spc' : '.chat-chips .spc').click();
  if (phone) await app.getByRole('dialog', { name: 'Spaces' }).getByRole('radio', { name: new RegExp(name) }).click();
  else await app.getByRole('menuitem', { name: new RegExp(name) }).click();
}

test('a space chosen over Chat’s list shows its rooms and people, and a dot tells of a message elsewhere', async ({ app, phone }) => {
  const { alpha, beta, me, ben } = await twoSpaces(app, phone);
  const list = app.locator(phone ? '.chp-list' : '.chat-list');
  // Both spaces' general rooms come, Beta's as Ada joins it on another device.
  await expect(list.getByRole('button', { name: /general/ })).toHaveCount(2, { timeout: 20_000 });

  await chooseSpace(app, phone, beta.name);
  await expect(list.getByRole('button', { name: /^Ben/ })).toBeVisible();
  if (phone) {
    await expect(list.getByRole('button', { name: /general/ })).toHaveCount(1);
    await expect(list.getByText('Say hello').first()).toBeVisible();
  } else {
    // On a computer Alpha's general is open: it stays, under its heading, until another opens.
    await expect(list.getByRole('button', { name: alpha.name, exact: true })).toBeVisible();
    await list.locator('.chat-group', { hasText: beta.name }).locator('.chat-row', { hasText: 'general' }).click();
    await expect(list.getByRole('button', { name: alpha.name, exact: true })).toHaveCount(0);
    await expect(list.getByRole('button', { name: /general/ })).toHaveCount(1);
  }

  await chooseSpace(app, phone, alpha.name);
  await expect(list.getByRole('button', { name: /^Ben/ })).toHaveCount(0);
  await expect(list.getByLabel('Unread in other spaces')).toHaveCount(0);
  // Ben is only in Beta: his message is outside Alpha, and the space's chip says so.
  await directMessage(ben.token, [me.id], 'Are you coming to the Beta review?');
  await expect(list.getByLabel('Unread in other spaces')).toBeVisible({ timeout: 20_000 });

  await chooseSpace(app, phone, 'All spaces');
  await expect(list.getByRole('button', { name: /general/ })).toHaveCount(2);
});

test('a folded heading keeps its unread conversations, stays folded, and Direct shows the latest ten', async ({ app, phone }) => {
  test.skip(phone, 'A phone’s list is one list, with no headings.');
  const { beta, me, ben } = await twoSpaces(app, phone);
  const list = app.locator('.chat-list');
  await expect(list.getByRole('button', { name: beta.name, exact: true })).toBeVisible({ timeout: 20_000 });

  // Beta folded: its general room goes, the heading stays.
  await list.getByRole('button', { name: beta.name, exact: true }).click();
  await expect(list.getByRole('button', { name: beta.name, exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(list.locator('.chat-row', { hasText: 'general' })).toHaveCount(1);
  // Direct folded: Ben's unread message stays in sight, Olive, not written to, goes.
  await list.getByRole('button', { name: 'Direct messages', exact: true }).click();
  await directMessage(ben.token, [me.id], 'Lunch?');
  await expect(list.locator('.chat-row.un', { hasText: 'Ben' })).toBeVisible({ timeout: 20_000 });
  await expect(list.locator('.chat-row', { hasText: 'Olive Owner' })).toHaveCount(0);
  // Folded on this device: so after a reload.
  // Chat's tab opens again with the page.
  await app.reload();
  await expect(app.locator('.chat-list').getByRole('button', { name: beta.name, exact: true })).toHaveAttribute('aria-expanded', 'false', { timeout: 20_000 });
  await app.locator('.chat-list').getByRole('button', { name: 'Direct messages', exact: true }).click();

  // Ada writes to eleven more people: ten show, the rest under All direct messages.
  for (let i = 0; i < 11; i++) {
    const other = await joinByLink(await invite(beta.id), person(`Pat${i}`));
    await directMessage(me.token, [other.id], `Hello ${i}`);
  }
  const more = app.locator('.chat-list .chat-row.more');
  await expect(more).toContainText('All direct messages', { timeout: 20_000 });
  // Ben's is the twelfth and unread: it stays, beside the latest ten.
  await expect(more).toContainText('1 more');
  await expect(app.locator('.chat-list .chat-row', { hasText: 'Olive Owner' })).toHaveCount(0);
  await more.click();
  await expect(more).toHaveCount(0);
  await expect(app.locator('.chat-list .chat-row', { hasText: 'Pat0' })).toBeVisible();
});
