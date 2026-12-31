import type { Collection, Credentials, Entity, Method, Path, Spec, User } from './types.js';

export interface ComposeContract {
    session(): Promise<User | null>;
    login(credentials: Credentials): Promise<User>;
    logout(): Promise<void>;
    list(path: Path): Promise<Collection>;
    all(path: Path): Promise<Entity[]>;
    metadata(path: Path, method: Method): Promise<Spec>;
    request<T = Entity>(
        path: Path,
        method?: Method,
        body?: unknown,
        headers?: Record<string, string>,
    ): Promise<T>;
}

export class SessionExpired extends Error {
    constructor() {
        super('Session expired. Sign in and retry.');
    }
}

export class ApiError extends Error {
    constructor(
        readonly status: number,
        detail: string,
    ) {
        super(`${status} · ${detail}`);
    }
}
