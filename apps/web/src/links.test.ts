import { expect, test, vi } from 'vitest';
import association from '../public/.well-known/apple-app-site-association?raw';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn() }));
const { appLink } = await import('./links');

const home = 'https://app.scrawlnotes.com';

test('a link to a conversation, an invite or a meeting opens in the app, and nothing else does', () => {
  expect(appLink(`${home}/?chat=${encodeURIComponent('scrawl:chat/https%3A%2F%2Fa.test/r1')}`)).toEqual({ kind: 'chat', href: 'scrawl:chat/https%3A%2F%2Fa.test/r1' });
  expect(appLink(`${home}/?chat=x&accept=c1`)).toEqual({ kind: 'chat', href: 'x', accept: 'c1' });
  expect(appLink(`${home}/?join=${encodeURIComponent('https://a.test/join/abc')}`)).toEqual({ kind: 'join', link: 'https://a.test/join/abc' });
  expect(appLink(`${home}/meet#a.test/abc`)).toEqual({ kind: 'meet', hash: '#a.test/abc' });
  expect(appLink('https://app.scrawlwork.com/meet#a.test/abc')).toEqual({ kind: 'meet', hash: '#a.test/abc' });
  // A code from another device, and what a computer's browser opens the desktop app with.
  expect(appLink(`${home}/#device=a.test/x1`)).toEqual({ kind: 'join', link: `${home}/#device=a.test/x1` });
  expect(appLink('scrawl://open#device=a.test/x1')).toEqual({ kind: 'join', link: 'scrawl://open#device=a.test/x1' });
  expect(appLink(`scrawl://open?join=${encodeURIComponent('https://a.test/join/abc')}`)).toEqual({ kind: 'join', link: 'https://a.test/join/abc' });
  expect(appLink('scrawl://elsewhere?join=x')).toBeNull();
  // A sign-in that began in Safari ends there; another address is not the app's.
  for (const other of [`${home}/`, `${home}/onedrive?code=1`, `${home}/?code=1&state=2`, `${home}/meet`, 'https://evil.test/?join=x', 'http://app.scrawlnotes.com/?chat=x', 'scrawl-test://x', 'no'])
    expect(appLink(other)).toBeNull();
});

test("Apple's file is JSON and names the app", () => {
  const file = JSON.parse(association);
  expect(file.applinks.details[0].appIDs).toEqual(['ZDTWBUUYUS.app.scrawlnotes']);
});
