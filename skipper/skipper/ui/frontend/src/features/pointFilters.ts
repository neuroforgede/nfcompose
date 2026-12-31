import { dslEditor } from './dslEditor.js';
import { bar, btn, div, el, errorText, muted } from '../components/dom.js';
import { savedViews } from './savedViews.js';
import { recordColumns } from './recordColumns.js';
import { field, input } from '../components/inputs.js';
import type { SchemaField, Query } from '../types.js';
import type { Forms } from './forms.js';
import { filterBuilder } from './filterBuilder.js';
import {
    accepts,
    encodeFilter,
    parseFilter,
    operators,
    type Condition,
    type Group,
} from './filterDsl.js';

function describe(node: Group | Condition): string {
    const text =
        'mode' in node
            ? node.children.map(describe).join(node.mode === '$or' ? ' OR ' : ' AND ')
            : node.field.name + ' ' + operators[node.operator] + ' ' + JSON.stringify(node.value);
    return node.negate
        ? 'NOT (' + text + ')'
        : 'mode' in node && node.children.length > 1
          ? '(' + text + ')'
          : text;
}

export function pointFilters(
    schema: SchemaField[],
    history: boolean,
    picker: Forms['picker'],
    scope: string,
) {
    const since = input('', 'datetime-local');
    const asOf = input('', 'datetime-local');
    let applied: Query = {};
    const columns = recordColumns(schema);
    const fields = schema.filter((field) => accepts(field, '$eq'));

    const dsl = dslEditor(expression);
    const source = dsl.input;
    const manual = div(
        'stack',
        dsl.view,
        muted(
            'Use field external IDs. ' +
                fields.map((f) => f.name + ' = ' + f.external_id).join(' · '),
        ),
    );
    const editor = div('');
    const error = div('error');
    error.setAttribute('role', 'alert');

    let builder = filterBuilder(fields, picker);
    const toggle = btn('Edit DSL', changeMode, null, 'purple');

    function display(dsl: boolean) {
        error.textContent = '';
        editor.replaceChildren(dsl ? manual : builder.view);
        toggle.textContent = toggle.title = dsl ? 'Use builder' : 'Edit DSL';
    }

    function expression() {
        let filter: Query = {};

        if (editor.contains(manual)) {
            if (source.value.trim()) filter = JSON.parse(source.value);
        } else {
            const group = builder.read();
            if (group.children.length) filter = encodeFilter(group);
        }

        // Check the final expression, including depth added by group negation.
        parseFilter(filter, fields);

        return filter;
    }

    function changeMode() {
        try {
            const filter = expression();

            if (editor.contains(manual)) {
                builder = filterBuilder(fields, picker, parseFilter(filter, fields));
                display(false);
            } else {
                dsl.set(JSON.stringify(filter, null, 2));
                display(true);
            }
        } catch (problem) {
            error.textContent = errorText(problem);
        }
    }

    display(false);

    let apply: () => void;

    function load(query: Query) {
        filters.reset();
        filters.restore(query);
        apply();
    }

    const saved = savedViews(scope, () => applied, load);

    const filters = {
        onApply(callback: () => void) {
            apply = callback;
        },
        applied: () => applied,
        visible() {
            const keys = String(applied.include_in_payload ?? '')
                .split(',')
                .filter(Boolean);
            return keys.length
                ? keys.flatMap((key) => schema.filter((f) => f.external_id === key))
                : schema;
        },
        summary(query: Query) {
            const labels: { title: string; remove: () => void }[] = [];

            function add(title: string, key: string) {
                labels.push({ title, remove: () => load({ ...query, [key]: null }) });
            }

            if (query.filter) {
                const group = parseFilter(JSON.parse(String(query.filter)), fields);
                if (group.mode === '$and' && !group.negate && group.children.length > 1) {
                    group.children.forEach((child, index) => {
                        const remaining = group.children.filter((_, i) => i !== index);
                        labels.push({
                            title: describe(child),
                            remove: () =>
                                load({
                                    ...query,
                                    filter: JSON.stringify(
                                        encodeFilter({ ...group, children: remaining }),
                                    ),
                                }),
                        });
                    });
                } else add(describe(group), 'filter');
            }
            if (query.changes_since) add('Since ' + query.changes_since, 'changes_since');
            if (query.point_in_time) add('As of ' + query.point_in_time, 'point_in_time');
            if (query.include_in_payload) {
                add(
                    'Columns · ' +
                        filters
                            .visible()
                            .map((f) => f.name)
                            .join(', '),
                    'include_in_payload',
                );
            }

            saved.remember(query, labels.map((label) => label.title).join(' · '));

            return labels;
        },
        view: div(
            'filters',
            fields.length > 0 &&
                div('stack', bar(el('h3', '', 'Match records'), toggle), editor, error),
            div(
                'record-fields',
                field('Changed since (UTC)', since),
                history && field('As of (UTC)', asOf),
            ),
            columns.panel,
            saved.panel,
        ),

        restore(query: Query) {
            since.value = String(query.changes_since ?? '').replace(/Z$/, '');
            asOf.value = String(query.point_in_time ?? '').replace(/Z$/, '');
            columns.restore(String(query.include_in_payload ?? ''));
            if (!query.filter) return;

            dsl.set(String(query.filter));
            display(true);
            changeMode();
        },

        reset() {
            since.value = asOf.value = source.value = '';
            builder = filterBuilder(fields, picker);
            display(false);
            columns.restore('');
        },

        read() {
            error.textContent = '';
            const filter = expression();

            applied = {
                changes_since: since.value && since.value + 'Z',
                point_in_time: asOf.value && asOf.value + 'Z',
                filter: Object.keys(filter).length ? JSON.stringify(filter) : null,
                include_in_payload: columns.read(),
            };

            return applied;
        },
    };

    return filters;
}
