import { bar, btn, div, row } from '../components/dom.js';
import { check, input, select } from '../components/inputs.js';
import type { SchemaField } from '../types.js';
import type { Forms } from './forms.js';
import {
    accepts,
    operators,
    type Condition,
    type Group,
    type Operand,
    type Scalar,
} from './filterDsl.js';

type Picker = Forms['picker'];

function scalarInput(field: SchemaField, picker: Picker, value?: Scalar) {
    if (field.kind === 'dimension' && field.reference) {
        return picker(field.reference, value, true);
    }

    if (field.kind === 'boolean') {
        const view = select(
            [
                ['true', 'Yes'],
                ['false', 'No'],
            ],
            String(value ?? true),
            null,
        );
        view.setAttribute('aria-label', 'Value');
        return { view, read: () => view.value === 'true' };
    }

    const numeric = field.kind === 'float';
    const timestamp = field.kind === 'timestamp';
    const type = numeric ? 'number' : timestamp ? 'datetime-local' : 'text';
    const original = String(value ?? '');
    const view = input('Value', type, original);
    view.setAttribute('aria-label', timestamp ? 'Value (UTC)' : 'Value');
    view.step = 'any';

    if (timestamp && original) {
        const utc = /Z|[+-]\d\d:\d\d$/.test(original) ? original : original + 'Z';
        view.value = new Date(utc).toISOString().slice(0, -1);
    }

    const initial = view.value;

    function read() {
        if ((numeric || timestamp) && !view.value) throw Error('Enter a value for ' + field.name);
        if (numeric) return view.valueAsNumber;
        if (timestamp) return original && initial === view.value ? original : view.value + 'Z';
        return view.value;
    }

    return { view, read };
}

function valueEditor(field: SchemaField, operator: string, picker: Picker, initial?: Operand) {
    const view = div('filter-values');
    const list = operator === '$in' || operator === '$nin';
    const inputs = new Set<ReturnType<typeof scalarInput>>();

    if (operator === 'empty' || operator === 'present') {
        return { view, read: () => null };
    }

    function add(value?: Scalar) {
        const item = scalarInput(field, picker, value);
        inputs.add(item);
        const line = row(item.view);

        if (list) {
            line.append(
                btn(
                    'Remove value',
                    () => {
                        inputs.delete(item);
                        line.remove();
                    },
                    'x',
                    'ghost square',
                ),
            );
        }

        view.append(line);
    }

    const values = Array.isArray(initial) ? initial : [initial ?? undefined];
    values.forEach(add);

    function read() {
        const values = Array.from(inputs, (item) => item.read());
        return list ? values : values[0];
    }

    return {
        view: div('filter-values', view, list && btn('Add value', () => add(), 'plus', 'ghost')),
        read,
    };
}

function condition(fields: SchemaField[], picker: Picker, initial?: Condition) {
    const key = select(
        fields.map((field) => [field.external_id, field.name]),
        initial?.field.external_id ?? fields[0].external_id,
        null,
    );
    key.setAttribute('aria-label', 'Field');

    const current = () => fields.find((field) => field.external_id === key.value)!;
    const negate = check('Not', initial?.negate);
    const controls = div('filter-comparison');
    let read: () => Condition;

    function configure(saved?: Condition) {
        const field = current();
        const choices = Object.entries(operators).filter(([op]) => accepts(field, op));
        choices.push(['empty', 'Is null'], ['present', 'Is not null']);

        let selected: string = saved?.operator ?? '$eq';
        if (saved?.value === null) selected = saved.operator === '$eq' ? 'empty' : 'present';

        const operator = select(choices, selected, null);
        operator.setAttribute('aria-label', 'Comparison');

        function update(value?: Operand) {
            const editor = valueEditor(field, operator.value, picker, value);
            controls.replaceChildren(operator, editor.view);
            const op =
                operator.value === 'empty'
                    ? '$eq'
                    : operator.value === 'present'
                      ? '$ne'
                      : operator.value;
            if (!accepts(field, op)) throw Error('Unsupported comparison.');

            read = () => ({
                field,
                operator: op,
                value: editor.read(),
                negate: negate.box.checked,
            });
        }

        operator.onchange = () => update();
        update(saved?.value);
    }

    const search = input('Find a field', 'search');
    search.oninput = () => {
        const term = search.value.toLowerCase();
        for (const option of key.options)
            option.hidden = !(option.text + ' ' + option.value).toLowerCase().includes(term);
    };
    key.onchange = () => configure();
    configure(initial);
    return {
        view: div(
            'filter-condition',
            fields.length > 10 ? div('stack', search, key) : key,
            controls,
            negate,
        ),
        read: () => read(),
    };
}

export function filterBuilder(fields: SchemaField[], picker: Picker, initial?: Group, depth = 0) {
    const mode = select(
        [
            ['$and', 'All conditions'],
            ['$or', 'Any condition'],
        ],
        initial?.mode ?? '$and',
        null,
    );
    mode.setAttribute('aria-label', 'Match');
    const negate = check('Not', initial?.negate);
    const rules = div('filter-rules');
    const children = new Set<() => Group | Condition>();

    function add(child?: Group | Condition) {
        const group = child && 'mode' in child;
        const item = group
            ? filterBuilder(fields, picker, child, depth + 1)
            : condition(fields, picker, child);

        const remove = btn(
            group ? 'Remove group' : 'Remove condition',
            () => {
                line.remove();
                children.delete(item.read);
            },
            'x',
            'ghost square',
        );

        const line = div('filter-rule', item.view, remove);
        children.add(item.read);
        rules.append(line);
    }

    initial?.children.forEach(add);

    const actions = row(
        btn('Add condition', () => add(), 'plus'),
        depth < 9 &&
            btn('Add group', () => add({ mode: '$or', children: [], negate: false }), 'plus'),
    );

    function read(): Group {
        return {
            mode: mode.value === '$and' ? '$and' : '$or',
            children: Array.from(children, (get) => get()),
            negate: negate.box.checked,
        };
    }

    return { view: div('filter-group', bar(row(mode, negate), actions), rules), read };
}
