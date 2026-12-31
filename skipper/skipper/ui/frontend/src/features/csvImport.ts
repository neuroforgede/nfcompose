import { bar, div, el, errorText, muted } from '../components/dom.js';
import { field, select } from '../components/inputs.js';
import type { SchemaField } from '../types.js';

function validate(value: string, field: SchemaField) {
    if (value === '') return field.optional ? undefined : 'a value is required';
    switch (field.kind) {
        case 'float':
            if (!Number.isFinite(Number(value))) return 'expected a number';
            break;
        case 'boolean':
            if (!/^(true|false|yes|no|0|1|t|f|on|off|y|n)$/i.test(value)) {
                return 'expected true or false';
            }
            break;
        case 'timestamp':
            if (!Number.isFinite(Date.parse(value))) return 'expected a timestamp';
            break;
        case 'json':
            try {
                JSON.parse(value);
            } catch {
                return 'expected JSON';
            }
    }
}

export function previewCsv(
    file: HTMLInputElement,
    separator: HTMLSelectElement,
    schema: SchemaField[],
    extras: boolean,
) {
    const view = div('stack');
    const fields = schema.filter((f) => !['file', 'image'].includes(f.kind));
    const options: [string, string][] = [
        ['external_id', 'External ID'],
        ...fields.map<[string, string]>((f) => ['payload.' + f.external_id, f.name]),
    ];
    let version = 0;
    let prepared: File | undefined;
    let count = 0;

    async function read() {
        const request = ++version;
        prepared = undefined;
        view.replaceChildren();
        const source = file.files?.[0];
        if (!source) return;
        const delimiter = separator.value === 'comma' ? ',' : ';';
        view.append(muted('Checking CSV…'));

        try {
            const { parse } = await import('csv-parse/browser/esm/sync');
            const [header, ...rows] = parse(await source.text(), {
                delimiter,
                bom: true,
                skip_empty_lines: true,
            });
            if (request !== version) return;
            if (!header || !rows.length) throw Error('Include a header and at least one record.');
            const output = div('stack');
            const mapping = header.map((name) => {
                const match =
                    options.find(([key]) => key === name) ??
                    options.find(([key, label]) => label === name || key === 'payload.' + name);
                const extra = extras && /^payload\.[\w]+$/.test(name) && !match;
                const choices = extra ? [...options, [name, name] as [string, string]] : options;
                const node = select(choices, match?.[0] ?? (extra ? name : null), 'Choose a field');
                node.required = true;
                node.onchange = review;

                return node;
            });

            function review() {
                prepared = undefined;
                const keys = mapping.map((node) => node.value);
                const issues: string[] = [];
                if (keys.includes('')) issues.push('Map each column before importing.');
                if (new Set(keys).size !== keys.length) issues.push('Use each field only once.');
                if (!keys.includes('external_id')) issues.push('Choose an External ID column.');

                for (const f of schema)
                    if (!f.optional && !keys.includes('payload.' + f.external_id)) {
                        issues.push('Missing required field · ' + f.name);
                    }

                const ids = new Set<string>();
                const targets = keys.map((key) =>
                    fields.find((f) => 'payload.' + f.external_id === key),
                );

                for (const [index, row] of rows.entries()) {
                    if (issues.length >= 10) break;
                    const id = row[keys.indexOf('external_id')];
                    if (!id?.trim() || ids.has(id)) {
                        issues.push('Row ' + (index + 2) + ' · Missing or duplicate external ID');
                    }
                    ids.add(id);
                    targets.forEach((f, i) => {
                        if (!f) return;
                        const message = validate(row[i], f);
                        if (message) {
                            issues.push('Row ' + (index + 2) + ' · ' + f.name + ' · ' + message);
                        }
                    });
                }

                const table = el(
                    'table',
                    '',
                    el(
                        'thead',
                        '',
                        el(
                            'tr',
                            '',
                            mapping.map((m) => el('th', '', m.selectedOptions[0].text)),
                        ),
                    ),
                    el(
                        'tbody',
                        '',
                        rows.slice(0, 5).map((r) =>
                            el(
                                'tr',
                                '',
                                r.map((c) => el('td', '', c)),
                            ),
                        ),
                    ),
                );
                output.replaceChildren(
                    bar(
                        el('strong', '', rows.length + ' rows'),
                        muted('Preview of the first five rows'),
                    ),
                    div('scroll', table),
                );
                if (issues.length) {
                    output.append(div('error', issues.slice(0, 10).join('\n')));
                    return;
                }
                count = rows.length;
                // Quote every cell so embedded separators and newlines survive remapping.
                const headerLine = keys
                    .map((k) => '"' + k.replaceAll('"', '""') + '"')
                    .join(delimiter);
                const text = [
                    headerLine,
                    ...rows.map((row) =>
                        row.map((cell) => '"' + cell.replaceAll('"', '""') + '"').join(delimiter),
                    ),
                ].join('\r\n');
                prepared = new File([text], source!.name, { type: 'text/csv' });
                output.append(
                    muted('Ready for server validation. Check the preview before importing.'),
                );
            }

            view.replaceChildren(
                el('h3', '', 'Match columns'),
                div(
                    'record-fields',
                    mapping.map((m, i) => field(header[i], m)),
                ),
                output,
            );
            review();
        } catch (e) {
            if (request === version) view.replaceChildren(div('error', errorText(e)));
        }
    }

    file.onchange = separator.onchange = read;

    return {
        view,
        read() {
            if (!prepared) throw Error('Wait for the preview and resolve any errors above.');
            return { file: prepared, count };
        },
    };
}
