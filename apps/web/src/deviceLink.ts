// The link that signs another device of the person's in (design/join-once.md): a code from each
// server this one is signed in to, `#device=kaan.scrawlnotes.com/<code>,…`. They are in the part of
// the address a browser sends to no server.

/** A code on a server, by the server's address. */
export interface DeviceCode {
  url: string;
  code: string;
}

export const deviceLink = (codes: readonly DeviceCode[], home: string) => `${home}/#device=${codes.map(({ url, code }) => `${url.replace(/^https:\/\//, '')}/${code}`).join(',')}`;

/** The codes of such a link, or none when it is not one. */
export function readDeviceLink(link: string): DeviceCode[] {
  const given = /#device=(.+)$/.exec(link.trim())?.[1];
  if (!given) return [];
  return given.split(',').flatMap((each) => {
    const part = each.replace(/%3A/gi, ':').replace(/%2F/gi, '/');
    const [, address, code] = /^(.+)\/([A-Za-z0-9_-]+)$/.exec(part) ?? [];
    try {
      const url = new URL(/^https?:\/\//.test(address ?? '') ? address! : `https://${address ?? ''}`);
      return url.pathname === '/' && code ? [{ url: url.origin, code }] : [];
    } catch {
      return [];
    }
  });
}
