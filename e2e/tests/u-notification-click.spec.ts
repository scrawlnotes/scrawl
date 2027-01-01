import { type Locator, type Page } from '@playwright/test';
import { browse, expect, joinSpace, phoneSettings, test } from '../fixtures';
import { agentOf, inGeneral, invite, joinByLink, person, SERVER, spaceWithInvite } from '../server';

// A notification tapped while Scrawl is open, wherever it is and whatever is open over it, opens
// what it is of (design/notifications.md 6). The click itself is the system's: what push-sw.js says
// to the app for it is said here.
test.describe.configure({ timeout: 60_000 });
test.use({ actionTimeout: 10_000 });

const tapNotification = (page: Page, href: string) =>
  page.evaluate((href) => new BroadcastChannel('scrawl-clicks').postMessage({ type: 'open-chat', href, id: `${Math.random()}` }), href);

/** A space with a message, a card and a task in it, each with its notification's link. */
async function withWork(app: Page, phone: boolean) {
  const space = await spaceWithInvite('Notices');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  const ben = await joinByLink(await invite(space.id), person('Ben'));
  const message = await inGeneral(ben.token, space.id, ['Lunch at noon?']);
  const agent = await agentOf(ada);
  await agent('create', { space: space.name, kind: 'board', name: 'Roadmap' });
  const made = await agent('save_card', { space: space.name, board: 'Roadmap', title: 'Fix the login', assignee: 'me' });
  await agent('create', { space: space.name, kind: 'tasks', name: 'Launch' });
  const added = await agent('save_task', { space: space.name, list: 'Launch', title: 'Call the dentist' });
  const { card } = JSON.parse(made) as { card: { id: string } };
  const { task } = JSON.parse(added) as { task: { id: string } };
  return {
    message: `scrawl:chat/${encodeURIComponent(SERVER)}/${encodeURIComponent(message.chat)}/${message.id}`,
    card: `scrawl:item/card/${space.id}/Roadmap.board.json?id=${card.id}`,
    task: `scrawl:item/task/${space.id}/Launch.tasks.json?id=${task.id}`,
  };
}

const spaces = async (page: Page) => {
  await phoneSettings(page);
  await page.getByRole('button', { name: /^Spaces/ }).last().click();
  await expect(page.getByRole('heading', { name: 'Spaces', level: 1 })).toBeVisible();
};

/** Where the phone is as the notification is tapped. */
const places: { name: string; go: (page: Page) => Promise<void> }[] = [
  { name: 'on Spaces', go: spaces },
  {
    name: "on Spaces, the card's board looked at before",
    go: async (page) => {
      await browse(page, true);
      await page.getByRole('button', { name: /^Roadmap/ }).first().click();
      await expect(page.getByText('Fix the login').last()).toBeVisible();
      await spaces(page);
    },
  },
  {
    name: 'on Spaces, Add space open over it',
    go: async (page) => {
      await spaces(page);
      await page.getByRole('button', { name: 'Add space' }).click();
      await expect(page.getByRole('dialog', { name: 'Add space' })).toBeVisible();
    },
  },
  {
    name: 'with Create open',
    go: async (page) => {
      await browse(page, true);
      await page.getByRole('button', { name: 'Create' }).last().click();
      await expect(page.getByRole('dialog', { name: 'Create' })).toBeVisible();
    },
  },
  {
    name: 'with a menu open',
    go: async (page) => {
      await browse(page, true);
      await page.getByRole('button', { name: /^Roadmap/ }).first().click({ button: 'right' });
      await expect(page.getByRole('menu')).toBeVisible();
    },
  },
  {
    name: 'on Tasks, a card open over it',
    go: async (page) => {
      await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Tasks' }).click();
      await page.getByText('Fix the login').first().click();
      await expect(page.locator('.card-page')).toBeVisible();
    },
  },
];

for (const { name, go } of places)
  test(`a notification tapped opens what it is of: ${name}`, async ({ app, phone }) => {
    test.skip(!phone, 'The phone’s pages and sheets.');
    const work = await withWork(app, phone);
    const notices: { of: string; href: string; opens: (page: Page) => Locator }[] = [
      { of: 'a message', href: work.message, opens: (page) => page.locator('.mb-page.top').getByText('Lunch at noon?', { exact: true }) },
      { of: 'a card', href: work.card, opens: (page) => page.locator('.card-page .mb-page.top').getByText('Fix the login').first() },
      { of: 'a task', href: work.task, opens: (page) => page.getByRole('dialog').getByText('Call the dentist').first() },
      { of: 'what is due today', href: 'scrawl:today', opens: (page) => page.locator('.mb-page.top').getByRole('heading', { name: 'Tasks', level: 1 }) },
      { of: 'an agent that stopped', href: 'scrawl:agents', opens: (page) => page.locator('.mb-page.top').getByRole('heading', { name: 'Agents', level: 1 }) },
    ];
    for (const { of, href, opens } of notices)
      await test.step(of, async () => {
        await app.reload();
        await browse(app, phone);
        await expect(app.getByRole('button', { name: /^Roadmap/ }).first()).toBeVisible({ timeout: 20_000 });
        await go(app);
        await tapNotification(app, href);
        await expect.soft(opens(app), of).toBeVisible();
        // Nothing over it: a tap would reach it.
        await opens(app).click({ trial: true, timeout: 5_000 }).catch((error) => expect.soft(String(error), of).toBe(''));
      });
  });
