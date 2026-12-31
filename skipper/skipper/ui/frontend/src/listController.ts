import { detailKeys } from './features/workspaceLinks.js';
import type { AppStore } from './appStore.js';
import { url, rows } from './rest.js';
import type { Collection, ListQuery, ListState, Path, Query } from './types.js';
import { ResourceList, entityKey } from './components/list.js';
import { errorText, failure } from './components/dom.js';
import type { Workflow, ListingOptions } from './features/context.js';

export class ListController {
    constructor(
        private store: AppStore,
        private load: (path: Path) => Promise<Collection>,
    ) {}

    private sequence = 0;
    listing: Workflow['listing'] = (path, cols, open, options = {}) => {
        const root = new ResourceList();
        const id = String(++this.sequence);
        const primary =
            !document.querySelector('.task-page') && !String(path).includes('/task/queue/');
        const params = new URLSearchParams(primary ? location.hash.split('?')[1] : '');
        root.configure(cols, options, params);
        // A superseded route may build a list without ever mounting it.
        const route = this.store.getState().route;
        let unsubscribe: (() => void) | undefined;

        root.addEventListener('list-release', () => {
            unsubscribe?.();
            unsubscribe = undefined;
            this.store.dispatch({ type: 'release', id });
        });

        root.addEventListener('row-selected', (e) => {
            const item = this.store
                .getState()
                .lists[id]?.items.find((x) => entityKey(x) === (e as CustomEvent<string>).detail);

            if (item) {
                Promise.resolve()
                    .then(() => open(item))
                    .catch(failure);
            }
        });

        root.addEventListener('list-query', (e) => {
            // A debounced search on the outgoing page must not rewrite the new URL.
            if (!root.isConnected || (primary && route !== this.store.getState().route)) return;

            const q = (e as CustomEvent<ListQuery>).detail;
            const query: Query = { ...options.query, ...q.custom, pagesize: q.size };
            if (q.key && q.search) query[q.key] = q.search;

            if (!unsubscribe) {
                unsubscribe = this.store.subscribe((next, prev) => {
                    const state = next.lists[id];
                    if (state && state !== prev.lists[id]) root.state = state;
                });

                for (const key of ['last', 'page']) {
                    if (params.has(key)) query[key] = params.get(key);
                }
            }

            void this.query(id, url(path, query), q, primary, options);
        });

        return { root, reload: root.reload };
    };

    private async query(
        id: string,
        base: URL,
        q: ListQuery,
        primary: boolean,
        options: ListingOptions,
    ) {
        const current = () => this.store.getState().lists[id];
        const prev = current();
        const back = q.direction && prev ? [...prev.back] : [];
        if (primary && !prev && base.searchParams.has('last')) {
            const saved = history.state?.back;
            if (Array.isArray(saved)) {
                for (const link of saved) {
                    if (typeof link === 'string' && url(link).pathname === base.pathname)
                        back.push(link);
                }
            }
        }
        const cursor =
            q.direction === 'refresh' && prev
                ? prev.cursor
                : q.direction === 'next'
                  ? prev.next
                  : q.direction === 'previous'
                    ? (back.pop() ?? prev.previous)
                    : base.href;

        if (!cursor) return;
        if (q.direction === 'next') back.push(prev.cursor);
        const request = ++this.sequence;
        const publish = (value: ListState) => this.store.dispatch({ type: 'list', id, value });
        const pending = {
            items: prev?.items ?? [],
            count: prev?.count ?? 0,
            loading: true,
            cursor,
            back,
            request,
        };
        publish(pending);

        if (primary) {
            const route = location.hash.split('?')[0] || '#series/';
            const params = url(cursor).searchParams;
            const currentParams = new URLSearchParams(location.hash.split('?')[1]);
            for (const key of detailKeys)
                if (currentParams.has(key)) params.set(key, currentParams.get(key)!);
            history.replaceState({ back }, '', route + '?' + params);
        }

        try {
            const page = options.localRows ? await options.localRows() : await this.load(cursor);
            if (current()?.request !== request) return;

            const items =
                options.localRows && q.search
                    ? rows(page).filter((item) =>
                          String(item[q.key] ?? '')
                              .toLocaleLowerCase()
                              .includes(q.search.toLocaleLowerCase()),
                      )
                    : rows(page);

            if (Array.isArray(page)) {
                const offset = (Number(url(cursor).searchParams.get('page') ?? 1) - 1) * q.size;
                const at = (index: number) => url(cursor, { page: index / q.size + 1 }).href;
                publish({
                    ...pending,
                    loading: false,
                    items: items.slice(offset, offset + q.size),
                    count: items.length,
                    previous: offset ? at(offset - q.size) : undefined,
                    next: offset + q.size < items.length ? at(offset + q.size) : undefined,
                });
            } else
                publish({
                    ...pending,
                    loading: false,
                    items,
                    count: page.count ?? items.length,
                    previous: page.previous,
                    next: page.next,
                });
        } catch (e) {
            if (current()?.request === request) {
                publish({ ...pending, loading: false, error: errorText(e) });
            }
        }
    }
}
