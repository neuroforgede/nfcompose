import type { Page } from 'playwright';
import assert from 'node:assert/strict';

// Hold one real proxy response until the loading state has been inspected.
async function whileLoading(
    page: Page,
    path: string,
    start: () => Promise<unknown>,
    inspect: () => Promise<void>,
) {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
        release = resolve;
    });

    await page.route(
        (url) => url.pathname === path,
        async (route) => {
            const response = await route.fetch();
            await pending;
            await route.fulfill({ response });
        },
        { times: 1 },
    );

    try {
        await start();
        await page.waitForFunction(
            () => {
                const indicator = document.querySelector('.activity:not([hidden])');
                return indicator && getComputedStyle(indicator).opacity === '1';
            },
            null,
            { timeout: 5000 },
        );
        await inspect();
    } finally {
        release();
    }

    await page.locator('.activity').waitFor({ state: 'hidden' });
}

export async function verifyLoading(page: Page, series: string, detail: string) {
    const count = page.getByText('1 series', { exact: true });
    const footer = page.locator('nf-list .panel > .bar');
    const placeholder = page.locator('.table-region .loading');
    const list = page.locator('nf-list');
    let position!: Awaited<ReturnType<typeof footer.boundingBox>>;

    // A failed initial request must leave a retryable list, not a stuck spinner.
    await page.route(
        (url) => url.pathname === series,
        (route) => route.abort(),
        { times: 1 },
    );
    await page.reload();
    await list.getByRole('alert').waitFor();
    assert.equal(await placeholder.isVisible(), false);
    assert.equal(await list.getAttribute('aria-busy'), 'false');
    assert.equal(await page.getByText('No results').count(), 0);

    await whileLoading(
        page,
        series,
        () => page.getByTitle('Refresh').click(),
        async () => {
            assert.equal(await list.getAttribute('aria-busy'), 'true');
            await placeholder.waitFor();
            assert.equal(await page.getByText('No results').count(), 0);
            position = await footer.boundingBox();
        },
    );

    await count.waitFor();
    assert.deepEqual(await footer.boundingBox(), position);
    const row = await page.locator('tbody tr').elementHandle();
    assert(row);

    await page.emulateMedia({ reducedMotion: 'reduce' });

    await whileLoading(
        page,
        series,
        () => page.getByTitle('Refresh').click(),
        async () => {
            assert.equal(await count.isVisible(), true);
            assert.equal(await placeholder.isVisible(), false);
            assert.equal(await row.isVisible(), true);
            assert.deepEqual(await footer.boundingBox(), position);
            const animation = await page
                .locator('.activity')
                .evaluate((node) => getComputedStyle(node, '::before').animationName);
            assert.equal(animation, 'none');
        },
    );

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    assert(await row.evaluate((node) => node.isConnected));

    await whileLoading(
        page,
        series + detail + '/',
        () => row.click(),
        async () => {
            assert.equal(await page.locator('main').getAttribute('aria-busy'), 'true');
            assert.equal(await row.isVisible(), true);
            assert.deepEqual(await footer.boundingBox(), position);
        },
    );

    await page.getByRole('button', { name: 'New record' }).waitFor();
    await page.getByText('0 records', { exact: true }).waitFor();

    // A delayed tab response cannot replace a more recent navigation.
    await whileLoading(
        page,
        series + detail + '/',
        () => page.getByRole('link', { name: 'Schema' }).click(),
        async () => {
            await page.getByRole('link', { name: 'API tokens' }).click();
            await page.getByRole('heading', { name: 'API tokens' }).waitFor();
        },
    );
    assert.equal(await page.getByRole('heading', { name: 'API tokens' }).isVisible(), true);
    console.log(
        'Loading, retry, stable refresh, reduced motion and interrupted navigation passed.',
    );
}
