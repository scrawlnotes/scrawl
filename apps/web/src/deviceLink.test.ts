import { describe, expect, it } from 'vitest';
import { deviceLink, readDeviceLink } from './deviceLink';

const HOME = 'https://app.scrawlnotes.com';

describe('the link that signs another device in', () => {
  it('reads back what it was made of, several servers and one without HTTPS too', () => {
    const codes = [
      { url: 'https://kaan.scrawlnotes.com', code: 'aB-_9' },
      { url: 'http://localhost:8787', code: 'xyz' },
    ];
    const link = deviceLink(codes, HOME);
    expect(link).toBe('https://app.scrawlnotes.com/#device=kaan.scrawlnotes.com/aB-_9,http://localhost:8787/xyz');
    expect(readDeviceLink(link)).toEqual(codes);
    expect(readDeviceLink(` ${link.replace('http://', 'http%3A%2F%2F')}\n`)).toEqual(codes);
    expect(readDeviceLink(link.replace(HOME, 'scrawl://open'))).toEqual(codes);
  });

  it('takes nothing else for one', () => {
    for (const text of ['', 'https://kaan.scrawlnotes.com/join/abc', `${HOME}/#device=`, `${HOME}/#device=nothing`, `${HOME}/#device=a b/c`, `${HOME}/#device=javascript:alert(1)/c`]) expect(readDeviceLink(text)).toEqual([]);
  });
});
