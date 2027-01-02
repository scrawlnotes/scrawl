import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Page } from '@playwright/test';
import { browse, expect, joinSpace, test, typeInto } from '../fixtures';
import { directMessage, invite, joinByLink, person, SERVER, spaceWithInvite } from '../server';

// Calls (design/calls.md 11): a direct message's video call, rung, answered, seen and heard on both
// sides, its chat, and its message once over; a room's call and a group's, of three. Chromium's own
// camera and microphone stand in for real ones. Only where the test server has LiveKit: CI puts the
// image's program on the runner; on a computer without it, the image itself is the server (E2E_SERVER_STARTED).

/**
 * What the microphone hears: a tone that rises and falls, loud half of each second. Chromium's own
 * beep is too short for LiveKit to take anyone as speaking, and a steady tone is taken for noise.
 */
function voice(): string {
  const rate = 48_000;
  const samples = rate * 4;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  let phase = 0;
  for (let i = 0; i < samples; i++) {
    const s = i / rate;
    phase += (2 * Math.PI * (300 + 250 * Math.sin(2 * Math.PI * 1.3 * s))) / rate;
    const loud = s % 1 < 0.6 ? 0.6 : 0.02;
    wav.writeInt16LE(Math.round(Math.sin(phase) * loud * 32_767), 44 + i * 2);
  }
  // One a worker: they write it at once.
  const path = join(tmpdir(), `scrawl-e2e-voice-${process.pid}.wav`);
  writeFileSync(path, wav);
  return path;
}

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', `--use-file-for-fake-audio-capture=${voice()}`] } });
test.describe.configure({ timeout: 120_000 });

/** Ada and Ben, each on a device of their own, with a direct message between them: its id; Ben's key, for what the server says to him. */
async function twoPeople(app: Page, second: Page, phone = false) {
  const space = await spaceWithInvite('Calls');
  const ada = person('Ada');
  const ben = person('Ben');
  await joinSpace(app, space.link, ada, phone);
  await joinSpace(second, await invite(space.id), ben, phone);
  // Their keys, from a space of their own, to open the direct message as one of them would.
  const other = await spaceWithInvite('Keys');
  const adaKey = await joinByLink(await invite(other.id), ada);
  const benKey = await joinByLink(await invite(other.id), ben);
  return { dm: await directMessage(benKey.token, [adaKey.id], 'Got a minute?'), ben: benKey.token };
}

/** Chat, at the direct message with someone: on a phone its tab, then the conversation from the list. */
async function openDirect(page: Page, name: string, phone = false) {
  if (phone) {
    await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
    return page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
  }
  await page.getByRole('button', { name: 'Chat', exact: true }).first().click();
  await page.locator('.chat-list .chat-row', { hasText: name }).first().click();
}

/** The other's picture in a call of two plays: its frames have a size. */
const otherPlays = (page: Page) => page.locator('.vc-one > .vc-tile:not(.pip) video').evaluate((video: HTMLVideoElement) => video.videoWidth);

test('a video call in a direct message rings, is answered, carries both pictures and the sound, its chat, and leaves its message', async ({ app, second, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s call is the tests at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second);
  await openDirect(app, 'Ben');
  await openDirect(second, 'Ada');

  await app.getByRole('button', { name: 'Start a video call' }).click();
  // Ada's tab: Calling… until Ben answers.
  await expect(app.locator('.vc-ringing')).toContainText('Calling…', { timeout: 20_000 });
  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming video call', { timeout: 20_000 });
  await ring.getByRole('button', { name: 'Accept with video' }).click();
  await expect(ring).toHaveCount(0);

  // Each sees the other's camera and hears them.
  await expect.poll(() => otherPlays(app), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => otherPlays(second), { timeout: 30_000 }).toBeGreaterThan(0);
  const hears = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('body > audio')].some((audio) => audio.srcObject !== null));
  await expect.poll(() => hears(app), { timeout: 20_000 }).toBe(true);
  await expect.poll(() => hears(second), { timeout: 20_000 }).toBe(true);
  // The call's tab is named after the other.
  await expect(app.locator('.tab.vc-tab')).toContainText('Call · Ben');

  // Ben writes in the call's chat; Ada's Chat button counts it, and her chat shows it.
  await second.locator('.vc-bar').getByRole('button', { name: 'Chat', exact: true }).click();
  await typeInto(second.locator('.vc-side').getByRole('textbox').first(), 'Can you see my screen?');
  await second.keyboard.press('Enter');
  await expect(app.locator('.vc-bar .vc-b em')).toHaveText('1', { timeout: 20_000 });
  await app.locator('.vc-bar').getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(app.locator('.vc-side').getByText('Can you see my screen?')).toBeVisible();

  // Mute shows as Unmute, struck through on the other side.
  await app.locator('.vc-bar').getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(app.locator('.vc-bar').getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
  await expect(second.locator('.vc-one > .vc-tile:not(.pip) .vc-nm .icon')).toBeVisible({ timeout: 20_000 });

  // A call of two ends as one leaves: both tabs close, and its message says how long it lasted.
  await app.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await expect(app.locator('.tab.vc-tab')).toHaveCount(0);
  await expect(second.locator('.tab.vc-tab')).toHaveCount(0, { timeout: 20_000 });
  await openDirect(app, 'Ben');
  await expect(app.locator('.vc-cm.ended')).toContainText(/Call · \d+ (sec|min)/, { timeout: 20_000 });
  await openDirect(second, 'Ada');
  await expect(second.locator('.vc-cm.ended')).toBeVisible({ timeout: 20_000 });
  // The call is over, so the start page's Recent does not offer it.
  expect(await app.evaluate(() => localStorage.getItem('scrawl.recent') ?? '')).not.toContain('view:call');
});

test('a call that can’t reach the server’s calls tells an Admin the ports may be closed, with Help; anyone else to try again', async ({ app, second, phone }) => {
  test.skip(phone, 'A computer’s; a phone says the same.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second);
  // Ada an Admin, as the app last heard it from the server.
  await app.evaluate(() => localStorage.setItem('scrawl.servers', JSON.stringify((JSON.parse(localStorage.getItem('scrawl.servers') ?? '[]') as object[]).map((each) => ({ ...each, role: 'admin' })))));
  // A call's way to LiveKit shut, as closed ports shut it.
  for (const page of [app, second]) await page.routeWebSocket(/\/api\/v1\/calls\/rtc/, (socket) => socket.close());
  await openDirect(app, 'Ben');
  await openDirect(second, 'Ada');

  await app.getByRole('button', { name: 'Start a voice call' }).click();
  await expect(app.locator('.vc-say')).toContainText('Can’t connect the call. The server may need ports 7881 and 7882 open.', { timeout: 30_000 });
  // Help, at its Calls, while it is said (10 seconds): the ports and how to open them.
  await app.locator('.vc-say').getByRole('button', { name: 'How to open them' }).click();
  await expect(app.locator('.tab.vc-tab')).toHaveCount(0);
  await expect(app.getByText('The sound and pictures of every call')).toBeVisible();

  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming call', { timeout: 20_000 });
  await ring.getByRole('button', { name: 'Accept' }).click();
  await expect(second.locator('.vc-say')).toHaveText('Can’t connect the call. Try again in a moment.', { timeout: 30_000 });
});

test('a call declined tells the caller, and stays as a missed call', async ({ app, second, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s call is the tests at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second);
  await openDirect(app, 'Ben');
  await openDirect(second, 'Ada');

  await app.getByRole('button', { name: 'Start a voice call' }).click();
  // While it rings, the conversation's message says Calling… and the head no longer offers to call.
  await expect(second.locator('.vc-cm.live')).toContainText('Calling…', { timeout: 20_000 });
  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming call', { timeout: 20_000 });
  await ring.getByRole('button', { name: 'Decline' }).click();
  await expect(app.locator('.vc-say')).toHaveText('Ben declined.', { timeout: 20_000 });
  await expect(app.locator('.tab.vc-tab')).toHaveCount(0, { timeout: 10_000 });
  // Missed in red for Ben, whom it rang.
  await expect(second.locator('.vc-cm.missed.mine')).toContainText('Missed call', { timeout: 20_000 });
  await expect(app.locator('.vc-cm.missed')).toBeVisible();
});

/** Chat, at a conversation of the list by its name. */
async function openChat(page: Page, name: string) {
  await page.getByRole('button', { name: 'Chat', exact: true }).first().click();
  await page.locator('.chat-list .chat-row', { hasText: name }).first().click();
}

/** A room's conversation, the space's general: on a phone from Chat's list. */
async function openGeneral(page: Page, phone: boolean) {
  if (!phone) return openChat(page, 'general');
  await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();
  await page.getByRole('button', { name: /general/ }).first().click();
}

const tiles = (page: Page) => page.locator('.vc-grid .vc-tile');

test('a room’s call rings no one, shows in the list, and three come in by Join', async ({ app, second, third, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s call is the tests at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const space = await spaceWithInvite('Room calls');
  await joinSpace(app, space.link, person('Ada'));
  await joinSpace(second, await invite(space.id), person('Ben'));
  await joinSpace(third, await invite(space.id), person('Cem'));
  for (const page of [app, second, third]) await openChat(page, 'general');

  // Start call: the microphone only, Ada alone in the grid, the tab named after the room.
  await app.locator('.ch-head').getByRole('button', { name: 'Start call' }).click();
  await expect(app.locator('.tab.vc-tab')).toContainText('Call · #general', { timeout: 20_000 });
  await expect(tiles(app)).toHaveCount(1, { timeout: 20_000 });
  await expect(app.locator('.vc-bar').getByRole('button', { name: 'Camera', exact: true })).toBeVisible();
  await expect(app.locator('.vc-tile video')).toHaveCount(0);

  // Ben: no ring, the list marks the room, its head has Join and how many are in.
  await expect(second.locator('.chat-list .chat-row', { hasText: 'general' }).locator('.vc-live')).toBeVisible({ timeout: 20_000 });
  await expect(second.getByRole('alertdialog')).toHaveCount(0);
  await expect(second.locator('.ch-head .vc-join')).toContainText('1');
  await second.locator('.ch-head .vc-join').click();
  // Cem comes in by the message's Join.
  await third.locator('.vc-cm.live .vc-join').click();

  for (const page of [app, second, third]) await expect(tiles(page)).toHaveCount(3, { timeout: 30_000 });
  // Whoever speaks has the frame round their tile.
  await expect(app.locator('.vc-tile.speak').first()).toBeVisible({ timeout: 20_000 });
  // Each hears the other two.
  const sounds = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('body > audio')].filter((audio) => audio.srcObject !== null).length);
  await expect.poll(() => sounds(app), { timeout: 20_000 }).toBe(2);

  // Ada leaves: the call goes on for the two others, the other large and oneself in the corner.
  await app.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await expect(second.locator('.vc-one')).toBeVisible({ timeout: 20_000 });
  await expect(app.locator('.chat-list .chat-row', { hasText: 'general' }).locator('.vc-live')).toBeVisible();
  // The last to leave ends it: the mark goes, the message says how long it lasted.
  await second.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await third.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await openChat(app, 'general');
  await expect(app.locator('.vc-cm.ended')).toContainText(/Call · \d+ (sec|min)/, { timeout: 20_000 });
  await expect(app.locator('.chat-list .vc-live')).toHaveCount(0);
});

test('a group’s call rings everyone; one declines for themselves alone, and comes in later by Join', async ({ app, second, third, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s call is the tests at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const space = await spaceWithInvite('Group calls');
  const [ada, ben, cem] = [person('Ada'), person('Ben'), person('Cem')];
  await joinSpace(app, space.link, ada);
  await joinSpace(second, await invite(space.id), ben);
  await joinSpace(third, await invite(space.id), cem);
  const other = await spaceWithInvite('Keys');
  const [adaKey, benKey, cemKey] = [await joinByLink(await invite(other.id), ada), await joinByLink(await invite(other.id), ben), await joinByLink(await invite(other.id), cem)];
  await directMessage(adaKey.token, [benKey.id, cemKey.id], 'Standup now?');
  await openChat(app, 'Ben, Cem');
  await openChat(second, 'Ada, Cem');

  await app.getByRole('button', { name: 'Start a voice call' }).click();
  const benRing = second.getByRole('alertdialog');
  const cemRing = third.getByRole('alertdialog');
  await expect(benRing).toContainText('Incoming call', { timeout: 20_000 });
  await expect(cemRing).toContainText('Incoming call', { timeout: 20_000 });
  // The group's name under the caller's.
  await expect(cemRing).toContainText('Ada, Ben');

  // Ben declines for himself: Ada still calls Cem.
  await benRing.getByRole('button', { name: 'Decline' }).click();
  await expect(benRing).toHaveCount(0);
  await expect(app.locator('.vc-ringing')).toContainText('Calling…');
  await cemRing.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(app.locator('.vc-one')).toBeVisible({ timeout: 30_000 });

  // Ben comes in by the conversation's Join after all: three in the grid.
  await expect(second.locator('.vc-cm.live .vc-join')).toBeVisible({ timeout: 20_000 });
  await second.locator('.vc-cm.live .vc-join').click();
  for (const page of [app, second, third]) await expect(tiles(page)).toHaveCount(3, { timeout: 30_000 });
});

/** Calls: from the sidebar, or on a phone its tab. */
async function openCalls(page: Page, phone = false) {
  if (phone) await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Calls' }).click();
  else await page.getByRole('button', { name: 'Calls', exact: true }).first().click();
  await expect(page.locator('.calls-view')).toBeVisible();
}

/** A row of the Calls list, the first with these words. Its window opens from `.tx`: a meeting about to start has a Join with its name too. */
const callRow = (page: Page, text: string | RegExp) => page.locator('.cl-r', { hasText: text }).first();

/** A call's own window, opened from its row. */
async function openCall(page: Page, name: string) {
  await callRow(page, name.replace('#', '')).locator('.tx').click();
  const dialog = page.getByRole('dialog', { name, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('a meeting is scheduled with an invite, shows in Calls and Tasks, both come into it, and its chat stays', async ({ app, second, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s Calls is the test at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  test.setTimeout(180_000);
  await twoPeople(app, second);

  // Ada schedules it, every weekday, with Ben and a password.
  await openCalls(app);
  await app.getByRole('button', { name: 'New meeting' }).click();
  await app.getByRole('menuitem', { name: 'Schedule…' }).click();
  const schedule = app.getByRole('dialog', { name: 'Schedule a meeting' });
  await schedule.getByRole('textbox', { name: 'Name' }).fill('Daily standup');
  await schedule.getByRole('combobox', { name: 'Repeat' }).selectOption({ label: 'Every weekday' });
  await schedule.getByRole('textbox', { name: 'Add people' }).fill('Ben');
  await app.getByRole('option', { name: /Ben/ }).click();
  // The list of people stays open to pick more; a click elsewhere closes it.
  await schedule.getByRole('heading', { name: 'Schedule a meeting' }).click();
  await schedule.getByRole('switch', { name: 'Password' }).click();
  await expect(schedule.getByRole('textbox', { name: 'Password' })).toHaveValue(/^\d{6}$/);
  await schedule.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(schedule).toBeHidden();
  const row = callRow(app, 'Daily standup');
  await expect(row).toContainText('every weekday');
  await expect(row).toContainText('Meeting');

  // Ben was invited: it is in his Calls, and among the day's events in Tasks with Join.
  await openCalls(second);
  const his = callRow(second, 'Daily standup');
  await expect(his).toBeVisible({ timeout: 20_000 });
  await second.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  await expect(second.locator('.ol-ev.vc-ev', { hasText: 'Daily standup' }).first()).toBeVisible();

  // Its window, for Ben: the link and the password to copy, who is invited; no Edit, no Delete.
  await openCalls(second);
  await his.locator('.tx').click();
  const window = second.getByRole('dialog', { name: 'Daily standup' });
  await expect(window).toContainText('/m/');
  await expect(window).toContainText('Invited · 2');
  await expect(window.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await window.getByRole('button', { name: 'Close' }).click();

  // Ada starts it from its window: its tab is named after it, with Copy link.
  await row.locator('.tx').click();
  await app.getByRole('dialog', { name: 'Daily standup' }).getByRole('button', { name: 'Join', exact: true }).click();
  await expect(app.locator('.tab.vc-tab')).toContainText('Daily standup', { timeout: 20_000 });
  await expect(app.locator('.vc-top').getByRole('button', { name: 'Copy link' })).toBeVisible();

  // Ben sees it under Now, and comes in by Join.
  await expect(his).toContainText('Since', { timeout: 20_000 });
  await his.getByRole('button', { name: 'Join' }).click();
  await expect.poll(() => otherPlays(app), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => otherPlays(second), { timeout: 30_000 }).toBeGreaterThan(0);

  // Ben writes in its chat; once both leave, its window shows what was written, and its conversation the session.
  await second.locator('.vc-bar').getByRole('button', { name: 'Chat', exact: true }).click();
  await typeInto(second.locator('.vc-side').getByRole('textbox').first(), 'Notes are in the doc');
  await second.keyboard.press('Enter');
  await expect(app.locator('.vc-bar .vc-b em')).toHaveText('1', { timeout: 20_000 });
  await second.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await app.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await expect(app.locator('.tab.vc-tab')).toHaveCount(0);
  await openCalls(app);
  await row.locator('.tx').click();
  const mine = app.getByRole('dialog', { name: 'Daily standup' });
  await expect(mine).toContainText('Notes are in the doc', { timeout: 20_000 });
  // Its chat goes out as a conversation's does, from its window (design/calls.md 9).
  const download = app.waitForEvent('download');
  await mine.getByRole('button', { name: 'Export…' }).click();
  expect((await download).suggestedFilename()).toBe('Daily standup.zip');
  await mine.getByRole('button', { name: /Open chat/ }).click();
  await expect(app.locator('.vc-cm.ended')).toContainText(/Meeting · \d+ (sec|min)/, { timeout: 20_000 });
  // It is not among Chat's conversations.
  await expect(app.locator('.chat-list .chat-row', { hasText: 'Daily standup' })).toHaveCount(0);

  // Ada renames it, then deletes it: Ben's list follows.
  await openCalls(app);
  await row.locator('.tx').click();
  await mine.getByRole('button', { name: 'Edit' }).click();
  const edit = app.getByRole('dialog', { name: 'Edit meeting' });
  await edit.getByRole('textbox', { name: 'Name' }).fill('Standup');
  await edit.getByRole('button', { name: 'Save' }).click();
  await openCalls(second);
  // To come and held once, both under the new name.
  await expect(second.locator('.cl-r .tx b')).toHaveText(['Standup', 'Standup'], { timeout: 20_000 });
  // Saved, its window is back, under its new name.
  await app.getByRole('dialog', { name: 'Standup' }).getByRole('button', { name: 'Delete' }).click();
  await app.getByRole('dialog', { name: 'Delete Standup?' }).getByRole('button', { name: 'Delete' }).click();
  // The time it was held stays, among what is over.
  for (const page of [app, second]) {
    await expect(page.locator('.cl-r')).toHaveCount(1, { timeout: 20_000 });
    await expect(page.locator('.cl-list .sec')).toHaveText(['Earlier today']);
  }
});

test('Start now opens a meeting and copies its link; a link for later waits under Upcoming', async ({ app, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s Calls is the test at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const space = await spaceWithInvite('Meet');
  await joinSpace(app, space.link, person('Ada'));
  await openCalls(app);
  await app.getByRole('button', { name: 'New meeting' }).click();
  await app.getByRole('menuitem', { name: 'Get a link for later' }).click();
  const link = app.getByRole('dialog', { name: 'Your meeting link' });
  await expect(link.getByRole('textbox', { name: 'Link' })).toHaveValue(/\/m\/[a-z]{10}$/);
  await link.getByRole('button', { name: 'Done' }).click();
  await expect(app.locator('.cl-list .sec')).toHaveText(['Upcoming']);
  await expect(callRow(app, 'Meeting with Ada')).toContainText('Meeting');

  await app.getByRole('button', { name: 'New meeting' }).click();
  await app.getByRole('menuitem', { name: 'Start now' }).click();
  await expect(app.locator('.tab.vc-tab')).toContainText('Meeting with Ada', { timeout: 20_000 });
  await expect(app.locator('.vc-tile')).toHaveCount(1, { timeout: 20_000 });
  await app.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await expect(app.locator('.tab.vc-tab')).toHaveCount(0);
});

test('a guest knocks at a meeting with its password, is let in, sees and hears it, and writes in its chat; another is told no', async ({ app, second, third, phone }) => {
  test.skip(phone, 'A computer’s; a phone’s call is the tests at the end.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  test.setTimeout(180_000);
  const space = await spaceWithInvite('Guests');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada);
  // Ada's key, from a space of her own, to make the meeting as the app would.
  const key = await joinByLink(await invite((await spaceWithInvite('Keys')).id), ada);
  const response = await fetch(`${SERVER}/api/v1/meetings`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key.token}` }, body: JSON.stringify({ name: 'Acme onboarding', password: '482915' }) });
  const meeting = (await response.json()) as { link: string };

  // The guest opens its link: the server's page, then the guest page.
  await second.goto(meeting.link);
  await expect(second.getByRole('heading', { name: 'Acme onboarding' })).toBeVisible();
  await second.getByRole('link', { name: 'Join as a guest' }).click();
  await expect(second.getByRole('heading', { name: 'Acme onboarding' })).toBeVisible({ timeout: 20_000 });
  await expect(second.getByText(/Ada’s meeting on localhost:\d+/)).toBeVisible();
  await expect(second.locator('.gm-prev video')).toBeVisible();
  await second.getByRole('textbox', { name: 'Your name' }).fill('Ayşe Demir');
  await second.getByRole('textbox', { name: 'Password' }).fill('000000');
  await second.getByRole('button', { name: 'Ask to join' }).click();
  await expect(second.getByRole('alert')).toHaveText('Wrong password.');
  await second.getByRole('textbox', { name: 'Password' }).fill('482915');
  await second.getByRole('button', { name: 'Ask to join' }).click();
  // No one of the team is in it yet.
  await expect(second.getByRole('status')).toContainText('Waiting for someone from the team to join.');

  // Ada comes in: the guest hears someone can let her in; Ada sees her at the door and admits her.
  await openCalls(app);
  await callRow(app, 'Acme onboarding').locator('.tx').click();
  await app.getByRole('dialog', { name: 'Acme onboarding' }).getByRole('button', { name: 'Join', exact: true }).click();
  await expect(second.getByRole('status')).toContainText('Waiting for someone to let you in.', { timeout: 20_000 });
  const knock = app.locator('.vc-knock');
  await expect(knock).toContainText('Ayşe Demir (guest) wants to join', { timeout: 20_000 });
  await expect(app.locator('.vc-bar .vc-b em')).toHaveText('1');
  await knock.getByRole('button', { name: 'Admit' }).click();
  await expect(knock).toHaveCount(0);

  // Both see and hear each other; her name has (guest) on Ada's side.
  await expect.poll(() => otherPlays(app), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => otherPlays(second), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(app.locator('.vc-one > .vc-tile:not(.pip) .vc-nm')).toContainText('Ayşe Demir (guest)');
  // No People: who comes in is the team's to say.
  await expect(second.locator('.vc-bar').getByRole('button', { name: 'People' })).toHaveCount(0);

  // She writes in the meeting's chat; Ada answers there.
  await second.locator('.vc-bar').getByRole('button', { name: 'Chat', exact: true }).click();
  await second.getByRole('textbox', { name: 'Message Acme onboarding' }).fill('Hello from Acme');
  await second.keyboard.press('Enter');
  await expect(app.locator('.vc-bar .vc-b em')).toHaveText('1', { timeout: 20_000 });
  await app.locator('.vc-bar').getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(app.locator('.vc-side')).toContainText('Hello from Acme');
  await typeInto(app.locator('.vc-side').getByRole('textbox').first(), 'Welcome!');
  await app.keyboard.press('Enter');
  await expect(second.locator('.gm-chat')).toContainText('Welcome!', { timeout: 20_000 });

  // Another guest knocks, and is told no.
  await third.goto(meeting.link);
  await third.getByRole('link', { name: 'Join as a guest' }).click();
  await third.getByRole('textbox', { name: 'Your name' }).fill('Bora');
  await third.getByRole('textbox', { name: 'Password' }).fill('482915');
  await third.getByRole('button', { name: 'Ask to join' }).click();
  await expect(knock).toContainText('Bora (guest) wants to join', { timeout: 20_000 });
  await knock.getByRole('button', { name: 'Deny' }).click();
  await expect(third.getByRole('alert')).toHaveText('You can’t join this meeting.', { timeout: 20_000 });

  // Ada leaves, the last of the team: the meeting ends for its guest.
  await app.locator('.vc-bar').getByRole('button', { name: 'Leave' }).click();
  await expect(second.getByText('The meeting has ended.')).toBeVisible({ timeout: 30_000 });
});

/** A call's notification tapped on a phone with Scrawl closed: the app opens at its link (push-sw.js), as from a ring. */
const fromNotification = (page: Page, chat: string) => page.goto(`/?chat=${encodeURIComponent(`scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(chat)}/`)}`);

test('on a phone a video call rings the whole screen, is the whole screen, has its chat over it, and puts away to a green strip', async ({ app, second, phone }) => {
  test.skip(!phone, 'A phone’s; a computer’s call is the first test.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second, true);
  await openDirect(app, 'Ben', true);
  await second.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Chat' }).click();

  // The direct message's bar has the voice and the video call.
  await app.getByRole('button', { name: 'Start a video call' }).click();
  await expect(app.locator('.vc-pcall .vc-ringing')).toContainText('Calling…', { timeout: 20_000 });
  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming video call', { timeout: 20_000 });
  await expect(ring).toContainText('Ada');
  await ring.getByRole('button', { name: 'Accept' }).click();
  await expect(ring).toHaveCount(0);

  // The other the whole screen, oneself in the corner, the name over them.
  await expect.poll(() => otherPlays(app), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect.poll(() => otherPlays(second), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(app.locator('.vc-pcall.one .vc-ptop')).toContainText(/Ben\s*\d\d:\d\d/);
  // Flip camera: one's own picture, from the back camera, is no mirror.
  const mine = app.locator('.vc-one > .vc-tile.pip video');
  await expect(mine).toHaveClass(/mirror/);
  await app.getByRole('button', { name: 'Flip camera' }).click();
  await expect(mine).not.toHaveClass(/mirror/);

  // Ben writes in the call's chat, a page over the call; Ada's Chat counts it.
  await second.locator('.vc-pbar').getByRole('button', { name: 'Chat', exact: true }).click();
  const chat = second.locator('.vc-pchat');
  await typeInto(chat.getByRole('textbox', { name: 'Message Ada' }), 'Can you hear me?');
  await chat.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(app.locator('.vc-pbar em')).toHaveText('1', { timeout: 20_000 });
  await chat.getByRole('button', { name: 'Back to Call' }).click();
  await expect(chat).toHaveCount(0);
  // The call's own message there takes back to it too.
  await second.locator('.vc-pbar').getByRole('button', { name: 'Chat', exact: true }).click();
  await chat.getByRole('button', { name: 'Back to the call' }).click();
  await expect(chat).toHaveCount(0);
  await expect(second.locator('.vc-pcall')).toBeVisible();

  // Put away: a green strip over the conversation it was started from; a tap and the call is back.
  await app.getByRole('button', { name: 'Hide the call' }).click();
  const strip = app.locator('.vc-pstrip');
  await expect(strip).toContainText(/Ben · \d\d:\d\d/);
  await expect(app.getByRole('textbox', { name: 'Message Ben' })).toBeVisible();
  await strip.click();
  await expect(app.locator('.vc-pcall')).toBeVisible();

  // End: over on both.
  await app.locator('.vc-pbar').getByRole('button', { name: 'End', exact: true }).click();
  await expect(app.locator('.vc-pcall')).toHaveCount(0);
  await expect(second.locator('.vc-pcall')).toHaveCount(0, { timeout: 20_000 });
});

test('on a phone a call’s notification opens Scrawl at the call still ringing; once it is over, it says so', async ({ app, second, phone }) => {
  test.skip(!phone, 'A phone’s: a computer is told by its own notification.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const { dm } = await twoPeople(app, second, true);
  await openDirect(app, 'Ben', true);
  await app.getByRole('button', { name: 'Start a voice call' }).click();
  await expect(second.getByRole('alertdialog')).toBeVisible({ timeout: 20_000 });

  // Scrawl was closed on Ben's phone: the server tells a ring only as it starts, and its notification opens it.
  await fromNotification(second, dm);
  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming call', { timeout: 30_000 });
  await ring.getByRole('button', { name: 'Accept' }).click();
  await expect(app.locator('.vc-ptop small')).toHaveText(/\d\d:\d\d/, { timeout: 30_000 });
  await app.locator('.vc-pbar').getByRole('button', { name: 'End', exact: true }).click();
  await expect(second.locator('.vc-pcall')).toHaveCount(0, { timeout: 20_000 });

  // The notification tapped once the call is over: it says so, at the conversation.
  await fromNotification(second, dm);
  await expect(second.getByText('This call has ended.')).toBeVisible({ timeout: 30_000 });
  await expect(second.getByRole('textbox', { name: 'Message Ada' })).toBeVisible();
  await expect(second.getByRole('alertdialog')).toHaveCount(0);
});

test('a call’s notification’s Accept opens Scrawl in the call; tapped once it is over, it says so', async ({ app, second, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const { dm, ben } = await twoPeople(app, second, phone);
  await openDirect(app, 'Ben', phone);
  await app.getByRole('button', { name: 'Start a voice call' }).click();
  await expect(second.getByRole('alertdialog')).toBeVisible({ timeout: 20_000 });
  const messages = (await (await fetch(`${SERVER}/api/v1/chat/${dm}/messages`, { headers: { authorization: `Bearer ${ben}` } })).json()) as { messages: { call?: { id: string } }[] };
  const call = messages.messages.at(-1)!.call!.id;

  // Scrawl was closed on Ben's device: its notification's Accept opens it (push-sw.js), and he is in the call.
  await second.goto(`/?chat=${encodeURIComponent(`scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(dm)}/`)}&accept=${call}`);
  await expect(second.locator(phone ? '.vc-pcall' : '.tab.vc-tab')).toBeVisible({ timeout: 30_000 });
  await expect(second.getByRole('alertdialog')).toHaveCount(0);
  const hears = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLAudioElement>('body > audio')].some((audio) => audio.srcObject !== null));
  await expect.poll(() => hears(app), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => hears(second), { timeout: 30_000 }).toBe(true);
  await app.locator(phone ? '.vc-pbar' : '.vc-bar').getByRole('button', { name: phone ? 'End' : 'Leave', exact: true }).click();
  await expect(second.locator(phone ? '.vc-pcall' : '.tab.vc-tab')).toHaveCount(0, { timeout: 20_000 });

  // Its notification tapped once the call is over, in a browser on a computer too: it says so.
  await fromNotification(second, dm);
  await expect(second.getByText('This call has ended.')).toBeVisible({ timeout: 30_000 });
  await expect(second.getByRole('alertdialog')).toHaveCount(0);
});

test('on a phone Calls is a tab: Schedule… makes a meeting with an invite in a sheet, and Start now opens its call', async ({ app, second, phone }) => {
  test.skip(!phone, 'A phone’s; a computer’s meetings are their own test.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second, true);
  await openCalls(app, true);

  // New meeting's three ways, as an action sheet; Schedule… a sheet of rows, its people a step of their own.
  await app.getByRole('button', { name: 'New meeting' }).click();
  await app.getByText('Schedule…', { exact: true }).click();
  await app.getByRole('textbox', { name: 'Name' }).fill('Weekly sync with Acme');
  await app.getByRole('button', { name: /^Invite/ }).click();
  await app.getByRole('checkbox', { name: /Ben/ }).click();
  await app.getByRole('button', { name: 'Done' }).click();
  await expect(app.getByRole('button', { name: /^Invite/ })).toContainText('Ben');
  await app.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(callRow(app, 'Weekly sync with Acme')).toContainText('Meeting · ', { timeout: 20_000 });

  // Start now: its call, the whole screen, People at its top; put away, it is Now in the list, with the way back to it.
  await app.getByRole('button', { name: 'New meeting' }).click();
  await app.getByText('Start now', { exact: true }).click();
  await expect(app.locator('.vc-ptop')).toContainText(/Meeting with Ada\s*\d\d:\d\d/, { timeout: 30_000 });
  await expect(app.locator('.vc-ptop').getByRole('button', { name: 'People' })).toContainText('1');
  await app.getByRole('button', { name: 'Hide the call' }).click();
  await expect(app.locator('.cl-list .mb-sec').first()).toHaveText('Now');
  await expect(callRow(app, 'Meeting with Ada').getByRole('button', { name: 'Back to the call' })).toBeVisible();
  await app.locator('.vc-pstrip').click();
  await app.locator('.vc-pbar').getByRole('button', { name: 'End', exact: true }).click();
  await expect(app.locator('.vc-pcall')).toHaveCount(0);
});

test('Calls rings someone at one click; the missed call is in both lists, and Call back rings the caller', async ({ app, second, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second, phone);
  await openCalls(app, phone);
  await openCalls(second, phone);

  // Ben's card, the phone on it: he is rung, and declines.
  await app.locator('.cl-p', { hasText: 'Ben' }).getByRole('button', { name: 'Call Ben', exact: true }).click();
  const ring = second.getByRole('alertdialog');
  await expect(ring).toContainText('Incoming call', { timeout: 20_000 });
  await ring.getByRole('button', { name: 'Decline' }).click();
  await expect(app.locator(phone ? '.vc-pcall' : '.tab.vc-tab')).toHaveCount(0, { timeout: 20_000 });

  // Touched, the phone on his card is not left green once the call is over: no mouse is on it.
  if (phone) await expect(app.locator('.cl-p', { hasText: 'Ben' }).getByRole('button', { name: 'Call Ben', exact: true })).not.toHaveCSS('background-color', 'rgb(46, 160, 67)');

  // Missed in red for Ben, called out by Ada.
  const missed = callRow(second, 'Ada');
  await expect(missed).toHaveClass(/missed/, { timeout: 20_000 });
  await expect(missed).toContainText(phone ? 'Missed call' : 'Missed');
  if (!phone) await openCalls(app);
  await expect(callRow(app, 'Ben')).toContainText('No answer', { timeout: 20_000 });
  await expect(callRow(app, 'Ben')).not.toHaveClass(/missed/);

  // The row opens the call's window, not the conversation: it is their first call, with none before it.
  let dialog = await openCall(second, 'Ada');
  await expect(dialog).toContainText('Missed call');
  await expect(dialog).not.toContainText('Earlier calls');
  await expect(second.getByRole('textbox', { name: 'Message Ada' })).toHaveCount(0);
  await second.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  dialog = await openCall(app, 'Ben');
  await expect(dialog).toContainText('Call · No answer');
  await app.keyboard.press('Escape');

  // Call back from the row, then from the conversation's message.
  await missed.getByRole('button', { name: phone ? 'Call Ada' : 'Call back' }).click();
  await expect(app.getByRole('alertdialog')).toContainText('Ben', { timeout: 20_000 });
  await app.getByRole('alertdialog').getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(second.locator(phone ? '.vc-ptop small' : '.vc-top')).toContainText(/\d\d:\d\d/, { timeout: 30_000 });
  await app.locator(phone ? '.vc-pbar' : '.vc-bar').getByRole('button', { name: phone ? 'End' : 'Leave', exact: true }).click();
  await expect(second.locator(phone ? '.vc-pcall' : '.tab.vc-tab')).toHaveCount(0, { timeout: 20_000 });
  // The call just over has the one before it; Message opens the conversation.
  if (!phone) await openCalls(second);
  await expect(callRow(second, 'Ada')).not.toHaveClass(/missed/, { timeout: 20_000 });
  dialog = await openCall(second, 'Ada');
  await expect(dialog.locator('.cl-wh')).toContainText(/Call · \d+ (sec|min)/);
  await expect(dialog.locator('.cl-wr')).toHaveCount(1);
  await expect(dialog.locator('.cl-wr')).toContainText('Missed call');
  await dialog.getByRole('button', { name: 'Message', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(second.getByRole('textbox', { name: 'Message Ada' })).toBeVisible();
  await expect(second.locator('.vc-cm.missed.mine').getByRole('button', { name: 'Call back' })).toBeVisible();
});

test('a call’s window has the four calls before it, then the rest, and Escape closes it after', async ({ app, second, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const { dm, ben } = await twoPeople(app, second, phone);
  await openCalls(app, phone);
  for (let i = 1; i <= 6; i++) {
    await fetch(`${SERVER}/api/v1/chat/${dm}/calls`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ben}` }, body: JSON.stringify({ video: false }) });
    await app.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click({ timeout: 20_000 });
    await expect(app.locator('.cl-r', { hasText: 'Ben' })).toHaveCount(i, { timeout: 20_000 });
  }
  const dialog = await openCall(app, 'Ben');
  await expect(dialog.locator('.cl-wr')).toHaveCount(4);
  await dialog.getByRole('button', { name: 'Show 1 more' }).click();
  await expect(dialog.locator('.cl-wr')).toHaveCount(5);
  await expect(dialog.getByRole('button', { name: /^Show/ })).toHaveCount(0);
  // A call coming in is over the window, and is declined there.
  await fetch(`${SERVER}/api/v1/chat/${dm}/calls`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ben}` }, body: JSON.stringify({ video: false }) });
  await app.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click({ timeout: 20_000 });
  await expect(app.getByRole('alertdialog')).toHaveCount(0);
  await dialog.focus();
  await app.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('New call picks several, and rings them all in their group', async ({ app, second, third, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const space = await spaceWithInvite('New calls');
  await joinSpace(app, space.link, person('Ada'), phone);
  await joinSpace(second, await invite(space.id), person('Ben'), phone);
  await joinSpace(third, await invite(space.id), person('Cem'), phone);
  await openCalls(app, phone);
  await expect(app.locator('.cl-p', { hasText: 'Cem' })).toBeVisible({ timeout: 20_000 });
  await app.getByRole('button', { name: 'New call', exact: true }).click();
  const dialog = app.getByRole('dialog', { name: 'New call' });
  await expect(dialog.getByRole('button', { name: 'Call', exact: true })).toBeDisabled();
  for (const name of ['Ben', 'Cem']) await dialog.getByRole(phone ? 'checkbox' : 'option', { name: new RegExp(`^(${name[0]} ?)?${name}`) }).click();
  await dialog.getByRole('button', { name: 'Call', exact: true }).click();
  for (const page of [second, third]) await expect(page.getByRole('alertdialog')).toContainText('Ada', { timeout: 20_000 });
  await second.getByRole('alertdialog').getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(app.locator('.vc-one')).toBeVisible({ timeout: 30_000 });

  // Cem says no, and both leave: the call's window tells who was in it and who was not, and calls them all again.
  await third.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click();
  for (const page of [app, second]) await page.locator(phone ? '.vc-pbar' : '.vc-bar').getByRole('button', { name: phone ? 'End' : 'Leave', exact: true }).click();
  if (!phone) await openCalls(app);
  const row = callRow(app, 'Ben, Cem');
  await expect(row).toBeVisible({ timeout: 20_000 });
  const over = await openCall(app, 'Ben, Cem');
  await expect(over.locator('.cl-wr')).toHaveText([/Ada.*started it/, /Ben/, /Cem.*declined/]);
  await over.getByRole('button', { name: 'Video call' }).click();
  await expect(over).toHaveCount(0);
  for (const page of [second, third]) await expect(page.getByRole('alertdialog')).toContainText('Ada', { timeout: 20_000 });
});

test('a room’s call and a meeting about to start are offered from everywhere; a muted room’s only in Calls', async ({ app, second, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const space = await spaceWithInvite('Live');
  const [ada, ben] = [person('Ada'), person('Ben')];
  await joinSpace(app, space.link, ada, phone);
  await joinSpace(second, await invite(space.id), ben, phone);
  const keys = await spaceWithInvite('Keys');
  const [adaKey, benKey] = [await joinByLink(await invite(keys.id), ada), await joinByLink(await invite(keys.id), ben)];
  const as = async (key: string, method: string, path: string, body?: unknown) => (await fetch(`${SERVER}/api/v1${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, ...(body !== undefined && { body: JSON.stringify(body) }) })).json();
  const live = app.locator(phone ? '.cl-strip' : '.cl-live');

  // Ben's meeting, three minutes away, with Ada invited: it is over the tab bar, or under Calls, with Join.
  const startsAt = Math.ceil(Date.now() / 60_000) * 60_000 + 3 * 60_000;
  await as(benKey.token, 'POST', '/meetings', { name: 'Demo', startsAt, durationMin: 30, tz: 'UTC', invite: [adaKey.id] });
  await expect(live).toContainText('Demo', { timeout: 20_000 });
  await expect(live).toContainText(phone ? /Starts in [34] minutes/ : /in [34] min/);
  await openCalls(app, phone);
  await expect(callRow(app, 'Demo').getByRole('button', { name: 'Join Demo' })).toBeVisible();
  // On Calls itself a phone's list has it: no strip.
  if (phone) await expect(live).toHaveCount(0);

  // Ben comes into the room's call: a computer shows it beside the meeting, and the list under Now.
  await openGeneral(second, phone);
  await second.getByRole('button', { name: 'Start call' }).click();
  await expect(app.locator(phone ? '.cl-list .mb-sec' : '.cl-list .sec').first()).toHaveText('Now', { timeout: 20_000 });
  const room = callRow(app, 'general');
  await expect(room.getByRole('button', { name: 'Join general' })).toBeVisible();
  if (!phone) {
    await expect(live).toHaveCount(2);
    await expect(live.filter({ hasText: '#general' })).toContainText('1 in', { timeout: 20_000 });
    // The rooms muted, the space's and the keys' alike: the call is in the list alone.
    const { chats } = (await as(adaKey.token, 'GET', '/chat')) as { chats: { id: string; kind: string }[] };
    for (const chat of chats) if (chat.kind === 'public') await as(adaKey.token, 'PATCH', `/chat/${chat.id}/me`, { notify: 'off' });
    await expect(live).toHaveCount(1, { timeout: 20_000 });
    await expect(room).toBeVisible();
  }

  // Its window: who is in it, and Join. Ada comes in from it: both hear each other.
  let dialog = await openCall(app, '#general');
  await expect(dialog).toContainText('Going on now');
  await expect(dialog.locator('.cl-wr')).toHaveText([/Ben.*started it/]);
  await dialog.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(app.locator('.vc-one')).toBeVisible({ timeout: 30_000 });

  // It ends: the list has it among those over, with who was in it, and its chat a click away.
  for (const page of [app, second]) await page.locator(phone ? '.vc-pbar' : '.vc-bar').getByRole('button', { name: phone ? 'End' : 'Leave', exact: true }).click();
  if (!phone) await openCalls(app);
  await expect(callRow(app, 'general')).toContainText('2 people', { timeout: 20_000 });
  dialog = await openCall(app, '#general');
  await expect(dialog.locator('.cl-wr')).toHaveCount(2);
  await dialog.getByRole('button', { name: 'Open chat' }).click();
  await expect(app.getByRole('textbox', { name: /^Message #general/ })).toBeVisible();
});

test('Search finds a person, to write to and to call', async ({ app, second, phone }) => {
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  await twoPeople(app, second, phone);
  const find = async () => {
    if (phone) {
      // The tab bar has Calls where Search was; Search is at the top of Browse.
      const places = app.getByRole('navigation', { name: 'Places' });
      await expect(places.getByRole('button')).toHaveText(['Browse', /Tasks/, /Calendar/, /Chat/, 'Calls']);
      await places.getByRole('button', { name: 'Browse' }).click();
      const back = app.getByRole('button', { name: /^Back to Browse/ });
      if (await back.count()) await back.first().click();
      await app.getByRole('button', { name: 'Search', exact: true }).click();
      await app.getByRole('searchbox', { name: 'Search' }).fill('ben');
    } else {
      await app.keyboard.press('Control+k');
      await app.getByRole('combobox', { name: 'Search' }).fill('ben');
    }
  };
  await find();
  const found = app.locator(phone ? '.mb-sx-person' : '.sx-person');
  await expect(found).toHaveCount(1);
  await expect(found).toContainText('Ben');
  await found.locator('.q').click();
  await expect(app.getByRole('textbox', { name: 'Message Ben' })).toBeVisible();
  if (phone) await app.getByRole('button', { name: /^Back to / }).first().click();

  await find();
  await found.getByRole('button', { name: phone ? 'Call Ben' : 'Call', exact: true }).click();
  await expect(second.getByRole('alertdialog')).toContainText('Ada', { timeout: 20_000 });
  await second.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click();
});

test('on a phone, back from a conversation goes to where it was opened from: Calls, Search, Browse, the call’s chat', async ({ app, second, phone }) => {
  test.skip(!phone, 'A phone’s pages; a computer has tabs.');
  const server = (await (await fetch(`${SERVER}/api/v1/server`)).json()) as { calls?: boolean };
  test.skip(!server.calls, 'The test server has no LiveKit.');
  const { dm, ben } = await twoPeople(app, second, true);
  const places = app.getByRole('navigation', { name: 'Places' });
  const box = app.getByRole('textbox', { name: 'Message Ben' });
  const back = (to: string) => app.locator('.mb-page.top').getByRole('button', { name: `Back to ${to}` }).click({ timeout: 10_000 });

  // Calls: Message in a call's window opens the conversation; back is the list, and the place is still Calls.
  await openCalls(app, true);
  await app.getByRole('button', { name: 'Call Ben', exact: true }).first().click();
  await second.getByRole('alertdialog').getByRole('button', { name: 'Decline' }).click({ timeout: 20_000 });
  const row = callRow(app, 'Ben');
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(app.locator('.vc-pcall')).toHaveCount(0, { timeout: 20_000 });
  await (await openCall(app, 'Ben')).getByRole('button', { name: 'Message', exact: true }).click();
  await expect(box).toBeVisible();
  // Its Info is over it, and back from there is the conversation.
  await app.locator('.chp-mid').click();
  await back('Ben');
  await expect(box).toBeVisible();
  await back('Calls');
  await expect(box).toHaveCount(0);
  await expect(row).toBeVisible();
  await expect(places.getByRole('button', { name: 'Calls' })).toHaveAttribute('aria-current', 'page');

  // Search: a person's Message and a message found; back is what was found, the word still there.
  await browse(app, true);
  await app.getByRole('button', { name: 'Search', exact: true }).click({ timeout: 10_000 });
  const field = app.getByRole('searchbox', { name: 'Search' });
  await field.fill('ben');
  await app.locator('.mb-sx-person .q').click();
  await expect(box).toBeVisible();
  await back('Search');
  await expect(field).toHaveValue('ben');
  await field.fill('got a minute');
  await app.locator('.mb-page.top').getByRole('button', { name: /Got a minute/ }).first().click();
  await expect(box).toBeVisible();
  await back('Search');
  await expect(field).toHaveValue('got a minute');
  await back('Browse');

  // Chat's own list: back is the list.
  await openDirect(app, 'Ben', true);
  await expect(box).toBeVisible();
  await back('Chat');
  await expect(app.locator('.chp-list')).toBeVisible();

  // In a call, a link in its chat opens over the page under it, the call put away; back is that page.
  const { chats } = (await (await fetch(`${SERVER}/api/v1/chat`, { headers: { authorization: `Bearer ${ben}` } })).json()) as { chats: { id: string; name: string; kind: string }[] };
  const room = chats.find((chat) => chat.kind === 'public' && chat.name === 'general')!;
  await fetch(`${SERVER}/api/v1/chat/${dm}/messages`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${ben}` }, body: JSON.stringify({ id: `m-link-${Date.now()}`, body: `[The room](scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(room.id)}/)` }) });
  await openCalls(app, true);
  await app.getByRole('button', { name: 'Call Ben', exact: true }).first().click();
  await second.getByRole('alertdialog').getByRole('button', { name: 'Accept' }).click({ timeout: 20_000 });
  await app.locator('.vc-pbar').getByRole('button', { name: 'Chat', exact: true }).click();
  await app.locator('.vc-pchat').getByText('The room').click();
  await expect(app.locator('.vc-pstrip')).toBeVisible();
  await expect(app.getByRole('textbox', { name: /^Message #general/ })).toBeVisible();
  await back('Calls');
  await expect(app.locator('.calls-view')).toBeVisible();
  await app.locator('.vc-pstrip').click();
  await expect(app.locator('.vc-pcall')).toBeVisible();
  await expect(app.locator('.vc-pchat')).toHaveCount(0);
  await app.locator('.vc-pbar').getByRole('button', { name: 'End' }).click();
  await expect(app.locator('.calls-view')).toBeVisible();
});

test('a meeting’s link whose server does not answer says so, with Try again', async ({ page }) => {
  await page.goto('/meet#http://localhost:1/abc');
  await expect(page.getByText('Couldn’t reach the meeting. Try again.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
