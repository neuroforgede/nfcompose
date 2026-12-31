import type { ListState, Route, User } from './types.js';

export interface AppState {
    user: User | null;
    locked: boolean;
    route: Route;
    busyCount: number;
    error: string;
    lists: Record<string, ListState>;
}

export type Action =
    | { type: 'session'; user: User | null }
    | { type: 'expired' }
    | { type: 'navigate'; route: Route }
    | { type: 'busy'; delta: 1 | -1 }
    | { type: 'error'; message: string }
    | { type: 'list'; id: string; value: ListState }
    | { type: 'release'; id: string };

export function initialState(): AppState {
    return {
        user: null,
        locked: false,
        route: { page: 'series' },
        busyCount: 0,
        error: '',
        lists: {},
    };
}

export function reduce(state: AppState, action: Action): AppState {
    switch (action.type) {
        case 'session':
            return { ...state, user: action.user, locked: !action.user, error: '' };
        case 'expired':
            return state.locked ? state : { ...state, locked: true };
        case 'navigate':
            return { ...state, route: action.route, error: '' };
        case 'busy':
            return { ...state, busyCount: Math.max(0, state.busyCount + action.delta) };
        case 'error':
            return { ...state, error: action.message };
        case 'list':
            return { ...state, lists: { ...state.lists, [action.id]: action.value } };
        case 'release': {
            const lists = { ...state.lists };
            delete lists[action.id];
            return { ...state, lists };
        }
    }
}

type Listener = (state: AppState, previous: AppState) => void;

export class AppStore {
    private state = initialState();
    private listeners = new Set<Listener>();

    getState() {
        return this.state;
    }

    subscribe(listener: Listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    dispatch(action: Action) {
        const previous = this.state;
        const next = reduce(previous, action);
        if (next === previous) return;
        this.state = next;
        this.listeners.forEach((listener) => listener(next, previous));
    }
}
