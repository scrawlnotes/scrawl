import type { NotifyChoices } from '../notices';
import { sha256 } from './hash';
import { SYNC_LEVEL } from './level';
import {
  RemoteConflict,
  RemoteForbidden,
  type RemoteChanges,
  type RemoteEntry,
  type RemoteFile,
  RemoteFolderGone,
  RemoteNeedsNewer,
  RemoteOffline,
  RemoteSignedOut,
  type RemoteStore,
} from './remote';

// A space on a Scrawl server (apps/server), as the engine's remote; and the server itself, for
// setting it up, signing in and opening spaces. The server speaks what a remote is asked: what
// changed since a cursor, read, write while the file is as last seen, move, remove, an empty
// folder. Its tag is the content's digest, so `hashOf` is SHA-256. See design/server.md,
// sections 5 and 7.

export interface ServerOptions {
  /** The server's address: `https://kaan.scrawlnotes.com`. */
  url: string;
  /** This device's key on the server; null when it has none. */
  token: () => Promise<string | null> | string | null;
  /** `fetch` itself, unless a test gives another. */
  fetch?: typeof fetch;
}

/** An answer of the server that is not what was asked for; the code says what, for the app to say it in its words. */
export class ServerError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ServerError';
  }
}

export async function errorOf(response: Response): Promise<ServerError> {
  let code = '';
  let message = response.statusText;
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? '';
    message = body.error?.message ?? message;
  } catch {
    // An answer without a body says no more than its status.
  }
  return new ServerError(response.status, code, message || `The server answered ${response.status}`);
}

/** Answers that say the server is down or busy: nothing was done, the next turn tries again. */
const DOWN = new Set([500, 502, 503, 504]);

/** How long a small answer is waited for: on a connection gone dead one never comes, and no error says so. */
const ANSWER_MS = 30_000;
/** How long a file's next bytes are waited for. */
const STALLED_MS = 30_000;

/** An answer's JSON; one cut off on its way is a server out of reach. */
async function bodyOf<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new RemoteOffline();
  }
}

/**
 * Asks for a file and reads it to its end, for as long as something comes: a connection gone dead
 * is given up as out of reach. An answer that is not the file comes back as it is.
 */
export async function fetchFile(ask: (signal: AbortSignal) => Promise<Response>, onBytes?: (done: number) => void, stalledMs = STALLED_MS): Promise<Blob | Response> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), stalledMs);
  };
  heard();
  try {
    const response = await ask(stop.signal);
    if (!response.ok) return response;
    heard();
    try {
      if (!response.body) return await response.blob();
      const parts: Uint8Array[] = [];
      let done = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { value, done: end } = await reader.read();
        if (end) break;
        heard();
        parts.push(value);
        done += value.length;
        onBytes?.(done);
      }
      return new Blob(parts as BlobPart[], { type: response.headers.get('Content-Type') ?? '' });
    } catch {
      throw new RemoteOffline();
    }
  } finally {
    clearTimeout(timer);
  }
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** Requests to the server: its address, this device's key, and an unreachable server told as offline. */
export class ServerClient {
  private readonly fetch: typeof fetch;

  constructor(
    private readonly options: ServerOptions,
    /** Headers every request of this client carries. */
    private readonly always: Record<string, string> = {},
  ) {
    this.fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /** The answer as it comes, but for a server out of reach and, when `signed`, a key it no longer takes. */
  async request(path: string, init: RequestInit = {}, signed = true): Promise<Response> {
    const headers = new Headers(init.headers);
    for (const [name, value] of Object.entries(this.always)) headers.set(name, value);
    if (signed) {
      const token = await this.options.token();
      if (!token) throw new RemoteSignedOut(true);
      headers.set('Authorization', `Bearer ${token}`);
    }
    let response: Response;
    try {
      response = await this.fetch(`${this.options.url}/api/v1${path}`, { ...init, headers });
    } catch {
      throw new RemoteOffline();
    }
    if (DOWN.has(response.status)) throw new RemoteOffline();
    if (signed && response.status === 401) throw new RemoteSignedOut();
    return response;
  }

  async json<T>(path: string, init: RequestInit = {}, signed = true): Promise<T> {
    const response = await this.request(path, { signal: AbortSignal.timeout(ANSWER_MS), ...init }, signed);
    if (!response.ok) throw await errorOf(response);
    return bodyOf<T>(response);
  }
}

/** Why a server refuses the restriction a new file or folder was to be made with (design/permissions.md 4.7), with 400; with 403, `personal`. */
const ACCESS_REFUSED = new Set(['bad-people', 'not-member', 'not-on-list', 'bad-access', 'no-access']);

const jsonBody = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ANSWER_MS) });

interface ChangesPage {
  changed: RemoteEntry[];
  removed: string[];
  cursor: string;
  full?: boolean;
  more?: boolean;
  after?: string;
  at?: number;
  hidden?: string[];
}

export class ServerRemote implements RemoteStore {
  private readonly client: ServerClient;
  private readonly base: string;

  constructor(options: ServerOptions & { space: string }) {
    // The server refuses to sync with a version below the level it asks for (design/sync-gate.md 3.3).
    this.client = new ServerClient(options, { 'Scrawl-Sync': String(SYNC_LEVEL) });
    this.base = `/spaces/${encodeURIComponent(options.space)}`;
  }

  async changes(cursor: string | null, onListed?: (count: number) => void): Promise<RemoteChanges> {
    const changed: RemoteEntry[] = [];
    const removed: string[] = [];
    const hidden: string[] = [];
    let query = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
    let full = false;
    for (;;) {
      const page = await this.call<ChangesPage>(`${this.base}/changes${query}`);
      changed.push(...page.changed);
      removed.push(...page.removed);
      hidden.push(...(page.hidden ?? []));
      onListed?.(changed.length + removed.length);
      if (page.full) full = true;
      if (!page.more) return { changed, removed, cursor: page.cursor, ...(full && { full: true }), ...(hidden.length > 0 && { hidden }) };
      // An entire listing goes on from the last key it reached, as things stood when it began.
      query = page.after !== undefined ? `?after=${encodeURIComponent(page.after)}&at=${page.at}` : `?cursor=${encodeURIComponent(page.cursor)}`;
    }
  }

  async read(path: string, onBytes?: (done: number) => void): Promise<Blob> {
    const read = await fetchFile((signal) => this.client.request(`${this.base}/files/${encodePath(path)}`, { signal }), onBytes);
    return read instanceof Blob ? read : this.fail(read, path);
  }

  async write(path: string, data: Blob, ifMatch: string | null, onBytes?: (done: number) => void, access?: string[]): Promise<RemoteFile> {
    const response = await this.client.request(`${this.base}/files/${encodePath(path)}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        ...(ifMatch === null ? { 'If-None-Match': '*' } : { 'If-Match': `"${ifMatch}"` }),
        ...(access && { 'Scrawl-Access': access.map(encodeURIComponent).join(',') }),
      },
      body: data,
      // Nothing says how far it went: given up once it would have gone at 10 KB a second, and a minute more.
      signal: AbortSignal.timeout(60_000 + Math.ceil(data.size / 10)),
    });
    if (!response.ok) return this.fail(response, path);
    onBytes?.(data.size);
    return (await response.json()) as RemoteFile;
  }

  async move(from: string, to: string, ifMatch: string | null): Promise<RemoteFile> {
    const response = await this.client.request(`${this.base}/move`, jsonBody({ from, to, ifMatch }));
    if (!response.ok) return this.fail(response, from, to);
    return (await response.json()) as RemoteFile;
  }

  async moveDir(from: string, to: string): Promise<void> {
    const response = await this.client.request(`${this.base}/move-dir`, jsonBody({ from, to }));
    if (!response.ok) await this.fail(response, from, to);
  }

  async remove(path: string, ifMatch: string | null): Promise<void> {
    const response = await this.client.request(`${this.base}/files/${encodePath(path)}`, { method: 'DELETE', ...(ifMatch !== null && { headers: { 'If-Match': `"${ifMatch}"` } }) });
    if (!response.ok) await this.fail(response, path);
  }

  async removeDir(path: string): Promise<void> {
    const response = await this.client.request(`${this.base}/files/${encodePath(path)}?empty=1`, { method: 'DELETE' });
    if (!response.ok) await this.fail(response, path);
  }

  async mkdir(path: string, access?: string[]): Promise<void> {
    const response = await this.client.request(`${this.base}/dirs`, jsonBody({ path, ...(access && { access }) }));
    if (!response.ok) await this.fail(response, path);
  }

  hashOf(data: Blob): Promise<string> {
    return sha256(data);
  }

  async had(path: string, data: Blob): Promise<boolean> {
    const response = await this.client.request(`${this.base}/had/${encodePath(path)}?hash=${await sha256(data)}`, { signal: AbortSignal.timeout(ANSWER_MS) });
    // A server from before it was asked this does not know the address.
    return response.ok && (await bodyOf<{ had: boolean }>(response)).had;
  }

  private async call<T>(path: string): Promise<T> {
    const response = await this.client.request(path, { signal: AbortSignal.timeout(ANSWER_MS) });
    if (!response.ok) return this.fail(response);
    return bodyOf<T>(response);
  }

  /**
   * A refusal as the engine knows it: the file not as last seen, the space gone or not this
   * person's, a version too old to sync there, a path kept from this person (at `to`, for a
   * move), or the server's own word.
   */
  private async fail(response: Response, path = '', to = path): Promise<never> {
    const error = await errorOf(response);
    if (error.code === 'update-app') throw new RemoteNeedsNewer();
    if (response.status === 403 && (error.code === 'taken' || error.code === 'no-access')) throw new RemoteForbidden(to, error.code);
    if ((response.status === 400 && ACCESS_REFUSED.has(error.code)) || error.code === 'personal') throw new RemoteForbidden(path, 'access');
    if (response.status === 412 || error.code === 'no-file') throw new RemoteConflict(path);
    if (error.code === 'no-space' || error.code === 'not-member') throw new RemoteFolderGone(error.code === 'not-member');
    throw error;
  }
}

export interface ServerStatus {
  version: string;
  /** No one has an account yet: the first to connect sets it up. */
  new: boolean;
  /** It is new and can still be set up; it can for an hour after it started. */
  setupOpen: boolean;
  /** It keeps personal spaces; a server from before they came leaves it out, and would open a shared one instead. */
  personal?: boolean;
  /** It has messaging (design/chat.md); a server from before it came leaves it out, and the app shows no Chat for it. */
  chat?: boolean;
  /** The largest file it takes, in megabytes; a server from before messaging leaves it out. */
  maxFileMb?: number;
  /** It sends notifications by Web Push (design/chat.md, 11.4); a server from before them leaves it out. */
  push?: boolean;
  /** Voice and video calls work there now (design/calls.md 1.2); a server from before them leaves it out. */
  calls?: boolean;
  /** A newer version of the server is out: this one; left out when there is none, or by a server from before it said so. */
  latest?: string;
  /** Files and folders are restricted to some people there (design/permissions.md 4.7); a server from before it leaves it out. */
  access?: boolean;
}

/** A restricted file or folder in a space, as the server lists it: its path, who is on its list and who set it up, by account. */
export interface ServerRestriction {
  path: string;
  kind: 'file' | 'dir';
  people: string[];
  by: string;
  at: number;
}

export interface ServerAccountInfo {
  id: string;
  email: string;
  name: string;
  role: 'owner' | 'admin' | 'member';
  /** Their picture's version, as /me tells it; null without one, none from a server older than pictures. */
  picture?: string | null;
  /** What they are told of, as /me tells it; none from a server older than these notifications. */
  notify?: NotifyChoices;
}

export interface ServerSpace {
  id: string;
  name: string;
  role: 'manager' | 'member';
  people: number;
  /** The account's own personal space there; a server before it had them leaves it out. */
  personal?: boolean;
}

export interface ServerSignedIn {
  token: string;
  account: ServerAccountInfo;
}

/** Someone with an account on the server, as its owner and admins see them. */
export interface ServerPerson extends ServerAccountInfo {
  /** How many of its spaces they are in. */
  spaces: number;
  /** When one of their devices was last seen; null when none was. */
  seen: number | null;
}

/** A shared space on the server as its owner and admins see it: who is in it, by account id. */
export interface ServerSharedSpace {
  id: string;
  name: string;
  people: number;
  members: string[];
}

/** Someone in a space on the server. */
export interface ServerMember {
  id: string;
  email: string;
  name: string;
  role: 'manager' | 'member';
  /** Their role on the server: its owner and admins are taken out of a space only by the owner or an admin. */
  serverRole: ServerAccountInfo['role'];
  seen: number | null;
  /** Their picture's version; null without one, none from a server older than pictures. */
  picture?: string | null;
}

/** An app that posts in a space's rooms (design/chat.md 36), as the space's page lists it. */
export interface SpaceConnection {
  id: string;
  name: string;
  /** Whether it has a logo, read by connectionPicture. */
  picture: boolean;
  /** Who let it in, by name. */
  addedBy: string;
  addedAt: number;
  /** When it last posted in the space. */
  usedAt: number | null;
}

/** Someone who forgot their password and asked for a link for a new one. */
export interface ServerPasswordRequest {
  id: string;
  email: string;
  name: string;
  at: number;
}

/** A link a server made: an invite into a space, or one for a new password. */
export interface ServerLink {
  link: string;
  /** When it runs out. */
  expires: number;
}

/** A space's invite link while it is on: one for everyone it is sent to, for so many days or with no end (null). */
export interface ServerSpaceLink {
  link: string;
  days: number | null;
  /** When it turns off by itself; null with no end. */
  expires: number | null;
}

/** What a link is, before it is used. */
export type ServerInvitation =
  | { kind: 'space'; space: { id: string; name: string }; by: string; expires: number | null }
  | { kind: 'reset'; email: string; name: string; expires: number };

/** Whom a code from another device signs in, and what comes with them; `personal` when their Personal is kept there too. */
export interface ServerDeviceCode {
  name: string;
  email: string;
  spaces: string[];
  personal: boolean;
}

/** The server itself: how it stands, setting it up, signing in and out, and its spaces. */
/** An agent connected to the account on the server: a client that signed in through the server's own sign-in (design/agent.md, 7). */
export interface ServerAgent {
  id: string;
  /** What the client called itself: "Claude", "ChatGPT". */
  client: string;
  connected: number;
  seen: number;
  /** The agent's own name, which the person changes; null until it has written (design/activity.md 2.1). */
  name?: string | null;
  /** Its identity, which a mention of it names; null until it has written. */
  agent?: string | null;
  /** Where the person wakes it (design/agent-wake.md 4): the address, and its headers by name; their values never come back. */
  wakes?: ServerWake | null;
  /** Where a subscription of its own sends what wakes it, as ChatGPT's (design/agent-wake.md 11); null for none. */
  watches?: { host: string } | null;
  /** Not watching now: when its watching ended unrenewed or was ended by its subscriber (design/agent-wake.md 15); null otherwise. */
  watchEnded?: string | null;
}

export interface ServerWake {
  url: string;
  host: string;
  headers: string[];
  /** A Claude task's, set up by its URL and token, or another agent's address (design/agent-wake.md 12). */
  kind?: 'claude' | 'other';
}

export class ServerAccount {
  private readonly client: ServerClient;

  constructor(options: ServerOptions) {
    this.client = new ServerClient(options);
  }

  status(): Promise<ServerStatus> {
    return this.client.json('/server', {}, false);
  }

  /** The first account, the owner's, on a new server; with the person's id from `me.json`. */
  setUp(input: { name: string; email: string; password: string; person: string; device: string }): Promise<ServerSignedIn> {
    return this.client.json('/setup', jsonBody(input), false);
  }

  signIn(input: { email: string; password: string; device: string }): Promise<ServerSignedIn> {
    return this.client.json('/sessions', jsonBody(input), false);
  }

  /** Ends this device's key on the server. */
  async signOut(): Promise<void> {
    const response = await this.client.request('/sessions/current', { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Deletes this account on the server, for good (design/mobile.md 2.8); the owner's stays. */
  async deleteAccount(): Promise<void> {
    const response = await this.client.request('/me', { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  me(): Promise<ServerAccountInfo> {
    return this.client.json('/me');
  }

  /** Tells the server the person's name, as Profile has it now. */
  setName(name: string): Promise<ServerAccountInfo> {
    return this.client.json('/me', { ...jsonBody({ name }), method: 'PATCH' });
  }

  /** Changes the email the person signs in with there, to Profile's; 409 `email-taken` when it is another account's. */
  setEmail(email: string): Promise<ServerAccountInfo> {
    return this.client.json('/me', { ...jsonBody({ email }), method: 'PATCH' });
  }

  /** Changes the password, the current one given; `others` signs out the person's other devices and agents. */
  async changePassword(input: { current: string; password: string; others: boolean }): Promise<void> {
    const response = await this.client.request('/me/password', jsonBody(input));
    if (!response.ok) throw await errorOf(response);
  }

  /** Sets the person's picture, a small image; its version comes back. */
  setPicture(picture: Blob): Promise<{ picture: string }> {
    return this.client.json('/me/picture', { method: 'PUT', body: picture, headers: { 'Content-Type': picture.type || 'application/octet-stream' } });
  }

  /** Takes the person's picture away. */
  async removePicture(): Promise<void> {
    const response = await this.client.request('/me/picture', { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Someone's picture, as whoever shares a space or a conversation with them sees it; asked for by its version, it is kept by the browser. */
  async picture(person: string, version?: string): Promise<Blob> {
    const response = await this.client.request(`/people/${encodeURIComponent(person)}/picture${version ? `?v=${encodeURIComponent(version)}` : ''}`);
    if (!response.ok) throw await errorOf(response);
    return response.blob();
  }

  /** Tells the server the person's time zone, as `Europe/Istanbul`: an agent's "today" there is theirs. */
  setTimeZone(timeZone: string): Promise<ServerAccountInfo & { timeZone: string }> {
    return this.client.json('/me', { ...jsonBody({ timeZone }), method: 'PATCH' });
  }

  /** Turns some of the person's notifications on or off, on every device of theirs (design/notifications.md 7). */
  setNotify(notify: Partial<NotifyChoices>): Promise<ServerAccountInfo & { notify: NotifyChoices }> {
    return this.client.json('/me', { ...jsonBody({ notify }), method: 'PATCH' });
  }

  /** The spaces this account is in. */
  spaces(): Promise<ServerSpace[]> {
    return this.client.json('/spaces');
  }

  /**
   * A new space on the server, with the id the app made for it; `personal` for the account's own,
   * which anyone opens once. `join` false opens a shared one for others, without the account in it.
   */
  openSpace(id: string, name: string, personal = false, join = true): Promise<ServerSpace> {
    return this.client.json('/spaces', jsonBody(personal ? { id, name, personal } : join ? { id, name } : { id, name, join }));
  }

  /** The owner or an admin comes into a shared space they are not in, as its manager. */
  joinSpace(space: string): Promise<ServerSpace> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/join`, { method: 'POST' });
  }

  /** Names a space anew on the server, for everyone in it; its managers do. */
  renameSpace(space: string, name: string): Promise<ServerSpace> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}`, { ...jsonBody({ name }), method: 'PATCH' });
  }

  /** What an invite or a password link is; a refusal when it was used, ran out or leads nowhere. */
  invitation(code: string): Promise<ServerInvitation> {
    return this.client.json(`/invites/${encodeURIComponent(code)}`, {}, false);
  }

  /** A code that signs another device of the person's in, once, and for how many seconds it works. */
  deviceCode(): Promise<{ code: string; seconds: number }> {
    return this.client.json('/me/device-codes', { method: 'POST' });
  }

  /** The device a code made here signed in; null while it waits for one. */
  deviceCodeUsed(code: string): Promise<{ device: string | null }> {
    return this.client.json(`/me/device-codes/${encodeURIComponent(code)}`);
  }

  /** Whom a code from another device signs in; a refusal when it was used, ran out or leads nowhere. */
  deviceCodeInfo(code: string): Promise<ServerDeviceCode> {
    return this.client.json(`/device-codes/${encodeURIComponent(code)}`, {}, false);
  }

  /** Signs this device in with a code from another one. */
  signInWithCode(code: string, device: string): Promise<ServerSignedIn> {
    return this.client.json(`/device-codes/${encodeURIComponent(code)}`, jsonBody({ device }), false);
  }

  /** Joins a space with an invite: a new account, or the one with that email and its password; `known` makes no new one. */
  accept(code: string, input: { name: string; email: string; password: string; person: string; device: string; known?: boolean }): Promise<ServerSignedIn & { space: ServerSpace }> {
    return this.client.json(`/invites/${encodeURIComponent(code)}/accept`, jsonBody(input), false);
  }

  /** Sets a new password with a link; the account's other devices sign in again. */
  setPassword(code: string, input: { password: string; device: string }): Promise<ServerSignedIn> {
    return this.client.json(`/invites/${encodeURIComponent(code)}/reset`, jsonBody(input), false);
  }

  /** Everyone with an account here, for the owner and the admins. */
  people(): Promise<ServerPerson[]> {
    return this.client.json('/accounts');
  }

  /** Every shared space on the server and who is in it, for its owner and admins; a server from before refuses. */
  sharedSpaces(): Promise<ServerSharedSpace[]> {
    return this.client.json('/shared-spaces');
  }

  /** Makes someone an admin, or a member again; the owner does. */
  setRole(account: string, role: 'admin' | 'member'): Promise<ServerAccountInfo> {
    return this.client.json(`/accounts/${encodeURIComponent(account)}`, { ...jsonBody({ role }), method: 'PATCH' });
  }

  /** Takes someone off the server: out of every space, their keys ended. */
  async removePerson(account: string): Promise<void> {
    const response = await this.client.request(`/accounts/${encodeURIComponent(account)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** A link for someone's new password, for a day. */
  passwordLink(account: string): Promise<ServerLink> {
    return this.client.json(`/accounts/${encodeURIComponent(account)}/reset`, { method: 'POST' });
  }

  /** Who forgot their password and asked for such a link, for the owner and the admins; a server from before refuses. */
  passwordRequests(): Promise<ServerPasswordRequest[]> {
    return this.client.json('/server/password-requests');
  }

  async dismissPasswordRequest(account: string): Promise<void> {
    const response = await this.client.request(`/server/password-requests/${encodeURIComponent(account)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Who is in a space. */
  members(space: string): Promise<ServerMember[]> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/members`);
  }

  /** Makes someone in a space a manager, or a member again. */
  setMemberRole(space: string, account: string, role: 'manager' | 'member'): Promise<ServerMember[]> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/members/${encodeURIComponent(account)}`, { ...jsonBody({ role }), method: 'PATCH' });
  }

  /** Takes someone out of a space. */
  /** Leaves a shared space; its last manager stays, unless the server's owner or an admin. */
  leaveSpace(space: string): Promise<void> {
    return this.removeMember(space, 'me');
  }

  async removeMember(space: string, account: string): Promise<void> {
    const response = await this.client.request(`/spaces/${encodeURIComponent(space)}/members/${encodeURIComponent(account)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** The apps that post in a space's rooms (design/chat.md 36). */
  connections(space: string): Promise<SpaceConnection[]> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/connections`);
  }

  /** Takes an app out of a space; its managers do. */
  async removeConnection(space: string, connection: string): Promise<void> {
    const response = await this.client.request(`/spaces/${encodeURIComponent(space)}/connections/${encodeURIComponent(connection)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** An app's logo, one that says it has one. */
  async connectionPicture(connection: string): Promise<Blob> {
    const response = await this.client.request(`/connections/${encodeURIComponent(connection)}/picture`);
    if (!response.ok) throw await errorOf(response);
    return response.blob();
  }

  /** Deletes a space for everyone in it, for good; its managers do (design/spaces.md 10). */
  async deleteSpace(space: string): Promise<void> {
    const response = await this.client.request(`/spaces/${encodeURIComponent(space)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** An invite into a space, for one person, for a week. */
  invite(space: string): Promise<ServerLink> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/invites`, { method: 'POST' });
  }

  /** A space's invite link, for its managers; null while it is off. */
  spaceLink(space: string): Promise<ServerSpaceLink | null> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/link`);
  }

  /** Turns a space's invite link on for 1, 7 or 30 days or with no end (null), or sets how long the one on works, from now. */
  setSpaceLink(space: string, days: number | null): Promise<ServerSpaceLink> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/link`, { ...jsonBody({ days }), method: 'PUT' });
  }

  /** Ends a space's invite link and puts a new one in its place. */
  resetSpaceLink(space: string): Promise<ServerSpaceLink> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/link/reset`, { method: 'POST' });
  }

  /** The restricted files and folders of a space this person sees (design/permissions.md 4.7). */
  restrictions(space: string): Promise<ServerRestriction[]> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/access`);
  }

  /** Restricts a file or a folder to these people, by account, or gives its list anew. */
  restrict(space: string, path: string, people: string[]): Promise<ServerRestriction> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/access`, { ...jsonBody({ path, people }), method: 'PUT' });
  }

  /** Opens a file or a folder to everyone in its space again. */
  async openToEveryone(space: string, path: string): Promise<void> {
    const response = await this.client.request(`/spaces/${encodeURIComponent(space)}/access?path=${encodeURIComponent(path)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Every restriction in the shared spaces the owner or an admin is in, seen or not: for the server's page. */
  restricted(): Promise<(ServerRestriction & { space: string })[]> {
    return this.client.json('/server/restricted');
  }

  /** Turns a space's invite link off. */
  async endSpaceLink(space: string): Promise<void> {
    const response = await this.client.request(`/spaces/${encodeURIComponent(space)}/link`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** The agents connected to this account on the server, the newest first. */
  agents(): Promise<ServerAgent[]> {
    return this.client.json('/agents');
  }

  /** A new name for the agent of a connection; what it writes from then on carries it. */
  renameAgent(id: string, name: string): Promise<{ id: string; name: string }> {
    return this.client.json(`/agents/${encodeURIComponent(id)}`, { ...jsonBody({ name }), method: 'PATCH' });
  }

  /** Where the agent of a connection is woken: an https address and its headers, one `Name: value` a line; a value left as •••• stays as it was. */
  setWake(id: string, input: { url: string; headers: string } | { claude: { url: string; token: string } }): Promise<ServerWake> {
    return this.client.json(`/agents/${encodeURIComponent(id)}/wake`, { ...jsonBody(input), method: 'PUT' });
  }

  /** The agent of a connection is woken no more. */
  async stopWake(id: string): Promise<void> {
    const response = await this.client.request(`/agents/${encodeURIComponent(id)}/wake`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Ends an agent's connection: its tokens stop, and it signs in again the next time it is used. */
  async disconnectAgent(id: string): Promise<void> {
    const response = await this.client.request(`/agents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }
}

export interface LiveOptions {
  /** The server's address: `https://kaan.scrawlnotes.com`. */
  url: string;
  token: () => Promise<string | null> | string | null;
  /** A space this person is in changed on the server, to its number `seq`. */
  onChanged: (space: string, seq: number) => void;
  /** The connection opened, or closed: whether changes come in as they are made. */
  onLive?: (live: boolean) => void;
  /** The server no longer takes this device's key; `notYet` when this device has none. */
  onSignedOut?: (notYet: boolean) => void;
  /** Anything else the server says, as messaging's events (design/chat.md, 11.3). */
  onEvent?: (event: { type: string; [key: string]: unknown }) => void;
  /** `WebSocket` itself, unless a test gives another. */
  WebSocket?: typeof WebSocket;
}

/** How long a quiet connection is kept: the server pings every 30 seconds. */
const QUIET_MS = 45_000;
/** How long a connection has to open and the key to be taken. */
const OPEN_MS = 15_000;

/**
 * The server's live channel (design/server.md, section 5.3): a WebSocket kept open, the key sent
 * as its first message, then a word for every change of the spaces this person is in. A
 * connection lost is opened again, sooner at first and then every 30 seconds at most; sync goes
 * on with its turns meanwhile.
 */
export class ServerLive {
  private socket: WebSocket | null = null;
  /** The server took the key: what is said now is heard. */
  private ready = false;
  private stopped = true;
  private tries = 0;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  /** When the connection last said something, or began to open. */
  private heardAt = 0;

  constructor(private readonly options: LiveOptions) {}

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    void this.open();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    clearTimeout(this.quiet);
    const socket = this.socket;
    this.socket = null;
    this.ready = false;
    socket?.close();
  }

  /** Says something to the server, once the connection is open and the key was taken; false when it is not. */
  send(message: object): boolean {
    if (!this.socket || !this.ready || this.socket.readyState !== 1) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /**
   * Opens again at once what is closed, or what went quiet while the device slept and its timers
   * with it: the network came back, or the app came to the front.
   */
  wake() {
    if (this.stopped) return;
    if (this.socket) {
      if (Date.now() - this.heardAt < QUIET_MS) return;
      this.lost(this.socket);
    }
    clearTimeout(this.retry);
    this.tries = 0;
    void this.open();
  }

  private async open() {
    const token = await this.options.token();
    if (this.stopped || this.socket) return;
    if (!token) {
      this.options.onSignedOut?.(true);
      return;
    }
    const Socket = this.options.WebSocket ?? WebSocket;
    let socket: WebSocket;
    try {
      socket = new Socket(`${this.options.url.replace(/^http/, 'ws')}/api/v1/live`);
    } catch {
      this.later();
      return;
    }
    this.socket = socket;
    this.heard(socket, OPEN_MS);
    socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', token }));
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      this.heard(socket);
      let message: { type?: string; space?: string; seq?: number; [key: string]: unknown } = {};
      try {
        message = JSON.parse(String(event.data)) as typeof message;
      } catch {
        return;
      }
      if (message.type === 'ready') {
        this.tries = 0;
        this.ready = true;
        this.options.onLive?.(true);
      } else if (message.type === 'changed' && typeof message.space === 'string') this.options.onChanged(message.space, Number(message.seq));
      else if (message.type === 'signed-out') {
        this.stop();
        this.options.onSignedOut?.(false);
      } else if (typeof message.type === 'string' && message.type !== 'ping') this.options.onEvent?.(message as { type: string });
    };
    socket.onclose = () => this.lost(socket);
    socket.onerror = () => undefined;
  }

  /** Something came: the connection is alive for a while more. */
  private heard(socket: WebSocket, ms = QUIET_MS) {
    this.heardAt = Date.now();
    clearTimeout(this.quiet);
    this.quiet = setTimeout(() => this.lost(socket), ms);
  }

  /** The connection is gone. Not left to its own close, which on a dead connection comes a minute later or never. */
  private lost(socket: WebSocket) {
    if (this.socket !== socket) return;
    this.socket = null;
    this.ready = false;
    clearTimeout(this.quiet);
    socket.close();
    this.options.onLive?.(false);
    this.later();
  }

  private later() {
    if (this.stopped) return;
    const wait = Math.min(30_000, 1000 * 2 ** this.tries++);
    this.retry = setTimeout(() => void this.open(), wait);
  }
}

/**
 * What was typed in Connect a server…: the server's address, with an invite's code when it is an
 * invite link. An address without `https://` gets it, but one on this computer, tried without
 * HTTPS, gets `http://`; null when it is neither.
 */
export function readServerInput(text: string): { url: string; invite?: string } | null {
  let value = text.trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `${/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(value) ? 'http' : 'https'}://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') return null;
  const invite = /^\/join\/([A-Za-z0-9_-]+)\/?$/.exec(parsed.pathname)?.[1];
  return { url: parsed.origin, ...(invite && { invite }) };
}
