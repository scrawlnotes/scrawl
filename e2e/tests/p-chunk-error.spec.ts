import { browse, expect, test } from '../fixtures';

// When a web deploy replaces hashed chunks and Cloudflare's SPA fallback serves 200 text/html for
// an old chunk URL, opening a lazy screen must not blank the app or auto-reload over open edits:
// it shows a non-destructive "New version ready" notice with a Reload button.
test('a missing lazy chunk returning SPA HTML shows a Reload notice without blanking the app', async ({ app, phone }) => {
  await app.route(/\/(?:src\/Help\.tsx|assets\/Help-[^/]+\.js)(?:\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><body>SPA fallback</body></html>' }),
  );
  await browse(app, phone);
  await app.getByRole('button', { name: 'Help', exact: true }).first().click();
  if (phone) await app.getByRole('button', { name: 'Task lists', exact: true }).first().click();

  await expect(app.getByText('New version ready').first()).toBeVisible({ timeout: 10_000 });
  await expect(app.getByRole('button', { name: 'Reload', exact: true }).first()).toBeVisible();
  // The app shell itself stays alive (never blanked).
  if (phone) await expect(app.getByRole('navigation', { name: 'Places' })).toBeVisible();
  else await expect(app.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
});
