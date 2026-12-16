import { browse, expect, joinSpace, test } from '../fixtures';
import { agentOf, person, spaceFile, spaceWithInvite } from '../server';

test.describe.configure({ timeout: 90_000 });

test("a note an agent writes in the person's space opens in their app within seconds", async ({ app, phone }) => {
  const space = await spaceWithInvite('Agent');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);

  const call = await agentOf(ada);
  await call('write', { space: space.name, path: 'Standup.md', text: 'Written by the agent' });

  await browse(app, phone);
  const note = app.getByRole('button', { name: 'Standup', exact: true });
  await expect(note).toBeVisible({ timeout: 20_000 });
  await note.click();
  await expect(app.locator('[contenteditable="true"]').first()).toContainText('Written by the agent');
});

test("a task an agent adds shows in the person's list, made by the agent", async ({ app, phone }) => {
  const space = await spaceWithInvite('Agent');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);

  const call = await agentOf(ada, 'Claude');
  await call('create', { space: space.name, kind: 'tasks', name: 'Launch' });
  await call('save_task', { list: 'Launch', space: space.name, title: 'Draft the announcement' });

  await browse(app, phone);
  const list = app.getByRole('button', { name: /^Launch( \d+)?$/ });
  await expect(list).toBeVisible({ timeout: 20_000 });
  await list.click();
  await expect(app.getByText('Draft the announcement')).toBeVisible({ timeout: 20_000 });
});

test("a message an agent sends its person comes as a direct message, under the agent's name", async ({ app, phone }) => {
  test.skip(phone, 'The phone’s own way: m-phone.spec.ts.');
  const space = await spaceWithInvite('Agent');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  const call = await agentOf(ada, 'Claude');
  await call('send_message', { to: 'me', text: 'The report is ready' });
  await app.getByRole('button', { name: 'Chat', exact: true }).click();
  await app.getByRole('button', { name: /Claude/ }).first().click({ timeout: 20_000 });
  await expect(app.getByText('The report is ready', { exact: true }).first()).toBeVisible();
});

test("a CRM an agent sets up in a shared space has each deal's next step, its company's deals, and only customers gone quiet", async ({ app, phone }) => {
  test.skip(phone, 'What is read of the files is the same on a phone.');
  const space = await spaceWithInvite('Agent');
  const ada = person('Ada');
  await joinSpace(app, space.link, ada, phone);
  const call = await agentOf(ada);
  const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  await call('create', { space: space.name, kind: 'app', name: 'CRM', currencies: ['USD'], templates: ['crm'] });
  for (const name of ['Acme', 'Borealis']) await call('save_record', { space: space.name, collection: 'Companies', values: { name } });
  await call('save_card', { space: space.name, board: 'Deals', title: 'Warehouse lifts', column: 'Proposal', assignee: 'me', values: { company: 'Acme' } });
  for (const company of ['Acme', 'Borealis']) await call('save_card', { space: space.name, board: 'Deals', title: `${company} pilot`, column: 'Won', values: { company } });
  await call('save_record', { space: space.name, collection: 'Activities', values: { name: 'Send the offer', type: 'Email', when: day(3), done: false, company: 'Acme', deal: 'Warehouse lifts' } });
  await call('save_record', { space: space.name, collection: 'Activities', values: { name: 'First call', type: 'Call', when: day(-5), done: true, company: 'Acme' } });

  // Until all its files have come the app is a folder like another, which a click only opens and closes.
  const menu = app.getByRole('tablist', { name: 'CRM' });
  await expect(async () => {
    await app.getByRole('complementary').getByRole('button', { name: /^CRM/ }).first().click();
    await expect(menu).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  // Both have won a deal; Acme was talked to 5 days ago, Borealis never.
  const quiet = app.getByRole('button', { name: /^Gone quiet/ });
  await expect(quiet).toContainText('Borealis', { timeout: 20_000 });
  await expect(quiet).not.toContainText('Acme');

  await menu.getByRole('tab', { name: 'Deals' }).click();
  const deal = app.locator('.kc', { hasText: 'Warehouse lifts' });
  await expect(deal).toContainText('Send the offer');
  await expect(app.getByText(/no next step/i)).toHaveCount(0);
  // Who it is given to is a round, as wide as it is high.
  const round = (await deal.locator('.whos .who:not(.bot)').boundingBox())!;
  expect(Math.abs(round.width - round.height)).toBeLessThan(1);

  await menu.getByRole('tab', { name: 'Companies' }).click();
  await app.getByRole('table', { name: 'Companies' }).getByText('Acme').click();
  await expect(app.getByRole('dialog').getByText('Warehouse lifts').first()).toBeVisible();

  // Its collection and its board renamed in the app, the deal keeps its next step and the company its deals.
  await app.keyboard.press('Escape');
  const side = app.getByRole('complementary');
  await side.getByRole('button', { name: /^CRM/ }).first().click({ button: 'right' });
  await app.getByRole('menuitem', { name: 'Show files' }).click();
  const rename = async (from: string, to: string) => {
    await side.getByRole('button', { name: new RegExp(`^${from}( \\d+)?$`) }).click({ button: 'right' });
    await app.getByRole('menuitem', { name: 'Rename' }).click();
    const dialog = app.getByRole('dialog', { name: 'Rename' });
    await dialog.getByRole('textbox').fill(to);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
  };
  await rename('Activities', 'Touchpoints');
  await rename('Deals', 'Sales pipeline');
  await menu.getByRole('tab', { name: 'Sales pipeline' }).click();
  await expect(deal).toContainText('Send the offer');
  await menu.getByRole('tab', { name: 'Companies' }).click();
  await app.getByRole('table', { name: 'Companies' }).getByText('Acme').click();
  await expect(app.getByRole('dialog').getByRole('button', { name: /Acme pilot/ }).first()).toBeVisible();
  // Its Log button writes into the collection by its new name.
  await app.getByRole('dialog').getByRole('button', { name: 'Log', exact: true }).click();
  const log = app.getByRole('dialog').last();
  await log.getByRole('textbox', { name: 'What was said' }).fill('They want a quote');
  await log.getByRole('button', { name: 'Log', exact: true }).click();
  await expect(app.getByRole('dialog', { name: 'Acme' }).getByText('They want a quote')).toBeVisible({ timeout: 20_000 });
  await app.keyboard.press('Escape');

  // The card moved in the app: the files it writes name each other from inside the space, where they are now.
  await menu.getByRole('tab', { name: 'Sales pipeline' }).click();
  await deal.click();
  await app.getByRole('dialog').getByRole('button', { name: 'Won', exact: true }).click();
  const board = async () => JSON.parse((await spaceFile(space.id, 'CRM/Sales pipeline.board.json')) ?? '{"columns":[],"cards":[]}');
  const columnOf = (b: { columns: { id: string; name: string }[]; cards: { title: string; column: string }[] }) => b.columns.find((c) => c.id === b.cards.find((each) => each.title === 'Warehouse lifts')?.column)?.name;
  await expect.poll(async () => columnOf(await board()), { timeout: 20_000 }).toBe('Won');
  const written = await board();
  expect([written.next.collection, ...written.blocks.map((b: { collection: string }) => b.collection)]).toEqual(['CRM/Touchpoints', 'CRM/Touchpoints', 'CRM/Touchpoints']);
  const companies = (await spaceFile(space.id, 'CRM/Companies/_collection.json'))!;
  expect(companies).toContain('"CRM/Sales pipeline.board.json"');
  expect(companies).not.toContain('"CRM/Deals.board.json"');
  expect(JSON.stringify(written) + companies).not.toContain('@sp-');
});
