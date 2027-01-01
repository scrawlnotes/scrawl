import { PassThrough, Readable } from 'node:stream';
import { rmSync } from 'node:fs';
import { upgradeWebSocket } from '@hono/node-server';
import { type Context, Hono, type MiddlewareHandler } from 'hono';
import { WebSocket as Socket } from 'ws';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { Access } from './access';
import { type Account, type Accounts, Refused } from './auth';
import { type Blobs, TooLarge } from './blobs';
import type { Calls } from './calls';
import type { Connections } from './connections';
import type { Meetings } from './meetings';
import type { Guests, GuestSocket } from './guests';
import { type Config, MIN_SYNC_LEVEL, VERSION } from './config';
import { BadPath, checkPath, Conflict, type SpaceFiles } from './files';
import type { Chats } from './chat';
import type { Push } from './push';
import type { Live, LiveSocket } from './live';
import type { DeviceCodes } from './deviceCodes';
import type { Invites } from './invites';
import { LIVEKIT_URL } from './livekit';
import { agentRoutes } from './agent';
import type { OAuth } from './oauth';
import { zipInto } from './export';
import { installPage, joinPage, type JoinFound, qrPath, visitorOf } from './joinPages';
import { meetingPage, type MeetingFound, readyPage } from './pages';
import type { Spaces } from './spaces';
import type { Wakes } from './wake';
import { isAfter } from './updates';

// The server's API: what the sync engine asks of a remote, and what the app asks to set the
// server up, sign in and open spaces. Every answer is JSON but a file's content; what cannot be
// done is told with a code, for the app to say it in its words. See design/server.md, section 5.

export interface Parts {
  config: Config;
  blobs: Blobs;
  files: SpaceFiles;
  access: Access;
  accounts: Accounts;
  spaces: Spaces;
  live: Live;
  invites: Invites;
  deviceCodes: DeviceCodes;
  oauth: OAuth;
  connections: Connections;
  chats: Chats;
  push: Push;
  wakes: Wakes;
  calls: Calls;
  meetings: Meetings;
  guests: Guests;
  /** The newest version out, for /server to say when it is newer than this one. */
  updates?: { latest: string | null };
  /** The server's clock, for what is measured against it. */
  now: () => number;
  /** The lowest sync level a device must tell to sync here; `MIN_SYNC_LEVEL` unless a test gives another. */
  minSyncLevel?: number;
}

type Env = { Variables: { account: Account; device: string } };

/** The device's address, for counting sign-in tries: the proxy's word for it, else the connection's. */
function addressOf(c: Context): string {
  const forwarded = c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
  return forwarded || incoming?.socket?.remoteAddress || '';
}

const json = async (c: Context): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await c.req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/** The file's path in a request to `/spaces/:id/files/<path>`, each part as it was written. */
function pathIn(c: Context, space: string, under = 'files'): string {
  const raw = new URL(c.req.url).pathname.slice(`/api/v1/spaces/${space}/${under}/`.length);
  try {
    return checkPath(raw.split('/').map(decodeURIComponent).join('/'));
  } catch (error) {
    if (error instanceof URIError) throw new BadPath(raw);
    throw error;
  }
}

const unquote = (tag: string) => tag.trim().replace(/^W\//, '').replace(/^"|"$/g, '');

export function createApp(parts: Parts) {
  const { config, blobs, files, access, accounts, spaces, live, invites, deviceCodes, oauth, connections, chats, push, calls, meetings, guests, updates, minSyncLevel = MIN_SYNC_LEVEL } = parts;
  const app = new Hono<Env>();

  app.use(
    '/api/*',
    cors({
      origin: '*',
      allowHeaders: ['Authorization', 'Content-Type', 'If-Match', 'If-None-Match', 'Scrawl-Sync', 'Scrawl-Access'],
      allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      exposeHeaders: ['ETag'],
      maxAge: 86400,
    }),
  );

  app.onError((error, c) => {
    if (error instanceof Refused) return c.json({ error: { code: error.code, message: error.message } }, error.status);
    if (error instanceof Conflict) return c.json({ error: { code: 'changed', message: error.message } }, 412);
    if (error instanceof BadPath) return c.json({ error: { code: 'bad-path', message: error.message } }, 400);
    if (error instanceof TooLarge) return c.json({ error: { code: 'too-large', message: error.message } }, 413);
    console.error(error);
    return c.json({ error: { code: 'server', message: 'Something went wrong on the server' } }, 500);
  });

  const host = new URL(config.url).host;
  app.get('/', (c) => c.html(readyPage({ host, version: VERSION, isNew: accounts.isNew() })));

  // A link opened in a browser: joining, or a new password, done there; then the page that gives
  // the app (design/join-once.md). Both take a password or hold a key, so no other site frames them.
  const own = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "frame-ancestors 'none'" };
  app.get('/join/:code', (c) => {
    const code = c.req.param('code');
    let found: JoinFound;
    try {
      const invitation = invites.look(code);
      found = invitation.kind === 'space' ? { kind: 'space', space: invitation.space.name, by: invitation.by, expires: invitation.expires } : { kind: 'reset', email: invitation.email, expires: invitation.expires };
    } catch (error) {
      const why = error instanceof Refused ? error.code : '';
      found = { kind: why === 'invite-used' ? 'used' : why === 'invite-expired' ? 'expired' : why === 'invite-ended' ? 'ended' : 'none' };
    }
    return c.html(joinPage({ host, version: VERSION, code, found, visitor: visitorOf(c.req.header('user-agent')) }), 200, own);
  });
  app.get('/install', (c) => c.html(installPage({ host, version: VERSION, url: config.url, appUrl: config.appUrl, visitor: visitorOf(c.req.query('on') ?? c.req.header('user-agent')) }), 200, own));

  // Another app writes in a room by its webhook's address (design/chat.md 35). The key is looked at
  // before the body is read; the answer is the plain "ok" that what writes to Slack's expects.
  app.post(
    '/hook/:key',
    async (c, next) => {
      chats.webhookOf(c.req.param('key'));
      await next();
    },
    bodyLimit({
      maxSize: 256 * 1024,
      onError: () => {
        throw new Refused(413, 'too-long', 'This message is too large');
      },
    }),
    async (c) => {
      chats.webhookMessage(c.req.param('key'), (await json(c)).text);
      return c.text('ok');
    },
  );

  // ---------- an app let into a space (design/chat.md 36): its own key opens this and nothing else ----------

  const appOf = (c: Context) => connections.byKey(/^Bearer (.+)$/.exec(c.req.header('Authorization') ?? '')?.[1]?.trim() ?? '');
  app.get('/app/v1/connection', (c) => {
    const { id, name } = appOf(c);
    return c.json({ name, spaces: connections.spacesOf(id) });
  });
  app.delete('/app/v1/connection', (c) => {
    connections.leave(appOf(c).id);
    return c.body(null, 204);
  });
  app.get('/app/v1/rooms', (c) => c.json(chats.appRooms(appOf(c).id)));
  app.post('/app/v1/files', async (c) => {
    const { id } = appOf(c);
    const taken = await blobs.take(c.req.raw.body, config.maxFileBytes);
    try {
      return c.json(chats.appUpload(id, taken));
    } finally {
      rmSync(taken.temp, { force: true });
    }
  });
  app.post(
    '/app/v1/rooms/:id/messages',
    async (c, next) => {
      appOf(c);
      await next();
    },
    bodyLimit({
      maxSize: 256 * 1024,
      onError: () => {
        throw new Refused(413, 'too-long', 'This message is too large');
      },
    }),
    async (c) => {
      const message = chats.appMessage(appOf(c), c.req.param('id'), await json(c));
      return c.json({ id: message.id });
    },
  );

  // ---------- without a key: how the server stands, setting it up, signing in ----------

  // `personal`: it keeps personal spaces, so the app offers it for one (design/spaces.md); `chat`:
  // it has messaging, so the app shows Chat (design/chat.md, 1.2); `maxFileMb`: the largest file it
  // takes, which a message's file is weighed against before it is sent (design/chat.md, 4);
  // `access`: files and folders are restricted to some people here, so the app offers Access…
  // (design/permissions.md 4.7).
  app.get('/api/v1/server', (c) => c.json({ version: VERSION, new: accounts.isNew(), setupOpen: accounts.setupOpen(), personal: true, chat: true, push: true, access: true, calls: calls.on, maxFileMb: Math.round(config.maxFileBytes / (1024 * 1024)), ...(updates?.latest && isAfter(updates.latest, VERSION) && { latest: updates.latest }) }));
  app.post('/api/v1/setup', async (c) => c.json(await accounts.setUp(await json(c))));
  app.post('/api/v1/sessions', async (c) => c.json(await accounts.signIn(await json(c), addressOf(c))));

  // A link: what it is, joining a space with an invite, a new password with a reset link.
  app.get('/api/v1/invites/:code', (c) => c.json(invites.look(c.req.param('code'))));
  app.post('/api/v1/invites/:code/accept', async (c) => {
    const joined = await invites.accept(c.req.param('code'), await json(c), addressOf(c));
    // Someone new in a space is in its general room.
    chats.spaceChanged(joined.space.id);
    return c.json(joined);
  });
  app.post('/api/v1/invites/:code/reset', async (c) => {
    const done = await invites.setPassword(c.req.param('code'), await json(c));
    // Its other devices' connections end with their keys.
    live.end({ account: done.account.id });
    return c.json(done);
  });

  // Someone forgot their password: those who run the server are told. The same answer for any email.
  app.post('/api/v1/password-requests', async (c) => {
    invites.askPassword((await json(c)).email, addressOf(c));
    return c.body(null, 204);
  });

  // A code from another device of the person's: whom it signs in, and signing this one in with it.
  app.get('/api/v1/device-codes/:code', (c) => c.json(deviceCodes.look(c.req.param('code'))));
  app.post('/api/v1/device-codes/:code', async (c) => c.json(deviceCodes.signIn(c.req.param('code'), (await json(c)).device)));

  // The live channel: a browser cannot give a WebSocket a header, so the key comes as the first
  // message, within five seconds. Then the device hears every change of the spaces its person is in,
  // and what happens in their conversations. It says whether Scrawl is in use on it, which
  // conversation is on its screen, and that its person is writing in one.
  const heard = (socket: LiveSocket, data: unknown) => {
    let said: { type?: unknown; active?: unknown; viewing?: unknown; chat?: unknown } = {};
    try {
      said = JSON.parse(String(data)) as typeof said;
    } catch {
      return;
    }
    if (said.type === 'active') live.setActive(socket, said.active === true, typeof said.viewing === 'string' ? said.viewing : null);
    else if (said.type === 'typing' && typeof said.chat === 'string') live.tell(chats.typing(socket.account, said.chat), { type: 'typing', chat: said.chat, account: socket.account });
  };
  app.get(
    '/api/v1/live',
    upgradeWebSocket(() => {
      let socket: LiveSocket | null = null;
      let waiting: ReturnType<typeof setTimeout> | undefined;
      return {
        onOpen(_event, ws) {
          waiting = setTimeout(() => ws.close(4001, 'No key'), 5000);
        },
        onMessage(event, ws) {
          if (socket) {
            heard(socket, event.data);
            return;
          }
          clearTimeout(waiting);
          let hello: { type?: unknown; token?: unknown } = {};
          try {
            hello = JSON.parse(String(event.data)) as typeof hello;
          } catch {
            // Not a hello: refused below.
          }
          const who = hello.type === 'hello' && typeof hello.token === 'string' ? accounts.byToken(hello.token) : null;
          if (!who) {
            ws.send(JSON.stringify({ type: 'signed-out' }));
            ws.close(4401, 'Signed out');
            return;
          }
          const raw = ws.raw as Socket;
          let answered = true;
          raw.on('pong', () => (answered = true));
          socket = {
            account: who.account.id,
            device: who.device,
            send: (text) => ws.send(text),
            close: () => ws.close(4401, 'Signed out'),
            ping: () => {
              if (!answered) return void raw.terminate();
              answered = false;
              raw.ping();
            },
          };
          live.add(socket);
          ws.send(JSON.stringify({ type: 'ready' }));
          live.presenceFor(socket);
          push.openedFor(socket);
        },
        onClose() {
          clearTimeout(waiting);
          if (socket) live.remove(socket);
        },
      };
    }),
  );

  // ---------- calls: LiveKit's signal and its news, without a device's key ----------

  // A call's signal passes through here to LiveKit on this computer (design/calls.md 8.2):
  // livekit-client asks <server>/api/v1/calls/rtc with LiveKit's token, which LiveKit checks; the
  // media go straight to its ports. Frames pass as they are, both ways; one end closing closes the other.
  // A browser gives LiveKit's token in the address; LiveKit's own clients elsewhere give it as a header, which goes on too.
  const tokenOf = (c: Context): Record<string, string> => {
    const authorization = c.req.header('Authorization');
    return authorization ? { Authorization: authorization } : {};
  };
  const toLiveKit = (c: Context) => {
    const url = new URL(c.req.url);
    return `${url.pathname.slice('/api/v1/calls'.length)}${url.search}`;
  };
  const signal = upgradeWebSocket((c) => {
    const target = `${LIVEKIT_URL.replace(/^http/, 'ws')}${toLiveKit(c)}`;
    const headers = tokenOf(c);
    let upstream: Socket | null = null;
    const waiting: (string | ArrayBuffer)[] = [];
    return {
      onOpen(_event, ws) {
        const to = new Socket(target, { headers });
        upstream = to;
        to.on('open', () => {
          for (const each of waiting.splice(0)) to.send(each);
        });
        to.on('message', (data, binary) => ws.send(binary ? new Uint8Array(data as Buffer) : String(data)));
        // 1005 and 1006 say no code came, and are not sent.
        to.on('close', (code, reason) => ws.close(code === 1005 || code === 1006 ? 1000 : code, reason.toString()));
        to.on('error', () => ws.close(1011, 'Calls are not available now'));
      },
      onMessage(event) {
        const data = event.data as string | ArrayBuffer;
        if (upstream?.readyState === Socket.OPEN) upstream.send(data);
        else waiting.push(data);
      },
      onClose() {
        // Closed, not cut: what the device said last, that it leaves, may still wait to go, and without it LiveKit has them in the call 20 seconds more.
        upstream?.close();
      },
    };
  });
  const callsOn: MiddlewareHandler = async (_c, next) => {
    if (!calls.on) throw new Refused(503, 'calls-off', 'Calls are not available on this server now');
    await next();
  };
  for (const path of ['/api/v1/calls/rtc', '/api/v1/calls/rtc/*']) {
    app.get(path, callsOn, signal, async (c) => {
      // Not a WebSocket: why a connection failed, as LiveKit says it (/rtc/validate).
      const response = await fetch(`${LIVEKIT_URL}${toLiveKit(c)}`, { headers: tokenOf(c), signal: AbortSignal.timeout(5000) });
      return new Response(await response.text(), { status: response.status, headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'text/plain' } });
    });
  }
  // LiveKit's news of who came in and went out (design/calls.md 8.8): from this computer only, not
  // through a proxy, and signed with the server's key, which calls.hook checks.
  app.post('/api/v1/calls/hook', async (c) => {
    const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming;
    const from = incoming?.socket?.remoteAddress ?? '';
    if (c.req.header('X-Forwarded-For') || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(from)) throw new Refused(403, 'not-here', 'Only LiveKit on this computer sends this');
    calls.hook(await c.req.text(), c.req.header('Authorization') ?? '');
    return c.body(null, 204);
  });

  // ---------- a meeting's guests: by its link's code, and then by their own key (design/calls.md 3.6, 8.5, 8.9) ----------

  // A meeting's link in a browser: Open in Scrawl for the team, which opens its window in the web
  // app; Join as a guest, the web app's guest page, which talks to this server.
  app.get('/m/:code', (c) => {
    const code = c.req.param('code');
    let found: MeetingFound;
    try {
      const door = guests.look(code);
      const href = `scrawl:meeting/${encodeURIComponent(config.url)}/${encodeURIComponent(door.id)}`;
      found = { kind: 'meeting', name: door.name, by: door.by, when: door.when, open: `${config.appUrl}/?chat=${encodeURIComponent(href)}`, guest: `${config.appUrl}/meet#${config.url.replace(/^https:\/\//, '')}/${code}` };
    } catch (error) {
      found = { kind: error instanceof Refused && error.code === 'deleted' ? 'deleted' : 'none' };
    }
    return c.html(meetingPage({ host, version: VERSION, found }));
  });
  const guestKey = (c: Context) => (c.req.header('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  app.get('/api/v1/m/:code', (c) => {
    const { id: _id, ...door } = guests.look(c.req.param('code'));
    return c.json(door);
  });
  app.post('/api/v1/m/:code/ask', async (c) => c.json(guests.ask(c.req.param('code'), await json(c), addressOf(c))));
  app.get('/api/v1/m/:code/messages', (c) => c.json(guests.messages(c.req.param('code'), guestKey(c), number(c.req.query('after')) ?? 0)));
  app.post('/api/v1/m/:code/messages', async (c) => c.json(guests.say(c.req.param('code'), guestKey(c), await json(c))));
  // A guest's page: its key as the first message, as the live channel's; then where it stands, the
  // answer at the door, and the meeting's chat. Cancel leaves the door.
  app.get(
    '/api/v1/m/:code/wait',
    upgradeWebSocket((c) => {
      const code = c.req.param('code') ?? '';
      let guest: string | null = null;
      let socket: GuestSocket | null = null;
      let waiting: ReturnType<typeof setTimeout> | undefined;
      return {
        onOpen(_event, ws) {
          waiting = setTimeout(() => ws.close(4001, 'No key'), 5000);
        },
        onMessage(event, ws) {
          let said: { type?: unknown; token?: unknown } = {};
          try {
            said = JSON.parse(String(event.data)) as typeof said;
          } catch {
            // Not a hello: refused below.
          }
          if (guest) {
            if (said.type === 'cancel') guests.leave(guest);
            return;
          }
          clearTimeout(waiting);
          socket = { send: (text) => ws.send(text), close: () => ws.close(4401, 'Not a guest') };
          guest = said.type === 'hello' && typeof said.token === 'string' ? guests.hello(code, said.token, socket) : null;
          if (!guest) {
            ws.send(JSON.stringify({ type: 'unknown' }));
            ws.close(4401, 'Not a guest');
          }
        },
        onClose() {
          clearTimeout(waiting);
          if (guest && socket) guests.bye(guest, socket);
        },
      };
    }),
  );

  // A call's notification said no to (push-sw.js): by the browser's push subscription, as it has no device key (design/calls.md 8.7).
  app.post('/api/v1/push/decline', async (c) => {
    const body = await json(c);
    const account = push.subscriber(body.endpoint, body.auth);
    if (!account) throw new Refused(401, 'not-subscribed', 'Not a subscription on this server');
    if (typeof body.call !== 'string') throw new Refused(400, 'bad-call', 'Which call?');
    calls.decline(accounts.get(account), body.call);
    return c.body(null, 204);
  });

  // ---------- everything else is a device's, by its key ----------

  app.use('/api/v1/*', async (c, next) => {
    const header = c.req.header('Authorization') ?? '';
    const who = header.startsWith('Bearer ') ? accounts.byToken(header.slice(7).trim()) : null;
    if (!who) throw new Refused(401, 'signed-out', 'This device is not signed in to the server');
    // An agent's token is for /mcp only: it was given for that resource and nothing else.
    if (oauth.isAgent(who.device)) throw new Refused(401, 'agent-key', 'An agent’s key does not open the API; agents use /mcp');
    c.set('account', who.account);
    c.set('device', who.device);
    await next();
  });

  app.delete('/api/v1/sessions/current', (c) => {
    accounts.signOut(c.get('device'));
    live.end({ device: c.get('device') });
    return c.body(null, 204);
  });

  // The people on the server, for its owner and admins.
  app.get('/api/v1/accounts', (c) => c.json(accounts.list(c.get('account'))));
  app.patch('/api/v1/accounts/:id', async (c) => c.json(accounts.setRole(c.get('account'), c.req.param('id'), (await json(c)).role)));
  app.delete('/api/v1/accounts/:id', (c) => {
    const gone = accounts.remove(c.get('account'), c.req.param('id'));
    live.end({ account: gone.id });
    chats.leftSpaces(gone.id);
    calls.recheck();
    return c.body(null, 204);
  });
  // Someone deletes their own account, from the app (design/mobile.md 2.8); the owner's stays.
  app.delete('/api/v1/me', (c) => {
    const account = c.get('account');
    chats.deleteAccount(account, () => accounts.erase(account));
    live.end({ account: account.id });
    calls.recheck();
    return c.body(null, 204);
  });
  // Whom someone blocked, and the reports and the words not allowed, for the owner and admins (design/chat.md 37).
  app.put('/api/v1/me/blocks/:id', (c) => c.json(chats.block(c.get('account'), c.req.param('id'), true)));
  app.delete('/api/v1/me/blocks/:id', (c) => c.json(chats.block(c.get('account'), c.req.param('id'), false)));
  app.get('/api/v1/server/reports', (c) => c.json({ reports: chats.reports(c.get('account')), words: chats.words() }));
  app.delete('/api/v1/server/reports/:message', (c) => {
    chats.closeReport(c.get('account'), c.req.param('message'));
    return c.body(null, 204);
  });
  app.delete('/api/v1/server/reports/:message/message', (c) => {
    chats.removeReported(c.get('account'), c.req.param('message'));
    return c.body(null, 204);
  });
  app.put('/api/v1/server/words', async (c) => c.json(chats.setWords(c.get('account'), (await json(c)).words)));
  app.post('/api/v1/accounts/:id/reset', (c) => c.json(invites.reset(c.req.param('id'), c.get('account'))));
  // Who asked for a new password, for the owner and admins to send a link to.
  app.get('/api/v1/server/password-requests', (c) => c.json(invites.passwordRequests(c.get('account'))));
  app.delete('/api/v1/server/password-requests/:id', (c) => {
    invites.dismissPasswordRequest(c.req.param('id'), c.get('account'));
    return c.body(null, 204);
  });
  // Every shared space and who is in it, for the owner and admins.
  app.get('/api/v1/shared-spaces', (c) => c.json(spaces.shared(c.get('account'))));
  // What is restricted in the spaces the owner or an admin is in, seen or not: names and lists, for the server's page (design/permissions.md 3.5).
  app.get('/api/v1/server/restricted', (c) => c.json(access.restricted(c.get('account'))));
  app.get('/api/v1/me', (c) => c.json({ ...c.get('account'), picture: accounts.pictureOf(c.get('account').id), notify: accounts.notifyOf(c.get('account').id) }));
  // The person's picture, as their Profile sets it; whoever shares a space or a conversation with
  // them reads it, the conversations they are in hear that it changed.
  app.put('/api/v1/me/picture', async (c) => {
    const id = c.get('account').id;
    if (Number(c.req.header('content-length') ?? 0) > 256 * 1024) throw new Refused(413, 'too-large', 'A picture is 256 KB at most');
    const set = accounts.setPicture(id, new Uint8Array(await c.req.arrayBuffer()));
    chats.personChanged(id);
    return c.json(set);
  });
  app.delete('/api/v1/me/picture', (c) => {
    const id = c.get('account').id;
    accounts.removePicture(id);
    chats.personChanged(id);
    return c.body(null, 204);
  });
  app.get('/api/v1/people/:id/picture', (c) => {
    const picture = accounts.picture(c.get('account').id, c.req.param('id'));
    // Asked for by its version, it never changes under it.
    return c.body(picture.data as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': picture.type, 'Cache-Control': 'private, max-age=31536000, immutable', ETag: `"${picture.hash}"` });
  });
  // The person's name, as their Profile has it, which the conversations they are in hear; the email
  // they sign in with, changed there too; their time zone, which the app tells as it signs in and
  // as it opens; what they are told of, from Settings › Notifications.
  app.patch('/api/v1/me', async (c) => {
    const { id } = c.get('account');
    const body = await json(c);
    if (body.notify !== undefined) accounts.setNotify(id, body.notify);
    if (body.name !== undefined) accounts.setName(id, body.name);
    if (body.email !== undefined) accounts.setEmail(id, body.email);
    // Someone without a name is shown by their email.
    if (body.name !== undefined || body.email !== undefined) chats.personChanged(id);
    if (body.timeZone !== undefined || (body.notify === undefined && body.name === undefined && body.email === undefined)) accounts.setTimeZone(id, body.timeZone);
    return c.json({ ...accounts.get(id), timeZone: accounts.timeZoneOf(id), notify: accounts.notifyOf(id) });
  });
  // A code for another device of theirs, and the device it signed in once it did; `qr` is this
  // server's own page with it, for its install page to show.
  app.post('/api/v1/me/device-codes', (c) => {
    const made = deviceCodes.make(c.get('account').id, c.get('device'));
    return c.json({ ...made, qr: qrPath(`${config.url}/install#${made.code}`) });
  });
  app.get('/api/v1/me/device-codes/:code', (c) => c.json(deviceCodes.usedBy(c.req.param('code'), c.get('account').id)));
  // A new password of their own, the current one given; `others` signs out their other devices and agents.
  app.post('/api/v1/me/password', async (c) => {
    const { id } = c.get('account');
    const body = await json(c);
    await accounts.changePassword(id, c.get('device'), body);
    if (body.others === true) live.end({ account: id, except: c.get('device') });
    return c.body(null, 204);
  });
  app.get('/api/v1/spaces', (c) => c.json(spaces.of(c.get('account').id)));
  app.post('/api/v1/spaces', async (c) => {
    const opened = spaces.open(c.get('account'), await json(c));
    if (!opened.personal) chats.openGeneral(opened.id);
    return c.json(opened);
  });
  // A new name, by its managers.
  app.patch('/api/v1/spaces/:id', async (c) => c.json(spaces.rename(c.req.param('id'), (await json(c)).name, c.get('account'))));
  // Deleted for everyone, by its managers (design/spaces.md 10): the devices of those who were in it find it gone.
  app.delete('/api/v1/spaces/:id', (c) => {
    const space = c.req.param('id');
    for (const account of chats.deleteSpace(c.get('account'), space)) live.nudge(account, space);
    calls.recheck();
    return c.body(null, 204);
  });

  // ---------- a space's files, for those in it ----------

  app.use('/api/v1/spaces/:id/*', async (c, next) => {
    // Its people, its invite link and Join the owner and admins reach from the server's page, in it or not.
    if (/^\/api\/v1\/spaces\/[^/]+\/(members|invites|link|join)(\/|$)/.test(c.req.path)) spaces.checkPeople(c.req.param('id'), c.get('account'));
    else spaces.check(c.req.param('id'), c.get('account').id);
    await next();
  });

  // The apps let into it (design/chat.md 36): everyone in it sees them, its managers take one out.
  app.get('/api/v1/spaces/:id/connections', (c) => c.json(connections.ofSpace(c.req.param('id'))));
  app.delete('/api/v1/spaces/:id/connections/:connection', (c) => {
    connections.remove(c.get('account'), c.req.param('id'), c.req.param('connection'));
    return c.body(null, 204);
  });
  const actor = (c: Context<Env>) => ({ account: c.get('account').id, device: c.get('device') });
  // A device of a version too old to sync here does nothing: its turn stops at the listing, before
  // it writes (design/sync-gate.md 3.3). Reading a file stays open; it undoes nothing.
  const syncing: MiddlewareHandler<Env> = async (c, next) => {
    const level = Number.parseInt(c.req.header('Scrawl-Sync') ?? '', 10) || 0;
    if (level < minSyncLevel) throw new Refused(426, 'update-app', 'This version of Scrawl is too old to sync. Reload the page, or update the app.');
    await next();
  };

  // Who is in a space, their roles, inviting, taking out.
  app.get('/api/v1/spaces/:id/members', (c) => c.json(spaces.members(c.req.param('id'))));
  app.patch('/api/v1/spaces/:id/members/:account', async (c) => {
    spaces.setRole(c.req.param('id'), c.req.param('account'), (await json(c)).role, c.get('account'));
    return c.json(spaces.members(c.req.param('id')));
  });
  app.delete('/api/v1/spaces/:id/members/:account', (c) => {
    const space = c.req.param('id');
    // `me`: the account leaves the space itself.
    const account = c.req.param('account') === 'me' ? c.get('account').id : c.req.param('account');
    if (account === c.get('account').id) spaces.leave(space, c.get('account'));
    else spaces.remove(space, account, c.get('account'));
    live.nudge(account, space);
    chats.leftSpaces(account);
    chats.spaceChanged(space);
    calls.recheck();
    return c.body(null, 204);
  });
  // The owner or an admin comes into a space they opened for others, or any shared one.
  app.post('/api/v1/spaces/:id/join', (c) => {
    const space = c.req.param('id');
    spaces.join(space, c.get('account'));
    chats.spaceChanged(space);
    return c.json(spaces.info(space, c.get('account').id));
  });
  app.post('/api/v1/spaces/:id/invites', (c) => c.json(invites.invite(c.req.param('id'), c.get('account'))));
  // Its invite link: null while off; on, or how long it works; Reset; off.
  app.get('/api/v1/spaces/:id/link', (c) => c.json(invites.spaceLink(c.req.param('id'), c.get('account'))));
  app.put('/api/v1/spaces/:id/link', async (c) => c.json(invites.setSpaceLink(c.req.param('id'), await json(c), c.get('account'))));
  app.post('/api/v1/spaces/:id/link/reset', (c) => c.json(invites.resetSpaceLink(c.req.param('id'), c.get('account'))));
  app.delete('/api/v1/spaces/:id/link', (c) => {
    invites.endSpaceLink(c.req.param('id'), c.get('account'));
    return c.body(null, 204);
  });
  // Its rooms for Browse rooms (design/chat.md, 8.1).
  app.get('/api/v1/spaces/:id/rooms', (c) => c.json(chats.rooms(c.get('account').id, c.req.param('id'))));

  app.get('/api/v1/spaces/:id/changes', syncing, (c) => {
    const cursor = c.req.query('cursor');
    const at = c.req.query('at');
    return c.json(
      files.changes(c.req.param('id'), c.get('account').id, cursor === undefined || cursor === '' ? null : Number(cursor), {
        ...(c.req.query('after') !== undefined && { after: c.req.query('after') }),
        ...(at !== undefined && { at: Number(at) }),
      }),
    );
  });

  app.get('/api/v1/spaces/:id/files/*', (c) => {
    const space = c.req.param('id');
    const file = files.file(space, pathIn(c, space), c.get('account').id);
    if (!file) throw new Refused(404, 'no-file', 'No such file in this space');
    const stream = Readable.toWeb(blobs.open(file.hash)) as ReadableStream<Uint8Array>;
    return c.body(stream, 200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(file.size), ETag: `"${file.hash}"` });
  });

  app.get('/api/v1/spaces/:id/had/*', (c) => {
    const space = c.req.param('id');
    return c.json({ had: files.had(space, pathIn(c, space, 'had'), c.req.query('hash') ?? '', c.get('account').id) });
  });

  app.put('/api/v1/spaces/:id/files/*', syncing, async (c) => {
    const space = c.req.param('id');
    const path = pathIn(c, space);
    const ifMatch = c.req.header('If-Match');
    const expected = c.req.header('If-None-Match') === '*' ? null : ifMatch ? unquote(ifMatch) : undefined;
    if (expected === undefined) throw new Refused(400, 'no-condition', 'A write needs If-Match or If-None-Match: *');
    // A new file restricted as it is made: who sees it, by account (design/permissions.md 4.4).
    const restricted = c.req.header('Scrawl-Access');
    let list: string[] | undefined;
    try {
      list = restricted?.split(',').map((id) => decodeURIComponent(id.trim())).filter(Boolean);
    } catch {
      throw new Refused(400, 'bad-people', 'Who sees it: a list of people in the space');
    }
    const taken = await blobs.take(c.req.raw.body, config.maxFileBytes);
    try {
      return c.json(files.write(space, path, taken, expected, actor(c), list));
    } finally {
      rmSync(taken.temp, { force: true });
    }
  });

  app.delete('/api/v1/spaces/:id/files/*', syncing, (c) => {
    const space = c.req.param('id');
    const ifMatch = c.req.header('If-Match');
    files.remove(space, pathIn(c, space), ifMatch ? unquote(ifMatch) : null, actor(c), c.req.query('empty') === '1');
    return c.body(null, 204);
  });

  app.post('/api/v1/spaces/:id/move', syncing, async (c) => {
    const body = await json(c);
    const from = typeof body.from === 'string' ? checkPath(body.from) : '';
    const to = typeof body.to === 'string' ? checkPath(body.to) : '';
    if (!from || !to) throw new Refused(400, 'bad-path', 'A move needs from and to');
    return c.json(files.move(c.req.param('id'), from, to, typeof body.ifMatch === 'string' ? body.ifMatch : null, actor(c)));
  });

  app.post('/api/v1/spaces/:id/dirs', syncing, async (c) => {
    const body = await json(c);
    files.mkdir(c.req.param('id'), typeof body.path === 'string' ? body.path : '', actor(c), body.access);
    return c.body(null, 204);
  });

  // A folder with everything in it, as one change, its restrictions along (design/permissions.md 4.5).
  app.post('/api/v1/spaces/:id/move-dir', syncing, async (c) => {
    const body = await json(c);
    if (typeof body.from !== 'string' || typeof body.to !== 'string') throw new Refused(400, 'bad-path', 'A move needs from and to');
    files.moveDir(c.req.param('id'), body.from, body.to, actor(c));
    return c.body(null, 204);
  });

  // Who sees a file or a folder (design/permissions.md 4.7).
  const accessPath = (c: Context<Env>) => {
    const path = c.req.query('path');
    if (!path) throw new Refused(400, 'bad-path', 'Which file or folder?');
    return checkPath(path);
  };
  app.get('/api/v1/spaces/:id/access', (c) => c.json(access.list(c.req.param('id'), c.get('account'))));
  app.put('/api/v1/spaces/:id/access', async (c) => {
    const body = await json(c);
    if (typeof body.path !== 'string') throw new Refused(400, 'bad-path', 'Which file or folder?');
    return c.json(access.set(c.req.param('id'), checkPath(body.path), body.people, c.get('account')));
  });
  app.delete('/api/v1/spaces/:id/access', (c) => {
    access.lift(c.req.param('id'), accessPath(c), c.get('account'));
    return c.body(null, 204);
  });

  // ---------- messaging (design/chat.md, 11.2) ----------

  const me = (c: Context<Env>) => c.get('account');
  const number = (value: string | undefined) => (value === undefined || value === '' || !Number.isFinite(Number(value)) ? undefined : Number(value));

  // Without a cursor, every conversation someone is in; with one, what changed after it.
  app.get('/api/v1/chat', (c) => c.json(chats.changes(me(c).id, null)));
  app.get('/api/v1/chat/changes', (c) => c.json(chats.changes(me(c).id, number(c.req.query('cursor')) ?? null)));
  // Messages found by their words, narrowed by who, where, what and when (design/chat.md, 7).
  app.get('/api/v1/chat/search', (c) => {
    const query = (key: string) => c.req.query(key) || undefined;
    return c.json(
      chats.search(me(c).id, {
        q: query('q'),
        from: query('from'),
        in: query('in'),
        has: query('has'),
        since: number(c.req.query('since')),
        until: number(c.req.query('until')),
        before: number(c.req.query('before')),
        limit: number(c.req.query('limit')),
      }),
    );
  });
  app.post('/api/v1/chat/rooms', async (c) => c.json(chats.openRoom(me(c), await json(c))));
  app.post('/api/v1/chat/direct', async (c) => c.json(chats.direct(me(c), (await json(c)).people)));

  // A file is sent on its own, then attached to a message by its digest.
  app.post('/api/v1/chat/files', async (c) => {
    const taken = await blobs.take(c.req.raw.body, config.maxFileBytes);
    try {
      return c.json(chats.upload(me(c).id, taken));
    } finally {
      rmSync(taken.temp, { force: true });
    }
  });
  app.get('/api/v1/chat/files/:hash', (c) => {
    const file = chats.file(me(c).id, c.req.param('hash'));
    const stream = Readable.toWeb(blobs.open(file.hash)) as ReadableStream<Uint8Array>;
    // A file's content never changes under its digest.
    return c.body(stream, 200, {
      'Content-Type': file.type || 'application/octet-stream',
      'Content-Length': String(file.size),
      'Cache-Control': 'private, max-age=31536000, immutable',
      ETag: `"${file.hash}"`,
    });
  });

  app.patch('/api/v1/chat/messages/:message', async (c) => c.json(chats.edit(me(c), c.req.param('message'), await json(c))));
  app.delete('/api/v1/chat/messages/:message', (c) => c.json(chats.remove(me(c), c.req.param('message'))));
  app.delete('/api/v1/chat/messages/:message/preview', (c) => c.json(chats.removePreview(me(c), c.req.param('message'))));
  // Who a report of it goes to, and the report (design/chat.md 37).
  app.get('/api/v1/chat/messages/:message/report', (c) => c.json(chats.reportTo(me(c), c.req.param('message'))));
  app.post('/api/v1/chat/messages/:message/report', async (c) => {
    chats.report(me(c), c.req.param('message'), await json(c));
    return c.body(null, 204);
  });
  app.put('/api/v1/chat/messages/:message/reactions/:emoji', (c) => c.json(chats.react(me(c), c.req.param('message'), c.req.param('emoji'), true)));
  app.delete('/api/v1/chat/messages/:message/reactions/:emoji', (c) => c.json(chats.react(me(c), c.req.param('message'), c.req.param('emoji'), false)));

  app.get('/api/v1/chat/:id', (c) => c.json(chats.one(me(c).id, c.req.param('id'))));
  app.patch('/api/v1/chat/:id', async (c) => c.json(chats.change(me(c), c.req.param('id'), await json(c))));
  app.delete('/api/v1/chat/:id', (c) => {
    chats.deleteRoom(me(c), c.req.param('id'));
    calls.recheck();
    return c.body(null, 204);
  });
  app.get('/api/v1/chat/:id/messages', (c) => {
    const around = c.req.query('around');
    return c.json(
      chats.messages(me(c).id, c.req.param('id'), {
        ...(number(c.req.query('before')) !== undefined && { before: number(c.req.query('before')) }),
        ...(number(c.req.query('after')) !== undefined && { after: number(c.req.query('after')) }),
        ...(around && { around }),
        ...(number(c.req.query('limit')) !== undefined && { limit: number(c.req.query('limit')) }),
      }),
    );
  });
  app.post('/api/v1/chat/:id/messages', async (c) => c.json(chats.send(me(c), c.req.param('id'), await json(c))));
  // Calls (design/calls.md 8.5): start one, or come into the one going on; a token to come in; no to an incoming one; how it is.
  app.post('/api/v1/chat/:id/calls', async (c) => c.json(calls.start(me(c), c.req.param('id'), await json(c))));
  app.post('/api/v1/calls/:id/join', (c) => c.json(calls.join(me(c), c.req.param('id'))));
  app.post('/api/v1/calls/:id/decline', (c) => {
    calls.decline(me(c), c.req.param('id'));
    return c.body(null, 204);
  });
  // Those over, the latest first (design/calls.md 18): the Calls screen's list, a page at a time.
  app.get('/api/v1/calls', (c) => c.json(calls.past(me(c), number(c.req.query('before')))));
  app.get('/api/v1/calls/:id', (c) => c.json(calls.get(me(c), c.req.param('id'))));
  // Meetings (design/calls.md 3 and 8.5): those made or invited to, with their times between from and to; one; made, changed and deleted by whoever made it; its call.
  app.get('/api/v1/meetings', (c) => c.json(meetings.list(me(c), number(c.req.query('from')), number(c.req.query('to')))));
  app.post('/api/v1/meetings', async (c) => c.json(meetings.create(me(c), await json(c))));
  app.get('/api/v1/meetings/:id', (c) => c.json(meetings.get(me(c), c.req.param('id'))));
  app.patch('/api/v1/meetings/:id', async (c) => c.json(meetings.change(me(c), c.req.param('id'), await json(c))));
  app.delete('/api/v1/meetings/:id', (c) => {
    meetings.delete(me(c), c.req.param('id'));
    return c.body(null, 204);
  });
  app.post('/api/v1/meetings/:id/join', (c) => c.json(meetings.join(me(c), c.req.param('id'))));
  app.post('/api/v1/guests/:id/admit', (c) => {
    guests.admit(me(c), c.req.param('id'));
    return c.body(null, 204);
  });
  app.post('/api/v1/guests/:id/deny', (c) => {
    guests.deny(me(c), c.req.param('id'));
    return c.body(null, 204);
  });
  // A room's webhooks (design/chat.md 35); the address is in the answer to adding one, and nowhere after.
  app.get('/api/v1/chat/:id/webhooks', (c) => c.json(chats.webhooks(me(c), c.req.param('id'))));
  app.post('/api/v1/chat/:id/webhooks', async (c) => {
    const { webhook, key } = chats.addWebhook(me(c), c.req.param('id'), await json(c));
    return c.json({ webhook, url: `${config.url}/hook/${key}` });
  });
  app.delete('/api/v1/chat/:id/webhooks/:webhook', (c) => {
    chats.removeWebhook(me(c), c.req.param('id'), c.req.param('webhook'));
    return c.body(null, 204);
  });
  // The apps of a private room's space, which post here once added (design/chat.md 36); in a public one they already do.
  app.get('/api/v1/chat/:id/connections', (c) => {
    const room = chats.hookRoom(me(c), c.req.param('id'));
    return c.json(room.kind === 'private' ? connections.ofRoom(room) : []);
  });
  app.post('/api/v1/chat/:id/connections', async (c) => {
    connections.addToRoom(me(c), chats.hookRoom(me(c), c.req.param('id')), (await json(c)).connection);
    return c.body(null, 204);
  });
  app.delete('/api/v1/chat/:id/connections/:connection', (c) => {
    connections.removeFromRoom(chats.hookRoom(me(c), c.req.param('id')), c.req.param('connection'));
    return c.body(null, 204);
  });
  app.get('/api/v1/connections/:id/picture', (c) => {
    const picture = connections.picture(c.req.param('id'));
    // It came with the registration and never changes.
    return c.body(picture.data as Uint8Array<ArrayBuffer>, 200, { 'Content-Type': picture.type, 'Cache-Control': 'private, max-age=31536000, immutable' });
  });
  app.post('/api/v1/chat/:id/join', (c) => c.json(chats.join(me(c), c.req.param('id'))));
  app.post('/api/v1/chat/:id/members', async (c) => c.json(chats.add(me(c), c.req.param('id'), (await json(c)).accounts)));
  app.delete('/api/v1/chat/:id/members/:account', (c) => {
    chats.leave(me(c), c.req.param('id'), c.req.param('account'));
    calls.recheck();
    return c.body(null, 204);
  });
  app.patch('/api/v1/chat/:id/me', async (c) => c.json(chats.setMine(me(c), c.req.param('id'), await json(c))));
  app.post('/api/v1/chat/:id/read', async (c) => c.json(chats.read(me(c), c.req.param('id'), (await json(c)).seq)));
  // Notifications by Web Push (design/chat.md, 6 and 11.4): the server's key, a browser's subscription, a test.
  app.get('/api/v1/push/key', (c) => c.json({ key: push.keys.publicKey }));
  app.post('/api/v1/push/subscriptions', async (c) => {
    push.subscribe(me(c).id, c.get('device'), await json(c));
    return c.body(null, 204);
  });
  // Where an iPhone is rung for a call, apart from its notifications: a server from before has no such place, and is given none.
  app.post('/api/v1/push/calls', async (c) => {
    push.subscribe(me(c).id, c.get('device'), await json(c), true);
    return c.body(null, 204);
  });
  app.delete('/api/v1/push/subscriptions', async (c) => {
    push.unsubscribe(me(c).id, (await json(c)).endpoint);
    return c.body(null, 204);
  });
  app.post('/api/v1/push/test', async (c) => c.json({ sent: await push.test(me(c).id, c.get('device')) }));
  // A card or a task opened on a device: its notice waiting for the person's other devices is not sent (design/notifications.md 9.3), and those shown go (19).
  app.post('/api/v1/opened', async (c) => {
    const body = (await json(c)) as { space?: unknown; item?: unknown };
    if (typeof body.space !== 'string' || typeof body.item !== 'string') throw new Refused(400, 'bad-opened', 'Which space and which card or task?');
    push.opened(me(c).id, body.space, body.item);
    return c.body(null, 204);
  });
  // Its files and links for its Info window, and its export: a zip written as it is sent (design/chat.md, 8.1 and 10).
  app.get('/api/v1/chat/:id/shared', (c) => c.json(chats.shared(me(c).id, c.req.param('id'))));
  app.get('/api/v1/chat/:id/export', (c) => {
    const { name, entries } = chats.exportOf(me(c).id, c.req.param('id'), c.req.query('tz') ?? 'UTC');
    const out = new PassThrough();
    void zipInto(
      out,
      entries.map((entry) => ({ name: entry.name, from: entry.hash ? blobs.pathOf(entry.hash) : null, ...(entry.text !== undefined && { text: entry.text }), at: entry.at })),
    ).catch((error: unknown) => out.destroy(error instanceof Error ? error : new Error(String(error))));
    return c.body(Readable.toWeb(out) as ReadableStream<Uint8Array>, 200, {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}.zip`,
    });
  });

  // ---------- agents: the MCP door and its sign-in ----------

  agentRoutes(app, parts, addressOf);

  return app;
}
