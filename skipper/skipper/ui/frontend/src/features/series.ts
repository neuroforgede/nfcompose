import { openPage } from '../components/pages.js';
import { seriesAccess } from './seriesAccess.js';
import { maintenance } from './maintenance.js';
import {
    el,
    div,
    row,
    bar,
    btn,
    label,
    muted,
    loading,
    notify,
    details,
    show,
    icon,
    errorText,
} from '../components/dom.js';
import { field, select } from '../components/inputs.js';
import type { Workflow } from './context.js';

import { can, canManage } from './access.js';
import { series, url } from '../rest.js';
import type { Entity, Series, SchemaField, Kind } from '../types.js';
import type { Columns } from '../components/table.js';
import type { Forms } from './forms.js';

import type { Points } from './points.js';
import { types, fieldKey, schemaFor } from './schema.js';
import type { Resources } from './resources.js';

export function createSeries(
    workflow: Workflow,
    forms: Forms,
    { resource, tiles }: Resources,
    { records }: Points,
) {
    const { api, metadata, listing } = workflow;
    const { edit, fields, remove, pretty } = forms;
    const { operations } = maintenance(workflow, forms, tiles);

    function catalog() {
        const backend = select(
            [
                ['DYNAMIC_SQL_MATERIALIZED_FLAT_HISTORY', 'SQL with history'],
                ['DYNAMIC_SQL_NO_HISTORY', 'SQL without history'],
            ],
            null,
            'All storage types',
        );
        const cols: Columns = [
            ['Name', (x) => row(div('badge', icon('database')), el('strong', '', x.name))],
            ['External ID', (x) => el('span', 'mono', x.external_id)],
            [
                'Fields',
                (x) => Object.keys((x as Series).data_point_structure?.payload ?? {}).length,
            ],
            ['Storage', (x) => el('span', 'pill', pretty(x.backend))],
            ['Last modified', (x) => show(x.last_modified_at)],
        ];

        if (workflow.administrator()) {
            cols.push([
                'Access',
                (item) =>
                    el(
                        'a',
                        { href: '#series/' + item.id + '/permissions/', className: 'link' },
                        icon('shield-check'),
                        'Permissions',
                    ),
            ]);
        }

        const open = (x: Entity) => (location.hash = 'series/' + x.id + '/');

        const add = btn('New series', () => edit('New series', series, open), 'plus', 'primary');
        if (!workflow.administrator()) {
            // Individual access links remain available inside each permitted workspace.
            add.hidden = true;
            void metadata(series, 'POST')
                .then(() => {
                    add.hidden = false;
                })
                .catch(() => {
                    // Without creation metadata there is no form to offer.
                    add.hidden = true;
                });
        }
        return listing(series, cols, open, {
            filters: [
                ['name', 'Name', 'Search series by name'],
                ['external_id', 'External ID'],
            ],
            custom: {
                view: div('filters', field('Storage', backend)),
                read: () => ({ backend: backend.value }),
                restore: (query) => (backend.value = String(query.backend ?? '')),
                reset: () => (backend.value = ''),
            },
            unit: 'series',
            actions: [add],
        }).root;
    }

    function structure(ds: Series, reload: () => void) {
        function add() {
            const kind = select(Object.keys(types), 'string', null);
            const slot = div('stack field-options', loading('Loading fields…'));
            let form: Awaited<ReturnType<typeof fields>> | null;
            let version = 0;

            async function change() {
                const id = ++version;
                form = null;
                slot.inert = true;
                slot.setAttribute('aria-busy', 'true');

                try {
                    const next = await fields(
                        await metadata(String(ds[fieldKey(kind.value as Kind)]), 'POST'),
                    );

                    if (id === version) {
                        form = next;
                        slot.replaceChildren(next.view);
                    }
                } catch (e) {
                    if (id === version) slot.replaceChildren(div('error', errorText(e)));
                } finally {
                    if (id === version) {
                        slot.inert = false;
                        slot.setAttribute('aria-busy', 'false');
                    }
                }
            }

            kind.onchange = change;
            change();
            openPage(
                'New field',
                div('stack', field('Field type', kind), slot),
                async () => {
                    if (!form) return false;
                    await api(String(ds[fieldKey(kind.value as Kind)]), 'POST', form.read());
                    notify('Field created');
                    reload();
                },
                'Create field',
            );
        }

        const cols: Columns<SchemaField> = [
            [
                'Field',
                (f) => row(div('badge', icon(types[f.kind] ?? 'type')), el('strong', '', f.name)),
            ],
            ['External ID', (f) => el('span', 'mono', f.external_id)],
            ['Type', (f) => label(f.kind)],
            ['Required', (f) => show(!f.optional)],
            [
                'Reference',
                (f) =>
                    f.reference
                        ? btn(
                              'View series',
                              () =>
                                  (location.hash =
                                      'series/' +
                                      new URL(f.reference!).pathname.split('/').at(-2) +
                                      '/'),
                              'link',
                              'ghost purple',
                          )
                        : muted('—'),
            ],
        ];

        function open(f: SchemaField) {
            if (!f.url) return notify('Field details unavailable', true);

            const done = () => {
                d.close();
                reload();
            };
            const d = openPage(
                f.name,
                div(
                    'stack',
                    details({
                        type: f.kind,
                        external_id: f.external_id,
                        optional: f.optional,
                        modified: f.last_modified_at,
                    }),
                    row(
                        can(ds, 'structure_element', 'PATCH') &&
                            btn(
                                'Edit field',
                                () => edit('Edit field', f.url!, done, { ...f }),
                                'pencil',
                            ),
                        can(ds, 'structure_element', 'DELETE') &&
                            btn(
                                'Delete',
                                () => remove('field ' + f.name, f.url!, done),
                                'trash-2',
                                'red',
                            ),
                    ),
                ),
            );
        }

        // Adapt the nine unpaginated DRF collections to the shared list controller.
        const fieldFor = (row: Entity) => row.field as SchemaField;

        return listing(
            ds.url,
            cols.map(([title, render]) => [title, (item) => render(fieldFor(item))]),
            (item) => open(fieldFor(item)),
            {
                unit: 'fields',
                actions: can(ds, 'structure_element', 'POST')
                    ? [btn('New field', add, 'plus', 'primary')]
                    : [],
                filters: [
                    ['name', 'Name', 'Search fields by name'],
                    ['external_id', 'External ID', 'Search by external ID'],
                    ['kind', 'Type', 'Search by type'],
                ],
                localRows: async () =>
                    (await schemaFor(ds, api)).map((field) => {
                        return {
                            ...field,
                            field,
                            id: field.id ?? field.external_id,
                            url: field.url ?? field.external_id,
                        };
                    }),
            },
        ).root;
    }

    async function workspace(id: string, tab = 'records', reload: () => void) {
        if (!/^[a-f0-9-]{36}$/.test(id)) throw Error('Invalid series identifier');
        const ds = await api<Series>(url(series + id + '/', { include_capabilities: true }));
        if (!ds.capabilities)
            throw Error('Series access information is unavailable. Update the Skipper backend.');

        const tabs = {
            records: ['Records', 'table-2'],
            schema: ['Schema', 'columns-3'],
            history: ['History', 'history'],
            ...(ds.indexes ? { indexes: ['Indexes', 'list-checks'] } : {}),
            consumers: ['Consumers', 'cable'],
            permissions: ['Permissions', 'shield-check'],
            settings: ['Settings', 'settings-2'],
        };
        const available = Object.entries(tabs).filter(([key]) => {
            switch (key) {
                case 'records':
                    return can(ds, 'data_point');
                case 'history':
                    return !!ds.history_data_points && can(ds, 'history_data_point');
                case 'schema':
                case 'indexes':
                    return can(ds, 'structure_element');
                case 'settings':
                    return canManage(ds);
                case 'permissions':
                    return can(ds, 'permission');
                default:
                    return can(ds, 'consumer');
            }
        });
        if (!available.some(([key]) => key === tab)) tab = available[0]?.[0] ?? 'none';
        const mobile = select(
            available.map(([key, [name]]) => [key, name]),
            tab,
            null,
        );
        mobile.className = 'series-switch';
        mobile.setAttribute('aria-label', 'Series section');
        mobile.onchange = () => (location.hash = 'series/' + id + '/' + mobile.value + '/');
        const nav = div(
            'tabs',
            available.map(([k, [name, i]]) =>
                el(
                    'a',
                    { href: '#series/' + id + '/' + k + '/', className: tab === k ? 'active' : '' },
                    icon(i),
                    name,
                ),
            ),
        );
        const content = div('series-content');
        const root = div(
            'stack',
            bar(
                row(
                    div('badge big', icon('database')),
                    div('', el('h1', '', ds.name), muted(ds.external_id)),
                ),
                el('span', 'pill', pretty(ds.backend)),
            ),
            nav,
            mobile,
            content,
        );

        async function load() {
            const schema = ['records', 'history', 'indexes'].includes(tab)
                ? await schemaFor(ds, api)
                : [];

            switch (tab) {
                case 'none':
                    return muted('You can view this series but have no access to its contents.');
                case 'schema':
                    return structure(ds, reload);
                case 'consumers':
                    return resource('consumers', ds.consumers, [], ds.capabilities?.consumer);
                case 'indexes':
                    return resource(
                        'indexes',
                        ds.indexes,
                        schema,
                        ds.capabilities?.structure_element,
                    );
                case 'permissions':
                    return seriesAccess(ds, workflow, forms);
                case 'settings':
                    return operations(ds, reload);
                default:
                    return records(ds, schema, tab === 'history');
            }
        }

        content.replaceChildren(await load());
        return root;
    }

    return { catalog, workspace };
}
