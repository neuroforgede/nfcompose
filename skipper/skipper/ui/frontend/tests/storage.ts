import type { Page } from 'playwright';
import assert from 'node:assert/strict';

export async function verifyStorage(
    page: Page,
    series: { id: string; name: string; data_points: string },
) {
    const open = page.getByRole('link', { name: 'Storage', exact: true });
    await open.click();

    const browser = page.locator('.storage-browser');
    const search = browser.getByRole('searchbox');
    await search.fill(series.id);
    assert.equal(await browser.locator('tbody tr').count(), 2);
    assert.equal(await page.locator('dialog[open], main pre').count(), 0);

    const history = browser.getByRole('row').filter({ hasText: 'Record history' });
    await history.getByRole('link', { name: series.name }).click();
    await page.waitForURL((url) => url.hash.startsWith('#series/' + series.id + '/history/'));
    await page.getByText('0 records', { exact: true }).waitFor();

    await open.click();
    await browser.getByRole('button', { name: /^Views/ }).click();
    await browser.getByRole('heading', { name: 'Views' }).waitFor();
    await page.getByTitle('Refresh').click();
    await browser.locator('button[aria-pressed=true]').filter({ hasText: 'Views' }).waitFor();

    await page.getByRole('link', { name: 'Deleted series' }).click();
    const cutoff = page.getByLabel('Deleted before (UTC)');
    await cutoff.fill('2099-01-01T00:00');
    const response = page.waitForResponse(
        (result) =>
            result.url().endsWith('/api/dataseries/prune/dataseries/') &&
            result.request().method() === 'POST',
    );

    await page.getByRole('button', { name: 'Preview' }).click();
    assert.equal((await response).request().postDataJSON().accept, false);
    await page.getByRole('heading', { name: 'Deletion preview' }).waitFor();

    const confirm = page.getByRole('button', { name: 'Permanently delete' });
    if (await confirm.count()) assert(await confirm.isDisabled());
    await cutoff.fill('2000-01-01T00:00');
    assert.equal(await confirm.count(), 0);
    assert.equal(await page.locator('dialog[open], main pre').count(), 0);
    console.log('Storage search, linked history, view selection and cleanup preview passed.');
}
