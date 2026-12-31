import { resetPages } from './components/pages.js';
import { leaveDraft, modified } from './components/drafts.js';
import { createStorage } from './features/storage.js';
import { createServices } from './features/services.js';
import { type AppState, AppStore } from './appStore.js';
import { resources } from './features/resourceCatalog.js';
import { url } from './rest.js';
import { ApiError, SessionExpired, type ComposeContract } from './contract.js';
import type { Credentials, Route, User } from './types.js';
import { errorText, notify } from './components/dom.js';
import type { Shell, Authentication } from './components/shell.js';
import { ListController } from './listController.js';
import { createForms } from './features/forms.js';
import { createPoints } from './features/points.js';
import { createSeries } from './features/series.js';
import { createResources } from './features/resources.js';
import type { Workflow } from './features/context.js';

function route(): Route {
    const [page = 'series', id, tab] = location.hash
        .slice(1)
        .split('?')[0]
        .split('/')
        .filter(Boolean);

    return { page, id, tab };
}

export class Orchestrator {
    private readonly listeners = new AbortController();
    private readonly resources;
    private readonly services;
    private readonly series;
    private readonly storage;
    private readonly shell = document.querySelector<Shell>('nf-shell')!;
    private readonly auth = document.querySelector<Authentication>('nf-auth')!;

    constructor(
        private store: AppStore,
        private client: ComposeContract,
    ) {
        const controller = new ListController(store, (path) => this.run(() => client.list(path)));
        const actions: Workflow = {
            username: () => this.store.getState().user!.username,
            administrator: () => !!this.store.getState().user?.superuser,
            api: (...args) => this.run(() => client.request(...args)),
            metadata: (...args) => this.run(() => client.metadata(...args)),
            all: (path) => this.run(() => client.all(path)),
            listing: controller.listing,
        };
        const forms = createForms(actions);
        this.storage = createStorage(actions);
        this.resources = createResources(actions, forms);
        this.services = createServices(actions, forms, this.resources.tiles);
        this.series = createSeries(actions, forms, this.resources, createPoints(actions, forms));
    }

    private async run<T>(operation: () => Promise<T>) {
        this.store.dispatch({ type: 'busy', delta: 1 });

        try {
            return await operation();
        } catch (e) {
            if (e instanceof SessionExpired) this.store.dispatch({ type: 'expired' });
            throw e;
        } finally {
            this.store.dispatch({ type: 'busy', delta: -1 });
        }
    }

    init(user: User) {
        const { signal } = this.listeners;
        const unsubscribe = this.store.subscribe((s, p) => this.reconcile(s, p));
        this.auth.addEventListener(
            'sign-in',
            (e) => this.login((e as CustomEvent<Credentials>).detail),
            { signal },
        );
        this.shell.addEventListener('sign-out', () => leaveDraft(() => void this.logout()), {
            signal,
        });
        window.addEventListener(
            'hashchange',
            (event) => {
                if (this.store.getState().locked) {
                    history.replaceState(history.state, '', event.oldURL);
                    return;
                }
                const draft = modified();
                if (!draft) return this.navigate();

                history.replaceState(history.state, '', event.oldURL);
                leaveDraft(() => {
                    location.hash = new URL(event.newURL).hash;
                }, draft);
            },
            { signal },
        );
        document.addEventListener('visibilitychange', this.check, { signal });
        const timer = setInterval(this.check, 60000);
        signal.addEventListener('abort', () => {
            unsubscribe();
            clearInterval(timer);
        });
        this.navigate();
        this.store.dispatch({ type: 'session', user });
    }

    dispose() {
        this.listeners.abort();
    }

    private navigate = () => this.store.dispatch({ type: 'navigate', route: route() });
    private check = async () => {
        const state = this.store.getState();
        if (document.hidden || state.locked) return;

        try {
            const user = await this.client.session();
            if (this.store.getState().user !== state.user) return;

            if (!state.user) {
                this.store.dispatch({ type: 'session', user });
            } else if (!user) {
                this.store.dispatch({ type: 'expired' });
            } else if (state.user.username !== user.username) location.reload();
        } catch (e) {
            this.store.dispatch({ type: 'error', message: errorText(e) });
        }
    };

    private async login(credentials: Credentials) {
        try {
            const prior = this.store.getState().user;
            const user = await this.run(() => this.client.login(credentials));
            if (prior && prior.username !== user.username) return location.reload();
            this.store.dispatch({ type: 'session', user });
        } catch (e) {
            this.store.dispatch({ type: 'error', message: errorText(e) });
        }
    }

    private async logout() {
        try {
            await this.run(() => this.client.logout());
            history.replaceState(null, '', '/ui/');
            location.reload();
        } catch (e) {
            this.store.dispatch({ type: 'error', message: errorText(e) });
        }
    }

    private reconcile(state: AppState, previous: AppState) {
        if (state.busyCount !== previous.busyCount) {
            this.shell.busy = this.auth.busy = state.busyCount > 0;
        }

        if (state.error !== previous.error || state.locked !== previous.locked) {
            this.auth.message = state.locked ? state.error : '';
            this.shell.message = state.locked ? '' : state.error;
        }

        if (state.locked !== previous.locked) {
            if (state.locked) {
                this.auth.session = state.user;
                this.shell.hidden = true;
            } else {
                this.shell.hidden = false;
                this.auth.session = undefined;
            }
        }

        if (!state.user || state.locked) return;
        if (state.user !== previous.user) {
            this.shell.hideSections([]);
            if (!state.user.superuser) void this.checkNavigation(state.user);
        }

        if (previous.locked && document.querySelector('.task-page, form[data-draft]')) {
            notify('Signed in. Retry your changes.');
            return;
        }

        if (state.route !== previous.route || state.user !== previous.user) {
            void this.render(state.route);
        }
    }

    private async checkNavigation(user: NonNullable<AppState['user']>) {
        // GET and OPTIONS need different grants. Only a denied list request
        // is evidence that a navigation link should be hidden.
        const denied: string[] = [];
        const sections = [
            'users',
            'groups',
            'accounts',
            'tenants',
            'engines',
            'endpoints',
            'health',
        ];
        const paths = sections.map((key) => [key, resources[key].path!]);
        paths.push(['queues', '/api/task/queue/'], ['storage', '/api/dataseries/storage/data/']);
        await Promise.all(
            paths.map(async ([key, path]) => {
                try {
                    await this.client.request<unknown>(url(path, { pagesize: 1 }));
                } catch (error) {
                    if (error instanceof ApiError && error.status === 403) denied.push(key);
                }
            }),
        );
        if (this.store.getState().user === user) this.shell.hideSections(denied);
    }

    private async render(current: Route) {
        resetPages();

        this.shell.beginNavigation(current);
        const { page, id, tab } = current;

        try {
            const views: Record<string, () => HTMLElement | Promise<HTMLElement>> = {
                series: () =>
                    id ? this.series.workspace(id, tab, this.navigate) : this.series.catalog(),
                storage: () => this.storage(id),
                services: () => this.shell.serviceLinks(),
                ...this.services,
            };
            const content = Object.hasOwn(views, page)
                ? await views[page]()
                : this.resources.resource(page);

            if (this.store.getState().route === current) this.shell.show(current, content);
        } catch (e) {
            if (this.store.getState().route === current) {
                this.shell.show(current);
                this.store.dispatch({ type: 'error', message: errorText(e) });
            }
        }
    }
}
