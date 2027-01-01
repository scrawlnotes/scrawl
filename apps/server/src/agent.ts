import { randomUUID } from 'node:crypto';
import { type AuthInfo, createMcpHandler, OAuthError, OAuthErrorCode, requireBearerAuth } from '@modelcontextprotocol/server';
import { type Agent, type AgentChat, type AgentConversation, type AgentMessage, buildServer } from '@scrawlnotes/agent';
import { type Context, type Hono } from 'hono';
import { cors } from 'hono/cors';
import { type Reads, ServerFs } from './agentfs';
import type { Parts } from './app';
import { type Account, Refused } from './auth';
import { callLine, type ChatInfo, type Message } from './chat';
import { type AuthRequest, OAuthRefused, ROOMS, SCOPE } from './oauth';
import { authorizePage, noSpacePage, oauthErrorPage, spacesPage } from './pages';
import { VERSION } from './config';

// The agent's door into the server (design/agent.md, 7): /mcp, where an agent with a token
// works on the spaces its person is in with the same tools as on a computer; and around it the
// sign-in that gives such a token: the discovery documents, registration, the sign-in page and
// the token endpoint. A connection shows on the account's page and is ended from there.

type Env = { Variables: { account: Account; device: string } };

/** A form or a query as strings by name. */
function stringsOf(data: { [key: string]: unknown }): { [key: string]: string | undefined } {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, typeof value === 'string' ? value : undefined]));
}

/** The JSON-RPC methods an MCP request's body asks, alone or in a batch. */
export function methodsOf(body: string): string[] {
  try {
    const parsed = JSON.parse(body) as unknown;
    return (Array.isArray(parsed) ? parsed : [parsed]).map((each) => (each as { method?: unknown } | null)?.method).filter((method): method is string => typeof method === 'string');
  } catch {
    return [];
  }
}

export function agentRoutes(app: Hono<Env>, parts: Parts, addressOf: (c: Context) => string) {
  const { config, oauth, connections, accounts, spaces, files, blobs, live, chats, wakes, access } = parts;
  const now = parts.now;
  const host = new URL(config.url).host;
  const open = cors({ origin: '*', allowHeaders: ['Authorization', 'Content-Type', 'Accept', 'Mcp-Protocol-Version', 'Mcp-Session-Id'], allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'], exposeHeaders: ['WWW-Authenticate', 'Mcp-Session-Id'], maxAge: 86400 });
  app.use('/mcp', open);
  app.use('/.well-known/*', open);
  app.use('/oauth/*', open);

  // ---------- discovery and registration ----------

  app.get('/.well-known/oauth-protected-resource/mcp', (c) => c.json(oauth.protectedResourceMetadata()));
  app.get('/.well-known/oauth-protected-resource', (c) => c.json(oauth.protectedResourceMetadata()));
  app.get('/.well-known/oauth-authorization-server', (c) => c.json(oauth.serverMetadata()));

  const refusing = async (c: Context, run: () => Promise<Response> | Response): Promise<Response> => {
    try {
      return await run();
    } catch (error) {
      if (error instanceof OAuthRefused) return c.json(error.body(), error.status);
      throw error;
    }
  };

  app.post('/oauth/register', (c) =>
    refusing(c, async () => {
      let body: unknown = null;
      try {
        body = await c.req.json();
      } catch {
        // Not JSON: refused below.
      }
      return c.json(oauth.register(body && typeof body === 'object' ? (body as { [key: string]: unknown }) : {}), 201);
    }),
  );

  // ---------- the sign-in page ----------

  /** What every page of a sign-in has: the server, who asks, and the request, carried through the form. */
  const shared = (params: { [key: string]: string | undefined }, { client, scope }: AuthRequest) => ({
    host,
    version: VERSION,
    client: client.name || (scope === ROOMS ? 'This app' : 'This agent'),
    logo: client.logo,
    fields: Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !['email', 'password', 'decision', 'ticket', 'space'].includes(entry[0]))),
  });
  const view = (params: { [key: string]: string | undefined }, request: AuthRequest, extra: { email?: string; error?: string } = {}) =>
    authorizePage({ ...shared(params, request), rooms: request.scope === ROOMS, ...extra });

  /**
   * After the sign-in, for an app that posts in rooms (design/chat.md 36): the spaces it may post in,
   * of those this person manages; with none, whom to ask.
   */
  const choose = (params: { [key: string]: string | undefined }, request: AuthRequest, account: Account, error?: string) => {
    const { spaces: list, others } = connections.choices(account, request.client.id);
    if (!list.length) return noSpacePage({ ...shared(params, request), others });
    return spacesPage({ ...shared(params, request), spaces: list, others: others.map((each) => each.name), ticket: oauth.choose(request, account), error });
  };

  const cannot = (c: Context, error: unknown): Response => {
    if (error instanceof OAuthRefused) {
      if (error.redirect) return c.redirect(error.redirect, 302);
      return c.html(oauthErrorPage({ host, version: VERSION, message: error.message }), error.status);
    }
    throw error;
  };

  app.get('/oauth/authorize', async (c) => {
    const params = stringsOf(c.req.query());
    try {
      const request = await oauth.start(params);
      return c.html(view(params, request));
    } catch (error) {
      return cannot(c, error);
    }
  });

  app.post('/oauth/authorize', async (c) => {
    const body = await c.req.parseBody({ all: true });
    const form = stringsOf(body);
    let request;
    try {
      request = await oauth.start(form);
    } catch (error) {
      return cannot(c, error);
    }
    if (form.decision === 'deny') return c.redirect(oauth.denied(request), 302);
    if (request.scope === ROOMS && form.ticket !== undefined) {
      const account = oauth.chooser(request, form.ticket);
      if (!account) return c.html(view(form, request, { error: 'That took too long; sign in again' }), 401);
      const mine = connections.choices(account, request.client.id).spaces.map((space) => space.id);
      const chosen = [body.space].flat().filter((id): id is string => typeof id === 'string' && mine.includes(id));
      if (!chosen.length) return c.html(choose(form, request, account, 'Choose at least one space'), 400);
      return c.redirect(oauth.grant(request, account, chosen), 302);
    }
    try {
      const account = await accounts.verifyPassword({ email: form.email, password: form.password }, addressOf(c));
      if (request.scope === ROOMS) return c.html(choose(form, request, account));
      return c.redirect(oauth.grant(request, account), 302);
    } catch (error) {
      if (error instanceof Refused) return c.html(view(form, request, { email: form.email, error: error.message }), error.status === 429 ? 429 : 401);
      throw error;
    }
  });

  app.post('/oauth/token', (c) => refusing(c, async () => c.json(await oauth.token(stringsOf(await c.req.parseBody())))));

  // ---------- /mcp ----------

  const gate = requireBearerAuth({
    verifier: {
      async verifyAccessToken(bearer: string): Promise<AuthInfo> {
        const verified = oauth.verify(bearer);
        if (!verified) throw new OAuthError(OAuthErrorCode.InvalidToken, 'The token is not an agent’s, was ended, or ran out');
        return {
          token: bearer,
          clientId: verified.clientId,
          scopes: [SCOPE],
          // The SDK measures expiry by the real clock; the server's own clock (which tests set) says how long is left.
          expiresAt: Math.floor(Date.now() / 1000) + Math.max(1, Math.floor((verified.expiresAt - now()) / 1000)),
          resource: new URL(oauth.resource),
          extra: { account: verified.account, device: verified.device, clientId: verified.clientId, clientName: verified.clientName },
        };
      },
    },
    requiredScopes: [SCOPE],
    resourceMetadataUrl: oauth.resourceMetadataUrl,
    expectedResource: new URL(oauth.resource),
  });

  /**
   * The person's conversations, for an agent (design/chat.md, 9): as the person sees them, read
   * without marking anything read, written as the person with the agent's identity on each message.
   */
  const chatOf = (account: Account, self: () => string): AgentChat => {
    /** Everyone the person shares a space with, and themselves. */
    const people = () => {
      const found = new Map<string, string>([[account.id, account.name || account.email]]);
      for (const space of spaces.of(account.id)) for (const member of spaces.members(space.id)) found.set(member.id, member.name || member.email);
      return found;
    };
    const conversation = (chat: ChatInfo): AgentConversation => {
      const others = chat.members.filter((person) => person.id !== account.id);
      return {
        id: chat.id,
        name: chat.kind === 'public' ? `#${chat.name}` : chat.kind === 'private' ? chat.name : chat.agent ? `${account.name || account.email} and ${chat.agent.name}` : others.map((person) => person.name).join(', ') || account.name,
        kind: chat.kind,
        space: chat.space ? { id: chat.space, name: chat.spaceName } : null,
        people: chat.kind === 'direct' ? others : chat.members,
        unread: chat.unread,
        last: chat.last?.at ?? null,
        archived: chat.archived !== null,
      };
    };
    const message = (names: Map<string, string>) => (row: Message): AgentMessage => ({
      id: row.id,
      chat: row.chat,
      at: row.at,
      // Another app's words are said to be so: they are no person's.
      author: row.webhook ? `${row.webhook.name} (${row.webhook.app ? 'app' : 'webhook'})` : (names.get(row.author) ?? 'Someone'),
      agent: row.agentName,
      // A call's message has no words of its own: it is said as a line (design/calls.md 9).
      text: row.call ? callLine(row.call, (id) => names.get(id) ?? 'Someone') : row.body,
      replyTo: row.replyTo && { id: row.replyTo.id, author: row.replyTo.webhook ? `${row.replyTo.webhook} (webhook)` : (names.get(row.replyTo.author) ?? 'Someone'), text: row.replyTo.deleted ? '' : row.replyTo.text },
      forwarded: row.forwarded && `${row.forwarded.kind === 'direct' ? 'a direct message' : `#${row.forwarded.name}`} · ${row.forwarded.authorName}`,
      files: row.files.map((file) => ({ name: file.name, type: file.type, size: file.size })),
      reactions: row.reactions.map((reaction) => ({ emoji: reaction.emoji, count: reaction.people.length })),
      edited: row.edited !== null,
      deleted: row.deleted !== null,
    });
    return {
      conversations: async () => chats.list(account.id).filter((chat) => !chat.hidden || chat.unread > 0).map(conversation),
      messages: async (chat, query) => {
        const page = chats.recent(account.id, chat, query);
        return { messages: page.messages.map(message(people())), more: page.more };
      },
      search: async (query) => chats.search(account.id, query).messages.map(message(people())),
      send: async (chat, body, replyTo, agent) => message(people())(chats.send(account, chat, { id: `m-${randomUUID()}`, body, replyTo }, agent)),
      direct: async (people) => conversation(chats.direct(account, people)),
      mine: async () => conversation(chats.agentDirect(account.id, self())),
      people: async () => [...people()].filter(([id]) => id !== account.id).map(([id, name]) => ({ id, name })),
    };
  };

  /** The spaces and the person an agent works on, for one request: those of the account the token is for. */
  const agentOf = (account: Account, device: string, clientId: string, clientName: string): Agent => {
    const timeZone = accounts.timeZoneOf(account.id);
    // What this request's tools read, so that their writes keep what the app wrote in between.
    const reads: Reads = new Map();
    return {
      spaces: async () =>
        spaces.of(account.id).map((space) => ({
          id: space.id,
          name: space.name,
          where: host,
          // The account's personal space here, where a task without a list goes.
          personal: space.personal,
          fs: new ServerFs(files, blobs, space.id, { account: account.id, device }, config.maxFileBytes, reads),
          // The store keeps every version: nothing goes to a history folder, which the server does not take.
          versioned: true,
          restricted: (path: string) => access.restrictedAt(space.id, path),
        })),
      person: async () => ({ id: account.id, name: account.name }),
      // The server's clock, in the person's time zone when the app told it: their today, not the server's.
      now: () => new Date(now()),
      ...(timeZone && { timeZone }),
      // The protocol does not carry the client's name with every request; the sign-in does.
      client: { name: clientName || 'Agent' },
      // The agent of this account and client, made the first time it writes (design/activity.md 2.1).
      self: async (client, make = true) => {
        const name = client.name?.trim() || clientName || 'Agent';
        const identity = make ? oauth.identity(account.id, clientId, name) : oauth.findIdentity(account.id, clientId);
        return identity && { ...identity, client: name, ...(account.name && { owner: account.name }) };
      },
      chat: chatOf(account, () => oauth.identity(account.id, clientId, clientName || 'Agent').id),
      // What wakes this agent, subscribed to by its own connection, as ChatGPT does (design/agent-wake.md 11).
      events: {
        subscribe: (input) => wakes.subscribe(oauth.identity(account.id, clientId, clientName || 'Agent').id, input),
        unsubscribe: async (input) => wakes.unsubscribe(oauth.identity(account.id, clientId, clientName || 'Agent').id, input),
      },
    };
  };

  const handler = createMcpHandler((ctx) => {
    const extra = ctx.authInfo?.extra as { account: Account; device: string; clientId: string; clientName: string } | undefined;
    if (!extra) throw new Error('No account for this request');
    return buildServer(agentOf(extra.account, extra.device, extra.clientId, extra.clientName));
  });

  app.all('/mcp', async (c) => {
    const auth = await gate(c.req.raw);
    if (auth instanceof Response) return auth;
    const extra = auth.extra as { account: Account; clientId: string; clientName: string } | undefined;
    if (c.req.method === 'POST' && extra) {
      const methods = methodsOf(await c.req.raw.clone().text());
      // What an agent asks of events goes in the log: whether ChatGPT got as far as watching (design/agent-wake.md 11).
      const events = methods.filter((method) => method.startsWith('events/'));
      if (events.length) console.log(`MCP ${events.join(', ')}: ${extra.clientName || 'An agent'} of ${extra.account.name || 'someone'}`);
      // A tool called by an agent a message reached: the line under that message says it is at work (design/agent-wake.md 13).
      if (methods.includes('tools/call') && wakes.awaited()) {
        const agent = oauth.findIdentity(extra.account.id, extra.clientId)?.id;
        if (agent) wakes.busy(agent);
      }
    }
    return handler.fetch(c.req.raw, { authInfo: auth });
  });

  // ---------- the account's connections ----------

  app.get('/api/v1/agents', (c) => c.json(oauth.list(c.get('account').id)));
  app.patch('/api/v1/agents/:id', async (c) => {
    let body: unknown = null;
    try {
      body = await c.req.json();
    } catch {
      // Not JSON: no name, refused below.
    }
    return c.json(oauth.rename(c.get('account'), c.req.param('id'), (body as { name?: unknown } | null)?.name));
  });
  app.delete('/api/v1/agents/:id', (c) => {
    oauth.disconnect(c.get('account'), c.req.param('id'));
    live.end({ device: c.req.param('id') });
    return c.body(null, 204);
  });
  // Where its owner wakes the agent of a connection (design/agent-wake.md 4): the headers' values never come back.
  app.put('/api/v1/agents/:id/wake', async (c) => {
    let body: unknown = null;
    try {
      body = await c.req.json();
    } catch {
      // Not JSON: no address, refused below.
    }
    return c.json(wakes.set(oauth.agentFor(c.get('account'), c.req.param('id')).id, body));
  });
  app.delete('/api/v1/agents/:id/wake', (c) => {
    wakes.clear(oauth.agentFor(c.get('account'), c.req.param('id')).id);
    return c.body(null, 204);
  });
}
