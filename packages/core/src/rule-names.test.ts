import { describe, expect, it } from 'vitest';
import { planApp } from './apps/build';
import { installApp } from './apps/install';
import { TEMPLATE_IDS } from './apps';
import { type Board, parseBoard } from './board';
import { addRecord, createCollection, loadCollection, loadSchema, moveCollection, renameCollection, saveSchema, type Schema } from './collection';
import { MemoryFs } from './fs';
import { renameInRules } from './rule-names';
import { ruleSpaceOf, rulesProblems } from './rules';
import { planAction } from './run';
import { rebaseBoard, rebaseSchema } from './spaces';
import { createBoard, renameFolder, renameItem } from './vault';

const setUp = async () => {
  const fs = new MemoryFs();
  for (const name of ['Companies', 'Activities', 'Notes', 'Trips']) await createCollection(fs, 'CRM', name, 'blank');
  await createBoard(fs, 'CRM', 'Deals', 'simple');
  await fs.writeText('CRM/Calls.tasks.json', '{"version":1,"tasks":[]}');
  await fs.writeText('CRM/Saved replies/Hello.md', 'Hello');
  return fs;
};
const RULES = `// Activities are what we did.
check(null, () => linked("Activities").length > 0, \`None of \${find("Activities").length} Activities\`)
action("Activities", {
  hint: "Activities",
  ask: {
    what: { label: "Activities", type: "link", collection: 'Activities' },
    deal: { label: "Deal", type: "link", collection: "Deals" },
    text: { label: "Text", type: "text", snippets: "Saved replies" },
  },
}, () => {
  add("Activities", { name: "Activities", collection: "Activities" })
  card("Deals", { title: "Deals" })
  task("Calls", { title: "Calls" })
})
`;

describe('what rules name, renamed', () => {
  it('lets a CRM’s Log write into its activities under their new name', async () => {
    let n = 0;
    const fs = new MemoryFs();
    await installApp(fs, planApp({ name: 'CRM', currencies: ['USD'], templates: [{ id: 'crm' }] }, { ids: () => `i${++n}` }));
    const acme = await addRecord(fs, await loadCollection(fs, 'CRM/Companies'), { values: { name: 'Acme' } });
    const before = await fs.readText('CRM/Companies/_rules.js');
    const to = await renameCollection(fs, 'CRM/Activities', 'Touchpoints');
    const log = async () => {
      const collections = await Promise.all(['Companies', 'People', 'Touchpoints'].map((name) => loadCollection(fs, `CRM/${name}`)));
      const boards = { 'CRM/Deals.board.json': parseBoard(await fs.readText('CRM/Deals.board.json')) };
      return planAction(collections[0]!.rules!, 'Log', 'CRM/Companies', acme.id, { collections, boards, lists: {}, today: '2026-12-16' }, { type: 'Call', when: '2026-12-16', said: 'Hi' });
    };
    await expect(log()).rejects.toThrow('Activities');
    await renameInRules(fs, 'CRM/Activities', to);
    expect((await log()).changes).toEqual([expect.objectContaining({ kind: 'add', dir: 'CRM/Touchpoints' })]);
    // Given its old name again, the rules are as they were, to the letter.
    await renameInRules(fs, to, await renameCollection(fs, to, 'Activities'));
    expect(await fs.readText('CRM/Companies/_rules.js')).toBe(before);
  });

  it('leaves the rules of every template without a mistake once each of its pieces has another name', async () => {
    const left: string[] = [];
    let n = 0;
    for (const id of TEMPLATE_IDS) {
      const fs = new MemoryFs();
      const plan = planApp({ name: 'App', currencies: ['USD'], templates: [{ id }] }, { ids: () => `i${++n}` });
      await installApp(fs, plan);
      const now = new Map<string, string>();
      for (const { path, kind } of plan.created) {
        if (kind !== 'collection' && kind !== 'board') continue;
        const to = kind === 'collection' ? await renameCollection(fs, path, `New ${++n}`) : await renameItem(fs, path, `New ${++n}`);
        now.set(path, to);
        await renameInRules(fs, path, to);
      }
      const renamed = (path: string) => now.get(path) ?? path;
      const schemas = new Map<string, Schema>();
      const boards: { [path: string]: Board } = {};
      for (const path of now.values()) {
        if (path.endsWith('.board.json')) boards[path] = rebaseBoard(parseBoard(await fs.readText(path)), renamed);
        else schemas.set(path, rebaseSchema(await loadSchema(fs, path), renamed));
      }
      const space = ruleSpaceOf([...schemas].map(([dir, schema]) => ({ dir, schema })), boards, []);
      const schemaOf = (path: string) => schemas.get(path) ?? (boards[path] && { fields: boards[path].fields ?? [] });
      for (const [dir, schema] of schemas) {
        const { rules } = await loadCollection(fs, dir);
        for (const p of rules ? rulesProblems(rules, { fields: schema.fields, schemaOf, dir }, space) : []) left.push(`${id} ${dir}:${p.line} ${p.message}`);
      }
    }
    expect(left).toEqual([]);
  }, 30_000);

  it('changes only the texts that name it: not a button’s words, a value or a comment', async () => {
    const fs = await setUp();
    await fs.writeText('CRM/Companies/_rules.js', RULES);
    await renameInRules(fs, 'CRM/Activities', await renameCollection(fs, 'CRM/Activities', `Kaan's "calls"`));
    await renameInRules(fs, 'CRM/Deals.board.json', await renameItem(fs, 'CRM/Deals.board.json', 'Pipeline'));
    await renameInRules(fs, 'CRM/Calls.tasks.json', await renameItem(fs, 'CRM/Calls.tasks.json', 'To call'));
    await renameInRules(fs, 'CRM/Saved replies', await renameFolder(fs, 'CRM/Saved replies', 'Answers'));
    const name = (await fs.list('CRM')).find((e) => e.name.startsWith('Kaan'))!.name;
    const quoted = (quote: string) => quote + name.replace(/["'\\]/g, (c) => (c === quote || c === '\\' ? `\\${c}` : c)) + quote;
    expect(await fs.readText('CRM/Companies/_rules.js')).toBe(
      RULES.replace('linked("Activities")', `linked(${quoted('"')})`)
        .replace('find("Activities")', `find(${quoted('"')})`)
        .replace("collection: 'Activities'", `collection: ${quoted("'")}`)
        .replace('add("Activities"', `add(${quoted('"')}`)
        .replace('collection: "Deals"', 'collection: "Pipeline"')
        .replace('card("Deals"', 'card("Pipeline"')
        .replace('task("Calls"', 'task("To call"')
        .replace('snippets: "Saved replies"', 'snippets: "Answers"'),
    );
  });

  it('leaves the rules that mean another one of the same name, and a file it cannot read', async () => {
    const fs = await setUp();
    await createCollection(fs, 'Shop', 'Activities', 'blank');
    await createCollection(fs, 'Shop', 'Orders', 'blank');
    await fs.writeText('Shop/Orders/_rules.js', 'check(null, () => find("Activities").length > 0, "None")\n');
    await fs.writeText('CRM/Notes/_rules.js', 'check(null, () => find("Activities").length > , "None")\n');
    const [shop, broken] = [await fs.readText('Shop/Orders/_rules.js'), await fs.readText('CRM/Notes/_rules.js')];
    await renameInRules(fs, 'CRM/Activities', await renameCollection(fs, 'CRM/Activities', 'Calls'));
    expect(await fs.readText('Shop/Orders/_rules.js')).toBe(shop);
    expect(await fs.readText('CRM/Notes/_rules.js')).toBe(broken);
  });

  it('names it by its path where its name alone is another one’s', async () => {
    const fs = await setUp();
    const one = 'check(null, () => find("Activities").length > 0, "None")\n';
    await fs.writeText('CRM/Companies/_rules.js', one);
    await createCollection(fs, 'CRM/Old', 'Notes', 'blank');
    // Moved out of its folder, where its new name is another's beside the rules.
    const moved = await moveCollection(fs, 'CRM/Activities', 'Shop');
    await renameInRules(fs, 'CRM/Activities', moved);
    expect(await fs.readText('CRM/Companies/_rules.js')).toBe(one);
    await renameInRules(fs, moved, await renameCollection(fs, moved, 'Notes'));
    expect(await fs.readText('CRM/Companies/_rules.js')).toBe(one.replace('Activities', 'Shop/Notes'));
    // The folder it is in renamed, the path follows.
    await renameInRules(fs, 'Shop', await renameFolder(fs, 'Shop', 'Store'));
    expect(await fs.readText('CRM/Companies/_rules.js')).toBe(one.replace('Activities', 'Store/Notes'));
  });

  it('follows in a default that finds a record', async () => {
    const fs = await setUp();
    const schema = await loadSchema(fs, 'CRM/Notes');
    await saveSchema(fs, 'CRM/Notes', { ...schema, fields: [...schema.fields, { key: 'trip', label: 'Trip', type: 'link', collection: 'CRM/Trips', default: '=find("Trips").filter((t) => t.name != "Trips")[0]' }, { key: 'says', label: 'Says', type: 'text', default: 'Trips' }] });
    await renameInRules(fs, 'CRM/Trips', await renameCollection(fs, 'CRM/Trips', 'Journeys'));
    expect((await loadSchema(fs, 'CRM/Notes')).fields.slice(-2).map((f) => f.default)).toEqual(['=find("Journeys").filter((t) => t.name != "Trips")[0]', 'Trips']);
  });
});
