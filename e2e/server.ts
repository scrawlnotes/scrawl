// The test server's accounts and the calls a test makes to it as its owner. Test values only, for
// the server `pnpm e2e` starts on an empty folder; nothing here reaches a real server.
import { createHash, randomBytes } from 'node:crypto';

export const SERVER = `http://localhost:${process.env.E2E_SERVER_PORT ?? '8199'}`;
export const OWNER = { name: 'Olive Owner', email: 'owner@scrawl.test', password: 'e2e-owner-password' };
// Every person a test makes signs up with this; each has an email of their own (5 tries a minute per email).
export const PASSWORD = 'e2e-person-password';

async function call<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  const response = await fetch(`${SERVER}${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(init.token && { authorization: `Bearer ${init.token}` }) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

/** Sets the server up with its owner, once a run, and gives the owner's key. */
export async function setUpOwner(): Promise<string> {
  const { token } = await call<{ token: string }>('/api/v1/setup', { body: { ...OWNER, device: 'e2e' } });
  return token;
}

const ownerToken = () => {
  const token = process.env.E2E_OWNER_TOKEN;
  if (!token) throw new Error('No owner key: global-setup.ts did not run');
  return token;
};

/** A link to join a space; each is used once, so each person gets their own. */
export async function invite(space: string): Promise<string> {
  return (await call<{ link: string }>(`/api/v1/spaces/${space}/invites`, { method: 'POST', token: ownerToken() })).link;
}

/** A shared space of the owner's, with a name of its own for the test (a number after it), and a link to join it. */
export async function spaceWithInvite(name: string): Promise<{ id: string; name: string; link: string }> {
  const id = `sp-${randomBytes(4).toString('hex')}`;
  const named = `${name} ${randomBytes(2).toString('hex')}`;
  await call('/api/v1/spaces', { body: { id, name: named }, token: ownerToken() });
  return { id, name: named, link: await invite(id) };
}

/** Makes someone of a space one of its managers, by name. */
export async function makeManager(space: string, name: string): Promise<void> {
  const people = await call<{ id: string; name: string }[]>(`/api/v1/spaces/${space}/members`, { token: ownerToken() });
  const id = people.find((each) => each.name === name)!.id;
  await call(`/api/v1/spaces/${space}/members/${id}`, { method: 'PATCH', body: { role: 'manager' }, token: ownerToken() });
}

const form = (fields: Record<string, string>) => ({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields).toString(), redirect: 'manual' as const });

/** An app that posts in rooms (design/chat.md 36), registered with a logo: the address its "Add" opens, and the key it gets from where the page sends the person back. */
export async function roomsApp(name: string, logo: string) {
  const redirect = 'http://localhost:65000/callback';
  const registered = (await (await fetch(`${SERVER}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: [redirect], logo_uri: logo }) })).json()) as { client_id: string };
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const params = { client_id: registered.client_id, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'e2e', scope: 'rooms' };
  return {
    page: `${SERVER}/oauth/authorize?${new URLSearchParams(params).toString()}`,
    back: redirect,
    connect: async (url: string) => {
      const code = new URL(url).searchParams.get('code')!;
      const { access_token: key } = (await (await fetch(`${SERVER}/oauth/token`, form({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect, client_id: registered.client_id }))).json()) as { access_token: string };
      const ask = async (path: string, init: RequestInit = {}) => fetch(`${SERVER}/app/v1${path}`, { ...init, headers: { authorization: `Bearer ${key}` } });
      return {
        rooms: async () => (await (await ask('/rooms')).json()) as { id: string; name: string; kind: string }[],
        post: async (room: string, text: string, file?: { name: string; type: string; bytes: Uint8Array<ArrayBuffer>; width?: number; height?: number }) => {
          const files = file ? [{ hash: ((await (await ask('/files', { method: 'POST', body: file.bytes })).json()) as { hash: string }).hash, name: file.name, type: file.type, width: file.width, height: file.height }] : [];
          return (await ask(`/rooms/${room}/messages`, { method: 'POST', body: JSON.stringify({ text, files }) })).status;
        },
      };
    },
  };
}

/**
 * An agent of a person on the test server, as Claude connects: it registers, the person signs in on the
 * server's page and allows it, and its code becomes a token. Gives a caller of the server's MCP tools.
 */
export async function agentOf(who: { email: string; password: string }, name = 'Test agent') {
  const redirect = 'http://localhost:1/callback';
  const registered = (await (await fetch(`${SERVER}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: [redirect] }) })).json()) as { client_id: string };
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const params = { client_id: registered.client_id, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'e2e', resource: `${SERVER}/mcp`, scope: 'scrawl offline_access' };
  const allowed = await fetch(`${SERVER}/oauth/authorize`, form({ ...params, email: who.email, password: who.password, decision: 'allow' }));
  const code = new URL(allowed.headers.get('location') ?? 'http://x/').searchParams.get('code');
  if (!code) throw new Error(`The sign-in for the agent did not allow it: ${allowed.status}`);
  const tokens = (await (await fetch(`${SERVER}/oauth/token`, form({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect, client_id: registered.client_id, resource: `${SERVER}/mcp` }))).json()) as { access_token: string };

  // MCP over HTTP: JSON-RPC posts; an answer may come as JSON or as server-sent events.
  let session: string | null = null;
  let id = 0;
  const rpc = async (method: string, params?: unknown, notification = false) => {
    const response = await fetch(`${SERVER}/mcp`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokens.access_token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(session && { 'mcp-session-id': session }) },
      body: JSON.stringify({ jsonrpc: '2.0', method, ...(params !== undefined && { params }), ...(!notification && { id: ++id }) }),
    });
    session = response.headers.get('mcp-session-id') ?? session;
    if (notification) return null;
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('event-stream') ? text.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).at(-1)! : text;
    const answer = JSON.parse(json) as { result?: any; error?: { message: string } };
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
    return answer.result;
  };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1.0.0' } });
  await rpc('notifications/initialized', undefined, true);
  /** Calls a tool; what it said back, as text. */
  return async (tool: string, args: Record<string, unknown>): Promise<string> => {
    const result = await rpc('tools/call', { name: tool, arguments: args });
    const text = (result.content as { type: string; text?: string }[]).map((part) => part.text ?? '').join('\n');
    if (result.isError) throw new Error(`${tool}: ${text}`);
    return text;
  };
}

/** A person of a test: their name and an email no other test uses. */
export const person = (name: string) => ({ name, email: `${name.toLowerCase()}-${randomBytes(3).toString('hex')}@scrawl.test`, password: PASSWORD });

/** Joins a space with its link without a device, as an app's Join does: a new person, or one already on the server. Gives their key and id. */
export async function joinByLink(link: string, who: { name: string; email: string; password: string }): Promise<{ token: string; id: string }> {
  const code = new URL(link).pathname.split('/').pop()!;
  const joined = await call<{ token: string; account: { id: string } }>(`/api/v1/invites/${code}/accept`, { body: { ...who, device: 'e2e' } });
  return { token: joined.token, id: joined.account.id };
}

/** A direct message from someone, by their key, to the people given: it is opened if need be. */
export async function directMessage(token: string, people: string[], body: string): Promise<string> {
  const chat = await call<{ id: string }>('/api/v1/chat/direct', { body: { people }, token });
  await call(`/api/v1/chat/${chat.id}/messages`, { body: { id: `m-${randomBytes(6).toString('hex')}`, body }, token });
  return chat.id;
}

/** Messages from someone, by their key, in the #general of a space; gives the room's id and the last one's. */
export async function inGeneral(token: string, space: string, bodies: string[]): Promise<{ chat: string; id: string }> {
  const { chats } = await call<{ chats: { id: string; name: string; space: string | null }[] }>('/api/v1/chat', { token });
  const chat = chats.find((each) => each.space === space && each.name === 'general')!.id;
  let id = '';
  for (const body of bodies) {
    id = `m-${randomBytes(6).toString('hex')}`;
    await call(`/api/v1/chat/${chat}/messages`, { body: { id, body }, token });
  }
  return { chat, id };
}

/** A file of a shared space as the server has it, read as its owner; null when it has none. */
export async function spaceFile(space: string, path: string): Promise<string | null> {
  const response = await fetch(`${SERVER}/api/v1/spaces/${space}/files/${path.split('/').map(encodeURIComponent).join('/')}`, { headers: { authorization: `Bearer ${ownerToken()}` } });
  return response.ok ? response.text() : null;
}

/** Makes the person with this email an admin of the test server, as its owner does. */
export async function makeAdmin(email: string): Promise<void> {
  const people = await call<{ id: string; email: string }[]>('/api/v1/accounts', { token: ownerToken() });
  const person = people.find((each) => each.email === email);
  if (!person) throw new Error(`No account for ${email}`);
  await call(`/api/v1/accounts/${encodeURIComponent(person.id)}`, { method: 'PATCH', body: { role: 'admin' }, token: ownerToken() });
}
