import { type Me, readServerInput, RemoteOffline, RemoteSignedOut, ServerError, type ServerDeviceCode, type ServerSpace } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { encode } from 'uqr';
import { LATEST_RELEASE } from './desktopUpdate';
import { isPhone, onIos } from './device';
import { type DeviceCode, deviceLink, readDeviceLink } from './deviceLink';
import { HomeSteps } from './dialogs';
import { Icon, type IconName } from './Icon';
import { ConnectServerSheet, ConnectStep, serverFailure } from './ServerConnect';
import { APP_HOME } from './links';
import { NEW_HOME } from './moved';
import { clearAddress, doneWithLink, hostOf, keepSignIn, type KnownServer, knownServers, serverAccount, serverKey } from './servers';
import { Sheet } from './sheets';
import { isTauri } from './storage';
import type { SyncService, SyncSnapshot } from './sync';

// Connecting a device (design/join-once.md). An account is made once: the person's other devices
// sign in with a code from one that is signed in, a QR code for a phone and a link for a computer.
// While nothing on a device syncs, a strip offers the ways in until it is closed: joining a team,
// signing in from another device, or syncing one's own notes with OneDrive.

/** What the window opens at: the ways in, one of them, a code for another device, or what a link the app was opened with is for. */
export interface ConnectAt {
  way?: 'join' | 'device' | 'add';
  link?: string;
  /** In an iPhone's browser, with a link: Scrawl goes on the Home Screen before it. */
  homeFirst?: boolean;
}

const CLOSED = 'scrawl.connectStrip';

export function connectStripClosed(): boolean {
  try {
    return localStorage.getItem(CLOSED) === 'closed';
  } catch {
    return false;
  }
}

export function closeConnectStrip() {
  try {
    localStorage.setItem(CLOSED, 'closed');
  } catch {
    // Not kept: it is there again the next time the app opens.
  }
}

/** Over the tabs on a computer, while nothing syncs; in a narrow window the last two ways are behind More. */
export function ConnectStrip({ onWay, onOneDrive, onClose }: { onWay: (way?: 'join' | 'device') => void; onOneDrive: () => void; onClose: () => void }) {
  return (
    <div className="jo-strip" role="region" aria-label={t('connect.onlyHere')}>
      <Icon name="laptop" />
      <b>{t('connect.onlyHere')}</b>
      <button type="button" className="st-btn go" onClick={() => onWay('join')}>
        {t('connect.join')}
      </button>
      <button type="button" className="st-btn wide" onClick={() => onWay('device')}>
        {t('connect.device')}
      </button>
      <button type="button" className="st-btn wide" onClick={onOneDrive}>
        {t('connect.oneDrive')}
      </button>
      <button type="button" className="st-btn narrow" onClick={() => onWay()}>
        {t('connect.more')}
      </button>
      <button type="button" className="x" aria-label={t('connect.hide')} title={t('connect.hide')} onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

/** At the address before (moved.ts), in the other strips' place: the new one, and that what is not synced stays. */
export function MovedStrip({ local, onClose }: { local: boolean; onClose: () => void }) {
  return (
    <div className="jo-strip mv" role="region" aria-label={t('moved.title')}>
      <Icon name="globe" />
      <b>{t('moved.title')}</b>
      <small>{t(local ? 'moved.local' : 'moved.synced')}</small>
      <a className="st-btn go" href={NEW_HOME} target="_blank" rel="noopener">
        {t('moved.open')}
      </a>
      <button type="button" className="x" aria-label={t('connect.hide')} title={t('connect.hide')} onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
}

/** A window of these on a computer, a sheet on a phone: what it does is its one button, in the sheet's head unless `inside`. */
function Win({ title, head, className = '', back, done = false, hint, go, onBack, children }: {
  title: string;
  /** In the title's place on a computer. */
  head?: ReactNode;
  className?: string;
  back: string;
  /** Nothing is left to do in it: on a phone its way out is on the right, as Done is. */
  done?: boolean;
  hint?: string | false;
  go?: { label: string; run: () => void; off?: boolean; inside?: boolean };
  onBack: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus();
  }, []);
  if (isPhone())
    return (
      <Sheet label={title} className={`mb-create mb-connect ${className}`} onClose={onBack}>
        <div className="mb-sh three">
          {done ? (
            <span />
          ) : (
            <button type="button" className="cancel" onClick={onBack}>
              {back}
            </button>
          )}
          <b>{title}</b>
          {go && !go.inside ? (
            <button type="button" className="ok" disabled={go.off} onClick={go.run}>
              {go.label}
            </button>
          ) : done ? (
            <button type="button" className="ok" onClick={onBack}>
              {back}
            </button>
          ) : (
            <span />
          )}
        </div>
        {children}
        {go?.inside && (
          <button type="button" className="jo-big" disabled={go.off} onClick={go.run}>
            {go.label}
          </button>
        )}
      </Sheet>
    );
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    // The windows behind close on Escape too; this one takes it first.
    event.preventDefault();
    event.stopPropagation();
    onBack();
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (go && !go.off) go.run();
  };
  return (
    <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && onBack()}>
      <form ref={box} className={`fp space-add jo ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown} onSubmit={onSubmit}>
        {head ?? <h3>{title}</h3>}
        {children}
        <div className="foot">
          {done && <span className="hint">{hint}</span>}
          <button type="button" className="st-btn" onClick={onBack}>
            {back}
          </button>
          {go && (
            <button type="submit" className="st-btn go" disabled={go.off}>
              {go.label}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

const noteClass = (extra = '') => `${isPhone() ? 'mb-hint' : 'note'} ${extra}`.trim();

/** A text whose **words** are bold. */
const strong = (text: string) => text.split('**').map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

type Step = 'ways' | 'join' | 'device' | 'ask' | 'add' | 'coming' | 'home';

export function ConnectDevice({ at, me, sync, service, onOneDrive, onSyncPersonal, onClose }: {
  at: ConnectAt;
  me: Me | null;
  sync: SyncSnapshot;
  service: SyncService;
  /** Sync with OneDrive, in its own window. */
  onOneDrive: () => void;
  /** Where Personal syncs, for a person whose other devices would not have it. */
  onSyncPersonal: () => void;
  onClose: () => void;
}) {
  const phone = isPhone();
  const [link, setLink] = useState(at.link ?? null);
  const linkStep = (of: string): Step => (readDeviceLink(of).length > 0 ? 'ask' : 'join');
  const [step, setStep] = useState<Step>(at.homeFirst ? 'home' : at.link ? linkStep(at.link) : (at.way ?? 'ways'));
  // A device that had no server shows the way to the person's others once, after joining.
  const [first] = useState(() => knownServers().length === 0);
  const [joined, setJoined] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const again = useRef<() => void>(() => undefined);
  // Closed while the spaces come, it has nothing more to close: another window may be open by then.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const close = () => {
    if (link) doneWithLink(link);
    onClose();
  };

  /** Signed in: the spaces there come to this device. */
  const signedIn = async (servers: readonly KnownServer[], space?: ServerSpace) => {
    if (link) doneWithLink(link);
    again.current = () => void signedIn(servers, space);
    setFailed(null);
    setStep('coming');
    // One server's trouble does not keep the others' spaces away.
    let trouble: string | null = null;
    for (const server of servers) {
      try {
        service.signedInToServer(server, space?.id);
        await service.bringSpaces(server, space?.id);
      } catch (failure) {
        trouble ??= serverFailure(failure, hostOf(server.url));
      }
    }
    if (!open.current) return;
    if (trouble) return setFailed(trouble);
    if (!space || !first) return onClose();
    setJoined(space.name);
    setStep('add');
  };

  if (step === 'home' && link)
    return (
      <HomeFirst
        link={link}
        service={service}
        onStay={() => {
          clearAddress();
          setStep(linkStep(link));
        }}
      />
    );
  if (step === 'ways') {
    const ways: { icon: IconName; name: string; about: string; run: () => void }[] = [
      { icon: 'person', name: t('connect.join'), about: t('connect.joinAbout'), run: () => setStep('join') },
      { icon: 'device', name: t('connect.device'), about: t(phone ? 'connect.deviceAboutPhone' : 'connect.deviceAbout'), run: () => setStep('device') },
      { icon: 'cloud', name: t('connect.oneDrive'), about: t('connect.oneDriveAbout'), run: onOneDrive },
    ];
    return (
      <Win title={t(phone ? 'connect.titlePhone' : 'connect.title')} back={t('dialog.cancel')} onBack={close}>
        <div className="jo-rows">
          {ways.map((way) => (
            <button key={way.icon} type="button" className="jo-row" onClick={way.run}>
              <Icon name={way.icon} />
              <span>
                <b>{way.name}</b>
                <small>{way.about}</small>
              </span>
              <Icon name="chevron" />
            </button>
          ))}
        </div>
      </Win>
    );
  }
  if (step === 'join') {
    const options = {
      me,
      device: sync.device.name,
      start: link,
      words: { title: t('connect.join'), note: t('connect.joinNote') },
      onDone: (server: KnownServer, after?: { joined: ServerSpace } | { reset: true }) => void signedIn([server], after && 'joined' in after ? after.joined : undefined),
    };
    if (phone) return <ConnectServerSheet {...options} onClose={close} />;
    return (
      <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && close()}>
        <div
          className="fp space-add jo"
          role="dialog"
          aria-modal="true"
          aria-label={t('connect.join')}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        >
          <h3>{t('connect.join')}</h3>
          <ConnectStep {...options} onBack={close} />
        </div>
      </div>
    );
  }
  if (step === 'device')
    return (
      <FromDevice
        onLink={(given) => {
          setLink(given);
          setStep('ask');
        }}
        onPassword={() => {
          setLink(null);
          setStep('join');
        }}
        onClose={close}
      />
    );
  if (step === 'ask' && link) return <AskSignIn key={link} link={link} device={sync.device.name} service={service} onDone={(servers) => void signedIn(servers)} onOther={() => setStep('device')} onClose={close} />;
  if (step === 'coming')
    return (
      <Win title={t('connect.coming')} back={t(failed ? 'dialog.close' : 'dialog.cancel')} go={failed ? { label: t('connect.tryAgain'), run: () => again.current() } : undefined} onBack={onClose}>
        {failed ? (
          <p className={noteClass('err')} role="alert">
            {t('connect.notCome', { reason: failed })}
          </p>
        ) : (
          <p className={noteClass('wait')}>
            <span className="spinner" aria-hidden="true" /> {t('connect.comingNote')}
          </p>
        )}
      </Win>
    );
  return <AddDevice joined={joined} sync={sync} onSyncPersonal={onSyncPersonal} onClose={onClose} />;
}

/** Sign in from another device: where its code is, and the link pasted; on a phone its QR code read with the camera too. */
function FromDevice({ onLink, onPassword, onClose }: { onLink: (link: string) => void; onPassword: () => void; onClose: () => void }) {
  const phone = isPhone();
  const [text, setText] = useState('');
  const good = readDeviceLink(text).length > 0;
  const bad = !!text.trim() && !good;
  const password = (
    <p className={noteClass()}>
      {t('connect.notAtHand')}{' '}
      <button type="button" className="lk" onClick={onPassword}>
        {t('connect.withPassword')}
      </button>
    </p>
  );
  const field = {
    'aria-label': t('connect.link'),
    value: text,
    autoComplete: 'off',
    autoCapitalize: 'off',
    spellCheck: false,
    onChange: (event: { target: { value: string } }) => setText(event.target.value),
  };
  return (
    <Win title={t(phone ? 'connect.devicePhone' : 'connect.device')} back={t('dialog.cancel')} go={{ label: t('server.signIn'), run: () => onLink(text.trim()), off: !good }} onBack={onClose}>
      {phone ? (
        <>
          <p className="mb-hint top">{strong(t('connect.stepsPhone'))}</p>
          <Scanner onLink={onLink} />
          <div className="mb-sec">{t('connect.orLink')}</div>
          <div className="mb-form">
            <div className="mb-group">
              <label className="mb-fr">
                <input className="in mono" {...field} />
              </label>
            </div>
          </div>
        </>
      ) : (
        <>
          <ol className="jo-steps">
            <li>{strong(t('connect.step1'))}</li>
            <li>{strong(t('connect.step2'))}</li>
            <li>{t('connect.step3')}</li>
          </ol>
          <span className="label">{t('connect.link')}</span>
          <input className="field mono" autoFocus placeholder="https://app.scrawlwork.com/#device=…" {...field} />
        </>
      )}
      {bad && (
        <p className={noteClass('err')} role="alert">
          {t('connect.badLink')}
        </p>
      )}
      {password}
    </Win>
  );
}

/** The camera, reading the QR code another device shows; without one, or not allowed to use it, a line says to paste the link. */
function Scanner({ onLink }: { onLink: (link: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onLink);
  found.current = onLink;
  const [off, setOff] = useState(false);
  useEffect(() => {
    let live = true;
    let stream: MediaStream | null = null;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    const read = async () => {
      const [{ default: jsQR }, camera] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })]);
      stream = camera;
      const shown = video.current;
      if (!live || !shown) return stop();
      shown.srcObject = camera;
      await shown.play();
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      while (live) {
        const scale = Math.min(1, 720 / Math.max(shown.videoWidth, shown.videoHeight, 1));
        canvas.width = Math.round(shown.videoWidth * scale);
        canvas.height = Math.round(shown.videoHeight * scale);
        if (canvas.width && canvas.height) {
          context.drawImage(shown, 0, 0, canvas.width, canvas.height);
          const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data;
          if (code && readDeviceLink(code).length > 0) return found.current(code);
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    };
    read().catch(() => {
      stop();
      if (live) setOff(true);
    });
    return () => {
      live = false;
      stop();
    };
  }, []);
  if (off) return <p className="mb-hint">{t('connect.noCamera')}</p>;
  return (
    <div className="jo-cam">
      <video ref={video} muted playsInline aria-label={t('connect.camera')} />
    </div>
  );
}

/** Why a code signs no one in, in words. */
function codeFailure(failure: unknown, url: string): string {
  const code = failure instanceof ServerError ? failure.code : '';
  if (code === 'code-used') return t('connect.codeUsed');
  if (code === 'code-expired') return t('connect.codeExpired');
  if (code === 'no-code') return t('connect.codeNone');
  return serverFailure(failure, hostOf(url));
}

/** What a link with a code leads to, asked of each server it names. */
type Asked =
  | { state: 'looking' }
  | { state: 'no'; text: string }
  /** `here`: this device is signed in with this account already, with nothing left to do. */
  | { state: 'here'; who: ServerDeviceCode }
  /** `codes` of the servers to sign in to; `servers`, signed in to already, have spaces that are not here. */
  | { state: 'yes'; who: ServerDeviceCode; codes: DeviceCode[]; servers: KnownServer[]; spaces: string[]; personal: boolean };

async function askCodes(link: string, service: SyncService): Promise<Asked> {
  const asked = await Promise.all(
    readDeviceLink(link).map(async (each) => {
      try {
        return { ...each, who: await serverAccount(each.url).deviceCodeInfo(each.code) };
      } catch (failure) {
        return { ...each, failure };
      }
    }),
  );
  const good = asked.flatMap((each) => ('who' in each ? [each] : []));
  if (!good[0]) {
    const [none] = asked;
    return { state: 'no', text: none && 'failure' in none ? codeFailure(none.failure, none.url) : t('connect.badLink') };
  }
  // A server this device is signed in to already: as the same person only the spaces not here come, as another it is not taken over.
  const fresh: typeof good = [];
  const servers: KnownServer[] = [];
  const missing: string[] = [];
  for (const each of good) {
    const here = knownServers().find((server) => server.url === each.url);
    if (!here || !(await serverKey(each.url))) {
      fresh.push(each);
      continue;
    }
    if (here.email.toLowerCase() !== each.who.email.toLowerCase()) return { state: 'no', text: t('connect.other', { host: hostOf(each.url), email: here.email }) };
    try {
      const names = await service.missingSpaces(each.url);
      if (names.length > 0) servers.push(here);
      missing.push(...names);
    } catch (failure) {
      // Its key here works no more: the code gives a new one.
      if (!(failure instanceof RemoteSignedOut)) return { state: 'no', text: serverFailure(failure, hostOf(each.url)) };
      fresh.push(each);
    }
  }
  if (!fresh[0] && !servers[0]) return { state: 'here', who: good[0].who };
  return { state: 'yes', who: (fresh[0] ?? good[0]).who, codes: fresh, servers, spaces: [...fresh.flatMap((each) => each.who.spaces), ...missing], personal: fresh.some((each) => each.who.personal) };
}

/** A code from another device, before it signs this one in: whose it is and what comes, as a link may be someone else's. */
function AskSignIn({ link, device, service, onDone, onOther, onClose }: {
  link: string;
  device: string;
  service: SyncService;
  onDone: (servers: KnownServer[]) => void;
  /** Another code, as this one does not work. */
  onOther: () => void;
  onClose: () => void;
}) {
  const [asked, setAsked] = useState<Asked>({ state: 'looking' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void askCodes(link, service).then((answer) => live && setAsked(answer));
    return () => {
      live = false;
    };
  }, [link, service]);
  const title = t(isPhone() ? 'connect.askPhone' : 'connect.ask');
  const cancel = { title, back: t('dialog.cancel'), onBack: onClose };
  if (asked.state === 'looking')
    return (
      <Win {...cancel}>
        <p className={noteClass()}>{t('server.looking')}</p>
      </Win>
    );
  if (asked.state === 'no')
    return (
      <Win key="no" {...cancel} go={{ label: t('connect.otherCode'), run: onOther }}>
        <p className={noteClass('err')} role="alert">
          {asked.text}
        </p>
      </Win>
    );
  const { who } = asked;
  if (asked.state === 'here')
    return (
      <Win key="here" {...cancel} back={t('dialog.close')}>
        <p className={noteClass()}>{t('connect.here', { name: who.name || who.email })}</p>
      </Win>
    );
  const signIn = async () => {
    setBusy(true);
    const servers = [...asked.servers];
    let failure: string | null = null;
    for (const { url, code } of asked.codes) {
      try {
        servers.push(await keepSignIn(url, await serverAccount(url).signInWithCode(code, device)));
      } catch (error) {
        failure ??= codeFailure(error, url);
      }
    }
    if (servers.length > 0) onDone(servers);
    else {
      setAsked({ state: 'no', text: failure! });
      setBusy(false);
    }
  };
  const first = who.name.trim().split(/\s+/)[0] || who.email;
  const [one, two] = asked.spaces;
  // Signed in everywhere already, only the spaces come.
  const adding = asked.codes.length === 0;
  const comes = adding ? t('connect.notHere', { spaces: asked.spaces.join(', ') }) : !one ? '' : t(asked.spaces.length === 1 ? 'connect.comesOne' : asked.spaces.length === 2 ? 'connect.comesTwo' : 'connect.comesMany', { one, two: two ?? '', count: asked.spaces.length });
  return (
    <Win key="yes" {...cancel} go={{ label: adding ? t('connect.addHere') : t('connect.signInAs', { name: first }), run: () => void signIn(), off: busy, inside: true }}>
      <div className="jo-who">
        <span className="av" aria-hidden="true">
          {(who.name.trim()[0] ?? who.email[0] ?? '?').toUpperCase()}
        </span>
        <span>
          <b>{who.name || who.email}</b>
          <small>{[who.email, ...[...asked.codes, ...asked.servers].map(({ url }) => hostOf(url))].join(' · ')}</small>
        </span>
      </div>
      <p className={noteClass()}>
        {comes} {!adding && t('connect.notYou')}
        {asked.personal && !service.takesPersonal() && ` ${t('connect.personalStays')}`}
      </p>
    </Win>
  );
}

/** Codes for other devices: a link for each way, all of them from every server this device is signed in to. */
interface Codes {
  links: string[];
  /** The first link's, asked whether it was used. */
  watched: DeviceCode;
  until: number;
  /** Servers that gave none, and why. */
  missing: string[];
}

async function makeCodes(ways: number): Promise<Codes | { error: string }> {
  const missing: string[] = [];
  const made = await Promise.all(
    knownServers().map(async ({ url }) => {
      if (!(await serverKey(url))) return [];
      try {
        const account = serverAccount(url);
        return (await Promise.all(Array.from({ length: ways }, () => account.deviceCode()))).map((each) => ({ ...each, url }));
      } catch (failure) {
        const host = hostOf(url);
        // A server older than this has no such address.
        missing.push(failure instanceof ServerError && failure.status === 404 ? t('connect.oldServer', { host }) : failure instanceof RemoteOffline || failure instanceof ServerError ? serverFailure(failure, host) : t('server.signInAgain', { host }));
        return [];
      }
    }),
  );
  const given = made.filter((each) => each.length > 0);
  const watched = given[0]?.[0];
  if (!watched) return { error: missing[0] ?? t('connect.noServer') };
  return {
    links: Array.from({ length: ways }, (_, way) => deviceLink(given.map((each) => each[way]!), isTauri ? APP_HOME : location.origin)),
    watched,
    until: Date.now() + Math.min(...given.flat().map((each) => each.seconds)) * 1000,
    missing,
  };
}

/** A link as a QR code. */
function Qr({ link, children }: { link: string; children?: ReactNode }) {
  const { data, size } = encode(link, { border: 0 });
  return (
    <div className={children ? 'jo-qr old' : 'jo-qr'}>
      <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" role="img" aria-label={t('connect.qr')}>
        <path d={data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')} />
      </svg>
      {children && <span className="over">{children}</span>}
    </div>
  );
}

const clockText = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** The system the desktop app is downloaded for from this browser; none where there is no app. */
const appSystem = () => (isTauri || onIos() ? null : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : null);

/** Add a device: a code for a phone to read and a link for a computer, new each time it is opened, each working once. */
function AddDevice({ joined, sync, onSyncPersonal, onClose }: { joined: string | null; sync: SyncSnapshot; onSyncPersonal: () => void; onClose: () => void }) {
  const phone = isPhone();
  const [round, setRound] = useState(0);
  const [codes, setCodes] = useState<Codes | { error: string } | null>(null);
  const [now, setNow] = useState(Date.now);
  const [used, setUsed] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let live = true;
    setCodes(null);
    setUsed(null);
    setCopied(false);
    void makeCodes(phone ? 1 : 3).then((made) => {
      if (!live) return;
      setCodes(made);
      setNow(Date.now());
    });
    return () => {
      live = false;
    };
  }, [round, phone]);
  const made = codes && 'links' in codes ? codes : null;
  const left = made ? made.until - now : 0;
  const waiting = !!made && used === null && left > 0;
  useEffect(() => {
    if (!waiting || !made) return;
    let live = true;
    let ticks = 0;
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (++ticks % 3) return;
      serverAccount(made.watched.url)
        .deviceCodeUsed(made.watched.code)
        .then(
          ({ device }) => live && device !== null && setUsed(device),
          () => undefined,
        );
    }, 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [waiting, made]);

  const renew = (
    <button type="button" className="lk" onClick={() => setRound(round + 1)}>
      {t('connect.newCode')}
    </button>
  );
  const personal = sync.all.find((one) => one.space === null)?.connection;
  const personalNote = personal?.provider === 'onedrive' ? (
    <p className={noteClass()}>{t('connect.personalOneDrive')}</p>
  ) : (
    !personal && (
      <p className={noteClass()}>
        {t('connect.personalHere')}{' '}
        <button type="button" className="lk" onClick={onSyncPersonal}>
          {t('connect.syncThem')}
        </button>
      </p>
    )
  );
  const missing = made?.missing.map((text) => (
    <p key={text} className={noteClass('err')}>
      {text}
    </p>
  ));
  const failed = codes && 'error' in codes && (
    <p className={noteClass('err')} role="alert">
      {codes.error} <button type="button" className="lk" onClick={() => setRound(round + 1)}>{t('connect.tryAgain')}</button>
    </p>
  );
  const qr = made && (
    <Qr link={made.links[0]!}>
      {used !== null ? (
        <>
          <Icon name="check" />
          <span role="status">{t('connect.signedIn', { device: used || t('connect.aDevice') })}</span>
        </>
      ) : left <= 0 ? (
        <>
          {t('connect.ranOut')}
          <button type="button" className="st-btn go" onClick={() => setRound(round + 1)}>
            {t('connect.newCode')}
          </button>
        </>
      ) : null}
    </Qr>
  );
  const life = used !== null ? <>{t('connect.another')} {renew}</> : left <= 0 ? t('connect.worksFor') : t('connect.worksOnce', { left: clockText(left) });
  const copy = (link: string) => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => undefined);

  if (phone)
    return (
      <Win title={t('connect.add')} done back={t(joined && used === null ? 'update.later' : 'connect.done')} onBack={onClose}>
        {joined && <h2 className="jo-joined">{t('connect.youAreIn', { space: joined })}</h2>}
        {failed || (
          <>
            <div className="jo-mcode">
              {qr || <div className="jo-qr" />}
              <p>{t('connect.addPhone')}</p>
            </div>
            <button
              type="button"
              className="jo-big"
              disabled={!waiting}
              onClick={() => {
                const url = made!.links[0]!;
                // Closed without sending, it says so with a refusal.
                if (navigator.share) void navigator.share({ url }).catch(() => undefined);
                else copy(url);
              }}
            >
              {t(copied ? 'phone.copied' : 'connect.share')}
            </button>
            <p className="mb-hint">
              {t('connect.onlyYou')} {made && life}
            </p>
            {missing}
          </>
        )}
        {personalNote}
      </Win>
    );
  const system = appSystem();
  const head = (
    <div className="jo-top">
      <b>{joined ? t('connect.youAreIn', { space: joined }) : t('connect.add')}</b>
      <small>{t('connect.openSignedIn')}</small>
    </div>
  );
  return (
    <Win title={t('connect.add')} head={head} className="jo-add" done hint={!!joined && t('connect.later')} back={t(joined && used === null ? 'update.later' : 'connect.done')} onBack={onClose}>
      {failed || (
        <>
          <div className="jo-dev">
            {qr || <div className="jo-qr" />}
            <div className="tx">
              <b>{t('connect.phoneOrTablet')}</b>
              <span>{t('connect.pointCamera')}</span>
              <span>{t('connect.onlyYou')}</span>
              <span className="left">{made && life}</span>
            </div>
          </div>
          {system && (
            <div className="jo-dev">
              <div className="tx">
                <b>{t('connect.thisComputer')}</b>
                <span>{t('connect.installThen')}</span>
              </div>
              <div className="acts">
                <a className="st-btn" href={`${LATEST_RELEASE}/download/${system === 'Mac' ? 'Scrawl.dmg' : 'Scrawl-setup.exe'}`}>
                  {t('connect.downloadFor', { system })}
                </a>
                <button type="button" className="st-btn go" disabled={!made || left <= 0} onClick={() => location.assign(made!.links[2]!.replace(/^[^#]*/, 'scrawl://open'))}>
                  {t('connect.openScrawl')}
                </button>
              </div>
            </div>
          )}
          <div className="jo-dev">
            <div className="tx">
              <b>{t('connect.anotherComputer')}</b>
              <span>{t('connect.openLink')}</span>
            </div>
            <div className="acts">
              <button type="button" className="st-btn" disabled={!made || left <= 0} onClick={() => copy(made!.links[1]!)}>
                {t(copied ? 'phone.copied' : 'connect.copyLink')}
              </button>
            </div>
          </div>
          {missing}
        </>
      )}
      {personalNote}
    </Win>
  );
}

const onThis = () => t(isPhone() ? 'connect.onPhone' : 'connect.onDevice');

/**
 * In an iPhone's browser with a link: Scrawl goes on the Home Screen first, as what is signed in to
 * here would stay in the browser. The app there opens with the link (index.html's manifest).
 */
function HomeFirst({ link, service, onStay }: { link: string; service: SyncService; onStay: () => void }) {
  const [words, setWords] = useState<{ title: string; text: string; dead?: boolean }>({ title: onThis(), text: t('server.looking') });
  useEffect(() => {
    let live = true;
    void linkWords(link, service).then((told) => live && setWords(told));
    return () => {
      live = false;
    };
  }, [link, service]);
  return (
    <div className="jo-home home-steps" role="dialog" aria-modal="true" aria-label={words.title}>
      <h1>{words.title}</h1>
      <p>{words.text}</p>
      {!words.dead && <HomeSteps title={t('connect.homeFirst')} />}
      <button type="button" className="lk" onClick={onStay}>
        {t(words.dead ? 'server.continue' : 'connect.stay')}
      </button>
    </div>
  );
}

/** What a link is for, as the page before the Home Screen says it. */
async function linkWords(link: string, service: SyncService): Promise<{ title: string; text: string; dead?: boolean }> {
  const title = onThis();
  if (readDeviceLink(link).length > 0) {
    const asked = await askCodes(link, service);
    return asked.state === 'yes' || asked.state === 'here' ? { title, text: t('connect.onPhoneText', { name: asked.who.name || asked.who.email }) } : { title, text: asked.state === 'no' ? asked.text : '', dead: true };
  }
  const read = readServerInput(link);
  if (!read?.invite) return { title, text: t('connect.joinOnce') };
  try {
    const invitation = await serverAccount(read.url).invitation(read.invite);
    if (invitation.kind !== 'space') return { title, text: t('connect.joinOnce') };
    const space = invitation.space.name;
    return { title: invitation.by ? t('server.invited', { by: invitation.by, space }) : t('server.invitedNoOne', { space }), text: `${t('connect.teamSpace', { space })} ${t('connect.joinOnce')}` };
  } catch (failure) {
    return { title, text: serverFailure(failure, hostOf(read.url)), dead: true };
  }
}
