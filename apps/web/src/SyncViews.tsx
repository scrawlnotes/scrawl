import { basename, dirname, type OneDriveFolder, oneDriveTakes, type SpaceSource, type SyncJob, type SyncJobResult } from '@scrawlnotes/core';
import { sizeText } from '@scrawlnotes/editor';
import { locale, type MessageKey, t } from '@scrawlnotes/i18n';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clientId, DEFAULT_CLIENT_ID, renewFailure, setClientId } from './cloud';
import { pageBox, pageWindow } from './device';
import { Icon } from './Icon';
import { useNarrow } from './narrow';
import type { Connection, SpaceSync, SpaceSyncView, SyncPhase, SyncService, SyncSnapshot, TurnView } from './sync';
import { hostOf } from './servers';
import { isDesktop } from './storage';
import { clockTime } from './text';
import { useClosedByNotice } from './sheets';
import { ago, doneGroups, percent, shortOf, takenWhy } from './syncWords';
import { useCalendarSyncLine } from './calendarSync';

export { ago, percent, shortOf, stripOf, syncedWhen } from './syncWords';

// What sync shows: its row in a space's settings, this device's name, the window to choose a
// folder of the cloud drive in, and its place in the status bar. After the Settings views of
// design/mockups.html (Sync, Connect, Choose folder) and its status bar.

/** Draws again every few seconds, so that "12 s ago" keeps up. */
export function useTicking(on: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 5000);
    return () => window.clearInterval(timer);
  }, [on]);
}

/** Where a space syncs, as its sync says it: OneDrive, or a Scrawl server by its address. */
export const placeName = (connection: Connection | null | undefined) => (connection?.server ? hostOf(connection.server) : t('sync.oneDrive'));

/** Where a space lives, from the device's list of spaces: OneDrive, or a server by its address. */
export const sourcePlace = (source: SpaceSource | null | undefined) => (source?.provider === 'server' && source.place.url ? hostOf(source.place.url) : t('sync.oneDrive'));

/**
 * Why a folder in the cloud is gone, and what to do: the personal space chooses another; a space
 * lives in its folder, so it is gone with it, or no longer open to you, and its copy stays here.
 * A space on a server is gone from it, or the person was taken out of it.
 */
export const goneLong = (space: string | null, connection?: Connection | null, why?: SpaceSync['why']) =>
  connection?.server
    ? t(why === 'removed' ? 'sync.removedLong' : 'sync.serverGoneLong', { place: placeName(connection) })
    : t(space ? 'sync.spaceGoneLong' : 'sync.folderGoneLong');

/** Signed out, and in the browser why renewing on opening did not go through, as Microsoft said it; or signed out of a server on purpose. */
export const signedOutLong = (connection?: Connection | null, why?: SpaceSync['why']) => {
  if (connection?.server && why === 'left') return t('sync.leftLong', { place: placeName(connection) });
  if (connection?.server && why === 'notYet') return t('sync.notSignedInLong', { place: placeName(connection) });
  const text = t('sync.signedOutLong', { place: placeName(connection) });
  if (connection?.server) return text;
  const failure = renewFailure();
  return failure ? `${text} ${t('sync.renewFailed', { reason: failure.reason })}` : text;
};

/** What keeps a space from syncing, in a few words, naming where it syncs; or that its person was taken out of it, or signed out. */
export function statusText(phase: Exclude<SyncPhase, 'off' | 'idle' | 'syncing'>, connection?: Connection | null, of?: { why: SpaceSync['why']; name?: string }): string {
  if (phase === 'folderGone' && connection?.server) {
    return of?.why === 'removed' ? t('sync.removed', { space: of.name || t('settings.unnamed') }) : t('sync.serverGone', { place: placeName(connection) });
  }
  if (phase === 'signedOut' && connection?.server && of?.why === 'left') return t('sync.left');
  if (phase === 'signedOut' && connection?.server && of?.why === 'notYet') return t('sync.notSignedIn', { place: placeName(connection) });
  return t(STATUS[phase], { place: placeName(connection) });
}

/**
 * Whether a space waits for a sign-in this device never gave, or took back, to a server: it is
 * Sign in, not Sign in again.
 */
export const signInFresh = (unit: Pick<SpaceSync, 'phase' | 'connection' | 'why'>) =>
  unit.phase === 'signedOut' && !!unit.connection?.server && (unit.why === 'notYet' || unit.why === 'left');

/** The sign-in a space waits for, naming where: `Sign in to kaan.scrawlnotes.com`, or `Sign in to OneDrive again`. */
export const signInAsk = (unit: Pick<SpaceSync, 'phase' | 'connection' | 'why'>) =>
  t(signInFresh(unit) ? 'sync.notSignedIn' : 'sync.signedOut', { place: placeName(unit.connection) });

/** A button that signs in: Sign in, or Sign in again where the key it had is no longer taken. */
export const signInLabel = (unit: Pick<SpaceSync, 'phase' | 'connection' | 'why'>) => t(signInFresh(unit) ? 'server.signIn' : 'sync.signInAgain');

/** Where a phase stands, in the settings: words, and the colour of its dot; `space` null for the personal one. */
function stateOf(sync: SpaceSync, space: string | null = null): { text: string; tone: 'ok' | 'busy' | 'off' | 'bad' } {
  const { phase, syncedAt, error } = sync;
  if (phase === 'syncing') return { text: t('sync.syncingPct', { pct: percent(sync.turn?.progress.share ?? 0) }), tone: 'busy' };
  if (phase === 'offline') return { text: t('sync.offlineLong', { place: placeName(sync.connection) }), tone: 'off' };
  if (phase === 'signedOut') return { text: signedOutLong(sync.connection, sync.why), tone: 'bad' };
  if (phase === 'folderGone') return { text: goneLong(space, sync.connection, sync.why), tone: 'bad' };
  if (phase === 'update') return { text: updateLong(sync.why), tone: 'bad' };
  if (phase === 'failed') return { text: t('sync.failedLong', { error: error ?? '' }), tone: 'bad' };
  const synced = syncedAt === null ? t('sync.notYet') : t('sync.syncedAgo', { ago: ago(syncedAt) });
  return { text: sync.live ? `${synced} · ${t('sync.live')}` : synced, tone: 'ok' };
}

export interface SyncRowProps {
  sync: SyncSnapshot;
  service: SyncService;
}

/**
 * The personal space's sync on its page (design/spaces.md 2.2): syncing nowhere, the places it can
 * sync with, each opening its window past the first step (`onFirst`); or where it syncs, how it
 * stands and Sync now, and under it Move to another place… (`onPlace`) and Stop syncing…. Signing
 * in again goes on in the system browser; a folder that is gone is chosen again here. Moved on
 * another device, it says where to and that syncing here stopped, and Move this device too follows
 * it (`onFollow`).
 */
export function SyncRow({ sync, service, onFirst, onPlace, onStop, onFollow }: SyncRowProps & { onFirst: (place: 'onedrive' | 'server') => void; onPlace: () => void; onStop: () => void; onFollow: () => void }) {
  const [signing, setSigning] = useState<{ cancel(): void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ownApp, setOwnApp] = useState(false);
  const [picking, setPicking] = useState<Connection['account'] | null>(null);
  const { connection } = sync;
  useTicking(connection !== null);

  useEffect(() => () => signing?.cancel(), [signing]);

  // Signs in again with the key kept. In the browser the page goes to Microsoft and comes back.
  const signIn = async () => {
    const cloud = service.cloud();
    setError(null);
    service.clearSignInError();
    if (cloud.redirects) {
      await service.leaveToSignIn('again');
      return;
    }
    const attempt = cloud.signIn('again');
    setSigning(attempt);
    try {
      await attempt.done;
      service.signedInAgain();
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === 'AbortError') return;
      const message = String(failure instanceof Error ? failure.message : failure);
      setError(message === 'timeout' ? t('sync.signInTimeout') : t('sync.signInFailed', { error: message }));
    } finally {
      setSigning(null);
    }
  };

  // Under "Synced with": what it syncs with in a card, and under it what can be done about it.
  const card = (what: ReactNode, after?: ReactNode) => (
    <>
      <span className="st-label">{t('personal.syncedWith')}</span>
      <div className="st-space">
        <div className="st-sync bare">{what}</div>
      </div>
      {after}
    </>
  );

  if (signing) {
    return card(
      <div className="what">
        <p className="waiting">
          <span className="spinner" aria-hidden="true" />
          {t('sync.waitingForBrowser')}
        </p>
        <span className="acts">
          <button
            type="button"
            className="st-btn"
            onClick={() => {
              signing.cancel();
              setSigning(null);
            }}
          >
            {t('sync.cancel')}
          </button>
        </span>
      </div>,
    );
  }

  const failed = error ?? sync.signInError;

  if (!connection) {
    const row = (icon: ReactNode, name: string, about: string, run: () => void) => (
      <button type="button" className="st-li" onClick={run}>
        {icon}
        <span className="nm">
          <b>{name}</b>
          <small>{about}</small>
        </span>
        <Icon name="chevron" />
      </button>
    );
    return (
      <>
        <p className="st-note">{t('personal.onlyHere')}</p>
        <span className="st-label">{t('personal.syncPlaces')}</span>
        <div className="st-list">
          {row(<CloudIcon />, t('sync.oneDrive'), t('personal.oneDriveAbout'), () => onFirst('onedrive'))}
          {row(<ServerIcon />, t('server.name'), t('personal.serverAbout'), () => onFirst('server'))}
        </div>
        {failed && (
          <>
            <p className="st-note err" role="alert">
              {failed}
            </p>
            {ownApp ? (
              <OwnApp onDone={() => setOwnApp(false)} />
            ) : (
              <button type="button" className="st-link" onClick={() => setOwnApp(true)}>
                {t('sync.ownApp')}
              </button>
            )}
          </>
        )}
      </>
    );
  }

  const who = connection.server ? (
    <span className="who">
      <ServerIcon />
      <b>{hostOf(connection.server)}</b>
      <small>{connection.account.email}</small>
    </span>
  ) : (
    <span className="who">
      <CloudIcon />
      <b>{t('sync.oneDrive')}</b>
      <small>
        {connection.account.email || connection.account.name} · {placeWords(connection.folder.path, connection.folder.drive)}
      </small>
    </span>
  );

  if (sync.phase === 'moved' && sync.moved) {
    const { moved } = sync;
    return card(
      <div className="what">
        {who}
        <span className="state moved" role="status">
          <Icon name="warn" />
          {t('personal.movedState', { place: placeOf(moved.to), device: moved.by || t('personal.anotherDevice') })}
        </span>
        <p>{t('personal.movedNote')}</p>
        <span className="acts">
          <button type="button" className="st-btn go" onClick={onFollow}>
            {t('personal.follow')}
          </button>
          <button type="button" className="st-btn stop" onClick={onStop}>
            {t('personal.stopDots')}
          </button>
        </span>
      </div>,
    );
  }

  const state = stateOf(sync);
  const notSynced = sync.turn?.progress.jobs.filter((job) => job.state === 'skipped' || job.state === 'refused').length ?? 0;
  return card(
    <>
      <div className="what">
        {who}
        <span className={`state ${state.tone}${sync.live ? ' live' : ''}`} role="status">
          <i />
          {state.text}
        </span>
        {failed && (
          <p className="err" role="alert">
            {failed}
          </p>
        )}
        {notSynced > 0 && <p className="small">{t('sync.notSyncedCount', { count: notSynced })}</p>}
      </div>
      {sync.phase === 'update' ? (
        <UpdateButton run={() => service.updateApp()} />
      ) : sync.phase === 'signedOut' ? (
        <button type="button" className="st-btn go" onClick={() => (connection.server ? service.askServerSignIn(connection.server, connection.account.email) : void signIn())}>
          {signInLabel(sync)}
        </button>
      ) : sync.phase === 'folderGone' && !connection.server ? (
        <button type="button" className="st-btn go" onClick={() => setPicking(connection.account)}>
          {t('sync.chooseFolder')}
        </button>
      ) : (
        <button type="button" className="st-btn" disabled={sync.phase === 'syncing'} onClick={() => service.syncNow()}>
          {t('sync.syncNow')}
        </button>
      )}
      {picking && (
        <FolderPicker
          account={picking}
          service={service}
          syncs
          onUse={(folder) => {
            setPicking(null);
            void service.connect(picking, folder);
          }}
          onCancel={() => setPicking(null)}
        />
      )}
    </>,
    <>
      <p className="st-note">{t(connection.server ? 'personal.everySpace' : 'personal.everyFolder')}</p>
      <div className="st-acts">
        <button type="button" className="st-btn" onClick={onPlace}>
          {t('personal.changePlace')}
        </button>
        <button type="button" className="st-btn stop" onClick={onStop}>
          {t('personal.stopDots')}
        </button>
      </div>
    </>,
  );
}

/**
 * The sync of a space beside the personal one, on its page: its cloud, account and folder, how it
 * stands, and Sync now; Sign in again once the key stopped working. A space lives in its cloud
 * folder, so there is no disconnecting it: it is removed from the device instead.
 */
export function SpaceSyncRow({ view, service }: { view: SpaceSyncView | undefined; service: SyncService }) {
  const [signing, setSigning] = useState<{ cancel(): void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTicking(true);
  useEffect(() => () => signing?.cancel(), [signing]);
  const signIn = async () => {
    const server = view?.connection?.server;
    if (server) {
      service.askServerSignIn(server, view.connection!.account.email);
      return;
    }
    const cloud = service.cloud();
    setError(null);
    if (cloud.redirects) {
      await service.leaveToSignIn('again');
      return;
    }
    const attempt = cloud.signIn('again');
    setSigning(attempt);
    try {
      await attempt.done;
      service.signedInAgain();
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError(t('sync.signInFailed', { error: failure instanceof Error ? failure.message : String(failure) }));
    } finally {
      setSigning(null);
    }
  };
  if (!view?.connection) {
    return (
      <div className="st-sync">
        <span className="fl">{t('sync.label')}</span>
        <div className="what">
          <p>{t('sync.notSynced')}</p>
        </div>
      </div>
    );
  }
  const state = stateOf(view, view.space);
  const { connection } = view;
  return (
    <div className="st-sync">
      <span className="fl">{t('sync.label')}</span>
      <div className="what">
        {connection.server ? (
          <span className="who">
            <ServerIcon />
            <b>{hostOf(connection.server)}</b>
            <small>{connection.account.email}</small>
          </span>
        ) : (
          <span className="who">
            <CloudIcon />
            <b>{t('sync.oneDrive')}</b>
            <small>
              {connection.account.email || connection.account.name} · {placeWords(connection.folder.path, connection.folder.drive)}
            </small>
          </span>
        )}
        <span className={`state ${state.tone}${view.live ? ' live' : ''}`} role="status">
          <i />
          {state.text}
          {connection.folder.owner && ` · ${t('settings.ownersFolder', { owner: connection.folder.owner })}`}
        </span>
        <span className="acts">
          {signing ? (
            <button type="button" className="st-btn" onClick={() => signing.cancel()}>
              {t('sync.cancel')}
            </button>
          ) : view.phase === 'update' ? (
            <UpdateButton run={() => service.updateApp()} />
          ) : view.phase === 'signedOut' ? (
            <button type="button" className="st-btn go" onClick={() => void signIn()}>
              {signInLabel(view)}
            </button>
          ) : (
            <button type="button" className="st-btn" disabled={view.phase === 'syncing'} onClick={() => service.syncNow(view.space)}>
              {t('sync.syncNow')}
            </button>
          )}
        </span>
        {signing && <p className="small">{t('sync.waitingForBrowser')}</p>}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

/** A cloud's name, by the provider a space's source names: OneDrive, or a Scrawl server. */
export function providerName(provider: string): string {
  return provider === 'onedrive' ? t('sync.oneDrive') : provider === 'server' ? t('server.name') : provider;
}

/** A folder of a cloud drive in words, as its folder window shows the way to it: "My files › Clients", or "Shared › Northwind" in someone else's drive. */
export function placeWords(path: string, drive?: string): string {
  return [t(drive ? 'sync.sharedTab' : 'sync.myFiles'), ...path.split('/').filter(Boolean)].join(' › ');
}

/** Where a mark of a move leads, in a word: OneDrive, or the server's address. */
export const placeOf = (source: { provider: string; place: { [key: string]: string } } | null | undefined) =>
  source?.provider === 'server' && source.place.url ? hostOf(source.place.url) : t('sync.oneDrive');

/** Where the personal space syncs, under its name in Settings › Spaces: nowhere, a folder of OneDrive, or a server. */
export function personalPlace(connection: Connection | null, phone = false): string {
  if (!connection) return t(phone ? 'phone.notSyncedHere' : 'settings.notSyncedHere');
  if (connection.provider === 'server') return connection.server ? hostOf(connection.server) : t('server.name');
  return `${t('sync.oneDrive')} · ${placeWords(connection.folder.path, connection.folder.drive)}`;
}

/** The user's own app registration, for those who would rather not sign in through Scrawl's. */
export function OwnApp({ onDone }: { onDone: () => void }) {
  const kept = clientId();
  const [draft, setDraft] = useState(kept === DEFAULT_CLIENT_ID ? '' : kept);
  const save = () => {
    setClientId(draft);
    onDone();
  };
  return (
    <div className="own-app">
      <p className="small">{isDesktop ? t('sync.ownAppAbout') : t('sync.ownAppAboutWeb', { address: `${window.location.origin}/` })}</p>
      <div className="st-row bare">
        <input
          value={draft}
          placeholder={t('sync.clientId')}
          aria-label={t('sync.clientId')}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            save();
          }}
        />
        <button type="button" className="primary" onClick={save}>
          {t('settings.save')}
        </button>
      </div>
    </div>
  );
}

/** This device's name, which conflict copies made here carry. */
export function ThisDevice({ sync, service }: SyncRowProps) {
  const name = sync.device.name;
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const changed = draft.trim() !== '' && draft.trim() !== name;
  const save = () => {
    if (changed) service.renameDevice(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') save();
    else if (event.key === 'Escape' && draft !== name) setDraft(name);
    else return;
    event.preventDefault();
  };
  return (
    <>
      <span className="st-label">{t('sync.thisDevice')}</span>
      <div className="st-row wide">
        <label className="fl" htmlFor="device-name">
          {t('settings.name')}
        </label>
        <input id="device-name" value={draft} autoComplete="off" onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} />
        <button type="button" className="primary" disabled={!changed} onClick={save}>
          {t('settings.save')}
        </button>
      </div>
      <p className="st-note">{t('sync.deviceAbout')}</p>
    </>
  );
}

export function CloudIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 18h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.06 4.5 4.5 0 0 0 7 18z" />
    </svg>
  );
}

/** A Scrawl server: two units of a rack. */
export function ServerIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4.5" width="16" height="6" rx="1.5" />
      <rect x="4" y="13.5" width="16" height="6" rx="1.5" />
      <path d="M7.5 7.5h.01M7.5 16.5h.01" />
    </svg>
  );
}

export function ResyncIcon() {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19.5 12a7.5 7.5 0 0 1-13.1 5M4.5 12a7.5 7.5 0 0 1 13.1-5" />
      <path d="M17.6 3.5V7h-3.5M6.4 20.5V17h3.5" />
    </svg>
  );
}

/**
 * Under Shared in the folder window, after its OneDrive folder and Shared, allow views of
 * design/mockups.html: a folder someone shared, found by the link they sent, which its owner gets
 * in OneDrive with Share › Copy link. OneDrive no longer lists what is shared with someone, so the
 * link is the way. Reaching a folder of someone else needs the wider permission, allowed here
 * once; in the browser the page goes to Microsoft for it and comes back to this window.
 */
function SharedFolderPane({ account, service, found, onFound }: {
  account: Connection['account'];
  service: SyncService;
  found: Connection['folder'] | null;
  onFound: (folder: Connection['folder'] | null) => void;
}) {
  const { allowed, signing, link, setLink, finding, error, allow } = useSharedFolder({ account, service, onFound });
  if (!allowed) {
    return (
      <div className="fp-allow">
        <CloudIcon />
        <span>{signing ? t('sync.waitingForBrowser') : t('sync.allowShared')}</span>
        {signing ? (
          <button type="button" className="st-btn" onClick={() => signing.cancel()}>
            {t('sync.cancel')}
          </button>
        ) : (
          <button type="button" className="st-btn go" onClick={() => void allow()}>
            {t('sync.allowInOneDrive')}
          </button>
        )}
        {error && (
          <p className="note err" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div className="fp-shared">
      <label className="label" htmlFor="shared-link">
        {t('sync.link')}
      </label>
      <input
        id="shared-link"
        className="field link"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        placeholder={t('sync.linkHint')}
        value={link}
        onChange={(event) => setLink(event.target.value)}
      />
      {(found || finding) && (
        <div className="list">
          {found ? (
            <div className="row on">
              <Icon name="folder" />
              <span className="name">{found.path.slice(1)}</span>
              {found.owner && <small>{t('settings.ownersFolder', { owner: found.owner })}</small>}
            </div>
          ) : (
            <p className="empty">{t('sync.loading')}</p>
          )}
        </div>
      )}
      {error ? (
        <p className="note err" role="alert">
          {error}
        </p>
      ) : (
        <p className="note">{t('sync.linkAbout')}</p>
      )}
    </div>
  );
}

/**
 * Finding a folder someone shared by its link, as the folder window and a phone's sheet do it:
 * the wider permission first, allowed once; then the link, looked up a moment after it is typed.
 */
export function useSharedFolder({ account, service, onFound }: {
  account: Connection['account'];
  service: SyncService;
  onFound: (folder: Connection['folder'] | null) => void;
}) {
  const [allowed, setAllowed] = useState(() => service.wide());
  const [signing, setSigning] = useState<{ cancel(): void } | null>(null);
  const [link, setLink] = useState('');
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => signing?.cancel(), [signing]);

  // A link is looked up as soon as it is pasted or typed out, a moment after the last key.
  useEffect(() => {
    const typed = link.trim();
    onFound(null);
    setError(null);
    if (!allowed || !/^https?:\/\/\S+$/i.test(typed)) return;
    let live = true;
    const timer = window.setTimeout(() => {
      setFinding(true);
      service.sharedFolder(typed).then(
        (folder) => {
          if (!live) return;
          setFinding(false);
          if (folder) onFound(folder);
          else setError(t('sync.linkNotFolder'));
        },
        () => {
          if (!live) return;
          setFinding(false);
          setError(t('sync.linkNotFound'));
        },
      );
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [link, allowed]);

  const allow = async () => {
    const cloud = service.cloud();
    setError(null);
    if (cloud.redirects) {
      await service.leaveToSignIn('shared');
      return;
    }
    const attempt = cloud.signIn('shared', account.email);
    setSigning(attempt);
    try {
      await attempt.done;
      setAllowed(service.wide());
    } catch (failure) {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError(t('sync.signInFailed', { error: failure instanceof Error ? failure.message : String(failure) }));
    } finally {
      setSigning(null);
    }
  };

  return { allowed, signing, link, setLink, finding, error, allow };
}

/** The folder suggested for the personal space, at the top of the drive. */
const DEFAULT_FOLDER = 'Scrawl';

interface PickerProps {
  account: Connection['account'];
  service: SyncService;
  /** The folder offered at the top of the drive, made with one click if it is not there: `Scrawl` for the personal space, a space's name for it. */
  suggested?: string;
  /** For a space: a folder someone shared can be chosen too, under Shared; `startShared` opens there. */
  withShared?: boolean;
  startShared?: boolean;
  /** Using the folder starts syncing with it, and its button says so. */
  syncs?: boolean;
  onUse: (folder: Connection['folder']) => void;
  onCancel: () => void;
}

/** What the folder window's button says: the folder used, or synced with at once. */
export const folderAction = (name: string | null | undefined, syncs: boolean): string =>
  name ? t(syncs ? 'sync.syncTo' : 'sync.use', { name }) : t(syncs ? 'sync.syncToNone' : 'sync.useNone');

/**
 * Choosing the folder of the cloud drive the space goes in: its folders, gone into and out of,
 * one chosen, a new one made in place. At the top of the drive `Scrawl` is offered, made with
 * one click if it is not there.
 */
export function FolderPicker({ account, service, suggested, withShared = false, startShared = false, syncs = false, onUse, onCancel }: PickerProps) {
  const [tab, setTab] = useState<'mine' | 'shared'>(withShared && startShared ? 'shared' : 'mine');
  const [shared, setShared] = useState<Connection['folder'] | null>(null);
  const { suggested: SUGGESTED, trail, setTrail, here, atTop, folders, failed, chosen, setChosen, making, setMaking, busy, load, enter, up, suggestedNew, target, use, make } = useFolderChoice({ service, suggested, onUse });
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    // The settings behind close on Escape too; this window takes it first.
    event.preventDefault();
    event.stopPropagation();
    if (making !== null) setMaking(null);
    else onCancel();
  };
  const onShared = tab === 'shared';

  return (
    <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <div ref={box} className="fp" role="dialog" aria-modal="true" aria-label={t('sync.chooseTitle')} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3>
          {t('sync.chooseTitle')}
          <small>{account.email || account.name}</small>
        </h3>
        {withShared && (
          <div className="st-modes fp-tabs" role="tablist" aria-label={t('sync.chooseTitle')}>
            {(['mine', 'shared'] as const).map((each) => (
              <button key={each} type="button" role="tab" aria-selected={tab === each} className={tab === each ? 'on' : undefined} onClick={() => setTab(each)}>
                {t(each === 'mine' ? 'sync.myFiles' : 'sync.sharedTab')}
              </button>
            ))}
          </div>
        )}
        {onShared ? (
          <SharedFolderPane account={account} service={service} found={shared} onFound={setShared} />
        ) : (
          <>
        <div className="crumbs">
          {trail.map((step, index) =>
            index === trail.length - 1 ? (
              <b key={step.id ?? 'top'}>{step.name}</b>
            ) : (
              <span key={step.id ?? 'top'}>
                <button type="button" onClick={() => setTrail(trail.slice(0, index + 1))}>
                  {step.name}
                </button>
                <span className="sep" aria-hidden="true">
                  ›
                </span>
              </span>
            ),
          )}
        </div>
        <div className="list" role="listbox" aria-label={here.name}>
          {!atTop && (
            <button type="button" className="row up" onClick={up}>
              ‹ {trail.at(-2)!.name}
            </button>
          )}
          {making !== null && (
            <div className="row making">
              <Icon name="folder" />
              <input
                autoFocus
                value={making}
                placeholder={t('sync.folderName')}
                aria-label={t('sync.folderName')}
                onChange={(event) => setMaking(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  void make();
                }}
              />
              <button type="button" className="st-btn go" disabled={!making.trim() || busy} onClick={() => void make()}>
                {t('sync.add')}
              </button>
              <button type="button" className="st-btn" onClick={() => setMaking(null)}>
                {t('sync.cancel')}
              </button>
            </div>
          )}
          {folders === null && !failed && <p className="empty">{t('sync.loading')}</p>}
          {suggestedNew && (
            <button
              type="button"
              role="option"
              aria-selected={chosen === `new:${SUGGESTED}`}
              className={`row${chosen === `new:${SUGGESTED}` ? ' on' : ''}`}
              onClick={() => setChosen(`new:${SUGGESTED}`)}
            >
              <Icon name="folder" />
              <span className="name">{SUGGESTED}</span>
              <small className="new">{t('sync.newTag')}</small>
            </button>
          )}
          {folders?.map((folder) => (
            <div key={folder.id} className={`row${folder.id === chosen ? ' on' : ''}`}>
              <button
                type="button"
                role="option"
                aria-selected={folder.id === chosen}
                className="pick"
                onClick={() => setChosen(folder.id)}
                onDoubleClick={() => enter(folder)}
              >
                <Icon name="folder" />
                <span className="name">{folder.name}</span>
              </button>
              <button type="button" className="open" title={t('sync.openFolder', { name: folder.name })} aria-label={t('sync.openFolder', { name: folder.name })} onClick={() => enter(folder)}>
                ›
              </button>
            </div>
          ))}
          {folders !== null && folders.length === 0 && !suggestedNew && making === null && <p className="empty">{t('sync.noFolders')}</p>}
        </div>
        {failed ? (
          <p className="note err" role="alert">
            {failed}{' '}
            <button type="button" className="st-link" onClick={() => void load(here.id)}>
              {t('sync.retry')}
            </button>
          </p>
        ) : (
          <p className="note">{t('sync.putTogether')}</p>
        )}
          </>
        )}
        <div className="foot">
          {!onShared && (
            <button type="button" className="st-btn" disabled={making !== null} onClick={() => setMaking('')}>
              {t('sync.newFolder')}
            </button>
          )}
          <button type="button" className="st-btn" onClick={onCancel}>
            {t('sync.cancel')}
          </button>
          {onShared ? (
            <button type="button" className="st-btn go" disabled={!shared} onClick={() => shared && onUse(shared)}>
              {folderAction(shared?.path.slice(1), syncs)}
            </button>
          ) : (
            <button type="button" className="st-btn go" disabled={!target || busy} onClick={() => void use()}>
              {folderAction(target, syncs)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Going through the folders of the cloud drive to choose one, as the folder window and a phone's
 * sheet do it: the folders gone into and out of, one chosen, a new one made in place, and at the
 * top of the drive the suggested folder, made when it is used if it is not there.
 */
export function useFolderChoice({ service, suggested, onUse }: { service: SyncService; suggested?: string; onUse: (folder: Connection['folder']) => void }) {
  const SUGGESTED = suggested?.trim() || DEFAULT_FOLDER;
  /** The folders gone into, from the top of the drive (id null). */
  const [trail, setTrail] = useState<{ id: string | null; name: string }[]>([{ id: null, name: t('sync.oneDrive') }]);
  const [folders, setFolders] = useState<OneDriveFolder[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** The folder chosen: an id, or `new:` and a name for the suggested one not made yet. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const here = trail.at(-1)!;
  const atTop = trail.length === 1;

  const load = async (id: string | null, choose?: string) => {
    setFolders(null);
    setFailed(null);
    try {
      const list = await service.folders(id);
      setFolders(list);
      const suggested = id === null ? list.find((f) => f.name.toLowerCase() === SUGGESTED.toLowerCase()) : undefined;
      setChosen(choose ?? suggested?.id ?? (id === null ? `new:${SUGGESTED}` : null));
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    }
  };

  useEffect(() => {
    void load(here.id);
  }, [here.id]);

  const enter = (folder: OneDriveFolder) => {
    setMaking(null);
    setTrail([...trail, { id: folder.id, name: folder.name }]);
  };
  const up = () => {
    setMaking(null);
    setTrail(trail.slice(0, -1));
  };
  const pathOf = (name: string) => `/${[...trail.slice(1).map((step) => step.name), name].join('/')}`;

  const suggestedNew = atTop && folders !== null && !folders.some((f) => f.name.toLowerCase() === SUGGESTED.toLowerCase());
  const chosenFolder = folders?.find((f) => f.id === chosen) ?? null;
  // Nothing chosen inside a folder: that folder itself.
  const target = chosenFolder ? chosenFolder.name : chosen?.startsWith('new:') ? SUGGESTED : atTop ? null : here.name;

  const use = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (chosen?.startsWith('new:')) {
        const made = await service.createFolder(here.id, SUGGESTED);
        onUse({ id: made.id, path: pathOf(made.name) });
      } else if (chosenFolder) onUse({ id: chosenFolder.id, path: pathOf(chosenFolder.name) });
      else if (here.id) onUse({ id: here.id, path: `/${trail.slice(1).map((step) => step.name).join('/')}` });
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const make = async () => {
    const name = making?.trim();
    if (!name || busy) return;
    setBusy(true);
    try {
      const made = await service.createFolder(here.id, name);
      setMaking(null);
      await load(here.id, made.id);
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return { suggested: SUGGESTED, trail, setTrail, here, atTop, folders, failed, chosen, setChosen, making, setMaking, busy, load, enter, up, suggestedNew, target, use, make };
}

export const STATUS: Record<Exclude<SyncPhase, 'off' | 'idle' | 'syncing'>, MessageKey> = {
  offline: 'sync.offline',
  signedOut: 'sync.signedOut',
  folderGone: 'sync.folderGone',
  moved: 'sync.moved',
  update: 'sync.update',
  failed: 'sync.failed',
};

/** How long a new conflict copy is pointed out in the status bar. */
const CONFLICT_SHOWN_MS = 10_000;
/** How long the pointer rests on the status bar's sync before its panel opens, and how long it may be away before it closes. */
const HOVER_OPEN_MS = 350;
const HOVER_CLOSE_MS = 300;

/** What keeps a space from going on until something is done: its row on the panel says it in the accent. */
const STOPPED: ReadonlySet<SyncPhase> = new Set(['signedOut', 'folderGone', 'failed', 'moved', 'update']);

/** Which of the spaces that sync the status bar speaks of: one in a turn, else one kept from going on, else the one synced longest ago. */
function standing(all: readonly SpaceSyncView[]): SpaceSyncView | null {
  const worst: SyncPhase[] = ['syncing', 'update', 'signedOut', 'folderGone', 'failed', 'offline'];
  for (const phase of worst) {
    const found = all.find((unit) => unit.phase === phase);
    if (found) return found;
  }
  return [...all].sort((a, b) => (a.syncedAt ?? 0) - (b.syncedAt ?? 0))[0] ?? null;
}

/** A space's key among those that sync: its id, or the personal one's. */
export const keyOf = (unit: SpaceSyncView) => unit.space ?? '';

/**
 * How sync stands in one line, for the tray's menu on the desktop: what the status bar says, with
 * the time of the last turn instead of how long ago it was, since the menu is not redrawn as time
 * goes. Empty while nothing syncs.
 */
export function trayText(all: readonly SpaceSyncView[]): string {
  const shown = standing(all);
  if (!shown) return '';
  const { phase, syncedAt } = shown;
  if (phase === 'syncing') return t('sync.syncing');
  if (phase === 'off' || phase === 'idle') return syncedAt === null ? t('sync.notYet') : t('tray.syncedAt', { time: clockTime(new Date(syncedAt).toISOString()) });
  return statusText(phase, shown.connection, shown);
}

export interface SyncStatusProps {
  sync: SyncSnapshot;
  /** A turn of one space, or of every one. */
  onSyncNow: (space?: string | null) => void;
  /** Opens Settings at a space's sync: the personal space's for null, the spaces for none. */
  onSettings: (space?: string | null) => void;
  /** Signs in again after the key stopped working: to OneDrive, or to the server of the space told. */
  onSignIn: (sync?: SpaceSyncView) => void;
  /** Goes over to a newer version, for a space a newer one synced; false when none is found. */
  onUpdate: () => Promise<boolean>;
  onOpenCopy: (path: string) => void;
  /** Opens Settings › Calendars, from the calendar tasks sync to. */
  onCalendars: () => void;
}

/**
 * Sync in the status bar: how it stands, with the share done while a turn runs, Sync now beside
 * it, and a new conflict copy for a moment. Resting the pointer on it opens the sync panel, a
 * click keeps it open; on a phone a tap opens it as a sheet. A space waiting for a sign-in is
 * said beside it even while another one syncs: one place by its name, which signs in; several
 * by how many, which opens the panel. Nothing while not connected.
 */
export function SyncStatus({ sync, onSyncNow, onSettings, onSignIn, onUpdate, onOpenCopy, onCalendars }: SyncStatusProps) {
  const calendar = useCalendarSyncLine();
  useTicking(sync.all.length > 0);
  const narrow = useNarrow();
  const [copy, setCopy] = useState<string | null>(null);
  /** The panel: shown while the pointer is on it, kept open by a click, or closed. */
  const [open, setOpen] = useState<'hover' | 'kept' | null>(null);
  const item = useRef<HTMLSpanElement>(null);
  const timers = useRef({ open: 0, close: 0 });

  // The latest conflict copy of any space.
  const conflict = sync.all.reduce<SpaceSyncView['conflict']>((latest, unit) => (unit.conflict && (!latest || unit.conflict.at > latest.at) ? unit.conflict : latest), null);
  useEffect(() => {
    if (!conflict || Date.now() - conflict.at > CONFLICT_SHOWN_MS) return;
    setCopy(conflict.path);
    const timer = window.setTimeout(() => setCopy(null), CONFLICT_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [conflict]);

  const syncing = sync.all.length > 0;
  useEffect(() => {
    if (!syncing) setOpen(null);
  }, [syncing]);

  useEffect(() => () => window.clearTimeout(timers.current.open), []);

  // Only a mouse hovers: a finger's touch is a tap, and opens the panel by the click it makes.
  const enter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || narrow) return;
    window.clearTimeout(timers.current.close);
    if (!open) timers.current.open = window.setTimeout(() => setOpen((now) => now ?? 'hover'), HOVER_OPEN_MS);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    window.clearTimeout(timers.current.open);
    timers.current.close = window.setTimeout(() => setOpen((now) => (now === 'hover' ? null : now)), HOVER_CLOSE_MS);
  };
  const close = useCallback(() => setOpen(null), []);

  // The calendar tasks sync to cannot be written: said here as a space's sign-in is, with no space synced too.
  const calendarWarning = calendar?.line.tone === 'bad' && (
    <button type="button" className="sign-in" onClick={onCalendars}>
      <Icon name="calendar" />
      {calendar.name}: {calendar.line.text}
    </button>
  );
  const shown = standing(sync.all);
  // Nothing syncs yet: the status bar is the way to Sync, which the sidebar has no row for (design/sidebar-foot.html).
  if (!shown)
    return (
      <>
        {calendarWarning}
        <span className="sync-st off">
          <button type="button" className="sync-text" onClick={() => onSettings()}>
            <CloudIcon />
            {t('sync.notSyncedShort')}
          </button>
        </span>
      </>
    );
  const { phase, syncedAt, turn } = shown;
  // The spaces waiting for a sign-in, by where: a server's address, or '' for OneDrive. Said
  // apart only while sync itself speaks of something else.
  const waiting = new Map(sync.all.filter((unit) => unit.phase === 'signedOut').map((unit) => [unit.connection?.server ?? '', unit]));
  const asking = phase === 'signedOut' ? null : waiting.size === 1 ? [...waiting.values()][0]! : waiting.size > 1 ? 'many' : null;
  // With more than one space, the one in a turn is named.
  const many = sync.all.length > 1;
  let text: ReactNode;
  if (phase === 'syncing') {
    text = (
      <>
        {many ? t('sync.syncingIn', { name: shown.name }) : t('sync.syncingShort')} <span className="pct">{percent(turn?.progress.share ?? 0)}</span>
      </>
    );
  } else if (phase === 'off' || phase === 'idle') {
    text = syncedAt === null ? t('sync.notYet') : many ? t('sync.syncedAgo', { ago: ago(syncedAt) }) : t('sync.syncedTo', { place: placeName(shown.connection), ago: ago(syncedAt) });
  } else text = statusText(phase, shown.connection, shown);
  const name = copy && basename(copy).replace(/\.[^.]+$/, '');
  return (
    <>
      {copy && (
        <button type="button" className="notice sync-copy" onClick={() => onOpenCopy(copy)}>
          {t('sync.conflictCopy', { name: name ?? '' })}
        </button>
      )}
      {asking && (
        <button
          type="button"
          className="sign-in"
          onClick={() => {
            if (asking !== 'many') onSignIn(asking);
            else {
              window.clearTimeout(timers.current.open);
              setOpen('kept');
            }
          }}
        >
          <Icon name="keys" />
          {asking === 'many' ? t('sync.signInPlaces', { count: waiting.size }) : signInAsk(asking)}
        </button>
      )}
      {calendarWarning}
      <span ref={item} className={`sync-st ${phase}`}>
        <button
          type="button"
          className={`sync-text${open ? ' on' : ''}`}
          aria-expanded={open !== null}
          aria-haspopup="dialog"
          onPointerEnter={(event) => enter(event.nativeEvent)}
          onPointerLeave={(event) => leave(event.nativeEvent)}
          onClick={() => {
            window.clearTimeout(timers.current.open);
            setOpen(open === 'kept' ? null : 'kept');
          }}
        >
          <CloudIcon />
          {text}
        </button>
        <button type="button" className="sync-now" title={t('sync.syncNow')} aria-label={t('sync.syncNow')} disabled={!many && phase === 'syncing'} onClick={() => onSyncNow()}>
          <ResyncIcon />
        </button>
      </span>
      {open &&
        createPortal(
          <SyncPanel
            sync={sync}
            narrow={narrow}
            anchor={item.current}
            kept={open === 'kept'}
            onEnter={enter}
            onLeave={leave}
            onClose={close}
            onSyncNow={onSyncNow}
            onSettings={(space) => {
              close();
              onSettings(space);
            }}
            onSignIn={(unit) => {
              close();
              onSignIn(unit);
            }}
            onUpdate={onUpdate}
            calendar={calendar}
            onCalendars={() => {
              close();
              onCalendars();
            }}
          />,
          document.body,
        )}
    </>
  );
}


/** Why a space asks for a newer version: a newer one synced it, or its server asks for one. */
export const updateLong = (why: SpaceSync['why']) => t(why === 'server' ? 'sync.updateServerLong' : 'sync.updateLong');

/**
 * Goes over to a newer version, for a space a newer one synced (design/sync-gate.md 3.4): Reload
 * on the web, Update on the desktop. It waits while the version comes down; when none is found, it
 * says so and can be pressed again.
 */
export function UpdateButton({ run, className = 'st-btn go' }: { run: () => Promise<boolean>; className?: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'none'>('idle');
  const go = () => {
    setState('busy');
    run().then(
      (found) => setState(found ? 'busy' : 'none'),
      () => setState('none'),
    );
  };
  return (
    <button type="button" className={className} disabled={state === 'busy'} title={state === 'none' ? t('sync.noUpdate') : undefined} onClick={go}>
      {state === 'busy' ? t('sync.updating') : t(isDesktop ? 'sync.updateButton' : 'status.reload')}
    </button>
  );
}

const UNITS = ['B', 'KB', 'MB', 'GB'];

/** How much of how many bytes, both in the unit of the whole, so that the part moves visibly: `12.4 MB of 42.9 MB`. */
export function bytesOf(done: number, total: number): string {
  let unit = 0;
  while (unit < UNITS.length - 1 && total >= 1024 ** (unit + 1)) unit++;
  const show = (bytes: number) => {
    if (unit === 0) return `${bytes} B`;
    const value = bytes / 1024 ** unit;
    return `${(value < 100 ? value.toFixed(1) : String(Math.round(value))).replace(/\.0$/, '')} ${UNITS[unit]}`;
  };
  return t('panel.bytes', { done: show(done), total: show(total) });
}

/** The time a turn has left, from how fast its jobs went so far; null until that can be told. */
function timeLeft(turn: TurnView): string | null {
  const { progress, sendingSince } = turn;
  if (progress.stage !== 'sending' || sendingSince === null) return null;
  const elapsed = (Date.now() - sendingSince) / 1000;
  const done = (progress.share - 0.1) / 0.9;
  if (elapsed < 3 || done <= 0.01) return null;
  const left = (elapsed * (1 - done)) / done;
  if (left < 60) return t('panel.leftMinute');
  if (left < 3600) return t('panel.leftMinutes', { count: Math.round(left / 60) });
  return t('panel.leftHours', { count: Math.round(left / 3600) });
}

export type PanelTab = 'waiting' | 'done' | 'notSynced';

export const TAB_LABEL: Record<PanelTab, MessageKey> = { waiting: 'panel.waiting', done: 'panel.done', notSynced: 'panel.notSynced' };

/** What a turn did, counted: `3 sent, 2 brought, 1 merged`. */
function summary(jobs: readonly SyncJob[], place: string): string {
  const counts = new Map<SyncJobResult, number>();
  for (const job of jobs) if (job.state === 'done' && job.result) counts.set(job.result, (counts.get(job.result) ?? 0) + 1);
  const KEYS: [SyncJobResult, MessageKey][] = [
    ['sent', 'panel.countSent'],
    ['brought', 'panel.countBrought'],
    ['merged', 'panel.countMerged'],
    ['moved', 'panel.countMoved'],
    ['copy', 'panel.countCopies'],
    ['trashed', 'panel.countTrashed'],
    ['removedThere', 'panel.countRemovedThere'],
    ['hidden', 'panel.countHidden'],
    ['alike', 'panel.countAlike'],
  ];
  return KEYS.flatMap(([result, key]) => (counts.get(result) ? [t(key, { count: counts.get(result)!, place })] : [])).join(t('list.separator'));
}

/** The icon of a job: what it did, or what it will do. */
export function JobIcon({ job }: { job: SyncJob }) {
  const what = job.state === 'done' ? job.result : job.state === 'waiting' ? job.kind : 'warn';
  const shapes: Record<string, ReactNode> = {
    up: <path d="M12 19V5M6 11l6-6 6 6" />,
    sent: <path d="M12 19V5M6 11l6-6 6 6" />,
    down: <path d="M12 5v14M6 13l6 6 6-6" />,
    brought: <path d="M12 5v14M6 13l6 6 6-6" />,
    both: <path d="M6 4v5a6 6 0 0 0 6 6M18 4v5a6 6 0 0 1-6 6v5" />,
    merged: <path d="M6 4v5a6 6 0 0 0 6 6M18 4v5a6 6 0 0 1-6 6v5" />,
    alike: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    moved: (
      <>
        <path d="M4 12h11M11 7l5 5-5 5" />
        <path d="M20 5v14" />
      </>
    ),
    copy: (
      <>
        <rect x="8" y="8" width="11" height="12" rx="2" />
        <path d="M5 15V6a2 2 0 0 1 2-2h8" />
      </>
    ),
    warn: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5v5.5M12 16.2v.3" />
      </>
    ),
  };
  const bin = <path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7" />;
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {shapes[what ?? 'alike'] ?? bin}
    </svg>
  );
}

/** What a row says on its right: a waiting job's size or what it will do, a done one's outcome. */
export function rowEnd(job: SyncJob, place: string): string {
  if (job.state === 'waiting') {
    if (job.kind === 'trash') return t('panel.willTrash');
    if (job.kind === 'removeThere') return t('panel.willRemoveThere', { place });
    if (job.kind === 'both') return t('panel.willMerge');
    return sizeText(job.size);
  }
  switch (job.result) {
    case 'sent':
      return t('panel.sentLabel');
    case 'brought':
      return t('panel.broughtLabel');
    case 'merged':
      return t('panel.mergedLabel');
    case 'moved': {
      const from = job.from ?? '';
      if (dirname(from) === dirname(job.path)) return t('panel.wasNamed', { name: basename(from) });
      return t('panel.from', { place: dirname(from) ? basename(dirname(from)) : t('panel.top') });
    }
    case 'copy':
      return t('panel.copyLabel');
    case 'trashed':
      return t('panel.trashedLabel');
    case 'removedThere':
      return t('panel.removedThereLabel', { place });
    default:
      return t('panel.alikeLabel');
  }
}

/** Why a file was not synced, in a sentence. */
export function reasonOf(job: SyncJob, place: string): string {
  if (job.state === 'skipped') return job.reason === 'here' ? t('panel.changedHere') : t('panel.changedThere', { place });
  const bad = [...new Set([...job.path].filter((c) => '"*:<>?\\|'.includes(c)))].map((c) => t('quote', { name: c }));
  if (bad.length === 0 || job.path.split('/').some((name) => !oneDriveTakes(name.replace(/["*:<>?\\|]/g, '')))) return t('panel.badName');
  const chars = bad.length === 1 ? bad[0]! : `${bad.slice(0, -1).join(t('list.separator'))}${t('list.or')}${bad.at(-1)}`;
  return t('panel.badChars', { chars });
}

const ROW = 26;
const ROW_NARROW = 34;

/** Where a row's file is: its space's name with every space in one list, and its folder. */
const whereOf = ({ job, name }: PanelRow) => [name, dirname(job.path)].filter(Boolean).join(' · ');

/** A long list of jobs, of which only the rows in sight are drawn. */
function JobRows({ rows, height, head }: { rows: readonly PanelRow[]; height: number; head?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const lead = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [seen, setSeen] = useState(480);
  useLayoutEffect(() => {
    if (box.current) setSeen(box.current.clientHeight || 480);
  }, [rows.length]);
  const first = Math.max(0, Math.floor(top / height) - 10);
  const last = Math.min(rows.length, Math.ceil((top + seen) / height) + 10);
  return (
    // The rows start under the head, which scrolls with them.
    <div ref={box} className="sp-list" onScroll={(event) => setTop(event.currentTarget.scrollTop - (lead.current?.offsetHeight ?? 0))}>
      {head && <div ref={lead}>{head}</div>}
      <div className="sp-rows" style={{ height: rows.length * height }}>
        {rows.slice(first, last).map((row, index) => (
          <div key={first + index} className={`sp-row${row.job.state === 'waiting' ? ' wait' : ''}`} style={{ top: (first + index) * height, height }}>
            <JobIcon job={row.job} />
            <span className="nm" title={row.job.path}>
              {basename(row.job.path)}
              {whereOf(row) && <small>{whereOf(row)}</small>}
            </span>
            <span className="r">{rowEnd(row.job, row.place)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** How a space's sync stands, on its row of the panel: `Synced 12 s ago`, `Syncing 38%`. */
export function standingOf(unit: SpaceSync): string {
  if (unit.phase === 'syncing') return t('sync.syncingPct', { pct: percent(unit.turn?.progress.share ?? 0) });
  if (unit.phase === 'idle' || unit.phase === 'off') return unit.syncedAt === null ? t('sync.notYet') : t('sync.syncedAgo', { ago: ago(unit.syncedAt) });
  if (unit.phase === 'signedOut' && unit.connection?.server && unit.why === 'notYet') return t('sync.notSignedInShort');
  return statusText(unit.phase, unit.connection, unit);
}

/**
 * How sync stands in a word, beside the Sync row of a phone's Browse: a space kept from going on
 * first, then one in a turn, else the one synced longest ago; Off when nothing syncs.
 */
export function syncWord(sync: SyncSnapshot): { text: string; bad: boolean } {
  const shown = sync.all.find((unit) => shortOf(unit).bad) ?? standing(sync.all);
  return shown ? shortOf(shown) : { text: t('phone.off'), bad: false };
}

/** Where a space's turn is: whether one runs, how far it is, the file going now, and the turn whose files are told as done. */
function turnState({ phase, turn, lastDone }: SpaceSync) {
  const running = phase === 'syncing' && turn !== null && turn.endedAt === null;
  const progress = turn?.progress;
  const current = running ? (progress?.current ?? null) : null;
  const doneFrom = running ? turn : (lastDone ?? turn);
  return { running, progress, current, doneFrom };
}

/** A space's files by tab: waiting to go, done, and not synced. */
function listsOf({ progress, current, doneFrom }: ReturnType<typeof turnState>): Record<PanelTab, SyncJob[]> {
  const jobs = progress?.jobs ?? [];
  return {
    waiting: jobs.filter((job) => job.state === 'waiting' && job.path !== current?.path),
    done: (doneFrom?.progress.jobs ?? []).filter((job) => job.state === 'done'),
    notSynced: jobs.filter((job) => job.state === 'skipped' || job.state === 'refused'),
  };
}

/** The tabs a turn has, and the one shown first. */
function tabsOf(running: boolean, stopped: boolean, lists: Record<PanelTab, readonly unknown[]>): { tabs: PanelTab[]; fallback: PanelTab } {
  const waits = running || (stopped && lists.waiting.length > 0);
  return { tabs: waits ? ['waiting', 'done', 'notSynced'] : ['done', 'notSynced'], fallback: waits ? 'waiting' : lists.notSynced.length > 0 ? 'notSynced' : 'done' };
}

/** What a space's turn shows: whether one runs, how far it is, the file going now, its files by tab, and the tab shown first. */
export function useTurnLists(sync: SpaceSync) {
  const state = turnState(sync);
  const { turn, lastDone } = sync;
  // The jobs change in place; the versions tell when.
  const lists = useMemo(() => listsOf(state), [turn?.version, lastDone?.version, state.current?.path, state.running]);
  return { ...state, lists, ...tabsOf(state.running, turn?.stopped === true, lists) };
}

/** A row of the panel's list: a job, where its space syncs, and with every space in one list, the space's name. */
interface PanelRow {
  job: SyncJob;
  place: string;
  name?: string;
  /** The space's name, in one list or not. */
  space: string;
}

/**
 * Every space's files by tab in one list, each with its space: what the spaces did last, the
 * newest first, and what waits or was not synced in the turns that run.
 */
function allLists(units: readonly SpaceSyncView[]) {
  const rows: Record<PanelTab, PanelRow[]> = { waiting: [], done: [], notSynced: [] };
  const endOf = (unit: SpaceSyncView) => {
    const from = turnState(unit).doneFrom;
    return from ? (from.endedAt ?? Date.now()) : 0;
  };
  let running = false;
  let stopped = false;
  let changedAt: number | null = null;
  for (const unit of [...units].sort((a, b) => endOf(b) - endOf(a))) {
    const state = turnState(unit);
    const lists = listsOf(state);
    const place = placeName(unit.connection);
    for (const tab of ['waiting', 'done', 'notSynced'] as const) rows[tab].push(...lists[tab].map((job) => ({ job, place, name: unit.name, space: unit.name })));
    running ||= state.running;
    stopped ||= unit.turn?.stopped === true && lists.waiting.length > 0;
    if (lists.done.length > 0) changedAt = Math.max(changedAt ?? 0, endOf(unit));
  }
  return { rows, changedAt, ...tabsOf(running, stopped, rows) };
}

/**
 * A space's turn in a line: while it runs what it is at, its files, bytes and time left; after it
 * what the last turn did; kept from going on, what is wrong and what to do.
 */
export function turnLine(sync: SpaceSyncView, running: boolean, doneFrom: TurnView | null): string {
  const { phase, turn } = sync;
  const progress = turn?.progress;
  if (running && progress) {
    if (progress.stage === 'reading') return progress.looked > 0 ? t('panel.readingCount', { count: progress.looked }) : t('panel.reading');
    if (progress.stage === 'checking') return t('panel.checking', { count: progress.looked });
    const parts = [t('panel.files', { done: progress.files.done, count: progress.files.total })];
    if (progress.bytes.total > 0) parts.push(bytesOf(progress.bytes.done, progress.bytes.total));
    const left = timeLeft(turn!);
    if (left) parts.push(left);
    return parts.join(' · ');
  }
  if (phase === 'idle' || phase === 'off' || phase === 'syncing') {
    const said = doneFrom ? summary(doneFrom.progress.jobs, placeName(sync.connection)) : '';
    if (!said) return t('panel.nothing');
    if (doneFrom === turn) return t('panel.lastTurn', { summary: said });
    return t('panel.lastChanges', { ago: ago(doneFrom!.endedAt ?? doneFrom!.startedAt), summary: said });
  }
  if (phase === 'offline') return t('sync.offlineLong', { place: placeName(sync.connection) });
  if (phase === 'signedOut') return signedOutLong(sync.connection, sync.why);
  if (phase === 'folderGone') return goneLong(sync.space, sync.connection, sync.why);
  if (phase === 'update') return updateLong(sync.why);
  return t('sync.failedLong', { error: sync.error ?? '' });
}

/** What a tab with nothing in it says. */
export function emptyOf(tab: PanelTab, running: boolean, stage: string | undefined): string {
  if (tab === 'waiting') return running && stage !== 'sending' ? t('panel.planComing') : t('panel.nothingWaits');
  return tab === 'done' ? t('panel.nothingDone') : t('panel.allSynced');
}

interface PanelProps {
  sync: SyncSnapshot;
  narrow: boolean;
  /** The status bar's sync, which the panel stands above. */
  anchor: HTMLElement | null;
  /** Opened by a click: it stays until closed. */
  kept: boolean;
  onEnter: (event: PointerEvent) => void;
  onLeave: (event: PointerEvent) => void;
  onClose: () => void;
  onSyncNow: (space?: string | null) => void;
  onSettings: (space?: string | null) => void;
  onSignIn: (sync: SpaceSyncView) => void;
  onUpdate: () => Promise<boolean>;
  /** The calendar tasks sync to, on its own row under the spaces. */
  calendar: ReturnType<typeof useCalendarSyncLine>;
  onCalendars: () => void;
}

/**
 * The sync panel, after the Sync panel, Sync done and Sync phone views of design/mockups.html.
 * While a turn runs: the share done, files and bytes, the time left, the file going now, and
 * what waits, in the order it goes. After a turn: what it did, and what could not be synced,
 * and why. It only tells. A space may hold thousands of files: one tab shows at a time, and
 * only the rows in sight are drawn.
 */
function SyncPanel({ sync: whole, narrow, anchor, kept, onEnter, onLeave, onClose, onSyncNow, onSettings, onSignIn, onUpdate, calendar, onCalendars }: PanelProps) {
  useClosedByNotice(onClose);
  const box = useRef<HTMLElement>(null);
  // With more than one space, each is a row on top. Under them every space is told in one list,
  // whatever turn goes on where; one space alone when it is chosen, or when it cannot go on.
  const [picked, setPicked] = useState<string | null>(null);
  const units = whole.all;
  const many = units.length > 1;
  const problem = units.find((unit) => STOPPED.has(unit.phase) || unit.phase === 'offline');
  const one = units.find((unit) => keyOf(unit) === picked) ?? problem ?? (many ? undefined : units[0]);
  const all = many && !one;
  // A space moving files now is told over the list; one only looking for what changed is not.
  const working = units.find((unit) => unit.phase === 'syncing' && unit.turn?.endedAt === null && unit.turn.progress.stage === 'sending' && unit.turn.progress.jobs.length > 0);
  const sync: SpaceSyncView = one ?? working ?? standing(units) ?? { ...whole, space: null, name: '' };
  const { phase, turn } = sync;
  const own = useTurnLists(sync);
  const together = all ? allLists(units) : null;
  const running = own.running && (!all || sync === working);
  const { progress, current, doneFrom } = own;
  const where = placeName(sync.connection);
  const lists: Record<PanelTab, PanelRow[]> = together?.rows ?? {
    waiting: own.lists.waiting.map((job) => ({ job, place: where, space: sync.name })),
    done: own.lists.done.map((job) => ({ job, place: where, space: sync.name })),
    notSynced: own.lists.notSynced.map((job) => ({ job, place: where, space: sync.name })),
  };
  const { tabs, fallback } = together ?? own;
  const [chosen, setChosen] = useState<PanelTab | null>(null);
  const tab = chosen && tabs.includes(chosen) ? chosen : fallback;

  // Kept open: Escape and a click elsewhere close it. Shown by hovering, it goes with the pointer.
  useEffect(() => {
    const onKey = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    const onDown = (event: MouseEvent | globalThis.MouseEvent) => {
      const target = event.target as Node;
      if (box.current?.contains(target) || anchor?.contains(target)) return;
      if (kept || narrow) onClose();
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [kept, narrow, anchor, onClose]);

  // A finger pulling the sheet's handle down closes it.
  const pull = useRef<number | null>(null);

  let place: CSSProperties = {};
  if (!narrow && anchor) {
    const rect = pageBox(anchor);
    const page = pageWindow();
    place = { right: Math.max(8, page.width - rect.right - 6), bottom: page.height - rect.top + 6, maxHeight: Math.min(486, rect.top - 16) };
  }

  let title: ReactNode;
  if (running && progress) {
    title = (
      <>
        <b>{many ? t('panel.syncingIn', { name: sync.name, place: placeName(sync.connection) }) : t('panel.syncing', { place: placeName(sync.connection) })}</b>
        <span className="pct">{percent(progress.share)}</span>
      </>
    );
  } else if (all) {
    const last = Math.max(...units.map((unit) => unit.syncedAt ?? 0));
    title = (
      <>
        <b>{t('panel.syncedAll')}</b>
        {last > 0 && <small>{ago(last)}</small>}
      </>
    );
  } else if (phase === 'idle' || phase === 'off' || phase === 'syncing') {
    title = (
      <>
        <b>{t('panel.synced', { place: placeName(sync.connection) })}</b>
        {sync.syncedAt !== null && <small>{ago(sync.syncedAt)}</small>}
      </>
    );
  } else {
    // With more than one space, the one told is named.
    const state = phase === 'signedOut' && sync.connection?.server && sync.why === 'notYet' ? t('sync.notSignedInHere') : statusText(phase, sync.connection, sync);
    title = <b>{many ? t('panel.of', { name: sync.name, state }) : state}</b>;
  }
  const sub =
    together && !running
      ? together.changedAt === null
        ? t('panel.nothing')
        : t('panel.lastChangesAt', { ago: ago(together.changedAt) })
      : turnLine(sync, running, doneFrom);
  // Waiting for a sign-in with nothing done or to do: no tabs, nothing in them.
  const bare = phase === 'signedOut' && tabs.every((each) => lists[each].length === 0);

  const count = (which: PanelTab) => lists[which].length;
  const shown = lists[tab];
  const empty = emptyOf(tab, running, progress?.stage);
  const height = narrow ? ROW_NARROW : ROW;
  const groups = tab === 'done' ? doneGroups(shown, (row) => row.job) : null;
  // Done's top: what went from this device for good, then what took another name, with why.
  const head = groups && (groups.gone.length > 0 || groups.taken.length > 0) && (
    <>
      {groups.gone.length > 0 && (
        <>
          <div className="sp-gone">
            <Icon name="lock" />
            <span>
              <b>{t('panel.goneTitle')}</b>
              <small>{t('panel.goneAbout')}</small>
            </span>
          </div>
          {groups.gone.map((row) => (
            <div key={`${row.name ?? ''}/${row.job.path}`} className="sp-row out" style={{ height }}>
              <Icon name={row.job.items === undefined ? 'file' : 'folder'} />
              <span className="nm" title={row.job.path}>
                {basename(row.job.path)}
                <small>{whereOf(row) || row.space}</small>
              </span>
              <span className="r">{row.job.items ? t('count.items', { count: row.job.items }) : t('panel.goneLabel')}</span>
            </div>
          ))}
          {groups.gone.length < shown.length && <div className="sp-sep" />}
        </>
      )}
      {groups.taken.map((row) => (
        <div key={`${row.name ?? ''}/${row.job.path}`} className="sp-row taken">
          <JobIcon job={row.job} />
          <span className="nm" title={row.job.path}>
            {basename(row.job.path)}
            {whereOf(row) && <small>{whereOf(row)}</small>}
            <span className="why">{takenWhy(row.space, row.job)}</span>
          </span>
          <span className="r">{rowEnd(row.job, row.place)}</span>
        </div>
      ))}
    </>
  );

  const panel = (
    <section
      ref={box}
      className={`sp${narrow ? ' sheet' : ''}`}
      style={place}
      role="dialog"
      aria-label={t('panel.title')}
      onPointerEnter={(event) => onEnter(event.nativeEvent)}
      onPointerLeave={(event) => onLeave(event.nativeEvent)}
    >
      {narrow && (
        <span
          className="grab"
          aria-hidden="true"
          onPointerDown={(event) => (pull.current = event.clientY)}
          onPointerUp={(event) => {
            if (pull.current !== null && event.clientY - pull.current > 48) onClose();
            pull.current = null;
          }}
        />
      )}
      {many && (
        <div className="sp-spaces" role="listbox" aria-label={t('panel.spaces')}>
          {units.map((unit) => (
            <button
              key={keyOf(unit)}
              type="button"
              role="option"
              aria-selected={unit === one}
              className={unit === one ? 'sp-sp on' : 'sp-sp'}
              // The one chosen, chosen again, gives every space back.
              onClick={() => setPicked(keyOf(unit) === picked ? null : keyOf(unit))}
            >
              <Icon name="space" />
              <span className="nm">{unit.name}</span>
              <span className={STOPPED.has(unit.phase) ? 'r bad' : 'r'}>
                {unit.phase === 'signedOut' && <Icon name="keys" />}
                {standingOf(unit)}
              </span>
            </button>
          ))}
        </div>
      )}
      {calendar && (
        <div className="sp-spaces sp-cal">
          <button type="button" className="sp-sp" onClick={onCalendars}>
            <Icon name="calendar" />
            <span className="nm">{calendar.name}</span>
            <span className={calendar.line.tone === 'bad' ? 'r bad' : 'r'}>
              {calendar.line.tone === 'busy' && <span className="spin" aria-hidden="true" />}
              {calendar.line.text}
            </span>
          </button>
        </div>
      )}
      <div className="sp-head">
        <div className="sp-title">
          {title}
          {narrow && (
            <button type="button" className="x" title={t('panel.close')} aria-label={t('panel.close')} onClick={onClose}>
              ×
            </button>
          )}
        </div>
        {running && progress && (
          <div className="sp-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(progress.share * 100)}>
            <i style={{ width: `${Math.floor(progress.share * 1000) / 10}%` }} />
          </div>
        )}
        {sub && <div className="sp-sub">{sub}</div>}
        {current && current.size >= 512 * 1024 && (
          <div className="sp-now">
            <JobIcon job={{ path: current.path, kind: current.kind, size: current.size, state: 'waiting' }} />
            <span className="nm" title={current.path}>
              {basename(current.path)}
            </span>
            <small>{bytesOf(current.done, current.size)}</small>
            <div className="sp-bar">
              <i style={{ width: `${Math.min(100, (current.done / current.size) * 100)}%` }} />
            </div>
          </div>
        )}
      </div>
      {!bare && (
        <div className="sp-tabs" role="tablist">
          {tabs.map((each) => (
            <button key={each} type="button" role="tab" aria-selected={each === tab} className={each === tab ? 'on' : undefined} onClick={() => setChosen(each)}>
              {t(TAB_LABEL[each])}
              <small className={each === 'notSynced' && count(each) > 0 ? 'warn' : undefined}>{count(each).toLocaleString(locale())}</small>
            </button>
          ))}
        </div>
      )}
      {bare ? null : shown.length === 0 ? (
        <p className="sp-empty">{empty}</p>
      ) : tab === 'notSynced' ? (
        <div className="sp-list">
          {shown.map((row) => (
            <div key={`${row.name ?? ''}/${row.job.path}`} className="sp-row bad">
              <JobIcon job={row.job} />
              <span className="nm" title={row.job.path}>
                {basename(row.job.path)}
                {whereOf(row) && <small>{whereOf(row)}</small>}
                <span className="why">{reasonOf(row.job, row.place)}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        <JobRows key={tab} rows={groups?.rest ?? shown} height={height} head={head} />
      )}
      <div className="sp-foot">
        {!narrow && (
          <span className="left">
            {running
              ? t('panel.started', { ago: ago(turn!.startedAt) })
              : // Waiting for a sign-in: where, and with which account.
                phase === 'signedOut' && sync.connection
                ? `${placeName(sync.connection)} · ${sync.connection.account.email || sync.connection.account.name}`
                : t('panel.when')}
          </span>
        )}
        <button type="button" className="st-btn" onClick={() => onSettings(all ? undefined : sync.space)}>
          {t('panel.settings')}
        </button>
        {phase === 'update' ? (
          <UpdateButton run={onUpdate} />
        ) : phase === 'signedOut' ? (
          <button type="button" className="st-btn go" onClick={() => onSignIn(sync)}>
            {signInLabel(sync)}
          </button>
        ) : (
          !running && (
            <button type="button" className="st-btn go" onClick={() => onSyncNow(many && !all ? sync.space : undefined)}>
              {t('sync.syncNow')}
            </button>
          )
        )}
      </div>
    </section>
  );

  if (!narrow) return panel;
  return (
    <>
      <div className="sp-backdrop" onMouseDown={onClose} />
      {panel}
    </>
  );
}
