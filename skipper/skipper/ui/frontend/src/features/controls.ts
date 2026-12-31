import { el, div, row, bar, btn, muted, errorText } from '../components/dom.js';
import { field, input, check, select, type OptionItem } from '../components/inputs.js';
import type { Query } from '../types.js';

export function control(
    name: string,
    type: string,
    value?: unknown,
    required = false,
    choices: OptionItem[] = [],
    hint?: string,
) {
    let node: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    let read: (() => unknown) | undefined;

    if (type === 'boolean') {
        node = select(
            [
                ['true', 'Yes'],
                ['false', 'No'],
            ],
            String(value ?? ''),
            required ? 'Choose…' : 'Not set',
        );
        read = () => (node.value === '' ? undefined : node.value === 'true');
    } else if (type === 'choice') {
        node = select(choices, String(value ?? ''));
    } else if (type === 'json' || type === 'text') {
        node = el('textarea', {
            rows: 4,
            value:
                value == null
                    ? ''
                    : type === 'json'
                      ? JSON.stringify(value, null, 2)
                      : String(value),
        });

        if (type === 'json') {
            read = () => {
                if (!node.value.trim()) return undefined;

                try {
                    return JSON.parse(node.value);
                } catch (e) {
                    throw Error(name + ' needs valid JSON. ' + errorText(e));
                }
            };
        }
    } else if (['image', 'file'].includes(type)) {
        node = input('', 'file');
        if (type === 'image') node.accept = 'image/*';
        read = () => (node instanceof HTMLInputElement ? node.files?.[0] : undefined);
    } else if (['float', 'integer'].includes(type)) {
        node = input('', 'number', String(value ?? ''));
        node.step = type === 'float' ? 'any' : '1';
        read = () => (node.value === '' ? undefined : Number(node.value));
    } else if (type === 'datetime' || type === 'timestamp') {
        node = input(
            '',
            'datetime-local',
            String(value ?? '')
                .replace(/Z$/, '')
                .slice(0, 23),
        );
        node.step = 'any';
        hint = 'UTC';
        read = () => (node.value ? node.value + 'Z' : undefined);
    } else
        node = input(
            '',
            ['email', 'url', 'password'].includes(type) ? type : 'text',
            String(value ?? ''),
        );

    node.required = required;

    return {
        node,
        view: field(name + (required ? ' *' : ''), node, hint),
        read: read ?? (() => node.value || undefined),
    };
}

export function checklist(title: string, items: [string, string][], current: string[]) {
    const list = div('choices');
    const filter = input('Filter choices', 'search');
    const controls = items.map(([v, text]) => {
        const c = check(text, current.includes(v));
        list.append(c);
        return [v, c] as const;
    });
    filter.oninput = () =>
        controls.forEach(
            ([, c]) =>
                (c.hidden = !c.textContent.toLowerCase().includes(filter.value.toLowerCase())),
        );

    return {
        view: div(
            'stack',
            title,
            items.length > 6 && filter,
            items.length ? list : muted('No choices available'),
        ),
        read: () => [
            ...current.filter((x) => !items.some(([v]) => v === x)),
            ...controls.filter(([, c]) => c.box.checked).map(([v]) => v),
        ],
    };
}

export function pairs(title: string, initial: Query = {}, json = false) {
    const list = div('stack');

    function append(k = '', v = '') {
        const key = input('Name', 'text', k);
        const value = input(json ? 'JSON value' : 'Value', 'text', v);
        key.required = true;
        const r = row(
            key,
            value,
            btn('Remove', () => r.remove(), 'x', 'square'),
        );
        r.querySelector('button')!.dataset.changesForm = 'true';
        list.append(r);
    }

    for (const [k, v] of Object.entries(initial)) append(k, json ? JSON.stringify(v) : String(v));

    return {
        view: div(
            'stack',
            bar(
                title,
                btn('Add', () => append(), 'plus'),
            ),
            list,
        ),
        read: () =>
            Object.fromEntries(
                [...list.children].map((r) => {
                    const [key, v] = r.querySelectorAll('input');
                    if (!json) return [key.value, v.value];

                    try {
                        return [key.value, JSON.parse(v.value)];
                    } catch {
                        throw Error('Enter valid JSON for ' + key.value);
                    }
                }),
            ),
    };
}
