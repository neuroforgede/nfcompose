import { bar, btn, div, el, icon, loading, muted, row, errorText } from './dom.js';
import { input, select } from './inputs.js';
import { DataTable, type ColumnSource } from './table.js';
import type { Filter, ListState, Query, Entity } from '../types.js';

export interface CustomFilters {
    view: HTMLElement;
    reset(): void;
    read(): Query;
    restore?(query: Query): void;
    summary?(query: Query): { title: string; remove: () => void }[];
    onApply?(apply: () => void): void;
}

export interface ListOptions {
    filters?: Filter[];
    actions?: HTMLElement[];
    unit?: string;
    emptyMessage?: string;
    custom?: CustomFilters | null;
    query?: Query;
}

export const entityKey = (item: Entity) => String(item.url ?? item.id ?? JSON.stringify(item));

export class ResourceList extends HTMLElement {
    private table = new DataTable();
    private placeholder = loading('Loading results…');
    private error = div('error');
    private count = muted('');
    private size = select(['10', '25', '50', '100'], '25', null);
    private back = btn('Previous', () => this.query('previous'), 'chevron-left', 'square');
    private next = btn('Next', () => this.query('next'), 'chevron-right', 'square');
    private term = input('', 'search');
    private type = el('select');
    private columns: ColumnSource = [];
    private unit = 'entries';
    private previous?: ListState;
    private timer?: number;
    private filterButton?: HTMLButtonElement;
    private custom?: CustomFilters | null;

    private applied: Query = {};
    private chips = row();
    private apply = () => {
        try {
            this.applied = this.custom?.read() ?? {};
            this.chips.replaceChildren();
            const labels = this.custom?.summary?.(this.applied) ?? [];
            if (labels.length) {
                this.chips.append(
                    ...labels.map(({ title, remove }) =>
                        el(
                            'span',
                            'pill',
                            title,
                            btn('Remove ' + title, remove, 'x', 'ghost square'),
                        ),
                    ),
                    btn('Clear filters', this.reset, 'x', 'ghost'),
                );
            }
            this.query();
        } catch (error) {
            this.placeholder.hidden = true;
            this.error.textContent = errorText(error);
            if (this.custom) {
                this.custom.view.hidden = false;
                this.filterButton?.setAttribute('aria-expanded', 'true');
            }
        }
    };
    private reset = () => {
        this.custom?.reset();
        this.term.value = '';
        this.apply();
    };
    refresh = () => this.query('refresh');
    private query(direction?: 'next' | 'previous' | 'refresh') {
        clearTimeout(this.timer);
        const custom = this.applied;

        this.filterButton?.classList.toggle('has-filter', Object.values(custom).some(Boolean));

        const detail = {
            direction,
            search: this.term.value.trim(),
            key: this.type.value,
            size: Number(this.size.value),
            custom,
        };
        this.dispatchEvent(new CustomEvent('list-query', { bubbles: true, detail }));
    }

    reload = () => this.query();

    searchFor(term: string) {
        this.term.value = term;
        this.query();
    }

    connectedCallback() {
        this.apply();
    }

    disconnectedCallback() {
        clearTimeout(this.timer);
        this.dispatchEvent(new CustomEvent('list-release', { bubbles: true }));
    }

    configure(
        cols: ColumnSource,
        { filters = [], actions = [], unit = 'entries', custom, emptyMessage }: ListOptions,
        params: URLSearchParams,
    ) {
        this.columns = cols;
        if (emptyMessage) this.table.emptyMessage = emptyMessage;
        this.unit = unit;
        this.custom = custom;
        this.className = 'stack';
        const controls = row();
        const tools = div(
            'tools',
            controls,
            row(...actions, btn('Refresh', this.refresh, 'refresh-cw', 'square')),
        );
        this.append(tools);

        if (filters.length) {
            this.type = select(
                filters.map(([k, t]) => [k, t]),
                filters[0][0],
                null,
            );
            const restored = filters.find(([k]) => params.has(k));

            if (restored) {
                this.type.value = restored[0];
                this.term.value = params.get(restored[0]) ?? '';
            }

            const change = () =>
                (this.term.placeholder =
                    filters.find(([k]) => k === this.type.value)?.[2] ??
                    'Exact ' + this.type.selectedOptions[0].text);
            change();
            this.type.onchange = () => {
                change();
                this.query();
            };
            this.term.oninput = () => {
                clearTimeout(this.timer);
                this.timer = window.setTimeout(this.reload, 300);
            };
            controls.append(
                el(
                    'form',
                    {
                        className: 'search',
                        onsubmit: (e) => {
                            e.preventDefault();
                            this.query();
                        },
                    },
                    icon('search'),
                    this.term,
                    filters.length > 1 && this.type,
                    btn('Search', this.reload, 'arrow-right', 'ghost square'),
                ),
            );
        }

        if (custom) {
            const { view } = custom;
            custom.restore?.(Object.fromEntries(params));
            view.hidden = true;
            custom.onApply?.(this.apply);
            this.chips.classList.add('filter-chips');
            this.append(this.chips);
            this.filterButton = btn(
                'Filters',
                () => {
                    view.hidden = !view.hidden;
                    this.filterButton?.setAttribute('aria-expanded', String(!view.hidden));
                },
                'sliders-horizontal',
            );
            this.filterButton.setAttribute('aria-expanded', 'false');
            controls.append(this.filterButton);

            view.append(row(btn('Apply', this.apply, null, 'primary'), btn('Reset', this.reset)));
            this.append(view);
        }

        if (['10', '25', '50', '100'].includes(params.get('pagesize') ?? '')) {
            this.size.value = params.get('pagesize')!;
        }

        this.size.onchange = this.reload;
        this.error.setAttribute('role', 'alert');
        this.count.setAttribute('aria-live', 'polite');
        this.append(
            div(
                'panel',
                div('table-region', this.error, this.placeholder, this.table),
                bar(this.count, row(muted('Rows'), this.size, this.back, this.next)),
            ),
        );
    }

    set state(value: ListState) {
        if (value === this.previous) return;
        this.previous = value;
        this.setAttribute('aria-busy', String(value.loading));
        this.back.disabled = value.loading || (!value.previous && !value.back.length);
        this.next.disabled = value.loading || !value.next;

        // A refresh should leave the last successful rows and count untouched.
        this.placeholder.hidden = !value.loading || this.table.hasChildNodes();
        this.error.textContent = value.error ?? '';
        if (value.loading) return;

        if (value.error) return;

        const unit =
            value.count === 1 && this.unit !== 'series'
                ? this.unit === 'entries'
                    ? 'entry'
                    : this.unit.replace(/s$/, '')
                : this.unit;
        this.count.textContent = value.count + ' ' + unit;
        this.table.setRows(value.items, this.columns, entityKey);
        this.dispatchEvent(new Event('list-ready'));
    }
}

customElements.define('nf-list', ResourceList);
