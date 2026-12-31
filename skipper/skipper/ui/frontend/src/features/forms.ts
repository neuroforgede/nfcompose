import { openPage } from '../components/pages.js';
import { control, checklist, pairs } from './controls.js';
import { el, div, row, bar, btn, label, muted, notify } from '../components/dom.js';
import { input, check, select } from '../components/inputs.js';
import type { Workflow } from './context.js';

import { url, rows, series, auth } from '../rest.js';
import type { Path, Entity, Method, SchemaField, Target, Spec, Query, Page } from '../types.js';

export type Forms = ReturnType<typeof createForms>;

interface Control {
    view: HTMLElement;
    read: () => unknown;
}

type Saved = (value: Entity) => unknown;

export function createForms({ api, metadata, all }: Workflow) {
    const linked: Record<string, string> = {
        reference: series,
        engine: '/api/flow/engine/',
        user: '/api/core/user/',
        groups: auth + 'group/',
    };
    const hints: Record<string, string> = {
        path: 'Regular expression matching the full path, e.g. /api/flow/impl/inventory',
        retry_backoff_delay: 'Hours:minutes:seconds',
        upstream: 'Base URL of the engine',
        target: 'Webhook URL',
        secret: 'At least 32 characters',
        optional: 'Allow records without a value',
        accept: 'Yes permanently removes the listed series. Choose No to preview.',
    };

    function indexTargets(value: unknown, schema: SchemaField[]): Control {
        const list = div('stack');
        const add = (id?: string) => {
            const choice = select(
                schema.map((f) => [f.id ?? '', f.name + ' · ' + f.kind]),
                id,
            );
            choice.required = true;
            const r = row(
                choice,
                btn('Remove', () => r.remove(), 'x', 'square'),
            );
            list.append(r);
        };

        for (const t of (value ?? [{}]) as Target[]) add(t.target_id);

        return {
            view: div(
                'stack',
                bar(
                    'Index fields in order',
                    btn('Add field', () => add(), 'plus'),
                ),
                list,
            ),
            read: () =>
                [...list.children].map((r) => {
                    const target = schema.find((f) => f.id === r.querySelector('select')!.value)!;

                    return {
                        target_id: target.id,
                        target_type:
                            target.kind === 'dimension'
                                ? 'DIMENSION'
                                : target.kind.toUpperCase() + '_FACT',
                    };
                }),
        };
    }

    function retention(value: unknown): Control {
        const config = value as Query | undefined;
        const controls = ['auto_clean_history_after_days', 'auto_clean_meta_model_after_days'].map(
            (key) =>
                [
                    key,
                    control(
                        label(key),
                        'integer',
                        config?.[key] ?? -1,
                        false,
                        [],
                        'Use −1 to disable automatic cleanup',
                    ),
                ] as const,
        );

        return {
            view: el(
                'details',
                '',
                el('summary', '', 'Retention settings'),
                controls.map(([, x]) => x.view),
            ),
            read: () => ({
                ...config,
                ...Object.fromEntries(controls.map(([key, x]) => [key, x.read()])),
            }),
        };
    }

    async function fields(spec: Spec, initial: Query = {}, schema: SchemaField[] = []) {
        const entries: [string, Control][] = [];

        for (const [k, m] of Object.entries(spec)) {
            if (m.read_only) continue;

            const value = initial[k];
            const title = label(k);
            let c: Control;

            if (k === 'targets') {
                c = indexTargets(value, schema);
            } else if (k === 'extra_config') {
                c = retention(value);
            } else if (k === 'headers') {
                c = pairs('Request headers', value as Query);
            } else if (Object.hasOwn(linked, k)) {
                const options: [string, string][] = (await all(linked[k])).map((x) => [
                    x.url,
                    x.name ?? x.username ?? x.external_id,
                ]);
                c =
                    k === 'groups'
                        ? checklist('Group memberships', options, (value ?? []) as string[])
                        : control(title, 'choice', value, m.required, options);
            } else if (m.type === 'multiple choice') {
                c = checklist(
                    title,
                    (m.choices ?? []).map((x) => [x.value, label(x.value.replace('.', ' · '))]),
                    (value ?? []) as string[],
                );
            } else if (m.type === 'boolean') {
                const node = check(title, Boolean(value ?? k === 'is_active'));
                c = {
                    view: div('', node, hints[k] && muted(hints[k])),
                    read: () => node.box.checked,
                };
            } else {
                const password = ['password', 'secret', 'refresh', 'token'].includes(k);
                const required = m.required && !(k === 'password' && initial.url);
                const standard = control(
                    title,
                    password ? 'password' : m.type,
                    value,
                    required,
                    m.choices?.map((x) => [x.value, pretty(x.display_name)]),
                    !required && password ? 'Leave blank to keep unchanged' : hints[k],
                );
                c = standard;

                if (m.max_length && standard.node instanceof HTMLInputElement) {
                    standard.node.maxLength = m.max_length;
                }

                if (initial.url && k === 'external_id') standard.node.setAttribute('readonly', '');
                if (k === 'email') c.read = () => standard.node.value;
            }

            entries.push([k, c]);
        }

        return {
            view: div(
                'stack',
                entries.map(([, c]) => c.view),
            ),
            read: () =>
                Object.fromEntries(
                    entries.map(([k, c]) => [k, c.read()]).filter(([, v]) => v !== undefined),
                ),
        };
    }

    const pretty = (v: unknown) =>
        String(v)
            .replace('DYNAMIC_SQL_MATERIALIZED_FLAT_HISTORY', 'SQL with history')
            .replace('DYNAMIC_SQL_NO_HISTORY', 'SQL without history')
            .replaceAll('_', ' ');

    async function edit(
        title: string,
        path: Path,
        done: Saved,
        initial: Query | null = null,
        schema: SchemaField[] = [],
        method: Method = initial ? 'PATCH' : 'POST',
    ) {
        const form = await fields(
            await metadata(path, method === 'PATCH' ? 'PUT' : method),
            initial ?? {},
            schema,
        );
        const replace = check('Replace all properties with the values above');
        openPage(
            title,
            div('stack', form.view, method === 'PATCH' && replace),
            async () => {
                const verb = replace.box.checked ? 'PUT' : method;
                const saved = await api(path, verb, form.read());
                notify('Saved');
                done(saved);
            },
            initial ? 'Save changes' : 'Create',
        );
    }

    function remove(title: string, path: Path, done: () => void, cascade = false) {
        const extra = check('Also delete associated endpoints');
        openPage(
            'Delete ' + title + '?',
            div('stack', 'This action cannot be undone.', cascade && extra),
            async () => {
                await api(url(path, { cascade_delete: cascade && extra.box.checked }), 'DELETE');
                notify('Deleted');
                done();
            },
            'Delete',
            true,
        );
    }

    async function permission(path: Path, name: string, done: Saved) {
        const data = await api(path);
        const scoped =
            String(path).includes('/permission/user/') ||
            String(path).includes('/permission/group/');
        await edit('Permissions · ' + name, path, done, data, [], scoped ? 'PATCH' : 'PUT');
    }

    function picker(reference: string, initial: unknown, useInternalId = false) {
        // Dimension predicates compare stored IDs even when results display external IDs.
        let selected = initial;
        const node = input('Find by external ID', 'search', String(initial ?? ''));
        const result = div('choices');
        let seq = 0;

        async function load(next?: string) {
            const id = ++seq;
            const page = await api<Page>(
                next ?? url(reference + 'datapoint/', { external_id: node.value, pagesize: 8 }),
            );

            if (seq !== id) return;

            result.replaceChildren(
                ...rows(page).map((x) =>
                    btn(
                        x.external_id +
                            '  ' +
                            Object.values(x.payload ?? {})
                                .filter((v) => typeof v === 'string' && !v.startsWith('http'))
                                .slice(0, 2)
                                .join(' · '),
                        () => {
                            selected = x.id;
                            node.value = x.external_id;
                            node.dispatchEvent(new Event('change', { bubbles: true }));
                            result.replaceChildren();
                        },
                        'link',
                        'ghost',
                    ),
                ),
            );

            if (!rows(page).length) result.append(muted('No matching records'));
            if (page.next) result.append(btn('More', () => load(page.next)));
        }

        node.oninput = () => {
            selected = undefined;
            seq++;
            result.replaceChildren();
        };

        return {
            node,
            read() {
                if (!useInternalId) return node.value;
                if (selected == null) throw Error('Use Find to select a linked record.');
                return String(selected);
            },
            view: div(
                'stack',
                row(
                    node,
                    btn('Find', () => load(), 'search'),
                ),
                result,
            ),
        };
    }

    return { edit, permission, remove, control, fields, pairs, picker, pretty };
}
