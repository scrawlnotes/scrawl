import { type Page } from '@playwright/test';
import { expect, joinSpace, phoneSettings, test, typeInto } from '../fixtures';
import { directMessage, inGeneral, invite, joinByLink, makeManager, person, roomsApp, SERVER, spaceWithInvite } from '../server';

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

test('a reaction tells who put it on: a box under the pointer, on a phone a sheet when held', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await openChat(app, phone);
  await openChat(second, phone);
  await send(app, phone, '#general', 'Lunch at noon?');
  const on = (page: Page) => page.locator('.ch-m[data-id]', { hasText: 'Lunch at noon?' });
  await expect(on(second)).toBeVisible({ timeout: 20_000 });

  if (phone) {
    await on(second).locator('.bd').click({ button: 'right' });
    await second.locator('.chp-rxbar').getByRole('button', { name: '👍' }).click();
  } else {
    await on(second).hover();
    await on(second).getByRole('button', { name: 'React', exact: true }).click();
    await on(second).getByRole('button', { name: '👍' }).first().click();
  }
  const chip = on(app).locator('.ch-rx button');
  await expect(chip).toHaveText('👍1', { timeout: 20_000 });

  if (!phone) {
    await chip.hover();
    await expect(app.getByRole('tooltip')).toHaveText(/^👍Ben/);
    await chip.click();
    await expect(app.getByRole('tooltip')).toHaveText(/^👍Ben.* and you$/);
    await app.mouse.move(0, 0);
    await expect(app.getByRole('tooltip')).toHaveCount(0);
    return;
  }
  // A tap puts yours on; a finger resting on it opens who did, which stays as the finger leaves.
  await chip.tap();
  await expect(chip).toHaveText('👍2');
  const box = (await chip.boundingBox())!;
  const touch = await app.context().newCDPSession(app);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
  const sheet = app.getByRole('dialog', { name: 'Reactions' });
  // Under the finger that opened it nothing can be selected: an iPhone would select the whole page.
  for (const each of [sheet, sheet.locator('..')]) await expect(each).toHaveCSS('user-select', 'none');
  await expect(sheet).toBeVisible();
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await app.waitForTimeout(400);
  await expect(sheet.locator('.nm')).toHaveText([/^Ben/, 'You']);
  await expect(chip).toHaveText('👍2');
});

test('a message missed while the connection was gone comes by itself, though asking for it fails at first', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  let gone = false;
  const open = new Set<{ close: () => Promise<void> }>();
  await second.routeWebSocket(/\/api\/v1\/live$/, (page) => {
    open.add(page);
    const server = page.connectToServer();
    page.onMessage((message) => server.send(message));
    server.onMessage((message) => gone || page.send(message));
  });
  let fails = 0;
  await second.route(/\/api\/v1\/chat\/changes/, (route) => (fails > 0 ? (fails--, route.abort()) : route.continue()));
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await openChat(app, phone);
  await openChat(second, phone);
  await send(app, phone, '#general', 'Before');
  await expect(second.getByText('Before', { exact: true })).toBeVisible({ timeout: 20_000 });

  gone = true;
  await send(app, phone, '#general', 'Missed meanwhile');
  await expect(app.locator('.ch-m[data-id]', { hasText: 'Missed meanwhile' })).toBeVisible();
  fails = 2;
  gone = false;
  for (const each of open) await each.close();
  await expect(second.getByText('Missed meanwhile', { exact: true })).toBeVisible({ timeout: 15_000 });
});

test('a notification opens its conversation from what the device keeps, before the server answers', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await openChat(app, phone);
  await openChat(second, phone);
  await send(app, phone, '#general', 'On its way');
  const message = second.locator('.ch-m[data-id]', { hasText: 'On its way' });
  await expect(message).toBeVisible({ timeout: 20_000 });
  const id = await message.getAttribute('data-id');
  const chat = await second.evaluate(async (id) => (await import('/src/chatStore.ts')).store.read().servers.flatMap((each) => Object.values(each.messages).flat()).find((each) => each.id === id)!.chat, id);
  // What this device keeps is written a moment after.
  await second.waitForTimeout(2000);

  // Scrawl closed, and a server that does not answer: the link is the one push-sw.js opens it with.
  await second.route(/\/api\/v1\/chat/, () => undefined);
  await second.goto(`/?chat=${encodeURIComponent(`scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(chat)}/${id}`)}`);
  await expect(second.getByText('On its way', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(second.getByRole('textbox', { name: 'Message #general' })).toBeVisible();
});

test('a conversation first opened after a message came to it shows those before it too', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Chat');
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  await inGeneral(ben.token, space.id, ['Written long before', 'And after that']);
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Cem'), phone);
  const came = await inGeneral(ben.token, space.id, ['Came just now']);
  for (const page of [app, second])
    await expect.poll(() => page.evaluate(async (chat) => (await import('/src/chatStore.ts')).store.read().servers[0]?.messages[chat]?.length, came.chat), { timeout: 20_000 }).toBe(1);

  await openChat(app, phone);
  await expect(app.getByText('Came just now', { exact: true })).toBeVisible();
  await expect(app.getByText('Written long before', { exact: true })).toBeVisible({ timeout: 15_000 });

  // The same from its notification, which opens it at the message. What the device keeps is written a moment after.
  await second.waitForTimeout(2000);
  await second.goto(`/?chat=${encodeURIComponent(`scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(came.chat)}/${came.id}`)}`);
  await expect(second.getByText('Came just now', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(second.getByText('Written long before', { exact: true })).toBeVisible({ timeout: 15_000 });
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
  } else await app.getByRole('textbox', { name: 'Find a person, room or message' }).fill('atlas');
  await app.keyboard.press('Enter');
  await expect(app.getByRole('mark', { name: /Atlas/i }).or(app.locator('mark', { hasText: /atlas/i })).first()).toBeVisible({ timeout: 15_000 });
});

test('Chat’s box finds someone never written to, and a room, by name', async ({ app, second, phone }) => {
  test.skip(phone, 'A phone finds them in New message.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  const ben = person('Ben');
  await joinSpace(second, await invite(space.id), ben, phone);
  await openChat(app, phone);
  const box = app.getByRole('textbox', { name: 'Find a person, room or message' });
  // The list learns of who joined by itself.
  await expect(async () => {
    await box.fill('be');
    await expect(app.getByRole('option', { name: /^B?\s*Ben/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await box.press('Enter');
  await expect(app.getByRole('textbox', { name: /^Message Ben/ })).toBeVisible();
  // The list is back, and a room is opened the same way.
  await expect(box).toHaveValue('');
  await box.fill('gen');
  await expect(app.getByRole('option', { name: /general/ })).toHaveAttribute('aria-selected', 'true');
  // The row under them looks in the messages; Esc goes back, then empties the box.
  await box.press('ArrowDown');
  await expect(app.getByRole('option', { name: 'Search messages for “gen”' })).toHaveAttribute('aria-selected', 'true');
  await box.press('Enter');
  await expect(app.getByText('No messages found for “gen”.')).toBeVisible();
  await box.press('Escape');
  await box.press('ArrowUp');
  await box.press('Enter');
  await expect(app.getByRole('textbox', { name: 'Message #general' })).toBeVisible();
});

test('on a computer a photo opened goes on to the chat’s others, Show in chat goes to its message, and Escape closes it wherever the keyboard is', async ({ app, phone }) => {
  test.skip(phone, 'A phone’s has its own, in m-phone.');
  const space = await spaceWithInvite('Album');
  await joinSpace(app, space.link, person('Ada'), phone);
  await openChat(app, phone);
  for (const name of ['one.png', 'two.png', 'three.png']) {
    const picking = app.waitForEvent('filechooser');
    await app.getByRole('button', { name: 'Add', exact: true }).last().click();
    await app.getByRole('menuitem', { name: 'Photos and files' }).click();
    await (await picking).setFiles({ name, mimeType: 'image/png', buffer: PNG });
    await app.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(app.locator('.ch-m[data-id]').getByRole('button', { name })).toBeVisible({ timeout: 20_000 });
  }
  const view = app.locator('.ch-view');
  const shown = view.locator('img');
  await app.getByRole('button', { name: 'two.png' }).click();
  await expect(view.getByText('2 of 3')).toBeVisible();
  // The keyboard on nothing, as back from another window.
  await app.evaluate(() => (document.activeElement as HTMLElement).blur());
  await app.keyboard.press('ArrowRight');
  await expect(shown).toHaveAttribute('alt', 'three.png');
  await expect(view.getByRole('button', { name: 'Next' })).toHaveCount(0);
  await app.keyboard.press('ArrowRight');
  await expect(shown).toHaveAttribute('alt', 'three.png');
  await view.getByRole('button', { name: 'Previous' }).click();
  await app.keyboard.press('ArrowLeft');
  await expect(shown).toHaveAttribute('alt', 'one.png');
  await app.evaluate(() => (document.activeElement as HTMLElement).blur());
  await app.keyboard.press('Escape');
  await expect(view).toHaveCount(0);
  await app.getByRole('button', { name: 'one.png' }).click();
  await view.getByRole('button', { name: 'Show in chat' }).click();
  await expect(view).toHaveCount(0);
  await expect(app.getByRole('button', { name: 'one.png' })).toBeInViewport();
});

test('a message’s menu copies it as it reads or as Markdown, and Copy copies what is selected', async ({ app, phone }) => {
  test.skip(phone, 'A phone selects no words in a message; its menu has Copy message.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await openChat(app, phone);
  // Bold as the box makes it: what is typed with ** is kept as it was typed.
  await app.getByRole('textbox', { name: 'Message #general' }).click();
  await app.keyboard.type('The ');
  await app.keyboard.press('ControlOrMeta+b');
  await app.keyboard.type('plan');
  await app.keyboard.press('ControlOrMeta+b');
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
  await expect(settings.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  // Under the name, the bell says what it tells; its choices open under it, Unmute with them.
  await settings.getByRole('button', { name: /Muted until/ }).click();
  await settings.getByRole('button', { name: 'Unmute' }).click();
  await expect(settings.getByText(/Muted until/)).toHaveCount(0);
  await expect(settings.getByRole('button', { name: 'All messages' })).toBeVisible();
});

// New room from Chat's list: a space's + on a computer, the list's Add on a phone.
async function newRoom(page: Page, phone: boolean, name: string, kind: 'public' | 'private' = 'public') {
  if (phone) {
    await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await page.getByRole('menuitem', { name: 'New room' }).click();
    const sheet = page.getByRole('dialog', { name: 'Create a room' });
    await sheet.getByRole('textbox', { name: 'Name' }).fill(name);
    await sheet.getByRole('button', { name: 'Next' }).click();
    if (kind === 'private') await sheet.getByRole('radio', { name: /Private/ }).click();
    await sheet.getByRole('button', { name: 'Create' }).click();
    // The space's owner could be added.
    await page.getByRole('button', { name: 'Skip' }).click();
    return expect(sheet).toHaveCount(0);
  }
  await page.getByRole('complementary').getByRole('button', { name: 'Chat', exact: true }).click();
  await page.locator('.gadd[aria-label="Add"]').first().click();
  await page.getByRole('menuitem', { name: 'New room…' }).click();
  const dialog = page.getByRole('dialog', { name: 'New room' });
  await dialog.locator('.ch-name input').fill(name);
  if (kind === 'private') await dialog.getByRole('radio', { name: /Private/ }).click();
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);
}

test('a private room’s people: everyone in the space is offered, over the window, and picked one after another', async ({ app, phone }) => {
  test.skip(phone, 'A phone picks them on a page of their own.');
  const space = await spaceWithInvite('Chat');
  const names = ['Ben', 'Cem', 'Deniz', 'Ekrem', 'Filiz', 'Gina', 'Halil', 'Irmak', 'Jonas', 'Kerem', 'Leyla', 'Zeynep'];
  for (const name of names) await joinByLink(await invite(space.id), person(name));
  await app.setViewportSize({ width: 1200, height: 700 });
  await joinSpace(app, space.link, person('Ada'), phone);
  await app.getByRole('button', { name: 'Chat', exact: true }).click();
  await app.locator('.gadd[aria-label="Add"]').first().click();
  await app.getByRole('menuitem', { name: 'New room…' }).click();
  const dialog = app.getByRole('dialog', { name: 'New room' });
  await dialog.locator('.ch-name input').fill('founders');
  await dialog.getByRole('radio', { name: /Private/ }).click();
  await dialog.getByRole('textbox', { name: 'Add people' }).click();
  const list = app.getByRole('listbox');
  // The owner is in the space too.
  await expect(list.getByRole('option')).toHaveCount(names.length + 1);
  await app.screenshot({ path: 'results/room-people.png' });
  // The whole list is on the screen, nothing of the window over it.
  const whole = await list.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const seen = (y: number) => el.contains(document.elementFromPoint(box.left + box.width / 2, y));
    return box.top >= 0 && box.bottom <= innerHeight && seen(box.top + 8) && seen(box.bottom - 8);
  });
  expect(whole).toBe(true);
  // The arrows bring the last one into sight; it is picked, and the list stays for the next.
  await app.keyboard.press('ArrowUp');
  await expect(list.getByRole('option', { name: 'Zeynep' })).toBeInViewport({ ratio: 0.9 });
  await app.keyboard.press('Enter');
  for (const name of ['Kerem', 'Ben', 'Halil', 'Gina']) await list.getByRole('option', { name }).click();
  await expect(dialog.locator('.ch-ppl .pc')).toHaveText(['Zeynep', 'Kerem', 'Ben', 'Halil', 'Gina'].map((name) => new RegExp(name)));
  // Only the one after the last picked is lit.
  await expect(list.locator('.r.hot')).toHaveText(/Irmak/);
  // Esc closes the list, not the window; a click in the field opens it again.
  await app.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await dialog.getByRole('textbox', { name: 'Add people' }).click();
  await expect(list).toBeVisible();
  await app.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toHaveCount(0);
});

test('a public room’s people are added as it is opened and after, and taken out by whoever opened it', async ({ app, phone }) => {
  const space = await spaceWithInvite('Rooms');
  await joinByLink(await invite(space.id), person('Ben'));
  await joinByLink(await invite(space.id), person('Cem'));
  await joinSpace(app, space.link, person('Ada'), phone);
  if (phone) {
    await newRoom(app, phone, 'mobile');
    await expect(app.locator('.chp-mid')).toContainText('1 person');
    await app.getByRole('button', { name: 'Info', exact: true }).click();
    await app.getByRole('button', { name: /^People/ }).click();
    await app.getByRole('button', { name: 'Add', exact: true }).click();
    const sheet = app.getByRole('dialog', { name: 'Add people' });
    for (const name of ['Ben', 'Cem']) await sheet.getByText(name, { exact: true }).click();
    await app.screenshot({ path: 'results/public-people-phone-add.png' });
    await sheet.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(sheet).toHaveCount(0);
  } else {
    await app.getByRole('button', { name: 'Chat', exact: true }).click();
    await app.locator('.gadd[aria-label="Add"]').first().click();
    await app.getByRole('menuitem', { name: 'New room…' }).click();
    const dialog = app.getByRole('dialog', { name: 'New room' });
    await dialog.locator('.ch-name input').fill('mobile');
    await expect(dialog.getByRole('radio', { name: /Public/ })).toBeChecked();
    await dialog.getByRole('textbox', { name: 'Add people' }).click();
    await app.getByRole('option', { name: 'Ben' }).click();
    await app.keyboard.press('Escape');
    await app.screenshot({ path: 'results/public-people-new.png' });
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(app.locator('.ch-head .ppl')).toHaveText('2');
    await app.locator('.ch-intro').getByRole('button', { name: 'Add people' }).click();
    const info = app.getByRole('dialog', { name: 'mobile' });
    await info.getByRole('button', { name: 'Add people' }).click();
    await info.getByRole('textbox', { name: 'Add people' }).click();
    await app.getByRole('option', { name: 'Cem' }).click();
    await app.keyboard.press('Escape');
    await info.getByRole('button', { name: 'Add', exact: true }).click();
  }
  const people = app.locator('.ch-person');
  await expect(people).toHaveCount(3);
  await app.screenshot({ path: `results/public-people${phone ? '-phone' : ''}.png` });

  const cem = people.filter({ hasText: 'Cem' });
  if (phone) {
    await cem.click();
    await app.getByRole('menuitem', { name: 'Remove from #mobile' }).click();
  } else {
    await cem.hover();
    await cem.getByRole('button', { name: 'Remove' }).click();
  }
  await expect(app.getByText('They can still find it, read it and join again.')).toBeVisible();
  await app.screenshot({ path: `results/public-people-remove${phone ? '-phone' : ''}.png` });
  await app.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(people).toHaveCount(2);
});

test('a room’s Info is cards: Rename room and Edit topic in a window, Settings deletes it after a box is ticked', async ({ app, phone }) => {
  test.skip(phone, 'A phone keeps its Info page: the next test.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await newRoom(app, phone, 'plans');
  await send(app, phone, '#plans', 'First draft is in');
  await app.locator('.ch-head .ch-set').click();
  const info = app.getByRole('dialog', { name: 'plans' });
  await expect(info.getByRole('tab', { name: 'About' })).toHaveAttribute('aria-selected', 'true');
  await expect(info.getByRole('button', { name: 'All messages' })).toBeVisible();

  await info.getByRole('button', { name: /^Room name/ }).click();
  const rename = app.getByRole('dialog', { name: 'Rename room' });
  await rename.getByRole('textbox').fill('plans-2');
  await rename.getByRole('button', { name: 'Save' }).click();
  await expect(rename).toHaveCount(0);
  await expect(app.getByRole('dialog', { name: 'plans-2' })).toBeVisible();

  await info.getByRole('button', { name: /^Topic/ }).click();
  const topic = app.getByRole('dialog', { name: 'Edit topic' });
  await topic.getByRole('textbox').fill('What we ship in Q1');
  await topic.getByRole('button', { name: 'Save' }).click();
  await expect(info.getByText('What we ship in Q1')).toBeVisible();
  await expect(info.getByText(/^Ada on .*, in Chat/)).toBeVisible();
  await expect(info.getByRole('button', { name: 'Export…' })).toBeVisible();
  await app.screenshot({ path: 'results/info-about.png' });

  await info.getByRole('tab', { name: 'Settings' }).click();
  for (const row of ['Change to a private room', 'Archive room for everyone']) await expect(info.getByRole('button', { name: row })).toBeVisible();
  await info.getByRole('button', { name: 'Delete this room' }).click();
  const ask = app.getByRole('dialog', { name: 'Delete #plans-2?' });
  await expect(ask.getByRole('button', { name: 'Delete room' })).toBeDisabled();
  await ask.getByText('Yes, delete #plans-2 and everything in it').click();
  await app.screenshot({ path: 'results/info-delete.png' });
  await ask.getByRole('button', { name: 'Delete room' }).click();
  await expect(app.getByRole('dialog')).toHaveCount(0);
  await expect(app.getByText('#plans-2 was deleted.')).toBeVisible();
  await expect(app.locator('.chat-row', { hasText: 'plans-2' })).toHaveCount(0);
});

test('a webhook is added in a room’s Settings, its address writes in the room under its name, and stops as it is removed', async ({ app, second, phone }) => {
  // Taken once a phone's sheet or page is in its place.
  const shot = async (name: string) => {
    if (phone) await app.waitForTimeout(600);
    await app.screenshot({ path: `results/webhooks-${name}${phone ? '-phone' : ''}.png` });
  };
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await newRoom(app, phone, 'builds');
  if (phone) {
    await app.getByRole('button', { name: 'Info', exact: true }).click();
    await app.getByRole('button', { name: /^Webhooks/ }).click();
  } else {
    await app.locator('.ch-head .ch-set').click();
    await app.getByRole('dialog', { name: 'builds' }).getByRole('tab', { name: 'Settings' }).click();
  }
  await expect(app.getByText('Lets another app write in this room')).toBeVisible();
  await shot('empty');
  await app.getByRole('button', { name: 'Add webhook…' }).click();
  const add = app.getByRole('dialog', { name: phone ? 'Add webhook' : 'Add a webhook to #builds' });
  await expect(add.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await add.getByRole('textbox', { name: 'Webhook name' }).fill('Test app');
  await shot('add');
  await add.getByRole('button', { name: 'Add', exact: true }).click();

  // The address is shown this once, and is the only place its key is.
  const address = app.getByRole('dialog', { name: 'Test app’s address' });
  const url = phone ? (await address.locator('.wh-addr').first().textContent())! : await address.getByRole('textbox').inputValue();
  expect(url).toMatch(new RegExp(`^${SERVER}/hook/[\\w-]{43}$`));
  await shot('address');
  await address.getByRole('button', { name: 'Done' }).click();
  await expect(address).toHaveCount(0);
  const row = app.locator('.wh-r', { hasText: 'Test app' });
  await expect(row).toContainText('No messages yet');

  const write = (text: string) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  const sent = await write('**Tests passed** · 214 passed, @Ada');
  expect([sent.status, await sent.text()]).toEqual([200, 'ok']);
  await expect(row).toContainText('Last message today at', { timeout: 20_000 });
  if (!phone) await row.hover();
  await shot('list');

  if (phone) {
    await row.click();
    await app.getByRole('menuitem', { name: 'Remove webhook' }).click();
  } else {
    await row.getByRole('button', { name: 'Remove Test app' }).click();
  }
  await expect(app.getByText('Its address stops working at once. What it wrote stays in #builds.')).toBeVisible();
  await shot('remove');
  await app.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(row).toHaveCount(0);
  expect((await write('Too late')).status).toBe(404);

  // What it wrote stays, under its name, and is not Ada's to edit though Ada added it.
  if (phone) for (let i = 0; i < 2; i++) await app.locator('.mb-back').last().click();
  else await app.getByRole('dialog', { name: 'builds' }).getByRole('button', { name: 'Close' }).click();
  const message = app.locator('.ch-m[data-id]', { hasText: 'Tests passed' });
  await expect(message.locator('.hd b')).toHaveText('Test app · Webhook');
  await shot('room');
  await message.locator('.bd').click({ button: 'right' });
  await expect(app.getByText('Copy message', { exact: true })).toBeVisible();
  await expect(app.getByText('Edit', { exact: true })).toHaveCount(0);
  await app.keyboard.press('Escape');

  // In #general the webhooks are its space's managers', whom Ada is not one of.
  if (phone) return;
  const general = app.getByRole('dialog', { name: 'general' });
  const openGeneral = async () => {
    await app.locator('.chat-row', { hasText: 'general' }).first().click();
    await app.locator('.ch-head .ch-set').click();
    await expect(general.getByRole('tab', { name: 'About' })).toBeVisible();
  };
  await openGeneral();
  await expect(general.getByRole('tab', { name: 'Settings' })).toHaveCount(0);
  await makeManager(space.id, 'Ada');
  await app.reload();
  await openGeneral();
  await general.getByRole('tab', { name: 'Settings' }).click();
  await expect(general.getByRole('button', { name: 'Add webhook…' })).toBeVisible();
  await expect(general.getByRole('button', { name: 'Delete this room' })).toHaveCount(0);
  await shot('general');
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==', 'base64');
const LOGO = `data:image/png;base64,${PNG.toString('base64')}`;

/** A space's page in Settings › Spaces. */
async function openSpacePage(page: Page, phone: boolean, name: string) {
  if (phone) await phoneSettings(page);
  else await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
  await page.getByRole('button', { name: /^Spaces/ }).first().click();
  // On a computer the space is in the sidebar under the window too.
  await (phone ? page : page.getByRole('dialog', { name: 'Settings' })).getByRole('button', { name: new RegExp(`^${name}`) }).filter({ visible: true }).first().click();
}

test('an app let into a space on the server’s page posts in its rooms with its logo, in a private one once added, and stops as it is removed', async ({ app, phone }) => {
  const shot = async (name: string, page = app) => {
    if (phone) await page.waitForTimeout(600);
    await page.screenshot({ path: `results/connections-${name}${phone ? '-phone' : ''}.png` });
  };
  const space = await spaceWithInvite('Sales');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await makeManager(space.id, 'Ada');
  await newRoom(app, phone, 'numbers');

  // The app sends Ada to the server's page: she signs in and chooses the space.
  const reports = await roomsApp('Reports', LOGO);
  // A tab of its own, which is the server's page and not the app.
  const tab = await app.context().newPage();
  await tab.goto(reports.page);
  await expect(tab.getByRole('heading', { name: 'Add Reports to your rooms?' })).toBeVisible();
  await shot('sign-in', tab);
  await tab.getByLabel('Email').fill(ada.email);
  await tab.getByLabel('Password').fill(ada.password);
  await tab.getByRole('button', { name: 'Continue' }).click();
  await expect(tab.getByRole('heading', { name: 'Which spaces can Reports post in?' })).toBeVisible();
  await expect(tab.getByRole('checkbox', { name: space.name })).toBeChecked();
  await shot('spaces', tab);
  await tab.route(`${reports.back}*`, (route) => route.fulfill({ contentType: 'text/html', body: 'Back in Reports' }));
  await tab.getByRole('button', { name: 'Add Reports' }).click();
  await expect(tab.getByText('Back in Reports')).toBeVisible();
  const connected = await reports.connect(tab.url());
  await tab.close();

  const numbers = (await connected.rooms()).find((each) => each.name === 'numbers')!;
  const head = '| Item | Warehouse | In stock | Reorder at | Missing | Supplier | Last order |\n| --- | --- | ---: | ---: | ---: | --- | --- |\n';
  const rows = Array.from({ length: 10 }, (_, i) => `| Cordless drill ${i + 12}V | Ankara | ${i + 3} | 40 | ${37 - i} | Acme Tools | Dec ${i + 10} |`).join('\n');
  expect(await connected.post(numbers.id, `**Items below reorder level**\n\n${head}${rows}\n\n32 more rows are in the file.`, { name: 'chart.png', type: 'image/png', bytes: PNG, width: 2, height: 2 })).toBe(200);
  const message = app.locator('.ch-m[data-id]', { hasText: 'Items below reorder level' });
  await expect(message.locator('.hd b')).toHaveText('Reports · App');
  await expect(message.locator('.ch-face img')).toBeVisible();
  await expect(message.locator('table tbody tr')).toHaveCount(10);
  // On a phone the table is wider than the message, and scrolls in itself.
  const box = await message.locator('.msg-tb').evaluate((each) => ({ scrolls: each.scrollWidth > each.clientWidth, page: document.documentElement.scrollWidth > window.innerWidth }));
  expect(box).toEqual({ scrolls: !!phone, page: false });
  await shot('room');
  if (phone) await app.locator('.mb-back').last().click();

  // A private room is not there for it until Ada adds it in the room's Info.
  await newRoom(app, phone, 'founders', 'private');
  expect((await connected.rooms()).map((each) => each.name).sort()).toEqual(['general', 'numbers']);
  if (phone) {
    await app.getByRole('button', { name: 'Info', exact: true }).click();
    await app.getByRole('button', { name: /^Connections/ }).click();
  } else {
    await app.locator('.ch-head .ch-set').click();
    await app.getByRole('dialog', { name: 'founders' }).getByRole('tab', { name: 'Settings' }).click();
  }
  const row = app.locator('.wh-r', { hasText: 'Reports' });
  await expect(row).toContainText('Not in this room');
  await shot('private');
  await row.getByRole('button', { name: 'Add Reports' }).click();
  await expect(row).toContainText('Added by Ada today');
  await shot('private-added');
  const founders = (await connected.rooms()).find((each) => each.name === 'founders')!;
  expect(await connected.post(founders.id, 'Only for us')).toBe(200);
  await row.getByRole('button', { name: 'Remove Reports' }).click();
  await expect(row).toContainText('Not in this room');
  expect(await connected.post(founders.id, 'Too late')).toBe(404);

  // On the space's page, under its people: who added it, when it last wrote, and Remove.
  if (phone) for (let i = 0; i < 3; i++) await app.locator('.mb-back').last().click();
  else await app.getByRole('dialog', { name: 'founders' }).getByRole('button', { name: 'Close' }).click();
  await openSpacePage(app, phone, space.name);
  const listed = app.locator('.cn-list .st-li, .cn-list .mb-row');
  await expect(listed).toContainText('Last message today at');
  await listed.scrollIntoViewIfNeeded();
  await shot('space');
  if (phone) await listed.click();
  else await listed.getByRole('button', { name: 'More' }).click();
  await shot('space-menu');
  await app.getByRole('menuitem', { name: `Remove from ${space.name}` }).click();
  await expect(app.getByText('It can no longer post in any room of this space. What it wrote stays.')).toBeVisible();
  await shot('remove');
  await app.getByRole('button', { name: 'Remove', exact: true }).last().click();
  await expect(listed).toHaveCount(0);
  expect(await connected.post(numbers.id, 'Too late')).toBe(401);
});

test('on a phone a room’s Info page has Delete room, asked in a sheet', async ({ app, phone }) => {
  test.skip(!phone, 'A computer deletes it from Info’s Settings: the test before.');
  const space = await spaceWithInvite('Chat');
  await joinSpace(app, space.link, person('Ada'), phone);
  await newRoom(app, phone, 'plans');
  await app.getByRole('button', { name: 'Info', exact: true }).click();
  await app.getByRole('button', { name: 'Delete room' }).click();
  await expect(app.getByText('Its messages and files are deleted for everyone in it, for good.')).toBeVisible();
  await app.screenshot({ path: 'results/info-phone-delete.png' });
  await app.getByRole('button', { name: 'Delete room' }).last().click();
  await expect(app.locator('.chp-c', { hasText: 'plans' })).toHaveCount(0);
  await expect(app.locator('.chp-c', { hasText: 'general' })).toBeVisible();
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

test('two general rooms are told apart by their spaces, in the list, over the conversation and in the box', async ({ app, phone }) => {
  const { alpha, beta } = await twoSpaces(app, phone);
  const list = app.locator(phone ? '.chp-list' : '.chat-list');
  await expect(list.getByRole('button', { name: /general/ })).toHaveCount(2, { timeout: 20_000 });
  for (const space of [alpha, beta]) {
    if (phone) await list.getByRole('button', { name: `general · ${space.name}` }).click();
    else await list.locator('.chat-group', { hasText: space.name }).locator('.chat-row', { hasText: 'general' }).click();
    await expect(app.locator(phone ? '.chp-mid' : '.ch-head')).toContainText(space.name);
    await expect(app.getByRole('textbox', { name: `Message #general in ${space.name}` })).toBeVisible();
    if (phone) await app.getByRole('button', { name: 'Back to Chat' }).click();
  }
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

test('a public room opened by someone else shows faint with a dot, is said in #general, read, and joined', async ({ app, phone }) => {
  const space = await spaceWithInvite('Rooms');
  await joinSpace(app, space.link, person('Ada'), phone);
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  const post = async (path: string, body: object) => {
    const response = await fetch(`${SERVER}/api/v1/chat/${path}`, { method: 'POST', headers: { Authorization: `Bearer ${ben.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(response.status).toBe(200);
    return (await response.json()) as { id: string };
  };
  await openChat(app, phone);
  // On a phone a row held is drawn once more over the page, not as a button.
  const row = (name: string) => app.locator(phone ? 'button.chp-c' : '.chat-row', { hasText: name });
  const toList = () => (phone ? app.getByRole('button', { name: /^(Back to )?Chat$/ }).first().click() : Promise.resolve());
  const dot = (name: string) => row(name).getByRole('img', { name: 'New room' });

  // Opened while Ada looks at #general: said there with its topic, and nothing is unread.
  const mobile = await post('rooms', { space: space.id, name: 'mobile', kind: 'public', topic: 'Phone builds' });
  await post(`${mobile.id}/messages`, { id: `m-${mobile.id}`, body: 'The first build is up' });
  const hiring = await post('rooms', { space: space.id, name: 'hiring', kind: 'public' });
  await post(`${hiring.id}/messages`, { id: `m-${hiring.id}`, body: 'Two people this week' });
  await post('rooms', { space: space.id, name: 'founders', kind: 'private' });
  const said = (name: string) => app.locator('.ch-opened', { hasText: `#${name}` });
  await expect(said('mobile')).toContainText('Ben opened #mobile', { timeout: 20_000 });
  await expect(said('mobile')).toContainText('Phone builds');
  await expect(said('hiring')).toBeVisible();
  await expect(said('founders')).toHaveCount(0);
  await toList();
  await expect(row('mobile')).toHaveClass(/away/);
  await expect(dot('mobile')).toBeVisible();
  await expect(row('founders')).toHaveCount(0);
  await expect(app.locator('.chat-row .n, .chp-c .rt em')).toHaveCount(0);

  // One read after the other, without being in either; the dot goes, the row stays faint.
  await row('mobile').click();
  await expect(app.getByText('The first build is up', { exact: true })).toBeVisible();
  await expect(app.locator('.ch-joinbar')).toContainText('You are reading #mobile.');
  await toList();
  await row('hiring').click();
  await expect(app.getByText('Two people this week', { exact: true })).toBeVisible();
  // What happens elsewhere meanwhile does not empty it.
  await post('rooms', { space: space.id, name: 'events', kind: 'public' });
  if (!phone) await expect(row('events')).toBeVisible({ timeout: 20_000 });
  await expect(app.getByText('Two people this week', { exact: true })).toBeVisible();
  await toList();
  await expect(dot('events')).toBeVisible({ timeout: 20_000 });
  await expect(dot('mobile')).toHaveCount(0);
  await expect(row('mobile')).toHaveClass(/away/);
  if (phone) await expect(app.getByText('Rooms you can join', { exact: true })).toBeVisible();

  // Unread has none of them.
  await app.getByRole('tab', { name: 'Unread' }).click();
  await expect(row('mobile')).toHaveCount(0);
  await app.getByRole('tab', { name: 'All', exact: true }).click();

  // Joined from the line in #general, without leaving it; the line stays, its Join goes.
  await row('general').click();
  await said('mobile').getByRole('button', { name: 'Join #mobile' }).click();
  await expect(said('mobile').getByRole('button', { name: 'Join #mobile' })).toHaveCount(0);
  await expect(said('mobile')).toBeVisible();
  // And from the room, opened by its name in the line.
  await said('hiring').getByRole('button', { name: '#hiring', exact: true }).click();
  await app.locator('.ch-joinbar').getByRole('button', { name: 'Join', exact: true }).click();
  await expect(app.getByRole('textbox', { name: 'Message #hiring' })).toBeVisible();
  // On a phone the room came over #general, which its back goes to.
  if (phone) await app.getByRole('button', { name: 'Back to general' }).click();
  await toList();
  await expect(row('mobile')).not.toHaveClass(/away/);
  await expect(row('hiring')).not.toHaveClass(/away/);
  // What was written before is not unread.
  await expect(app.locator('.chat-row .n, .chp-c .rt em')).toHaveCount(0);

  // A room left is faint again, and not new.
  await row('mobile').click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Leave room' }).click();
  await expect(row('mobile')).toHaveClass(/away/, { timeout: 20_000 });
  await expect(dot('mobile')).toHaveCount(0);
});

test('a folded heading keeps a new room in sight, and hides it once looked at', async ({ app, phone }) => {
  test.skip(phone, 'A phone’s list has no headings to fold.');
  const space = await spaceWithInvite('Rooms');
  await joinSpace(app, space.link, person('Ada'));
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  await openChat(app, phone);
  const response = await fetch(`${SERVER}/api/v1/chat/rooms`, { method: 'POST', headers: { Authorization: `Bearer ${ben.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ space: space.id, name: 'mobile', kind: 'public' }) });
  expect(response.status).toBe(200);
  const row = (name: string) => app.locator('.chat-row', { hasText: name });
  await expect(row('mobile')).toBeVisible({ timeout: 20_000 });
  await app.locator('.chat-grp .gname', { hasText: space.name }).click();
  await expect(row('mobile')).toBeVisible();
  await row('mobile').click();
  await row('general').or(app.locator('.chat-grp .gname', { hasText: space.name })).first().click();
  await row('general').click();
  await app.locator('.chat-grp .gname', { hasText: space.name }).click();
  await expect(row('mobile')).toHaveCount(0);
  await expect(row('general')).toBeVisible();
});
