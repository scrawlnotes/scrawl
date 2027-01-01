import { type Page } from '@playwright/test';
import { browse, expect, joinSpace, test } from '../fixtures';
import { invite, joinByLink, makeAdmin, person, SERVER, spaceWithInvite } from '../server';

// The invite's own page (design/join-once.md): joining there, then Scrawl opened from it signed in;
// its code for a phone; and a forgotten password, asked for there and answered on the server's page.
test.describe.configure({ timeout: 120_000 });
test.use({ actionTimeout: 10_000 });

/** The link of the code for a phone, read from the page's QR code as a camera does. */
const qrLink = (page: Page, web: Page) =>
  page.locator('.phone svg').evaluate((svg) => ({ path: svg.querySelector('path')!.getAttribute('d')!, size: (svg as SVGSVGElement).viewBox.baseVal.width })).then((qr) =>
    web.evaluate(async ({ path, size }) => {
      const at = '/node_modules/jsqr/dist/jsQR.js';
      await import(at);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 480;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, 480, 480);
      context.translate(40, 40);
      context.scale(400 / size, 400 / size);
      context.fillStyle = '#000';
      context.fill(new Path2D(path));
      return (window as unknown as { jsQR: (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null }).jsQR(context.getImageData(0, 0, 480, 480).data, 480, 480)!.data;
    }, qr),
  );

test('someone new joins on the invite’s page, and Scrawl opens from it signed in', async ({ app, second, third, phone }) => {
  const space = await spaceWithInvite('Acme');
  const mert = person('Mert');
  await second.goto(space.link);
  await expect(second.getByRole('heading', { name: `Olive Owner invited you to ${space.name}` })).toBeVisible();
  await second.getByRole('textbox', { name: 'Name' }).fill(mert.name);
  await second.getByRole('textbox', { name: 'Email' }).fill(mert.email);
  await second.getByLabel(/password/i).fill(mert.password);
  await second.getByRole('button', { name: `Join ${space.name}` }).click();
  await expect(second.getByRole('heading', { name: `You are in ${space.name}` })).toBeVisible();
  await expect(second.getByText('signed in as Mert')).toBeVisible();
  // Loaded again, as on coming back from installing, it is the same page.
  await second.reload();
  await expect(second.getByRole('heading', { name: `You are in ${space.name}` })).toBeVisible();

  if (!phone) {
    await expect(second.getByText(/^Only for you\. Works once, for \d+:\d\d more$/)).toBeVisible();
    const link = await qrLink(second, app);
    expect(link).toContain(`${SERVER}/install#`);
    await third.goto(link);
    await expect(third.getByRole('heading', { name: `You are in ${space.name}` })).toBeVisible();
    await expect(second.getByText(/^Opened on /)).toBeVisible({ timeout: 15_000 });
    await second.getByRole('button', { name: 'New code' }).click();
    await expect(second.getByText(/^Only for you/)).toBeVisible();
    // Used once: nobody else gets in with it.
    await app.goto(link);
    await expect(app.getByRole('heading', { name: 'This code was used already' })).toBeVisible();
  }

  await second.locator('a[data-open="web"]').click();
  await second.getByRole('button', { name: 'Sign in as Mert' }).click({ timeout: 30_000 });
  await expect(second.getByRole('dialog')).toHaveCount(0, { timeout: 20_000 });
  await browse(second, phone);
  await expect(second.getByText(space.name, { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 });
});

test('an email with an account goes to its password, and a forgotten one is asked for and set anew', async ({ app, second, phone }) => {
  const space = await spaceWithInvite('Forgot');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  await makeAdmin(ada.email);
  const mert = person('Mert');
  await joinByLink(await invite(space.id), mert);

  await second.goto(await invite(space.id));
  await second.getByRole('textbox', { name: 'Name' }).fill('Mert');
  await second.getByRole('textbox', { name: 'Email' }).fill(mert.email);
  await second.getByLabel(/password/i).fill('not-the-password');
  await second.getByRole('button', { name: /^Join/ }).click();
  await expect(second.getByText(`${mert.email} has an account here already. Enter its password.`)).toBeVisible();
  await expect(second.getByRole('radio', { name: 'I have an account' })).toBeChecked();
  await expect(second.getByRole('textbox', { name: 'Name' })).toHaveCount(0);

  await second.getByRole('button', { name: 'Forgot password?' }).click();
  await expect(second.getByRole('textbox', { name: 'Email' })).toHaveValue(mert.email);
  await second.getByRole('button', { name: 'Ask for a link' }).click();
  await expect(second.getByText(`If ${mert.email} has an account here, whoever runs this server was told.`)).toBeVisible();

  // Who runs the server: the notification opens its page, with the request.
  await app.evaluate((href) => new BroadcastChannel('scrawl-clicks').postMessage({ type: 'open-chat', href, id: `${Math.random()}` }), `scrawl:server/${encodeURIComponent(SERVER)}`);
  const row = app.locator(phone ? '.rb-rep' : '.st-li', { hasText: mert.email }).filter({ has: app.getByRole('button', { name: 'Dismiss' }) });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await app.evaluate(() => {
    navigator.clipboard.writeText = (text) => ((document.documentElement.dataset.copied = text), Promise.resolve());
  });
  await row.getByRole('button', { name: 'Copy link' }).click();
  await expect(row.getByRole('button', { name: 'Copied' })).toBeVisible();
  const link = await app.evaluate(() => document.documentElement.dataset.copied!);

  await second.goto(link);
  await expect(second.getByRole('heading', { name: `A new password for ${mert.email}` })).toBeVisible();
  await second.getByLabel(/password/i).fill('a-new-long-password');
  await second.getByRole('button', { name: 'Set password' }).click();
  await expect(second.getByRole('heading', { name: 'Your new password is set' })).toBeVisible();
  const id = (await joinByLink(await invite(space.id), { ...mert, password: 'a-new-long-password' })).id;
  expect(id).toBeTruthy();
  await app.reload();
  await expect(row).toHaveCount(0);
});
