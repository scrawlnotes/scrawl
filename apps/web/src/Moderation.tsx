import { ChatClient, type ChatMessage, type ChatReport, plainText, type ReportReason, ServerError } from '@scrawlnotes/core';
import { messageHtml } from '@scrawlnotes/editor';
import { type MessageKey, t } from '@scrawlnotes/i18n';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { appOf, Face, others, shortDay, timeOf, writerOf } from './ChatFaces';
import { Attachments } from './ChatParts';
import { type ChatServer, fromBlocked, personal, store, useChat } from './chatStore';
import { ConfirmDialog, Dialog } from './dialogs';
import { isPhone } from './device';
import { Icon } from './Icon';
import { serverKey } from './servers';
import { Sheet } from './sheets';

// Report and Block (design/chat.md 37, and the mockup's Report ve Block): the window that reports a
// message, the one that asks before blocking someone, and, on a server's page, its reports and the
// words not allowed for the owner and the admins, and whom this person blocked for everyone.

const REASONS: [ReportReason, MessageKey][] = [
  ['harassment', 'report.harassment'],
  ['spam', 'report.spam'],
  ['content', 'report.content'],
  ['other', 'report.other'],
];

const firstName = (name: string) => name.split(/\s+/)[0]!;

/** The other of a direct message of two, when this person blocked them. */
export function blockedIn(server: ChatServer, chat: ChatServer['chats'][number]) {
  const people = chat.kind === 'direct' && !chat.agent ? others(chat, server.me) : [];
  return people.length === 1 ? server.blocked?.find((each) => each.id === people[0]!.id) : undefined;
}

/** Blocks someone or unblocks them, and says so when it could not be done. */
export const setBlocked = (url: string, account: string, on: boolean, say: (text: string) => void) => void store.server(url)?.block(account, on).catch(() => say(t('chat.notChanged')));

/** Asks before blocking someone: what stops reaching, and that they are not told. */
export function BlockAsk({ url, person, say, onClose }: { url: string; person: { id: string; name: string }; say: (text: string) => void; onClose: () => void }) {
  return (
    <ConfirmDialog
      title={t('block.title', { name: person.name })}
      message={t('block.text', { name: firstName(person.name) })}
      action={t('block.block')}
      danger
      onConfirm={() => {
        onClose();
        setBlocked(url, person.id, true, say);
      }}
      onClose={onClose}
    />
  );
}

/** Reports a message to those who run the server: why, a note, and Block for whoever wrote it. */
export function ReportDialog({ server, message, nameOf, say, onClose }: { server: ChatServer; message: ChatMessage; nameOf: (id: string) => string; say: (text: string) => void; onClose: () => void }) {
  const one = store.server(server.url)!;
  const phone = isPhone();
  const [reason, setReason] = useState<ReportReason>('harassment');
  const [note, setNote] = useState('');
  const [block, setBlock] = useState(false);
  const [to, setTo] = useState<{ id: string; name: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    one.client.reportTo(message.id).then(setTo, () => setFailed(true));
  }, []);
  const name = message.guest?.name ?? writerOf(message, nameOf);
  const short = personal(message) ? firstName(name) : name;
  const canBlock = personal(message) && !fromBlocked(server, message);
  const send = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await one.client.report(message.id, { reason, note });
      if (block) await one.block(message.author, true);
      say(block ? t('report.sentBlocked', { name: short }) : t('report.sent'));
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  const html = useMemo(() => messageHtml(message.body), [message.body]);
  const people = to?.filter((each) => each.id !== server.me) ?? [];
  const where = !to
    ? ''
    : to.some((each) => each.id === message.author && personal(message))
      ? t('report.toThem', { name: short })
      : people.length === 0
        ? t('report.toYou', { name: short })
        : t(people.length === 1 ? 'report.toOne' : 'report.toMany', { people: new Intl.ListFormat('en', { type: 'conjunction' }).format(people.map((each) => firstName(each.name))), name: short });
  const shown = (
    <div className="ch-m">
      <Face id={message.agent ?? message.author} name={message.agentName ?? name} agent={!!message.agent} webhook={!!message.webhook} app={appOf(message, server.url)} />
      <div className="bx">
        <div className="hd">
          <b>{message.agent ? `${message.agentName} · ${name}` : name}</b>
          <span className="t">{timeOf(message.at)}</span>
        </div>
        {message.body.trim() && <div className="bd" dangerouslySetInnerHTML={{ __html: html }} />}
        {message.files.length > 0 && <Attachments url={server.url} files={message.files} />}
      </div>
    </div>
  );
  const why = (
    <div className={phone ? 'mb-group rb-why' : 'rb-why'} role="radiogroup" aria-label={t('report.why')}>
      {REASONS.map(([id, label]) => (
        <label key={id} className={phone ? 'mb-fr' : undefined}>
          <input type="radio" name="report-why" checked={reason === id} onChange={() => setReason(id)} />
          <span className="in">{t(label)}</span>
        </label>
      ))}
    </div>
  );
  const error = failed && (
    <p className={phone ? 'mb-p err' : 'ch-fail-note'} role="alert">
      {t('report.failed')}
    </p>
  );
  if (phone) {
    return (
      <Sheet label={t('report.title')} className="large rb-sheet" onClose={onClose}>
        <div className="mb-sh three">
          <button type="button" className="cancel" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          <b>{t('report.short')}</b>
          <button type="button" className="ok" disabled={busy || !to} onClick={() => void send()}>
            {t('report.send')}
          </button>
        </div>
        {shown}
        <div className="mb-form">
          {why}
          <div className="mb-group">
            <div className="mb-fr">
              <input className="in" aria-label={t('report.note')} placeholder={t('report.note')} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
            </div>
          </div>
          {canBlock && (
            <div className="mb-group">
              <button type="button" className="mb-fr" role="switch" aria-checked={block} onClick={() => setBlock(!block)}>
                <span className="in">{t('report.blockToo', { name: short })}</span>
                <span className={block ? 'mb-sw on red' : 'mb-sw'} />
              </button>
            </div>
          )}
        </div>
        <p className="mb-p">{where}</p>
        {error}
      </Sheet>
    );
  }
  return (
    <Dialog label={t('report.title')} className="ch-edit rb-dlg" onClose={onClose}>
      <h2>{t('report.title')}</h2>
      {shown}
      {why}
      <textarea className="ch-topic" aria-label={t('report.note')} placeholder={t('report.note')} rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
      {canBlock && (
        <label className="check">
          <input type="checkbox" checked={block} onChange={(event) => setBlock(event.target.checked)} />
          <span>{t('report.blockToo', { name: short })}</span>
        </label>
      )}
      <p className="rb-to">{where}</p>
      {error}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={busy || !to} onClick={() => void send()}>
          {t('report.sendReport')}
        </button>
      </div>
    </Dialog>
  );
}

/** In a room, what someone blocked wrote, closed: how many in a row, and Show. */
export function ClosedRun({ count, name, onShow }: { count: number; name: string; onShow: () => void }) {
  return (
    <div className="rb-hid">
      <span>{t('block.closed', { count, name: firstName(name) })}</span>
      <button type="button" onClick={onShow}>
        {t('block.show')}
      </button>
    </div>
  );
}

/** In a direct message with someone blocked, in the place of the box to write in. */
export function BlockedBar({ url, person, say }: { url: string; person: { id: string; name: string }; say: (text: string) => void }) {
  return (
    <div className="ch-joinbar rb-bar">
      <span>{t('block.bar', { name: firstName(person.name) })}</span>
      <button type="button" className="st-btn" onClick={() => setBlocked(url, person.id, false, say)}>
        {t('block.unblock')}
      </button>
    </div>
  );
}

const wordsOf = (text: string) => text.split(/[,\n]/).map((each) => each.trim()).filter(Boolean);

/** The words not allowed on a server, written with commas between them. */
function WordsDialog({ words, onSave, onClose }: { words: string[]; onSave: (words: string[]) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState(words.join(', '));
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(wordsOf(text));
      onClose();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };
  return (
    <Dialog label={t('words.title')} className="ch-edit" onClose={onClose}>
      <h2>{t('words.title')}</h2>
      <p className="confirm">{t('words.about')}</p>
      <textarea className="ch-topic" aria-label={t('words.title')} autoFocus rows={4} value={text} onChange={(event) => setText(event.target.value)} />
      <small className="rb-hint">{t('words.hint')}</small>
      {failed && <p className="ch-fail-note">{t('chat.notChanged')}</p>}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={busy} onClick={() => void save()}>
          {t('chat.save')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * On a server's page, for its owner and admins: the messages reported, each with a copy, who
 * reported it and why, to delete, to take whoever wrote it off the server, or to close; and the
 * words not allowed. Nothing on a server from before them, or while they are asked for.
 */
export function ServerReports({ url, phone = false, canRemove, onRemove }: {
  url: string;
  phone?: boolean;
  /** Whether this person may take someone off the server. */
  canRemove: (account: string) => boolean;
  onRemove: (account: string) => void;
}) {
  const client = useMemo(() => new ChatClient({ url, token: () => serverKey(url) }), [url]);
  const [found, setFound] = useState<{ reports: ChatReport[]; words: string[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const reported = useChat().servers.find((each) => each.url === url)?.reported;
  const load = useCallback(() => client.reports().then(setFound, () => undefined), [client]);
  useEffect(() => {
    void load();
    const back = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load, reported]);
  if (!found) return null;
  const act = async (run: Promise<void>) => {
    setFailed(false);
    try {
      await run;
    } catch (error) {
      // Closed or deleted by another admin meanwhile: what is there now shows.
      if (!(error instanceof ServerError && error.status === 404)) setFailed(true);
    }
    await load();
  };
  const { reports, words } = found;
  const Button = ({ red, label, run }: { red?: boolean; label: string; run: () => void }) => (
    <button type="button" className={phone ? `a${red ? ' red' : ''}` : `st-btn${red ? ' red' : ' end'}`} onClick={run}>
      {label}
    </button>
  );
  const list = reports.map((report) => (
    <div key={report.message} className={phone ? 'rb-rep phone' : 'rb-rep'}>
      <div className="h">
        <b>{report.authorName}</b>
        <small>{t(report.place ? 'reports.in' : 'reports.inDirect', { place: report.place ?? '', when: `${shortDay(report.at)} ${timeOf(report.at)}` })}</small>
      </div>
      {report.body.trim() && <div className="q">{plainText(report.body)}</div>}
      {report.files.length > 0 && <Attachments url={url} files={report.files} />}
      {report.by.map((each) => (
        <div key={each.id} className="by">
          {t('reports.by', { why: t(REASONS.find(([id]) => id === each.reason)?.[1] ?? 'report.other'), name: each.name })}
          {each.note && <div>“{each.note}”</div>}
        </div>
      ))}
      <div className="ac">
        {report.deleted ? <small>{t('reports.deleted')}</small> : <Button red label={t('reports.delete')} run={() => void act(client.removeReported(report.message))} />}
        {report.author && canRemove(report.author) && <Button red label={t('reports.remove', { name: firstName(report.authorName) })} run={() => onRemove(report.author!)} />}
        <Button label={t('reports.close')} run={() => void act(client.closeReport(report.message))} />
      </div>
    </div>
  ));
  const head = reports.length > 0 ? t('reports.titleCount', { count: reports.length }) : t('reports.title');
  const label = words.length ? t('words.count', { count: words.length }) : t('words.none');
  const error = failed && (
    <p className={phone ? 'mb-p err' : 'st-note error'} role="alert">
      {t('chat.notChanged')}
    </p>
  );
  const dialog = editing && <WordsDialog words={words} onSave={async (next) => setFound({ reports, words: await client.setWords(next) })} onClose={() => setEditing(false)} />;
  return phone ? (
    <>
      <div className="mb-sec">
        <span>{head}</span>
      </div>
      {reports.length > 0 ? <div className="rb-reps phone">{list}</div> : <p className="mb-p">{t('reports.none')}</p>}
      {error}
      <div className="mb-sec">
        <span>{t('words.title')}</span>
      </div>
      <div className="mb-list">
        <button type="button" className="mb-row" onClick={() => setEditing(true)}>
          <Icon name="pen" />
          <span className="tx">
            <b>{label}</b>
            <small>{t('words.sub')}</small>
          </span>
          <Icon name="chevron" />
        </button>
      </div>
      {dialog}
    </>
  ) : (
    <>
      <span className="st-label">{head}</span>
      {reports.length > 0 ? <div className="rb-reps">{list}</div> : <p className="rb-none">{t('reports.none')}</p>}
      {error}
      <span className="st-label">{t('words.title')}</span>
      <div className="st-list">
        <div className="st-li one">
          <Icon name="chat" />
          <span className="nm">
            <b>{label}</b>
            <small>{t('words.sub')}</small>
          </span>
          <button type="button" className="st-btn" onClick={() => setEditing(true)}>
            {t('words.edit')}
          </button>
        </div>
      </div>
      {dialog}
    </>
  );
}

/** On a server's page, whom this person blocked there, each with Unblock; nothing when no one. */
export function PeopleBlocked({ url, phone = false }: { url: string; phone?: boolean }) {
  const blocked = useChat().servers.find((each) => each.url === url)?.blocked ?? [];
  const [failed, setFailed] = useState('');
  if (!blocked.length) return null;
  const unblock = (id: string) => {
    setFailed('');
    setBlocked(url, id, false, setFailed);
  };
  if (phone) {
    return (
      <>
        <div className="mb-sec">
          <span>{t('block.people')}</span>
        </div>
        <div className="mb-form">
          <div className="mb-group">
            {blocked.map((person) => (
              <div key={person.id} className="mb-fr">
                <Face id={person.id} name={person.name} />
                <span className="in">{person.name}</span>
                <button type="button" className="rb-un" onClick={() => unblock(person.id)}>
                  {t('block.unblock')}
                </button>
              </div>
            ))}
          </div>
        </div>
        <p className={failed ? 'mb-p err' : 'mb-p'}>{failed || t('block.peopleAbout')}</p>
      </>
    );
  }
  return (
    <>
      <span className="st-label">{t('block.people')}</span>
      <div className="st-list">
        {blocked.map((person) => (
          <div key={person.id} className="st-li one">
            <Face id={person.id} name={person.name} />
            <span className="nm">
              <b>{person.name}</b>
              <small>{t('block.peopleAbout')}</small>
            </span>
            <button type="button" className="st-btn" onClick={() => unblock(person.id)}>
              {t('block.unblock')}
            </button>
          </div>
        ))}
      </div>
      {failed && <p className="st-note error">{failed}</p>}
    </>
  );
}
