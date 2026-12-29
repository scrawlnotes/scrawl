import { browse, expect, test } from '../fixtures';

// An attached Markdown file is read in the app, as a note reads; any other opens as it did.
test('a Markdown file in Files opens read in the app, an empty one says so', async ({ app, phone }) => {
  await browse(app, phone);
  await app.getByRole('button', { name: /^Files/ }).first().click();
  const picking = app.waitForEvent('filechooser');
  await app.getByRole('button', { name: /^Upload/ }).first().click();
  await (await picking).setFiles([
    { name: 'README.md', mimeType: 'text/markdown', buffer: Buffer.from('# Setup\n\nRun **pnpm dev** and open the page.\n\n- one\n- two\n') },
    { name: 'empty.markdown', mimeType: 'text/markdown', buffer: Buffer.from('\n') },
  ]);
  await app.getByText('README.md').first().click();
  const shown = app.getByRole('dialog', { name: 'README.md' });
  await expect(shown.getByText('Setup')).toBeVisible();
  // Read, not written: its marks are hidden and nothing can be typed.
  await expect(shown.getByText('Run pnpm dev and open the page.')).toBeVisible();
  await expect(shown.locator('[contenteditable="true"]')).toHaveCount(0);
  if (!phone) {
    const saving = app.waitForEvent('download');
    await shown.getByRole('button', { name: 'Download' }).click();
    expect((await saving).suggestedFilename()).toBe('README.md');
  }
  await shown.getByRole('button', { name: phone ? 'Back' : 'Close', exact: true }).click();
  await expect(shown).toHaveCount(0);
  await app.getByText('empty.markdown').first().click();
  await expect(app.getByRole('dialog', { name: 'empty.markdown' }).getByText('This file is empty.')).toBeVisible();
});
