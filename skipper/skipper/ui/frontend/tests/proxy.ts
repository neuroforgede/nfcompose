import type { APIRequestContext } from 'playwright';
import { baseURL, django } from './local.js';
import { request } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Local fixture only. Every HTTP operation below goes directly through Skipper.
const auth = '/api/common/auth/';
const path = '/api/dataseries/dataseries/';
const id = 'test_' + Date.now();
const password = randomUUID();
const otherName = 'other_' + id;

const anonymous = await request.newContext({ baseURL });
const admin = await request.newContext({ baseURL });
const observer = await request.newContext({ baseURL });
const other = await request.newContext({ baseURL });

async function csrf(client: APIRequestContext) {
    const value = await (await client.get(auth + 'csrftoken/')).json();
    return { 'X-CSRFToken': value.csrftoken };
}

async function login(client: APIRequestContext, username: string, password: string) {
    const headers = await csrf(client);
    const result = await client.post(auth + 'login/', {
        headers,
        form: { username, password, next: '/ui/' },
        maxRedirects: 0,
    });
    assert.equal(result.status(), 302);
    assert.equal((await (await client.get(auth + 'check/')).json()).username, username);
}

interface CreatedResource {
    url: string;
}

interface TestSeries extends CreatedResource {
    id: string;
    data_points: string;
    data_points_bulk: string;
    permission_user: string;
}

interface TestUser extends CreatedResource {
    id: number;
    groups: string[];
    fully_qualified: string;
    permissions: string;
}

interface TestEngine extends CreatedResource {
    secret: string;
    access: string;
}

async function write(
    client: APIRequestContext,
    method: string,
    url: string,
    data: unknown,
    status: number,
) {
    const res = await client.fetch(url, { method, headers: await csrf(client), data });
    assert.equal(
        res.status(),
        status,
        method + ' ' + url + ' ' + res.status() + ' ' + (await res.text()).slice(0, 200),
    );
    if (status !== 204) return res.json();
}

const clean: string[] = [];

async function create<T extends CreatedResource = CreatedResource>(
    url: string,
    data: unknown,
): Promise<T> {
    const obj = await write(admin, 'POST', url, data, 201);
    clean.unshift(obj.url);
    return obj;
}

try {
    await login(admin, 'nf', 'nf');
    const ds = await create<TestSeries>(path, { name: id, external_id: id });
    const group = await create(auth + 'group/', { name: id });
    const user = await create<TestUser>(auth + 'user/', {
        username: id,
        password,
        groups: [group.url],
    });
    assert.deepEqual(user.groups, [group.url]);
    const engine = await create<TestEngine>('/api/flow/engine/', {
        external_id: id,
        upstream: 'http://nodered.local:1880/',
    });
    const endpoint = await create<CreatedResource & { path: string }>('/api/flow/httpendpoint/', {
        engine: engine.url,
        path: '/api/flow/impl/' + id,
        external_id: id,
        method: 'GET',
        public: false,
    });
    django(`
from django.core.management import call_command
call_command('create_tenant', name='uitestother', upsert=True)
call_command('create_user', tenant='uitestother', username='${otherName}', password='${password}', superuser=True)
`);
    await login(other, otherName, password);
    await login(observer, user.fully_qualified, password);
    const storage = '/api/dataseries/storage/data/';
    const cleanup = '/api/dataseries/prune/dataseries/';
    const preview = { older_than: '2000-01-01T00:00Z', accept: false };

    assert.equal((await anonymous.get(storage)).status(), 403);
    assert.equal((await observer.get(storage)).status(), 403);
    const report = await admin.get(storage);
    assert.equal(report.status(), 200);
    assert((await report.text()).includes(ds.id));

    const separate = await other.get(storage);
    assert.equal(separate.status(), 200);
    assert(!(await separate.text()).includes(ds.id));

    await write(
        admin,
        'PUT',
        user.permissions,
        { user_permissions: ['dataseries.storage_backend_data'] },
        200,
    );
    assert.equal((await observer.get(storage)).status(), 200);
    await write(observer, 'POST', cleanup, preview, 403);
    await write(admin, 'POST', cleanup, preview, 200);
    await write(admin, 'PUT', user.permissions, { user_permissions: [] }, 200);

    const denied = await anonymous.get(path);
    assert.equal(denied.status(), 403);
    assert.match((await denied.json()).detail, /credentials/i);
    assert.equal(
        (await admin.post(ds.data_points, { data: { external_id: 'missing_csrf' } })).status(),
        403,
    );

    for (const url of [ds.url, ds.data_points, engine.url, engine.secret, endpoint.url]) {
        assert.equal((await admin.get(url)).status(), 200, url);
        assert.equal((await observer.get(url)).status(), 403, url);
        assert.equal((await other.get(url)).status(), 404, url);
    }

    assert.equal((await (await other.get(path)).json()).count, 0);
    await write(observer, 'PUT', engine.secret, { secret: randomUUID() }, 403);
    await write(other, 'DELETE', engine.secret, undefined, 404);
    const secret = randomUUID();
    await write(admin, 'PUT', engine.secret, { secret }, 200);
    await write(admin, 'DELETE', engine.secret, undefined, 204);
    assert.notEqual((await (await admin.get(engine.secret)).json()).secret, secret);

    const point = { external_id: 'first', payload: {} };
    await write(anonymous, 'POST', ds.data_points, point, 403);
    await write(other, 'POST', ds.data_points, point, 404);
    await write(observer, 'POST', ds.data_points, point, 403);
    await write(admin, 'POST', ds.data_points, point, 201);
    await write(observer, 'POST', ds.data_points_bulk, { batch: [point] }, 403);
    await write(other, 'POST', ds.data_points_bulk, { batch: [point] }, 404);
    await write(
        admin,
        'POST',
        ds.data_points_bulk,
        { batch: [{ ...point, external_id: 'second' }] },
        201,
    );
    const read = ['dataseries.ds_get_data_series', 'dataseries.ds_get_data_point'];
    await write(admin, 'PUT', user.permissions, { user_permissions: read }, 200);
    assert.equal((await (await observer.get(path)).json()).count, 0);
    await write(admin, 'PUT', ds.permission_user + user.id + '/', { user_permissions: read }, 200);
    const capabilities = ds.url + '?include_capabilities=true';
    assert.equal((await anonymous.get(capabilities)).status(), 403);
    assert.equal((await other.get(capabilities)).status(), 404);
    assert.equal((await (await admin.get(ds.url)).json()).capabilities, undefined);
    const privileged = (await (await admin.get(capabilities)).json()).capabilities;
    assert(privileged.data_point.includes('PATCH'));
    const reader = (await (await observer.get(capabilities)).json()).capabilities;
    assert.deepEqual(reader.data_point, ['GET']);
    assert.deepEqual(reader.data_point_bulk, []);
    assert.deepEqual(reader.permission, []);
    assert.equal((await observer.get(ds.data_points)).status(), 200);
    await write(observer, 'POST', ds.data_points, { external_id: 'denied', payload: {} }, 403);
    await write(observer, 'DELETE', ds.url, undefined, 403);
    assert.equal((await admin.get(engine.access)).status(), 200);
    const redirect = await observer.get(engine.access, { maxRedirects: 0 });
    assert.equal(redirect.status(), 302);
    assert(redirect.headers().location.includes('/api/common/auth/login/'));
    assert.equal((await observer.get(endpoint.path, { maxRedirects: 0 })).status(), 403);
    console.log(
        'Anonymous, CSRF, tenant isolation, object grants, method checks and engine access passed.',
    );
} finally {
    django(`from django.contrib.auth.models import User
User.objects.filter(username='${otherName}').delete()`);

    for (const url of clean) await write(admin, 'DELETE', url, undefined, 204);

    for (const client of [anonymous, admin, observer, other]) await client.dispose();
}
