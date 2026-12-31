import { openPage } from '../components/pages.js';
import { can } from './access.js';
import { check } from '../components/inputs.js';
import { div, details, label, notify } from '../components/dom.js';
import { url } from '../rest.js';
import type { Workflow } from './context.js';
import type { Forms } from './forms.js';
import type { Resources } from './resources.js';
import type { Series } from '../types.js';

export function maintenance(
    { api, metadata }: Workflow,
    { edit, fields, control, remove, pretty }: Forms,
    tiles: Resources['tiles'],
) {
    async function run(title: string, path: string, warning?: string) {
        const spec = await metadata(path, 'POST');
        // Never submit an ambiguous cutoff for irreversible cleanup.
        if (spec.older_than) spec.older_than = { ...spec.older_than, required: true };
        const form = await fields(spec);
        const confirm = check('I understand this permanently deletes data.');
        confirm.box.required = true;
        openPage(
            title,
            div('stack', warning && div('warning', warning), form.view, warning && confirm),
            async () => {
                const data = await api(path, 'POST', form.read());

                if (data) {
                    openPage(title, details(data));
                } else notify('Request accepted');
            },
            title,
            !!warning,
        );
    }

    function sql(ds: Series) {
        const opts = [
            'full_history',
            'include_versions',
            'payload_as_json',
            'identify_dimensions_by_external_id',
        ].map((k) => [k, check(label(k))] as const);
        const time = control('Point in time', 'datetime');
        openPage(
            'Generate SQL',
            div(
                'stack',
                opts.map(([, c]) => c),
                time.view,
            ),
            async () => {
                const query = Object.fromEntries(opts.map(([k, c]) => [k, c.box.checked]));
                openPage(
                    'Cube SQL',
                    details(await api(url(ds.cube_sql, { ...query, point_in_time: time.read() }))),
                );
            },
            'Generate',
        );
    }

    function operations(ds: Series, reload: () => void) {
        return div(
            'stack',
            details({
                storage: pretty(ds.backend),
                locked: ds.locked,
                allow_extra_fields: ds.allow_extra_fields,
                last_modified_at: ds.last_modified_at,
            }),
            tiles([
                can(ds, 'data_series', 'PATCH') && [
                    'Edit series',
                    'Name, storage and retention',
                    'pencil',
                    () => edit('Edit series', ds.url, reload, ds),
                ],
                can(ds, 'cube_sql') && [
                    'Cube SQL',
                    'Generate a SQL query',
                    'file-text',
                    () => sql(ds),
                ],
                can(ds, 'create_view', 'POST') && [
                    'Create view',
                    'Publish a database view',
                    'table-2',
                    () => run('Create view', ds.create_view),
                ],
                can(ds, 'prune_history', 'POST') && [
                    'Prune history',
                    'Remove old record versions',
                    'history',
                    () =>
                        run(
                            'Prune history',
                            ds.prune_history,
                            'This permanently deletes old record versions.',
                        ),
                ],
                can(ds, 'prune_metamodel', 'POST') && [
                    'Prune metadata',
                    'Clean up the metamodel',
                    'columns-3',
                    () =>
                        run(
                            'Prune metadata',
                            ds.prune_meta_model,
                            'This permanently removes old metadata.',
                        ),
                ],
                can(ds, 'truncate_data_series', 'POST') && [
                    'Delete all records',
                    'Remove all records',
                    'trash-2',
                    () =>
                        run(
                            'Delete all records',
                            ds.truncate,
                            'Remove all records in ' + ds.name + '? This action cannot be undone.',
                        ),
                ],
                can(ds, 'data_series', 'DELETE') && [
                    'Delete series',
                    'Remove this series',
                    'trash-2',
                    () => remove('series ' + ds.name, ds.url, () => (location.hash = 'series')),
                ],
            ]),
        );
    }

    return { operations };
}
