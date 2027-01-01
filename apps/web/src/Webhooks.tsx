import { type ChatInfo, type ChatWebhook, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type ReactNode, useEffect, useState } from 'react';
import { Face, shortDay, timeOf } from './ChatFaces';
import { type ChatServer, store } from './chatStore';
import { isPhone } from './device';
import { ConfirmDialog, Dialog } from './dialogs';
import { Icon } from './Icon';
import { writeClipboard } from './Keys';
import { ActionSheet } from './sheets';

// A room's webhooks (design/chat.md 35; design/mockups.html, Messaging): another app writes in the
// room by an address of its own. They are a card in Info's Settings on a computer and a page on a
// phone, seen by whoever changes the room; the address is shown once, as it is added.

/**
 * A room's webhooks, read again as its messages come. Null while they are not read, and where they are
 * not for this person to see, which the server says: in the general room only its space's managers.
 */
export function useWebhooks(server: ChatServer, chat: ChatInfo) {
  const [list, setList] = useState<ChatWebhook[] | null>(null);
  const asks = chat.kind !== 'direct' && chat.manage === true;
  useEffect(() => {
    if (!asks) return setList(null);
    let live = true;
    store
      .server(server.url)!
      .webhooks(chat.id)
      .then(
        (found) => live && setList(found),
        // Refused, or a server from before webhooks; out of reach, what was read stays.
        (error: unknown) => live && error instanceof ServerError && setList(null),
      );
    return () => {
      live = false;
    };
  }, [server.url, chat.id, chat.lastSeq, asks]);
  return { list, setList };
}

export type WebhooksState = ReturnType<typeof useWebhooks>;

/** When a webhook, or an app let into a space, last wrote: today at 14:32, on Dec 29, or not yet. */
export function lastOf({ usedAt }: Pick<ChatWebhook, 'usedAt'>): string {
  if (usedAt === null) return t('chat.hookNoMessages');
  const today = new Date(usedAt).toDateString() === new Date().toDateString();
  return today ? t('chat.hookLastToday', { time: timeOf(usedAt) }) : t('chat.hookLastOn', { day: shortDay(usedAt) });
}

/** What is asked over the list: a new webhook's name, its address once, Remove; on a phone, what is done with the one tapped. */
function useHookDialogs({ server, chat, hooks, nameOf, say, adding, onAdding }: {
  server: ChatServer;
  chat: ChatInfo;
  hooks: WebhooksState;
  nameOf: (id: string) => string;
  say: (text: string) => void;
  adding: boolean;
  onAdding: (on: boolean) => void;
}) {
  const [added, setAdded] = useState<{ name: string; url: string } | null>(null);
  const [held, setHeld] = useState<ChatWebhook | null>(null);
  const [removing, setRemoving] = useState<ChatWebhook | null>(null);
  const one = store.server(server.url)!;
  const room = `#${chat.name}`;
  const remove = async (hook: ChatWebhook) => {
    setRemoving(null);
    try {
      await one.removeWebhook(chat.id, hook.id);
      hooks.setList((list) => list && list.filter((each) => each.id !== hook.id));
    } catch {
      say(t('chat.notChanged'));
    }
  };
  const dialogs: ReactNode = (
    <>
      {adding && (
        <AddWebhook
          room={room}
          onAdd={async (name) => {
            const { webhook, url } = await one.addWebhook(chat.id, name);
            hooks.setList((list) => [...(list ?? []).filter((each) => each.id !== webhook.id), webhook]);
            onAdding(false);
            setAdded({ name: webhook.name, url });
          }}
          onClose={() => onAdding(false)}
        />
      )}
      {added && <WebhookAddress {...added} room={room} onClose={() => setAdded(null)} />}
      {held && (
        <ActionSheet
          head={{ icon: 'webhook', picture: <Face id={held.id} name={held.name} webhook />, title: held.name, sub: t('chat.hookAddedBy', { name: nameOf(held.addedBy) }) }}
          items={[{ label: t('chat.removeWebhook'), icon: 'trash', danger: true, run: () => setRemoving(held) }]}
          onClose={() => setHeld(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t('chat.removeWebhookTitle', { name: removing.name })}
          message={t('chat.removeWebhookText', { room })}
          action={t('chat.remove')}
          danger
          onConfirm={() => void remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
    </>
  );
  return { dialogs, hold: setHeld, askRemove: setRemoving };
}

/** Info's Settings on a computer: the room's webhooks, Remove on the row pointed at. */
export function WebhooksCard({ server, chat, hooks, nameOf, say }: { server: ChatServer; chat: ChatInfo; hooks: WebhooksState; nameOf: (id: string) => string; say: (text: string) => void }) {
  const [adding, setAdding] = useState(false);
  const { dialogs, askRemove } = useHookDialogs({ server, chat, hooks, nameOf, say, adding, onAdding: setAdding });
  return (
    <>
      <div className="ci-card">
        <div className="ci-r">
          <span className="tx">
            <b>{t('chat.webhooks')}</b>
            <p>{t('chat.webhooksAbout')}</p>
          </span>
          {chat.archived === null && (
            <button type="button" className="st-btn" onClick={() => setAdding(true)}>
              {t('chat.addWebhookDots')}
            </button>
          )}
        </div>
        {hooks.list?.map((hook) => (
          <div key={hook.id} className="ci-r wh-r">
            <Face id={hook.id} name={hook.name} webhook />
            <span className="tx">
              <b>{hook.name}</b>
              <small>
                {lastOf(hook)} · {t('chat.hookAddedBy', { name: nameOf(hook.addedBy) })}
              </small>
            </span>
            <button type="button" className="st-btn ch-rm" aria-label={t('chat.removeNamed', { name: hook.name })} onClick={() => askRemove(hook)}>
              {t('chat.remove')}
            </button>
          </div>
        ))}
      </div>
      {dialogs}
    </>
  );
}

/** A phone's Webhooks page: + is in its bar, and a webhook is tapped for Remove. */
export function PhoneWebhooks({ server, chat, hooks, nameOf, say, adding, onAdding }: {
  server: ChatServer;
  chat: ChatInfo;
  hooks: WebhooksState;
  nameOf: (id: string) => string;
  say: (text: string) => void;
  adding: boolean;
  onAdding: (on: boolean) => void;
}) {
  const { dialogs, hold } = useHookDialogs({ server, chat, hooks, nameOf, say, adding, onAdding });
  if (!hooks.list) return <p className="chp-none">{t('chat.loading')}</p>;
  return (
    <div className="wh-list">
      <p>{t('chat.webhooksAbout')}</p>
      {(hooks.list.length > 0 || chat.archived === null) && (
        <div className="mb-group">
          {hooks.list.map((hook) => (
            <button type="button" key={hook.id} className="mb-fr wh-r" onClick={() => hold(hook)}>
              <Face id={hook.id} name={hook.name} webhook />
              <span className="tx">
                <b>{hook.name}</b>
                <small>{lastOf(hook)}</small>
              </span>
              <Icon name="chevron" />
            </button>
          ))}
          {!hooks.list.length && (
            <button type="button" className="mb-fr add" onClick={() => onAdding(true)}>
              {t('chat.addWebhookDots')}
            </button>
          )}
        </div>
      )}
      {dialogs}
    </div>
  );
}

/** Add a webhook: only the name its messages are written in. */
function AddWebhook({ room, onAdd, onClose }: { room: string; onAdd: (name: string) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const title = isPhone() ? t('chat.addWebhook') : t('chat.addWebhookTo', { room });
  const add = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onAdd(name.trim());
    } catch {
      setFailed(t('chat.notChanged'));
      setBusy(false);
    }
  };
  return (
    <Dialog label={title} className="ch-edit" onClose={onClose}>
      <h2>{title}</h2>
      <p className="confirm">{t('chat.webhookNameAbout')}</p>
      <input
        aria-label={t('chat.webhookName')}
        placeholder={t('chat.webhookNameHint')}
        autoFocus
        maxLength={40}
        enterKeyHint="done"
        value={name}
        onChange={(event) => (setName(event.target.value), setFailed(''))}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void add();
        }}
      />
      {failed && <p className="ch-fail-note">{failed}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={busy || !name.trim()} onClick={() => void add()}>
          {t('chat.add')}
        </button>
      </div>
    </Dialog>
  );
}

const SAMPLE = '{"text": "Tests passed"}';

/** A webhook's address, shown this once, and how another app writes with it. */
function WebhookAddress({ name, url, room, onClose }: { name: string; url: string; room: string; onClose: () => void }) {
  const [copied, setCopied] = useState<'url' | 'curl' | null>(null);
  const copy = (what: 'url' | 'curl', text: string) => void writeClipboard(text).then((done) => setCopied(done ? what : null));
  const title = t('chat.webhookAddress', { name });
  const curl = `curl ${url} \\\n  -H 'Content-Type: application/json' \\\n  -d '${SAMPLE}'`;
  const word = (what: 'url' | 'curl') => (copied === what ? t('chat.copied') : t('chat.copy'));
  const done = (
    <div className="dialog-actions">
      <button type="button" className={isPhone() ? 'primary' : undefined} onClick={onClose}>
        {t('server.done')}
      </button>
    </div>
  );
  if (isPhone()) {
    return (
      <Dialog label={title} className="wh-new" onClose={onClose}>
        <h2>{title}</h2>
        <div className="mb-group">
          <div className="wh-addr">{url}</div>
          <button type="button" className="mb-fr add wh-copy" onClick={() => copy('url', url)}>
            <Icon name="copy" />
            {word('url')}
          </button>
        </div>
        <p className="wh-p">{t('chat.webhookOnce', { room })}</p>
        <div className="mb-group">
          <div className="wh-addr">{SAMPLE}</div>
        </div>
        <p className="wh-p">{t('chat.webhookSendJson')}</p>
        {done}
      </Dialog>
    );
  }
  return (
    <Dialog label={title} className="wh-new" onClose={onClose}>
      <h2>{title}</h2>
      <p className="confirm">{t('chat.webhookOnce', { room })}</p>
      <div className="srv-copy">
        <input readOnly value={url} aria-label={title} onFocus={(event) => event.target.select()} />
        <button type="button" className="go" autoFocus onClick={() => copy('url', url)}>
          {word('url')}
        </button>
      </div>
      <div className="wh-code">
        <pre>{curl}</pre>
        <button type="button" className="st-btn" aria-label={t('chat.copyExample')} onClick={() => copy('curl', curl)}>
          {word('curl')}
        </button>
      </div>
      <p className="confirm">{t('chat.webhookText')}</p>
      {done}
    </Dialog>
  );
}
