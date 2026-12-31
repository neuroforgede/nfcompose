import { bar, btn, div, el, errorText, icon, muted, row, notify } from '../components/dom.js';
import { input, select } from '../components/inputs.js';
import { reportTable } from '../components/reportTable.js';
import { ApiError, SessionExpired } from '../contract.js';
import { series } from '../rest.js';
import type { Workflow } from './context.js';
import { storageCleanup } from './storageCleanup.js';
import {
    inventory,
    type StorageReport,
    type StorageSchema,
    type StorageObject,
} from './storageInventory.js';

function objectName(item: StorageObject) {
    if (!item.series) return el('strong', { title: item.name }, item.title);

    const tab = item.kind === 'Record history' ? 'history' : 'records';
    return el(
        'a',
        { className: 'link', href: `#series/${item.series.id}/${tab}/` },
        item.title,
        icon('arrow-right'),
    );
}

function identifier(name: string) {
    const copy = btn(
        'Copy name',
        async () => {
            await navigator.clipboard.writeText(name);
            notify('Database name copied');
        },
        'file-text',
        'ghost square',
    );

    return div(
        'storage-identifier',
        el('code', { title: name }, name),
        navigator.clipboard && copy,
    );
}

interface Selection {
    schema: string;
    category: string;
}

function schemaBrowser(schema: StorageSchema, search: HTMLInputElement, selection: Selection) {
    const objects = schema.objects;
    const table = reportTable<StorageObject>(
        [
            ['Series or object', objectName],
            ['Type', (item) => el('span', 'pill', item.kind)],
            ['Database name', (item) => identifier(item.name)],
        ],
        (item) => item.name,
    );

    const categories = [
        {
            title: 'Tables',
            icon: 'table-2',
            items: objects.filter((item) => !['View', 'Materialized view'].includes(item.kind)),
        },
        { title: 'Views', icon: 'eye', items: objects.filter((item) => item.kind === 'View') },
        {
            title: 'Materialized views',
            icon: 'layers',
            items: objects.filter((item) => item.kind === 'Materialized view'),
        },
    ];

    const summary = div('storage-counts');
    const heading = el('h2');
    let selected = categories[0];

    function filter() {
        const term = search.value.trim().toLowerCase();
        const matches = selected.items.filter((item) =>
            [item.title, item.name, item.kind, item.series?.external_id].some((text) =>
                text?.toLowerCase().includes(term),
            ),
        );
        table.update(matches);
    }

    function choose(category: typeof selected) {
        selected = category;
        selection.category = category.title;
        heading.textContent = category.title;
        buttons.forEach((button, index) => {
            button.setAttribute('aria-pressed', String(categories[index] === selected));
        });
        filter();
    }

    const buttons = categories.map((category) =>
        el(
            'button',
            {
                type: 'button',
                onclick: () => choose(category),
            },
            div('badge', icon(category.icon)),
            category.title,
            el('strong', '', category.items.length),
        ),
    );

    summary.append(...buttons);
    search.oninput = filter;
    choose(categories.find((category) => category.title === selection.category) ?? selected);

    const engine = schema.engine === 'DYNAMIC_SQL' ? 'Dynamic SQL' : schema.engine;
    return div(
        'stack',
        div(
            'storage-schema panel',
            row(
                div('badge big', icon('database')),
                div(
                    '',
                    el('h2', '', engine),
                    row(muted('Schema'), el('code', 'mono', schema.name)),
                ),
            ),
            el(
                'details',
                '',
                el('summary', '', `${schema.modes.length} backend modes`),
                muted('These modes share this schema. Each database object appears once.'),
                row(schema.modes.map((mode) => el('span', 'pill', mode))),
            ),
        ),
        summary,
        bar(heading, div('search', icon('search'), search)),
        table.view,
    );
}

export function createStorage({ api, all }: Workflow) {
    async function readSchemas() {
        const report = await api<StorageReport>('/api/dataseries/storage/data/');

        // Storage visibility and series listing are independently authorized.
        try {
            return inventory(report, await all(series));
        } catch (problem) {
            if (!(problem instanceof ApiError) || problem.status !== 403) throw problem;
            return inventory(report, []);
        }
    }

    function browser() {
        const search = input('Search names, types or series', 'search');
        search.setAttribute('aria-label', 'Search storage');
        const body = div('storage-browser');
        const selection = { schema: '', category: 'Tables' };
        const error = div('error');
        error.setAttribute('role', 'alert');

        async function refresh() {
            body.setAttribute('aria-busy', 'true');
            error.textContent = '';

            try {
                const schemas = await readSchemas();

                if (!schemas.length) {
                    body.replaceChildren(muted('No storage schemas are available.'));
                    return;
                }

                const current = div('');
                const index = schemas.findIndex((schema) => schema.name === selection.schema);
                const selector = select(
                    schemas.map(({ name }, index) => [String(index), name]),
                    String(Math.max(0, index)),
                    null,
                );
                selector.setAttribute('aria-label', 'Schema');

                function display() {
                    const schema = schemas[Number(selector.value)];
                    selection.schema = schema.name;
                    current.replaceChildren(schemaBrowser(schema, search, selection));
                }

                selector.onchange = display;
                display();
                body.replaceChildren(div('stack', schemas.length > 1 && selector, current));
            } catch (problem) {
                body.replaceChildren();
                if (problem instanceof SessionExpired) return;

                error.textContent =
                    problem instanceof ApiError && problem.status === 403
                        ? 'You do not have permission to inspect storage for this tenant.'
                        : errorText(problem);
            } finally {
                body.setAttribute('aria-busy', 'false');
            }
        }

        return { body, error, refresh };
    }

    return async function storage(section?: string) {
        const cleanup = section === 'cleanup';
        const tabs = div(
            'tabs',
            el(
                'a',
                { href: '#storage/', className: cleanup ? '' : 'active' },
                icon('database'),
                'Storage backends',
            ),
            el(
                'a',
                { href: '#storage/cleanup/', className: cleanup ? 'active' : '' },
                icon('trash-2'),
                'Deleted series',
            ),
        );

        if (cleanup) return div('stack', bar(tabs), storageCleanup(api));

        const { body, error, refresh } = browser();
        const reload = btn('Refresh', refresh, 'refresh-cw');
        await refresh();
        return div('stack', bar(tabs, reload), error, body);
    };
}
