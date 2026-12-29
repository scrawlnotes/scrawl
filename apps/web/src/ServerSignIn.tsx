import { type Me, RemoteOffline, RemoteSignedOut, ServerError } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type FormEvent, type KeyboardEvent, useState } from 'react';
import { isPhone } from './device';
import { Icon } from './Icon';
import { serverFailure } from './ServerConnect';
import { changeEmail, hostOf, type KnownServer, sameEmail, serverAccount, useKnownServers } from './servers';
import { ActionSheet, Sheet } from './sheets';
import { ServerIcon } from './SyncViews';

// The email and the password the person signs in to each server with (design/server.md 6), after
// the Sign-ins views of design/mockups.html: in Profile a row for each server, and the same on the
// server's own page. A server signed in to with another email than Profile's has Use under it, which makes
// it Profile's; the password, each server's own, is changed in a window, a sheet on a phone.

/** What a failure says; a server from before this answers as to something it does not know. */
function failureText(error: unknown, host: string): string {
  if (error instanceof RemoteSignedOut) return t('server.signInAgain', { host });
  if (error instanceof ServerError && (error.code === 'bad-time-zone' || (error.status === 404 && !error.code))) return t('server.errOlder', { host });
  return serverFailure(error, host);
}

/** The sign-in of a server as it is now, beside Profile's email. */
export function useSignIn(url: string, mine: string) {
  const server = useKnownServers().find((each) => each.url === url);
  const host = hostOf(url);
  const [failed, setFailed] = useState('');
  const [said, setSaid] = useState('');
  const [changing, setChanging] = useState(false);
  const asked = !!server && !!mine && server.emailTo === mine;
  const differs = !!server && !!mine && !sameEmail(server.email, mine);
  return {
    host,
    email: server?.email ?? '',
    owner: server?.role === 'owner',
    mine,
    /** Another account there has Profile's email. */
    taken: asked && !!server.emailTaken,
    /** Profile's email is on its way there. */
    waiting: asked && differs && !server.emailTaken,
    /** It is signed in to with another email, which can become Profile's. */
    other: differs && !asked,
    use: async () => {
      setFailed('');
      try {
        await changeEmail(url, mine);
      } catch (error) {
        // Out of reach it waits, which is said beside the email; another account's says so itself.
        if (!(error instanceof RemoteOffline) && !(error instanceof ServerError && error.code === 'email-taken')) setFailed(failureText(error, host));
      }
    },
    failed,
    said,
    changing,
    askPassword: () => {
      setSaid('');
      setChanging(true);
    },
    closePassword: () => setChanging(false),
    changePassword: async (current: string, password: string, others: boolean) => {
      await serverAccount(url).changePassword({ current, password, others });
      setChanging(false);
      setSaid(t(others ? 'server.passwordChangedOthers' : 'server.passwordChanged'));
    },
  };
}

type SignIn = ReturnType<typeof useSignIn>;

/** The email a server is signed in to with, and under it Use or that the new one is on its way. */
export function SignInEmail({ s, plain }: { s: SignIn; plain?: boolean }) {
  return (
    <>
      {s.email}
      {s.waiting && <span className="srv-next">{t('server.emailWaiting', { email: s.mine })}</span>}
      {s.other && !plain && (
        <button type="button" className="st-link srv-next" onClick={() => void s.use()}>
          {t('server.useEmail', { email: s.mine })}
        </button>
      )}
    </>
  );
}

/** What there is to say of the sign-in: refused, failed, or the password changed. */
export const signInNote = (s: SignIn): { text: string; bad: boolean } | null =>
  s.taken ? { text: t('settings.emailTaken', { host: s.host, email: s.mine, old: s.email }), bad: true } : s.failed ? { text: s.failed, bad: true } : s.said ? { text: s.said, bad: false } : null;

/** The servers the person signs in to, under Profile's name and email. */
export function ServerSignIns({ me }: { me: Me | null }) {
  const servers = useKnownServers();
  if (servers.length === 0) return null;
  return (
    <>
      <span className="st-label">{t('server.signIns')}</span>
      <div className="st-list">
        {servers.map((server) => (
          <SignInRow key={server.url} server={server} mine={me?.email ?? ''} />
        ))}
      </div>
      <p className="st-note">{t('server.signInsAbout')}</p>
    </>
  );
}

function SignInRow({ server, mine }: { server: KnownServer; mine: string }) {
  const s = useSignIn(server.url, mine);
  const phone = isPhone();
  const [held, setHeld] = useState(false);
  const note = signInNote(s);
  const words = (
    <span className="nm">
      <b>{s.host}</b>
      <small>
        <SignInEmail s={s} plain={phone} />
      </small>
      {note && (
        <small className={note.bad ? 'bad' : undefined} role={note.bad ? 'alert' : 'status'}>
          {note.text}
        </small>
      )}
    </span>
  );
  return (
    <>
      {phone ? (
        <button type="button" className="st-li sign-in" onClick={() => setHeld(true)}>
          <ServerIcon />
          {words}
          <span className="r">
            <Icon name="chevron" />
          </span>
        </button>
      ) : (
        <div className="st-li sign-in">
          <ServerIcon />
          {words}
          <button type="button" className="st-btn" onClick={s.askPassword}>
            {t('server.changePassword')}
          </button>
        </div>
      )}
      {held && (
        <ActionSheet
          head={{ icon: 'person', title: s.host, sub: s.email }}
          items={[...(s.other ? [{ label: t('server.useEmail', { email: s.mine }), icon: 'person' as const, run: () => void s.use() }] : []), { label: t('server.changePassword'), icon: 'keys' as const, run: s.askPassword }]}
          onClose={() => setHeld(false)}
        />
      )}
      {s.changing && <ChangePassword s={s} />}
    </>
  );
}

/** Change password…: the current one, the new one, and whether the other devices and the agents are signed out. */
export function ChangePassword({ s }: { s: SignIn }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [others, setOthers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = !busy && !!current && !!password;
  const title = t('server.changePasswordTitle');
  const note = s.owner ? t('server.passwordLength') : t('server.changePasswordNote');
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await s.changePassword(current, password, others);
    } catch (failure) {
      setError(failureText(failure, s.host));
      setBusy(false);
    }
  };
  if (isPhone())
    return (
      <Sheet label={title} className="mb-create mb-srv" onClose={s.closePassword}>
        <form onSubmit={(event) => void submit(event)}>
          <div className="mb-sh three">
            <button type="button" className="cancel" onClick={s.closePassword}>
              {t('dialog.cancel')}
            </button>
            <b>{title}</b>
            <button type="submit" className="ok" disabled={!ready}>
              {t('server.changePasswordShort')}
            </button>
          </div>
          <p className="mb-hint top">{s.host}</p>
          <div className="mb-form">
            <div className="mb-group">
              <label className="mb-fr">
                <span className="fl">{t('server.currentPasswordShort')}</span>
                <input className="in" type="password" autoFocus autoComplete="current-password" aria-label={t('server.currentPassword')} value={current} onChange={(event) => (setCurrent(event.target.value), setError(''))} />
              </label>
              <label className="mb-fr">
                <span className="fl">{t('server.newPasswordShort')}</span>
                <input className="in" type="password" autoComplete="new-password" enterKeyHint="go" aria-label={t('server.newPassword')} value={password} onChange={(event) => (setPassword(event.target.value), setError(''))} />
              </label>
            </div>
          </div>
          {error ? (
            <p className="mb-hint err" role="alert">
              {error}
            </p>
          ) : (
            <p className="mb-hint">{note}</p>
          )}
          <div className="mb-form">
            <div className="mb-group">
              <button type="button" className="mb-fr" role="switch" aria-checked={others} onClick={() => setOthers(!others)}>
                <span className="in">{t('server.signOutOthers')}</span>
                <span className={others ? 'mb-sw on' : 'mb-sw'} />
              </button>
            </div>
          </div>
        </form>
      </Sheet>
    );
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Escape') return;
    // Settings behind closes on Escape too; this one takes it first.
    event.preventDefault();
    event.stopPropagation();
    s.closePassword();
  };
  return (
    <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && s.closePassword()}>
      <form className="fp space-add srv-connect" role="dialog" aria-modal="true" aria-label={title} onKeyDown={onKeyDown} onSubmit={(event) => void submit(event)}>
        <h3>
          {title}
          <small>{s.host}</small>
        </h3>
        <label className="label" htmlFor="srv-current">
          {t('server.currentPassword')}
        </label>
        <input id="srv-current" className="field" type="password" autoFocus autoComplete="current-password" value={current} onChange={(event) => (setCurrent(event.target.value), setError(''))} />
        <label className="label" htmlFor="srv-new">
          {t('server.newPassword')}
        </label>
        <input id="srv-new" className="field" type="password" autoComplete="new-password" value={password} onChange={(event) => (setPassword(event.target.value), setError(''))} />
        {error ? (
          <p className="srv-err" role="alert">
            <Icon name="warn" />
            <span>{error}</span>
          </p>
        ) : (
          <p className="note">{note}</p>
        )}
        <label className="check">
          <input type="checkbox" checked={others} onChange={(event) => setOthers(event.target.checked)} />
          {t('server.signOutOthers')}
        </label>
        <div className="foot">
          <button type="button" className="st-btn" onClick={s.closePassword}>
            {t('dialog.cancel')}
          </button>
          <button type="submit" className="st-btn go" disabled={!ready}>
            {title}
          </button>
        </div>
      </form>
    </div>
  );
}
