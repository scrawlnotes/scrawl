import { type CalendarChoice, type CalendarProviderId, type ComputerAgent, dayOf, WORKDAY, type Workday, workdayOf, isAgent, isShown, type Me, type MovedMark, newSpaceId, NOTIFY_CHOICES, type NotifyChoices, ownerName, type Person, RemoteSignedOut, rowGoes, type ServerSpace, type SpaceSource } from '@scrawlnotes/core';
import { languages, locale, type MessageKey, t } from '@scrawlnotes/i18n';
import { type ChangeEvent, type CSSProperties, Fragment, type KeyboardEvent, lazy, type MouseEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { serverPlaceOf, useAccessPeople } from './access';
import { ConfirmDialog, ContextMenu, Dialog, type MenuItem } from './dialogs';
import type { SpaceView } from './session';
import { chooseLanguage, isPhone, languageTag, type Mode, NUMBER_CHOICES, type Numbers, shadeOfMode, SIZES, type SizeKind, thisSizeKind } from './device';
import { Icon, type IconName } from './Icon';
import { useNarrow } from './narrow';
import { type Connection, MoveFailed, type MoveStep, type SyncService, type SyncSnapshot } from './sync';
import { dueLabel, lengthWords } from './Tasks';
import { ago, bytesOf, CloudIcon, FolderPicker, OwnApp, personalPlace, placeWords, providerName, ServerIcon, sourcePlace, SpaceSyncRow, SyncRow, ThisDevice, useTicking } from './SyncViews';
import { paletteOf, type Shade, THEMES, type Theme, themeById } from './themes';
import { ConnectStep, serverFailure, signInWords } from './ServerConnect';
import { ROLE_WORD, ServerMembers, ServerOut, ServerPage, SignOutDialog, spacesOn, useSpaceManage } from './ServerPeople';
import { ServerSignIns } from './ServerSignIn';
import { hostOf, knownServers, type KnownServer, noteRole, serverAccount, type SignInWhy, signInWhy, useKnownServers } from './servers';
import { LazyBoundary } from './LazyBoundary';
const Agents = lazy(() => import('./Agents').then((m) => ({ default: m.Agents })));
import { LogsSection } from './Logs';
import { checkForUpdates, downloadUpdate, releasePage, useAppVersion, useDesktopUpdate } from './desktopUpdate';
import { APP_VERSION, checkForWebUpdate, PUBLISHED, subscribeUpdate, webUpdatesOn, webUpdateStatus } from './pwa';
import { type AskOneDrive, isDesktop, isIosApp, type OneDriveAnswer, openUrlOnDesktop } from './storage';
import { readAutostart, setAutostart, setBackground, useAutostart, useBackground } from './tray';
import { store as chatStore } from './chatStore';
import { type PictureCut, setMyPicture, usePicture } from './pictures';
import { PictureCrop } from './PictureCrop';
import { ActionSheet } from './sheets';
import { faceText, PictureOr } from './ChatFaces';
import { macRefuses, notifySnapshot, openSystemSettings, sendTest, turnOff, turnOn, useNotify } from './notify';
import type { CalendarState } from './calendarAccount';
import { CALENDAR_ACCOUNTS, useCalendarAccounts } from './calendars';
import { removeScrawlCalendar, run as runCalendarSync, syncTarget, useCalendarSync } from './calendarSync';
import { accountLine } from './calendarLine';

export type Section = 'profile' | 'appearance' | 'general' | 'notifications' | 'calendars' | 'spaces' | 'agents' | 'language' | 'logs' | 'about';

const SECTIONS: { id: Section; label: MessageKey; icon: IconName }[] = [
  { id: 'profile', label: 'settings.profile', icon: 'person' },
  { id: 'appearance', label: 'settings.appearance', icon: 'appearance' },
  { id: 'general', label: 'settings.general', icon: 'tune' },
  { id: 'notifications', label: 'settings.notifications', icon: 'bell' },
  { id: 'calendars', label: 'settings.calendars', icon: 'calendar' },
  { id: 'spaces', label: 'settings.spaces', icon: 'space' },
  { id: 'agents', label: 'settings.agents', icon: 'agent' },
  { id: 'language', label: 'settings.language', icon: 'language' },
  { id: 'logs', label: 'settings.logs', icon: 'logs' },
  { id: 'about', label: 'settings.about', icon: 'info' },
];

const MODES: { mode: Mode; label: MessageKey }[] = [
  { mode: 'system', label: 'settings.system' },
  { mode: 'light', label: 'settings.light' },
  { mode: 'dark', label: 'settings.dark' },
];


/** What the settings show and change, in the window or on a phone's pages. */
export interface SettingsValues {
  mode: Mode;
  onMode: (mode: Mode) => void;
  /** The id of the theme chosen. */
  theme: string;
  onTheme: (id: string) => void;
  /** Light or dark, as the device is right now: what System gives. */
  system: Shade;
  /** How large the app is drawn on a phone and on a computer, in percent. */
  sizes: Record<SizeKind, number>;
  onSize: (kind: SizeKind, size: number) => void;
  /** How numbers are written on this device. */
  numbers: Numbers;
  onNumbers: (numbers: Numbers) => void;
  /** Opens the window with a code for another device of the person's (design/join-once.md). */
  onAddDevice: () => void;
  /** Who the user is; null until the first start has asked. */
  me: Me | null;
  onSaveProfile: (name: string, email: string) => void;
  /** Which of Outlook's calendars show, kept in the personal space (design/outlook-calendar.md 4.4). */
  calendarChoice: CalendarChoice;
  onChooseCalendars: (choice: CalendarChoice) => void;
  /** The name the personal space was given; none until it is named. */
  spaceName: string | undefined;
  onRenameSpace: (name: string) => void;
  /** The spaces beside the personal one, in the sidebar's order. */
  spaces: SpaceView[];
  onRenameSpaceById: (id: string, name: string) => void;
  /** Adds a space living in a cloud folder, `id` the one the folder has when it is a space already; resolves to its id. */
  /** Adds a space; `existing` for one that is there already, which comes with its own name. */
  onAddSpace: (name: string, source: SpaceSource, id?: string, existing?: boolean) => Promise<string>;
  /** Takes a space off this device; with `deleteFiles`, its copy here goes too. */
  onRemoveSpace: (id: string, deleteFiles: boolean) => void;
  onMoveSpace: (id: string, by: -1 | 1) => void;
  /** Makes a person of a space inactive, or active again. */
  onPersonActive: (space: string, person: string, active: boolean) => void;
  /** The person's agents on their computers, from their own space. */
  computerAgents?: () => Promise<ComputerAgent[]>;
  /** A new name for one of the person's agents on a computer. */
  onRenameComputerAgent?: (id: string, name: string) => Promise<void>;
  /** Opens Help at a page, at a heading of it when one is given; closed, it goes back to Settings at `back`. */
  onHelp?: (page: string, heading?: string, back?: Section) => void;
  /** Opens another section of the settings: Profile, from where a name is asked for; Spaces with Add space open, from Agents. */
  onSection?: (section: Section, options?: { adding?: boolean }) => void;
  /** Spaces opens with Add space open: asked for from Agents, to connect a server. */
  initialAdding?: boolean;
  /** Desktop: asks for another folder for a space's copy on this device, and moves it there; one in OneDrive is asked about with `ask`. */
  onChangeSpaceFolder?: (id: string, ask: AskOneDrive) => void;
  /** The space whose page Spaces opens on: an id, null for the personal space, undefined for the list. */
  initialSpace?: string | null;
  /** A server's page Spaces opens at, by its address: a message reported there. */
  initialServer?: string;
  /** Back from signing in to add a space: Spaces opens with Add space, its folder to be chosen in this account. */
  addingAs?: Connection['account'] | null;
  /** Desktop: the folder the notes are in. Null in the browser. */
  folder: string | null;
  /** Desktop: the folder the notes go to unless another is chosen. */
  defaultFolder: string | null;
  /** Desktop: asks for another notes folder; one in OneDrive is asked about with `ask`. */
  onChangeFolder?: (ask: AskOneDrive) => void;
  /** Desktop: goes back to the default folder. */
  onUseDefaultFolder?: () => void;
  /** How the space's sync stands, and what connects and disconnects it. */
  sync: SyncSnapshot;
  syncService: SyncService;
  /** Writes what is being typed, then goes over to the new version: on the desktop it installs it and opens again, on the web the page reloads into it. */
  onRestartUpdate?: () => void;
}

export interface SettingsProps extends SettingsValues {
  /** The section shown first. */
  initial?: Section;
  /** Each section shown after it: the sidebar marks Sync while Spaces is on screen, Settings otherwise. */
  onShown?: (section: Section) => void;
  onClose: () => void;
}

/**
 * The sections, General on the desktop only, Notifications once a server with messaging is
 * signed in to, Language once there is more than one language.
 */
export const settingsSections = () =>
  SECTIONS.filter(
    (section) =>
      (section.id !== 'general' || isDesktop) &&
      (section.id !== 'notifications' || chatStore.read().servers.length > 0) &&
      (section.id !== 'language' || languages.length > 1),
  );

/** What a section is set to, beside it in the list of a phone. */
export function sectionValue(id: Section, { mode, theme, spaceName, me, spaces }: Pick<SettingsValues, 'mode' | 'theme' | 'spaceName' | 'me' | 'spaces'>): string {
  if (id === 'profile') return me?.name ?? t('settings.unnamed');
  if (id === 'appearance') return `${themeById(theme).name} · ${t(MODES.find((choice) => choice.mode === mode)!.label)}`;
  // With more than one space, how many there are; with one, what it is called.
  if (id === 'spaces') return spaces.length > 0 ? String(spaces.length + 1) : (spaceName ?? t('settings.personal'));
  if (id === 'notifications') return notifySnapshot().state === 'on' ? t('phone.on') : t('phone.off');
  if (id === 'calendars') {
    return CALENDAR_ACCOUNTS.filter((account) => account.snapshot().status !== 'off')
      .map((account) => t(`${account.id}.title`))
      .join(', ');
  }
  if (id === 'agents' || id === 'about' || id === 'logs' || id === 'general') return '';
  return languages.find((language) => language.tag === languageTag())?.name ?? '';
}

/** What a section has, in the window or on a phone's page. */
export function SettingsSection({ section, ...values }: SettingsValues & { section: Section }) {
  return section === 'profile' ? <Profile {...values} /> : section === 'appearance' ? <Appearance {...values} /> : section === 'general' ? <General /> : section === 'notifications' ? <Notifications /> : section === 'calendars' ? <Calendars {...values} /> : section === 'spaces' ? <Spaces {...values} /> : section === 'agents' ? <LazyBoundary inline><Agents {...values} /></LazyBoundary> : section === 'logs' ? <LogsSection /> : section === 'about' ? <About {...values}>{values.sync.available && <ThisDevice sync={values.sync} service={values.syncService} />}</About> : <Language />;
}

/** What an About takes; `children`, this device's name, goes over the source. */
type AboutProps = Pick<SettingsValues, 'onRestartUpdate'> & { children?: ReactNode };

/** The source, under both Abouts. */
function AboutSource({ open }: { open: (url: string) => void }) {
  return (
    <p className="st-note about-source">
      {t('about.openSource')}{' '}
      <button type="button" className="st-link" onClick={() => open('https://github.com/scrawlnotes/scrawl')}>
        github.com/scrawlnotes/scrawl
      </button>
    </p>
  );
}

/**
 * On the web: the version running, the desktop app's number, with when it went out on the web and
 * What's new, its release notes on GitHub, as the desktop's About has them; under it how the updates stand, with Check for updates. A version found is kept on the device,
 * and Reload goes over to it, as the status bar's Reload does.
 */
/** How the web app's updates stand, and what can be done: Check for updates, or Reload once a new version is ready. */
function useWebUpdate(onRestartUpdate: (() => void) | undefined): { state: ReactNode; act: { label: MessageKey; run: () => void; disabled: boolean; go: boolean } | null } {
  const update = useSyncExternalStore(subscribeUpdate, webUpdateStatus);
  const on = useSyncExternalStore(subscribeUpdate, webUpdatesOn);
  useTicking(update.state === 'upToDate');
  const check = (label: MessageKey, disabled = false) => ({ label, run: () => void checkForWebUpdate(), disabled: disabled || !on, go: false });
  switch (update.state) {
    case 'idle':
      return { state: <span className="state off">{t('about.notYet')}</span>, act: check('about.check') };
    case 'checking':
      return {
        state: (
          <span className="state">
            <span className="spinner" aria-hidden="true" />
            {t('about.checking')}
          </span>
        ),
        act: check('about.check', true),
      };
    case 'upToDate':
      return {
        state: (
          <span className="state">
            <i />
            {t('about.upToDate', { ago: ago(update.checked) })}
          </span>
        ),
        act: check('about.check'),
      };
    case 'downloading':
      return {
        state: (
          <span className="state">
            <span className="spinner" aria-hidden="true" />
            {t('about.webDownloading')}
          </span>
        ),
        act: null,
      };
    case 'ready':
      return {
        state: (
          <span className="state ready">
            <i />
            {t('about.webReady')}
          </span>
        ),
        act: { label: 'status.reload', run: () => onRestartUpdate?.(), disabled: false, go: true },
      };
    case 'failed':
      return {
        state: (
          <span className="state warn">
            <Icon name="warn" />
            {update.offline ? t('about.webOffline', { host: window.location.host }) : t('about.failed', { reason: update.reason })}
          </span>
        ),
        act: check('about.tryAgain'),
      };
  }
}

function WebAbout({ onRestartUpdate, children }: AboutProps) {
  const { state, act } = useWebUpdate(onRestartUpdate);
  const acts = act && (
    <button type="button" className={act.go ? 'st-btn go' : 'st-btn'} disabled={act.disabled} onClick={act.run}>
      {t(act.label)}
    </button>
  );
  return (
    <>
      <span className="st-label">{t('settings.about')}</span>
      <div className="st-space">
        <div className="st-row">
          <span className="fl">{t('about.version')}</span>
          <span className="path plain">{t('about.webName', { version: APP_VERSION, date: new Date(PUBLISHED).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</span>
          <button type="button" onClick={() => void window.open(releasePage(APP_VERSION), '_blank', 'noopener')}>
            {t('about.whatsNew')}
          </button>
        </div>
        <div className="st-sync">
          <span className="fl">{t('about.updates')}</span>
          <div className="what" role="status">
            {state}
            {acts && <span className="acts">{acts}</span>}
          </div>
        </div>
      </div>
      <p className="st-note">{t('about.webNote')}</p>
      {children}
      <AboutSource open={(url) => void window.open(url, '_blank', 'noopener')} />
    </>
  );
}

/**
 * Settings › About on a phone, as the web's: the version, when it went out and What's new, how the updates
 * stand, and under it Check for updates, which is Reload once a new version is ready.
 */
export function PhoneAbout({ onRestartUpdate, children }: AboutProps) {
  const { state, act } = useWebUpdate(onRestartUpdate);
  return (
    <>
      <div className="mb-form">
        <div className="mb-group">
          <div className="mb-fr">
            <span className="fl">{t('about.version')}</span>
            <span className="in">{t('about.name', { version: APP_VERSION })}</span>
          </div>
          <div className="mb-fr">
            <span className="fl">{t('about.published')}</span>
            <span className="in">{new Date(PUBLISHED).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>
          <button type="button" className="mb-fr go" onClick={() => void window.open(releasePage(APP_VERSION), '_blank', 'noopener')}>
            {t('about.whatsNew')}
          </button>
        </div>
      </div>
      <div className="mb-sec">
        <span>{t('about.updates')}</span>
      </div>
      <div className="mb-form">
        <div className="mb-group">
          <div className="mb-fr mb-about-state" role="status">
            {state}
          </div>
          {act && (
            <button type="button" className="mb-fr go" disabled={act.disabled} onClick={act.run}>
              {t(act.label)}
            </button>
          )}
        </div>
      </div>
      <p className="mb-p">{t('about.webNote')}</p>
      {children}
      <p className="mb-p">
        {t('about.openSource')}{' '}
        <button type="button" className="st-link" onClick={() => void window.open('https://github.com/scrawlnotes/scrawl', '_blank', 'noopener')}>
          github.com/scrawlnotes/scrawl
        </button>
      </p>
    </>
  );
}

/**
 * The version running and what is new in it; under it how the updates stand, as a space's page
 * shows its sync, with what can be done. The web has its own, WebAbout.
 */
/** Settings › General, on the desktop: what the app does with its window closed, and whether it opens at login (design/background.md 2.4). */
function General() {
  const background = useBackground();
  const autostart = useAutostart();
  useEffect(readAutostart, []);
  return (
    <>
      <span className="st-label">{t('settings.general')}</span>
      <div className="st-space">
        <label className="st-check">
          <input type="checkbox" checked={background} onChange={(event) => setBackground(event.target.checked)} />
          <span>
            {t('general.background')}
            <small>{t('general.backgroundNote')}</small>
          </span>
        </label>
        <label className="st-check">
          <input type="checkbox" checked={autostart ?? false} disabled={autostart === null} onChange={(event) => setAutostart(event.target.checked)} />
          <span>
            {t('general.login')}
            <small>{t('general.loginNote')}</small>
          </span>
        </label>
      </div>
    </>
  );
}

/**
 * Notifications of new messages (design/chat.md, 6.6): on a computer whether the app shows them; in
 * a browser and on a phone whether this device gets them, which the browser is asked for, and why
 * it cannot when it cannot; on a Mac that macOS blocks them, looked at again when the window is
 * back from System Settings; a test; the bell of each conversation said.
 */
function Notifications() {
  const notify = useNotify();
  const [test, setTest] = useState<'sending' | 'sent' | 'notSent' | null>(null);
  const [failed, setFailed] = useState(false);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    const look = () => void macRefuses().then(setRefused);
    look();
    window.addEventListener('focus', look);
    return () => window.removeEventListener('focus', look);
  }, []);
  const on = notify.state === 'on';
  const change = async (wanted: boolean) => {
    setTest(null);
    setFailed(false);
    if (!wanted) return turnOff();
    setFailed((await turnOn()) === 'failed');
  };
  const send = async () => {
    setTest('sending');
    // Refused since it was last looked at, as when macOS's question was just closed: said, not "Sent".
    const no = await macRefuses();
    setRefused(no);
    if (no) return setTest(null);
    setTest((await sendTest().catch(() => false)) ? 'sent' : 'notSent');
  };
  let note: MessageKey;
  if (isDesktop) note = /Windows/.test(navigator.userAgent) ? 'notify.showNoteWindows' : /Mac/.test(navigator.userAgent) ? 'notify.showNoteMac' : 'notify.showNote';
  else if (notify.state === 'blocked') note = isIosApp ? 'notify.iosBlocked' : 'notify.blocked';
  else if (notify.state === 'homeScreen') note = 'notify.homeScreen';
  else if (notify.state === 'unsupported') note = 'notify.unsupported';
  else note = isPhone() ? 'notify.deviceNotePhone' : 'notify.deviceNote';
  const cannot = notify.state === 'blocked' || notify.state === 'homeScreen' || notify.state === 'unsupported';
  return (
    <>
      <span className="st-label">{t(isDesktop ? 'notify.thisComputer' : isPhone() ? 'notify.thisPhone' : 'notify.thisDevice')}</span>
      <div className="st-space">
        <label className="st-check">
          <input type="checkbox" checked={on} disabled={notify.busy || cannot} onChange={(event) => void change(event.target.checked)} />
          <PhoneSwitch on={on} />
          <span>
            {t(isDesktop ? 'notify.show' : isPhone() ? 'notify.phone' : 'notify.device')}
            <small>{t(note)}</small>
            {failed && <small className="st-bad">{t(isIosApp ? 'notify.iosFailed' : 'notify.failed')}</small>}
            {on && refused && (
              <small className="st-bad" role="status">
                {t('notify.macRefused')}
              </small>
            )}
          </span>
        </label>
        {((on && refused) || (isIosApp && notify.state === 'blocked')) && (
          <div className="st-test">
            <button type="button" className="st-btn" onClick={() => void openSystemSettings()}>
              {t(isIosApp ? 'notify.openIosSettings' : 'notify.openMacSettings')}
            </button>
          </div>
        )}
        {!cannot && !(on && refused) && (
          <div className="st-test">
            <button type="button" className="st-btn" disabled={!on || test === 'sending'} onClick={() => void send()}>
              {t('notify.test')}
            </button>
            {test === 'sent' && <span className="st-note">{t('notify.testSent')}</span>}
            {test === 'notSent' && <span className="st-note st-bad">{t('notify.testNotSent')}</span>}
          </div>
        )}
      </div>
      {chatStore.read().servers.map((server) => (
        <NotifyAbout key={server.url} url={server.url} />
      ))}
      <span className="st-label">{t('notify.each')}</span>
      <p className="st-note">{t(isPhone() ? 'notify.eachNotePhone' : 'notify.eachNote')}</p>
    </>
  );
}

const NOTIFY_WORDS: Record<keyof NotifyChoices, [MessageKey, MessageKey]> = {
  mentions: ['notify.mentions', 'notify.mentionsNote'],
  assignments: ['notify.assignments', 'notify.assignmentsNote'],
  reminders: ['notify.reminders', 'notify.remindersNote'],
  due: ['notify.due', 'notify.dueNote'],
  columns: ['notify.columns', 'notify.columnsNote'],
  finished: ['notify.finished', 'notify.finishedNote'],
};

/**
 * Notify me about (design/notifications.md 7): what a server tells the person of cards and tasks,
 * on every device of theirs. Read from the server, each change written to it at once; a server
 * older than these notifications, or one out of reach, shows none.
 */
function NotifyAbout({ url }: { url: string }) {
  const [about, setAbout] = useState<{ choices: NotifyChoices; name: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    serverAccount(url)
      .me()
      .then((info) => live && info.notify && setAbout({ choices: info.notify, name: info.name.split(/\s+/)[0] || info.email.split('@')[0]! }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  if (!about) return null;
  const change = (name: keyof NotifyChoices, on: boolean) => {
    setFailed(false);
    const turn = (to: boolean) => setAbout((was) => was && { ...was, choices: { ...was.choices, [name]: to } });
    turn(on);
    serverAccount(url)
      .setNotify({ [name]: on })
      .catch(() => {
        turn(!on);
        setFailed(true);
      });
  };
  // On a phone what it is for is said under the group, as Settings says it there.
  const note = <p className="st-note">{t('notify.aboutNote', { host: hostOf(url) })}</p>;
  return (
    <>
      <span className="st-label">{t('notify.about')}</span>
      {!isPhone() && note}
      <div className="st-space">
        {NOTIFY_CHOICES.filter((name) => name in about.choices).map((name) => (
          <label key={name} className="st-check">
            <input type="checkbox" checked={about.choices[name]} onChange={(event) => change(name, event.target.checked)} />
            <PhoneSwitch on={about.choices[name]} />
            <span>
              {t(NOTIFY_WORDS[name][0])}
              <small>{t(NOTIFY_WORDS[name][1], { name: about.name })}</small>
            </span>
          </label>
        ))}
        {failed && <small className="st-note st-bad">{t('notify.aboutFailed')}</small>}
      </div>
      {isPhone() && note}
    </>
  );
}

/**
 * Settings › Calendars, after Todoist's: before an account is connected, a sentence and a button for
 * each. Then Accounts, each account a row with its address and how it stands (syncing, synced, or
 * what keeps it, with the button that puts it right) and its ••• (Resync, Disconnect); Add account
 * while one is not connected. Then Show events in Scrawl with each account's calendars, an eye on
 * each, and Sync. Accounts are a list, so that more than one of a kind can come later.
 */
function Calendars({ calendarChoice: choice, onChooseCalendars: onChoose }: Pick<SettingsValues, 'calendarChoice' | 'onChooseCalendars'>) {
  const accounts = useCalendarAccounts();
  const sync = useCalendarSync();
  useTicking(sync.at !== null);
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; items: MenuItem[] } | null>(null);
  const store = (account: CalendarState) => CALENDAR_ACCOUNTS.find((each) => each.id === account.id)!;
  const connected = accounts.filter((account) => account.status !== 'off' && account.account);
  const unconnected = accounts.filter((account) => !connected.includes(account));
  const show = (id: string, on: boolean) => onChoose({ ...choice, show: { ...choice.show, [id]: on } });
  const to = syncTarget(choice) ?? connected[0]?.id ?? null;
  const where = t(isDesktop ? 'calendars.onThisComputer' : 'calendars.inThisBrowser');
  const errors = accounts.filter((account) => account.error && account.status === 'off').map((account) => (
    <p key={account.id} className="st-note st-bad">
      {account.error}
    </p>
  ));
  const under = (event: MouseEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: box.right - 180, y: box.bottom + 4 };
  };

  if (connected.length === 0) {
    return (
      <>
        <p className="st-lead">{t(isPhone() ? 'calendars.leadPhone' : 'calendars.lead')}</p>
        <div className="st-acts ol-connect">
          {accounts.map((account) => (
            <button key={account.id} type="button" className="primary" disabled={account.connecting} onClick={() => void store(account).connect()}>
              <Icon name="calendar" />
              {t(account.connecting ? 'outlook.connecting' : `${account.id}.connect`)}
            </button>
          ))}
        </div>
        {errors}
        <WorkdayPart choice={choice} onChoose={onChoose} />
      </>
    );
  }

  return (
    <>
      <div className="st-label ol-head">
        <span>{t('calendars.accounts')}</span>
        {unconnected.length > 0 && !isPhone() && (
          <button
            type="button"
            className="st-btn"
            aria-haspopup="menu"
            onClick={(event) =>
              setMenu({ at: under(event), items: unconnected.map((account) => ({ label: t(`calendars.${account.id}`), icon: 'calendar', run: () => void store(account).connect() })) })
            }
          >
            <Icon name="plus" />
            {t('calendars.addAccount')}
            <span className="ol-down">
              <Icon name="chevron" />
            </span>
          </button>
        )}
      </div>
      <div className="st-list ol-account">
        {connected.map((account) => {
          const { email } = account.account!;
          const target = choice.sync && account.id === to;
          const line = accountLine({ status: account.status, error: account.error, where, target, canWrite: store(account).canWrite(), sync });
          const fix = line.fix === 'allow' ? () => void store(account).connect(true) : line.fix === 'signin' ? () => void store(account).connect() : null;
          return (
            <div key={account.id} className="st-li">
              <Icon name="calendar" />
              <span className="nm">
                <b>{email}</b>
                <small className={`ol-line ${line.tone}`}>
                  {line.tone === 'busy' && <span className="spin" aria-hidden="true" />}
                  {line.tone === 'ok' && <Icon name="check" />}
                  {line.text}
                </small>
              </span>
              {fix && (
                <button type="button" className="st-btn go" disabled={account.connecting} onClick={fix}>
                  {t(line.fix === 'allow' ? 'calendars.allow' : 'outlook.signIn')}
                </button>
              )}
              {!isPhone() && (
                <button
                  type="button"
                  className="it-more"
                  title={t('calendars.accountMenu', { email })}
                  aria-label={t('calendars.accountMenu', { email })}
                  aria-haspopup="menu"
                  onClick={(event) =>
                    setMenu({
                      at: under(event),
                      items: [
                        ...(target ? [{ label: t('calendars.resync'), icon: 'restore' as const, run: () => void runCalendarSync() }] : []),
                        { label: t('outlook.disconnect'), icon: 'trash', danger: true, run: () => void store(account).disconnect() },
                      ],
                    })
                  }
                >
                  ···
                </button>
              )}
            </div>
          );
        })}
      </div>
      {isPhone() && unconnected.length > 0 && (
        <div className="st-acts ol-connect">
          {unconnected.map((account) => (
            <button key={account.id} type="button" className="primary" disabled={account.connecting} onClick={() => void store(account).connect()}>
              <Icon name="calendar" />
              {t(account.connecting ? 'outlook.connecting' : `${account.id}.connect`)}
            </button>
          ))}
        </div>
      )}
      {errors}
      <div className="st-space">
        <label className="st-check">
          <input type="checkbox" checked={choice.events} onChange={(event) => onChoose({ ...choice, events: event.target.checked })} />
          <PhoneSwitch on={choice.events} />
          <span>
            {t('outlook.showEvents')}
            <small>{t(isPhone() ? 'calendars.showEventsWhatPhone' : 'calendars.showEventsWhat')}</small>
          </span>
        </label>
      </div>
      {connected.map((account) =>
        account.calendars === null ? (
          <p key={account.id} className="st-note ol-cals-wait">
            {t('outlook.reading')}
          </p>
        ) : (
          <div key={account.id} className={`st-list ol-cals${choice.events ? '' : ' off'}`}>
            {connected.length > 1 && <div className="ol-of">{account.account!.email}</div>}
            {account.calendars.filter((calendar) => calendar.id !== choice.calendar).map((calendar) => {
              const on = isShown(choice, calendar);
              const name = (
                <>
                  <i className="ol-dot" style={{ background: calendar.color }} />
                  <span className="nm">
                    <b>{calendar.name}</b>
                    {!calendar.own && <small>{t('outlook.sharedWithYou')}</small>}
                  </span>
                </>
              );
              // On a phone a row is tapped; on a computer its eye shows or hides it, as Todoist's.
              return isPhone() ? (
                <label key={calendar.id} className="st-li ol-cal">
                  {name}
                  <input type="checkbox" checked={on} disabled={!choice.events} onChange={(event) => show(calendar.id, event.target.checked)} />
                  {on && <Icon name="check" />}
                </label>
              ) : (
                <div key={calendar.id} className={`st-li ol-cal${on ? '' : ' hidden'}`}>
                  {name}
                  <button
                    type="button"
                    className="ol-eye"
                    aria-pressed={on}
                    disabled={!choice.events}
                    title={t(on ? 'calendars.hideCalendar' : 'calendars.showCalendar', { name: calendar.name })}
                    aria-label={t(on ? 'calendars.hideCalendar' : 'calendars.showCalendar', { name: calendar.name })}
                    onClick={() => show(calendar.id, !on)}
                  >
                    <Icon name={on ? 'eye' : 'eyeOff'} />
                  </button>
                </div>
              );
            })}
          </div>
        ),
      )}
      {isPhone() &&
        connected.map((account) => (
          <div key={account.id} className="st-list ol-disconnect">
            <button type="button" className="st-li" onClick={() => void store(account).disconnect()}>
              {t('outlook.disconnect')}
              {connected.length > 1 && <small>{account.account!.email}</small>}
            </button>
          </div>
        ))}
      <SyncPart choice={choice} onChoose={onChoose} accounts={connected} />
      <p className="st-note">{t('outlook.eachDevice')}</p>
      <WorkdayPart choice={choice} onChoose={onChoose} />
      {menu && <ContextMenu at={menu.at} items={menu.items} onClose={() => setMenu(null)} />}
    </>
  );
}

const WORK_HOURS = [4, 5, 6, 7, 8, 9, 10];
/** The days of the week from Monday, as the calendar's weeks go. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** How long the person's day is, against which Tasks says how full a day is (design/day-planning.md 3.2); kept in the personal space, the same on every device. */
function WorkdayPart({ choice, onChoose }: { choice: CalendarChoice; onChoose: (choice: CalendarChoice) => void }) {
  const workday = choice.workday ?? WORKDAY;
  const set = (next: Workday) => onChoose({ ...choice, workday: workdayOf(next) });
  // 6 December 2026 is a Sunday: the day `day` after it is that weekday.
  const dayName = (day: number) => new Date(2026, 11, 6 + day).toLocaleDateString(locale(), { weekday: 'short' });
  return (
    <div className="st-size st-workday">
      <span className="st-label">{t('calendars.workday')}</span>
      <div className="st-modes" role="radiogroup" aria-label={t('calendars.workdayHours')}>
        {WORK_HOURS.map((hours) => (
          <button key={hours} type="button" role="radio" aria-checked={hours === workday.hours} className={hours === workday.hours ? 'on' : undefined} onClick={() => set({ ...workday, hours })}>
            {lengthWords(hours * 60)}
          </button>
        ))}
      </div>
      <div className="st-modes" role="group" aria-label={t('calendars.workdayDays')}>
        {WEEK_ORDER.map((day) => {
          const on = workday.days.includes(day);
          return (
            <button key={day} type="button" aria-pressed={on} className={on ? 'on' : undefined} onClick={() => set({ ...workday, days: on ? workday.days.filter((each) => each !== day) : [...workday.days, day] })}>
              {dayName(day)}
            </button>
          );
        })}
      </div>
      <p className="st-note">{t('calendars.workdayNote')}</p>
    </div>
  );
}

/**
 * Calendars' Sync part (design/outlook-calendar.md 12): Sync tasks to calendar; on, the calendar the
 * work goes to, chosen when more than one account is connected, and What goes, row by row. Turning
 * it off, or to another account, first says what is removed. How the sync stands is said on the
 * account's row.
 */
function SyncPart({ choice, onChoose, accounts }: { choice: CalendarChoice; onChoose: (choice: CalendarChoice) => void; accounts: CalendarState[] }) {
  const sync = useCalendarSync();
  const [asking, setAsking] = useState<{ title: string; message: string; action: string; run: () => Promise<void> } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const store = (id: CalendarProviderId) => CALENDAR_ACCOUNTS.find((each) => each.id === id)!;
  const to = syncTarget(choice) ?? accounts[0]?.id ?? null;
  const target = accounts.find((each) => each.id === to);
  if (!to || !target?.account) return null;
  const whereOf = (id: CalendarProviderId) => t(id === 'google' ? 'calendars.google' : 'calendars.outlook');
  const where = whereOf(to);
  /** An account connected before writing was asked for with reading lets Scrawl write as syncing goes there. */
  const allowIfNeeded = (id: CalendarProviderId) => {
    if (!store(id).canWrite()) void store(id).connect(true);
  };
  const turn = (on: boolean) => {
    if (on) {
      onChoose({ ...choice, sync: true, to, account: target.account!.email });
      allowIfNeeded(to);
    } else if (choice.calendar) {
      setAsking({
        title: t('calendars.stopTitle'),
        message: t('calendars.stopWhat', { where, count: sync.count }),
        action: t('calendars.remove'),
        run: async () => {
          await removeScrawlCalendar(choice);
          onChoose({ ...choice, sync: false, calendar: null });
        },
      });
    } else onChoose({ ...choice, sync: false });
  };
  const moveTo = (next: CalendarState) => {
    if (next.id === to || !next.account) return;
    const go = async () => {
      await removeScrawlCalendar(choice);
      onChoose({ ...choice, to: next.id, account: next.account!.email, calendar: null });
      allowIfNeeded(next.id);
    };
    if (!choice.calendar) return void go();
    setAsking({ title: t('calendars.moveTitle', { where: whereOf(next.id) }), message: t('calendars.moveWhat', { from: where, where: whereOf(next.id), count: sync.count }), action: t('calendars.move'), run: go });
  };
  const goes = (row: 'tasks' | 'boards' | 'collections' | { app: string }) => rowGoes(choice, row);
  const pick = (row: 'tasks' | 'boards' | 'collections' | { app: string }, on: boolean) =>
    onChoose({ ...choice, goes: typeof row === 'object' ? { ...choice.goes, apps: { ...choice.goes.apps, [row.app]: on } } : { ...choice.goes, [row]: on } });
  const rowOf = (key: string, name: string, sub: string, row: 'tasks' | 'boards' | 'collections' | { app: string }) => {
    const on = goes(row);
    return (
      <label key={key} className="st-li ol-cal">
        <span className="nm">
          <b>{name}</b>
          <small>{sub}</small>
        </span>
        <input type="checkbox" checked={on} onChange={(event) => pick(row, event.target.checked)} />
        {isPhone() && <PhoneSwitch on={on} />}
      </label>
    );
  };
  const many = accounts.length > 1;
  return (
    <>
      <span className="st-label">{t('calendars.sync')}</span>
      <div className="st-space">
        <label className="st-check">
          <input type="checkbox" checked={choice.sync} onChange={(event) => turn(event.target.checked)} />
          <PhoneSwitch on={choice.sync} />
          <span>
            {t('calendars.syncTasks')}
            <small>{t('calendars.syncWhat', { where })}</small>
          </span>
        </label>
      </div>
      {choice.sync && (
        <div className="st-list ol-cals">
          <div className="st-li ol-cal">
            <span className="nm">
              <b>{t('calendars.taskCalendar')}</b>
            </span>
            <button
              type="button"
              className="ol-target"
              disabled={!many}
              aria-haspopup={many ? 'menu' : undefined}
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                setMenu({ x: box.right - 220, y: box.bottom + 4 });
              }}
            >
              <i />
              {t('calendars.scrawlIn', { email: target.account.email })}
              {many && (
                <span className="ol-down">
                  <Icon name="chevron" />
                </span>
              )}
            </button>
          </div>
        </div>
      )}
      {choice.sync && (
        <>
          <span className="st-label">{t('calendars.whatGoes')}</span>
          <div className="st-list ol-cals">
            {rowOf('tasks', t('calendars.tasks'), t('calendars.tasksWhat'), 'tasks')}
            {rowOf('boards', t('calendars.boards'), t('calendars.boardsWhat'), 'boards')}
            {sync.rows.apps.map((app) => rowOf(app.path, app.name, t('calendars.anApp'), { app: app.path }))}
            {sync.rows.collections && rowOf('collections', t('calendars.collections'), t('calendars.collectionsWhat'), 'collections')}
          </div>
        </>
      )}
      {menu && (
        <ContextMenu
          at={menu}
          items={accounts.map((account) => ({ label: t('calendars.scrawlIn', { email: account.account!.email }), icon: account.id === to ? 'check' : 'calendar', run: () => moveTo(account) }))}
          onClose={() => setMenu(null)}
        />
      )}
      {asking && (
        <ConfirmDialog
          title={asking.title}
          message={asking.message}
          action={asking.action}
          danger
          onConfirm={() => {
            const { run } = asking;
            setAsking(null);
            void run();
          }}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

/** On a phone a choice is a switch on the right of its row; the box under it still takes the tap. */
const PhoneSwitch = ({ on }: { on: boolean }) => (isPhone() ? <span className={`mb-sw${on ? ' on' : ''}`} aria-hidden="true" /> : null);

function About({ onRestartUpdate, children }: AboutProps) {
  if (!isDesktop) return <WebAbout onRestartUpdate={onRestartUpdate}>{children}</WebAbout>;
  return <DesktopAbout onRestartUpdate={onRestartUpdate}>{children}</DesktopAbout>;
}

function DesktopAbout({ onRestartUpdate, children }: AboutProps) {
  const version = useAppVersion();
  const update = useDesktopUpdate();
  useTicking(update.state === 'upToDate');
  const open = (url: string) => void openUrlOnDesktop(url).catch(() => undefined);
  const check = () => void checkForUpdates().catch(() => undefined);
  const checkButton = (label: MessageKey, disabled = false) => (
    <button type="button" className="st-btn" disabled={disabled} onClick={check}>
      {t(label)}
    </button>
  );
  let state: ReactNode;
  let acts: ReactNode = null;
  switch (update.state) {
    case 'idle':
      state = <span className="state off">{t('about.notYet')}</span>;
      acts = checkButton('about.check');
      break;
    case 'checking':
      state = (
        <span className="state">
          <span className="spinner" aria-hidden="true" />
          {t('about.checking')}
        </span>
      );
      acts = checkButton('about.check', true);
      break;
    case 'upToDate':
      state = (
        <span className="state">
          <i />
          {t('about.upToDate', { ago: ago(update.checked) })}
        </span>
      );
      acts = checkButton('about.check');
      break;
    case 'available':
      state = (
        <span className="state ready">
          <i />
          {t('about.available', { version: update.version })}
        </span>
      );
      acts = (
        <>
          <button type="button" className="st-btn go" onClick={() => void downloadUpdate().catch(() => undefined)}>
            {t('update.update')}
          </button>
          <button type="button" className="st-btn" onClick={() => open(releasePage(update.version))}>
            {t('about.whatsNewIn', { version: update.version })}
          </button>
        </>
      );
      break;
    case 'downloading':
      state = (
        <span className="state">
          {update.percent === null ? t('about.downloading', { version: update.version }) : t('about.downloadingPct', { version: update.version, pct: update.percent })}
          {update.percent !== null && (
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${update.percent}%` }} />
            </span>
          )}
        </span>
      );
      break;
    case 'ready':
      state = (
        <span className="state ready">
          <i />
          {t('about.ready', { version: update.version })}
        </span>
      );
      acts = (
        <>
          <button type="button" className="st-btn go" onClick={onRestartUpdate}>
            {t('about.restart')}
          </button>
          <button type="button" className="st-btn" onClick={() => open(releasePage(update.version))}>
            {t('about.whatsNewIn', { version: update.version })}
          </button>
        </>
      );
      break;
    case 'failed':
      state = (
        <span className="state warn">
          <Icon name="warn" />
          {update.offline ? t('about.offline') : t('about.failed', { reason: update.reason })}
        </span>
      );
      acts = checkButton('about.tryAgain');
      break;
  }
  return (
    <>
      <span className="st-label">{t('settings.about')}</span>
      <div className="st-space">
        <div className="st-row">
          <span className="fl">{t('about.version')}</span>
          <span className="path plain">{t('about.name', { version })}</span>
          <button type="button" disabled={!version} onClick={() => open(releasePage(version))}>
            {t('about.whatsNew')}
          </button>
        </div>
        <div className="st-sync">
          <span className="fl">{t('about.updates')}</span>
          <div className="what" role="status">
            {state}
            {acts && <span className="acts">{acts}</span>}
          </div>
        </div>
      </div>
      <p className="st-note">{t('about.note')}</p>
      {children}
      <AboutSource open={open} />
    </>
  );
}

/** A little window in a theme's colours, in the shade the interface is in. */
function Mini({ theme, shade }: { theme: Theme; shade: Shade }) {
  const colours = paletteOf(theme, shade);
  const style = { '--mb': colours.bg, '--ms': colours.side, '--ml': colours.line, '--mt': colours.faint, '--ma': colours.accent } as CSSProperties;
  return (
    <span className="mini" style={style} aria-hidden="true">
      <span className="s">
        <i />
        <i />
        <i />
      </span>
      <span className="m">
        <span className="t" />
        <span className="l">
          <i />
          <i />
          <i />
          <b />
        </span>
      </span>
    </span>
  );
}

const SIZE_KINDS: { kind: SizeKind; label: MessageKey }[] = [
  { kind: 'phone', label: 'settings.sizePhone' },
  { kind: 'computer', label: 'settings.sizeComputer' },
];

/**
 * The mode, light or dark or the device's own, the theme, and the size the app is drawn at on a
 * phone and on a computer, the one this device uses said so. Each theme shows itself in the shade
 * the mode gives; one without a light side says so. What is chosen applies at once.
 */
function Appearance({ mode, onMode, theme, onTheme, system, sizes, onSize, numbers, onNumbers }: Pick<SettingsValues, 'mode' | 'onMode' | 'theme' | 'onTheme' | 'system' | 'sizes' | 'onSize' | 'numbers' | 'onNumbers'>) {
  const shade = shadeOfMode(mode, system);
  const here = thisSizeKind();
  return (
    <>
      <span className="st-label" id="st-mode">
        {t('settings.mode')}
      </span>
      <div className="st-modes" role="radiogroup" aria-labelledby="st-mode">
        {MODES.map((choice) => (
          <button
            key={choice.mode}
            type="button"
            role="radio"
            aria-checked={choice.mode === mode}
            className={choice.mode === mode ? 'on' : undefined}
            onClick={() => onMode(choice.mode)}
          >
            {t(choice.label)}
          </button>
        ))}
      </div>
      <p className="st-note">{t(system === 'dark' ? 'settings.systemDark' : 'settings.systemLight')}</p>
      <span className="st-label" id="st-theme">
        {t('settings.theme')}
      </span>
      <div className="st-themes" role="radiogroup" aria-labelledby="st-theme">
        {THEMES.map((each) => (
          <button
            key={each.id}
            type="button"
            role="radio"
            aria-checked={each.id === theme}
            className={`st-theme${each.id === theme ? ' on' : ''}`}
            onClick={() => onTheme(each.id)}
          >
            <span className="shot">
              <Mini theme={each} shade={shade} />
            </span>
            <span className="name">
              <span className="radio" />
              {each.name}
              {!each.light && <small>{t('settings.darkOnly')}</small>}
            </span>
          </button>
        ))}
      </div>
      {SIZE_KINDS.map(({ kind, label }) => (
        <div key={kind} className="st-size">
          <span className="st-label" id={`st-size-${kind}`}>
            {t(label)}
            {kind === here && <small>{t('settings.thisDevice')}</small>}
          </span>
          <div className="st-modes" role="radiogroup" aria-labelledby={`st-size-${kind}`}>
            {SIZES.map((size) => (
              <button
                key={size}
                type="button"
                role="radio"
                aria-checked={size === sizes[kind]}
                className={size === sizes[kind] ? 'on' : undefined}
                onClick={() => onSize(kind, size)}
              >
                {t('settings.percent', { size })}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="st-note">{t('settings.sizeNote')}</p>
      <span className="st-label" id="st-numbers">
        {t('settings.numbers')}
      </span>
      <div className="st-modes" role="radiogroup" aria-labelledby="st-numbers">
        {NUMBER_CHOICES.map((choice) => {
          // Each written as it writes a number; the browser's way as this browser does.
          const sample = new Intl.NumberFormat(choice === 'browser' ? undefined : choice).format(1234.56);
          return (
            <button key={choice} type="button" role="radio" aria-checked={choice === numbers} className={choice === numbers ? 'on' : undefined} onClick={() => onNumbers(choice)}>
              {choice === 'browser' ? t('settings.numbersBrowser', { sample }) : sample}
            </button>
          );
        })}
      </div>
      <p className="st-note">{t('settings.numbersNote')}</p>
    </>
  );
}

/** The personal space: its name, which has its Save, the folder it is, its sync; and this device's name. */
/** Who the user is: a name and an email, saved together; either may stay empty. */
/**
 * The person: their picture, name and email. What is written is kept as it is left, or with
 * Return; Esc puts back what was there.
 */
function Profile({ me, onSaveProfile, onAddDevice }: Pick<SettingsValues, 'me' | 'onSaveProfile' | 'onAddDevice'>) {
  const phone = isPhone();
  const servers = useKnownServers();
  const name = me?.name ?? '';
  const email = me?.email ?? '';
  const [draft, setDraft] = useState({ name, email });
  useEffect(() => setDraft({ name, email }), [name, email]);
  const keep = () => {
    if (draft.name.trim() !== name || draft.email.trim() !== email) onSaveProfile(draft.name, draft.email);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur();
    else if (event.key === 'Escape') {
      setDraft({ name, email });
      const field = event.currentTarget;
      window.setTimeout(() => field.blur());
    } else return;
    event.preventDefault();
  };
  return (
    <>
      <ProfilePicture me={me} />
      <div className="st-space st-me-fields">
        <div className="st-row">
          <label className="fl" htmlFor="me-name">
            {t('settings.name')}
          </label>
          <input id="me-name" value={draft.name} autoComplete="name" enterKeyHint="done" onChange={(event) => setDraft({ ...draft, name: event.target.value })} onKeyDown={onKeyDown} onBlur={keep} />
        </div>
        <div className="st-row">
          <label className="fl" htmlFor="me-email">
            {t('settings.email')}
          </label>
          <input id="me-email" type="email" value={draft.email} autoComplete="email" enterKeyHint="done" placeholder={t('settings.emailHint')} onChange={(event) => setDraft({ ...draft, email: event.target.value })} onKeyDown={onKeyDown} onBlur={keep} />
        </div>
      </div>
      <p className="st-note">{t('settings.profileAbout')}</p>
      {servers.length > 0 && (
        <>
          <span className="st-label">{t('settings.devices')}</span>
          <div className="st-list">
            {phone ? (
              <button type="button" className="st-li" onClick={onAddDevice}>
                <Icon name="device" />
                <span className="nm">
                  <b>{t('connect.add')}</b>
                  <small>{t('settings.devicesPhone')}</small>
                </span>
                <Icon name="chevron" />
              </button>
            ) : (
              <div className="st-li">
                <Icon name="device" />
                <span className="nm">
                  <b>{t('settings.devicesUse')}</b>
                  <small>{t('settings.devicesAbout')}</small>
                </span>
                <button type="button" className="st-btn go" onClick={onAddDevice}>
                  {t('settings.addDevice')}
                </button>
              </div>
            )}
          </div>
        </>
      )}
      <ServerSignIns me={me} />
    </>
  );
}

/**
 * The person's picture, or their initial without one: Change picture… and Remove beside it on a
 * computer; on a phone a tap offers the photo library, the camera and Remove picture. The image
 * picked is made a square from its middle.
 */
function ProfilePicture({ me }: { me: Me | null }) {
  const phone = isPhone();
  const shown = usePicture(me?.id);
  const library = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // An image picked waits in Move and Scale, where the part of it that becomes the picture is chosen.
  const [cropping, setCropping] = useState<Blob | null>(null);
  const set = async (image: Blob | null, cut?: PictureCut) => {
    setBusy(true);
    setFailed(false);
    try {
      await setMyPicture(image, cut);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  const picked = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) setCropping(file);
  };
  const has = !!me?.picture;
  const face = (
    <span className="st-pic" aria-hidden="true">
      {shown ? <img src={shown} alt="" /> : (me?.name?.trim()[0] ?? '?').toUpperCase()}
      {busy && <i className="ch-wait" />}
    </span>
  );
  return (
    <div className="st-me">
      {phone ? (
        <button type="button" className="st-me-pick" disabled={busy} onClick={() => setAsking(true)}>
          {face}
          <span className="lb">{has ? t('settings.changePicture') : t('settings.addPicture')}</span>
        </button>
      ) : (
        <>
          {face}
          <div className="st-me-acts">
            <button type="button" className="st-btn" disabled={busy} onClick={() => library.current?.click()}>
              {has ? t('settings.changePicture') : t('settings.addPicture')}
            </button>
            {has && (
              <button type="button" className="st-btn" disabled={busy} onClick={() => void set(null)}>
                {t('settings.removePicture')}
              </button>
            )}
          </div>
        </>
      )}
      {failed && <p className="st-note error">{t('settings.pictureFailed')}</p>}
      <input ref={library} type="file" accept="image/*" hidden onChange={picked} />
      <input ref={camera} type="file" accept="image/*" capture="user" hidden onChange={picked} />
      {cropping && (
        <PictureCrop
          image={cropping}
          onCancel={() => setCropping(null)}
          onDone={(cut) => {
            setCropping(null);
            void set(cropping, cut);
          }}
        />
      )}
      {asking && (
        <ActionSheet
          head={{ icon: 'person', title: me?.name || t('settings.you') }}
          items={[
            { label: t('chat.photoLibrary'), icon: 'image', run: () => library.current?.click() },
            { label: t('chat.camera'), icon: 'image', run: () => camera.current?.click() },
            ...(has ? [{ label: t('settings.removePicture'), danger: true, run: () => void set(null) }] : []),
          ]}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/**
 * The spaces, after the Spaces views of design/mockups.html and design/spaces.md: Personal, the
 * one space that is only yours, with where it syncs; Shared, the spaces worked in with others, in
 * the sidebar's order, Add space under them. Each row opens the space's page: a shared space's has
 * its name, its folder, its sync, its people and the way out of this device.
 */
function Spaces(values: Pick<SettingsValues, 'me' | 'onSaveProfile' | 'spaceName' | 'onRenameSpace' | 'spaces' | 'onRenameSpaceById' | 'onAddSpace' | 'onRemoveSpace' | 'onMoveSpace' | 'onPersonActive' | 'onSection' | 'onHelp' | 'onChangeSpaceFolder' | 'initialSpace' | 'addingAs' | 'initialAdding' | 'initialServer' | 'folder' | 'defaultFolder' | 'onChangeFolder' | 'onUseDefaultFolder' | 'sync' | 'syncService'>) {
  const { spaces, onMoveSpace, onRemoveSpace, initialSpace, addingAs, sync, syncService } = values;
  // The page open: a space by its id, null for the personal space, undefined for the list.
  const [page, setPage] = useState<string | null | undefined>(initialSpace);
  // Asked for from Agents, Add space is open.
  const [adding, setAdding] = useState(() => !!addingAs || !!values.initialAdding);
  // A server's page, by its address.
  const [serverPage, setServerPage] = useState<string | null>(values.initialServer ?? null);
  // Signing out of it asks about its spaces here.
  const [signingOut, setSigningOut] = useState(false);
  // A space the server's page opens at, its people shown: one just opened there for others.
  const [serverSpace, setServerSpace] = useState<string | null>(null);
  // A server's space being added from its page, chosen in the window already.
  const [addingFrom, setAddingFrom] = useState<{ server: string; space: string } | null>(null);
  const servers = useKnownServers();
  const [removing, setRemoving] = useState<SpaceView | null>(null);
  const [oneDrive, askOneDrive] = useOneDriveAsk();
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; id: string } | null>(null);
  // The account the page came back from Microsoft with is taken once.
  useEffect(() => {
    if (addingAs) syncService.donePicking();
  }, [addingAs, syncService]);
  // Back from Microsoft to sync the personal space: its page opens, the window on it at the folders.
  useEffect(() => {
    if (sync.picking) setPage(null);
  }, [sync.picking]);
  const personalName = values.spaceName ?? t('settings.personal');
  const add =
    adding &&
    <AddSpaceDialog
      sync={sync}
      service={syncService}
      account={addingAs ?? null}
      me={values.me}
      onDevice={values.spaces.map((space) => space.id)}
      preset={addingFrom}
      onSaveProfile={values.onSaveProfile}
      onAdd={values.onAddSpace}
      onDone={(id, outside) => {
        setAdding(false);
        setAddingFrom(null);
        if (id) {
          setServerPage(null);
          setPage(id);
        } else if (outside) {
          // Opened for others: its server's page, at its people, to invite them.
          setServerSpace(outside.space);
          setServerPage(outside.server);
        }
      }}
    />;
  if (page === null) {
    const { onChangeFolder } = values;
    return (
      <>
        <PersonalPage {...values} onChangeFolder={onChangeFolder && (() => onChangeFolder(askOneDrive))} onBack={() => setPage(undefined)} />
        {oneDrive}
      </>
    );
  }
  const onServer = serverPage ? servers.find((each) => each.url === serverPage) : undefined;
  if (onServer) {
    const here = spacesOn(spaces, onServer.url);
    const signOut = (removing: boolean) => {
      setSigningOut(false);
      setServerPage(null);
      void syncService.signOutOfServer(onServer.url, removing);
    };
    return (
      <>
        <ServerPage
          key={`${onServer.url} ${serverSpace ?? ''}`}
          server={onServer}
          mine={values.me?.email ?? ''}
          openAt={serverSpace}
          onDevice={values.spaces.map((space) => space.id)}
          onAdd={(space) => {
            setAddingFrom({ server: onServer.url, space });
            setAdding(true);
          }}
          onBack={() => {
            setServerPage(null);
            setServerSpace(null);
          }}
          {...(values.onSection && { onAgents: () => values.onSection!('agents') })}
          {...(values.onHelp && { onHelp: () => values.onHelp!('server-running', 'Updating', 'spaces') })}
          onSignOut={() => (here.length > 0 ? setSigningOut(true) : signOut(false))}
          onDeleted={() => {
            setServerPage(null);
            for (const space of here) onRemoveSpace(space.id, true);
            void syncService.signOutOfServer(onServer.url);
          }}
        />
        {signingOut && <SignOutDialog url={onServer.url} spaces={here} sync={sync} service={syncService} onSignOut={signOut} onClose={() => setSigningOut(false)} />}
        {add}
      </>
    );
  }
  const shown = page === undefined ? null : spaces.find((space) => space.id === page);
  if (shown) {
    return (
      <>
        <SpacePage
          space={shown}
          me={values.me}
          onPersonActive={(person, active) => values.onPersonActive(shown.id, person, active)}
          sync={sync}
          service={syncService}
          onRename={(name) => values.onRenameSpaceById(shown.id, name)}
          {...(values.onChangeSpaceFolder && { onChangeFolder: () => values.onChangeSpaceFolder!(shown.id, askOneDrive) })}
          onBack={() => setPage(undefined)}
          onRemove={() => setRemoving(shown)}
          removing={removing}
          onRemoved={() => setRemoving(null)}
          onRemoveSpace={onRemoveSpace}
        />
        {oneDrive}
      </>
    );
  }
  const spaceMenu = (event: MouseEvent, id: string) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, id });
  };
  const menuItems = (id: string): MenuItem[] => {
    const at = spaces.findIndex((space) => space.id === id);
    return [
      { label: t('side.spaceSettings'), icon: 'settings', run: () => setPage(id) },
      { label: t('side.moveUp'), apart: true, run: () => onMoveSpace(id, -1), ...(at === 0 && { disabled: t('side.first') }) },
      { label: t('side.moveDown'), run: () => onMoveSpace(id, 1), ...(at === spaces.length - 1 && { disabled: t('side.last') }) },
      { label: t('side.removeSpace'), apart: true, run: () => setRemoving(spaces[at] ?? null) },
    ];
  };
  return (
    <>
      <span className="st-label">{t('settings.personal')}</span>
      <div className="st-list">
        <button type="button" className="st-li" onClick={() => setPage(null)}>
          <Icon name="space" />
          <span className="nm">
            <b>{personalName}</b>
            <small>{personalPlace(sync.connection)}</small>
          </span>
          {sync.available && !sync.connection && <span className="r go">{t('personal.syncShort')}</span>}
        </button>
      </div>
      <span className="st-label">{t('settings.shared')}</span>
      <div className="st-list">
        {spaces.map((space) => (
          <div key={space.id} className={`st-li${menu?.id === space.id ? ' menu-on' : ''}`} onContextMenu={(event) => spaceMenu(event, space.id)}>
            <button type="button" className="st-li-main" onClick={() => setPage(space.id)}>
              <Icon name="space" />
              <span className="nm">
                <b>{space.name}</b>
                <small><SpaceWords space={space} me={values.me} /></small>
              </span>
            </button>
            <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => spaceMenu(event, space.id)}>
              ···
            </button>
          </div>
        ))}
        <button type="button" className="st-li add" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          <span className="nm">
            <b>{t('settings.addSpace')}</b>
          </span>
        </button>
      </div>
      {servers.length > 0 && (
        <>
          <span className="st-label">{t('server.servers')}</span>
          <div className="st-list">
            {servers.map((server) => (
              <button key={server.url} type="button" className="st-li" onClick={() => setServerPage(server.url)}>
                <ServerIcon />
                <span className="nm">
                  <b>{hostOf(server.url)}</b>
                  <small>
                    {server.email} · {t(ROLE_WORD[server.role])}
                    <ServerOut url={server.url} />
                  </small>
                </span>
                <span className="r">{t('server.spacesHere', { count: spaces.filter((space) => space.source?.provider === 'server' && space.source.place.url === server.url).length })}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {add}
      {menu && <ContextMenu at={menu.at} items={menuItems(menu.id)} onClose={() => setMenu(null)} />}
      {removing && <RemoveSpaceDialog space={removing} onRemove={(deleteFiles) => onRemoveSpace(removing.id, deleteFiles)} onClose={() => setRemoving(null)} />}
    </>
  );
}

/** Who is in a space, as its row in the list says it: just you, or how many people are active. */
function peopleWords(active: { id: string }[], me: { id: string } | null): string | null {
  if (active.length === 0) return null;
  if (active.length === 1 && active[0]!.id === me?.id) return t('settings.justYou');
  return t('count.people', { count: active.length });
}

/** A space's row in the list: where it lives, whose folder it is when someone shared it, and who is in it. */
export function SpaceWords({ space, me }: { space: SpaceView; me: Me | null }) {
  // Its server knows who is in it; its own file has only those who opened it.
  const { people: server } = useAccessPeople(serverPlaceOf(space));
  if (!space.source) return space.folder ?? t('settings.inBrowser');
  const owner = space.source.place.owner;
  const who = server ? peopleWords(server.members, { id: server.me }) : peopleWords(space.people.filter((person) => person.active && !isAgent(person)), me);
  const where = space.source.provider === 'server' ? sourcePlace(space.source) : providerName(space.source.provider);
  return [where, ...(owner ? [t('settings.ownersFolder', { owner })] : []), ...(who ? [who] : [])].join(' · ');
}

/**
 * The people of a space, after the Space view of design/mockups.html: you first, then the
 * others by name, those without one as Unnamed, the inactive last. Another active person's menu
 * makes them inactive; they are active again once they open the space.
 */
function People({ people, me, onActive }: { people: Person[]; me: Me | null; onActive: (person: string, active: boolean) => void }) {
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; id: string } | null>(null);
  const today = dayOf(new Date());
  const rank = (person: Person) => (person.id === me?.id ? 0 : !person.active ? 3 : person.name ? 1 : 2);
  const shown = people.filter((person) => !isAgent(person)).sort((a, b) => rank(a) - rank(b) || (a.name ?? '').localeCompare(b.name ?? ''));
  const open = (event: MouseEvent, id: string) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, id });
  };
  return (
    <>
      <span className="st-label">{t('settings.people')}</span>
      <p className="st-note">{t('settings.peopleAbout')}</p>
      <div className="st-list">
        {shown.map((person) => {
          const you = person.id === me?.id;
          const offered = !you && person.active;
          return (
            <div
              key={person.id}
              className={`st-li one${person.active ? '' : ' off'}${menu?.id === person.id ? ' menu-on' : ''}`}
              {...(offered && { onContextMenu: (event: MouseEvent) => open(event, person.id) })}
            >
              <span className="who" aria-hidden="true">
                <PictureOr id={person.id}>{person.name ? person.name.slice(0, 1).toUpperCase() : '?'}</PictureOr>
              </span>
              <span className="nm">
                <b>
                  {person.name ?? t('settings.unnamed')}
                  {you && <small>{t('settings.itsYou')}</small>}
                </b>
                <small>{person.email ?? t('settings.noEmail')}</small>
              </span>
              <span className="r">{person.active ? (person.seen ? dueLabel(dayOf(new Date(person.seen)), today) : '') : t('settings.inactive')}</span>
              {offered && (
                <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => open(event, person.id)}>
                  ···
                </button>
              )}
            </div>
          );
        })}
      </div>
      {menu && <ContextMenu at={menu.at} items={[{ label: t('settings.makeInactive'), run: () => onActive(menu.id, false) }]} onClose={() => setMenu(null)} />}
    </>
  );
}

/**
 * The agents of a space, under its people (design/mockups.html, Kim ne yaptı, ajanlar dahil):
 * everyone's agents that have changed something here, each with whose it is and when it last
 * did. One is made inactive from its menu; it is active again when it changes something.
 */
function SpaceAgents({ people, onActive }: { people: Person[]; onActive: (person: string, active: boolean) => void }) {
  const [menu, setMenu] = useState<{ at: { x: number; y: number }; id: string } | null>(null);
  const today = dayOf(new Date());
  const whose = (agent: Person) => ownerName(agent, people);
  const shown = people.filter(isAgent).sort((a, b) => Number(!a.active) - Number(!b.active) || (whose(a) ?? '').localeCompare(whose(b) ?? '') || (a.name ?? '').localeCompare(b.name ?? ''));
  const open = (event: MouseEvent, id: string) => {
    event.preventDefault();
    setMenu({ at: { x: event.clientX, y: event.clientY }, id });
  };
  return (
    <>
      <span className="st-label">{t('settings.spaceAgents')}</span>
      <p className="st-note">{t('settings.agentsAbout')}</p>
      <div className="st-list">
        {shown.map((agent) => {
          const owner = whose(agent);
          return (
            <div key={agent.id} className={`st-li one${agent.active ? '' : ' off'}${menu?.id === agent.id ? ' menu-on' : ''}`} {...(agent.active && { onContextMenu: (event: MouseEvent) => open(event, agent.id) })}>
              <span className="who bot" aria-hidden="true">
                {faceText(agent.agent?.client ?? agent.name)}
              </span>
              <span className="nm">
                <b>{agent.name ?? agent.agent?.client ?? t('agents.unnamedAgent')}</b>
                <small>{owner ? t('settings.agentOf', { name: owner }) : t('settings.someonesAgent')}</small>
              </span>
              <span className="r">{agent.active ? (agent.seen ? dueLabel(dayOf(new Date(agent.seen)), today) : '') : t('settings.inactive')}</span>
              {agent.active && (
                <button type="button" className="it-more" title={t('side.more')} aria-label={t('side.more')} onClick={(event) => open(event, agent.id)}>
                  ···
                </button>
              )}
            </div>
          );
        })}
      </div>
      {menu && <ContextMenu at={menu.at} items={[{ label: t('settings.makeInactive'), run: () => onActive(menu.id, false) }]} onClose={() => setMenu(null)} />}
    </>
  );
}


/** What deleting a space takes away, where it lives: everything on a server, the folder to the recycle bin in OneDrive. */
export const deleteWords = (space: Pick<SpaceView, 'source'>, phone: boolean) =>
  space.source?.provider === 'server' ? (phone ? 'phone.deleteOnServer' : 'settings.deleteOnServer') : phone ? 'phone.deleteOnOneDrive' : 'settings.deleteOnOneDrive';

/**
 * The question before a space is deleted for everyone (design/spaces.md 10): what goes, then its
 * name typed in; Delete space works once it is the space's name, letter for letter. Why it could
 * not be deleted is said here, and the window stays.
 */
export function DeleteSpaceDialog({ space, onDelete, onClose }: { space: Pick<SpaceView, 'name' | 'source'>; onDelete: () => Promise<void>; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const title = t('settings.deleteTitle', { name: space.name });
  const ready = !busy && typed.trim() === space.name.trim();
  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setFailed('');
    try {
      await onDelete();
      onClose();
    } catch (error) {
      setFailed(t('settings.notDeleted', { name: space.name, error: error instanceof Error ? error.message : String(error) }));
      setBusy(false);
    }
  };
  // The name in bold where the sentence has it.
  const [before, after] = t('settings.deleteType', { name: '\u0001' }).split('\u0001');
  return (
    <Dialog label={title} className="space-delete" onClose={onClose}>
      <h2>{title}</h2>
      <p className="confirm">{t(deleteWords(space, false))}</p>
      <label className="type">
        <span>
          {before}
          <b>{space.name}</b>
          {after}
        </span>
        <input
          autoFocus
          value={typed}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            void run();
          }}
        />
      </label>
      {failed && (
        <p className="gone" role="alert">
          <Icon name="warn" />
          <span>{failed}</span>
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="danger" disabled={!ready} onClick={() => void run()}>
          {t('settings.deleteAction')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * The question before a space leaves this device: it stays in its cloud and on the other
 * devices; ticked, its copy here is deleted too, which cannot be undone, and Remove turns red.
 */
/**
 * Remove from this device; with `leave`, Leave space: out of it on its server first, which may say
 * no (its last manager), then off this device the same way.
 */
export function RemoveSpaceDialog({ space, leave, onRemove, onClose }: {
  space: Pick<SpaceView, 'name' | 'source'>;
  leave?: () => Promise<void>;
  onRemove: (deleteFiles: boolean) => void;
  onClose: () => void;
}) {
  const [deleteFiles, setDeleteFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = t(leave ? 'settings.leaveTitle' : 'settings.removeTitle', { name: space.name });
  const remove = async () => {
    if (leave) {
      setBusy(true);
      setError(null);
      try {
        await leave();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure));
        setBusy(false);
        return;
      }
    }
    onClose();
    onRemove(deleteFiles);
  };
  return (
    <Dialog label={title} className="space-remove" onClose={onClose}>
      <h2>{title}</h2>
      <p className="confirm">{leave ? t('settings.leaveMessage', { name: space.name }) : t('settings.removeMessage', { name: space.name, place: sourcePlace(space.source) })}</p>
      <label className="check">
        <input type="checkbox" checked={deleteFiles} onChange={(event) => setDeleteFiles(event.target.checked)} />
        <span>{t('settings.removeFiles')}</span>
      </label>
      {deleteFiles && (
        <p className="gone" role="alert">
          <Icon name="warn" />
          {t('settings.removeGone')}
        </p>
      )}
      {error && (
        <p className="gone" role="alert">
          <Icon name="warn" />
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className={deleteFiles || leave ? 'danger' : 'primary'} disabled={busy} onClick={() => void remove()}>
          {t(leave ? 'settings.leaveAction' : 'settings.removeAction')}
        </button>
      </div>
    </Dialog>
  );
}

/** Desktop: the question about a folder chosen in OneDrive, whose app would sync it a second time. Enter chooses another. */
function OneDriveFolderDialog({ onAnswer }: { onAnswer: (answer: OneDriveAnswer) => void }) {
  const title = t('settings.inOneDrive');
  const onKey = (event: KeyboardEvent) => {
    // Enter on Use it anyway is that button's own click.
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    onAnswer('another');
  };
  return (
    <Dialog label={title} onClose={() => onAnswer(null)} onKeyDown={onKey}>
      <h2>{title}</h2>
      <p className="confirm">{t('settings.inOneDriveText')}</p>
      <div className="dialog-actions">
        <button type="button" onClick={() => onAnswer('use')}>
          {t('settings.useAnyway')}
        </button>
        <button type="button" className="primary" onClick={() => onAnswer('another')}>
          {t('settings.chooseAnother')}
        </button>
      </div>
    </Dialog>
  );
}

/** The question about a folder in OneDrive, drawn where the settings are, and the ask that opens it and waits for its answer. */
function useOneDriveAsk(): [ReactNode, AskOneDrive] {
  const [answering, setAnswering] = useState<((answer: OneDriveAnswer) => void) | null>(null);
  const ask: AskOneDrive = () => new Promise((resolve) => setAnswering(() => resolve));
  const window = answering && (
    <OneDriveFolderDialog
      onAnswer={(answer) => {
        setAnswering(null);
        answering(answer);
      }}
    />
  );
  return [window, ask];
}

/**
 * The steps of Sync Personal and Add space, one question at a time (design/spaces.md 2.4): the
 * place, OneDrive or a Scrawl server; the server, of those this device is signed in to; and the
 * last, what goes there. Signing in, the folders and Connect a server… come between by themselves.
 */
export type PlaceStage = 'place' | 'servers' | 'last';

/** What the first two steps show and do, in the windows and in a phone's sheets. */
export interface PlaceSteps {
  stage: PlaceStage;
  /** Undefined while it is being asked whether a key is kept. */
  account: Connection['account'] | null | undefined;
  signing: { cancel(): void } | null;
  /** A sign-in that did not go through: one's own app registration is offered. */
  tried: boolean;
  busy: boolean;
  servers: KnownServer[];
  /** OneDrive: signed in to first when it is not, then its folders. */
  pickOneDrive(): Promise<void>;
  /** A server: those signed in to, or, with none, straight to connecting to one. */
  pickServers(): void;
  pickServer(url: string): void;
  setConnecting(on: boolean): void;
  /** OneDrive, chosen before the window opened, is being opened. */
  opening?: boolean;
}

/**
 * What adding a space goes through, in the window on a computer and in the sheet on a phone, a
 * step at a time: where it lives, OneDrive or a Scrawl server. In OneDrive: signing in when there
 * is no account; the folder there, chosen in the drive's window. A folder that is a space already
 * keeps its id and gives its name; one that is the personal space's, another space's, or inside
 * one, is refused with a word why. The others there see you by Profile's name and email, so with
 * either empty both are asked, and adding saves them to Profile. On a server: a new space there,
 * which only its owner and admins open, or one of its spaces the person was invited to and that is
 * not on this device yet; the account there says who you are. Last its name, and adding it.
 */
export function useAddSpace({ service, account: given, me, onSaveProfile, onAdd, onDone, onDevice, preset }: {
  service: SyncService;
  /** Signed in already, the page back from Microsoft: the account to choose the folder in. */
  account: Connection['account'] | null;
  /** Who the user is: Profile's name and email, asked for when one is empty. */
  me: Me | null;
  onSaveProfile: SettingsValues['onSaveProfile'];
  onAdd: SettingsValues['onAddSpace'];
  /** The space added, or null; `outside` for one opened on a server without the account in it. */
  onDone: (id: string | null, outside?: { server: string; space: string }) => void;
  /** The ids of the spaces on this device, which a server's list leaves out. */
  onDevice: string[];
  /** A space of a server to add, chosen already: from the server's page. */
  preset?: { server: string; space: string } | null;
}) {
  const [name, setName] = useState('');
  // A new space on a server with the one opening it in it, or for others only: Add me to it.
  const [join, setJoin] = useState(true);
  // Your name and email for the others of a space in OneDrive, what Profile has to start with.
  const [you, setYou] = useState({ name: me?.name ?? '', email: me?.email ?? '' });
  // Asked once in a window, they stay until it closes, also once adding saved them to Profile.
  const missing = !me?.name || !me?.email;
  const [asked, setAsked] = useState(missing);
  useEffect(() => {
    if (missing) setAsked(true);
  }, [missing]);
  // Profile filled meanwhile, from a server's account: what it has goes where nothing is typed.
  useEffect(() => setYou((now) => ({ name: now.name || me?.name || '', email: now.email || me?.email || '' })), [me?.name, me?.email]);
  // Undefined while it is being asked whether a key is kept.
  const [account, setAccount] = useState<Connection['account'] | null | undefined>(given ?? undefined);
  // A folder that is a space already has its id and its name; one that is not is named here.
  const [folder, setFolder] = useState<{ folder: Connection['folder']; id?: string; name?: string } | null>(null);
  // Back from signing in for it, the folder window opens at once.
  const [picking, setPicking] = useState(!!given);
  const [signing, setSigning] = useState<{ cancel(): void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Where it lives: OneDrive, or a server by its address.
  const [servers, setServers] = useState<KnownServer[]>(() => knownServers());
  const [where, setWhere] = useState(preset?.server ?? 'onedrive');
  const [stage, setStage] = useState<PlaceStage>(preset ? 'last' : 'place');
  const [tried, setTried] = useState(false);
  const server = servers.find((each) => each.url === where) ?? null;
  // The server's spaces not on this device, null while it is asked; and the one chosen, `new` for a new one.
  const [serverSpaces, setServerSpaces] = useState<ServerSpace[] | null>(null);
  const [choice, setChoice] = useState('new');
  const [serverSignedOut, setServerSignedOut] = useState<SignInWhy | null>(null);
  const [connecting, setConnecting] = useState(false);
  const onDeviceKey = onDevice.join(' ');

  useEffect(() => {
    if (!server) return;
    let live = true;
    setServerSpaces(null);
    setServerSignedOut(null);
    setError(null);
    const account = serverAccount(server.url);
    Promise.all([account.spaces(), account.me()]).then(
      ([spaces, me]) => {
        if (!live) return;
        const here = new Set(onDeviceKey.split(' '));
        // The account's personal space there is not a shared space to add.
        const offered = spaces.filter((each) => !here.has(each.id) && !each.personal);
        setServerSpaces(offered);
        setServers((now) => now.map((each) => (each.url === server.url ? { ...each, role: me.role } : each)));
        noteRole(server.url, me.role);
        const asked = preset?.server === server.url ? offered.find((each) => each.id === preset.space) : undefined;
        setChoice(asked ? asked.id : me.role === 'member' ? (offered[0]?.id ?? '') : 'new');
      },
      (failure: unknown) => {
        if (!live) return;
        setServerSpaces([]);
        if (failure instanceof RemoteSignedOut) setServerSignedOut(signInWhy(failure, server.url));
        else setError(serverFailure(failure, hostOf(server.url)));
      },
    );
    return () => {
      live = false;
    };
  }, [server?.url, onDeviceKey]);

  /**
   * Connected to a server, or signed in to it again: it is listed, and chosen, and the spaces the
   * person is in there come to this device. Joined a space with an invite: its page opens. A new
   * password set with a link: there is nothing to add, and Add space closes.
   */
  const connected = (signedIn: KnownServer, after?: { joined: ServerSpace } | { reset: true }) => {
    service.signedInToServer(signedIn, after && 'joined' in after ? after.joined.id : undefined);
    setServers(knownServers());
    setConnecting(false);
    setWhere(signedIn.url);
    setStage('last');
    setServerSignedOut(null);
    if (after && 'reset' in after) {
      onDone(null);
      return;
    }
    const joined = after?.joined;
    setBusy(true);
    service
      .bringSpaces(signedIn, joined?.id)
      .then(
        () => joined && onDone(joined.id),
        (failure: unknown) => setError(serverFailure(failure, hostOf(signedIn.url))),
      )
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    if (given) return;
    let live = true;
    void service.signedInAs().then((who) => live && setAccount(who));
    return () => {
      live = false;
    };
  }, [given, service]);
  useEffect(() => () => signing?.cancel(), [signing]);

  const connect = async () => {
    const cloud = service.cloud();
    setError(null);
    if (cloud.redirects) {
      // The page goes to Microsoft and comes back with this window open again.
      await service.leaveToSignIn('space');
      return;
    }
    setTried(false);
    const attempt = cloud.signIn('space');
    setSigning(attempt);
    try {
      await attempt.done;
      setAccount(await service.account());
      setPicking(true);
    } catch (failure) {
      setTried(true);
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError(t('sync.signInFailed', { error: failure instanceof Error ? failure.message : String(failure) }));
    } finally {
      setSigning(null);
    }
  };

  const pickOneDrive = async () => {
    setError(null);
    setWhere('onedrive');
    const who = account ?? (await service.signedInAs());
    setAccount(who);
    if (who) setPicking(true);
    else await connect();
  };
  const pickServers = () => {
    setError(null);
    if (servers.length > 0) setStage('servers');
    else setConnecting(true);
  };
  const pickServer = (url: string) => {
    setWhere(url);
    setStage('last');
  };
  /** The step before: what was chosen after it is chosen anew. */
  const back = () => {
    setError(null);
    setStage(stage === 'last' && server ? 'servers' : 'place');
    setWhere('onedrive');
    setFolder(null);
    setName('');
  };

  const choose = async (chosen: Connection['folder']) => {
    setPicking(false);
    setError(null);
    const refused = service.refusal(chosen);
    if (refused) {
      setError(refused);
      return;
    }
    setBusy(true);
    try {
      // A folder that is a space already says what it is called; its id goes with it. One that is
      // not is named here, its folder's name to start with.
      const info = await service.spaceAt(chosen);
      const nameOf = (path: string) => path.split('/').filter(Boolean).pop();
      const folderName = nameOf(chosen.path);
      if (info.id) setFolder({ folder: chosen, id: info.id, name: info.name ?? folderName ?? t('settings.unnamed') });
      else {
        setFolder({ folder: chosen });
        // A name typed stays; one taken from the folder chosen before goes with it.
        if (folderName && (!name.trim() || name === nameOf(folder?.folder.path ?? ''))) setName(folderName);
      }
      setStage('last');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const addOnServer = async (on: KnownServer) => {
    const chosen = choice === 'new' ? null : serverSpaces?.find((each) => each.id === choice);
    if (!chosen && !name.trim()) {
      setError(t('error.spaceName'));
      return;
    }
    setBusy(true);
    setError(null);
    const source = (id: string): SpaceSource => ({ provider: 'server', account: on.email, place: { url: on.url, space: id } });
    try {
      if (chosen) onDone(await onAdd(chosen.name || t('settings.unnamed'), source(chosen.id), chosen.id, true));
      else {
        const id = newSpaceId();
        await serverAccount(on.url).openSpace(id, name.trim(), false, join);
        if (join) onDone(await onAdd(name, source(id), id));
        else onDone(null, { server: on.url, space: id });
      }
    } catch (failure) {
      if (failure instanceof RemoteSignedOut) setServerSignedOut(signInWhy(failure, on.url));
      else setError(serverFailure(failure, hostOf(on.url)));
      setBusy(false);
    }
  };

  const add = async () => {
    if (server) return addOnServer(server);
    if (busy || !account || !folder) return;
    if (!folder.id && !name.trim()) {
      setError(t('error.spaceName'));
      return;
    }
    setBusy(true);
    setError(null);
    // Profile first, so that the space's people have you as typed as soon as it opens.
    if (asking && (you.name.trim() !== (me?.name ?? '') || you.email.trim() !== (me?.email ?? ''))) onSaveProfile(you.name, you.email);
    try {
      const { id: item, path, drive, owner } = folder.folder;
      const source: SpaceSource = { provider: 'onedrive', account: account.email || account.name, place: { item, path, ...(drive && { drive }), ...(owner && { owner }) } };
      onDone(await (folder.id ? onAdd(folder.name!, source, folder.id, true) : onAdd(name, source)));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t('error.create'));
      setBusy(false);
    }
  };

  const chosenSpace = choice === 'new' ? null : (serverSpaces?.find((each) => each.id === choice) ?? null);
  // In OneDrive, once it is connected, with a name or an email missing from Profile.
  const asking = !server && !!account && !signing && asked;
  // A name is asked only for a new space: a space that is there already comes with its own,
  // which only its Rename changes.
  const naming = server ? !chosenSpace && choice === 'new' && server.role !== 'member' && serverSpaces !== null : !!folder && !folder.id;
  // What the space is called, for Add and the note on your name.
  const spaceName = server ? (chosenSpace ? chosenSpace.name || t('settings.unnamed') : name.trim()) : folder?.id ? folder.name! : name.trim();
  const ready = server
    ? !busy && !serverSignedOut && (chosenSpace ? true : naming && !!name.trim())
    : !!account && !!folder && !busy && (!naming || !!name.trim());
  return {
    name,
    setName,
    join,
    setJoin,
    naming,
    spaceName,
    account,
    folder,
    picking,
    setPicking,
    signing,
    error,
    setError,
    busy,
    ready,
    connect,
    choose,
    add,
    stage,
    back,
    tried,
    pickOneDrive,
    pickServers,
    pickServer,
    servers,
    server,
    serverSpaces,
    choice,
    setChoice,
    chosenSpace,
    serverSignedOut,
    connecting,
    setConnecting,
    connected,
    asking,
    you,
    setYou,
  };
}

/** Keeps the keys in a window whose step changed: what was pressed is gone, and Escape would go to the settings behind. */
function useStepFocus(...steps: unknown[]) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current && !box.current.contains(document.activeElement)) box.current.focus();
  }, steps);
  return box;
}

/** The first two steps in a window: the place, then, for a server, which. `now` is where the space is kept already. */
function PlaceRows({ steps, oneDriveAbout, serverAbout, now, signInError = null }: {
  steps: PlaceSteps;
  oneDriveAbout: string;
  serverAbout: string;
  now?: PersonalPlace;
  /** A sign-in that failed as the page came back from Microsoft. */
  signInError?: string | null;
}) {
  const [ownApp, setOwnApp] = useState(false);
  const row = (key: string, icon: ReactNode, name: string, detail: string, current: boolean, run: () => void) => (
    <button key={key} type="button" className="row step" onClick={run}>
      {icon}
      <span className="name">{name}</span>
      {current && <em className="now">{t('personal.now')}</em>}
      <small>{detail}</small>
      <Icon name="chevron" />
    </button>
  );
  if (steps.signing) {
    return (
      <>
        <div className="connect">
          <CloudIcon />
          <span>{t('sync.waitingForBrowser')}</span>
        </div>
        <p className="note">{t('sync.access')}</p>
      </>
    );
  }
  if (steps.busy || steps.opening) return <p className="note">{t('sync.loading')}</p>;
  if (steps.stage === 'servers') {
    return (
      <>
        <span className="label">{t('space.whichServer')}</span>
        <div className="list">
          {steps.servers.map((each) => row(each.url, <ServerIcon />, hostOf(each.url), each.email, now === each.url, () => steps.pickServer(each.url)))}
          <button type="button" className="row srv-new" onClick={() => steps.setConnecting(true)}>
            <Icon name="plus" />
            <span className="name">{t('server.connect')}</span>
          </button>
        </div>
      </>
    );
  }
  return (
    <>
      <span className="label">{t('space.whereKept')}</span>
      <div className="list">
        {row('onedrive', <CloudIcon />, t('sync.oneDrive'), steps.account ? steps.account.email || steps.account.name : oneDriveAbout, now === 'onedrive', () => void steps.pickOneDrive())}
        {row('server', <ServerIcon />, t('server.name'), serverAbout, !!now && now !== 'none' && now !== 'onedrive', steps.pickServers)}
      </div>
      {(steps.tried || signInError) &&
        (ownApp ? (
          <OwnApp onDone={() => setOwnApp(false)} />
        ) : (
          <button type="button" className="st-link" onClick={() => setOwnApp(true)}>
            {t('sync.ownApp')}
          </button>
        ))}
    </>
  );
}

function AddSpaceDialog({ sync, service, account: given, me, onDevice, preset, onSaveProfile, onAdd, onDone }: {
  sync: SyncSnapshot;
  service: SyncService;
  /** Who the user is: asked for here when Profile lacks it, and for setting up a server or signing in to one. */
  me: Me | null;
  onDevice: string[];
  /** Signed in already, the page back from Microsoft: the account to choose the folder in. */
  account: Connection['account'] | null;
  onSaveProfile: SettingsValues['onSaveProfile'];
  onAdd: SettingsValues['onAddSpace'];
  onDone: (id: string | null, outside?: { server: string; space: string }) => void;
  /** A space of a server to add, chosen already: from the server's page. */
  preset?: { server: string; space: string } | null;
}) {
  const added = useAddSpace({ service, account: given, me, onSaveProfile, onAdd, onDone, onDevice, preset });
  const { name, setName, join, setJoin, naming, spaceName, account, folder, picking, setPicking, signing, error, setError, busy, ready, connect, choose, add } = added;
  const { stage, back, server, serverSpaces, choice, setChoice, serverSignedOut, connecting, setConnecting, connected, asking, you, setYou } = added;
  const box = useStepFocus(stage, connecting, picking, signing, busy);
  // The name of a new space, under what it is made in: the server's New space, or a folder that is not a space yet.
  const nameField = naming && (
    <>
      <label className="label" htmlFor="space-add-name">
        {t('settings.name')}
      </label>
      <input
        id="space-add-name"
        className="field"
        value={name}
        autoFocus
        autoComplete="off"
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          void add();
        }}
      />
      {server && (
        <>
          <label className="check">
            <input type="checkbox" checked={join} onChange={(event) => setJoin(event.target.checked)} />
            <span>{t('space.addMe')}</span>
          </label>
          {!join && <p className="note">{t('space.addMeOff')}</p>}
        </>
      )}
    </>
  );
  const addOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    void add();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || picking) return;
    // The settings behind close on Escape too; this window takes it first. Connecting, it goes back a step.
    event.preventDefault();
    event.stopPropagation();
    if (connecting) setConnecting(false);
    else onDone(null);
  };

  return (
    <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && onDone(null)}>
      <div ref={box} className="fp space-add" role="dialog" aria-modal="true" aria-label={t('space.addTitle')} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3>
          {t('space.addTitle')}
          <small>{t('space.sharedWithOthers')}</small>
        </h3>
        {connecting ? (
          <ConnectStep
            me={me}
            device={sync.device.name}
            again={serverSignedOut && server ? { url: server.url, email: server.email, why: serverSignedOut } : undefined}
            onDone={connected}
            onBack={() => setConnecting(false)}
          />
        ) : (
          <>
            {stage !== 'last' ? (
              <PlaceRows steps={added} oneDriveAbout={t('space.oneDriveAbout')} serverAbout={t('space.serverAbout')} signInError={sync.signInError} />
            ) : server ? (
              <>
                <span className="label">{t('space.space')}</span>
                {serverSignedOut ? (
                  <div className="connect">
                    <ServerIcon />
                    <span>{signInWords(serverSignedOut, hostOf(server.url))}</span>
                    <button type="button" className="st-btn go" onClick={() => setConnecting(true)}>
                      {t('server.signIn')}
                    </button>
                  </div>
                ) : serverSpaces === null ? (
                  <p className="note">{t('server.looking')}</p>
                ) : (
                  <>
                    {(server.role !== 'member' || serverSpaces.length > 0) && <div className="list" role="radiogroup" aria-label={t('space.space')}>
                      {server.role !== 'member' && (
                        <button type="button" role="radio" aria-checked={choice === 'new'} className={choice === 'new' ? 'row on' : 'row'} onClick={() => setChoice('new')}>
                          <Icon name="plus" />
                          <span className="name">{name.trim() ? t('space.newSpace', { name: name.trim() }) : t('space.newSpaceUnnamed')}</span>
                        </button>
                      )}
                      {serverSpaces.map((each) => (
                        <button key={each.id} type="button" role="radio" aria-checked={choice === each.id} className={choice === each.id ? 'row on' : 'row'} onClick={() => setChoice(each.id)}>
                          <Icon name="space" />
                          <span className="name">{each.name || t('settings.unnamed')}</span>
                          <small>
                            {t('count.people', { count: each.people })} · {t('space.notHere')}
                          </small>
                        </button>
                      ))}
                    </div>}
                    <p className="note">{server.role === 'member' ? t('space.onlyAdmins') : t('space.serverNote')}</p>
                    {nameField}
                  </>
                )}
              </>
            ) : (
              <>
                <span className="label">{t('settings.folder')}</span>
                <div className="pick">
                  <span className={folder ? 'path' : 'path none'}>
                    {folder ? (
                      <>
                        <CloudIcon />
                        {placeWords(folder.folder.path, folder.folder.drive)}
                        {account && <small>{account.email || account.name}</small>}
                      </>
                    ) : (
                      t('space.noFolder')
                    )}
                  </span>
                  <button type="button" className="st-btn" disabled={!account || busy} onClick={() => setPicking(true)}>
                    {t('space.chooseFolder')}
                  </button>
                </div>
                {nameField}
          </>
        )}
        {asking && stage === 'last' && (
          <div className="you">
            <div>
              <label className="label" htmlFor="space-add-you-name">
                {t('space.yourName')}
              </label>
              <input id="space-add-you-name" className="field" value={you.name} autoComplete="name" onChange={(event) => setYou({ ...you, name: event.target.value })} onKeyDown={addOnEnter} />
            </div>
            <div>
              <label className="label" htmlFor="space-add-you-email">
                {t('space.yourEmail')}
              </label>
              <input
                id="space-add-you-email"
                className="field"
                type="email"
                value={you.email}
                autoComplete="email"
                placeholder={t('settings.emailHint')}
                onChange={(event) => setYou({ ...you, email: event.target.value })}
                onKeyDown={addOnEnter}
              />
            </div>
            <p className="note">{spaceName ? t('space.youNote', { space: spaceName }) : t('space.youNoteUnnamed')}</p>
          </div>
        )}
        {error && (
          <p className="note err" role="alert">
            {error}
          </p>
        )}
        <div className="foot">
          <button type="button" className="st-btn" onClick={() => (signing ? signing.cancel() : stage === 'place' || preset ? onDone(null) : back())}>
            {t(stage === 'place' || preset ? 'dialog.cancel' : 'server.back')}
          </button>
          {stage === 'last' && (
            <button type="button" className="st-btn go" disabled={!ready} onClick={() => void add()}>
              {spaceName ? t(naming && server && !join ? 'space.open' : 'space.add', { name: spaceName }) : t('settings.add')}
            </button>
          )}
        </div>
          </>
        )}
      </div>
      {picking && account && (
        <FolderPicker
          account={account}
          service={service}
          suggested={name}
          withShared
          startShared={sync.addingShared}
          onUse={(chosen) => void choose(chosen)}
          onCancel={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/**
 * A space's name at the top of its page, with Rename beside it where this person renames it:
 * the name turns into a field, with Save and Cancel. What the server says when it refuses shows
 * under it, the field still open.
 */
function SpaceTop({ name, sub, canRename, onRename }: { name: string; sub: string; canRename: boolean; onRename: (name: string) => void | Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => {
    setDraft(null);
    setError(null);
  };
  const save = async () => {
    const named = draft?.trim() ?? '';
    if (!named || named === name) return close();
    setBusy(true);
    try {
      await onRename(named);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };
  if (draft === null) {
    return (
      <div className="top">
        <Icon name="space" />
        <b>{name}</b>
        {canRename && (
          <button type="button" className="st-rename" onClick={() => setDraft(name)}>
            <Icon name="pen" />
            {t('menu.rename')}
          </button>
        )}
        <small>{sub}</small>
      </div>
    );
  }
  return (
    <>
      <form
        className="top naming"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <Icon name="space" />
        <input
          autoFocus
          value={draft}
          autoComplete="off"
          aria-label={t('settings.name')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
          }}
        />
        <button type="submit" className="primary" disabled={busy || !draft.trim()}>
          {t('settings.save')}
        </button>
        <button type="button" onClick={close}>
          {t('dialog.cancel')}
        </button>
      </form>
      {error && (
        <p className="st-note error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

const BackRow = ({ onBack }: { onBack: () => void }) => (
  <button type="button" className="st-back" onClick={onBack}>
    <Icon name="chevron" />
    <span>{t('settings.backToSpaces')}</span>
  </button>
);

/** The personal space: its name, what it syncs with or the places it can sync with, and its folder on this device. */
function PersonalPage({
  spaceName,
  onRenameSpace,
  folder,
  defaultFolder,
  onChangeFolder,
  onUseDefaultFolder,
  sync,
  syncService,
  onBack,
  me,
}: Pick<SettingsValues, 'spaceName' | 'onRenameSpace' | 'folder' | 'defaultFolder' | 'onUseDefaultFolder' | 'sync' | 'syncService' | 'me'> & { onChangeFolder?: () => void; onBack?: () => void }) {
  const name = spaceName ?? t('settings.personal');
  // Where it syncs is chosen in one window; back from Microsoft with an account, it opens at OneDrive's folders.
  const [placing, setPlacing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [first, setFirst] = useState<FirstPlace | null>(null);
  const [signedIn, setSignedIn] = useState<Connection['account'] | null>(null);
  // Move this device too: where the space went on another device.
  const [following, setFollowing] = useState<MovedMark | null>(null);
  useEffect(() => {
    if (!sync.picking) return;
    setSignedIn(sync.picking);
    setPlacing(true);
    syncService.donePicking();
  }, [sync.picking, syncService]);
  return (
    <>
      {onBack && <BackRow onBack={onBack} />}
      <div className="st-space">
        <SpaceTop name={name} sub={t('settings.onlyYou')} canRename onRename={onRenameSpace} />
      </div>
      {sync.available && (
        <SyncRow
          sync={sync}
          service={syncService}
          onFirst={(place) => {
            setFirst(place);
            setPlacing(true);
          }}
          onPlace={() => setPlacing(true)}
          onStop={() => {
            setStopping(true);
            setPlacing(true);
          }}
          onFollow={() => {
            setFollowing(sync.moved);
            setPlacing(true);
          }}
        />
      )}
      <span className="st-label">{t(isDesktop ? 'notify.thisComputer' : 'notify.thisDevice')}</span>
      <div className="st-space">
        <div className="st-row">
          <span className="fl">{t('settings.folder')}</span>
          {folder ? (
            <span className="path" title={folder}>
              {folder}
            </span>
          ) : (
            <span className="path plain">{t('settings.inBrowser')}</span>
          )}
          {onChangeFolder ? (
            <span className="btns">
              <button type="button" onClick={onChangeFolder}>
                {t('settings.change')}
              </button>
              {onUseDefaultFolder && defaultFolder && folder !== defaultFolder && (
                <button type="button" onClick={onUseDefaultFolder}>
                  {t('settings.useDefault')}
                </button>
              )}
            </span>
          ) : (
            <span />
          )}
        </div>
      </div>
      {placing && (
        <SyncPersonalDialog
          sync={sync}
          service={syncService}
          me={me}
          name={name}
          account={signedIn}
          follow={following}
          stop={stopping}
          first={first}
          onDone={() => {
            setPlacing(false);
            setStopping(false);
            setFirst(null);
            setSignedIn(null);
            setFollowing(null);
          }}
        />
      )}
    </>
  );
}

/** Where the personal space syncs: nowhere, OneDrive, or a server by its address. */
export type PersonalPlace = 'none' | 'onedrive' | (string & {});

/** A place chosen on the personal space's page, before its window opens. */
export type FirstPlace = 'onedrive' | 'server';

/**
 * What Sync Personal goes through, in the window on a computer and in the sheet on a phone
 * (design/spaces.md 2.4), a step at a time: the place, OneDrive or a server, the one it syncs with
 * now marked. In OneDrive, signed in to first when it is not, then its folder, which is all it
 * takes when it syncs nowhere yet. On a server, the account's personal space there, or a new one,
 * named as the personal space is, with a word when the server is someone else's. From one place to
 * another it moves the space, leaving a mark in the old place and, asked in the last step, deleting
 * the copy there. `stop` is only that last step, taking this device out. `follow`, the mark of a
 * move made on another device, opens it at the place that move went to, for this device to follow.
 */
export function useSyncPersonal({ sync, service, name, account: given, follow, stop = false, first = null, onDone }: {
  sync: SyncSnapshot;
  service: SyncService;
  /** What the personal space is called, which a new space on a server takes. */
  name: string;
  /** Back from signing in in the browser: the account whose folders are chosen from. */
  account: Connection['account'] | null;
  /** Move this device too: where the space went on another device. */
  follow?: MovedMark | null;
  /** Stop syncing on this device, instead of choosing a place. */
  stop?: boolean;
  /** The place chosen already, on the personal space's page: it opens past the first step. */
  first?: FirstPlace | null;
  onDone: () => void;
}) {
  const current = sync.connection;
  const now: PersonalPlace = current ? (current.server ?? 'onedrive') : 'none';
  // The place was chosen on the page: going back from what comes after it is going back there.
  const direct = now === 'none' && (!!first || !!given);
  const followTo = follow?.to;
  const followUrl = followTo?.provider === 'server' ? followTo.place.url : undefined;
  const [servers, setServers] = useState<KnownServer[]>(() => knownServers());
  const [where, setWhere] = useState<PersonalPlace>(given ? 'onedrive' : followTo ? (followUrl ?? 'onedrive') : 'none');
  const [stage, setStage] = useState<PlaceStage>(stop || followTo ? 'last' : first === 'server' && servers.length > 0 ? 'servers' : 'place');
  const [tried, setTried] = useState(false);
  // OneDrive chosen on the page is being opened: its sign-in or its folders come next, not the places.
  const [opening, setOpening] = useState(first === 'onedrive');
  // Undefined while it is being asked whether a key is kept.
  const [account, setAccount] = useState<Connection['account'] | null | undefined>(given ?? undefined);
  const [folder, setFolder] = useState<Connection['folder'] | null>(() =>
    followTo?.provider === 'onedrive' && followTo.place.item ? { id: followTo.place.item, path: followTo.place.path ?? '', ...(followTo.place.drive && { drive: followTo.place.drive }) } : null,
  );
  const [picking, setPicking] = useState(!!given);
  const [signing, setSigning] = useState<{ cancel(): void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const server = servers.find((each) => each.url === where) ?? null;
  // On a server: the account's personal space there, null when it has none yet; undefined while it is asked.
  const [there, setThere] = useState<ServerSpace | null | undefined>(undefined);
  // Whether the server keeps personal spaces: one from before them would open a shared space instead.
  const [keeps, setKeeps] = useState(true);
  const [serverSignedOut, setServerSignedOut] = useState<SignInWhy | null>(null);
  // Following to a server this device is not signed in to: connecting to it comes first.
  const [connecting, setConnecting] = useState((!!followUrl && !servers.some((each) => each.url === followUrl)) || (first === 'server' && servers.length === 0));
  // Asked when it moves: the copy in the place it leaves goes too.
  const [deleteLeft, setDeleteLeft] = useState(false);
  // Where a move is before it goes: the old place synced once more, its large files brought.
  const [step, setStep] = useState<MoveStep | null>(null);

  useEffect(() => {
    if (given) return;
    let live = true;
    void service.signedInAs().then((who) => live && setAccount(who));
    return () => {
      live = false;
    };
  }, [given, service]);
  useEffect(() => () => signing?.cancel(), [signing]);

  useEffect(() => {
    if (!server) return;
    let live = true;
    setThere(undefined);
    setServerSignedOut(null);
    setError(null);
    const asked = serverAccount(server.url);
    Promise.all([asked.spaces(), asked.me(), asked.status()]).then(
      ([spaces, me, status]) => {
        if (!live) return;
        setKeeps(status.personal === true);
        setThere(spaces.find((each) => each.personal) ?? null);
        setServers((list) => list.map((each) => (each.url === server.url ? { ...each, role: me.role } : each)));
        noteRole(server.url, me.role);
      },
      (failure: unknown) => {
        if (!live) return;
        setThere(null);
        if (failure instanceof RemoteSignedOut) setServerSignedOut(signInWhy(failure, server.url));
        else setError(serverFailure(failure, hostOf(server.url)));
      },
    );
    return () => {
      live = false;
    };
  }, [server?.url]);

  /** Connected to a server, or signed in to it again: it is listed, and chosen. */
  const connected = (signedIn: KnownServer) => {
    service.signedInToServer(signedIn);
    setServers(knownServers());
    setConnecting(false);
    setServerSignedOut(null);
    pickServer(signedIn.url);
  };

  const pickOneDrive = async () => {
    setError(null);
    setWhere('onedrive');
    const who = account ?? (await service.signedInAs());
    setAccount(who);
    if (who) setPicking(true);
    else await connect();
  };
  const opened = useRef(false);
  useEffect(() => {
    if (first !== 'onedrive' || opened.current) return;
    opened.current = true;
    void pickOneDrive();
  }, []);
  const pickServers = () => {
    setError(null);
    if (servers.length > 0) setStage('servers');
    else setConnecting(true);
  };
  const pickServer = (url: string) => {
    // It is kept there already.
    if (url === now && !followTo) return onDone();
    setWhere(url);
    setStage('last');
  };
  const back = () => {
    if (direct && !(stage === 'last' && server)) return onDone();
    setError(null);
    setStage(stage === 'last' && server ? 'servers' : 'place');
    setWhere('none');
    setFolder(null);
  };
  /** Out of Connect a server…: following a move to a server, or opened at it, there is no step before it. */
  const leaveConnecting = () => {
    setConnecting(false);
    if ((followTo && !server) || (first === 'server' && stage === 'place')) onDone();
  };
  const leavePicking = () => {
    setPicking(false);
    if (direct && stage === 'place') onDone();
  };

  const connect = async () => {
    const cloud = service.cloud();
    setError(null);
    service.clearSignInError();
    if (cloud.redirects) {
      // The page goes to Microsoft and comes back with this window open again, at the folders.
      await service.leaveToSignIn('connect');
      return;
    }
    setTried(false);
    const attempt = cloud.signIn('connect');
    setSigning(attempt);
    try {
      await attempt.done;
      setAccount(await service.account());
      if (!followTo) setPicking(true);
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === 'AbortError') {
        if (direct) onDone();
        else setTried(true);
        return;
      }
      setTried(true);
      setOpening(false);
      const message = String(failure instanceof Error ? failure.message : failure);
      setError(message === 'timeout' ? t('sync.signInTimeout') : t('sync.signInFailed', { error: message }));
    } finally {
      setSigning(null);
    }
  };

  const choose = (chosen: Connection['folder']) => {
    setPicking(false);
    // The folder it syncs with now is its own; any other that a space has is refused.
    const own = current && !current.server && current.folder.id === chosen.id && current.folder.drive === chosen.drive;
    if (own) return onDone();
    const refused = service.refusal(chosen);
    setError(refused);
    setOpening(false);
    if (refused) return;
    setFolder(chosen);
    setStage('last');
    // Syncing nowhere yet, the folder is all there is to say.
    if (now === 'none') void apply(chosen);
  };

  // A folder of OneDrive other than the one it syncs with now is another place too.
  const otherFolder = where === 'onedrive' && now === 'onedrive' && !!folder;
  // Following, the place it went is elsewhere by its mark, in OneDrive another folder.
  const changing = !!followTo || where !== now || otherFolder;
  const stopping = stop && now !== 'none';
  const moving = !followTo && now !== 'none' && where !== 'none' && changing;

  const apply = async (into = folder) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (stopping) await service.disconnect();
      else if (where === 'onedrive') {
        if (!account || !into) {
          setBusy(false);
          return;
        }
        if (moving) await service.move({ provider: 'onedrive', account, folder: into }, deleteLeft, setStep);
        else await service.connect(account, into, follow?.at);
      } else if (server) {
        // Opened here, it is there for another try should the move not go.
        const opened = followTo?.place.space || there ? null : await serverAccount(server.url).openSpace(newSpaceId(), name, true);
        if (opened) setThere(opened);
        const space = followTo?.place.space ? { id: followTo.place.space } : (there ?? opened!);
        const to = { provider: 'server' as const, account: { name: '', email: server.email }, folder: { id: space.id, path: '' }, server: server.url };
        if (moving) await service.move(to, deleteLeft, setStep);
        else await service.connectServer(server.url, server.email, space.id, follow?.at);
      }
      onDone();
    } catch (failure) {
      if (failure instanceof RemoteSignedOut && server) setServerSignedOut(signInWhy(failure, server.url));
      else if (failure instanceof MoveFailed) setError(failure.message);
      else setError(server ? serverFailure(failure, hostOf(server.url)) : failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    } finally {
      setStep(null);
    }
  };

  const placeReady = where === 'onedrive' ? !!account && !!folder : !!server && there !== undefined && keeps && !serverSignedOut;
  const ready = !busy && (stopping || (changing && placeReady));
  const place = where === 'onedrive' ? t('sync.oneDrive') : server ? hostOf(server.url) : '';
  // What it leaves, by name: OneDrive, or the server's address.
  const left = current ? (current.server ? hostOf(current.server) : t('sync.oneDrive')) : '';
  const action = stopping ? t('personal.stop') : moving || followTo ? t('personal.moveTo', { place }) : t('personal.syncWith', { place: place || t('sync.oneDrive') });
  const note = stopping
    ? t('personal.stopNote', { place: left })
    : followTo
      ? t('personal.followNote')
      : moving
        ? t(where === 'onedrive' ? 'personal.othersFolder' : 'personal.othersSpace', { place: left })
        : now !== 'none' || where === 'none'
          ? null
          : t(where === 'onedrive' ? 'personal.sameFolderNote' : 'personal.sameSpaceNote');
  const stepText =
    step?.kind === 'syncing'
      ? t('personal.syncingFirst', { place: left })
      : step
        ? t('personal.bringing', { count: step.files, place: left, bytes: bytesOf(step.done, step.total) })
        : null;
  // Someone else's server: its owner reaches what is stored on it.
  const notYours = !!server && server.role !== 'owner';
  return {
    now,
    current,
    where,
    stage,
    back,
    /** The last step on its own, with none before it. */
    alone: stop || !!followTo,
    /** The first step of the window: what leaves it is Cancel, not Back. */
    atFirst: stage === 'place' || stop || !!followTo || (direct && stage === 'servers'),
    opening,
    tried,
    pickOneDrive,
    pickServers,
    pickServer,
    leaveConnecting,
    account,
    folder,
    picking,
    setPicking,
    leavePicking,
    signing,
    signInError: sync.signInError,
    error: error ?? sync.signInError,
    busy,
    servers,
    server,
    there,
    keeps,
    serverSignedOut,
    connecting,
    setConnecting,
    connected,
    connect,
    choose,
    apply,
    ready,
    stopping,
    moving,
    following: !!followTo,
    followUrl,
    deleteLeft,
    setDeleteLeft,
    left,
    action,
    note,
    notYours,
    stepText,
  };
}

/**
 * Sync Personal, after its views in design/mockups.html and design/spaces.md 2.4: where the
 * personal space syncs, chosen in one window, as `useSyncPersonal` goes through it. Connect a
 * server… is a step of the window.
 */
export function SyncPersonalDialog({ sync, service, me, name, account: given, follow, stop, first, onDone }: {
  sync: SyncSnapshot;
  service: SyncService;
  /** Who the user is, for setting up a server from here. */
  me: Me | null;
  name: string;
  /** Back from signing in in the browser: the account whose folders are chosen from. */
  account: Connection['account'] | null;
  /** Move this device too: where the space went on another device. */
  follow: MovedMark | null;
  stop: boolean;
  first: FirstPlace | null;
  onDone: () => void;
}) {
  const p = useSyncPersonal({ sync, service, name, account: given, follow, stop, first, onDone });
  const box = useStepFocus(p.stage, p.connecting, p.picking, p.signing, p.busy);
  const title = stop ? t('personal.stop') : t('personal.syncTitle', { name });
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || p.picking || p.busy) return;
    // The settings behind close on Escape too; this window takes it first. Connecting, it goes back a step.
    event.preventDefault();
    event.stopPropagation();
    if (p.connecting) p.leaveConnecting();
    else onDone();
  };
  return (
    <div className="fp-ovl" onMouseDown={(event) => event.target === event.currentTarget && !p.busy && onDone()}>
      <div ref={box} className="fp space-add" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKeyDown}>
        <h3>{title}</h3>
        {p.connecting ? (
          <ConnectStep
            addressOnly
            me={me}
            device={sync.device.name}
            again={p.serverSignedOut && p.server ? { url: p.server.url, email: p.server.email, why: p.serverSignedOut } : undefined}
            start={p.followUrl ?? null}
            onDone={p.connected}
            onBack={p.leaveConnecting}
          />
        ) : (
          <>
            {p.stage !== 'last' && <PlaceRows steps={p} now={p.now} oneDriveAbout={t('personal.oneDriveAbout')} serverAbout={t('personal.serverAbout')} signInError={p.signInError} />}
            {p.stage === 'last' &&
              p.where === 'onedrive' &&
              // Following a move into OneDrive, signing in to it is the one thing asked first.
              (p.account === null || p.signing ? (
                <div className="connect">
                  <CloudIcon />
                  <span>{p.signing ? t('sync.waitingForBrowser') : t('personal.followSignIn')}</span>
                  {p.signing ? (
                    <button type="button" className="st-btn" onClick={() => p.signing?.cancel()}>
                      {t('sync.cancel')}
                    </button>
                  ) : (
                    <button type="button" className="st-btn go" onClick={() => void p.connect()}>
                      {t('sync.connectOneDrive')}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <span className="label">{t('settings.folder')}</span>
                  <div className="pick">
                    <span className="path">
                      <CloudIcon />
                      {p.folder && placeWords(p.folder.path, p.folder.drive)}
                      {p.account && <small>{p.account.email || p.account.name}</small>}
                    </span>
                    {!p.following && (
                      <button type="button" className="st-btn" disabled={!p.account || p.busy} onClick={() => p.setPicking(true)}>
                        {t('space.chooseFolder')}
                      </button>
                    )}
                  </div>
                </>
              ))}
            {p.stage === 'last' && p.server && (
              <>
                <span className="label">{t('personal.spaceOn', { host: hostOf(p.server.url) })}</span>
                {p.serverSignedOut ? (
                  <div className="connect">
                    <ServerIcon />
                    <span>{signInWords(p.serverSignedOut, hostOf(p.server.url))}</span>
                    <button type="button" className="st-btn go" onClick={() => p.setConnecting(true)}>
                      {t('server.signIn')}
                    </button>
                  </div>
                ) : p.there === undefined ? (
                  <p className="note">{t('server.looking')}</p>
                ) : !p.keeps ? (
                  <p className="note err">{t('personal.serverTooOld', { host: hostOf(p.server.url) })}</p>
                ) : (
                  <div className="list">
                    <span className="row on">
                      {p.there ? <Icon name="space" /> : <Icon name="plus" />}
                      <span className="name">{p.there ? p.there.name || name : t('space.newSpace', { name })}</span>
                      {p.there && <small>{p.following && follow?.by ? t('personal.movedHere', { device: follow.by }) : t('personal.yoursThere')}</small>}
                    </span>
                  </div>
                )}
                {p.notYours && p.keeps && (
                  <div className="srv-found late">
                    <Icon name="warn" />
                    <span>
                      <b>{t('personal.notYours')}</b>
                      <small>{t('personal.notYoursText', { host: hostOf(p.server.url) })}</small>
                    </span>
                  </div>
                )}
              </>
            )}
            {p.stage === 'last' && p.note && <p className="note">{p.note}</p>}
            {p.stage === 'last' && p.moving && (
              <>
                <label className="check">
                  <input type="checkbox" checked={p.deleteLeft} onChange={(event) => p.setDeleteLeft(event.target.checked)} />
                  {t('personal.deleteLeft', { place: p.left })}
                </label>
                <p className="note under">{t('personal.deleteLeftNote', { place: p.left })}</p>
              </>
            )}
            {p.stepText && (
              <p className="note wait" role="status">
                <span className="spinner" aria-hidden="true" />
                {p.stepText}
              </p>
            )}
            {p.error && (
              <p className="note err" role="alert">
                {p.error}
              </p>
            )}
            <div className="foot">
              <button type="button" className="st-btn" disabled={p.busy} onClick={() => (p.signing && !p.alone ? p.signing.cancel() : p.atFirst ? onDone() : p.back())}>
                {t(p.atFirst ? 'dialog.cancel' : 'server.back')}
              </button>
              {p.stage === 'last' && (
                <button type="button" className="st-btn go" disabled={!p.ready} onClick={() => void p.apply()}>
                  {p.action}
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {p.picking && p.account && <FolderPicker account={p.account} service={service} syncs={p.now === 'none'} onUse={(chosen) => p.choose(chosen)} onCancel={p.leavePicking} />}
    </div>
  );
}

/**
 * A space beside the personal one, after the Space view of design/mockups.html: its name, where
 * its copy is on this device (on desktop a folder, which can move), its sync, and the way out of
 * this device.
 */
function SpacePage({ space, me, onPersonActive, sync, service, onRename, onChangeFolder, onBack, onRemove, removing, onRemoved, onRemoveSpace }: {
  space: SpaceView;
  me: Me | null;
  onPersonActive: (person: string, active: boolean) => void;
  sync: SyncSnapshot;
  service: SyncService;
  onRename: (name: string) => void;
  onChangeFolder?: () => void;
  onBack: () => void;
  onRemove: () => void;
  removing: SpaceView | null;
  onRemoved: () => void;
  onRemoveSpace: SettingsValues['onRemoveSpace'];
}) {
  const manage = useSpaceManage(space);
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <BackRow onBack={onBack} />
      <div className="st-space">
        <SpaceTop
          name={space.name}
          sub={t('settings.shared')}
          canRename={manage.canRename}
          onRename={async (name) => {
            await manage.onServer(name);
            onRename(name);
          }}
        />
        <div className="st-row">
          <span className="fl">{t('settings.folder')}</span>
          {space.folder ? (
            <span className="path" title={space.folder}>
              {space.folder}
            </span>
          ) : (
            <span className="path plain">{t('settings.inBrowser')}</span>
          )}
          {space.folder && onChangeFolder ? (
            <button type="button" onClick={onChangeFolder}>
              {t('settings.change')}
            </button>
          ) : (
            <span />
          )}
        </div>
        <SpaceSyncRow view={sync.all.find((unit) => unit.space === space.id)} service={service} />
      </div>
      {space.source?.provider === 'server' ? <ServerMembers space={space} me={me} /> : space.people.some((person) => !isAgent(person)) && <People people={space.people} me={me} onActive={onPersonActive} />}
      {space.people.some(isAgent) && <SpaceAgents people={space.people} onActive={onPersonActive} />}
      <div className="st-acts">
        <button type="button" onClick={onRemove}>
          {t('settings.removeSpace')}
        </button>
        {manage.canLeave && (
          <button type="button" onClick={() => setLeaving(true)}>
            {t('settings.leaveSpace')}
          </button>
        )}
      </div>
      {manage.canDelete && (
        <div className="st-acts sp-delete">
          <button type="button" className="danger" onClick={() => setDeleting(true)}>
            {t('settings.deleteSpace')}
          </button>
          <small>{t('settings.deleteSpaceNote')}</small>
        </div>
      )}
      {removing && <RemoveSpaceDialog space={removing} onRemove={(deleteFiles) => onRemoveSpace(removing.id, deleteFiles)} onClose={onRemoved} />}
      {leaving && <RemoveSpaceDialog space={space} leave={manage.leaveThere} onRemove={(deleteFiles) => onRemoveSpace(space.id, deleteFiles)} onClose={() => setLeaving(false)} />}
      {deleting && (
        <DeleteSpaceDialog
          space={space}
          onDelete={async () => {
            await manage.deleteThere();
            // Gone for everyone: off this device too, with its copy here.
            onRemoveSpace(space.id, true);
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </>
  );
}

/** The language of the interface; offered once there is more than one. */
function Language() {
  const current = languageTag();
  return (
    <>
      <span className="st-label" id="st-language">
        {t('settings.language')}
      </span>
      <div className="st-choices" role="radiogroup" aria-labelledby="st-language">
        {languages.map((language) => (
          <button
            key={language.tag}
            type="button"
            role="radio"
            aria-checked={language.tag === current}
            className={language.tag === current ? 'on' : undefined}
            onClick={() => language.tag !== current && chooseLanguage(language.tag)}
          >
            <span className="radio" />
            {language.name}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * The settings, after the Settings views of design/mockups.html (direction A): a window in the
 * middle with its sections on the left. On a phone it fills the screen, the sections are a list
 * with arrows, and each one opens as a page with a way back. What is chosen applies at once.
 */
export function Settings(props: SettingsProps) {
  const { onClose } = props;
  const narrow = useNarrow();
  const sections = settingsSections();
  const [section, setSection] = useState<Section>(props.initial ?? 'appearance');
  /** On a phone: the section open as a page, or none while the list shows. */
  const [page, setPage] = useState<Section | null>(props.initial ?? null);
  /** Spaces opens with Add space open, when Agents asked for a server. */
  const [adding, setAdding] = useState(false);
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    box.current?.focus();
  }, []);
  // Asked for at another section while it is open, as from a notification: it goes there.
  useEffect(() => {
    if (!props.initial) return;
    setSection(props.initial);
    setPage(props.initial);
  }, [props.initial]);

  // Esc goes back from a section's page to the list on a phone, and otherwise closes. A field
  // that takes back what was typed in it has used the key already.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      if (narrow && page) setPage(null);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [narrow, page, onClose]);

  const go = (next: Section, options?: { adding?: boolean }) => {
    setAdding(!!options?.adding);
    if (narrow) setPage(next);
    else setSection(next);
    props.onShown?.(next);
  };
  const body = (id: Section) => <SettingsSection section={id} {...props} initialAdding={adding} onSection={go} />;
  // What each section is set to, beside it in a narrow window's list.
  const value = (id: Section) => sectionValue(id, props);
  const close = (
    <button type="button" className="x" title={t('settings.close')} aria-label={t('settings.close')} onClick={onClose}>
      ×
    </button>
  );
  const shown = narrow ? page : section;
  const label = (id: Section) => t(SECTIONS.find((s) => s.id === id)!.label);

  return (
    <div className="backdrop settings-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section ref={box} tabIndex={-1} className="settings" role="dialog" aria-modal="true" aria-label={t('settings.title')}>
        <div className="st-head">
          {narrow && page && (
            <button type="button" className="st-back" title={t('settings.back')} aria-label={t('settings.back')} onClick={() => setPage(null)}>
              ‹
            </button>
          )}
          <h2>{narrow && page ? label(page) : t('settings.title')}</h2>
          {close}
        </div>
        {narrow ? (
          shown ? (
            <div className="st-body">{body(shown)}</div>
          ) : (
            <div className="st-list">
              {sections.map((s) => (
                <button key={s.id} type="button" className="st-item" onClick={() => go(s.id)}>
                  <Icon name={s.icon} />
                  <span>{t(s.label)}</span>
                  <span className="v">{value(s.id)}</span>
                  <span className="chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="st-main">
            <nav className="st-nav" aria-label={t('settings.title')}>
              {sections.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={s.id === section ? 'on' : undefined}
                  aria-current={s.id === section ? 'page' : undefined}
                  onClick={() => go(s.id)}
                >
                  <Icon name={s.icon} />
                  <span>{t(s.label)}</span>
                </button>
              ))}
            </nav>
            <div className="st-body">{body(section)}</div>
          </div>
        )}
      </section>
    </div>
  );
}
