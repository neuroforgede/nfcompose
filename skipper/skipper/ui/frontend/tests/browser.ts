import { verifyRecords } from './records.js';
import { verifySeriesAccess } from './seriesAccess.js';
import { verifyStorage } from './storage.js';
import { verifyLoading } from './loading.js';
import { baseURL, django } from './local.js';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
const context = await browser.newContext({ baseURL });
const page = await context.newPage();
const series = '/api/dataseries/dataseries/';
const id = 'uitest_' + Date.now();
const errors: Error[] = [];
page.on('pageerror', (e) => errors.push(e));
page.setDefaultTimeout(7500);

const button = (name: string) => page.getByRole('button', { name, exact: true }).last();
const text = (name: string) =>
    page.getByText(name, { exact: true }).filter({ visible: true }).last();
const task = page.locator('main.task-page:visible');
page.on('dialog', async (popup) => {
    errors.push(new Error('Unexpected browser prompt: ' + popup.message()));
    await popup.dismiss();
});
const editor = page.locator('.inline-page:visible > .panel');
const enter = (name: string, value: string) => editor.getByLabel(name).fill(value);
const fill = (name: string, value: string) => task.getByLabel(name).fill(value);
const signIn = async () => {
    await page.locator('.login').getByLabel('Username').fill('nf');
    await page.locator('.login').getByLabel('Password').fill('nf');
    await button('Sign in').click();
    await page.locator('.login').waitFor({ state: 'detached' });
};

async function addField(type: string, externalId: string, name: string, optional = false) {
    await button('New field').click();
    await task.getByLabel('Field type').selectOption(type);
    await fill('External ID', externalId);
    await fill('Name', name);
    if (optional) await task.getByLabel('Optional').check();
    await button('Create field').click();
    await text(name).waitFor();
}

interface SeriesFixture {
    url: string;
    name: string;
    external_id: string;
    id: string;
    data_points: string;
}

let created: SeriesFixture | undefined;

try {
    await page.goto('/#storage/');
    assert.equal(new URL(page.url()).pathname, '/ui/login/');
    assert.equal(await page.locator('#nf-session').count(), 0);
    await page.getByLabel('Username').fill('nf');
    await page.getByLabel('Password').fill('invalid-password');
    await button('Sign in').click();
    await page.getByRole('alert').waitFor();
    assert.equal(await page.getByLabel('Username').inputValue(), 'nf');

    await signIn();
    await page.locator('nf-shell').waitFor();
    assert.equal(new URL(page.url()).hash.split('?')[0], '#storage/');
    const modules = await page.locator('nav h4').allTextContents();
    assert.deepEqual(modules, ['Dataseries', 'Flow', 'Common', 'Core', 'Health', 'Task', 'Debug']);
    await page.locator('header').getByText('Dataseries').waitFor();
    await page.locator('nav').getByText('Data series').click();
    await page.evaluate(async () => {
        await document.fonts.ready;
    });
    assert.equal(await page.evaluate(() => document.fonts.check('16px Inter')), true);
    assert(
        await page
            .locator('nav svg use')
            .first()
            .evaluate((node) => (node as SVGUseElement).getBBox().width > 0),
    );
    assert.equal(await page.locator('nav a[href*="/licensing/"]').count(), 0);
    await button('About NF Compose').click();
    assert.equal(
        await task.getByText('License', { exact: true }).getAttribute('href'),
        '/api/common/licensing/',
    );
    assert.equal(
        await task.getByText('Open source licenses').getAttribute('href'),
        '/api/common/licensing/oss/',
    );
    await task.getByRole('button', { name: /^Back/ }).click();

    await button('New series').click();
    await button('Create').click();
    await task.locator('.validation-message').first().waitFor();
    await fill('External ID', 'invalid id');
    await fill('Name', id);
    await button('Create').click();
    await task.locator('[role=alert]').waitFor();
    assert.equal(await task.getByLabel('Name').inputValue(), id);
    await fill('External ID', id);
    const response = page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith(series),
    );
    await button('Create').click();
    created = (await (await response).json()) as SeriesFixture;
    assert.equal(created.external_id, id);
    await text('Schema').click();
    await addField('float', 'weight', 'Weight (kg)');
    await addField('boolean', 'ready', 'Ready');
    await addField('file', 'doc', 'Document', true);
    await text('Records').click();
    await button('New record').click();
    await enter('External ID', 'sample');
    await enter('Weight', '3.5');
    await editor.getByLabel('Ready').selectOption('true');
    await editor.getByLabel('Document').setInputFiles({
        name: 'sample.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('NF sample'),
    });

    // Expire only this browser's session. The stale cookie stays in the browser.
    const session = (await context.cookies()).find((cookie) => cookie.name === 'skipper-session');
    assert.match(session!.value, /^[a-z0-9]{32}$/);
    django(`
from django.contrib.sessions.models import Session
from django.utils import timezone
session = Session.objects.get(session_key='${session!.value}')
session.expire_date = timezone.now()
session.save(update_fields=['expire_date'])
`);

    await button('Create record').click();
    await text('Session expired').waitFor();
    assert.equal(await page.locator('nf-shell').isVisible(), false);
    assert.equal(await page.locator('dialog').count(), 0);
    await signIn();
    assert.equal(await editor.getByLabel('Weight').inputValue(), '3.5');
    await button('Create record').click();
    await text('sample').waitFor();
    assert.equal(
        await (await context.request.get((await text('Download').getAttribute('href'))!)).text(),
        'NF sample',
    );
    await text('sample').click();
    await text('Edit record · sample').waitFor();
    assert.equal(await page.locator('dialog').count(), 0);
    await enter('Weight', '123');
    await button('Cancel').click();
    await button('Discard changes').click();
    await text('3.5').waitFor();
    await text('sample').click();
    await enter('Weight', '4.75');
    await button('Save changes').click();
    await text('4.75').waitFor();
    await button('Bulk actions').click();
    await button('Enter multiple records').click();
    await enter('External ID', 'second');
    await enter('Weight', '2.1');
    await editor.getByLabel('Ready').selectOption('false');
    await button('Submit batch').click();
    await text('Batch submitted').waitFor();
    await button('Back to records').click();
    await text('second').waitFor();
    await button('Filters').click();
    await button('Add condition').click();
    await page.getByPlaceholder('Value').fill('2.1');
    await button('Apply').click();
    await text('1 record').waitFor();
    await page.reload();
    await text('1 record').waitFor();
    await button('Filters').click();
    assert.equal(await page.getByPlaceholder('Value').inputValue(), '2.1');
    await button('Add group').click();
    await button('Add condition').click();
    await page.getByLabel('Field', { exact: true }).last().selectOption('ready');
    await page.getByLabel('Value', { exact: true }).last().selectOption('false');
    await button('Edit DSL').click();
    const dsl = page.getByLabel('Filter DSL (JSON)');
    assert.deepEqual(JSON.parse(await dsl.inputValue()), {
        $and: [{ weight: { $eq: 2.1 } }, { $or: [{ ready: { $eq: false } }] }],
    });

    await dsl.fill('{"weight":{"$prefix":"2"}}');
    await button('Use builder').click();
    await text('Weight (kg) does not support $prefix.').waitFor();
    assert.equal(await dsl.inputValue(), '{"weight":{"$prefix":"2"}}');

    await dsl.fill(
        JSON.stringify({
            weight: { $gte: 2, $lt: 5 },
            $or: [{ ready: true }, { $not: { weight: { $in: [2.1, 6] } } }],
        }),
    );
    await button('Apply').click();
    await text('sample').waitFor();
    await button('Use builder').click();
    assert.equal(await page.locator('.filter-condition').count(), 4);
    await button('Apply').click();
    await page.reload();
    await text('1 record').waitFor();
    await text('sample').waitFor();
    await button('Filters').click();
    assert.equal(await page.locator('.filter-condition').count(), 4);
    await button('Reset').click();
    await text('2 records').waitFor();
    await button('Bulk actions').click();
    await button('Import CSV').click();
    await editor.getByLabel('CSV file').setInputFiles({
        name: 'bad.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('external_id,payload.weight,payload.ready\ninvalid,bad,true\n'),
    });
    await editor.getByText(/expected a number/).waitFor();
    await editor.getByLabel('CSV file').setInputFiles({
        name: 'data.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('external_id,payload.weight,payload.ready\nthird,6.3,true\n'),
    });
    await editor.getByText(/Ready for server validation/).waitFor();
    if (process.env.UI_SCREENSHOTS) {
        await page.screenshot({ path: process.env.UI_SCREENSHOTS + '/import.png', fullPage: true });
    }
    await button('Import').click();
    await text('Import submitted').waitFor();
    await button('Back to records').click();
    await text('third').waitFor();
    await text('History').click();
    await button('Filters').click();
    await button('Edit DSL').click();
    await dsl.fill('{"weight":{"$nin":[2.1,6.3]}}');
    await button('Apply').click();
    await text('1 record').waitFor();
    await text('sample').click();
    await text('Versions').waitFor();
    await editor.locator('tr.changed').filter({ hasText: 'Weight' }).waitFor();
    if (process.env.UI_SCREENSHOTS) {
        await page.screenshot({
            path: process.env.UI_SCREENSHOTS + '/comparison.png',
            fullPage: true,
        });
    }
    await button('Back to records').click();
    await text('Settings').click();
    await text('Cube SQL').click();
    await button('Generate').click();
    await task.getByText(/SELECT/).waitFor();
    await task.getByRole('button', { name: /^Back/ }).click();
    await text('Delete all records').click();
    await task.getByLabel('I understand this permanently deletes data.').check();
    await button('Delete all records').click();
    await text('Request accepted').waitFor();
    await text('Records').click();
    await text('0 records').waitFor();
    await page.locator('nav').getByText('Data series').click();
    await page.getByPlaceholder('Search series by name').fill(id);
    await page.waitForURL('**/*name=' + id + '*');
    await text('1 series').waitFor();
    await verifyLoading(page, series, created.id);
    await verifyStorage(page, created);
    await verifySeriesAccess(page, created);
    await verifyRecords(page);

    for (const [module, name] of [
        ['Flow', 'Engines'],
        ['Flow', 'HTTP endpoints'],
        ['Common', 'Tenant users'],
        ['Common', 'Groups'],
        ['Core', 'System users'],
        ['Core', 'Tenants'],
        ['Health', 'Subsystems'],
    ]) {
        const section = page.locator('nav section').filter({ hasText: module });
        await section.getByText(name, { exact: true }).click();
        await page.locator('header').getByText(module, { exact: true }).waitFor();
        await page.getByText(/\d+ (entry|entries)/).waitFor();
    }

    // A child editor returns to the same detail, then the original list.
    await page.locator('nav').getByText('System users').click();
    const users = page.locator('main:visible tbody tr');
    await users.first().click();
    const title = await task.locator('h2').first().innerText();
    await button('Edit').click();
    await task.getByLabel('Email').fill('draft@example.org');
    await button('Cancel').click();
    await button('Keep editing').click();
    assert.equal(await task.getByLabel('Email').inputValue(), 'draft@example.org');
    await button('Cancel').click();
    await button('Discard changes').click();
    assert.equal(await task.locator('h2').first().innerText(), title);
    await button('Back to System users').click();
    await users.first().waitFor();
    assert.equal(await page.locator('dialog, [role=dialog]').count(), 0);

    await button('Sign out').click();
    await button('Sign in').waitFor();
    assert.equal(new URL(page.url()).pathname, '/ui/login/');
    if (process.env.UI_SCREENSHOTS) {
        await page.screenshot({ path: process.env.UI_SCREENSHOTS + '/login.png' });
    }
    assert.equal((await context.request.get(series)).status(), 403);
    assert.deepEqual(errors, []);
    console.log(
        'Chromium session, validation, schema, multipart, edit, bulk, history, lists and logout passed.',
    );
} catch (e) {
    console.error(page.url(), (await page.locator('body').innerText()).slice(-500), errors);
    throw e;
} finally {
    if (created?.url) {
        if ((await context.request.get(series)).status() === 403) await signIn();
        const { csrftoken } = await (
            await context.request.get('/api/common/auth/csrftoken/')
        ).json();
        await context.request.delete(created.url, { headers: { 'X-CSRFToken': csrftoken } });
    }
    await browser.close();
}
