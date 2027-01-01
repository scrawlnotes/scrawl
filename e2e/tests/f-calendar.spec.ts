import { type Page } from '@playwright/test';
import { expect, phoneSettings, test, vaultFile } from '../fixtures';

async function openSettings(page: Page, phone: boolean, section: string) {
  if (phone) await phoneSettings(page);
  else await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`^${section}`) }).first().click();
}

async function openTasks(page: Page, phone: boolean) {
  if (phone) await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Tasks' }).click();
  else await page.getByRole('button', { name: 'Tasks', exact: true }).first().click();
}

async function openCalendar(page: Page, phone: boolean) {
  if (phone) await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Calendar' }).click();
  else await page.locator('.side').getByRole('button', { name: 'Calendar', exact: true }).click();
}

test("Outlook's meetings of today show in Tasks once it is connected", async ({ app, phone }) => {
  await openSettings(app, phone, 'Calendars');
  await app.getByRole('button', { name: 'Connect Outlook Calendar' }).click();
  // Dev's Outlook is a fake one, with a meeting called Acme demo today.
  await expect(app.getByText('test@example.com').first()).toBeVisible();
  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Tasks' }).click();
  else {
    await app.keyboard.press('Escape');
    await openTasks(app, phone);
  }
  await expect(app.getByText('Acme demo').first()).toBeVisible({ timeout: 15_000 });
});

test('a day is not said to be empty while its events are still being read', async ({ app, phone }) => {
  test.skip(!phone, 'On a computer a day has no such words.');
  await app.addInitScript(() => {
    localStorage.setItem('scrawl.googleAccount', JSON.stringify({ name: 'test@gmail.com', email: 'test@gmail.com' }));
    // Dev's Google answers after 300 ms: here, as slowly as a phone's first reading.
    const wait = window.setTimeout.bind(window);
    window.setTimeout = ((run: () => void, ms?: number) => wait(run, ms === 300 ? 4000 : ms)) as typeof window.setTimeout;
    new MutationObserver(() => {
      if (document.body?.innerText.includes('Nothing on this day')) (window as { saidEmpty?: boolean }).saidEmpty = true;
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await app.reload();
  await openCalendar(app, phone);
  await expect(app.getByText('Reading your calendars…')).toBeVisible();
  await expect(app.getByText('Pilates').first()).toBeVisible({ timeout: 15_000 });
  await expect(app.getByText('Reading your calendars…')).toHaveCount(0);
  expect(await app.evaluate(() => (window as { saidEmpty?: boolean }).saidEmpty ?? false)).toBe(false);
});

test('a task for today is on today in the calendar', async ({ app, phone }) => {
  await openTasks(app, phone);
  if (phone) await app.getByRole('button', { name: 'Create', exact: true }).last().click();
  else await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  const composer = phone ? app.getByRole('dialog', { name: 'Add task' }) : app.locator('main');
  await composer.getByRole('textbox', { name: 'Task name' }).fill('Pay rent');
  await composer.getByRole('button', { name: phone ? 'Add' : 'Add task', exact: true }).last().click();
  await app.keyboard.press('Escape');
  await openCalendar(app, phone);
  await expect(app.getByRole('button', { name: /Pay rent/ }).first()).toBeVisible();

  // Filter's Show leaves the tasks out for who does not want them there; the device keeps it.
  await app.getByRole('button', { name: /^Filter/ }).first().click();
  const show = app.getByRole('dialog', { name: 'Filter' }).getByRole(phone ? 'button' : 'menuitemcheckbox', { name: 'Tasks and cards' });
  await show.click();
  if (phone) await app.getByRole('dialog', { name: 'Filter' }).getByRole('button', { name: 'Close' }).click();
  else await app.keyboard.press('Escape');
  await expect(app.getByRole('button', { name: /Pay rent/ })).toHaveCount(0);
  await app.reload();
  await openCalendar(app, phone);
  await expect(app.getByRole('button', { name: 'Show everything' })).toBeVisible();
  await expect(app.getByRole('button', { name: /Pay rent/ })).toHaveCount(0);
  await app.getByRole('button', { name: 'Show everything' }).click();
  await expect(app.getByRole('button', { name: /Pay rent/ }).first()).toBeVisible();
  // Tasks is the list alone, whatever Calendar shows.
  await openTasks(app, phone);
  await expect(app.locator('.th, .mb-page.top').getByRole('tab', { name: /^(List|Calendar|Day|Month)$/ })).toHaveCount(0);
  await expect(app.getByText('Pay rent').first()).toBeVisible();
});

test('a month with nothing says so, and leads to connecting a calendar', async ({ app, phone }) => {
  test.skip(phone, 'A phone says it on the day.');
  await openCalendar(app, phone);
  await expect(app.getByText(/^Nothing in \w+\./)).toBeVisible();
  await app.getByRole('button', { name: 'Connect Outlook or Google' }).click();
  await expect(app.getByRole('button', { name: 'Connect Outlook Calendar' })).toBeVisible();
});

test('the calendar opens on today at the hour of now, not at the morning (U7, U9)', async ({ app, phone }) => {
  if (phone) {
    // An empty day has no hours to open on.
    await openCalendar(app, phone);
    await expect(app.getByText('Nothing on this day.')).toBeVisible();
    await app.getByRole('button', { name: /^Add a task on/ }).click();
    const sheet = app.getByRole('dialog', { name: 'Add task' });
    await sheet.getByRole('textbox', { name: 'Task name' }).fill('Call at 23:00');
    await sheet.getByRole('button', { name: 'Add', exact: true }).click();
    await app.keyboard.press('Escape');
  } else {
    await openCalendar(app, phone);
    // A computer's calendar opens on Month; its hours are in Week and Day.
    await app.getByRole('tab', { name: 'Week', exact: true }).click();
  }
  const hours = app.locator(phone ? '.mb-hours' : '.tg-scroll');
  const line = hours.locator('.tg-now');
  await expect(line).toBeVisible();
  // The line of now is in the part of the hours on screen, whatever time it is.
  const [box, seen] = await Promise.all([line.boundingBox(), hours.boundingBox()]);
  expect(box!.y).toBeGreaterThanOrEqual(seen!.y);
  expect(box!.y).toBeLessThanOrEqual(seen!.y + seen!.height);
});

test("Google's events of today show in Tasks once it is connected", async ({ app, phone }) => {
  await openSettings(app, phone, 'Calendars');
  await app.getByRole('button', { name: 'Connect Google Calendar' }).click();
  // Dev's Google is a fake one, with Pilates today.
  await expect(app.getByText('test@gmail.com').first()).toBeVisible();
  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Tasks' }).click();
  else {
    await app.keyboard.press('Escape');
    await openTasks(app, phone);
  }
  await expect(app.getByText('Pilates').first()).toBeVisible({ timeout: 15_000 });
});

test('a task dragged to another day in the month moves to that day', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await openTasks(app, phone);
  await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  await app.locator('main').getByRole('textbox', { name: 'Task name' }).fill('Pay rent');
  await app.locator('main').getByRole('button', { name: 'Add task', exact: true }).last().click();
  await app.keyboard.press('Escape');
  await openCalendar(app, phone);
  // The day after today, as this computer's calendar has it.
  const tomorrow = await app.evaluate(() => {
    const day = new Date();
    day.setDate(day.getDate() + 1);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
  // The task in today's box, not its name in Today's summary over the calendar.
  await app.locator('.cd[data-day]').getByText('Pay rent', { exact: true }).first().dragTo(app.locator(`.cd[data-day="${tomorrow}"]`));
  await expect
    .poll(async () => JSON.parse((await vaultFile(app, 'Inbox.tasks.json')) ?? '{"tasks":[]}').tasks.find((task: { title: string }) => task.title === 'Pay rent')?.due)
    .toBe(tomorrow);
});
