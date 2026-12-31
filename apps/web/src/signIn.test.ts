import { expect, test, vi } from 'vitest';

vi.mock('./storage', () => ({ isTauri: true, isIosApp: true }));
vi.stubGlobal('window', { location: { search: '' }, addEventListener: () => undefined });
vi.stubGlobal('sessionStorage', { getItem: () => null });
const { codeFrom } = await import('./cloud');

test("the iPhone's sign-in takes the code from the address it came back to, only for its own state", () => {
  expect(codeFrom('msauth.app.scrawlnotes://auth?code=a%2Fb&state=s1', 's1')).toBe('a/b');
  expect(codeFrom('com.googleusercontent.apps.1-x:/oauth?state=s1&code=c#', 's1')).toBe('c');
  expect(() => codeFrom('msauth.app.scrawlnotes://auth?code=a&state=other', 's1')).toThrow('different state');
  expect(() => codeFrom('msauth.app.scrawlnotes://auth', 's1')).toThrow();
  expect(() => codeFrom('msauth.app.scrawlnotes://auth?error=server_error&error_description=Try%20later%0Atrace&state=s1', 's1')).toThrow(/^Try later$/);
  expect(() => codeFrom('com.googleusercontent.apps.1-x:/oauth?error=access_denied&state=s1', 's1')).toThrow('Cancelled');
});
