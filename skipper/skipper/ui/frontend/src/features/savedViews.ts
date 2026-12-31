import { btn, div, el, muted, row, notify } from '../components/dom.js';
import { input, select } from '../components/inputs.js';
import type { Query } from '../types.js';

interface View {
    name: string;
    query: Query;
}

function read(storage: Storage, key: string): View[] {
    try {
        const items: unknown = JSON.parse(storage.getItem(key) ?? '[]');
        return Array.isArray(items)
            ? items.filter(
                  (item) =>
                      item &&
                      typeof item.name === 'string' &&
                      item.query &&
                      typeof item.query === 'object',
              )
            : [];
    } catch {
        return [];
    }
}

// Only explicitly saved filters persist between sessions. Recent expressions
// are available for this tab, scoped to the signed-in user and series.
export function savedViews(key: string, current: () => Query, restore: (query: Query) => void) {
    const choices = select([], null, 'Choose a view');
    choices.setAttribute('aria-label', 'Saved and recent views');
    const name = input('Name this view');
    const copy = btn('Copy view link', async () => {
        await navigator.clipboard.writeText(location.href);
        notify('View link copied');
    });
    let views: View[] = [];
    const recentKey = key + ':recent';

    function refresh() {
        const saved = read(localStorage, key);
        const recent = read(sessionStorage, recentKey);
        views = [...saved, ...recent];
        choices.length = 1;
        views.forEach((v, i) =>
            choices.add(new Option(i < saved.length ? v.name : 'Recent · ' + v.name, String(i))),
        );
        choices.value = '';
    }

    const confirmation = div('');
    name.oninput = () => confirmation.replaceChildren();

    function save(replacing = false) {
        const title = name.value.trim();
        if (!title) throw Error('Name the view before saving.');
        const existing = read(localStorage, key);
        if (!replacing && existing.some((v) => v.name === title)) {
            confirmation.replaceChildren(
                div(
                    'warning draft-warning',
                    'Replace the saved view “' + title + '”?',
                    row(
                        btn('Keep existing', () => confirmation.replaceChildren()),
                        btn('Replace view', () => save(true), null, 'danger'),
                    ),
                ),
            );
            return;
        }
        confirmation.replaceChildren();
        localStorage.setItem(
            key,
            JSON.stringify([
                { name: title, query: current() },
                ...existing.filter((v) => v.name !== title),
            ]),
        );
        name.value = '';
        refresh();
        notify('View saved in this browser');
    }

    function remove() {
        if (!choices.value) return;
        const chosen = views[Number(choices.value)];
        const saved = read(localStorage, key);
        if (Number(choices.value) < saved.length) {
            localStorage.setItem(key, JSON.stringify(saved.filter((v) => v.name !== chosen.name)));
        } else
            sessionStorage.setItem(
                recentKey,
                JSON.stringify(
                    read(sessionStorage, recentKey).filter((v) => v.name !== chosen.name),
                ),
            );
        refresh();
    }

    const panel = el(
        'details',
        '',
        el('summary', '', 'Saved views'),
        div(
            'stack',
            muted(
                'Save applied filters and columns in this browser. Recent filters last for this tab.',
            ),
            row(name, btn('Save current view', save)),
            confirmation,
            row(
                choices,
                btn('Load view', () => {
                    if (choices.value) restore(views[Number(choices.value)].query);
                }),
                btn('Forget', remove),
            ),
            copy,
        ),
    );
    panel.ontoggle = () => {
        if (panel.open) refresh();
    };

    return {
        panel,
        remember(query: Query, description: string) {
            if (!description) return;

            try {
                const entries = read(sessionStorage, recentKey).filter(
                    (v) => v.name !== description,
                );
                sessionStorage.setItem(
                    recentKey,
                    JSON.stringify([{ name: description, query }, ...entries].slice(0, 5)),
                );
                if (panel.open) refresh();
            } catch {
                /* Storage may be disabled. Filtering is still available. */
            }
        },
    };
}
