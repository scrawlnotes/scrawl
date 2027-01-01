import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ServerAccount } from '@scrawlnotes/core';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from './config';
import { makeServer } from './server';

const URL = 'https://kaan.scrawlnotes.com';
const opened: (() => void)[] = [];
afterEach(() => opened.splice(0).forEach((close) => close()));

async function start() {
  const data = mkdtempSync(join(tmpdir(), 'scrawl-codes-'));
  let clock = Date.UTC(2027, 0, 1, 10, 0);
  const config: Config = { url: URL, port: 0, data, maxFileBytes: 1024 * 1024, ownerEmail: null, appUrl: 'https://app.scrawlnotes.com', calls: false, callsIp: null };
  const server = makeServer(config, { now: () => clock });
  opened.push(() => {
    server.live.stop();
    server.db.close();
    rmSync(data, { recursive: true, force: true });
  });
  const fetch: typeof globalThis.fetch = (input, init) => Promise.resolve(server.app.request(input instanceof Request ? input : String(input), init));
  const account = (token: string | null = null) => new ServerAccount({ url: URL, token: () => token, fetch });
  const { token } = await account().setUp({ name: 'Mert Kaya', email: 'mert@acme.example', password: 'a long password', person: '0b6f3c9e-7a51-4d2a-9a43-2f1c9d5e8b10', device: 'Laptop' });
  await account(token).openSpace('sp-k7f3m2qa', 'Acme');
  return { account, token, later: (ms: number) => (clock += ms) };
}

const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: unknown) => error);

describe('a code for another device', () => {
  it('says whom it signs in, signs in one device with a key of its own, and says which', async () => {
    const s = await start();
    const { code } = await s.account(s.token).deviceCode();
    expect(await s.account().deviceCodeInfo(code)).toEqual({ name: 'Mert Kaya', email: 'mert@acme.example', spaces: ['Acme'], personal: false });
    expect(await s.account(s.token).deviceCodeUsed(code)).toEqual({ device: null });
    const { token, account } = await s.account().signInWithCode(code, 'iPhone');
    expect(account.email).toBe('mert@acme.example');
    expect(token).not.toBe(s.token);
    expect((await s.account(token).spaces()).map((space) => space.name)).toEqual(['Acme']);
    expect(await s.account(s.token).deviceCodeUsed(code)).toEqual({ device: 'iPhone' });
    expect(await refusal(s.account().signInWithCode(code, 'Another'))).toMatchObject({ status: 410, code: 'code-used' });
  });

  it('runs out after ten minutes, and with the sign-in of the device that made it', async () => {
    const s = await start();
    const first = await s.account(s.token).deviceCode();
    s.later(10 * 60 * 1000 + 1);
    expect(await refusal(s.account().signInWithCode(first.code, 'iPhone'))).toMatchObject({ status: 410, code: 'code-expired' });
    const second = await s.account(s.token).deviceCode();
    await s.account(s.token).signOut();
    expect(await refusal(s.account().signInWithCode(second.code, 'iPhone'))).toMatchObject({ status: 410, code: 'code-expired' });
  });

  it('is made only on a device that is signed in, and another account does not see it', async () => {
    const s = await start();
    expect(await refusal(s.account().deviceCode())).not.toBeNull();
    expect(await refusal(s.account().deviceCodeInfo('nothing'))).toMatchObject({ status: 404, code: 'no-code' });
    const { link } = await s.account(s.token).invite('sp-k7f3m2qa');
    const joined = await s.account().accept(link.split('/').pop()!, { name: 'Ayla', email: 'ayla@acme.example', password: 'another password', person: 'p-ayla-0001', device: 'Mac' });
    const { code } = await s.account(s.token).deviceCode();
    expect(await refusal(s.account(joined.token).deviceCodeUsed(code))).toMatchObject({ status: 404 });
  });
});

describe('joining as someone with an account', () => {
  it('makes no account for an email that has none', async () => {
    const s = await start();
    const { link } = await s.account(s.token).invite('sp-k7f3m2qa');
    const input = { name: '', email: 'typo@acme.example', password: 'another password', person: 'p-typo-0001', device: 'Mac' };
    expect(await refusal(s.account().accept(link.split('/').pop()!, { ...input, known: true }))).toMatchObject({ status: 401, code: 'no-account' });
    expect((await s.account(s.token).people()).map((person) => person.email)).toEqual(['mert@acme.example']);
  });
});
