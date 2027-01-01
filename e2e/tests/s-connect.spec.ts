import { type Page } from '@playwright/test';
import { browse, connectWays, expect, joinSpace, phoneSettings, test } from '../fixtures';
import { WEB } from '../playwright.config';
import { joinByLink, person, SERVER, spaceWithInvite } from '../server';

// Connecting a device (design/join-once.md): the strip while nothing syncs, joining with an account
// or without one, and a code from one device that signs another in with all its spaces.

const row = (page: Page, name: string) => page.getByText(name, { exact: true }).filter({ visible: true }).first();

/** Opens Add a device from Settings › Profile and gives its link, read from the QR code on screen as a camera does. */
async function deviceLink(page: Page, phone: boolean): Promise<string> {
  if (phone) await phoneSettings(page);
  else await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /^Profile/ }).first().click();
  await page.getByRole('button', { name: /^Add a device/ }).click();
  await expect(page.getByRole('img', { name: 'QR code' })).toBeVisible();
  const link = await page.evaluate(async () => {
    const at = '/node_modules/jsqr/dist/jsQR.js';
    await import(at);
    const svg = document.querySelector<SVGSVGElement>('.jo-qr svg')!;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 480;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 480, 480);
    context.translate(40, 40);
    context.scale(400 / svg.viewBox.baseVal.width, 400 / svg.viewBox.baseVal.width);
    context.fillStyle = '#000';
    context.fill(new Path2D(svg.querySelector('path')!.getAttribute('d')!));
    return (window as unknown as { jsQR: (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null }).jsQR(context.getImageData(0, 0, 480, 480).data, 480, 480)?.data;
  });
  expect(link).toContain('/#device=');
  return link!;
}

test.describe('the strip', () => {
  test.use({ strip: true });

  test('it is on every page until closed, then Not synced has the same ways', async ({ app, phone }) => {
    const words = app.getByText(phone ? 'Your notes are only on this phone' : 'Your notes are only on this device');
    await expect(words).toBeVisible();
    if (!phone) {
      // With no tab open too.
      await app.getByRole('tab').getByRole('button', { name: /Close/ }).click();
      await expect(app.getByText('Start from a template')).toBeVisible();
      await expect(words).toBeVisible();
      await app.getByRole('button', { name: 'Join your team' }).click();
      await expect(app.getByRole('dialog', { name: 'Join your team' })).toBeVisible();
      await app.keyboard.press('Escape');
      // Two of the ways go behind More where they do not fit.
      await app.setViewportSize({ width: 820, height: 800 });
      await expect(app.getByRole('button', { name: 'Sync with OneDrive' })).toBeHidden();
      await app.getByRole('button', { name: 'More', exact: true }).click();
      await expect(app.getByRole('dialog', { name: 'Connect this device' })).toBeVisible();
      await app.keyboard.press('Escape');
      await app.setViewportSize({ width: 1440, height: 900 });
    }
    await app.getByRole('button', { name: 'Hide this' }).click();
    await expect(words).toBeHidden();
    await app.reload();
    await expect(app.getByText('Personal').first()).toBeVisible({ timeout: 30_000 });
    await expect(words).toBeHidden();
    const ways = await connectWays(app, phone);
    for (const way of [/^Join your team/, /^Sign in from another device/, /^Sync with OneDrive/]) await expect(ways.getByRole('button', { name: way })).toBeVisible();
  });

  test('joining takes it away', async ({ app, phone }) => {
    const space = await spaceWithInvite('Strip');
    await expect(app.getByText(/^Your notes are only on this/)).toBeVisible();
    await joinSpace(app, space.link, person('Selin'), phone);
    await expect(app.getByText(/^Your notes are only on this/)).toBeHidden();
  });
});

test('one with an account already is told so, and gets the other spaces there too', async ({ app, phone }) => {
  const first = await spaceWithInvite('Acme');
  const next = await spaceWithInvite('Northwind');
  const mert = person('Mert');
  await joinByLink(first.link, mert);
  await app.goto(`/?join=${encodeURIComponent(next.link)}`);
  const join = app.getByRole('dialog', { name: 'Join your team' });
  await join.getByRole('textbox', { name: 'Name' }).fill('Mert');
  await join.getByRole('textbox', { name: 'Email' }).fill(mert.email);
  await join.getByRole('textbox', { name: /password/i }).fill('not-the-password');
  await join.getByRole('button', { name: /^Join/ }).click();
  await expect(join.getByText(`${mert.email} has an account here already. Enter its password.`)).toBeVisible();
  await expect(join.getByRole('radio', { name: 'I have an account' })).toBeChecked();
  await expect(join.getByRole('textbox', { name: 'Name' })).toHaveCount(0);
  await join.getByRole('textbox', { name: /password/i }).fill(mert.password);
  await join.getByRole('button', { name: /^Join/ }).click();
  await app.getByRole('dialog', { name: 'Add a device' }).getByRole('button', { name: 'Later' }).click({ timeout: 20_000 });
  await browse(app, phone);
  await expect(row(app, first.name)).toBeVisible();
  await expect(row(app, next.name)).toBeVisible();
});

test('no account is made for an email without one under I have an account', async ({ app }) => {
  const space = await spaceWithInvite('Typo');
  await app.goto(`/?join=${encodeURIComponent(space.link)}`);
  const join = app.getByRole('dialog', { name: 'Join your team' });
  await join.getByRole('radio', { name: 'I have an account' }).click();
  await join.getByRole('textbox', { name: 'Email' }).fill(person('Nobody').email);
  await join.getByRole('textbox', { name: /password/i }).fill('whatever-it-is');
  await join.getByRole('button', { name: /^Join/ }).click();
  await expect(join.getByRole('alert')).toContainText('No account with this email');
});

test('a code signs another device in with every space, once', async ({ app, second, third, phone }) => {
  const space = await spaceWithInvite('Acme');
  const other = await spaceWithInvite('Northwind');
  const mert = person('Mert');
  await joinSpace(app, space.link, mert, phone);
  await joinByLink(other.link, mert);
  const link = await deviceLink(app, phone);

  // Put in the address of a page that is open: asked first, and Cancel changes nothing.
  await second.goto(link);
  const ask = second.getByRole('dialog', { name: phone ? 'Sign in on this phone' : 'Sign in on this computer' });
  await expect(ask.getByText(mert.email)).toBeVisible();
  await expect(second).toHaveURL(/\/$/);
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toHaveCount(0);

  await second.goto(link);
  await ask.getByRole('button', { name: 'Sign in as Mert' }).click();
  await expect(ask).toHaveCount(0, { timeout: 20_000 });
  await browse(second, phone);
  await expect(row(second, space.name)).toBeVisible({ timeout: 20_000 });
  await expect(row(second, other.name)).toBeVisible();

  // The device that showed it says so, and gives a new one for another.
  const add = app.getByRole('dialog', { name: 'Add a device' });
  await expect(add.getByText(/ is signed in$/)).toBeVisible({ timeout: 15_000 });
  await add.getByRole('button', { name: 'New code' }).click();
  await expect(add.getByText(/Works once, for \d+:\d\d more/)).toBeVisible();

  // Used already: nobody else gets in with it, and another code can be given.
  await third.goto(link);
  const used = third.getByRole('dialog', { name: /^Sign in on this/ });
  await expect(used.getByRole('alert')).toHaveText('This code was used already. Make a new one on your other device.');
  await used.getByRole('button', { name: 'Use another code' }).click();
  await expect(third.getByRole('textbox', { name: 'Link from your other device' })).toBeVisible();
});

// A code brings every space its window names: one removed from the device before too, and one not
// there though the device is signed in, as after a sign-in cut short.
test('a code brings the spaces removed from the device before, signed in to it or not', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Acme');
  const other = await spaceWithInvite('Northwind');
  const mert = person('Mert');
  await joinSpace(app, space.link, mert, phone);
  await joinByLink(other.link, mert);
  const entries = () => second.evaluate(() => (JSON.parse(localStorage.getItem('scrawl.spaces') ?? '[]') as { id: string }[]).map((each) => each.id).sort());
  const both = [space.id, other.id].sort();
  const ask = second.getByRole('dialog', { name: /^Sign in on this/ });

  await second.evaluate((ids) => localStorage.setItem('scrawl.spacesRemoved', JSON.stringify(ids)), both);
  await second.goto(await deviceLink(app, phone));
  await ask.getByRole('button', { name: 'Sign in as Mert' }).click();
  await expect.poll(entries, { timeout: 20_000 }).toEqual(both);
  await expect(ask).toHaveCount(0);

  if (phone) await phoneSettings(second);
  else await second.getByRole('button', { name: 'Settings', exact: true }).click();
  await second.getByRole('button', { name: /^Spaces/ }).first().click();
  await second.getByRole('button').filter({ hasText: other.name }).filter({ visible: true }).last().click();
  if (phone) await second.getByRole('button', { name: 'More' }).click();
  await second.getByRole(phone ? 'menuitem' : 'button', { name: phone ? 'Remove from this phone' : 'Remove from this device' }).click();
  await second.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect.poll(entries).toEqual([space.id]);

  await app.reload();
  const link = await deviceLink(app, phone);
  await second.goto(link);
  await expect(ask.getByText(`Not here yet: ${other.name}.`)).toBeVisible();
  await ask.getByRole('button', { name: 'Add here' }).click();
  await expect.poll(entries, { timeout: 20_000 }).toEqual(both);
  await expect(ask).toHaveCount(0);
  await browse(second, phone);
  await expect(row(second, other.name)).toBeVisible({ timeout: 20_000 });

  // The window that brings them closes once they are all in.
  await expect(second.getByRole('dialog')).toHaveCount(0, { timeout: 20_000 });

  // With all of them here there is nothing left to do.
  await second.goto(link);
  await expect(ask.getByText('This device is signed in as Mert already.')).toBeVisible();
  await expect(ask.getByRole('button', { name: 'Add here' })).toHaveCount(0);
});

// The spaces go on coming after Cancel; done, they do not close what was opened meanwhile.
test('a window opened while the spaces come stays open once they are here', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Acme');
  await joinSpace(app, space.link, person('Mert'), phone);
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await second.route(`${SERVER}/api/v1/spaces`, async (route) => {
    await held;
    await route.continue();
  });
  await second.goto(await deviceLink(app, phone));
  await second.getByRole('button', { name: 'Sign in as Mert' }).click();
  await second.getByRole('dialog', { name: 'Signed in' }).getByRole('button', { name: 'Cancel' }).click();
  const link = await app.evaluate(() => `${location.origin}/#device=localhost/none`);
  await second.goto(link);
  const ask = second.getByRole('dialog', { name: /^Sign in on this/ });
  await expect(ask).toBeVisible();
  release();
  await expect.poll(() => second.evaluate(() => localStorage.getItem('scrawl.spaces') ?? ''), { timeout: 20_000 }).toContain(space.id);
  await second.waitForTimeout(1000);
  await expect(ask).toBeVisible();
});

test('a device signed in as someone else is left as it is', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Acme');
  await joinSpace(app, space.link, person('Mert'), phone);
  const link = await deviceLink(app, phone);
  const elif = person('Elif');
  await joinSpace(second, (await spaceWithInvite('Elsewhere')).link, elif, phone);
  await second.goto(link);
  const ask = second.getByRole('dialog', { name: /^Sign in on this/ });
  await expect(ask.getByRole('alert')).toContainText(`as ${elif.email}. Sign out there first`);
});

test('a pasted link signs in', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Acme');
  await joinSpace(app, space.link, person('Mert'), phone);
  const link = await deviceLink(app, phone);
  await (await connectWays(second, phone)).getByRole('button', { name: /^Sign in from another device/ }).click();
  const from = second.getByRole('dialog', { name: phone ? 'Another device' : 'Sign in from another device' });
  const field = from.getByRole('textbox', { name: 'Link from your other device' });
  await field.fill('https://example.com/nothing');
  await expect(from.getByRole('alert')).toBeVisible();
  await expect(from.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();
  await field.fill(link);
  await from.getByRole('button', { name: 'Sign in', exact: true }).click();
  await second.getByRole('button', { name: 'Sign in as Mert' }).click();
  await browse(second, phone);
  await expect(row(second, space.name)).toBeVisible({ timeout: 20_000 });
});

test('on an iPhone, the Home Screen gets the link: the manifest starts at it, and at Scrawl without one', async ({ browser }) => {
  const context = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage();
  const manifest = () => page.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href);
  const startOf = (href: string) => (JSON.parse(decodeURIComponent(href.slice(href.indexOf(',') + 1))) as { start_url: string }).start_url;
  for (const link of [`${WEB}/#device=${SERVER}/nothing`, `${WEB}/?join=${encodeURIComponent(`${SERVER}/join/nothing`)}`]) {
    await page.goto('about:blank');
    await page.goto(link);
    expect(startOf(await manifest())).toBe(link);
  }
  await page.goto('about:blank');
  await page.goto(WEB);
  expect(await manifest()).toBe(`${WEB}/manifest.webmanifest`);
  await context.close();
});
