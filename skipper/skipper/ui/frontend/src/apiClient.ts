import type { Collection, Credentials, Entity, Method, Path, Spec, User } from './types.js';
import { ApiError, SessionExpired, type ComposeContract } from './contract.js';

import { auth, rows, url } from './rest.js';

function message(data: unknown): string {
    if (typeof data === 'string') return data;
    if (Array.isArray(data)) return data.map(message).join('\n');

    if (data && typeof data === 'object') {
        return Object.entries(data)
            .map(([k, v]) =>
                k === 'detail' ? message(v) : k.replaceAll('_', ' ') + ': ' + message(v),
            )
            .join('\n');
    }

    return String(data);
}

export class ApiClient implements ComposeContract {
    async login(credentials: Credentials) {
        await this.request(
            auth + 'login/',
            'POST',
            new URLSearchParams({ ...credentials, next: '/ui/' }),
        );
        const user = await this.session();
        if (!user) throw Error('Sign-in failed. Check your username and password.');
        return user;
    }

    async logout() {
        await this.request(auth + 'logout/', 'POST', new URLSearchParams({ next: '/ui/' }));
        if (await this.session()) throw Error('Could not sign out');
    }

    list(path: Path) {
        return this.request<Collection>(path);
    }

    async session(): Promise<User | null> {
        const r = await fetch(auth + 'check/', { cache: 'no-store' });
        if (r.ok) return r.json();
        if (r.status === 403 || r.status === 401) return null;
        throw Error('Session service unavailable (' + r.status + ')');
    }

    async request<T = Entity>(
        path: Path,
        method: Method = 'GET',
        body?: unknown,
        headers: Record<string, string> = {},
    ): Promise<T> {
        const u = url(path);
        const write = !['GET', 'OPTIONS', 'HEAD'].includes(method);

        if (write) {
            const { csrftoken } = await this.request<{ csrftoken: string }>(auth + 'csrftoken/');
            headers['X-CSRFToken'] = csrftoken;

            if (
                body != null &&
                !(
                    body instanceof FormData ||
                    body instanceof URLSearchParams ||
                    body instanceof Blob
                )
            ) {
                headers['Content-Type'] = 'application/json';
                body = JSON.stringify(body);
            }
        }

        const login = u.pathname === auth + 'login/' || u.pathname === auth + 'logout/';
        const r = await fetch(u, {
            method,
            headers,
            body: body as BodyInit | undefined,
            cache: 'no-store',
            redirect: login ? 'manual' : 'error',
        });

        if (login && r.type === 'opaqueredirect') return undefined as T;
        const text = await r.text();
        let data = text;
        if (text && r.headers.get('content-type')?.includes('json')) data = JSON.parse(text);

        if (!r.ok) {
            if (!login && [401, 403].includes(r.status) && !(await this.session())) {
                throw new SessionExpired();
            }

            const detail = r.headers.get('content-type')?.includes('html')
                ? r.statusText
                : message(data) || r.statusText;

            throw new ApiError(r.status, detail);
        }

        return data as T;
    }

    async all(path: Path) {
        const result: Entity[] = [];
        let next: Path | undefined = url(path, { pagesize: 100 });
        while (next) {
            const page = await this.list(next);
            result.push(...rows(page));
            next = Array.isArray(page) ? undefined : page.next;
        }

        return result;
    }

    async metadata(path: Path, method: Method) {
        const data = await this.request<{ actions?: Partial<Record<Method, Spec>> }>(
            path,
            'OPTIONS',
        );

        if (!data.actions?.[method]) {
            throw Error('This action is unavailable for your account or this resource.');
        }

        return data.actions[method];
    }
}
