import type { Collection, Path, Query } from './types.js';

export const auth = '/api/common/auth/';
export const series = '/api/dataseries/dataseries/';

export const rows = (data: Collection) =>
    Array.isArray(data) ? data : (data.results ?? data.data ?? []);

export function url(path: Path, query: Query = {}) {
    const u = new URL(path, location.origin);

    if (u.origin !== location.origin || !u.pathname.startsWith('/api/')) {
        throw Error('Unexpected API location');
    }

    for (const [k, v] of Object.entries(query)) {
        if (v == null || v === '' || v === false) continue;
        u.searchParams.delete(k);

        for (const x of Array.isArray(v) ? v : [v]) u.searchParams.append(k, x);
    }

    return u;
}
