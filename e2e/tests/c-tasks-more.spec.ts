import { type Page } from '@playwright/test';
import { browse, expect, test, undoInNotice, vaultFile } from '../fixtures';

interface Saved {
  title: string;
  priority: number;
  parent: string | null;
  section?: string | null;
  labels?: string[];
  id: string;
  order: number;
}

async function openInbox(page: Page, phone: boolean) {
  await browse(page, phone);
  await page.getByRole('button', { name: /^Inbox( \d+)?$/ }).first().click();
}

const composerOf = (page: Page, phone: boolean) => (phone ? page.getByRole('dialog', { name: 'Add task' }) : page.locator('main'));

async function openComposer(page: Page, phone: boolean) {
  const composer = composerOf(page, phone);
  const opener = phone ? page.getByRole('button', { name: 'Create', exact: true }).last() : page.getByRole('button', { name: '+ Add task', exact: true });
  if (!(await composer.getByRole('textbox', { name: 'Task name' }).isVisible())) await opener.click();
  return composer;
}

const add = (page: Page, phone: boolean) => composerOf(page, phone).getByRole('button', { name: phone ? 'Add' : 'Add task', exact: true }).last().click();

/** The Inbox's tasks as written. */
async function inbox(page: Page): Promise<{ tasks: Saved[]; sections: { id: string; name: string }[] }> {
  const text = await vaultFile(page, 'Inbox.tasks.json');
  const saved = text ? JSON.parse(text) : {};
  // A list with no section yet is written without `sections`.
  return { tasks: saved.tasks ?? [], sections: saved.sections ?? [] };
}
/** Titles in the order the list shows them: by `order`. */
const ordered = (tasks: Saved[]) => [...tasks].sort((a, b) => a.order - b.order).map((task) => task.title);
const titled = async (page: Page, title: string) => (await inbox(page)).tasks.find((task) => task.title === title);

test('a task added with Priority 1 is saved with it', async ({ app, phone }) => {
  await openInbox(app, phone);
  const composer = await openComposer(app, phone);
  await composer.getByRole('textbox', { name: 'Task name' }).fill('Renew passport');
  await composer.getByRole('button', { name: 'Priority' }).click();
  await app.getByRole('menuitem', { name: /Priority 1/ }).or(app.getByRole('option', { name: /Priority 1/ })).first().click();
  await add(app, phone);
  await expect.poll(async () => (await titled(app, 'Renew passport'))?.priority).toBe(1);
});

test('a label typed in the composer is made and put on the task', async ({ app, phone }) => {
  await openInbox(app, phone);
  const composer = await openComposer(app, phone);
  await composer.getByRole('textbox', { name: 'Task name' }).fill('Buy paint');
  await composer.getByRole('button', { name: 'Labels' }).click();
  await app.getByRole('combobox', { name: 'Find or create a label' }).or(app.getByPlaceholder('Find or create a label')).first().fill('home');
  await app.getByText('Create “home”').click();
  if (phone) await app.getByRole('dialog', { name: /^Labels/ }).getByRole('button', { name: 'Close' }).click();
  else await app.keyboard.press('Escape');
  await add(app, phone);
  await expect.poll(async () => (await titled(app, 'Buy paint'))?.labels).toEqual(['home']);
});

test('a subtask added in a task is saved under it', async ({ app, phone }) => {
  await openInbox(app, phone);
  await openComposer(app, phone);
  await composerOf(app, phone).getByRole('textbox', { name: 'Task name' }).fill('Move house');
  await add(app, phone);
  await app.keyboard.press('Escape');
  // A computer's row has it among its actions, shown on hover; a phone's task page has it under the task.
  if (phone) await app.getByText('Move house', { exact: true }).first().click();
  else await app.getByText('Move house', { exact: true }).first().hover();
  await app.getByRole('button', { name: 'Add subtask' }).first().click();
  await app.getByRole('textbox', { name: /Subtask name|Task name/ }).last().fill('Book the van');
  await app.keyboard.press('Enter');
  await expect.poll(async () => {
    const parent = await titled(app, 'Move house');
    return (await titled(app, 'Book the van'))?.parent === parent?.id && !!parent;
  }).toBe(true);
});

test('a section added to a list is saved in it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await openInbox(app, phone);
  await app.getByRole('button', { name: 'Add section' }).first().click();
  await app.getByRole('textbox', { name: 'Section name' }).fill('Errands');
  await app.keyboard.press('Enter');
  await expect.poll(async () => (await inbox(app)).sections.map((section) => section.name)).toEqual(['Errands']);
});

/** The Inbox with a task in no section and a section Errands; the rail of its sections. */
async function withErrands(page: Page) {
  await openInbox(page, false);
  await openComposer(page, false);
  await composerOf(page, false).getByRole('textbox', { name: 'Task name' }).fill('Call mom');
  await add(page, false);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add section' }).first().click();
  await page.getByRole('textbox', { name: 'Section name' }).fill('Errands');
  await page.keyboard.press('Enter');
  const rail = page.getByRole('navigation', { name: 'Sections' });
  await expect(rail.getByRole('button', { name: /^Errands/ })).toBeVisible();
  return rail;
}

test('a section picked in the rail shows its tasks, a task added there goes in it, and All names its section', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const rail = await withErrands(app);
  await rail.getByRole('button', { name: /^Errands/ }).click();
  await expect(app.getByText('Call mom', { exact: true })).toHaveCount(0);
  await openComposer(app, false);
  await composerOf(app, false).getByRole('textbox', { name: 'Task name' }).fill('Buy milk');
  await add(app, false);
  await app.keyboard.press('Escape');
  await expect.poll(async () => {
    const { tasks, sections } = await inbox(app);
    return tasks.find((task) => task.title === 'Buy milk')?.section === sections.find((section) => section.name === 'Errands')?.id;
  }).toBe(true);
  await rail.getByRole('button', { name: /^All/ }).click();
  await expect(app.getByText('Call mom', { exact: true })).toBeVisible();
  await expect(app.locator('[data-row="task"]').filter({ hasText: 'Buy milk' }).getByText('Errands', { exact: true })).toBeVisible();
});

test('a task dragged onto a section in the rail goes into it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const rail = await withErrands(app);
  const task = app.getByText('Call mom', { exact: true }).first();
  await task.hover();
  const grip = (await app.locator('[data-row="task"]').filter({ has: task }).getByTitle('Drag to move').boundingBox())!;
  const errands = (await rail.getByRole('button', { name: /^Errands/ }).boundingBox())!;
  await app.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await app.mouse.down();
  await app.mouse.move(errands.x + 20, errands.y + errands.height / 2, { steps: 10 });
  await app.mouse.up();
  await expect.poll(async () => {
    const { tasks, sections } = await inbox(app);
    return tasks.find((each) => each.title === 'Call mom')?.section === sections.find((section) => section.name === 'Errands')?.id;
  }).toBe(true);
});

test('an open task’s bar moves it to another section and deletes it', async ({ app, phone }) => {
  test.skip(phone, 'A phone’s task opens as a sheet with all of these.');
  await withErrands(app);
  const errands = async () => {
    const { tasks, sections } = await inbox(app);
    return tasks.find((task) => task.title === 'Call mom')?.section === sections.find((section) => section.name === 'Errands')?.id;
  };
  await app.getByText('Call mom', { exact: true }).first().click();
  const bar = app.locator('.edit-bar');
  await bar.getByRole('button', { name: 'Inbox', exact: true }).click();
  await app.getByRole('option', { name: /^Errands/ }).click();
  await expect.poll(errands).toBe(true);
  await app.getByText('Call mom', { exact: true }).first().click();
  await bar.getByRole('button', { name: 'Delete', exact: true }).click();
  await app.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(async () => (await inbox(app)).tasks.some((task) => task.title === 'Call mom')).toBe(false);
});

test('an empty add box closes on a click elsewhere, one with a name does not', async ({ app, phone }) => {
  test.skip(phone, 'A phone adds in a sheet of its own.');
  await openInbox(app, false);
  const name = composerOf(app, false).getByRole('textbox', { name: 'Task name' });
  await openComposer(app, false);
  await app.locator('.th b').click();
  await expect(name).toBeHidden();
  await openComposer(app, false);
  await name.fill('Water plants');
  await app.locator('.th b').click();
  await expect(name).toBeVisible();
});

test('a task dragged above another goes before it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await openInbox(app, phone);
  for (const name of ['Alpha', 'Beta']) {
    await openComposer(app, phone);
    await composerOf(app, phone).getByRole('textbox', { name: 'Task name' }).fill(name);
    await add(app, phone);
  }
  await app.keyboard.press('Escape');
  await expect.poll(async () => ordered((await inbox(app)).tasks)).toEqual(['Alpha', 'Beta']);
  // By the grip that shows on the row's left as the pointer is over it, to the top of Alpha's row.
  const beta = app.getByText('Beta', { exact: true }).first();
  await beta.hover();
  const grip = app.locator('[data-row="task"]').filter({ has: beta }).getByTitle('Drag to move');
  // Straight up, to the top of Alpha's row: a drop further right would put it under the task above, as a subtask.
  const gripBox = (await grip.boundingBox())!;
  const alphaBox = (await app.locator('[data-row="task"]').filter({ has: app.getByText('Alpha', { exact: true }) }).boundingBox())!;
  await app.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await app.mouse.down();
  await app.mouse.move(gripBox.x + gripBox.width / 2, alphaBox.y + 2, { steps: 10 });

  await app.mouse.up();
  await expect.poll(async () => ordered((await inbox(app)).tasks)).toEqual(['Beta', 'Alpha']);
});

async function addWith(page: Page, phone: boolean, title: string, label: string) {
  const composer = await openComposer(page, phone);
  await composer.getByRole('textbox', { name: 'Task name' }).fill(title);
  await composer.getByRole('button', { name: 'Labels' }).click();
  await page.getByRole('combobox', { name: 'Find or create a label' }).or(page.getByPlaceholder('Find or create a label')).first().fill(label);
  await page.getByText(`Create “${label}”`).click();
  if (phone) await page.getByRole('dialog', { name: /^Labels/ }).getByRole('button', { name: 'Close' }).click();
  else await page.keyboard.press('Escape');
  await add(page, phone);
  if (phone) await page.keyboard.press('Escape');
}

test('a label starred in Labels is in Favorites, and opens its tasks there', async ({ app, phone }) => {
  await openInbox(app, phone);
  await addWith(app, phone, 'Buy paint', 'home');
  await expect.poll(async () => (await titled(app, 'Buy paint'))?.labels).toEqual(['home']);
  // Labels opens from the label picker; nothing is in Favorites until the person stars it.
  await expect(app.getByText('Favorites', { exact: true })).toHaveCount(0);
  const composer = await openComposer(app, phone);
  await composer.getByRole('button', { name: 'Labels' }).last().click();
  if (phone) {
    await app.getByRole('dialog', { name: /^Labels/ }).getByRole('button', { name: 'Edit labels' }).click();
    // Labels opens over the task being added, which waits under it.
    await app.getByRole('button', { name: /^home/ }).last().click();
    await app.getByRole('dialog', { name: 'Label' }).getByRole('button', { name: 'Add to favorites' }).click();
    await expect(app.getByRole('dialog', { name: 'Label' }).getByRole('button', { name: 'Remove from favorites' })).toBeVisible();
    await app.getByRole('dialog', { name: 'Label' }).getByRole('button', { name: 'Cancel' }).click();
  } else {
    await app.getByRole('button', { name: 'Edit labels…' }).click();
    const labels = app.getByRole('dialog', { name: 'Labels' });
    await labels.getByRole('button', { name: 'Add to favorites' }).click();
    await expect(labels.getByRole('button', { name: 'Remove from favorites' })).toBeVisible();
    await labels.getByRole('button', { name: 'Close' }).click();
    await app.keyboard.press('Escape');
  }
  // Starred, it is in Favorites, on a computer's sidebar and on a phone's Browse, and opens its tasks.
  await browse(app, phone);
  if (phone) {
    // Labels left, the task being added is back: it is put away.
    await app.locator('.mb-sheet-back').last().click({ position: { x: 20, y: 20 } });
    await expect(app.getByRole('dialog', { name: 'Add task' })).toHaveCount(0);
  }
  await expect(app.getByText('Favorites', { exact: true }).first()).toBeVisible();
  await app.getByRole('button', { name: /^home/ }).first().click();
  await expect(app.getByText('Buy paint', { exact: true }).first()).toBeVisible();
});

test('a task’s Activity says who worked on it', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  await openInbox(app, phone);
  await openComposer(app, phone);
  await composerOf(app, phone).getByRole('textbox', { name: 'Task name' }).fill('File taxes');
  await add(app, phone);
  await app.keyboard.press('Escape');
  await app.getByText('File taxes', { exact: true }).first().click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Activity…' }).click();
  const activity = app.getByRole('dialog', { name: 'Activity' });
  // Made just now: You under Worked on, and nothing that mattered yet (made is not one).
  await expect(activity.getByText('Worked on')).toBeVisible();
  await expect(activity.getByText(/You/).first()).toBeVisible();
  await expect(activity.getByText('Nothing yet.')).toBeVisible();
});

test('Add task in Tasks starts in the list a task was last added to from there, and in Inbox once that list is gone', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s + in Tasks starts from the same place (design/new-task-place.md 3.1).');
  await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
  await app.getByRole('option', { name: /Task list/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New task list' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Errands');
  await dialog.getByRole('button', { name: 'Create' }).click();
  const openAdding = async () => {
    await app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
    await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  };
  const main = app.locator('main');
  await openAdding();
  await main.getByRole('textbox', { name: 'Task name' }).fill('Buy stamps');
  await main.getByRole('button', { name: 'List: Inbox' }).click();
  await app.getByRole('option', { name: /^Errands/ }).click();
  await main.getByRole('button', { name: 'Add task', exact: true }).last().click();
  await expect.poll(async () => (await vaultFile(app, 'Errands.tasks.json')) ?? '').toContain('Buy stamps');
  // Kept on this device: after a reload too.
  await app.reload();
  await openAdding();
  await expect(main.getByRole('button', { name: 'List: Errands' })).toBeVisible();
  await app.keyboard.press('Escape');
  await app.getByRole('button', { name: /^Errands/ }).first().click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Delete' }).click();
  await app.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect.poll(() => vaultFile(app, 'Errands.tasks.json')).toBeNull();
  await openAdding();
  await expect(main.getByRole('button', { name: 'List: Inbox' })).toBeVisible();
});

test('a repeat, a time, a length and a priority typed in a name are lit, go to the task and leave its name; × keeps the words', async ({ app, phone }) => {
  await openInbox(app, phone);
  const composer = await openComposer(app, phone);
  await composer.getByRole('textbox', { name: 'Task name' }).fill('Standup every weekday 10am for 15m p2');
  await expect(composer.locator('.tt-mark mark')).toHaveText(['every weekday', '10am', 'for 15m', 'p2']);
  await composer.getByRole('button', { name: 'Remove priority' }).click();
  await expect(composer.locator('.tt-mark mark')).toHaveText(['every weekday', '10am', 'for 15m']);
  await add(app, phone);
  await expect.poll(async () => await titled(app, 'Standup p2')).toMatchObject({ time: '10:00', duration: 15, recurrence: 'every weekday', priority: 4 });
});

test('# in a name sends the task to another list, and the notice says where it went with Show', async ({ app, phone }) => {
  test.skip(phone, 'The phone’s quick add says it in its sheet, with no button.');
  await app.getByRole('tablist').getByRole('button', { name: '+', exact: true }).click();
  await app.getByRole('option', { name: /Task list/ }).click();
  const dialog = app.getByRole('dialog', { name: 'New task list' });
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Roadmap');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  const main = app.locator('main');
  const name = main.getByRole('textbox', { name: 'Task name' });
  await name.fill('Review fri #road');
  await app.getByRole('listbox', { name: 'Task lists' }).getByRole('option', { name: /^Roadmap/ }).click();
  await expect(name).toHaveValue('Review fri ');
  await expect(main.getByRole('button', { name: 'List: Roadmap' })).toBeVisible();
  await main.getByRole('button', { name: 'Add task', exact: true }).last().click();
  await expect.poll(async () => (await vaultFile(app, 'Roadmap.tasks.json')) ?? '').toContain('Review');
  // Typed on today, it went to Friday: said, with Show, which lights its row.
  await expect(app.getByText(/Review added to .+ · Roadmap/)).toBeVisible();
  await app.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(app.locator('.task.found')).toContainText('Review');
});

test('Today’s summary sums up the day under Tasks’ title, and its parts open what they say', async ({ app, phone }) => {
  test.skip(phone, 'The phone has the same line under its title, tried at phone size.');
  await app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  const brief = app.locator('.brief');
  await expect(brief).toHaveText(/^Nothing planned for today\. (Tomorrow: .+|Nothing planned for tomorrow yet)\.$/);
  await app.getByRole('button', { name: '+ Add task', exact: true }).click();
  const main = app.locator('main');
  await main.getByRole('textbox', { name: 'Task name' }).fill('Plan the week p1');
  await main.getByRole('button', { name: 'Add task', exact: true }).last().click();
  // A few tasks by name, a P1 marked beside it.
  await expect(brief).toHaveText(/^1 task today: Plan the week \(P1\)\.$/);
  await app.getByRole('tab', { name: 'Calendar' }).click();
  await brief.getByRole('button', { name: '1 task', exact: true }).click();
  await expect(app.getByRole('tab', { name: 'List', selected: true })).toBeVisible();
  await app.getByRole('checkbox', { name: 'Complete Plan the week' }).click();
  // Once it is done, tomorrow.
  await expect(brief).toHaveText(/^Done for today\. (Tomorrow: .+|Nothing planned for tomorrow yet)\.$/);
});

// A board whose card an agent left in Review with a question, due today; and one for today in Todo (design/agent-tickets.md 3).
async function withReview(page: Page) {
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const me = JSON.parse(await (await (await (await root.getDirectoryHandle('.scrawl')).getFileHandle('me.json')).getFile()).text()).id as string;
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const agent = { by: 'Claude Code (TEST-PC)', byId: `${me}:pc` };
    const card = (id: string, key: number, title: string, column: string, timeline: object[]) => ({
      id, key, title, column, order: 0, priority: 4, due: today, assignee: { id: agent.byId, name: agent.by }, created: ago(30), updated: ago(5), completed: null, timeline,
    });
    const board = {
      version: 1,
      prefix: 'ROA',
      nextKey: 3,
      columns: [
        { id: 'todo', name: 'Todo', kind: 'active' },
        { id: 'review', name: 'Review', kind: 'review' },
        { id: 'done', name: 'Done', kind: 'done' },
      ],
      cards: [
        card('a', 1, 'Invite link expiry', 'review', [
          { id: 't1', at: ago(6), ...agent, kind: 'comment', text: 'One week or 30 days?' },
          { id: 't2', at: ago(5), ...agent, kind: 'move', from: 'todo', to: 'review' },
        ]),
        card('b', 2, 'Pricing page', 'todo', []),
      ],
    };
    const out = await (await root.getFileHandle('Roadmap.board.json', { create: true })).createWritable();
    await out.write(JSON.stringify(board));
    await out.close();
  });
  await page.reload();
}

test('a card left in Review waits on you, first in Tasks and not again on its day; its box finishes it', async ({ app, phone }) => {
  await withReview(app);
  if (phone) await app.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Tasks' }).click();
  else await app.getByRole('button', { name: 'Tasks', exact: true }).first().click();
  const waiting = app.getByText(/^Waiting on you/);
  await expect(waiting).toBeVisible({ timeout: 15_000 });
  await expect(app.getByRole('button', { name: '1 card waits on you' })).toBeVisible();
  const box = app.getByRole('checkbox', { name: 'Move Invite link expiry to done' });
  // Once, with who left it and what they said; the other card of today stays on its day.
  await expect(box).toHaveCount(1);
  await expect(app.getByText('One week or 30 days?')).toBeVisible();
  await expect(app.getByText('Claude Code (TEST-PC)').first()).toBeVisible();
  await expect(app.getByRole('checkbox', { name: 'Move Pricing page to done' })).toBeVisible();

  const columnOf = async () => JSON.parse((await vaultFile(app, 'Roadmap.board.json')) ?? '{"cards":[]}').cards.find((card: { id: string }) => card.id === 'a')?.column;
  await box.click();
  await expect(waiting).toBeHidden();
  await expect.poll(columnOf).toBe('done');
  // Undo puts it back as it was: still the agent's, still its words.
  await undoInNotice(app).click();
  await expect(app.getByText('One week or 30 days?')).toBeVisible();
  await expect.poll(columnOf).toBe('review');
});
