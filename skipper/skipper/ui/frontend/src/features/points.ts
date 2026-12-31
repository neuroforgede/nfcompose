import { workspaceLinks } from './workspaceLinks.js';
import { recordTools } from './recordTools.js';
import { can } from './access.js';
import { recordEditor, identify } from './recordEditor.js';
import { displayValue, timeline } from './recordHistory.js';
import { inlineWorkspace, type InlinePage } from '../components/inlineWorkspace.js';
import { types } from './schema.js';
import { createBulkMenu } from './bulk.js';

import { pointFilters } from './pointFilters.js';
import { div, row, bar, btn, muted, failure, details, link, icon } from '../components/dom.js';

import type { Workflow } from './context.js';
import { exact } from './context.js';
import { url, rows } from '../rest.js';
import type { Entity, Series, SchemaField, Collection } from '../types.js';
import type { Columns } from '../components/table.js';
import type { Forms } from './forms.js';

export type Points = ReturnType<typeof createPoints>;

export function createPoints({ api, listing, username }: Workflow, forms: Forms) {
    const { picker, remove } = forms;
    const { pointForm, editPoint } = recordEditor(api, forms);

    function value(f: SchemaField, v: unknown, present: InlinePage) {
        if (f.reference && v != null) {
            return btn(
                String(v),
                async () => {
                    const result = await api<Collection>(
                        url(f.reference + 'datapoint/', { external_id: v, ...identify }),
                    );
                    const x = rows(result)[0];
                    if (!x) throw Error('Linked record unavailable');
                    present('Linked record · ' + x.external_id, details(x.payload));
                },
                'link',
                'ghost purple',
            );
        }

        if (['file', 'image'].includes(f.kind) && /^https?:\/\//.test(String(v))) {
            return link('Download', String(v), 'download');
        }

        return displayValue(v);
    }

    function records(ds: Series, schema: SchemaField[], history = false) {
        const scope = JSON.stringify(['nf-views', username(), ds.id, history]);
        const filters = pointFilters(schema, history, picker, scope);

        function saved(savedId?: string) {
            close();
            if (savedId) tools.markSaved(savedId);
            root.refresh();
        }

        const actions: HTMLElement[] = [];
        if (!history) {
            if (can(ds, 'data_point_bulk', 'POST') || can(ds, 'check_external_ids', 'POST')) {
                actions.push(btn('Bulk actions', () => bulkMenu(ds, schema, reload), 'upload'));
            }
            if (can(ds, 'data_point', 'POST')) {
                actions.push(btn('New record', create, 'plus', 'primary'));
            }
        }

        const tools = recordTools(scope);

        function column(f: SchemaField): Columns[number] {
            return [
                row(icon(types[f.kind] ?? 'type'), f.name),
                (item) => value(f, item.payload?.[f.external_id], present),
            ];
        }

        function cols(): Columns {
            return [
                ['External ID', tools.identifier],
                ...filters.visible().map(column),
                ['Updated (UTC)', (item) => displayValue(item.point_in_time)],
            ];
        }

        const { root, reload } = listing(
            history ? ds.history_data_points : ds.data_points,
            cols,
            open,
            {
                filters: exact('external_id'),
                actions,
                unit: 'records',
                query: { count: true, ...identify, include_versions: history },
                custom: filters,
            },
        );

        const { view, present, close } = inlineWorkspace(root, 'Back to records');
        root.classList.add('records-list');
        tools.attach(root);
        const links = workspaceLinks(view);
        const detail = links.get('record');
        const base = history ? ds.history_data_points : ds.data_points;

        function create() {
            links.open('new', 'record');
            editPoint(present, ds, schema, saved);
        }

        if (!history) {
            root.addEventListener(
                'list-ready',
                () => {
                    if (links.get('new') === 'record' && can(ds, 'data_point', 'POST')) create();
                    else if (links.get('bulk')) bulkMenu(ds, schema, reload, links.get('bulk')!);
                },
                { once: true },
            );
        }
        if (detail && /^[a-z0-9-]+$/i.test(detail)) {
            root.addEventListener(
                'list-ready',
                () => {
                    const path = base + detail + '/';
                    void open(
                        { url: path, history_url: path, id: detail, external_id: '' },
                        true,
                    ).catch(failure);
                },
                { once: true },
            );
        }
        const bulkMenu = createBulkMenu(api, pointForm, present, (key) => links.open('bulk', key));

        async function open(item: Entity, restoring = false) {
            function address() {
                if (!restoring) links.open('record', String(item.id));
            }

            if (!history) {
                const point = await api(url(item.url, identify));
                if (!root.isConnected || root.hidden) return;
                address();
                if (can(ds, 'data_point', 'PATCH') || can(ds, 'data_point', 'PUT')) {
                    editPoint(present, ds, schema, saved, point);
                } else {
                    present(
                        'Record · ' + point.external_id,
                        div(
                            'stack',
                            bar(muted('Read only'), displayValue(point.point_in_time)),

                            schema.map((f) =>
                                bar(
                                    muted(f.name),
                                    value(f, point.payload?.[f.external_id], present),
                                ),
                            ),
                            can(ds, 'data_point', 'DELETE') &&
                                btn(
                                    'Delete',
                                    () => remove('record ' + point.external_id, point.url, saved),
                                    'trash-2',
                                    'red',
                                ),
                        ),
                    );
                }

                return;
            }

            const x = await api(
                url(item.history_url!, {
                    ...identify,
                    include_versions: true,
                    point_in_time: filters.applied().point_in_time,
                }),
            );

            const body = div(
                'stack',
                details({ external_id: x.external_id, updated_utc: displayValue(x.point_in_time) }),
                schema.map((f) =>
                    bar(muted(f.name), value(f, x.payload?.[f.external_id], present)),
                ),
                details(
                    Object.fromEntries(
                        Object.entries(x.payload ?? {}).filter(
                            ([k]) => !schema.some((f) => f.external_id === k),
                        ),
                    ),
                ),
            );

            if (!root.isConnected || root.hidden) return;
            address();
            if (x.versions) {
                body.append(
                    timeline(x, schema, (at) =>
                        api(url(x.history_url!, { ...identify, point_in_time: at })),
                    ),
                );
            }

            present('Record · ' + x.external_id, body);
        }

        return view;
    }

    return { records };
}
