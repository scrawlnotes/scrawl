import { type Page } from '@playwright/test';
import { expect, joinSpace, test, typeInto } from '../fixtures';
import { directMessage, invite, joinByLink, person, SERVER, spaceWithInvite } from '../server';

// Calls (design/calls.md 11, slice 2): a direct message's video call, rung, answered, seen and heard
// on both sides, its chat, and its message once over. Chromium's own camera and microphone stand in
// for real ones. Only where the test server has LiveKit: CI puts the image's program on the runner;
// on a computer without it, the image itself is the server (E2E_SERVER_STARTED).
test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] } });
test.describe.configure({ timeout: 120_000 });

/** Ada and Ben, each on a device of their own, with a direct message between them. */
async function twoPeople(app: Page, second: Page) {
  const space = await spaceWithInvite('Calls');
  const ada = person('Ada');
  const ben = person('Ben');
  await joinSpace(app, space.link, ada);
  await joinSpace(second, await invite(space.id), ben);
  // Their keys, from a space of their own, to open the direct message as one of them would.
  const other = await spaceWithInvite('Keys');
  const adaKey = await joinByLink(await invite(other.id), ada);
  const benKey = await joinByLink(await invite(other.id), ben);
  await directMessage(benKey.token, [adaKey.id], 'Got a minute?');
  return { ada, ben };
}

/** Chat, at the direct message with someone. */
async function openDirect(page: Page, name: string) {
  await page.getByRole('button', { name: 'Chat', exact: true }).first().click();
  await page.locator('.chat-list .chat-row', { hasText: name }).first().click();
}

/** The other's picture in a call of two plays: its frames have a size. */
const otherPlays = (page: Page) => page.locator('.vc-one > .vc-tile:not(.pip) video').evaluate((video: HTMLVideoElement) => video.videoWidth);

test('a video call in a direct message rings, is answered, carries both pictures and the sound, its chat, and leaves its message', async ({ app, second, phone }) => {
  test.skip(phone, 'A phone’s call screens come in slice 6.');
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
});

test('a call declined tells the caller, and stays as a missed call', async ({ app, second, phone }) => {
  test.skip(phone, 'A phone’s call screens come in slice 6.');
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
