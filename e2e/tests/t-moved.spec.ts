import { Agent, get } from 'node:http';
import { expect, type Page, test } from '@playwright/test';
import { WEB } from '../playwright.config';
import { createNote } from '../fixtures';

// The address before scrawlwork.com (apps/web/src/moved.ts), stood in for by this run's own app.
const OLD = 'https://app.scrawlnotes.com';
const NEW = 'https://app.scrawlwork.com';
const COMING = 'The new address';

// Dev gives the app's modules one by one, hundreds at once: a few connections, each used again.
const agent = new Agent({ keepAlive: true, maxSockets: 16 });
const ofApp = (path: string) =>
  new Promise<{ status: number; contentType: string; body: Buffer }>((resolve, reject) =>
    get(WEB + path, { agent, headers: { accept: path.startsWith('/?') || path === '/' ? 'text/html' : '*/*' } }, (answer) => {
      const parts: Buffer[] = [];
      answer.on('data', (part: Buffer) => parts.push(part)).on('error', reject);
      answer.on('end', () => resolve({ status: answer.statusCode!, contentType: answer.headers['content-type'] ?? '', body: Buffer.concat(parts) }));
    }).on('error', reject),
  );

async function oldAddress(page: Page) {
  await page.route(`${OLD}/**`, async (route) => {
    const { pathname, search } = new URL(route.request().url());
    await route.fulfill(await ofApp(pathname + search));
  });
  await page.route(`${NEW}/**`, (route) => route.fulfill({ contentType: 'text/html', body: `<h1>${COMING}</h1>` }));
}

const strip = (page: Page, phone: boolean) => page.getByText(phone ? 'Scrawl moved to scrawlwork.com' : 'Scrawl has moved to scrawlwork.com');

test('at the address before, a device with nothing on it goes to the new one with its link', async ({ page }) => {
  await oldAddress(page);
  const code = '/#device=notes.example.com/aB-_9';
  await page.goto(OLD + code);
  await expect(page.getByRole('heading', { name: COMING })).toBeVisible();
  expect(page.url()).toBe(NEW + code);

  await page.goto(`${OLD}/meet#notes.example.com/abc`);
  await expect(page.getByRole('heading', { name: COMING })).toBeVisible();
  expect(page.url()).toBe(`${NEW}/meet#notes.example.com/abc`);
});

test('at the address before, whoever wrote something sees one strip, and whoever wrote nothing goes', async ({ page }, info) => {
  const phone = info.project.name === 'phone';
  await oldAddress(page);
  // The app was open here once, with nothing written.
  await page.addInitScript(() => localStorage.setItem('scrawl.seenBefore', '1'));
  const join = `/?join=${encodeURIComponent('https://notes.example.com/join/abc')}`;
  await page.goto(OLD + join);
  await expect(page.getByRole('heading', { name: COMING })).toBeVisible({ timeout: 30_000 });
  expect(page.url()).toBe(NEW + join);

  // Something is written by an app that does not leave, as from the Home Screen.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('browser')) return;
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
  });
  await page.goto(OLD);
  await expect(strip(page, phone)).toBeVisible({ timeout: 30_000 });
  await createNote(page, phone, 'Stays here');
  await page.evaluate(() => sessionStorage.setItem('browser', '1'));

  await page.goto(`${OLD}/?again`);
  await expect(strip(page, phone)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(phone ? 'Notes not synced stay here' : 'Notes not synced stay in this browser, at this address.')).toBeVisible();
  await expect(page.getByText(/Your notes are only on this/)).toHaveCount(0);
  await expect(page.getByText('Add to Home Screen')).toHaveCount(0);
  const open = page.getByRole('link', { name: phone ? /^Scrawl moved/ : 'Open new address' });
  await expect(open).toHaveAttribute('href', NEW);

  // Closed for now; there again the next time the app opens.
  await page.getByRole('button', { name: 'Hide this' }).click();
  await expect(strip(page, phone)).toHaveCount(0);
  await page.reload();
  await expect(strip(page, phone)).toBeVisible({ timeout: 30_000 });
});
