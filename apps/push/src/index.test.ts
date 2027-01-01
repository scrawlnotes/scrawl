import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { answer, type Env } from './index';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const kept = new Map<string, string>();
const env: Env = {
  APNS_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
  APNS_KEY_ID: 'KEY',
  APNS_TEAM_ID: 'TEAM',
  KEPT: { get: async (key) => kept.get(key) ?? null, put: async (key, value) => void kept.set(key, value) },
};
const TOKEN = 'ab'.repeat(32);
const send = (path = `/apns/production/${TOKEN}`, body: BodyInit = new Uint8Array([1, 2, 3]), headers: Record<string, string> = {}) =>
  answer(new Request(`https://push.test${path}`, { method: 'POST', body, headers: { 'Content-Encoding': 'aes128gcm', TTL: '60', ...headers } }), env);
const apple = (status: number, reason?: string) => {
  const asked = vi.fn(async (_url: string, _init: { headers: Record<string, string>; body: string }) => new Response(reason ? JSON.stringify({ reason }) : null, { status }));
  vi.stubGlobal('fetch', asked);
  return asked;
};
afterEach(() => vi.unstubAllGlobals());

it('gives Apple what came, still encrypted, signed in with the key', async () => {
  const asked = apple(200);
  expect((await send()).status).toBe(201);
  const [url, init] = asked.mock.calls[0]!;
  expect(url).toBe(`https://api.push.apple.com/3/device/${TOKEN}`);
  expect(JSON.parse(init.body)).toMatchObject({ aps: { 'mutable-content': 1 }, e: 'AQID' });
  expect(Number(init.headers['apns-expiration'])).toBeGreaterThan(Date.now() / 1000 + 50);
  const [head, said, signed] = init.headers.authorization!.replace('bearer ', '').split('.') as [string, string, string];
  expect(JSON.parse(Buffer.from(said, 'base64url').toString())).toMatchObject({ iss: 'TEAM' });
  expect(verify('sha256', Buffer.from(`${head}.${said}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signed, 'base64url'))).toBe(true);
  // The same sign-in for the next, and for another copy of the Worker.
  await send(`/apns/sandbox/${TOKEN}`);
  expect(asked.mock.calls[1]![0]).toContain('api.sandbox.push.apple.com');
  expect(asked.mock.calls[1]![1].headers.authorization).toBe(init.headers.authorization);
  expect(kept.size).toBe(1);
});

it('rings a phone as Apple wants a call, and shows nothing of its own', async () => {
  const asked = apple(200);
  expect((await send(`/voip/production/${TOKEN}`)).status).toBe(201);
  const init = asked.mock.calls[0]![1];
  expect(init.headers).toMatchObject({ 'apns-topic': 'app.scrawlnotes.voip', 'apns-push-type': 'voip', 'apns-priority': '10' });
  expect(JSON.parse(init.body)).toEqual({ aps: {}, e: 'AQID' });
});

it('has the server forget a phone without the app, and only that', async () => {
  apple(410, 'Unregistered');
  expect((await send()).status).toBe(410);
  apple(400, 'BadDeviceToken');
  expect((await send()).status).toBe(410);
  apple(403, 'InvalidProviderToken');
  expect((await send()).status).toBe(502);
  apple(429, 'TooManyRequests');
  expect((await send()).status).toBe(429);
});

it('asks Apple nothing for what is not a push to a phone', async () => {
  const asked = apple(200);
  expect((await send('/')).status).toBe(404);
  expect((await send('/apns/constructor/' + TOKEN)).status).toBe(404);
  expect((await send('/apns/production/../x')).status).toBe(404);
  expect((await send(undefined, new Uint8Array(2901))).status).toBe(413);
  expect((await send(undefined, 'plain', { 'Content-Encoding': 'identity' })).status).toBe(400);
  expect(asked).not.toHaveBeenCalled();
});
