import { btn, bar, div, el, muted, show, errorText } from '../components/dom.js';
import { check, field, select } from '../components/inputs.js';
import type { Entity, Payload, SchemaField } from '../types.js';
import { differences } from './recordChanges.js';

export function displayValue(value: unknown) {
    if (value === undefined) return muted('Missing');
    if (value === null) return muted('Not set');
    if (value === '') return muted('Empty string');
    if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value)) {
        return value.replace('T', ' ');
    }

    return show(value);
}

export function compare(before: Payload, after: Payload, fields: SchemaField[], all = false) {
    const changes = differences(before, after, fields);
    if (!changes.length && !all) return muted('No field changes');
    const rows = all
        ? [...new Set([...Object.keys(before), ...Object.keys(after)])].map((key) => ({
              key,
              label: fields.find((f) => f.external_id === key)?.name ?? key,
              before: before[key],
              after: after[key],
          }))
        : changes;

    return div(
        'scroll',
        el(
            'table',
            '',
            el(
                'thead',
                '',
                el(
                    'tr',
                    '',
                    ['Field', 'Earlier', 'Later'].map((name) => el('th', '', name)),
                ),
            ),
            el(
                'tbody',
                '',
                rows.map((item) =>
                    el(
                        'tr',
                        changes.some((c) => c.key === item.key) ? 'changed' : '',
                        el('th', '', item.label),
                        el('td', '', displayValue(item.before)),
                        el('td', '', displayValue(item.after)),
                    ),
                ),
            ),
        ),
    );
}

export function timeline(
    item: Entity,
    fields: SchemaField[],
    load: (at: string) => Promise<Entity>,
) {
    const versions = [...(item.versions?.data_point ?? [])].sort((a, b) =>
        a.point_in_time.localeCompare(b.point_in_time),
    );
    const choices: [string, string][] = versions.map((v) => [
        v.point_in_time,
        v.point_in_time + ' · ' + v.record_source,
    ]);
    const target = div('stack');
    const header = el('h3', '', 'Versions');
    if (!choices.length) return div('stack', header, muted('No versions available'));
    const params = new URLSearchParams(location.hash.split('?')[1]);
    const initial = (key: string, index: number) =>
        choices.find(([t]) => params.get(key) === t)?.[0] ?? choices[index][0];
    const left = select(choices, initial('from', Math.max(0, choices.length - 2)), null);
    const right = select(choices, initial('to', choices.length - 1), null);
    const all = check('Show unchanged fields', choices.length === 1);
    const versionsByTime = new Map<string, Entity>();

    async function version(at: string) {
        const cached = versionsByTime.get(at);
        if (cached) return cached;
        const result = await load(at);
        versionsByTime.set(at, result);

        return result;
    }

    let request = 0;

    async function render() {
        const seq = ++request;
        const [from, to] = [left.value, right.value].sort();

        try {
            const earlier = version(from);
            const [a, b] = await Promise.all([earlier, from === to ? earlier : version(to)]);
            if (seq !== request) return;
            target.replaceChildren(
                compare(a.payload ?? {}, b.payload ?? {}, fields, all.box.checked || from === to),
            );
        } catch (e) {
            if (seq === request) target.replaceChildren(div('error', errorText(e)));
        }
    }

    const copy = btn('Copy comparison link', async () => {
        const link = new URL(location.href);
        const [path, query] = link.hash.split('?');
        const params = new URLSearchParams(query);
        params.set('from', left.value);
        params.set('to', right.value);
        link.hash = path + '?' + params;
        await navigator.clipboard.writeText(link.href);
        copy.textContent = 'Link copied';
    });
    left.onchange =
        right.onchange =
        all.box.onchange =
            () => {
                copy.textContent = 'Copy comparison link';
                void render();
            };
    void render();

    return div(
        'stack',
        header,
        div('record-fields', field('First version', left), field('Second version', right)),
        bar(all, copy),
        target,
    );
}
