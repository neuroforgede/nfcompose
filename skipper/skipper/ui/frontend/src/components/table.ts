import { div, el, icon, muted, type Child } from './dom.js';
import type { Entity } from '../types.js';

export type Columns<T = Entity> = [Child, (item: T) => Child][];
export type ColumnSource<T = Entity> = Columns<T> | ((items: T[]) => Columns<T>);

export class DataTable extends HTMLElement {
    selectable = true;

    private body = el('tbody');
    private header = el('thead');
    private viewport = div('scroll', el('table', '', this.header, this.body));
    private emptyHint = muted('Try different filters or add an entry.');
    private empty = div('empty', icon('inbox'), el('strong', '', 'No results'), this.emptyHint);
    private previous?: unknown[];

    set emptyMessage(message: string) {
        this.emptyHint.textContent = message;
    }

    constructor() {
        super();
        this.addEventListener('click', (event) => {
            if (!this.selectable) return;
            const target = event.target;
            if (
                !(target instanceof Element) ||
                target.closest('a,input,label,button:not(.open)') ||
                !window.getSelection()?.isCollapsed
            )
                return;
            const id = target.closest('tr')?.dataset.id;

            if (id) {
                this.dispatchEvent(new CustomEvent('row-selected', { bubbles: true, detail: id }));
            }
        });
    }

    setRows<T>(items: T[], columns: ColumnSource<T>, key: (item: T) => string) {
        if (this.previous === items) return;
        this.previous = items;
        if (!this.hasChildNodes()) this.append(this.viewport, this.empty);
        this.viewport.hidden = !items.length;
        this.empty.hidden = !!items.length;
        const cols = typeof columns === 'function' ? columns(items) : columns;

        if (!this.header.children.length || typeof columns === 'function') {
            this.header.replaceChildren(
                el(
                    'tr',
                    '',
                    cols.map(([title]) => el('th', '', title)),
                    this.selectable && el('th'),
                ),
            );
        }

        const existing = new Map(Array.from(this.body.rows, (r) => [r.dataset.id, r]));
        items.forEach((item, index) => {
            const id = key(item);
            const tr = existing.get(id) ?? el('tr', this.selectable ? 'click' : '');
            existing.delete(id);
            tr.dataset.id = id;
            tr.replaceChildren(
                ...cols.map(([heading, render]) => {
                    const cell = el('td', '', render(item));
                    cell.dataset.label =
                        heading instanceof Node ? (heading.textContent ?? '') : String(heading);
                    return cell;
                }),
            );

            if (this.selectable) {
                const open = el(
                    'button',
                    { className: 'open ghost square', type: 'button', title: 'Open details' },
                    icon('chevron-right'),
                );
                tr.append(el('td', '', open));
            }

            if (this.body.rows[index] !== tr) {
                this.body.insertBefore(tr, this.body.rows[index] ?? null);
            }
        });
        existing.forEach((tr) => tr.remove());
    }
}

customElements.define('nf-table', DataTable);
