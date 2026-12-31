import type { Filter } from '../types.js';
import { auth } from '../rest.js';
import { exact } from './context.js';

interface Resource {
    path?: string;
    noun: string;
    columns: string[];
    filters?: Filter[];
}

export const resources: Record<string, Resource> = {
    users: {
        path: auth + 'user/',
        noun: 'user',
        columns: ['username', 'email', 'is_active', 'fully_qualified'],
        filters: exact('username', 'fully_qualified'),
    },
    groups: {
        path: auth + 'group/',
        noun: 'group',
        columns: ['name', 'fully_qualified'],
        filters: exact('name', 'fully_qualified'),
    },
    accounts: {
        path: '/api/core/user/',
        noun: 'user',
        columns: ['username', 'email', 'is_active'],
        filters: exact('username'),
    },
    tenants: {
        path: '/api/core/tenant/',
        noun: 'tenant',
        columns: ['name'],
        filters: exact('name'),
    },
    members: {
        noun: 'member',
        columns: ['username', 'tenant_manager', 'system'],
        filters: exact('username'),
    },
    engines: {
        path: '/api/flow/engine/',
        noun: 'engine',
        columns: ['external_id', 'upstream'],
        filters: exact('external_id'),
    },
    endpoints: {
        path: '/api/flow/httpendpoint/',
        noun: 'endpoint',
        columns: ['external_id', 'method', 'path', 'public'],
        filters: exact('external_id'),
    },
    consumers: {
        noun: 'consumer',
        columns: ['name', 'external_id', 'health', 'mode', 'target'],
        filters: exact('name', 'external_id'),
    },
    events: {
        noun: 'event',
        columns: ['event_type', 'state', 'point_in_time', 'retries', 'status_code'],
    },
    indexes: {
        noun: 'index',
        columns: ['name', 'external_id', 'targets'],
        filters: exact('name', 'external_id'),
    },
    health: {
        path: '/api/health/subsystem/',
        noun: 'subsystem',
        columns: ['key', 'health', 'last_check', 'time_taken'],
    },
    people: { noun: 'user', columns: ['username', 'user_permissions'] },
    teams: { noun: 'group', columns: ['name', 'group_permissions'] },
};
