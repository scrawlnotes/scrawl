import { type Card, givenTo, isAgent, isAgentId, ownerName, ownerOf, type Person, type PersonRef, refKey, refName, refOf, workersOf } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type CSSProperties, Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { faceText, PictureOr } from './ChatFaces';
import { pageBox, pageWindow } from './device';
import { Icon } from './Icon';

// Giving a task or a card to someone, after the Assign and Card assign views of
// design/mockups.html: the people of its space, found as they are typed, with Nobody first, and
// its agents under them; who it is given to shows on its row by a round initial and a first name.
// An agent shows as a square with its client's first letter, its name with whose it is after it,
// faint, wherever it shows (design/activity.md 4).

/** The people of a space beside the personal one, where tasks and cards are given to someone. */
export interface SpacePeople {
  /** What the space is called. */
  name: string;
  people: Person[];
  /** The user's id, said "you" in the list. */
  me?: string;
}

/** An agent's own row among a space's people, once it has written itself in. */
const rowOf = (id: string | undefined, people: Person[]) => (id ? people.find((person) => person.id === id) : undefined);

/**
 * Whose an agent is, by first name, as the screens show it after its name: "Kaan". None for a
 * person, and none for an agent the space's people do not have, whose name says it as written.
 */
export function ownerFirst(ref: { id?: string }, people: Person[] = []): string | undefined {
  const row = isAgentId(ref.id) ? rowOf(ref.id, people) : undefined;
  return row ? ownerName(row, people)?.split(/\s+/)[0] : undefined;
}

let myId: string | undefined;
/** Who uses the app, told by the app as it draws: their own work without a name is "You". */
export const setMyId = (id: string | undefined) => {
  myId = id;
};
const isMe = (ref: { id?: string }) => !!ref.id && ref.id === myId;
/** What a person without a name is called: You for the one using the app, else Unnamed. */
const unnamed = (ref: { id?: string }) => t(isMe(ref) ? 'settings.you' : 'settings.unnamed');

/** What someone given a task is called now: an agent with whose it is; Unnamed for a person without a name. */
export function assigneeLabel(ref: PersonRef, people: Person[] = []): string {
  const name = refName(ref, people) ?? unnamed(ref);
  const owner = ownerFirst(ref, people);
  return owner ? `${name} · ${owner}` : name;
}

/** The letter someone shows by: a person's initial, an agent's client's; `?` for one without a name. */
export const initialOf = (ref: PersonRef, people: Person[] = []) =>
  faceText(rowOf(ref.id, people)?.agent?.client ?? refName(ref, people) ?? (isMe(ref) ? t('settings.you') : undefined));

/** A round initial: of a person, or `?` for one without a name; an agent's is a square. */
export function Who({ id, name, agent = false }: { id?: string; name: string | undefined; agent?: boolean }) {
  return (
    <span className={agent ? 'who bot' : 'who'} aria-hidden="true">
      <PictureOr id={agent ? undefined : id}>{faceText(name)}</PictureOr>
    </span>
  );
}

/** The face of whoever a reference is: a person's round initial, an agent's square; `small` beside another on a card's face. */
export function WhoOf({ who, people = [], small = false }: { who: PersonRef; people?: Person[]; small?: boolean }) {
  return (
    <span className={`who${isAgentId(who.id) ? ' bot' : ''}${small ? ' sm' : ''}`} aria-hidden="true" title={small ? assigneeLabel(who, people) : undefined}>
      <PictureOr id={isAgentId(who.id) ? undefined : who.id}>{initialOf(who, people)}</PictureOr>
    </span>
  );
}

/** Someone's name as it shows: a person's, the first word alone with `first`; an agent's, with whose it is after it, faint. */
export function NameOf({ who, people = [], first = false }: { who: PersonRef; people?: Person[]; first?: boolean }) {
  const name = refName(who, people);
  const owner = ownerFirst(who, people);
  if (owner) {
    return (
      <>
        {name}
        <span className="of"> · {owner}</span>
      </>
    );
  }
  return <>{name ? (first && !isAgentId(who.id) ? name.split(/\s+/)[0] : name) : unnamed(who)}</>;
}

/** The name of someone given a task, as a row shows them: a person's first name, an agent's name and whose it is; Unnamed for one without a name. */
export function firstName(ref: PersonRef, people: Person[] = []): string {
  if (isAgentId(ref.id)) return assigneeLabel(ref, people);
  return refName(ref, people)?.split(/\s+/)[0] ?? unnamed(ref);
}

/** Who a task or a card is given to, on its row: their initial and first name; an agent's square, name and whose it is. */
export function AssigneeChip({ assignee, people }: { assignee: PersonRef; people?: Person[] }) {
  return (
    <span className="assignee" title={assigneeLabel(assignee, people ?? [])}>
      <WhoOf who={assignee} people={people} />
      <span>
        <NameOf who={assignee} people={people} first />
      </span>
    </span>
  );
}

/** Nodes joined as the language joins a list: `a, b and c`. */
export const joined = (nodes: ReactNode[]): ReactNode =>
  new Intl.ListFormat(locale(), { type: 'conjunction' }).formatToParts(nodes.map((_, i) => String(i))).map((part, i) => <Fragment key={i}>{part.type === 'element' ? nodes[Number(part.value)] : part.value}</Fragment>);

/** Several people's names as a line says them, each as it shows: "Ben and Kerem". */
export const NamesOf = ({ who, people, first = false }: { who: PersonRef[]; people?: Person[]; first?: boolean }) => joined(who.map((ref) => <NameOf who={ref} people={people} first={first} />));

/** The most faces shown side by side; how many more there are is said after them. */
const FACES = 3;

/** The faces of those a card is given to, side by side; their names as the pointer rests on them. */
export function Faces({ who, people = [] }: { who: PersonRef[]; people?: Person[] }) {
  return (
    <span className="faces" title={who.map((ref) => assigneeLabel(ref, people)).join(', ')}>
      {who.slice(0, FACES).map((ref) => (
        <WhoOf key={refKey(ref)} who={ref} people={people} />
      ))}
      {who.length > FACES && <span className="more">+{who.length - FACES}</span>}
    </span>
  );
}

/** Who a card is given to, on its row among tasks: their faces, and up to two of them their first names too. */
export function AssigneesChip({ who, people }: { who: PersonRef[]; people?: Person[] }) {
  if (who.length === 0) return null;
  return (
    <span className="assignee others">
      <Faces who={who} people={people} />
      {who.length < 3 && (
        <span>
          {who.map((ref, i) => (
            <Fragment key={refKey(ref)}>
              {i > 0 && ', '}
              <NameOf who={ref} people={people} first />
            </Fragment>
          ))}
        </span>
      )}
    </span>
  );
}

/** Several people with one ticked, or taken off when they were; Nobody takes everyone off. */
export function tickPerson(people: PersonRef[], person: PersonRef | null): PersonRef[] {
  if (!person) return [];
  const rest = people.filter((each) => refKey(each) !== refKey(person));
  return rest.length < people.length ? rest : [...people, person];
}

/**
 * Ticks several people in an open list: they are written once, as it closes in any way, so that one
 * ticked by mistake is not told. What changed of `given` while it was open stays: only who was
 * ticked and who was taken off here goes into it. `children` draws the list, which stays open.
 */
export function Ticking({ given, onGive, children }: { given: PersonRef[]; onGive: (people: PersonRef[]) => void; children: (list: { current: PersonRef[]; onPick: (person: PersonRef | null) => void }) => ReactNode }) {
  const [start] = useState(given);
  const [current, setCurrent] = useState(given);
  const last = useRef({ given, onGive, current });
  last.current = { given, onGive, current };
  useEffect(
    () => () => {
      const lacks = (list: PersonRef[]) => (ref: PersonRef) => !list.some((each) => refKey(each) === refKey(ref));
      const { given: now, onGive: give, current: ticked } = last.current;
      const off = start.filter(lacks(ticked));
      const added = ticked.filter(lacks(start));
      if (off.length + added.length > 0) give([...now.filter(lacks(off)), ...added.filter(lacks(now))]);
    },
    [start],
  );
  return children({ current, onPick: (person) => setCurrent((now) => tickPerson(now, person)) });
}

/** On a card's face: who it is given to, and before them a small square for each agent that worked on it, up to three. */
export function CardWho({ card, people = [] }: { card: Pick<Card, 'assignee' | 'coassignees' | 'workedOn'>; people?: Person[] }) {
  const who = givenTo(card);
  const agents = workersOf(card as Card)
    .filter((worker) => isAgentId(worker.id) && !who.some((ref) => ref.id === worker.id))
    .slice(0, 3);
  if (who.length + agents.length === 0) return null;
  return (
    <span className="whos">
      {agents.map((worker) => (
        <WhoOf key={worker.id} who={{ id: worker.id, name: worker.name }} people={people} small />
      ))}
      {who.length > 0 && <Faces who={who} people={people} />}
    </span>
  );
}

/** Whether a card has anything for its face's people: who it is given to, or an agent that worked on it. */
export const hasCardWho = (card: Pick<Card, 'assignee' | 'workedOn'>) => !!card.assignee || !!card.workedOn?.some((worker) => isAgentId(worker.id));

/** "Jonas Weber and Ayşe are inactive and not offered": the people a picker leaves out, by name. */
function inactiveNote(people: Person[]): string | null {
  const names = people.filter((person) => !person.active && !isAgent(person)).map((person) => person.name ?? t('settings.unnamed'));
  if (names.length === 0) return null;
  return t('people.inactive', { count: names.length, names: new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names) });
}

type Row = { nobody: true } | { person: Person };

/** Who can be given a task or a card: the user first, the others by name, those without one last; then the agents, the user's own first. */
export function givable(team: SpacePeople): { humans: Person[]; agents: Person[] } {
  const rank = (person: Person) => (person.id === team.me ? 0 : person.name ? 1 : 2);
  const whose = (agent: Person) => ownerName(agent, team.people) ?? '';
  const active = team.people.filter((person) => person.active);
  return {
    humans: active.filter((person) => !isAgent(person)).sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? '')),
    agents: active
      .filter((person) => isAgent(person))
      .sort((a, b) => Number(ownerOf(b.id) === team.me) - Number(ownerOf(a.id) === team.me) || whose(a).localeCompare(whose(b)) || (a.name ?? '').localeCompare(b.name ?? '')),
  };
}

/**
 * The people a task or a card can be given to, under the button that opened it: Nobody, then
 * the active people of its space, the user said "you", then its agents, each with whose it is,
 * the user's first; typed text finds them by name or email, an agent by whose it is too. The
 * arrows move through them, Enter or a click gives it, Esc closes. Under them, who is left out
 * for being inactive. With several in `current` each has a tick, and the list is left to its
 * opener to close (`Ticking`).
 */
export function PersonPicker({ anchor, team, current, width = 310, onPick, onClose }: {
  anchor: HTMLElement;
  team: SpacePeople;
  current: PersonRef | null | PersonRef[];
  width?: number;
  onPick: (assignee: PersonRef | null) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const several = Array.isArray(current);
  const picked = several ? current : current ? [current] : [];
  // The row the keys are on: at first the one given to now, Nobody when no one is.
  const [moved, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const q = typed.trim().toLowerCase();
  const whose = (agent: Person) => ownerName(agent, team.people) ?? '';
  const found = (person: Person) =>
    !q || [person.name ?? t('settings.unnamed'), person.email ?? '', isAgent(person) ? whose(person) : ''].some((text) => text.toLowerCase().includes(q));
  const offeredAll = givable(team);
  const humans = offeredAll.humans.filter(found);
  const agents = offeredAll.agents.filter(found);
  const offered = [...humans, ...agents];
  const rows: Row[] = [...(q ? [] : [{ nobody: true as const }]), ...offered.map((person) => ({ person }))];
  const given = (r: Row) => ('nobody' in r ? picked.length === 0 : picked.some((ref) => ref.id === r.person.id));
  const at = moved ?? Math.max(0, rows.findIndex(given));
  const pick = (row: Row | undefined) => {
    if (!row) return;
    onPick('nobody' in row ? null : refOf(row.person));
    if (!several) return;
    // The next one is looked for anew; without a search the keys stay on the row pressed.
    setTyped('');
    setAt(q ? null : rows.indexOf(row));
  };
  // Under the button, or over it when there is more room there.
  useLayoutEffect(() => {
    const button = pageBox(anchor);
    const page = pageWindow();
    const left = Math.max(8, Math.min(button.right - width, page.width - width - 8));
    const below = page.height - button.bottom;
    const over = below < 280 && button.top > below;
    // The list scrolls rather than go past the window's edge.
    const maxHeight = Math.min(380, page.height * 0.6, (over ? button.top : below) - 12);
    setPlace({ ...(over ? { bottom: page.height - button.top + 4 } : { top: button.bottom + 4 }), left, width, maxHeight });
  }, [anchor, width]);
  useEffect(() => {
    const away = (event: globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !anchor.contains(target)) close.current();
    };
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [anchor]);
  useEffect(() => {
    if (at > rows.length - 1) setAt(Math.max(0, rows.length - 1));
  }, [rows.length, at]);
  const row = (r: Row, i: number, label: ReactNode) => (
    <button
      key={'nobody' in r ? 'nobody' : r.person.id}
      type="button"
      role="option"
      aria-selected={i === at}
      aria-checked={several ? given(r) : undefined}
      tabIndex={-1}
      className={`rr${i === at ? ' at' : ''}${'person' in r && !r.person.name ? ' dim' : ''}${given(r) ? ' on' : ''}`}
      onMouseDown={(event) => event.preventDefault()}
      onMouseMove={() => i !== at && setAt(i)}
      onClick={() => pick(r)}
    >
      {label}
      {several && given(r) && <Icon name="check" />}
    </button>
  );
  const note = inactiveNote(team.people);
  return createPortal(
    <div ref={box} className="opt-list rpick ppick" role="listbox" aria-label={t('people.assign')} style={place ?? { opacity: 0 }}>
      <input
        autoFocus
        aria-label={t('people.find')}
        placeholder={t('people.find')}
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setAt(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') setAt(at >= rows.length - 1 ? 0 : at + 1);
          else if (event.key === 'ArrowUp') setAt(at <= 0 ? rows.length - 1 : at - 1);
          else if (event.key === 'Enter') pick(rows[at]);
          else if (event.key === 'Escape') onClose();
          else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      {rows.map((r, i) =>
        'nobody' in r ? (
          row(
            r,
            i,
            <>
              <span className="who none" aria-hidden="true" />
              <b>{t('people.nobody')}</b>
            </>,
          )
        ) : isAgent(r.person) ? (
          <div key={r.person.id} className="rg-list">
            {r.person === agents[0] && <div className="rg">{t('people.agents')}</div>}
            {row(
              r,
              i,
              <>
                <Who name={r.person.agent?.client ?? r.person.name} agent />
                <b>{r.person.name ?? r.person.agent?.client ?? t('agents.unnamedAgent')}</b>
                <small>{ownerOf(r.person.id) === team.me ? t('people.yours') : t('people.whose', { name: whose(r.person).split(/\s+/)[0] || t('card.someone') })}</small>
              </>,
            )}
          </div>
        ) : (
          <div key={r.person.id} className="rg-list">
            {r.person === humans[0] && <div className="rg">{t('people.in', { space: team.name })}</div>}
            {row(
              r,
              i,
              <>
                <Who id={r.person.id} name={r.person.name} />
                <b>{r.person.name ?? t('settings.unnamed')}</b>
                <small>{r.person.id === team.me ? t('settings.itsYou') : (r.person.email ?? '')}</small>
              </>,
            )}
          </div>
        ),
      )}
      {offered.length === 0 && q && <p className="rnone">{t('people.noneFound')}</p>}
      <p className="pnote">
        {agents.length > 0 || team.people.some(isAgent) ? t('people.everyoneAndAgents', { space: team.name }) : t('people.everyone', { space: team.name })}
        {note && ` ${note}`}
      </p>
    </div>,
    document.body,
  );
}
