import { btn, div, el, muted, bar, row } from '../components/dom.js';
import { check } from '../components/inputs.js';
import type { SchemaField } from '../types.js';

export function recordColumns(schema: SchemaField[]) {
    const list = div('stack');
    const fields = schema.map((field) => ({ field, control: check(field.name) }));

    function move(index: number, offset: number) {
        if (!fields.some((item) => item.control.box.checked)) {
            fields.forEach((item) => (item.control.box.checked = true));
        }
        const [item] = fields.splice(index, 1);
        item.control.box.checked = true;
        fields.splice(index + offset, 0, item);
        render();
        item.control.box.focus();
    }

    function render() {
        list.replaceChildren(
            ...fields.map(({ control, field }, i) =>
                bar(
                    control,
                    row(
                        i > 0 &&
                            btn(
                                'Move ' + field.name + ' up',
                                () => move(i, -1),
                                'chevron-left',
                                'square up',
                            ),
                        i < fields.length - 1 &&
                            btn(
                                'Move ' + field.name + ' down',
                                () => move(i, 1),
                                'chevron-right',
                                'square down',
                            ),
                    ),
                ),
            ),
        );
    }

    function restore(columns: string) {
        const keys = columns.split(',').filter(Boolean);
        fields.forEach(
            ({ field, control }) => (control.box.checked = keys.includes(field.external_id)),
        );

        function rank(key: string) {
            const index = keys.indexOf(key);
            return index < 0 ? keys.length + schema.findIndex((f) => f.external_id === key) : index;
        }

        fields.sort((a, b) => rank(a.field.external_id) - rank(b.field.external_id));
        render();
    }

    render();

    return {
        panel:
            fields.length > 0 &&
            el(
                'details',
                '',
                el('summary', '', 'Columns'),
                muted('Select the fields to show. Leave all unchecked to show every field.'),
                row(
                    btn('Select all', () =>
                        fields.forEach((item) => (item.control.box.checked = true)),
                    ),
                    btn('Restore defaults', () => restore('')),
                ),
                list,
            ),
        restore,
        read: () =>
            fields
                .filter((item) => item.control.box.checked)
                .map((item) => item.field.external_id)
                .join(','),
    };
}
