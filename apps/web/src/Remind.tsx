import { type Given, givenTo, isAgentId, lastReminded, type PersonRef, remindable } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { firstName, NamesOf, type SpacePeople } from './People';

// Remind (design/notifications.md 4): on a card or a task given to someone else, not finished,
// in a space on a server, a press tells them; it can be pressed again an hour later, and says
// meanwhile how long ago it was. A card given to several reminds everyone but this person. Its line on the timeline: "Kaan reminded Mert".

export interface RemindState {
  /** Whom it reminds, by their first names; more than two by how many they are. */
  name: string;
  /** How long ago this person reminded them, the longest of them, while it is less than an hour; null when it can be pressed. */
  ago: number | null;
}

/** Remind on a card or a task, or null when it has none: given to no one, to this person or an agent alone, finished, or not in a space on a server. */
export function remindOf(item: Given & { timeline?: readonly { kind: string }[] }, team: SpacePeople | null, finished: boolean, onServer: boolean, now = Date.now()): RemindState | null {
  const me = team?.me;
  if (!onServer || finished || !me) return null;
  const others = givenTo(item).filter(({ id }) => id && id !== me && !isAgentId(id));
  if (others.length === 0) return null;
  const due = remindable(item, { id: me }, new Date(now));
  const whom = due.length > 0 ? due : others;
  const names = whom.map((ref) => firstName(ref, team.people));
  return {
    name: names.length > 2 ? t('count.people', { count: names.length }) : new Intl.ListFormat(locale(), { type: 'conjunction' }).format(names),
    ago: due.length > 0 ? null : Math.max(0, ...others.map((ref) => now - Date.parse(lastReminded(item.timeline, me, ref.id)!))),
  };
}

/** What it says: Remind Mert, or how long ago it was pressed. */
export function remindLabel(state: RemindState): string {
  if (state.ago === null) return t('remind.button', { name: state.name });
  const minutes = Math.floor(state.ago / 60_000);
  return minutes < 1 ? t('remind.justNow') : t('remind.ago', { count: minutes });
}

/** A reminder's line on a timeline: "reminded Mert", "reminded Mert and Ada". */
export function Reminded({ who, team }: { who: PersonRef[]; team: SpacePeople | null }) {
  return (
    <>
      {t('remind.reminded')}{' '}
      <b>
        <NamesOf who={who} people={team?.people} first />
      </b>
    </>
  );
}
