import { describe, expect, it } from 'vitest';
import { answer } from './index';

const env = {
  GOOGLE_CLIENT_ID: 'id',
  ASSETS: { fetch: (async (request: Request) => new Response(`file ${new URL(request.url).pathname}`)) as typeof fetch },
};
const get = async (path: string) => answer(new Request(`https://app.scrawlnotes.com${path}`), env);

describe('an address that is not a file', () => {
  it('opens the app', async () => {
    expect(await (await get('/onedrive?code=c')).text()).toBe('file /');
    expect(await (await get('/meet')).text()).toBe('file /');
  });

  it('is not there when it is a built file’s, and the browser keeps no answer for it', async () => {
    const response = await get('/assets/gone-2.js');
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('goes to the sign-ins when it is theirs', async () => {
    expect((await get('/google/token')).status).toBe(403);
  });
});
