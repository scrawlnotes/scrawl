import { BOARD_EXT } from './board';
import { COLLECTION_FILE, loadSchema, saveSchema } from './collection';
import { basename, dirname, type VaultFs } from './fs';
import { LangError, type Token, tokenize } from './lang';
import { applyChanges, movedBy, type TextChange } from './links';
import { calledAs, parseRules, pathNamed, RULES_FILE, rulesPath } from './rules';
import { TASK_LIST_EXT } from './tasks';

// Rules say what they read and write by its name, as a person calls it: add("Activities", …).
// When what is called so is renamed or moved, the rules that mean it say its new name. Only the
// texts that name a collection, a board, a list or a folder of saved replies are looked at, as the
// language reads them; a button's words and the comments stay, and so does a file it cannot read.

/** What a space has that rules name, by path. */
interface Named {
  collections: string[];
  boards: string[];
  lists: string[];
  folders: string[];
}

/** A text of the rules that names something: where it is, and what it may name. */
type Place = Token & { k: 'str'; of: readonly (keyof Named)[] };

const NAMES: { [fn: string]: readonly (keyof Named)[] } = { add: ['collections'], find: ['collections'], linked: ['collections'], card: ['boards'], cards: ['boards'], task: ['lists'] };

/** The texts that name something in `tokens`: the first of a call of the rules' own functions, and those at a place in `asked`. */
function placesIn(tokens: readonly Token[], asked: ReadonlyMap<number, Place['of']> = new Map()): Place[] {
  return tokens.flatMap((token, i): Place[] => {
    if (token.k === 'tpl') return token.parts.flatMap((part) => (typeof part === 'string' ? [] : placesIn(tokenize(part.src, part.at), asked)));
    if (token.k !== 'str') return [];
    const [dot, fn, open] = [tokens[i - 3], tokens[i - 2], tokens[i - 1]];
    const called = open?.k === 'op' && open.v === '(' && fn?.k === 'id' && !(dot?.k === 'op' && dot.v === '.') ? NAMES[fn.v] : undefined;
    const of = asked.get(token.at) ?? called;
    return of ? [{ ...token, of }] : [];
  });
}

/** The same of a rules file, with what its buttons' questions name. */
function placesInRules(src: string): Place[] {
  const asked = new Map<number, Place['of']>();
  for (const ask of parseRules(src).actions.flatMap((action) => action.ask ?? [])) {
    if (ask.collectionAt !== undefined) asked.set(ask.collectionAt, ask.type === 'link' ? ['collections', 'boards'] : ['collections']);
    if (ask.snippetsAt !== undefined) asked.set(ask.snippetsAt, ['folders']);
  }
  return placesIn(tokenize(src), asked);
}

/** Everything of a space that rules name, by path, found by its files' names alone. */
async function namedIn(fs: VaultFs, dir = '', out: Named = { collections: [], boards: [], lists: [], folders: [] }): Promise<Named> {
  for (const entry of await fs.list(dir)) {
    if (entry.name.startsWith('.') || entry.name.startsWith('_')) continue;
    if (entry.kind === 'file') {
      if (entry.name.endsWith(BOARD_EXT)) out.boards.push(entry.path);
      else if (entry.name.endsWith(TASK_LIST_EXT)) out.lists.push(entry.path);
    } else if ((await fs.list(entry.path)).some((e) => e.name === COLLECTION_FILE)) out.collections.push(entry.path);
    else {
      out.folders.push(entry.path);
      await namedIn(fs, entry.path, out);
    }
  }
  return out;
}

/**
 * After what was at `from` went to `to`, moved or renamed, alone or a folder with everything in it:
 * the rules, and the defaults that find records, that named it or what is in it name it as it is
 * called now; by its path where its name alone would be something else.
 */
export async function renameInRules(fs: VaultFs, from: string, to: string): Promise<void> {
  const now = await namedIn(fs);
  const moved = movedBy([{ from, to }]);
  const back = movedBy([{ from: to, to: from }]);
  const was = (path: string) => back(path) ?? path;
  for (const dir of now.collections) {
    const followed = (src: string, places: readonly Place[]): string => {
      const changes = places.flatMap((place): TextChange[] => {
        const all = place.of.flatMap((kind) => now[kind]);
        // Saved replies are in a folder beside the collection, never in one elsewhere.
        const beside = place.of.includes('folders');
        const before = all.map(was).filter((path) => !beside || dirname(path) === dirname(was(dir)));
        const after = all.filter((path) => !beside || dirname(path) === dirname(dir));
        const meant = pathNamed(before, place.v, was(dir));
        if (!meant) return [];
        const target = moved(meant) ?? meant;
        if (pathNamed(after, place.v, dir) === target) return [];
        const name = [calledAs(target), target].find((each) => pathNamed(after, each, dir) === target);
        const quote = src[place.at]!;
        return name === undefined ? [] : [{ from: place.at, to: place.end, insert: quote + name.replace(/["'\\]/g, (c: string) => (c === quote || c === '\\' ? `\\${c}` : c)) + quote }];
      });
      return changes.length > 0 ? applyChanges(src, changes) : src;
    };
    const read = (src: string, places: (src: string) => Place[]): string => {
      try {
        return followed(src, places(src));
      } catch (error) {
        if (error instanceof LangError) return src;
        throw error;
      }
    };
    if ((await fs.list(dir)).some((e) => e.name === RULES_FILE)) {
      const src = await fs.readText(rulesPath(dir));
      const next = read(src, placesInRules);
      if (next !== src) await fs.writeText(rulesPath(dir), next);
    }
    const schema = await loadSchema(fs, dir).catch(() => null);
    // One that cannot be read keeps its defaults; the others still follow.
    if (!schema) continue;
    const fields = schema.fields.map((field) => {
      if (typeof field.default !== 'string' || !field.default.startsWith('=')) return field;
      const next = `=${read(field.default.slice(1), (src) => placesIn(tokenize(src)))}`;
      return next === field.default ? field : { ...field, default: next };
    });
    if (fields.some((field, i) => field !== schema.fields[i])) await saveSchema(fs, dir, { ...schema, fields });
  }
}
