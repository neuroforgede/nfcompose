import { bar, btn, div, muted, row } from './dom.js';
import { DataTable, type Columns } from './table.js';

// These reports arrive in a single response and have no detail endpoint.
export function reportTable<T>(columns: Columns<T>, key: (item: T) => string) {
    const table = new DataTable();
    table.selectable = false;
    table.emptyMessage = 'There are no matching objects in this category.';

    const range = muted('');
    range.setAttribute('aria-live', 'polite');

    const size = 10;
    let items: T[] = [];
    let offset = 0;
    const back = btn('Previous', () => show(offset - size), 'chevron-left', 'square');
    const next = btn('Next', () => show(offset + size), 'chevron-right', 'square');

    function show(start: number) {
        offset = start;
        const end = Math.min(offset + size, items.length);
        table.setRows(items.slice(offset, end), columns, key);
        range.textContent = items.length ? `${offset + 1}–${end} of ${items.length}` : '0 results';
        back.disabled = offset === 0;
        next.disabled = end >= items.length;
    }

    return {
        view: div('panel', table, bar(range, row(back, next))),
        update(results: T[]) {
            items = results;
            show(0);
        },
    };
}
