import { basename, BOARD_EXT, dayOf, dirname, KEYS_EXT, type Me, RemoteSignedOut, type ServerAccountInfo, type ServerAgent, ServerError, type ServerLink, type ServerMember, type ServerPasswordRequest, type ServerPerson, type ServerRestriction, type ServerSharedSpace, type ServerSpace, type ServerSpaceLink, type ServerStatus, shownName, TASK_LIST_EXT } from '@scrawlnotes/core';
import { heardAccess } from './access';
import { AccessWindow } from './AccessWindow';
import { Face, PictureOr, shortDay, timeOf } from './ChatFaces';
import { useChat } from './chatStore';
import { oneDrive } from './cloud';
import { SpaceConnections } from './Connections';
import { PeopleBlocked, ServerReports } from './Moderation';
import { locale, type MessageKey, t } from '@scrawlnotes/i18n';
import { Fragment, type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog, ContextMenu, Dialog, type MenuItem } from './dialogs';
import { Icon, type IconName } from './Icon';
import { writeClipboard } from './Keys';
import { serverFailure } from './ServerConnect';
import { ChangePassword, SignInEmail, signInNote, useSignIn } from './ServerSignIn';
import { hostOf, type KnownServer, knownServers, noteRole, serverAccount, useKnownServers, useServerUpdates } from './servers';
import type { SpaceView } from './session';
import { ActionSheet, overAll, Sheet, useActsPlace, useClosedByNotice, useLeaving, useOneDim } from './sheets';
import { inChosenFolder } from './storage';
import type { SyncService, SyncSnapshot } from './sync';
import { ServerIcon } from './SyncViews';
import { dueLabel } from './Tasks';

// The people of a Scrawl server, after the Server part of design/mockups.html. A space on a
// server lists who can open it, its managers marked; its managers turn its invite link on and off
// and take people out. The server's page, from Settings › Spaces › Servers, has the account
// this device is signed in with and Sign out; its owner and admins see everyone with an account
// there, make admins (the owner), give a link for a new password and take people off. On a
// computer in Settings, on a phone as pages and sheets. No mail is sent: links go by hand.

/** A space on a server as its people and its invite link need it: its name and where it is. */
export type ServerSpaceRef = Pick<SpaceView, 'name' | 'source'>;

/** A space of the server's page, for its people: one the owner or an admin is not in is on no device. */
const refOf = (server: KnownServer, space: { id: string; name: string }): ServerSpaceRef => ({
  name: space.name || t('settings.unnamed'),
  source: { provider: 'server', account: server.email, place: { url: server.url, space: space.id } },
});

/** When a link runs out, as its window says it: `Oct 22`. */
const dayText = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'short', day: 'numeric' });

/** When someone was last seen: today, yesterday, a day. */
const seenText = (seen: number | null) => (seen === null ? '' : dueLabel(dayOf(new Date(seen)), dayOf(new Date())));

const initial = (name: string, email: string) => (name || email || '?').slice(0, 1).toUpperCase();

/** A role on a server, as a word. */
export const ROLE_WORD = { owner: 'server.roleOwner', admin: 'server.roleAdmin', member: 'server.roleMember' } as const;

/** Under a server's name: this person's role there, as the server said it last. */
export function YouAre({ url }: { url: string }) {
  const role = useKnownServers().find((each) => each.url === url)?.role ?? 'member';
  return <>{t(role === 'owner' ? 'server.youOwner' : role === 'admin' ? 'server.youAdmin' : 'server.youMember')}</>;
}

/**
 * Whether this person renames a space, and its new name sent to its server first where it is on
 * one. On a server its managers rename it, and the owner and admins who are in it; the server
 * keeps the name for everyone in it. A space in a folder of the cloud or of the device has no
 * roles: whoever has it renames it, as the personal space (null) is its person's.
 *
 * Whether they delete it for everyone, and deleting it where it lives (design/spaces.md 10): on a
 * server its managers do; in OneDrive the owner of its folder, which goes to their recycle bin.
 * The personal space is not deleted.
 */
export function useSpaceManage(space: SpaceView | null) {
  const place = space?.source?.provider === 'server' ? space.source.place : null;
  const url = place?.url ?? '';
  const id = place?.space ?? '';
  const [manages, setManages] = useState(!url);
  useEffect(() => {
    if (!url) {
      setManages(true);
      return;
    }
    let live = true;
    setManages(false);
    serverAccount(url)
      .spaces()
      .then(
        (list) => {
          const role = list.find((each) => each.id === id)?.role;
          const server = knownServers().find((each) => each.url === url)?.role ?? 'member';
          if (live) setManages(role === 'manager' || (role !== undefined && server !== 'member'));
        },
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [url, id]);
  const onServer = async (name: string) => {
    if (!url) return;
    try {
      await serverAccount(url).renameSpace(id, name);
    } catch (failure) {
      throw new Error(serverFailure(failure, hostOf(url)));
    }
  };
  const source = space?.source;
  const canDelete = url ? manages : source?.provider === 'onedrive' && !source.place.drive;
  const deleteThere = async () => {
    if (!source) return;
    try {
      if (url) await serverAccount(url).deleteSpace(id);
      else await oneDrive().account().deleteFolder(source.place.item!);
    } catch (failure) {
      throw new Error(url ? serverFailure(failure, hostOf(url)) : failure instanceof Error ? failure.message : String(failure));
    }
  };
  return { canRename: manages, onServer, canDelete, deleteThere, canLeave: !!url, leaveThere: () => leaveServerSpace(source) };
}

/** Leaves a space on its server; the server's words when it says no, as its last manager. */
export async function leaveServerSpace(source: SpaceView['source'] | undefined) {
  const url = source?.provider === 'server' ? source.place.url : undefined;
  const space = source?.place.space;
  if (!url || !space) return;
  try {
    await serverAccount(url).leaveSpace(space);
  } catch (failure) {
    throw new Error(serverFailure(failure, hostOf(url)));
  }
}

/** A space on a server, for its page: who is in it, whether this person manages it, and what managing it does. */
export function useServerSpace(space: ServerSpaceRef, me: Me | null) {
  const url = space.source?.place.url ?? '';
  const id = space.source?.place.space ?? '';
  const host = hostOf(url);
  const known = knownServers().find((each) => each.url === url);
  const [members, setMembers] = useState<ServerMember[] | null>(null);
  const [role, setRole] = useState<ServerAccountInfo['role']>(known?.role ?? 'member');
  const [meId, setMeId] = useState(known?.id ?? me?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  // Signed out of the server on this device: who is in the space is not asked until signing in again.
  const [signedOut, setSignedOut] = useState(false);
  const load = useCallback(async () => {
    try {
      const account = serverAccount(url);
      const [list, mine] = await Promise.all([account.members(id), account.me()]);
      setMembers(list);
      setRole(mine.role);
      noteRole(url, mine.role);
      setMeId(mine.id);
      setError(null);
      setSignedOut(false);
    } catch (failure) {
      setMembers((now) => now ?? []);
      if (failure instanceof RemoteSignedOut) setSignedOut(true);
      else setError(serverFailure(failure, host));
    }
  }, [url, id, host]);
  useEffect(() => {
    void load();
  }, [load]);
  // The owner and admins manage every shared space, also one they are not in.
  const manages = role !== 'member' || members?.find((member) => member.id === meId)?.role === 'manager';
  const act = async (run: () => Promise<unknown>) => {
    try {
      await run();
      await load();
    } catch (failure) {
      setError(serverFailure(failure, host));
    }
  };
  return {
    host,
    members,
    meId,
    role,
    manages,
    signedOut,
    error,
    setMemberRole: (member: ServerMember, to: ServerMember['role']) => act(() => serverAccount(url).setMemberRole(id, member.id, to)),
    remove: (member: ServerMember) => act(() => serverAccount(url).removeMember(id, member.id)),
  };
}

/** How many days a space's invite link works, as Works for offers it; null is no end. */
const LINK_DAYS = [1, 7, 30, null] as const;
const daysWord = (days: number | null) => t(days === 1 ? 'server.days1' : days === 7 ? 'server.days7' : days === 30 ? 'server.days30' : 'server.daysNone');

/**
 * A space's invite link, for Invite…: off until a manager turns it on, then for a week; Works for
 * sets how long from now, Reset puts a new link in its place. Undefined while the server is asked.
 */
function useSpaceLink(space: ServerSpaceRef) {
  const url = space.source?.place.url ?? '';
  const id = space.source?.place.space ?? '';
  const [link, setLink] = useState<ServerSpaceLink | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const run = useCallback(
    (ask: () => Promise<ServerSpaceLink | null>) => {
      setError(null);
      setCopied(false);
      ask().then(setLink, (failure: unknown) => setError(serverFailure(failure, hostOf(url))));
    },
    [url],
  );
  useEffect(() => run(() => serverAccount(url).spaceLink(id)), [run, url, id]);
  const account = () => serverAccount(url);
  return {
    link,
    error,
    copied,
    /** What the switch says under Invite link: off, or who joins with it until when. */
    about: link === undefined ? '' : link === null ? t('server.inviteOff', { space: space.name }) : link.expires === null ? t('server.inviteOnNoEnd', { space: space.name }) : t('server.inviteOn', { space: space.name, day: dayText(link.expires) }),
    turn: (on: boolean) => run(() => (on ? account().setSpaceLink(id, 7) : account().endSpaceLink(id).then(() => null))),
    setDays: (days: number | null) => run(() => account().setSpaceLink(id, days)),
    reset: () => run(() => account().resetSpaceLink(id)),
    copy: () => {
      if (link) void writeClipboard(link.link).then(setCopied);
    },
  };
}

/** Invite… on a computer: Invite link's switch; on, the link with Copy, Works for, and Reset link. */
function InviteDialog({ space, onClose }: { space: ServerSpaceRef; onClose: () => void }) {
  const l = useSpaceLink(space);
  const title = t('server.inviteTitle', { space: space.name });
  const on = !!l.link;
  return (
    <Dialog label={title} className="srv-link" onClose={onClose}>
      <h2>{title}</h2>
      <div className="srv-sw-row">
        <span>
          <b>{t('server.inviteLink')}</b>
          <small>{l.about}</small>
        </span>
        <button type="button" role="switch" className={on ? 'srv-sw on' : 'srv-sw'} aria-checked={on} aria-label={t('server.inviteLink')} disabled={l.link === undefined} onClick={() => l.turn(!on)} />
      </div>
      {l.error && (
        <p className="srv-err" role="alert">
          <Icon name="warn" />
          <span>{l.error}</span>
        </p>
      )}
      {l.link && (
        <>
          <div className="srv-copy">
            <input readOnly value={l.link.link} aria-label={t('server.inviteLink')} onFocus={(event) => event.target.select()} />
            <button type="button" className="go" onClick={l.copy}>
              {l.copied ? t('server.copied') : t('server.copy')}
            </button>
          </div>
          <div className="srv-for">
            <label htmlFor="srv-days">{t('server.worksFor')}</label>
            <select id="srv-days" value={String(l.link.days)} onChange={(event) => l.setDays(event.target.value === 'null' ? null : Number(event.target.value))}>
              {LINK_DAYS.map((days) => (
                <option key={String(days)} value={String(days)}>
                  {daysWord(days)}
                </option>
              ))}
            </select>
            {l.link.days !== null && <span className="after">{t('server.turnsOff')}</span>}
          </div>
        </>
      )}
      <div className="dialog-actions">
        {l.link && (
          <>
            <button type="button" onClick={l.reset}>
              {t('server.resetLink')}
            </button>
            <span className="srv-note">{t('server.resetLinkNote')}</span>
          </>
        )}
        <button type="button" className="done" onClick={onClose}>
          {t('server.done')}
        </button>
      </div>
    </Dialog>
  );
}

/** Invite… on a phone: a sheet with Invite link's switch; on, the link, Works for, Share link, Copy link and Reset link. */
function PhoneInviteSheet({ space, onClose }: { space: ServerSpaceRef; onClose: () => void }) {
  const l = useSpaceLink(space);
  const [picking, setPicking] = useState(false);
  const title = t('server.inviteTitle', { space: space.name });
  const on = !!l.link;
  const share = () => {
    if (!l.link) return;
    const text = t('server.shareText', { space: space.name });
    navigator.share({ title: text, text, url: l.link.link }).catch(() => undefined);
  };
  if (picking && l.link) {
    const now = l.link.days;
    return (
      <Sheet label={t('server.worksFor')} className="mb-create" onClose={onClose} onEscape={() => setPicking(false)}>
        <div className="mb-sh three">
          <button type="button" className="cancel back" onClick={() => setPicking(false)}>
            <Icon name="back" />
            {t('server.inviteBack')}
          </button>
          <b>{t('server.worksFor')}</b>
          <span />
        </div>
        <div className="mb-form">
          <div className="mb-group">
            {LINK_DAYS.map((days) => (
              <button
                key={String(days)}
                type="button"
                className="mb-fr tp"
                onClick={() => {
                  if (days !== now) l.setDays(days);
                  setPicking(false);
                }}
              >
                <span className="tn">{daysWord(days)}</span>
                <span className="tick">{days === now && <Icon name="check" />}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mb-p">{t('server.worksForNote')}</p>
      </Sheet>
    );
  }
  return (
    <Sheet label={title} className="mb-create" onClose={onClose}>
      <div className="mb-sh three">
        <span />
        <b>{title}</b>
        <button type="button" className="ok" onClick={onClose}>
          {t('server.done')}
        </button>
      </div>
      <div className="mb-form">
        <div className="mb-group">
          <button type="button" className="mb-fr" role="switch" aria-checked={on} disabled={l.link === undefined} onClick={() => l.turn(!on)}>
            <span className="in">{t('server.inviteLink')}</span>
            <span className={on ? 'mb-sw on' : 'mb-sw'} />
          </button>
        </div>
      </div>
      {l.error && <p className="mb-p err">{l.error}</p>}
      {!l.link ? (
        l.link === null && <p className="mb-p">{l.about}</p>
      ) : (
        <>
          <p className="mb-p">{t('server.inviteOnNoEnd', { space: space.name })}</p>
          <div className="mb-form">
            <div className="mb-group">
              <div className="mb-fr">
                <span className="in srv-l">{l.link.link}</span>
              </div>
              <button type="button" className="mb-fr" onClick={() => setPicking(true)}>
                <span className="fl">{t('server.worksFor')}</span>
                <span className="val">
                  {daysWord(l.link.days)}
                  <Icon name="chevron" />
                </span>
              </button>
            </div>
          </div>
          {l.link.expires !== null && <p className="mb-p">{t('server.untilPhone', { day: dayText(l.link.expires) })}</p>}
          <div className="mb-form">
            <div className="mb-group">
              {'share' in navigator && (
                <button type="button" className="mb-fr go" onClick={share}>
                  {t('server.shareLink')}
                </button>
              )}
              <button type="button" className="mb-fr go" onClick={l.copy}>
                {l.copied ? t('server.copied') : t('server.copyLink')}
              </button>
            </div>
          </div>
          <div className="mb-form">
            <div className="mb-group">
              <button type="button" className="mb-fr red" onClick={l.reset}>
                {t('server.resetLink')}
              </button>
            </div>
          </div>
          <p className="mb-p">{t('server.resetLinkNote')}</p>
        </>
      )}
    </Sheet>
  );
}

/** A link a server made, to send by hand: copied with a button; a new one made in its place when asked. */
export function LinkDialog({ title, about, make, onClose }: {
  title: string;
  /** What the link does, told with the day it runs out. */
  about: (day: string) => string;
  make: () => Promise<ServerLink>;
  onClose: () => void;
}) {
  const [link, setLink] = useState<ServerLink | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The link is made once as the window opens, and again with New link; not on every render.
  const maker = useRef(make);
  const made = useRef(false);
  const fresh = useCallback(() => {
    setCopied(false);
    setError(null);
    maker.current().then(setLink, (failure: unknown) => setError(serverFailure(failure, '')));
  }, []);
  useEffect(() => {
    if (made.current) return;
    made.current = true;
    fresh();
  }, [fresh]);
  const copy = () => {
    if (!link) return;
    void writeClipboard(link.link).then(setCopied);
  };
  return (
    <Dialog label={title} className="srv-link" onClose={onClose}>
      <h2>{title}</h2>
      {error ? (
        <p className="srv-err" role="alert">
          <Icon name="warn" />
          <span>{error}</span>
        </p>
      ) : (
        <p className="confirm">{link ? about(dayText(link.expires)) : t('server.making')}</p>
      )}
      <div className="srv-copy">
        <input readOnly value={link?.link ?? ''} aria-label={title} onFocus={(event) => event.target.select()} />
        <button type="button" className="go" disabled={!link} onClick={copy}>
          {copied ? t('server.copied') : t('server.copy')}
        </button>
      </div>
      <div className="dialog-actions">
        <button type="button" className="again" onClick={fresh}>
          {t('server.newLink')}
        </button>
        <button type="button" className="done" onClick={onClose}>
          {t('server.done')}
        </button>
      </div>
    </Dialog>
  );
}

/** Asks before someone is taken out, with the app's own question: a window, an action sheet on a phone. */
function AskRemove({ title, message, onConfirm, onClose }: { title: string; message: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={title}
      message={message}
      action={t('server.remove')}
      danger
      onConfirm={() => {
        onClose();
        onConfirm();
      }}
      onClose={onClose}
    />
  );
}

/**
 * Deleting one's own account on a server (design/mobile.md 2.8), as deleting a space asks: its
 * email typed. The server deletes it; then the caller takes the server's spaces off this device.
 */
function useDeleteAccount(server: KnownServer, onDeleted: () => void) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const ready = !busy && typed.trim().toLowerCase() === server.email.trim().toLowerCase();
  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setFailed('');
    try {
      await serverAccount(server.url).deleteAccount();
      onDeleted();
    } catch (error) {
      setFailed(t('server.notDeletedAccount', { error: serverFailure(error, hostOf(server.url)) }));
      setBusy(false);
    }
  };
  return { typed, setTyped, ready, failed, run };
}

function DeleteAccountDialog({ server, onDeleted, onClose }: { server: KnownServer; onDeleted: () => void; onClose: () => void }) {
  const d = useDeleteAccount(server, onDeleted);
  const title = t('server.deleteAccountTitle', { host: hostOf(server.url) });
  // The email in bold where the sentence has it.
  const [before, after] = t('server.deleteAccountType', { email: '\u0001' }).split('\u0001');
  return (
    <Dialog label={title} className="space-delete" onClose={onClose}>
      <h2>{title}</h2>
      <p className="confirm">{t('server.deleteAccountText')}</p>
      <label className="type">
        <span>
          {before}
          <b>{server.email}</b>
          {after}
        </span>
        <input
          autoFocus
          value={d.typed}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => d.setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void d.run();
          }}
        />
      </label>
      {d.failed && (
        <p className="gone" role="alert">
          <Icon name="warn" />
          <span>{d.failed}</span>
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="danger" disabled={!d.ready} onClick={() => void d.run()}>
          {t('server.deleteAccountAction')}
        </button>
      </div>
    </Dialog>
  );
}

function DeleteAccountSheet({ server, onDeleted, onClose }: { server: KnownServer; onDeleted: () => void; onClose: () => void }) {
  const d = useDeleteAccount(server, onDeleted);
  return (
    <Sheet label={t('server.deleteAccountAction')} className="mb-create" onClose={onClose}>
      <div className="mb-sh three">
        <button type="button" className="cancel" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <b>{t('server.deleteAccountAction')}</b>
        <button type="button" className="ok red" disabled={!d.ready} onClick={() => void d.run()}>
          {t('phone.deleteAction')}
        </button>
      </div>
      <p className="mb-p sd-p">{t('server.deleteAccountText')}</p>
      <form
        className="mb-form"
        onSubmit={(event) => {
          event.preventDefault();
          void d.run();
        }}
      >
        <div className="mb-group">
          <label className="mb-fr">
            <input
              className="in"
              type="email"
              autoFocus
              enterKeyHint="done"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label={t('server.deleteAccountType', { email: server.email })}
              placeholder={t('server.deleteAccountTypePhone', { email: server.email })}
              value={d.typed}
              onChange={(event) => d.setTyped(event.target.value)}
            />
          </label>
        </div>
      </form>
      {d.failed && (
        <p className="mb-hint err end" role="alert">
          {d.failed}
        </p>
      )}
    </Sheet>
  );
}

/** The spaces on this device that live on a server. */
export const spacesOn = (spaces: SpaceView[], url: string) => spaces.filter((space) => space.source?.provider === 'server' && space.source.place.url === url);

const listed = (spaces: { name: string }[]) => new Intl.ListFormat(locale(), { type: 'conjunction' }).format(spaces.map((space) => space.name));

interface SignOutProps {
  url: string;
  /** Its spaces on this device, at least one. */
  spaces: SpaceView[];
  sync: SyncSnapshot;
  service: SyncService;
  /** Signs out; `removing` when its spaces leave this device too. */
  onSignOut: (removing: boolean) => void;
  onClose: () => void;
}

/**
 * Signing out of a server asks whether its spaces here leave too, which they do unless it is
 * turned off: what becomes of them either way, and what in them has not reached the server and
 * goes with them. Signing out waits for that to be counted.
 */
function useSignOut({ url, spaces, sync, service }: SignOutProps, phone: boolean) {
  const [removing, setRemoving] = useState(true);
  const [counted, setCounted] = useState(false);
  useEffect(() => {
    let live = true;
    void service
      .recountServer(url)
      .catch(() => undefined)
      .then(() => live && setCounted(true));
    return () => {
      live = false;
    };
  }, [service, url]);
  const count = spaces.length;
  const names = listed(spaces);
  const chosen = spaces.filter((space) => inChosenFolder(space.folder));
  const goes = () => {
    if (chosen.length === count) return t('server.signOutGoesChosen', { count, names, folder: chosen[0]!.folder! });
    const text = t(phone ? 'server.signOutGoesPhone' : 'server.signOutGoes', { count, names });
    return chosen.length > 0 ? `${text} ${t('server.signOutChosen', { count: chosen.length, names: listed(chosen) })}` : text;
  };
  // What is in a folder that stays is not lost.
  const unsent = sync.all.filter((unit) => unit.notSent > 0 && spaces.some((space) => space.id === unit.space && !chosen.includes(space)));
  return {
    removing,
    setRemoving,
    counted,
    title: t('server.signOutTitle', { host: hostOf(url) }),
    stay: t('server.signOutStay', { count, names }),
    remove: t(phone ? 'server.signOutRemovePhone' : 'server.signOutRemove', { count, names }),
    say: removing ? goes() : t('server.signOutKeeps', { count }),
    lost: removing && unsent.length > 0 ? t('server.signOutLost', { count: unsent.reduce((sum, unit) => sum + unit.notSent, 0), names: listed(unsent) }) : null,
  };
}

export function SignOutDialog(props: SignOutProps) {
  const s = useSignOut(props, false);
  return (
    <Dialog label={s.title} className="space-remove sign-out" onClose={props.onClose}>
      <h2>{s.title}</h2>
      <p className="confirm">{s.stay}</p>
      <label className="check">
        <input type="checkbox" checked={s.removing} onChange={(event) => s.setRemoving(event.target.checked)} />
        <span>{s.remove}</span>
      </label>
      <p className="say">{s.say}</p>
      {s.lost && (
        <p className="gone" role="alert">
          <Icon name="warn" />
          <span>{s.lost}</span>
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={props.onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className={s.lost ? 'danger' : 'primary'} disabled={!s.counted} onClick={() => props.onSignOut(s.removing)}>
          {t('server.signOutAction')}
        </button>
      </div>
    </Dialog>
  );
}

export function SignOutSheet(props: SignOutProps) {
  const { onClose, onSignOut } = props;
  const s = useSignOut(props, true);
  const place = useActsPlace();
  const back = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLeaving(back, panel);
  useOneDim(back);
  useClosedByNotice(onClose);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return overAll(
    <>
      <div ref={back} className="mb-acts-back" onClick={onClose} />
      <div ref={panel} className="mb-acts" role="alertdialog" aria-label={s.title} style={place}>
        <div className="mb-card">
          <div className="ask">
            <b>{s.title}</b>
            <small>{s.stay}</small>
          </div>
          <button type="button" className="a tog" role="switch" aria-checked={s.removing} onClick={() => s.setRemoving(!s.removing)}>
            <span className="lb">{s.remove}</span>
            <span className={s.removing ? 'mb-sw on' : 'mb-sw'} />
          </button>
          <div className="say">{s.say}</div>
          {s.lost && (
            <div className="gone" role="alert">
              {s.lost}
            </div>
          )}
          <button type="button" className="a red center" disabled={!s.counted} onClick={() => onSignOut(s.removing)}>
            {t('server.signOutAction')}
          </button>
        </div>
        <div className="mb-card">
          <button type="button" className="a cancel" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
        </div>
      </div>
    </>,
  );
}

/**
 * What a manager does to someone in the space: make them a manager or a member again, take them
 * out. The server's owner and admins are taken out only by the owner or an admin.
 */
function memberItems(s: ReturnType<typeof useServerSpace>, member: ServerMember, space: string, onRemove: () => void): MenuItem[] {
  const items: MenuItem[] = [
    member.role === 'manager'
      ? { label: t('server.makeMember'), icon: 'person', run: () => void s.setMemberRole(member, 'member') }
      : { label: t('server.makeManager'), icon: 'person', run: () => void s.setMemberRole(member, 'manager') },
  ];
  if (s.role !== 'member' || member.serverRole === 'member') items.push({ label: t('server.removeFromSpace', { space }), icon: 'trash', danger: true, apart: true, run: onRemove });
  return items;
}

/** A space on a server, People on its page on a computer: who can open it, managers marked, Invite… and each row's menu for its managers. */
export function ServerMembers({ space, me, title }: { space: ServerSpaceRef; me: Me | null; title?: string }) {
  const s = useServerSpace(space, me);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; member: ServerMember } | null>(null);
  const [removing, setRemoving] = useState<ServerMember | null>(null);
  const [inviting, setInviting] = useState(false);
  const open = (event: MouseEvent, member: ServerMember) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, member });
  };
  return (
    <>
      <div className="st-acts srv-people">
        <span className="st-label">{title ?? t('settings.people')}</span>
        {s.manages && (
          <button type="button" className="primary right" onClick={() => setInviting(true)}>
            <Icon name="plus" />
            {t('server.invite')}
          </button>
        )}
      </div>
      <p className="st-note">{s.signedOut ? t('server.membersSignedOut', { host: s.host }) : s.manages ? t('server.membersAbout') : t('server.membersAboutMember')}</p>
      {s.error && (
        <p className="srv-err" role="alert">
          <Icon name="warn" />
          <span>{s.error}</span>
        </p>
      )}
      {s.members && s.members.length > 0 && (
        <div className="st-list">
          {s.members.map((member) => {
            const you = member.id === s.meId;
            const offered = s.manages && !you;
            return (
              <div key={member.id} className={`st-li one${menu?.member.id === member.id ? ' menu-on' : ''}`} {...(offered && { onContextMenu: (event: MouseEvent) => open(event, member) })}>
                <span className="who" aria-hidden="true">
                  <PictureOr id={member.id}>{initial(member.name, member.email)}</PictureOr>
                </span>
                <span className="nm">
                  <b>
                    {member.name || member.email}
                    {you && <small>{t('settings.itsYou')}</small>}
                    {member.role === 'manager' && <span className="srv-role">{t('server.manager')}</span>}
                  </b>
                  <small>{member.email}</small>
                </span>
                <span className="r">{seenText(member.seen)}</span>
                {offered && (
                  <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => open(event, member)}>
                    ···
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {menu && <ContextMenu at={menu.at} items={memberItems(s, menu.member, space.name, () => setRemoving(menu.member))} onClose={() => setMenu(null)} />}
      {removing && (
        <AskRemove
          title={t('server.removeTitle', { name: removing.name || removing.email, space: space.name })}
          message={t('server.removeText', { name: removing.name || removing.email, space: space.name })}
          onConfirm={() => void s.remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
      {inviting && <InviteDialog space={space} onClose={() => setInviting(false)} />}
      <SpaceConnections space={space} manages={s.manages} />
    </>
  );
}

/** A space on a server, People on its page on a phone: rows, a tap on one for its manager's sheet, Invite… for the invite link's sheet. */
export function PhoneServerMembers({ space, me, title }: { space: ServerSpaceRef; me: Me | null; title?: string }) {
  const s = useServerSpace(space, me);
  const [held, setHeld] = useState<ServerMember | null>(null);
  const [removing, setRemoving] = useState<ServerMember | null>(null);
  const [inviting, setInviting] = useState(false);
  return (
    <>
      <div className="mb-sec">
        <span>{title ?? t('settings.people')}</span>
      </div>
      {s.error && <p className="mb-p err">{s.error}</p>}
      <div className="mb-list">
        {(s.members ?? []).map((member) => {
          const you = member.id === s.meId;
          const row = (
            <>
              <span className="who" aria-hidden="true">
                <PictureOr id={member.id}>{initial(member.name, member.email)}</PictureOr>
              </span>
              <span className="tx">
                <b>
                  {member.name || member.email}
                  {you && <small className="you"> · {t('settings.itsYou')}</small>}
                </b>
                <small>{member.email}</small>
              </span>
              {member.role === 'manager' && <span className="ct">{t('server.manager')}</span>}
            </>
          );
          return s.manages && !you ? (
            <button key={member.id} type="button" className="mb-row person" onClick={() => setHeld(member)}>
              {row}
            </button>
          ) : (
            <div key={member.id} className="mb-row person">
              {row}
            </div>
          );
        })}
        {s.manages && (
          <button type="button" className="mb-row srv-new" onClick={() => setInviting(true)}>
            <Icon name="plus" />
            <span className="tx">
              <b>{t('server.invite')}</b>
            </span>
          </button>
        )}
      </div>
      <p className="mb-p">{s.signedOut ? t('server.membersSignedOut', { host: s.host }) : s.manages ? t('server.membersAboutPhone') : t('server.membersAboutMember')}</p>
      {held && (
        <ActionSheet
          head={{ icon: 'person', title: held.name || held.email, sub: `${held.email} · ${t(held.role === 'manager' ? 'server.managerOf' : 'server.memberOf', { space: space.name })}` }}
          items={memberItems(s, held, space.name, () => setRemoving(held))}
          onClose={() => setHeld(null)}
        />
      )}
      {removing && (
        <AskRemove
          title={t('server.removeTitle', { name: removing.name || removing.email, space: space.name })}
          message={t('server.removeText', { name: removing.name || removing.email, space: space.name })}
          onConfirm={() => void s.remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
      {inviting && <PhoneInviteSheet space={space} onClose={() => setInviting(false)} />}
      <SpaceConnections space={space} manages={s.manages} phone />
    </>
  );
}

/** A server's page, for this device's account on it and, for its owner and admins, the people there. */
function useServerPage(server: KnownServer) {
  const host = hostOf(server.url);
  const [me, setMe] = useState<ServerAccountInfo | null>(null);
  const [people, setPeople] = useState<ServerPerson[] | null>(null);
  const [agents, setAgents] = useState<ServerAgent[] | null>(null);
  // The shared spaces the account is in; and for the owner and admins every shared space with who is
  // in it, null from a server from before that tells it.
  const [spaces, setSpaces] = useState<ServerSpace[] | null>(null);
  const [shared, setShared] = useState<ServerSharedSpace[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Its version, and a newer one out when there is one.
  const [status, setStatus] = useState<ServerStatus | null>(null);
  // For the owner and admins, what is restricted in the spaces they are in; null from a server from before permissions.
  const [restricted, setRestricted] = useState<Restricted[] | null>(null);
  const load = useCallback(async () => {
    try {
      const account = serverAccount(server.url);
      setStatus(await account.status().catch(() => null));
      const mine = await account.me();
      setMe(mine);
      noteRole(server.url, mine.role);
      setAgents(await account.agents().catch(() => []));
      setSpaces((await account.spaces()).filter((space) => !space.personal));
      setShared(mine.role === 'member' ? null : await account.sharedSpaces().catch(() => null));
      setPeople(mine.role === 'member' ? [] : await account.people());
      setRestricted(mine.role === 'member' ? null : await account.restricted().catch(() => null));
      setError(null);
    } catch (failure) {
      setPeople((now) => now ?? []);
      setError(failure instanceof RemoteSignedOut ? t('server.signInAgain', { host }) : serverFailure(failure, host));
    }
  }, [server.url, host]);
  // Again when the account's email changes: the people listed have it too.
  const email = useKnownServers().find((each) => each.url === server.url)?.email;
  useEffect(() => {
    void load();
  }, [load, email]);
  const act = async (run: () => Promise<unknown>) => {
    try {
      await run();
      await load();
    } catch (failure) {
      setError(serverFailure(failure, host));
    }
  };
  const role = me?.role ?? server.role;
  const inIt = new Set((spaces ?? []).map((space) => space.id));
  return {
    host,
    me,
    role,
    /** Its version; and, for its owner and admins, the newer one out. */
    version: status?.version ?? null,
    latest: role !== 'member' ? (status?.latest ?? null) : null,
    people,
    agents,
    error,
    /** The spaces the page lists: every shared one for the owner and admins, else those the account is in; null while asked. */
    listed:
      spaces === null
        ? null
        : shared
          ? shared.map((space) => ({ id: space.id, name: space.name, people: space.people, mine: inIt.has(space.id) }))
          : spaces.map((space) => ({ id: space.id, name: space.name, people: space.people, mine: true })),
    /** The names of the shared spaces someone is in, for the owner and admins. */
    spacesOf: (person: string) => (shared ?? []).filter((space) => space.members.includes(person)).map((space) => space.name || t('settings.unnamed')),
    everySpace: shared !== null,
    setRole: (person: ServerPerson, to: 'admin' | 'member') => act(() => serverAccount(server.url).setRole(person.id, to)),
    remove: (person: ServerPerson) => act(() => serverAccount(server.url).removePerson(person.id)),
    passwordLink: (person: ServerPerson) => () => serverAccount(server.url).passwordLink(person.id),
    /** The owner or an admin comes into a shared space they are not in. */
    join: (space: string) => act(() => serverAccount(server.url).joinSpace(space)),
    /** A space of the page, for its people and its invite link. */
    refOf: (space: { id: string; name: string }) => refOf(server, space),
    /** Restricted's rows, for the owner and admins; null while asked or from an older server. */
    restricted: restricted && restrictedRows(restricted, (id) => spaces?.find((space) => space.id === id)?.name || t('settings.unnamed')),
    /** Someone on the server by name, or as someone who left. */
    nameOf: (id: string) => {
      const person = people?.find((each) => each.id === id);
      return person ? person.name || person.email : t('access.someone');
    },
    reload: load,
  };
}

/** A restriction as the server's page has it: in which space, by its server id. */
type Restricted = ServerRestriction & { space: string };

/** A restricted file's ending, with its icon and its kind's word; a folder has none, another file is a note. */
const ENDINGS: [string, IconName, MessageKey][] = [
  [BOARD_EXT, 'board', 'create.board'],
  [TASK_LIST_EXT, 'tasks', 'create.tasks'],
  [KEYS_EXT, 'keys', 'create.keys'],
  ['.md', 'note', 'create.note'],
];

/**
 * Restricted's rows on the server's page (design/permissions.md 3.5): each with its icon, its name,
 * where it is ("Acme › Sales") and what Access says under its name ("Note in Acme › Sales").
 */
export function restrictedRows(list: readonly Restricted[], spaceName: (id: string) => string) {
  // What is in a trash keeps its restriction there, but is no file or folder of the space to open.
  return list
    .filter((rule) => !rule.path.startsWith('.scrawl/'))
    .map((rule) => {
      const file = shownName(basename(rule.path));
      const [ending, icon, kind]: (typeof ENDINGS)[number] = rule.kind === 'dir' ? ['', 'folder', 'create.folder'] : (ENDINGS.find(([each]) => file.endsWith(each)) ?? ['', 'note', 'create.note']);
      const space = spaceName(rule.space);
      const place = [space, ...dirname(rule.path).split('/').filter(Boolean).map(shownName)].join(' › ');
      return { rule, space, icon, name: file.slice(0, file.length - ending.length), place, where: t('phone.kindIn', { kind: t(kind), folder: place }) };
    });
}

type RestrictedRow = ReturnType<typeof restrictedRows>[number];

/**
 * Restricted on the server's page, for its owner and admins: what is restricted in the spaces they
 * are in, seen or not. A row opens Access, where they may add themselves; the people on it are told.
 */
function ServerRestricted({ p, url, phone }: { p: ReturnType<typeof useServerPage>; url: string; phone?: boolean }) {
  const [open, setOpen] = useState<RestrictedRow | null>(null);
  if (!p.restricted?.length) return null;
  const rows = p.restricted.map((row) => {
    const people = row.rule.people;
    const who = people.length ? (
      <span className="ch-faces srv-rs-fc" title={people.map(p.nameOf).join(', ')}>
        {people.map((id) => (
          <Face key={id} id={id} name={p.nameOf(id)} />
        ))}
      </span>
    ) : (
      t('server.restrictedNoOne')
    );
    const text = (
      <>
        <b>
          {row.name}
          <span className="pm-lk">
            <Icon name="lock" />
          </span>
        </b>
        <small>{t('server.restrictedSetBy', { place: row.place, name: p.nameOf(row.rule.by) })}</small>
      </>
    );
    return (
      <button key={`${row.rule.space}/${row.rule.path}`} type="button" className={phone ? 'mb-row srv-rs' : 'st-li srv-rs'} onClick={() => setOpen(row)}>
        <Icon name={row.icon} />
        <span className={phone ? 'tx' : 'nm'}>{text}</span>
        <span className={phone ? 'ct' : 'r'}>{who}</span>
        <Icon name="chevron" />
      </button>
    );
  });
  const access = open && (
    <AccessWindow
      target={{
        place: { url, space: open.rule.space },
        spaceName: open.space,
        path: open.rule.path,
        icon: open.icon,
        name: open.name,
        where: open.where,
        restriction: open.rule,
        rules: p.restricted.filter((each) => each.rule.space === open.rule.space).map((each) => each.rule),
      }}
      onSaved={() => {
        // So that the locks on this device follow.
        heardAccess(url, open.rule.space);
        void p.reload();
      }}
      onClose={() => setOpen(null)}
    />
  );
  return phone ? (
    <>
      <div className="mb-sec">
        <span>{t('server.restricted')}</span>
      </div>
      <div className="mb-list">{rows}</div>
      <p className="mb-p">{t('server.restrictedAbout')}</p>
      {access}
    </>
  ) : (
    <>
      <span className="st-label">{t('server.restricted')}</span>
      <p className="st-note">{t('server.restrictedAbout')}</p>
      <div className="st-list">{rows}</div>
      {access}
    </>
  );
}

/** Whether this person may act on someone on the server: the owner on everyone else, an admin on its members. */
const reaches = (p: ReturnType<typeof useServerPage>, person: ServerPerson) => person.id !== p.me?.id && (p.role === 'owner' || (p.role === 'admin' && person.role === 'member'));

/** Someone on the server whom this person may take off it, by their id: for a report of what they wrote. */
const removable = (p: ReturnType<typeof useServerPage>, id: string) => p.people?.find((person) => person.id === id && person.role !== 'owner' && reaches(p, person));

/** What the owner or an admin does to someone on the server: make an admin (the owner), a link for a new password, take them off. */
function personItems(p: ReturnType<typeof useServerPage>, person: ServerPerson, onLink: () => void, onRemove: () => void): MenuItem[] {
  const items: MenuItem[] = [];
  if (p.role === 'owner' && person.role !== 'owner') {
    items.push(
      person.role === 'admin'
        ? { label: t('server.makeMember'), icon: 'person', run: () => void p.setRole(person, 'member') }
        : { label: t('server.makeAdmin'), icon: 'person', run: () => void p.setRole(person, 'admin') },
    );
  }
  items.push({ label: t('server.passwordLink'), icon: 'keys', run: onLink });
  if (person.role !== 'owner') items.push({ label: t('server.removeFromServer'), icon: 'trash', danger: true, apart: true, run: onRemove });
  return items;
}

/**
 * Who forgot their password and asked for a link, on the server's page for its owner and admins
 * (design/server.md 6): the server sends no mail, so the link is copied here and sent by hand.
 * Nothing while no one asks, or on a server from before it.
 */
function PasswordRequests({ url, phone = false, onLink }: {
  url: string;
  phone?: boolean;
  /** Where the link could not be copied at once, the window that shows it. */
  onLink: (account: string) => void;
}) {
  const [asked, setAsked] = useState<ServerPasswordRequest[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const told = useChat().servers.find((each) => each.url === url)?.reported;
  const load = useCallback(() => serverAccount(url).passwordRequests().then(setAsked, () => undefined), [url]);
  useEffect(() => {
    void load();
    const back = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load, told]);
  if (asked.length === 0) return null;
  const act = async (run: () => Promise<unknown>) => {
    setError(null);
    try {
      await run();
    } catch (failure) {
      // Dismissed by another admin meanwhile: who is there now shows.
      if (!(failure instanceof ServerError && failure.status === 404)) setError(serverFailure(failure, hostOf(url)));
    }
    await load();
  };
  const copy = (id: string) =>
    act(async () => {
      const { link } = await serverAccount(url).passwordLink(id);
      if (await writeClipboard(link)) setCopied(id);
      else onLink(id);
    });
  const dismiss = (id: string) => act(() => serverAccount(url).dismissPasswordRequest(id));
  const head = t('server.passwordAsked', { count: asked.length });
  const label = (id: string) => (copied === id ? t('server.copied') : t('server.copyLink'));
  const when = (at: number) => `${shortDay(at)} ${timeOf(at)}`;
  const failed = error && (
    <p className={phone ? 'mb-p err' : 'st-note error'} role="alert">
      {error}
    </p>
  );
  return phone ? (
    <>
      <div className="mb-sec">
        <span>{head}</span>
      </div>
      <div className="rb-reps phone">
        {asked.map((each) => (
          <div key={each.id} className="rb-rep phone">
            <div className="h">
              <b>{each.name || each.email}</b>
              <small>{when(each.at)}</small>
            </div>
            <div className="by">{each.email}</div>
            <div className="ac">
              <button type="button" className="a" onClick={() => void copy(each.id)}>
                {label(each.id)}
              </button>
              <button type="button" className="a" onClick={() => void dismiss(each.id)}>
                {t('server.passwordDismiss')}
              </button>
            </div>
          </div>
        ))}
      </div>
      {failed}
      <p className="mb-p">{t('server.passwordAskedAbout')}</p>
    </>
  ) : (
    <>
      <span className="st-label">{head}</span>
      <div className="st-list">
        {asked.map((each) => (
          <div key={each.id} className="st-li one">
            <span className="who" aria-hidden="true">
              {initial(each.name, each.email)}
            </span>
            <span className="nm">
              <b>{each.name || each.email}</b>
              <small>{[each.name && each.email, when(each.at)].filter(Boolean).join(' · ')}</small>
            </span>
            <button type="button" className="st-btn" onClick={() => void dismiss(each.id)}>
              {t('server.passwordDismiss')}
            </button>
            <button type="button" className="st-btn go" onClick={() => void copy(each.id)}>
              {label(each.id)}
            </button>
          </div>
        ))}
      </div>
      {failed}
      <p className="st-note">{t('server.passwordAskedAbout')}</p>
    </>
  );
}

/** The server's page in Settings on a computer. */
/** What the agents row says: who is connected, by name. */
const agentNames = (agents: ServerAgent[] | null) => (agents === null ? '' : agents.length === 0 ? t('agents.noneConnected') : agents.map((agent) => agent.client || t('agents.unnamedAgent')).join(', '));

/**
 * The spaces of a server on its page: each with how many people are in it and whether it is on this
 * device, with Add for one that is not and that the account is in. For the owner and admins every
 * shared space, those they are not in said so, with People, which shows who is in it under the
 * list to manage from outside, and Join; personal spaces are only their owners'.
 */
function ServerSpaces({ p, onDevice, onAdd, opened: first }: { p: ReturnType<typeof useServerPage>; onDevice: string[]; onAdd?: (space: string) => void; opened?: string | null }) {
  const [opened, setOpened] = useState(first ?? null);
  if (!p.listed || p.listed.length === 0) return null;
  const shown = p.listed.find((space) => space.id === opened && !space.mine);
  return (
    <>
      <span className="st-label">{t('server.spacesOn')}</span>
      <p className="st-note">{t(p.everySpace ? 'server.spacesAboutAll' : 'server.spacesAboutMine')}</p>
      <div className="st-list">
        {p.listed.map((space) => {
          const here = onDevice.includes(space.id);
          return (
            <div key={space.id} className="st-li one">
              <span className="srv-sp" aria-hidden="true">
                <Icon name="space" />
              </span>
              <span className="nm">
                <b>{space.name || t('settings.unnamed')}</b>
                <small>
                  {t('count.people', { count: space.people })}
                  {!space.mine && ` · ${t('server.notInIt')}`}
                </small>
              </span>
              {here ? (
                <span className="r">{t('server.onThisDevice')}</span>
              ) : space.mine && onAdd ? (
                <button type="button" className="srv-add" onClick={() => onAdd(space.id)}>
                  {t('settings.add')}
                </button>
              ) : !space.mine && p.role !== 'member' ? (
                <span className="r srv-outside">
                  <button type="button" className="srv-count" aria-expanded={shown?.id === space.id} onClick={() => setOpened(shown?.id === space.id ? null : space.id)}>
                    {t('settings.people')}
                    <Icon name="chevron" />
                  </button>
                  <button type="button" className="srv-add" onClick={() => void p.join(space.id).then(() => setOpened(null))}>
                    {t('server.join')}
                  </button>
                </span>
              ) : (
                <span className="r" />
              )}
            </div>
          );
        })}
      </div>
      {shown && <ServerMembers key={shown.id} space={p.refOf(shown)} me={null} title={t('server.peopleIn', { space: shown.name || t('settings.unnamed') })} />}
    </>
  );
}

/** In a list of servers: a newer version of this one is out, for its owner and admins. */
export function ServerOut({ url }: { url: string }) {
  const update = useServerUpdates().find((each) => each.url === url);
  return update ? (
    <>
      {' · '}
      <span className="srv-out">{t('server.listOut', { latest: update.latest })}</span>
    </>
  ) : null;
}

export function ServerPage({ server, mine, openAt, onDevice, onAdd, onBack, onSignOut, onDeleted, onAgents, onHelp }: {
  server: KnownServer;
  /** Profile's email. */
  mine: string;
  /** A space it opens at with its people shown: one just opened there for others. */
  openAt?: string | null;
  /** The ids of the spaces on this device. */
  onDevice: string[];
  /** Adds a space of the server that the account is in to this device. */
  onAdd: (space: string) => void;
  onBack: () => void;
  onSignOut: () => void;
  /** The account was deleted on the server: its spaces and the server leave this device. */
  onDeleted: () => void;
  onAgents?: () => void;
  /** Help's page on running a server, at Updating. */
  onHelp?: () => void;
}) {
  const p = useServerPage(server);
  const signIn = useSignIn(server.url, mine);
  const note = signInNote(signIn);
  const [deletingAccount, setDeletingAccount] = useState(false);
  // The people whose spaces are shown under them, by id.
  const [opened, setOpened] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; person: ServerPerson } | null>(null);
  const [removing, setRemoving] = useState<ServerPerson | null>(null);
  const [linking, setLinking] = useState<ServerPerson | null>(null);
  const open = (event: MouseEvent, person: ServerPerson) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, person });
  };
  return (
    <>
      <button type="button" className="st-back" onClick={onBack}>
        <Icon name="chevron" />
        <span>{t('settings.backToSpaces')}</span>
      </button>
      <div className="st-space srv-page">
        <div className="top">
          <ServerIcon />
          <b>{p.host}</b>
          <small>{t(p.role === 'owner' ? 'server.youOwner' : p.role === 'admin' ? 'server.youAdmin' : 'server.youMember')}</small>
        </div>
        <div className="st-row">
          <span className="fl">{t('server.account')}</span>
          <span className="path plain">
            <SignInEmail s={signIn} />
          </span>
          <button type="button" onClick={onSignOut}>
            {t('server.signOut')}
            {onDevice.length > 0 && '…'}
          </button>
        </div>
        <div className="st-row">
          <span className="fl">{t('server.password')}</span>
          <span className="path plain">••••••••</span>
          <button type="button" aria-label={t('server.changePassword')} onClick={signIn.askPassword}>
            {t('server.change')}
          </button>
        </div>
        {note && (
          <p className={note.bad ? 'st-note error' : 'st-note'} role={note.bad ? 'alert' : 'status'}>
            {note.text}
          </p>
        )}
        <div className="st-row">
          <span className="fl">{t('agents.row')}</span>
          <span className="path plain">{agentNames(p.agents)}</span>
          {onAgents ? (
            <button type="button" onClick={onAgents}>
              {t('agents.manage')}
            </button>
          ) : (
            <span />
          )}
        </div>
        {p.version && (
          <div className="st-row">
            <span className="fl">{t('server.version')}</span>
            <span className={p.latest ? 'path plain srv-out' : 'path plain'}>{p.latest ? t('server.versionOut', { version: p.version, latest: p.latest }) : p.version}</span>
            {p.latest && onHelp ? (
              <button type="button" onClick={onHelp}>
                {t('server.howToUpdate')}
              </button>
            ) : (
              <span />
            )}
          </div>
        )}
        {p.role === 'owner' ? (
          <p className="st-note">{t('server.deleteAccountOwner')}</p>
        ) : (
          <div className="st-acts sp-delete">
            <button type="button" className="danger" onClick={() => setDeletingAccount(true)}>
              {t('server.deleteAccount')}
            </button>
            <small>{t('server.deleteAccountNote')}</small>
          </div>
        )}
      </div>
      {signIn.changing && <ChangePassword s={signIn} />}
      {deletingAccount && <DeleteAccountDialog server={server} onDeleted={onDeleted} onClose={() => setDeletingAccount(false)} />}
      {p.error && (
        <p className="srv-err" role="alert">
          <Icon name="warn" />
          <span>{p.error}</span>
        </p>
      )}
      {p.role !== 'member' && <PasswordRequests url={server.url} onLink={(id) => setLinking(p.people?.find((person) => person.id === id) ?? null)} />}
      {p.role !== 'member' && <ServerReports url={server.url} canRemove={(id) => !!removable(p, id)} onRemove={(id) => setRemoving(removable(p, id) ?? null)} />}
      <ServerSpaces p={p} onDevice={onDevice} onAdd={onAdd} opened={openAt} />
      <PeopleBlocked url={server.url} />
      {p.role !== 'member' && p.people && p.people.length > 0 && (
        <>
          <span className="st-label">{t('server.peopleOn')}</span>
          <p className="st-note">{t('server.peopleAbout')}</p>
          <div className="st-list">
            {p.people.map((person) => {
              const you = person.id === p.me?.id;
              const theirs = p.everySpace && person.spaces > 0 ? p.spacesOf(person.id) : null;
              const shown = theirs !== null && opened.includes(person.id);
              return (
                <Fragment key={person.id}>
                <div className={`st-li one${menu?.person.id === person.id ? ' menu-on' : ''}`} {...(reaches(p, person) && { onContextMenu: (event: MouseEvent) => open(event, person) })}>
                  <span className="who" aria-hidden="true">
                    {initial(person.name, person.email)}
                  </span>
                  <span className="nm">
                    <b>
                      {person.name || person.email}
                      {you && <small>{t('settings.itsYou')}</small>}
                      <span className="srv-role">{t(ROLE_WORD[person.role])}</span>
                    </b>
                    <small>{person.email}</small>
                  </span>
                  {theirs ? (
                    <button
                      type="button"
                      className="r srv-count"
                      aria-expanded={shown}
                      onClick={() => setOpened((now) => (now.includes(person.id) ? now.filter((id) => id !== person.id) : [...now, person.id]))}
                    >
                      {t('server.spacesCount', { count: person.spaces })}
                      <Icon name="chevron" />
                    </button>
                  ) : (
                    <span className="r">{t('server.spacesCount', { count: person.spaces })}</span>
                  )}
                  {reaches(p, person) && (
                    <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => open(event, person)}>
                      ···
                    </button>
                  )}
                </div>
                {shown && <div className="srv-theirs">{theirs.join(' · ')}</div>}
                </Fragment>
              );
            })}
          </div>
          <p className="st-note">{t('server.removePersonNote')}</p>
        </>
      )}
      <ServerRestricted p={p} url={server.url} />
      {menu && (
        <ContextMenu
          at={menu.at}
          items={personItems(
            p,
            menu.person,
            () => setLinking(menu.person),
            () => setRemoving(menu.person),
          )}
          onClose={() => setMenu(null)}
        />
      )}
      {removing && (
        <AskRemove
          title={t('server.removePersonTitle', { name: removing.name || removing.email, host: p.host })}
          message={t('server.removePersonText', { name: removing.name || removing.email })}
          onConfirm={() => void p.remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
      {linking && (
        <LinkDialog
          title={t('server.passwordTitle', { name: linking.name || linking.email })}
          about={(day) => t('server.passwordText', { name: linking.name || linking.email, day })}
          make={p.passwordLink(linking)}
          onClose={() => setLinking(null)}
        />
      )}
    </>
  );
}

/** The server's page on a phone: the account and Sign out, and for its owner and admins the people, each with a sheet. */
export function PhoneServerPage({ server, mine, onDevice, onSignOut, onDeleted, onAgents, onHelp }: {
  server: KnownServer;
  mine: string;
  onDevice: string[];
  onSignOut: () => void;
  /** The account was deleted on the server: its spaces and the server leave this phone. */
  onDeleted: () => void;
  onAgents?: () => void;
  onHelp?: () => void;
}) {
  const p = useServerPage(server);
  const signIn = useSignIn(server.url, mine);
  const note = signInNote(signIn);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [held, setHeld] = useState<ServerPerson | null>(null);
  const [removing, setRemoving] = useState<ServerPerson | null>(null);
  const [linking, setLinking] = useState<ServerPerson | null>(null);
  // A space the owner or an admin is not in, tapped: who is in it under the list, and Join.
  const [opened, setOpened] = useState<string | null>(null);
  const shown = p.listed?.find((space) => space.id === opened && !space.mine);
  return (
    <>
      <div className="mb-form">
        <div className="mb-group">
          <div className="mb-fr">
            <span className="fl">{t('server.account')}</span>
            <span className="in">
              <SignInEmail s={signIn} plain />
            </span>
          </div>
          {signIn.other && (
            <button type="button" className="mb-fr" onClick={() => void signIn.use()}>
              <span className="in">{t('server.useEmail', { email: signIn.mine })}</span>
            </button>
          )}
          <button type="button" className="mb-fr" onClick={signIn.askPassword}>
            <span className="fl">{t('server.password')}</span>
            <span className="in">{t('server.change')}</span>
            <Icon name="chevron" />
          </button>
          {onAgents && (
            <button type="button" className="mb-fr" onClick={onAgents}>
              <span className="fl">{t('agents.row')}</span>
              <span className="in">{agentNames(p.agents)}</span>
              <Icon name="chevron" />
            </button>
          )}
          {p.version &&
            (p.latest && onHelp ? (
              <button type="button" className="mb-fr" onClick={onHelp}>
                <span className="fl">{t('server.version')}</span>
                <span className="in srv-out">{t('server.versionOut', { version: p.version, latest: p.latest })}</span>
                <Icon name="chevron" />
              </button>
            ) : (
              <div className="mb-fr">
                <span className="fl">{t('server.version')}</span>
                <span className="in">{p.version}</span>
              </div>
            ))}
        </div>
      </div>
      {note && (
        <p className={note.bad ? 'mb-p err' : 'mb-p'} role={note.bad ? 'alert' : 'status'}>
          {note.text}
        </p>
      )}
      {p.error && <p className="mb-p err">{p.error}</p>}
      {p.role !== 'member' && <PasswordRequests url={server.url} phone onLink={(id) => setLinking(p.people?.find((person) => person.id === id) ?? null)} />}
      {p.role !== 'member' && <ServerReports url={server.url} phone canRemove={(id) => !!removable(p, id)} onRemove={(id) => setRemoving(removable(p, id) ?? null)} />}
      {p.listed && p.listed.length > 0 && (
        <>
          <div className="mb-sec">
            <span>{t('server.spacesOn')}</span>
          </div>
          <div className="mb-list">
            {p.listed.map((space) => {
              const row = (
                <>
                  <span className="tx">
                    <b>{space.name || t('settings.unnamed')}</b>
                    <small>
                      {t('count.people', { count: space.people })}
                      {!space.mine && ` · ${t('server.notInIt')}`}
                    </small>
                  </span>
                  <span className="ct">{onDevice.includes(space.id) ? t('server.onThisDevice') : ''}</span>
                </>
              );
              return !space.mine && p.role !== 'member' ? (
                <button key={space.id} type="button" className="mb-row person" aria-expanded={shown?.id === space.id} onClick={() => setOpened(shown?.id === space.id ? null : space.id)}>
                  {row}
                  <Icon name="chevron" />
                </button>
              ) : (
                <div key={space.id} className="mb-row person">
                  {row}
                </div>
              );
            })}
          </div>
          <p className="mb-p">{t(p.everySpace ? 'server.spacesAboutAll' : 'server.spacesAboutMine')}</p>
        </>
      )}
      {shown && (
        <>
          <PhoneServerMembers key={shown.id} space={p.refOf(shown)} me={null} title={t('server.peopleIn', { space: shown.name || t('settings.unnamed') })} />
          <div className="mb-list">
            <button type="button" className="mb-row srv-new" onClick={() => void p.join(shown.id).then(() => setOpened(null))}>
              <Icon name="plus" />
              <span className="tx">
                <b>{t('server.join')}</b>
              </span>
            </button>
          </div>
        </>
      )}
      {p.role !== 'member' && p.people && p.people.length > 0 && (
        <>
          <div className="mb-sec">
            <span>{t('server.peopleOn')}</span>
          </div>
          <div className="mb-list">
            {p.people.map((person) => {
              const you = person.id === p.me?.id;
              const row = (
                <>
                  <span className="who" aria-hidden="true">
                    {initial(person.name, person.email)}
                  </span>
                  <span className="tx">
                    <b>
                      {person.name || person.email}
                      {you && <small className="you"> · {t('settings.itsYou')}</small>}
                    </b>
                    <small>{person.email}</small>
                  </span>
                  <span className="ct">{t(ROLE_WORD[person.role])}</span>
                </>
              );
              return !reaches(p, person) ? (
                <div key={person.id} className="mb-row person">
                  {row}
                </div>
              ) : (
                <button key={person.id} type="button" className="mb-row person" onClick={() => setHeld(person)}>
                  {row}
                </button>
              );
            })}
          </div>
          <p className="mb-p">{t('server.peopleAbout')}</p>
        </>
      )}
      <PeopleBlocked url={server.url} phone />
      <ServerRestricted p={p} url={server.url} phone />
      <div className="mb-form">
        <div className="mb-group">
          <button type="button" className="mb-fr red" onClick={onSignOut}>
            {t('server.signOutPhone')}
          </button>
        </div>
      </div>
      {p.role === 'owner' ? (
        <p className="mb-p">{t('server.deleteAccountOwner')}</p>
      ) : (
        <>
          <div className="mb-form">
            <div className="mb-group">
              <button type="button" className="mb-fr red" onClick={() => setDeletingAccount(true)}>
                {t('server.deleteAccountPhone')}
              </button>
            </div>
          </div>
          <p className="mb-p">{t('server.deleteAccountNote')}</p>
        </>
      )}
      {signIn.changing && <ChangePassword s={signIn} />}
      {deletingAccount && <DeleteAccountSheet server={server} onDeleted={onDeleted} onClose={() => setDeletingAccount(false)} />}
      {held && (
        <ActionSheet
          head={{
            icon: 'person',
            title: held.name || held.email,
            sub: [held.email, t(ROLE_WORD[held.role]), p.everySpace && held.spaces > 0 ? p.spacesOf(held.id).join(', ') : t('server.spacesCount', { count: held.spaces })].join(' · '),
          }}
          items={personItems(
            p,
            held,
            () => setLinking(held),
            () => setRemoving(held),
          )}
          onClose={() => setHeld(null)}
        />
      )}
      {removing && (
        <AskRemove
          title={t('server.removePersonTitle', { name: removing.name || removing.email, host: p.host })}
          message={t('server.removePersonText', { name: removing.name || removing.email })}
          onConfirm={() => void p.remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
      {linking && (
        <LinkDialog
          title={t('server.passwordTitle', { name: linking.name || linking.email })}
          about={(day) => t('server.passwordText', { name: linking.name || linking.email, day })}
          make={p.passwordLink(linking)}
          onClose={() => setLinking(null)}
        />
      )}
    </>
  );
}
