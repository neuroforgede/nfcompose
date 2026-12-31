import { changedValues, differences } from '../src/features/recordChanges.js';
import { grantPresets, grantRows, mergeGrants } from '../src/features/seriesGrants.js';
import { inventory } from '../src/features/storageInventory.js';

import { parseFilter, encodeFilter } from '../src/features/filterDsl.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { AppStore, reduce, initialState } from '../src/appStore.js';
import { ApiClient } from '../src/apiClient.js';
import { rows, url } from '../src/rest.js';
import { schemaFor } from '../src/features/schema.js';
import { ApiError, SessionExpired } from '../src/contract.js';
import { encodePoints } from '../src/features/pointEncoding.js';

Object.defineProperty(globalThis, 'location', { value: new URL('http://localhost:6033/ui/') });

test('state transitions are immutable, unsubscribe works and busy counts cannot underflow', () => {
    const store = new AppStore();
    const previous = store.getState();
    let changes = 0;
    const stop = store.subscribe(() => changes++);
    store.dispatch({ type: 'busy', delta: 1 });
    stop();
    store.dispatch({ type: 'expired' });
    assert.equal(changes, 1);
    assert.deepEqual(previous, initialState());
    assert.equal(store.getState().busyCount, 1);
    assert.equal(reduce(previous, { type: 'busy', delta: -1 }).busyCount, 0);
});

test('both DRF and cursor envelopes preserve typed values', () => {
    const data = [
        {
            id: 1,
            url: '/api/one/',
            identify_dimensions_by_external_id: true,
            external_id: 'one',
            payload: { active: false, amount: 0 },
        },
    ];

    for (const result of [data, { data }, { results: data }]) assert.deepEqual(rows(result), data);

    assert.deepEqual(encodePoints(data, [], true), { batch: data });
});

test('multipart keys follow the Django FormEncode parser', () => {
    const file = new File(['report'], 'report.txt');
    const result = encodePoints(
        [
            {
                identify_dimensions_by_external_id: true,
                external_id: 'A',
                payload: { file, location: 'DE', extra: { n: 2 }, active: false },
            },
        ],
        [{ external_id: 'extra', kind: 'json', name: 'Extra', optional: true }],
        true,
    );
    assert(result instanceof FormData);
    assert.equal((result.get('batch-0.payload.file') as File).name, 'report.txt');
    assert.equal(result.get('batch-0.payload.extra'), '{"n":2}');
    assert.equal(result.get('batch-0.payload.active'), 'false');
    assert.equal(result.get('batch-0.identify_dimensions_by_external_id'), 'true');
});

test('pagination cannot forward a request to an external origin or non-API path', () => {
    assert.throws(() => url('https://other.invalid/api/'));
    assert.throws(() => url('/api/../admin/'));
    assert.deepEqual(url('/api/', { external_id: ['A', 'B'] }).searchParams.getAll('external_id'), [
        'A',
        'B',
    ]);
});

test('a permission failure preserves the Django response and does not sign out an active user', async (t) => {
    const client = new ApiClient();
    t.mock.method(globalThis, 'fetch', async () =>
        Response.json({ detail: 'Forbidden by Django' }, { status: 403 }),
    );
    const session = t.mock.method(client, 'session', async () => ({ username: 'test' }));
    await assert.rejects(client.list('/api/'), /403 · Forbidden by Django/);
    session.mock.mockImplementation(async () => null);
    await assert.rejects(client.list('/api/'), SessionExpired);
});

test('Web Components have no transport, store or feature imports', () => {
    const directory = new URL('../../src/components/', import.meta.url);

    for (const file of readdirSync(directory)) {
        const source = readFileSync(new URL(file, directory), 'utf8');
        assert.doesNotMatch(source, /\bfetch\(|\.innerHTML|from ['"]\.\.\/(?!types\.js)/, file);
    }
});

test('series fields use structured metadata and fall back only for denied schema reads', async () => {
    const series = {
        float_facts: '/float/',
        string_facts: '/string/',
        data_point_structure: {
            payload: {
                temp: "required value for float ('Legacy label')",
                room: "optional value for string ('Room name')",
            },
        },
    };

    const fields = await schemaFor(series, async (path) => {
        if (path === '/string/') throw new ApiError(403, 'Denied');
        return [{ external_id: 'temp', name: 'Temperature', optional: false }];
    });

    assert.deepEqual(fields, [
        { external_id: 'temp', kind: 'float', name: 'Temperature', optional: false },
        { external_id: 'room', kind: 'string', name: 'Room name', optional: true },
    ]);

    const failure = new ApiError(500, 'Unavailable');
    await assert.rejects(
        schemaFor(series, async () => {
            throw failure;
        }),
        failure,
    );
});

test('only the entry point imports the HTTP implementation', () => {
    const source = new URL('../../src/', import.meta.url);

    for (const file of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
        if (!file.endsWith('.ts') || file === 'main.ts' || file === 'apiClient.ts') continue;
        assert.doesNotMatch(
            readFileSync(new URL(file, source), 'utf8'),
            /apiClient\.js|\bfetch\(/,
            file,
        );
    }
});

const filterFields: import('../src/types.js').SchemaField[] = [
    { optional: false, external_id: 'weight', name: 'Weight', kind: 'float' },
    { optional: false, external_id: 'ready', name: 'Ready', kind: 'boolean' },
    { optional: false, external_id: 'code', name: 'Code', kind: 'string' },
    { optional: false, external_id: 'file', name: 'File', kind: 'file' },
];

test('the builder preserves DSL grouping, null checks, booleans and lists containing commas', () => {
    const source = {
        weight: { $gte: 0, $lt: 5 },
        $not: { $or: [{ ready: false }, { code: { $prefix: 'Z' } }] },
        code: { $ne: null, $nin: ['A,B', 'C'] },
    };

    const encoded = encodeFilter(parseFilter(source, filterFields));
    assert.deepEqual(encoded, {
        $and: [
            { weight: { $gte: 0 } },
            { weight: { $lt: 5 } },
            { $not: { $or: [{ ready: { $eq: false } }, { code: { $prefix: 'Z' } }] } },
            { code: { $ne: null } },
            { code: { $nin: ['A,B', 'C'] } },
        ],
    });
    assert.deepEqual(encodeFilter(parseFilter(encoded, filterFields)), encoded);
});

test('unsupported fields, wrong operand types and excessive nesting never silently drop filters', () => {
    for (const invalid of [
        { weight: { $prefix: '3' } },
        { weight: { $in: 1 } },
        { ready: { $in: [true, 'false'] } },
        { file: null },
        { unknown: 1 },
        { $and: [] },
        { $or: [{ weight: 1 }, {}] },
    ]) {
        assert.throws(() => parseFilter(invalid, filterFields));
    }

    let nested: Record<string, unknown> = { weight: 0 };
    for (let depth = 0; depth < 10; depth++) nested = { $not: nested };
    assert.doesNotThrow(() => parseFilter(nested, filterFields));
    assert.throws(() => parseFilter({ $not: nested }, filterFields), /10 levels/);
});

test('membership allows empty lists for both operators', () => {
    for (const operator of ['$in', '$nin']) {
        const expression = { weight: { [operator]: [] } };
        assert.deepEqual(encodeFilter(parseFilter(expression, filterFields)), {
            $and: [expression],
        });
    }
});

test('list membership preserves the DSL across cursors', async () => {
    const original = JSON.stringify({ weight: { $nin: [0, 3] } });
    const path = url('/api/records/', { filter: original });

    const next = url(path, { last: 'cursor' });
    assert.equal(next.searchParams.get('filter'), original);
    assert.equal(next.searchParams.get('last'), 'cursor');
});

test('shared SQL reports count physical objects once and link only visible series by UUID', () => {
    const id = 'f616def9-4aba-48f2-aeb6-9957f827449a';
    const current = '_mat_' + id + '_long_name';
    const history = '_mfhist_' + id + '_long_n';
    const backend = {
        backend_type: 'DYNAMIC_SQL',
        schema_name: 'example',
        tables: [current, 'orders'],
        views: ['orders'],
        materialized_views: ['daily'],
    };

    const report = {
        'StorageBackendType.DYNAMIC_SQL_NO_HISTORY': backend,
        'StorageBackendType.DYNAMIC_SQL_MATERIALIZED_FLAT_HISTORY': {
            ...backend,
            tables: [current, history],
        },
    };
    const [schema] = inventory(report, [
        { id, name: 'Order items', external_id: 'order', url: '/api/order/' },
    ]);
    assert.equal(schema.modes.length, 2);
    assert.equal(schema.objects.length, 4);
    assert.deepEqual(
        schema.objects.map((item) => item.kind),
        ['Current records', 'Record history', 'Materialized view', 'View'],
    );
    assert.equal(schema.objects[1].title, 'Order items');

    const restricted = inventory(report, [])[0].objects.filter((item) => item.name.includes(id));
    assert(restricted.every((item) => !item.series && item.title === 'long_name'));
});

test('series grants only expose choices offered by the permission endpoint', () => {
    const choices = [
        'dataseries.ds_get_data_point',
        'dataseries.ds_patch_data_point',
        'dataseries.storage_backend_data',
    ];
    const rows = grantRows(choices);

    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, 'Records');
    assert.deepEqual(rows[0].codes.filter(Boolean), choices.slice(0, 2));
});

test('editing a grant preserves unrelated permissions and concurrent changes to untouched fields', () => {
    const view = 'dataseries.ds_get_data_series';
    const records = 'dataseries.ds_get_data_point';
    const edit = 'dataseries.ds_patch_data_point';
    const storage = 'dataseries.storage_backend_data';
    const selections = new Map([
        [view, true],
        [records, false],
        [edit, true],
    ]);

    // Another administrator removed view and granted storage while the form was open.
    const updated = mergeGrants([records, storage], [view, records], selections);
    assert.deepEqual(updated, [storage, edit]);
});

test('presets include only available grants and preserve the reader scope', () => {
    const choices = ['dataseries.ds_get_data_series', 'dataseries.ds_get_data_point'];
    assert.deepEqual(grantPresets(choices), [{ title: 'Reader', codes: choices }]);
    assert.deepEqual(grantPresets([choices[0]]), []);
});

test('record changes preserve nullable values and exclude untouched structured values', () => {
    const before = {
        zero: 0,
        active: false,
        metadata: { a: 1 },
        date: '2025-01-01T10:11:12.123456',
        note: 'test',
    };
    const after = { ...before, metadata: { a: 1 }, note: null };
    assert.deepEqual(changedValues(before, after), { note: null });
    assert.deepEqual(differences(before, after, []), [
        { key: 'note', label: 'note', before: 'test', after: null },
    ]);
});
