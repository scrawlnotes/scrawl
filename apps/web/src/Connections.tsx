import { type ChatInfo, type RoomConnection, ServerError, type SpaceConnection } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type MouseEvent, useEffect, useState } from 'react';
import { Face, shortDay } from './ChatFaces';
import { type ChatServer, store } from './chatStore';
import { ConfirmDialog, ContextMenu, type MenuItem } from './dialogs';
import { Icon } from './Icon';
import type { ServerSpaceRef } from './ServerPeople';
import { serverAccount } from './servers';
import { ActionSheet } from './sheets';
import { lastOf } from './Webhooks';

// The apps let into a space, which post in its rooms under their own name (design/chat.md 36;
// design/mockups.html, Messaging): on the space's page under its people, once there is one, with
// Remove for its managers; and in a private room's Info, where each posts only once it is added.

const appFace = (url: string, app: Pick<SpaceConnection, 'id' | 'name' | 'picture'>) => <Face id={app.id} name={app.name} app={{ url, id: app.id, picture: app.picture }} />;

const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();

/** Who let an app in, and when: today, or on Jan 1. */
const addedText = (name: string, at: number) => (isToday(at) ? t('chat.connectionToday', { name }) : t('chat.connectionOn', { name, day: shortDay(at) }));

/** A space's Connections, under its people: who added each app and when it last wrote; nothing while the space has none. */
export function SpaceConnections({ space, manages, phone = false }: { space: ServerSpaceRef; manages: boolean; phone?: boolean }) {
  const url = space.source?.place.url ?? '';
  const id = space.source?.place.space ?? '';
  const [apps, setApps] = useState<SpaceConnection[]>([]);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; app: SpaceConnection } | null>(null);
  const [removing, setRemoving] = useState<SpaceConnection | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    serverAccount(url)
      .connections(id)
      .then(
        (found) => live && setApps(found),
        // Out of reach, or a server from before this: the page goes without.
        () => live && setApps([]),
      );
    return () => {
      live = false;
    };
  }, [url, id]);
  if (!apps.length) return null;
  const remove = async (app: SpaceConnection) => {
    setRemoving(null);
    setFailed(false);
    try {
      await serverAccount(url).removeConnection(id, app.id);
      setApps((list) => list.filter((each) => each.id !== app.id));
    } catch {
      setFailed(true);
    }
  };
  const items = (app: SpaceConnection): MenuItem[] => (manages ? [{ label: t('server.removeFromSpace', { space: space.name }), icon: 'trash', danger: true, run: () => setRemoving(app) }] : []);
  const open = (event: MouseEvent, app: SpaceConnection) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, app });
  };
  const asking = removing && (
    <ConfirmDialog
      title={t('server.removeTitle', { name: removing.name, space: space.name })}
      message={t('server.connectionRemoveText')}
      action={t('server.remove')}
      danger
      onConfirm={() => void remove(removing)}
      onClose={() => setRemoving(null)}
    />
  );
  const about = t('server.connectionsAbout', { space: space.name });
  if (phone) {
    return (
      <>
        <div className="mb-sec">
          <span>{t('chat.connections')}</span>
        </div>
        {failed && <p className="mb-p err">{t('chat.notChanged')}</p>}
        <div className="mb-list cn-list">
          {apps.map((app) => (
            <button key={app.id} type="button" className="mb-row person" onClick={(event) => open(event, app)}>
              {appFace(url, app)}
              <span className="tx">
                <b>{app.name}</b>
                <small>{lastOf(app)}</small>
              </span>
              <Icon name="chevron" />
            </button>
          ))}
        </div>
        <p className="mb-p">{about}</p>
        {menu && (
          <ActionSheet
            head={{ icon: 'plug', picture: appFace(url, menu.app), title: menu.app.name, sub: addedText(menu.app.addedBy, menu.app.addedAt) }}
            items={items(menu.app)}
            onClose={() => setMenu(null)}
          />
        )}
        {asking}
      </>
    );
  }
  return (
    <>
      <div className="st-acts srv-people">
        <span className="st-label">{t('chat.connections')}</span>
      </div>
      <p className="st-note">{about}</p>
      {failed && (
        <p className="srv-err" role="alert">
          <Icon name="warn" />
          <span>{t('chat.notChanged')}</span>
        </p>
      )}
      <div className="st-list cn-list">
        {apps.map((app) => (
          <div key={app.id} className={`st-li one${menu?.app.id === app.id ? ' menu-on' : ''}`} {...(manages && { onContextMenu: (event: MouseEvent) => open(event, app) })}>
            {appFace(url, app)}
            <span className="nm">
              <b>{app.name}</b>
              <small>{addedText(app.addedBy, app.addedAt)}</small>
            </span>
            <span className="r">{lastOf(app)}</span>
            {manages && (
              <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => open(event, app)}>
                ···
              </button>
            )}
          </div>
        ))}
      </div>
      {menu && <ContextMenu at={menu.at} items={items(menu.app)} onClose={() => setMenu(null)} />}
      {asking}
    </>
  );
}

/** The apps a private room's space has, for whoever changes the room; null while they are not read, and where there is nothing to add. */
export function useRoomConnections(server: ChatServer, chat: ChatInfo) {
  const [list, setList] = useState<RoomConnection[] | null>(null);
  const asks = chat.kind === 'private' && chat.manage === true;
  useEffect(() => {
    if (!asks) return setList(null);
    let live = true;
    store
      .server(server.url)!
      .connections(chat.id)
      .then(
        (found) => live && setList(found),
        // Refused, or a server from before this; out of reach, what was read stays.
        (error: unknown) => live && error instanceof ServerError && setList(null),
      );
    return () => {
      live = false;
    };
  }, [server.url, chat.id, asks]);
  return { list, setList };
}

export type RoomConnectionsState = ReturnType<typeof useRoomConnections>;

/** Adds an app to the room or takes it out, and reads the list again. */
function useChange(server: ChatServer, chat: ChatInfo, apps: RoomConnectionsState, say: (text: string) => void) {
  const [busy, setBusy] = useState(false);
  // Busy buttons stay focused (not `disabled`): losing the focus would leave Escape with no window to close.
  const change = async (app: RoomConnection) => {
    if (busy) return;
    setBusy(true);
    const one = store.server(server.url)!;
    try {
      if (app.added) await one.removeConnection(chat.id, app.id);
      else await one.addConnection(chat.id, app.id);
      apps.setList(await one.connections(chat.id));
    } catch {
      say(t('chat.notChanged'));
    }
    setBusy(false);
  };
  return { busy, change };
}

const hereText = (app: RoomConnection) => (app.added ? addedText(app.added.by, app.added.at) : t('chat.connectionNotHere'));

/** A private room's Connections in Info's Settings on a computer: each app of its space, with Add or Remove. */
export function RoomConnectionsCard({ server, chat, apps, say }: { server: ChatServer; chat: ChatInfo; apps: RoomConnectionsState; say: (text: string) => void }) {
  const { busy, change } = useChange(server, chat, apps, say);
  return (
    <div className="ci-card">
      <div className="ci-r">
        <span className="tx">
          <b>{t('chat.connections')}</b>
          <p>{t('chat.connectionsAbout')}</p>
        </span>
      </div>
      {apps.list!.map((app) => (
        <div key={app.id} className="ci-r wh-r">
          {appFace(server.url, app)}
          <span className="tx">
            <b>{app.name}</b>
            <small>{hereText(app)}</small>
          </span>
          {(app.added || chat.archived === null) && (
            <button type="button" className="st-btn" aria-disabled={busy || undefined} aria-label={t(app.added ? 'chat.removeNamed' : 'chat.addNamed', { name: app.name })} onClick={() => void change(app)}>
              {t(app.added ? 'chat.remove' : 'chat.add')}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** The same as a phone's page of the room. */
export function PhoneRoomConnections({ server, chat, apps, say }: { server: ChatServer; chat: ChatInfo; apps: RoomConnectionsState; say: (text: string) => void }) {
  const { busy, change } = useChange(server, chat, apps, say);
  if (!apps.list) return <p className="chp-none">{t('chat.loading')}</p>;
  return (
    <div className="wh-list">
      <p>{t('chat.connectionsAbout')}</p>
      <div className="mb-group">
        {apps.list.map((app) => (
          <div key={app.id} className="mb-fr wh-r">
            {appFace(server.url, app)}
            <span className="tx">
              <b>{app.name}</b>
              <small>{hereText(app)}</small>
            </span>
            {(app.added || chat.archived === null) && (
              <button type="button" className={app.added ? 'cn-act red' : 'cn-act'} aria-disabled={busy || undefined} aria-label={t(app.added ? 'chat.removeNamed' : 'chat.addNamed', { name: app.name })} onClick={() => void change(app)}>
                {t(app.added ? 'chat.remove' : 'chat.add')}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
