import { BOARD_EXT, KEYS_EXT, localPath, pathKey, type ServerRestriction, spaceOf, TASK_LIST_EXT } from '@scrawlnotes/core';
import { locale, type MessageKey, t } from '@scrawlnotes/i18n';
import { type CSSProperties, Fragment, type ReactNode, useState } from 'react';
import { accessSpaceOf, useAccessLists, useAccessPeople } from './access';
import { Face } from './ChatFaces';
import { isPhone } from './device';
import { ContextMenu, Dialog, type MenuItem } from './dialogs';
import { Icon, type IconName } from './Icon';
import { placeWords } from './items';
import { serverFailure } from './ServerConnect';
import { hostOf, serverAccount } from './servers';
import { overAll, Sheet } from './sheets';
import { ServerIcon } from './SyncViews';

// Access…: who sees a file or a folder in a shared space on a server (design/permissions.md 3.1,
// after the Yetki part of design/mockups.html). Everyone in the space, only you, or only the
// people picked among those who see where it is. Whoever set it up stays on its list for a member;
// the owner and admins take them off. Who gets it or loses it is said on their row, and who loses
// it above Save, as it is deleted from their devices. Clicking outside does not save. From Create
// it chooses for what is not made yet: no one gains or loses it, and Done goes back to Create.

/** What Access… is about, and where its space is on the server. */
export interface AccessTarget {
  place: { url: string; space: string };
  spaceName: string;
  /** Its path in the space, as the server has it. */
  path: string;
  icon: IconName;
  name: string;
  /** Under its name: "Folder in Acme", "New note in Acme › Sales". */
  where: string;
  /** Its own restriction; none while everyone sees it. */
  restriction?: ServerRestriction;
  /** The restrictions of the space as this person knows them: the folders it is in, for who sees where it is. */
  rules: readonly ServerRestriction[];
}

/** Who sees it: everyone who sees where it is (null), or a list, by account. */
export type AccessList = string[] | null;

type Choice = 'all' | 'you' | 'some';

/** The name of what a restriction is on, as a person reads it. */
const nameOfPath = (path: string) => [BOARD_EXT, TASK_LIST_EXT, KEYS_EXT, '.md'].reduce((name, ext) => (name.endsWith(ext) ? name.slice(0, -ext.length) : name), path.split('/').at(-1) ?? path);

/** People's names as a sentence has them, each in bold: "Elif Demir and Jonas Weber". */
function Names({ names }: { names: string[] }) {
  const parts = new Intl.ListFormat(locale(), { type: 'conjunction' }).formatToParts(names);
  return <>{parts.map((part, i) => (part.type === 'element' ? <b key={i}>{part.value}</b> : <Fragment key={i}>{part.value}</Fragment>))}</>;
}

/** A sentence with something in bold where `{names}` is in its message. */
function withBold(key: MessageKey, bold: ReactNode, values: Record<string, string | number> = {}): ReactNode {
  const [before, after] = t(key, { ...values, names: '\u0000' }).split('\u0000');
  return (
    <>
      {before}
      {bold}
      {after}
    </>
  );
}

export function AccessWindow({ target, fresh, onSaved, onClose }: {
  target: AccessTarget;
  /** From Create: who is chosen so far, and where the choice goes; nothing is saved on the server. */
  fresh?: { list: AccessList; onDone: (list: AccessList) => void; some?: boolean };
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { people, failed } = useAccessPeople(target.place);
  const phone = isPhone();
  const label = t('access.title');
  if (!people) {
    const text = failed ? serverFailure(failed, hostOf(target.place.url)) : t('access.asking');
    // On a phone drawn over everything: it opens over Create's and New app's sheets too.
    return phone ? (
      overAll(
        <Sheet label={label} className="mb-create pm-sheet" onClose={onClose}>
          <SheetHead label={label} onCancel={onClose} />
          <p className="mb-p pm-wait">{text}</p>
        </Sheet>,
      )
    ) : (
      <Dialog label={label} className="pm-dlg" onClose={onClose}>
        <Head target={target} onClose={onClose} />
        <p className={failed ? 'pm-fail' : 'pm-wait'}>{text}</p>
      </Dialog>
    );
  }
  return <Chooser target={target} fresh={fresh} people={people} phone={phone} onSaved={onSaved} onClose={onClose} />;
}

function Head({ target, onClose }: { target: AccessTarget; onClose: () => void }) {
  return (
    <div className="pm-h">
      <span className="pm-ic">
        <Icon name={target.icon} />
      </span>
      <span className="pm-t">
        <b>{target.name}</b>
        <small>{target.where}</small>
      </span>
      <button type="button" className="x" aria-label={t('dialog.close')} onClick={onClose}>
        ×
      </button>
    </div>
  );
}

function SheetHead({ label, onCancel, done }: { label: string; onCancel: () => void; done?: { text: string; off: boolean; run: () => void } }) {
  return (
    <div className="mb-sh three">
      <button type="button" className="cancel" onClick={onCancel}>
        {t('dialog.cancel')}
      </button>
      <b>{label}</b>
      {done ? (
        <button type="button" className={done.off ? 'ok off' : 'ok'} disabled={done.off} onClick={done.run}>
          {done.text}
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function Chooser({ target, fresh, people, phone, onSaved, onClose }: {
  target: AccessTarget;
  fresh?: { list: AccessList; onDone: (list: AccessList) => void; some?: boolean };
  people: NonNullable<ReturnType<typeof useAccessPeople>['people']>;
  phone: boolean;
  onSaved?: () => void;
  onClose: () => void;
}) {
  const { members, me, role } = people;
  const boss = role !== 'member';
  const named = new Map(members.map((each) => [each.id, each.name || each.email]));
  const nameOf = (id: string) => named.get(id) ?? t('access.someone');
  const youOr = (id: string) => (id === me ? t('access.youWord') : nameOf(id));
  // Who sees where it is: those on every list of the folders it is in, and everyone when there are none.
  const key = pathKey(target.path);
  const above = target.rules.filter((each) => key.startsWith(`${pathKey(each.path)}/`)).sort((a, b) => b.path.length - a.path.length);
  const offer = members.map((each) => each.id).filter((id) => above.every((each) => each.people.includes(id)));
  const rule = fresh ? undefined : target.restriction;
  const setBy = rule?.by ?? me;
  /** Who sees it as the window opens. */
  const was = fresh ? [] : (rule?.people ?? offer);
  const start = fresh ? (fresh.list ?? [me]) : (rule?.people ?? [me]);
  const [choice, setChoice] = useState<Choice>(() => {
    // Opened by the menu's Only these people…: on its people, whatever was chosen before.
    if (fresh?.some) return 'some';
    const list = fresh ? fresh.list : (rule?.people ?? null);
    if (!list) return 'all';
    return list.length === 1 && list[0] === me && setBy === me ? 'you' : 'some';
  });
  const [picked, setPicked] = useState<string[]>(start);
  // The rows stand where they stood as it opened: its setter, those on it, then the others.
  const [order] = useState(() => [...new Set([setBy, ...start, ...offer])].filter((id) => named.has(id) && (offer.includes(id) || start.includes(id))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const manager = members.find((each) => each.id === me)?.role === 'manager';
  // Opened to everyone by whoever set it up, the space's managers, the owner and admins.
  const canOpen = !rule || boss || me === rule.by || manager;
  // Only you is for whoever set it up, or sets it up now: for anyone else it would take the setter off.
  const offersYou = setBy === me;
  const list: AccessList = choice === 'all' ? null : choice === 'you' ? [me] : picked;
  const seers = list ?? offer;
  const gone = fresh ? [] : was.filter((id) => !seers.includes(id));
  const same = fresh ? false : list === null ? !rule : !!rule && list.length === rule.people.length && list.every((id) => rule.people.includes(id));
  const told = !fresh && boss && !!rule && !rule.people.includes(me) && !!list?.includes(me) ? rule.people.filter((id) => id !== me) : [];
  const nearest = above[0];
  const allLabel = nearest ? t('access.everyoneWhoSees', { name: nameOfPath(nearest.path) }) : t('access.everyoneIn', { space: target.spaceName });
  const allAbout = nearest
    ? new Intl.ListFormat(locale(), { type: 'conjunction' }).format(offer.map(youOr))
    : t('access.everyoneInAbout', { count: members.length, space: target.spaceName });
  const choices: { id: Choice; label: string; about: string; off?: boolean }[] = [
    { id: 'all', label: allLabel, about: allAbout, off: !canOpen },
    ...(offersYou ? [{ id: 'you' as const, label: t('access.onlyYou'), about: t('access.onlyYouAbout') }] : []),
    { id: 'some', label: t('access.onlyThese'), about: t('access.onlyTheseAbout') },
  ];
  // Whoever set it up stays on it for a member, and for anyone while it is being set up.
  const fixed = (id: string) => id === setBy && (!boss || !rule);
  const toggle = (id: string) => {
    if (fixed(id)) return;
    setPicked((now) => (now.includes(id) ? now.filter((each) => each !== id) : [...now, id]));
  };
  const everyoneElse = !nearest && gone.length > 2 && gone.length === offer.length - 1 && !gone.includes(me);
  const warn = gone.length > 0 && withBold('access.willLose', everyoneElse ? <b>{t('access.everyoneElse', { space: target.spaceName })}</b> : <Names names={gone.map(nameOf)} />, { name: target.name });
  const tell = told.length > 0 && withBold('access.told', <Names names={told.map(nameOf)} />, { count: told.length });
  const empty = choice === 'some' && picked.length === 0;
  const save = async () => {
    if (fresh) {
      fresh.onDone(list);
      return onClose();
    }
    setBusy(true);
    setError(null);
    try {
      const account = serverAccount(target.place.url);
      if (list === null) await account.openToEveryone(target.place.space, target.path);
      else await account.restrict(target.place.space, target.path, list);
      onSaved?.();
      onClose();
    } catch (failure) {
      setError(serverFailure(failure, hostOf(target.place.url)));
      setBusy(false);
    }
  };
  const off = busy || empty || same;
  const doneText = fresh ? t('access.done') : t('access.save');
  const why = !canOpen && <p className={phone ? 'mb-p' : 'pm-why'}>{t('access.why', { name: nameOf(rule!.by), space: target.spaceName })}</p>;
  const change = (id: string, on: boolean) => {
    const before = was.includes(id);
    return id === setBy ? 'setter' : fresh ? null : on && !before ? 'gain' : !on && before ? 'out' : null;
  };

  if (phone) {
    return overAll(
      <Sheet label={t('access.title')} className="mb-create pm-sheet" onClose={onClose}>
        <SheetHead label={t('access.title')} onCancel={onClose} done={{ text: doneText, off, run: () => void save() }} />
        <div className="pm-mbody">
          <div className="pm-mhd">
            <Icon name={target.icon} />
            <span>
              <b>{target.name}</b>
              <small>{target.where}</small>
            </span>
          </div>
          <div className="mb-sec">{t('access.whoCanSee')}</div>
          <div className="mb-group" role="radiogroup">
            {choices.map((each) => (
              <button
                type="button"
                role="radio"
                aria-checked={choice === each.id}
                key={each.id}
                className={`pm-r${choice === each.id ? ' on' : ''}${each.off ? ' off' : ''}`}
                disabled={each.off}
                onClick={() => setChoice(each.id)}
              >
                <span className="pm-rd" />
                <span className="tx">
                  <b>{each.label}</b>
                  <small>{each.about}</small>
                </span>
              </button>
            ))}
          </div>
          {why}
          {choice === 'some' && (
            <>
              <div className="mb-sec">{t('access.people')}</div>
              <div className="mb-group">
                {order.map((id) => {
                  const on = picked.includes(id);
                  const what = change(id, on);
                  return (
                    <button type="button" key={id} className={`mb-row pm-mp${fixed(id) ? ' fixed' : ''}`} aria-pressed={on} disabled={fixed(id)} onClick={() => toggle(id)}>
                      <Face id={id} name={nameOf(id)} />
                      <span className="tx">
                        <b>
                          {nameOf(id)}
                          {id === me && <em> {t('access.youWord')}</em>}
                        </b>
                        {what === 'setter' && <small>{t('access.setThisUp')}</small>}
                        {what === 'gain' && <small className="gain">{t('access.gets')}</small>}
                        {what === 'out' && <small className="out">{t('access.loses')}</small>}
                      </span>
                      {on && (
                        <span className="tick">
                          <Icon name="check" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {warn && (
            <div className="pm-mwarn">
              <Icon name="warn" />
              <span>{warn}</span>
            </div>
          )}
          {tell && (
            <div className="pm-mwarn tell">
              <Icon name="bell" />
              <span>{tell}</span>
            </div>
          )}
          {error && (
            <p className="mb-p pm-fail" role="alert">
              {error}
            </p>
          )}
          <p className="mb-p">{t('access.admins')}</p>
        </div>
      </Sheet>,
    );
  }

  return (
    <Dialog label={t('access.title')} className="pm-dlg" onClose={onClose} onEscape={onClose}>
      <Head target={target} onClose={onClose} />
      <p className="choices-label">{t('access.whoCanSee')}</p>
      <div className="ch-vis pm-vis" role="radiogroup">
        {choices.map((each) => (
          <button type="button" role="radio" aria-checked={choice === each.id} key={each.id} className={choice === each.id ? 'o on' : 'o'} disabled={each.off} onClick={() => setChoice(each.id)}>
            <span className="rdo" />
            <span>
              <b>{each.label}</b>
              <small>{each.about}</small>
            </span>
          </button>
        ))}
      </div>
      {why}
      {choice === 'some' && (
        <>
          <p className="choices-label pm-plabel">{t('access.people')}</p>
          <div className="pm-ppl">
            {order.map((id) => {
              const on = picked.includes(id);
              const what = change(id, on);
              return (
                <button type="button" key={id} className={`ch-pick-row pm-pk${on ? ' on' : ''}${fixed(id) ? ' fixed' : ''}`} aria-pressed={on} disabled={fixed(id)} onClick={() => toggle(id)}>
                  <span className="bx">{on && <Icon name="check" />}</span>
                  <Face id={id} name={nameOf(id)} size="sm" />
                  <span className="nm">
                    {nameOf(id)}
                    {id === me && <em>{t('access.youWord')}</em>}
                  </span>
                  {what === 'setter' && <span className="pm-tag">{t('access.setThisUp')}</span>}
                  {what === 'gain' && <span className="pm-chg gain">{t('access.gets')}</span>}
                  {what === 'out' && <span className="pm-chg out">{t('access.loses')}</span>}
                </button>
              );
            })}
          </div>
        </>
      )}
      <div className="pm-always">
        <ServerIcon />
        <span>{t('access.admins')}</span>
      </div>
      {warn && (
        <div className="pm-warn">
          <Icon name="warn" />
          <span>{warn}</span>
        </div>
      )}
      {tell && (
        <div className="pm-tell">
          <Icon name="bell" />
          <span>{tell}</span>
        </div>
      )}
      {error && (
        <p className="pm-fail" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={off} onClick={() => void save()}>
          {doneText}
        </button>
      </div>
    </Dialog>
  );
}

/** What Create's Access says, and what it offers, for what is made in `folder`: null where Access… is not offered. */
export function useAccessChoice(folder: string, value: AccessList, item: { icon: IconName; name: string; kind: string }) {
  const lists = useAccessLists();
  const space = accessSpaceOf(lists, folder);
  const { people } = useAccessPeople(space?.place ?? null);
  if (!space) return null;
  const rules = lists[spaceOf(folder)!] ?? [];
  const key = pathKey(localPath(folder));
  // The folder it goes in, or one it is in, may be restricted: then "everyone" is who sees that.
  const nearest = rules.filter((each) => key === pathKey(each.path) || key.startsWith(`${pathKey(each.path)}/`)).sort((a, b) => b.path.length - a.path.length)[0];
  const me = people?.me ?? '';
  const named = new Map((people?.members ?? []).map((each) => [each.id, each.name || each.email]));
  const sees = (people?.members ?? []).map((each) => each.id).filter((id) => rules.every((each) => !(key === pathKey(each.path) || key.startsWith(`${pathKey(each.path)}/`)) || each.people.includes(id)));
  // Yourself first when it is a list you chose: "You and Deniz Ak"; after the others in a folder's: "Deniz Ak and you".
  const words = (ids: string[], youFirst: boolean) => {
    const ordered = youFirst ? [...ids.filter((id) => id === me), ...ids.filter((id) => id !== me)] : [...ids.filter((id) => id !== me), ...ids.filter((id) => id === me)];
    const text = new Intl.ListFormat(locale(), { type: 'conjunction' }).format(ordered.map((id) => (id === me ? t('access.youWord') : (named.get(id) ?? t('access.someone')))));
    return text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);
  };
  const only = value !== null && value.length === 1 && value[0] === me;
  const allLabel = nearest ? t('access.everyoneWhoSees', { name: nameOfPath(nearest.path) }) : t('access.everyoneIn', { space: space.name });
  // Who everyone is: "All 6 people", or the people who see the folder it is in.
  const everyone = nearest ? words(sees, false) : people ? t('access.allPeople', { count: people.members.length }) : '';
  const shown =
    value === null
      ? { icon: 'people' as const, label: allLabel, faces: nearest ? sees : [], sub: everyone }
      : only
        ? { icon: 'lock' as const, label: t('access.onlyYou'), faces: [], sub: t('access.noOneElse') }
        : { icon: 'lock' as const, label: t('access.onlyThese'), faces: value, sub: words(value, true) };
  const target: AccessTarget = {
    place: space.place,
    spaceName: space.name,
    path: localPath(folder) ? `${localPath(folder)}/${item.name}` : item.name,
    icon: item.icon,
    name: item.name,
    where: t('access.newIn', { kind: item.kind.toLocaleLowerCase(locale()), place: placeWords(folder) }),
    rules,
  };
  /** The menu of a computer's field: everyone, only you in one click, or the window for some; the sidebar's, narrow, without who everyone is. */
  const menu = (onChange: (list: AccessList) => void, pick: () => void, narrow = false): MenuItem[] => [
    { label: allLabel, icon: 'people', mark: true, className: 'pm-ami', checked: value === null, ...(!narrow && everyone && { note: everyone }), run: () => onChange(null) },
    { label: t('access.onlyYou'), icon: 'lock', mark: true, className: 'pm-ami', checked: only, ...(!people && { disabled: t('access.asking') }), run: () => onChange([me]) },
    { label: t('access.pickPeople'), icon: 'person', mark: true, className: 'pm-ami', apart: true, checked: value !== null && !only, run: pick },
  ];
  return { space, shown, target, menu, named };
}

/** Faces of the people who will see it, small and overlapping. */
export function AccessFaces({ ids, named }: { ids: string[]; named: Map<string, string> }) {
  if (ids.length === 0) return null;
  return (
    <span className="pm-fc">
      {ids.slice(0, 4).map((id) => (
        <Face key={id} id={id} name={named.get(id) ?? ''} size="xs" />
      ))}
    </span>
  );
}

/**
 * Access in Create and New app on a computer, under Folder: who will see it, Everyone at first; a
 * click opens the menu, and Only these people… the window, whose Done comes back here.
 */
/**
 * Who will see a new folder, in the sidebar under its name's row: a line that opens the same menu as
 * Create's Access (design/permissions.md 3.4); nothing outside a shared space on a server.
 */
export function AccessLine({ folder, value, onChange, item, depth }: { folder: string; value: AccessList; onChange: (list: AccessList) => void; item: { icon: IconName; name: string; kind: string }; depth: number }) {
  const choice = useAccessChoice(folder, value, item);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [picking, setPicking] = useState(false);
  if (!choice) return null;
  const { shown } = choice;
  return (
    <>
      <button
        type="button"
        className={menu ? 'pm-nfacc hot' : 'pm-nfacc'}
        style={{ '--d': depth } as CSSProperties}
        title={t('access.changeWho')}
        aria-haspopup="menu"
        aria-expanded={!!menu}
        // The name keeps the cursor: its row closes when it loses it empty.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4 });
        }}
      >
        <Icon name={shown.icon} />
        <span className="tx">{value === null || value.length === 1 ? shown.label : shown.sub}</span>
        <span className="chev">
          <Icon name="chevron" />
        </span>
      </button>
      {menu && <ContextMenu at={menu} items={choice.menu(onChange, () => setPicking(true), true)} onClose={() => setMenu(null)} />}
      {picking && <AccessWindow target={choice.target} fresh={{ list: value, onDone: onChange, some: true }} onClose={() => setPicking(false)} />}
    </>
  );
}

export function AccessField({ folder, value, onChange, item, help, className = 'field' }: {
  folder: string;
  /** The box it is in: Create's `field`, New app's `na-field wide`. */
  className?: string;
  value: AccessList;
  onChange: (list: AccessList) => void;
  item: { icon: IconName; name: string; kind: string };
  /** Said under it, as New app's "Who sees Sales desk and everything set up in it." */
  help?: string;
}) {
  const choice = useAccessChoice(folder, value, item);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [picking, setPicking] = useState(false);
  if (!choice) return null;
  const { shown } = choice;
  return (
    <div className={className}>
      <span>{t('access.field')}</span>
      <button
        type="button"
        className="folder-field pm-acf"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4 });
        }}
      >
        <Icon name={shown.icon} />
        <span className="tx">{shown.label}</span>
        <AccessFaces ids={shown.faces} named={choice.named} />
        {shown.sub && <small>{shown.sub}</small>}
        <span className="chev">
          <Icon name="chevron" />
        </span>
      </button>
      {help && <small className="na-help">{help}</small>}
      {menu && <ContextMenu at={menu} items={choice.menu(onChange, () => setPicking(true))} onClose={() => setMenu(null)} />}
      {picking && <AccessWindow target={choice.target} fresh={{ list: value, onDone: onChange, some: true }} onClose={() => setPicking(false)} />}
    </div>
  );
}
