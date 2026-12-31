import type { Series, Method } from '../types.js';

export function can(ds: Series, action: string, method: Method = 'GET') {
    return ds.capabilities?.[action]?.includes(method) ?? false;
}

export function canManage(ds: Series) {
    return (
        can(ds, 'data_series', 'PATCH') ||
        can(ds, 'data_series', 'DELETE') ||
        can(ds, 'cube_sql') ||
        ['create_view', 'prune_history', 'prune_metamodel', 'truncate_data_series'].some((action) =>
            can(ds, action, 'POST'),
        )
    );
}
