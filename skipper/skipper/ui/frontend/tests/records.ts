import type { Page } from 'playwright';
import assert from 'node:assert/strict';

export async function verifyRecords(page: Page) {
    const api = page.request;

    async function headers() {
        return {
            'X-CSRFToken': (await (await api.get('/api/common/auth/csrftoken/')).json()).csrftoken,
        };
    }

    async function create(path: string, data: unknown) {
        const result = await api.post(path, { headers: await headers(), data });
        assert.equal(result.status(), 201, (await result.text()).slice(0, 200));
        return result.json();
    }

    const series: { id: string; url: string; data_points_bulk: string } = await create(
        '/api/dataseries/dataseries/',
        {
            name: 'Warehouse readings',
            external_id: 'records_' + Date.now(),
        },
    );
    const stamp = '2025-03-20T12:34:56.123456';
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const form = page.locator('.inline-page form');
    const notes = form.getByLabel('Notes');
    const first = page.locator('nf-table tbody tr').first();

    try {
        for (const [type, external_id, name] of [
            ['timestamp', 'measured', 'Measured'],
            ['string', 'notes', 'Notes'],
            ['float', 'temp', 'Temperature'],
        ]) {
            await create(series.url + type + 'fact/', { external_id, name, optional: true });
        }

        await create(series.data_points_bulk, {
            batch: Array.from({ length: 13 }, (_, i) => ({
                external_id: 'warehouse-' + i,
                payload: { measured: stamp + 'Z', notes: 'Original', temp: i },
            })),
        });
        await page.goto('/ui/#series/' + series.id + '/records/');
        await page.getByText('13 records', { exact: true }).waitFor();
        const size = page.locator('nf-list .panel select').last();
        await size.selectOption('10');
        await page.waitForURL(/pagesize=10/);
        await button('Next').click();
        await page.waitForURL(/last=/);
        await page.waitForFunction(
            () => document.querySelectorAll('nf-table tbody tr').length === 3,
        );
        const id = await first.locator('td').first().innerText();
        await first.click();
        await notes.waitFor();
        assert.match(page.url(), /record=/);
        await page.reload();
        await notes.fill('Draft');
        await page.getByRole('link', { name: 'Schema', exact: true }).click();
        await button('Keep editing').click();
        await page.waitForURL(/record=/);
        assert.equal(await notes.inputValue(), 'Draft');
        const sent = page.waitForRequest((r) => r.method() === 'PATCH');
        await button('Save changes').click();
        const change = await sent;
        assert.deepEqual(change.postDataJSON().payload, { notes: 'Draft' });
        await page.getByText('Draft', { exact: true }).waitFor();
        assert.match(page.url(), /last=/);
        assert(await button('Previous').isEnabled());
        assert.equal(await first.locator('td').first().innerText(), id);
        const stored = async () => (await (await api.get(change.url())).json()).payload;
        assert.equal((await stored()).measured, stamp);
        await first.click();
        await notes.fill('Unsaved');
        const concurrent = await api.patch(change.url(), {
            headers: await headers(),
            data: { payload: { notes: 'From colleague' } },
        });
        assert(concurrent.ok());
        await button('Save changes').click();
        await form.getByText(/Nothing was overwritten/).waitFor();
        assert.equal((await stored()).notes, 'From colleague');
        if (process.env.UI_SCREENSHOTS) {
            await page.screenshot({ path: process.env.UI_SCREENSHOTS + '/conflict.png' });
        }
        assert.equal(await notes.inputValue(), 'Unsaved');
        await button('Cancel').click();
        await button('Discard changes').click();
        await button('Filters').click();
        await button('Edit DSL').click();
        await page.getByLabel('Filter DSL (JSON)').fill('{"temp":{"$gt":42}}');
        await button('Check expression').click();
        await page.locator('.dsl-preview .dsl-key').first().waitFor();
        await button('Format JSON').click();
        assert.match(await page.getByLabel('Filter DSL (JSON)').inputValue(), /\n/);
        await size.selectOption('25');
        await page.waitForURL(/pagesize=25/);
        assert(!page.url().includes('filter='));
        await page.getByLabel('Filter DSL (JSON)').fill('');
        await page.getByText('Columns', { exact: true }).click();
        await page.getByRole('checkbox', { name: 'Notes' }).check();
        await button('Apply').click();
        await page.waitForURL(/include_in_payload=notes/);
        await page
            .locator('nf-table th')
            .filter({ hasText: 'Measured' })
            .waitFor({ state: 'detached' });
        assert.equal(await page.locator('nf-table th').count(), 4);
        await page.getByText('Saved views', { exact: true }).click();
        await page.getByPlaceholder('Name this view').fill('Inspector notes');
        await button('Save current view').click();
        await page.getByPlaceholder('Name this view').fill('Inspector notes');
        await button('Save current view').click();
        await button('Keep existing').click();
        await button('Save current view').click();
        await button('Replace view').click();
        await button('Reset').click();
        await page.locator('nf-table th').filter({ hasText: 'Measured' }).waitFor();
        await page.getByLabel('Saved and recent views').selectOption({ label: 'Inspector notes' });
        await button('Load view').click();
        await page
            .locator('nf-table th')
            .filter({ hasText: 'Measured' })
            .waitFor({ state: 'detached' });
        await button('Filters').click();
        await first.getByRole('checkbox').check();
        await button('Copy selected IDs (1)').waitFor();
        await button('Clear selection').click();
        assert.equal(await first.getByRole('checkbox').isChecked(), false);
        if (process.env.UI_SCREENSHOTS) {
            await page.locator('#feedback').waitFor({ state: 'hidden' });
            await page.screenshot({ path: process.env.UI_SCREENSHOTS + '/records-updated.png' });
        }
        await page.setViewportSize({ width: 390, height: 844 });
        assert(await page.getByLabel('Series section').isVisible());
        assert(
            await page
                .locator('nf-table .scroll')
                .evaluate((el) => el.scrollWidth <= el.clientWidth),
        );
        if (process.env.UI_SCREENSHOTS) {
            await page.screenshot({ path: process.env.UI_SCREENSHOTS + '/mobile-records.png' });
        }
        console.log(
            'Precision, drafts, conflicts, pagination, links, projection and mobile records passed.',
        );
    } finally {
        await page.setViewportSize({ width: 1280, height: 800 });
        await api.delete(series.url, { headers: await headers() });
    }
}
