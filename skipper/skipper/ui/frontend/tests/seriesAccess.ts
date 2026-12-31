import type { Page } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'playwright';
import { baseURL } from './local.js';

const auth = '/api/common/auth/';

async function token(client: import('playwright').APIRequestContext) {
    const { csrftoken } = await (await client.get(auth + 'csrftoken/')).json();
    return { 'X-CSRFToken': csrftoken };
}

export async function verifySeriesAccess(
    page: Page,
    series: { id: string; name: string; data_points: string },
) {
    const admin = page.request;
    const reader = await request.newContext({ baseURL });
    const username = 'reader_' + Date.now();
    const password = randomUUID();
    const access = page.locator('.series-access');
    const button = (name: string) => access.getByRole('button', { name, exact: true });
    const box = (name: string) => access.getByRole('checkbox', { name, exact: true });
    const row = access.getByRole('row').filter({ hasText: username });
    let user: { username: string; fully_qualified: string; url: string } | undefined;

    try {
        await page.locator('nav').getByText('Data series').click();
        await page.getByPlaceholder('Search series by name').fill(series.name);
        await page.getByText('1 series', { exact: true }).waitFor();
        await page
            .getByRole('row')
            .filter({ hasText: series.name })
            .getByRole('link', { name: 'Permissions' })
            .click();

        await button('New tenant user').click();
        await access.getByLabel('Username').fill(username);
        await access.getByLabel('Password').fill(password);

        const created = page.waitForResponse(
            (response) =>
                response.request().method() === 'POST' && response.url().endsWith(auth + 'user/'),
        );
        await button('Create user').click();
        user = await (await created).json();
        assert(user);
        assert.equal(user.username, username);

        await row.getByText('Configure').click();
        await access.getByText('Add a permission preset').click();
        await button('Reader').click();
        assert(await box('View · Records').isChecked());
        await button('Save series permissions').click();
        await row.getByText('2', { exact: true }).waitFor();

        await reader.post(auth + 'login/', {
            headers: await token(reader),
            form: { username: user.fully_qualified, password, next: '/ui/' },
        });
        assert.equal(
            (await (await reader.get(auth + 'check/')).json()).username,
            user.fully_qualified,
        );
        assert.equal((await reader.get(series.data_points)).status(), 403);

        await row.getByText('Global permissions').click();
        await box('View · Data series').check();
        await box('View · Records').check();
        await button('Save global permissions').click();
        await row.waitFor();
        assert.equal((await reader.get(series.data_points)).status(), 200);
        const sample = await admin.post(series.data_points, {
            headers: await token(admin),
            data: { external_id: 'reader_sample', payload: { weight: 5, ready: true } },
        });
        assert.equal(sample.status(), 201);
        const restricted = await page
            .context()
            .browser()!
            .newPage({ baseURL, storageState: await reader.storageState() });

        try {
            await restricted.goto('/ui/#series/' + series.id + '/records/');
            await restricted.getByText('reader_sample', { exact: true }).click();
            await restricted.getByText('Read only', { exact: true }).waitFor();
            if (process.env.UI_SCREENSHOTS) {
                await restricted.screenshot({ path: process.env.UI_SCREENSHOTS + '/reader.png' });
            }

            for (const title of [
                'New record',
                'Bulk actions',
                'Settings',
                'Permissions',
                'Save changes',
                'Delete',
            ]) {
                assert.equal(
                    await restricted.locator('main').getByText(title, { exact: true }).count(),
                    0,
                );
            }
        } finally {
            await restricted.close();
            await admin.delete((await sample.json()).url, { headers: await token(admin) });
        }

        await row.getByText('Configure').click();
        await access.getByText('Review saved access and missing grants').click();
        await access.getByText(/View · Records .*Granted at both levels/).waitFor();
        if (process.env.UI_SCREENSHOTS) {
            await page.screenshot({
                path: process.env.UI_SCREENSHOTS + '/access.png',
                fullPage: true,
            });
        }
        assert(await box('View · Data series').isChecked());
        await box('View · Records').uncheck();
        await access.getByText('Advanced').click();
        await access.getByLabel('Use the partial update method').check();
        await button('Save series permissions').click();
        await row.getByText('1', { exact: true }).waitFor();
        assert.equal((await reader.get(series.data_points)).status(), 403);
        console.log(
            'Tenant user creation, direct grants, separate global permissions and revocation passed.',
        );
    } finally {
        if (user?.url) await admin.delete(user.url, { headers: await token(admin) });
        await reader.dispose();
    }
}
