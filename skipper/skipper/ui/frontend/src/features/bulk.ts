import { previewCsv } from './csvImport.js';
import { can } from './access.js';
import { btn, bar, div, el, muted, details } from '../components/dom.js';
import type { InlinePage } from '../components/inlineWorkspace.js';
import { check, field, input, select } from '../components/inputs.js';
import type { SchemaField, Series, RecordInput } from '../types.js';
import type { Workflow } from './context.js';
import { encodePoints } from './pointEncoding.js';

function resultSummary(result: Record<string, unknown>, count: number, background: boolean) {
    const ids = result.created_external_ids;
    const message = background
        ? 'Submitted for background processing. Completion has not been confirmed.'
        : Array.isArray(ids)
          ? ids.length + ' records returned by the server.'
          : 'Server accepted the request.';
    return div(
        'stack',
        el('strong', '', count + ' submitted'),
        message,
        background && el('a', { href: '#queues/', className: 'link' }, 'View task queues'),
        Array.isArray(ids) && ids.length
            ? el(
                  'details',
                  '',
                  el('summary', '', 'Record IDs'),
                  el(
                      'ul',
                      '',
                      ids.map((id) => el('li', '', String(id))),
                  ),
              )
            : null,
    );
}

type EntryForm = (
    ds: Series,
    schema: SchemaField[],
) => {
    view: HTMLElement;
    read(): RecordInput;
};

export function createBulkMenu(
    api: Workflow['api'],
    pointForm: EntryForm,
    present: InlinePage,
    address: (key: string) => void,
) {
    function batch(ds: Series, schema: SchemaField[], done: () => void) {
        const list = div('stack');
        const forms = new Map<HTMLElement, ReturnType<typeof pointForm>>();
        const asyncBox = check('Process in background (without files)');

        function add() {
            const form = pointForm(ds, schema);
            const section = el(
                'fieldset',
                '',
                bar(
                    el('strong', '', 'Record'),
                    btn(
                        'Remove',
                        () => {
                            forms.delete(section);
                            section.remove();
                        },
                        'x',
                        'square',
                    ),
                ),
                form.view,
            );
            list.append(section);
            forms.set(section, form);
        }

        add();
        present(
            'Bulk entry',
            div('stack', list, btn('Add another record', add, 'plus'), asyncBox),
            async () => {
                if (!forms.size) throw Error('Add a record first.');

                const body = encodePoints(
                    [...forms.values()].map((f) => f.read()),
                    schema,
                    true,
                );
                const result = await api(ds.data_points_bulk, 'POST', body, {
                    'X-Bulk-Data-Point-Async': String(asyncBox.box.checked),
                });
                done();
                present(
                    'Batch submitted',
                    resultSummary(
                        result,
                        forms.size,
                        asyncBox.box.checked && !(body instanceof FormData),
                    ),
                );
            },
            'Submit batch',
        );
    }

    function csv(ds: Series, schema: SchemaField[], done: () => void) {
        const file = input('', 'file');
        file.accept = '.csv';
        file.required = true;
        const separator = select(
            [
                ['comma', 'Comma'],
                ['semicolon', 'Semicolon'],
            ],
            'comma',
            null,
        );
        const asyncBox = check('Process in background');

        const preview = previewCsv(file, separator, schema, ds.allow_extra_fields);

        function template() {
            const header = [
                'external_id',
                ...schema
                    .filter((f) => !['file', 'image'].includes(f.kind))
                    .map((f) => 'payload.' + f.external_id),
            ];
            const href = URL.createObjectURL(
                new Blob([header.join(separator.value === 'comma' ? ',' : ';') + '\n']),
            );
            el('a', { href, download: 'records.csv' }).click();
            setTimeout(() => URL.revokeObjectURL(href), 1000);
        }

        present(
            'Import CSV',
            div(
                'stack',
                field('Separator', separator),
                btn('Download column template', template, 'download'),
                muted('Keep the header row. Use bulk entry for records containing uploads.'),
                field('CSV file', file),
                preview.view,
                asyncBox,
            ),
            async () => {
                const prepared = preview.read();
                const result = await api(ds.data_points_bulk, 'POST', prepared.file, {
                    'Content-Type':
                        separator.value === 'comma'
                            ? 'text/csv-json-formencode'
                            : 'text/csv-semicolon-json-formencode',
                    'X-Bulk-Data-Point-Async': String(asyncBox.box.checked),
                });
                done();
                present(
                    'Import submitted',
                    resultSummary(result, prepared.count, asyncBox.box.checked),
                );
            },
            'Import',
        );
    }

    function bulkMenu(ds: Series, schema: SchemaField[], done: () => void, mode = 'menu') {
        if (!can(ds, 'data_point_bulk', 'POST') && !can(ds, 'check_external_ids', 'POST')) return;
        if (can(ds, 'data_point_bulk', 'POST')) {
            if (mode === 'csv') return csv(ds, schema, done);
            if (mode === 'batch') return batch(ds, schema, done);
        }
        address('menu');
        present(
            'Bulk actions',
            div(
                'stack',
                can(ds, 'data_point_bulk', 'POST') &&
                    btn(
                        'Enter multiple records',
                        () => {
                            address('batch');
                            batch(ds, schema, done);
                        },
                        'plus',
                    ),
                can(ds, 'data_point_bulk', 'POST') &&
                    btn(
                        'Import CSV',
                        () => {
                            address('csv');
                            csv(ds, schema, done);
                        },
                        'upload',
                    ),
                can(ds, 'check_external_ids', 'POST') &&
                    btn(
                        'Check external IDs',
                        () => {
                            const ids = el('textarea', { required: true, rows: 6 });
                            present(
                                'Check external IDs',
                                field('One ID per line', ids),
                                async () => {
                                    const result = await api(
                                        ds.data_point_validate_external_ids,
                                        'POST',
                                        {
                                            external_ids: ids.value
                                                .split('\n')
                                                .map((x) => x.trim())
                                                .filter(Boolean),
                                        },
                                    );
                                    present('Existing IDs', details(result));
                                },
                                'Check',
                            );
                        },
                        'search',
                    ),
            ),
        );
    }

    return bulkMenu;
}
