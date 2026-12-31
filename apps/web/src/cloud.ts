import { FakeGraph, type GraphOptions, OneDriveAccount, OneDriveRemote, RemoteOffline, RemoteSignedOut, type RemoteStore, type VaultFs } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { openingLeaves, openingRefused, openingSignedIn } from './opening';
import { isIosApp, isTauri } from './storage';

// Signing in to OneDrive and keeping the sign-in: the code flow with PKCE. On the desktop the sign-in
// goes on in the system browser, its return is caught on this computer (on the iPhone both are Apple's
// sign-in window, which comes back to the app's own address) and the tokens are asked for
// by the desktop shell, since Microsoft refuses to give a desktop app's tokens to a web page; the
// long-lived key stays in the system's credential store. In the browser the page goes to Microsoft
// and comes back to /onedrive, the tokens are asked for through the Worker at app.scrawlnotes.com,
// which adds Scrawl's web secret, and the key, which lasts 90 days that way and is renewed with each
// use, stays in the browser's storage. A key a page got for itself lasts a day; one kept from before
// is renewed on opening as it was, once, and is a Worker's from then on. The access token is only
// ever in memory. See design/cloud.md, sections 2, 2.4 and 8b.

/** Scrawl's own app registration: public, as every desktop app's is. */
export const DEFAULT_CLIENT_ID = 'fb9dd1e9-b9b0-40ad-ace0-f47a28240fe4';
export const AUTHORITY = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const SCOPES = 'Files.ReadWrite offline_access User.Read';
/**
 * With a folder someone shared: the files the user can reach, not only their own. Asked only
 * when such a folder is added, and from then on for this account.
 */
const WIDE_SCOPES = 'Files.ReadWrite.All offline_access User.Read';
/** On this device: the account allowed the wider permission. */
const WIDE = 'scrawl.onedriveWide';

/** Whether the kept sign-in reaches folders shared with the user. */
function isWide(): boolean {
  try {
    return localStorage.getItem(WIDE) === '1';
  } catch {
    return false;
  }
}

function setWide(on: boolean) {
  try {
    if (on) localStorage.setItem(WIDE, '1');
    else localStorage.removeItem(WIDE);
  } catch {
    // Not kept: the next renewal asks for the narrower permission, and a shared folder says so.
  }
}

/** The permission a sign-in or a renewal asks for: the wider one once it was given. */
const scopesFor = (intent?: SignInIntent | 'renew') => (intent === 'shared' || isWide() ? WIDE_SCOPES : SCOPES);
/** The name the key is kept under in the credential store. */
const SECRET = 'onedrive';
const CLIENT = 'scrawl.onedriveClient';
/** In the browser: the key and when it was given, and a sign-in waiting for the page to come back. */
const BROWSER_KEY = 'scrawl.onedriveKey';
const PENDING = 'scrawl.signIn';
/** In the browser: where Microsoft's sign-in comes back, OneDrive's and Outlook's, as Scrawl's web app is registered (design/cloud.md 8b). */
export const BACK = '/onedrive';
/** The Worker that adds Scrawl's web secret to the sign-in: its `/token` and `/refresh`. */
const WORKER = 'https://app.scrawlnotes.com/microsoft';
/** In the browser: the sign-in was renewed on opening in this session already, or tried. */
const RENEWED = 'scrawl.signInRenewed';
/** Microsoft ends a browser's key a day after it was given; it is renewed on opening after this long. */
const RENEW_AFTER_MS = 20 * 60 * 60 * 1000;
/** In the browser: why the last renewal on opening did not go through, and when; kept until a sign-in does. */
const RENEW_FAILED = 'scrawl.signInRenewFailed';

/** Why renewing the sign-in on opening did not go through, as Microsoft said it; null when it did, or was not tried. */
export function renewFailure(): { at: number; reason: string } | null {
  try {
    return readJson<{ at: number; reason: string }>(localStorage, RENEW_FAILED);
  } catch {
    return null;
  }
}

function keepRenewFailure(reason: string | null) {
  try {
    if (reason === null) localStorage.removeItem(RENEW_FAILED);
    else localStorage.setItem(RENEW_FAILED, JSON.stringify({ at: Date.now(), reason }));
  } catch {
    // Not kept: the reason is not shown.
  }
}

export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return (await import('@tauri-apps/api/core')).invoke<T>(command, args);
}

/** The app registration to sign in with: one of the user's own, if they gave one. */
export function clientId(): string {
  try {
    return localStorage.getItem(CLIENT) || DEFAULT_CLIENT_ID;
  } catch {
    return DEFAULT_CLIENT_ID;
  }
}

/** Keeps the user's own app registration; an empty one goes back to Scrawl's. */
export function setClientId(id: string) {
  try {
    if (id.trim() && id.trim() !== DEFAULT_CLIENT_ID) localStorage.setItem(CLIENT, id.trim());
    else localStorage.removeItem(CLIENT);
  } catch {
    // Not kept; the default registration is used.
  }
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const randomText = (length: number) => base64url(crypto.getRandomValues(new Uint8Array(length)));

/** The proof that the one who asks for the tokens is the one who began the sign-in. */
export async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomText(48);
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

export interface TokenAnswer {
  access_token?: string;
  /** What was granted, as Google says it: the scopes, by spaces. */
  scope?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/** Sends a form to the token address and gives the answer as it came. */
export type TokenPost = (form: Record<string, string>) => Promise<{ status: number; body: string }>;

/** On the desktop the shell sends it, without the page's Origin, which Microsoft refuses for a desktop app. */
export const postFromShell: TokenPost = async (form) => {
  try {
    return await invoke('token_request', { url: `${AUTHORITY}/token`, form });
  } catch (error) {
    if (String(error).includes('offline')) throw new RemoteOffline();
    throw error;
  }
};

/** In the browser, for Scrawl's own registration: through the Worker, which adds the web secret; the key lasts 90 days. */
export const postViaWorker: TokenPost = async (form) => {
  let response: Response;
  try {
    response = await fetch(`${WORKER}/${form.grant_type === 'refresh_token' ? 'refresh' : 'token'}`, { method: 'POST', body: new URLSearchParams(form) });
  } catch {
    throw new RemoteOffline();
  }
  return { status: response.status, body: await response.text() };
};

/** In the browser the page sends it; Microsoft takes it for the addresses registered as a single-page application. */
export const postFromPage: TokenPost = async (form) => {
  let response: Response;
  try {
    response = await fetch(`${AUTHORITY}/token`, { method: 'POST', body: new URLSearchParams(form) });
  } catch {
    throw new RemoteOffline();
  }
  return { status: response.status, body: await response.text() };
};

/** Asks for tokens; a key that is refused means signing in again. */
export async function tokenRequest(post: TokenPost, form: Record<string, string>): Promise<TokenAnswer & { access_token: string }> {
  return readTokenAnswer(await post({ client_id: clientId(), scope: scopesFor(), ...form }));
}

/** The tokens in an answer of a token address, Microsoft's or Google's; a key that is refused means signing in again. */
export function readTokenAnswer(answer: { status: number; body: string }): TokenAnswer & { access_token: string } {
  let body: TokenAnswer = {};
  try {
    body = JSON.parse(answer.body) as TokenAnswer;
  } catch {
    // Not JSON: told by its status below.
  }
  if (body.error === 'invalid_grant' || body.error === 'interaction_required') throw new RemoteSignedOut();
  if (answer.status >= 500) throw new RemoteOffline();
  if (!body.access_token) throw new Error(body.error_description?.split('\n')[0] || body.error || `Sign-in failed (${answer.status})`);
  return body as TokenAnswer & { access_token: string };
}

/** Where a sign-in in the app comes back: a port of this computer, or on the iPhone an address of the app's own. */
export interface AppReturn {
  computer(port: number): string;
  phone: string;
}

/** Microsoft's sign-ins in the app: OneDrive's and Outlook's. The iPhone's address is in the app's registration. */
export const MICROSOFT_RETURN: AppReturn = { computer: (port) => `http://localhost:${port}`, phone: 'msauth.app.scrawlnotes://auth' };

/** The code in the address a sign-in came back to; the `state` must be the one it was started with. */
export function codeFrom(back: string, state: string): string {
  const params = new URLSearchParams(back.split('?')[1]?.split('#')[0]);
  const error = params.get('error');
  if (error === 'access_denied') throw new DOMException('Cancelled', 'AbortError');
  if (error) throw new Error(params.get('error_description')?.split('\n')[0] || error);
  const code = params.get('code');
  if (!code || params.get('state') !== state) throw new Error('The sign-in came back with a different state');
  return code;
}

/** In the app: opens the provider's page and waits for its code; `redirect` is the address the code is for. */
export async function askInApp(to: AppReturn, state: string, authorize: (redirect: string) => string, done: string): Promise<{ code: string; redirect: string }> {
  if (isIosApp) {
    const redirect = to.phone;
    const back = await invoke<string>('sign_in', { url: authorize(redirect), scheme: redirect.split(':')[0] }).catch((error: unknown) => {
      throw error === 'cancelled' ? new DOMException('Cancelled', 'AbortError') : error;
    });
    return { code: codeFrom(back, state), redirect };
  }
  const port = await invoke<number>('oauth_listen');
  const redirect = to.computer(port);
  await invoke('open_url', { url: authorize(redirect) });
  return { code: await invoke<string>('oauth_wait', { port, state, pages: { done, failed: t('cloud.browserFailed') } }), redirect };
}

/** A sign-in under way in the browser; `cancel` stops waiting for it. */
export interface SignIn {
  done: Promise<void>;
  cancel(): void;
}

/**
 * What a sign-in is for: connecting the personal space, adding a space, allowing the wider
 * permission a folder someone shared needs, or signing in again after the key stopped working.
 */
export type SignInIntent = 'connect' | 'space' | 'shared' | 'again';

/** The account signed in to, its tokens on demand, and what can be done in its drive. */
export interface Cloud {
  /** Whether the provider here is a stand-in, for trying sync in the browser while developing. */
  fake: boolean;
  /** Whether signing in takes the page to Microsoft and back (the browser), rather than waiting for the system browser. */
  redirects: boolean;
  /** Signs in; done once the key is kept. In the browser the page leaves instead, and comes back signed in. */
  signIn(intent: SignInIntent, email?: string): SignIn;
  /** Whether a key is kept, so that no sign-in is needed. */
  signedIn(): Promise<boolean>;
  /** Whether the sign-in reaches folders shared with the user. */
  wide(): boolean;
  signOut(): Promise<void>;
  account(): OneDriveAccount;
  /** The store of a space's folder; `drive` is the drive it is in when someone else shared it. */
  remote(folder: string, fs: VaultFs, drive?: string): RemoteStore;
}

/** The access token in memory and its renewal from the kept key, wherever that key is kept. */
abstract class SignedCloud {
  readonly fake = false;
  private access: { token: string; until: number } | null = null;
  private asking: Promise<string> | null = null;

  constructor(protected readonly post: TokenPost) {}

  protected abstract keptKey(): Promise<string | null>;
  /** Keeps the newest key; `fresh` when a sign-in gave it, not a renewal. */
  protected abstract keepKey(key: string, fresh: boolean): Promise<void>;

  /**
   * An access token: the one in memory while it lasts, otherwise a new one for the kept key. Back
   * from Microsoft, it waits for the code that came back to become the tokens, so that the key
   * renewed then is the one used.
   */
  token = (fresh: boolean): Promise<string> => settling.then(() => this.tokenNow(fresh));

  private tokenNow(fresh: boolean): Promise<string> {
    if (!fresh && this.access && Date.now() < this.access.until) return Promise.resolve(this.access.token);
    this.asking ??= this.renew().finally(() => {
      this.asking = null;
    });
    return this.asking;
  }

  private async renew(): Promise<string> {
    const key = await this.keptKey();
    if (!key) throw new RemoteSignedOut();
    const answer = await tokenRequest(this.post, { grant_type: 'refresh_token', refresh_token: key });
    // Microsoft may hand out a new key with each token; the newest is the one kept.
    if (answer.refresh_token && answer.refresh_token !== key) await this.keepKey(answer.refresh_token, false);
    this.keepAccess(answer);
    return answer.access_token;
  }

  /** Takes the tokens a sign-in brought; one for a folder someone shared brought the wider permission. */
  protected async signedInWith(answer: TokenAnswer & { access_token: string }, intent?: SignInIntent | 'renew') {
    if (!answer.refresh_token) throw new Error(t('cloud.noKey'));
    await this.keepKey(answer.refresh_token, true);
    keepRenewFailure(null);
    if (intent === 'shared') setWide(true);
    this.keepAccess(answer);
  }

  wide(): boolean {
    return isWide();
  }

  private keepAccess(answer: TokenAnswer & { access_token: string }) {
    // A minute early, so that a token never runs out in the middle of a turn.
    this.access = { token: answer.access_token, until: Date.now() + ((answer.expires_in ?? 3600) - 60) * 1000 };
  }

  protected forgetAccess() {
    this.access = null;
  }

  private options(): GraphOptions {
    return { token: this.token };
  }

  account() {
    return new OneDriveAccount(this.options());
  }

  remote(folder: string, fs: VaultFs, drive?: string) {
    return new OneDriveRemote({ ...this.options(), folder, fs, ...(drive && { drive }) });
  }
}

/** On the desktop: the system browser, a listener on this computer, and the credential store. */
class DesktopCloud extends SignedCloud implements Cloud {
  readonly redirects = false;

  constructor() {
    super(postFromShell);
  }

  protected keptKey() {
    return invoke<string | null>('secret_get', { name: SECRET });
  }

  protected async keepKey(key: string) {
    await invoke('secret_set', { name: SECRET, value: key });
  }

  signIn(intent: SignInIntent, email?: string): SignIn {
    let cancelled = false;
    const done = (async () => {
      const { verifier, challenge } = await pkce();
      const state = randomText(16);
      const query = {
        client_id: clientId(),
        response_type: 'code',
        response_mode: 'query',
        scope: scopesFor(intent),
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        // Allowing more is for the account connected already; any other sign-in chooses one.
        ...(intent === 'shared' && email ? { login_hint: email } : { prompt: 'select_account' }),
      };
      const { code, redirect } = await askInApp(MICROSOFT_RETURN, state, (back) => `${AUTHORITY}/authorize?${new URLSearchParams({ ...query, redirect_uri: back })}`, t('cloud.browserDone'));
      if (cancelled) return;
      await this.signedInWith(await tokenRequest(this.post, { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier, scope: scopesFor(intent) }), intent);
    })();
    return {
      done: done.then(() => {
        if (cancelled) throw new DOMException('Cancelled', 'AbortError');
      }),
      cancel: () => {
        cancelled = true;
      },
    };
  }

  async signedIn(): Promise<boolean> {
    return (await this.keptKey()) !== null;
  }

  async signOut(): Promise<void> {
    this.forgetAccess();
    setWide(false);
    await invoke('secret_delete', { name: SECRET });
  }
}

/** What a sign-in that left the page keeps until the page comes back. */
interface Pending {
  verifier: string;
  state: string;
  intent: SignInIntent | 'renew';
  redirect: string;
  /** When the page left (`Date.now()`), and how long it had been open: the opening's log counts them. */
  leftAt?: number;
  before?: number;
}

/** What came back from Microsoft to a page that went there, taken from its address. */
interface Return {
  pending: Pending;
  code: string | null;
  error: string | null;
  /** Microsoft's words for the error. */
  description: string | null;
}

/** How a sign-in that left the page ended, once it came back. */
export interface SignInResult {
  intent: SignInIntent | 'renew';
  /** What went wrong; none when signed in. */
  error?: string;
}

export function readJson<T>(storage: Storage, key: string): T | null {
  try {
    const text = storage.getItem(key);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

/** A key kept in the browser: when it was given, and whether the Worker got it (90 days) or the page (a day). */
interface BrowserKey {
  key: string;
  since: number;
  web?: boolean;
}

/** Whether a sign-in here goes through the Worker: with Scrawl's own registration, whose web secret it holds. */
export const throughWorker = () => clientId() === DEFAULT_CLIENT_ID;

/** In the browser: the page goes to Microsoft and comes back; the key is in the browser's storage. */
class BrowserCloud extends SignedCloud implements Cloud {
  readonly redirects = true;
  /** Whether the sign-in being finished came back to the Worker's address. */
  private signingWeb = false;

  constructor() {
    // A code that came back to /onedrive, and a key the Worker gave, go through the Worker; a key a page got goes as it came.
    super((form) => (form.redirect_uri ? form.redirect_uri.endsWith(BACK) : this.keptIsWeb()) ? postViaWorker(form) : postFromPage(form));
  }

  protected async keptKey() {
    return readJson<BrowserKey>(localStorage, BROWSER_KEY)?.key ?? null;
  }

  /** Whether the kept key is the Worker's, which lasts and is renewed as it is used. */
  keptIsWeb(): boolean {
    return readJson<BrowserKey>(localStorage, BROWSER_KEY)?.web === true;
  }

  // A page's renewed key ends when the first one does: the time kept is that of the sign-in.
  protected async keepKey(key: string, fresh: boolean) {
    const was = readJson<BrowserKey>(localStorage, BROWSER_KEY);
    const since = fresh ? Date.now() : (was?.since ?? Date.now());
    const web = fresh ? this.signingWeb : was?.web === true;
    try {
      localStorage.setItem(BROWSER_KEY, JSON.stringify({ key, since, ...(web && { web }) } satisfies BrowserKey));
    } catch {
      // Not kept: the next turn asks to sign in again.
    }
  }

  /** When the kept key was given; null without one. */
  keySince(): number | null {
    return readJson<{ since: number }>(localStorage, BROWSER_KEY)?.since ?? null;
  }

  signIn(intent: SignInIntent, email?: string): SignIn {
    void this.leave(intent, email);
    // The page leaves; nothing waits here.
    return { done: new Promise<void>(() => undefined), cancel: () => undefined };
  }

  /**
   * Takes the page to Microsoft. Renewing on opening asks nothing (`prompt=none`): Microsoft answers
   * at once, signed in or with an error. Signing in again names the account, so that a single
   * signed-in account goes through without a choice. Returns false when it cannot keep what the
   * return needs, and stays.
   */
  async leave(intent: Pending['intent'], email?: string, before = performance.now()): Promise<boolean> {
    const { verifier, challenge } = await pkce();
    const state = randomText(16);
    const redirect = `${window.location.origin}${throughWorker() ? BACK : '/'}`;
    try {
      sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state, intent, redirect, leftAt: Date.now(), before } satisfies Pending));
    } catch {
      return false;
    }
    const query = new URLSearchParams({
      client_id: clientId(),
      response_type: 'code',
      redirect_uri: redirect,
      response_mode: 'query',
      scope: scopesFor(intent),
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      ...(intent === 'renew' ? { prompt: 'none' } : intent === 'connect' || intent === 'space' ? { prompt: 'select_account' } : {}),
      ...(email && intent !== 'connect' && intent !== 'space' && { login_hint: email }),
    });
    window.location.assign(`${AUTHORITY}/authorize?${query}`);
    return true;
  }

  /**
   * The page came back from Microsoft: what came back is taken from the address, which is cleaned.
   * Null when it did not, or when it is a return this page did not begin, which is left alone.
   */
  takeReturn(): Return | null {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const error = params.get('error');
    if (!code && !error) return null;
    const pending = readJson<Pending>(sessionStorage, PENDING);
    sessionStorage.removeItem(PENDING);
    // Back at /onedrive, the app goes on at its root.
    window.history.replaceState(null, '', (window.location.pathname === BACK ? '/' : window.location.pathname) + window.location.hash);
    if (!pending || pending.state !== params.get('state')) return null;
    return { pending, code, error, description: params.get('error_description') };
  }

  /** The code that came back becomes the tokens: how the sign-in ended. */
  async finish({ pending, code, error, description }: Return): Promise<SignInResult> {
    // A renewal on opening that did not go through is kept with its reason, for the sync panel to say.
    const failed = (reason: string): SignInResult => {
      if (pending.intent === 'renew') keepRenewFailure(reason);
      return { intent: pending.intent, error: reason };
    };
    if (error) {
      const reason = description?.split('\n')[0] || error;
      openingRefused(pending.intent === 'renew', reason);
      return failed(reason);
    }
    const asked = performance.now();
    this.signingWeb = pending.redirect.endsWith(BACK);
    try {
      await this.signedInWith(
        await tokenRequest(this.post, { grant_type: 'authorization_code', code: code!, redirect_uri: pending.redirect, code_verifier: pending.verifier, scope: scopesFor(pending.intent) }),
        pending.intent,
      );
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : String(failure);
      openingSignedIn(performance.now() - asked, reason);
      return failed(reason);
    }
    openingSignedIn(performance.now() - asked);
    return { intent: pending.intent };
  }

  // Back from signing in, the key is kept once the code that came back became it.
  async signedIn(): Promise<boolean> {
    await settling;
    return (await this.keptKey()) !== null;
  }

  async signOut(): Promise<void> {
    this.forgetAccess();
    setWide(false);
    localStorage.removeItem(BROWSER_KEY);
  }
}

/**
 * OneDrive in memory, while developing in the browser: the real adapter and the real screens,
 * against a stand-in for Graph that forgets everything when the page reloads.
 */
class FakeCloud implements Cloud {
  readonly fake = true;
  readonly redirects = false;
  readonly graph = new FakeGraph();
  private signed = false;

  constructor() {
    this.graph.account = { displayName: 'Test account', mail: 'test@example.com', userPrincipalName: 'test@example.com' };
    this.graph.folder('Documents/Receipts');
    this.graph.folder('Notes');
    this.graph.folder('Work');
    // Someone else's folder needs the wider permission, as with the real one.
    this.graph.wide = false;
  }

  signIn(intent: SignInIntent): SignIn {
    let cancelled = false;
    const done = new Promise<void>((resolve, reject) =>
      window.setTimeout(() => {
        if (cancelled) reject(new DOMException('Cancelled', 'AbortError'));
        else {
          this.signed = true;
          if (intent === 'shared') this.graph.wide = true;
          resolve();
        }
      }, 1200),
    );
    return { done, cancel: () => (cancelled = true) };
  }

  wide() {
    return this.graph.wide;
  }

  async signedIn() {
    return this.signed;
  }

  async signOut() {
    this.signed = false;
    this.graph.wide = false;
  }

  private options(): GraphOptions {
    return { fetch: this.graph.fetch, token: async () => this.graph.token };
  }

  account() {
    return new OneDriveAccount(this.options());
  }

  remote(folder: string, fs: VaultFs, drive?: string) {
    return new OneDriveRemote({ ...this.options(), folder, fs, ...(drive && { drive }) });
  }
}

let cloud: Cloud | null | undefined;

/**
 * OneDrive as it can be reached here: on the desktop, and in the browser. While developing in the
 * browser it is a stand-in, unless `VITE_ONEDRIVE=real` asks for the real one.
 */
export function oneDrive(): Cloud {
  if (cloud === undefined || cloud === null) {
    cloud = isTauri ? new DesktopCloud() : import.meta.env.DEV && import.meta.env.VITE_ONEDRIVE !== 'real' ? new FakeCloud() : new BrowserCloud();
  }
  return cloud;
}

/** The stand-in Graph, while developing in the browser: for trying another device's changes from the console. */
export const fakeGraph = () => (cloud instanceof FakeCloud ? cloud.graph : null);

let result: SignInResult | null = null;
/** The return from Microsoft being finished while the app is drawn; settled already when there is none. */
let settling: Promise<void> = Promise.resolve();

/**
 * Before the app is drawn, in the browser: a sign-in that left the page and came back is finished
 * while the app is drawn, what needs a token waiting for it; or, for a space whose sign-in is
 * getting old, the page goes to Microsoft and back to renew it, once a session and only online.
 * Returns false when the page is leaving.
 */
export async function prepareSignIn(connectedAs: string | null): Promise<boolean> {
  const here = oneDrive();
  if (!(here instanceof BrowserCloud)) return true;
  const back = here.takeReturn();
  if (back) {
    settling = here.finish(back).then(
      (done) => {
        result = done;
      },
      () => undefined,
    );
    return true;
  }
  // The Worker's key lasts 90 days and is renewed as it is used: only a page's, a day's, is renewed on opening.
  if (connectedAs === null || !navigator.onLine || here.keptIsWeb()) return true;
  const since = here.keySince();
  let tried = false;
  try {
    tried = sessionStorage.getItem(RENEWED) !== null;
  } catch {
    return true;
  }
  if (since === null || tried || Date.now() - since < RENEW_AFTER_MS) return true;
  sessionStorage.setItem(RENEWED, '1');
  const before = openingLeaves(Math.floor((Date.now() - since) / (60 * 60 * 1000)));
  return !(await here.leave('renew', connectedAs || undefined, before));
}

/**
 * In the browser, as the page's code runs: the page came back from Microsoft after renewing the
 * sign-in on opening, with when it left and how long it had been open; null otherwise. Nothing is
 * taken: the return is finished by `prepareSignIn`.
 */
export function backFromRenewing(): { leftAt: number; before: number } | null {
  if (isTauri) return null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('code') && !params.has('error')) return null;
  const pending = readJson<Pending>(sessionStorage, PENDING);
  if (!pending || pending.intent !== 'renew' || pending.state !== params.get('state') || typeof pending.leftAt !== 'number') return null;
  return { leftAt: pending.leftAt, before: pending.before ?? 0 };
}

/** Settles once the return from Microsoft, if the page came back from there, is finished. */
export const signInSettled = (): Promise<void> => settling;

/** How the sign-in that left the page ended, once; null when there was none, or it is not finished yet. */
export function takeSignInResult(): SignInResult | null {
  const taken = result;
  result = null;
  return taken;
}
