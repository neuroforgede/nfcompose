import type { Entity } from '../types.js';

interface Backend {
    backend_type: string;
    schema_name: string;
    tables: string[];
    views: string[];
    materialized_views: string[];
}

export type StorageReport = Record<string, Backend>;

export interface StorageObject {
    name: string;
    kind: 'Table' | 'Current records' | 'Record history' | 'View' | 'Materialized view';
    title: string;
    series?: Entity;
}

export interface StorageSchema {
    engine: string;
    name: string;
    modes: string[];
    objects: StorageObject[];
}

const modes: Record<string, string> = {
    DYNAMIC_SQL_MATERIALIZED_FLAT_HISTORY: 'SQL with history',
    DYNAMIC_SQL_NO_HISTORY: 'SQL without history',
    DYNAMIC_SQL_MATERIALIZED: 'Materialized SQL',
    DYNAMIC_SQL_V1: 'SQL v1',
};

export function modeName(key: string) {
    const name = key.replace(/^StorageBackendType\./, '');
    return modes[name] ?? name.replaceAll('_', ' ');
}

interface SchemaGroup {
    engine: string;
    name: string;
    modes: string[];
    tables: Set<string>;
    views: Set<string>;
    materialized: Set<string>;
}

function groupSchemas(report: StorageReport) {
    const schemas = new Map<string, SchemaGroup>();

    for (const [mode, backend] of Object.entries(report)) {
        const { backend_type: engine, schema_name: name } = backend;
        const key = JSON.stringify([engine, name]);
        let group = schemas.get(key);

        if (!group) {
            group = {
                engine,
                name,
                modes: [],
                tables: new Set(),
                views: new Set(),
                materialized: new Set(),
            };
            schemas.set(key, group);
        }

        group.modes.push(modeName(mode));
        backend.tables.forEach((value) => group.tables.add(value));
        backend.views.forEach((value) => group.views.add(value));
        backend.materialized_views.forEach((value) => group.materialized.add(value));
    }

    return schemas.values();
}

// Skipper truncates table names to 60 characters. Only the UUID is a reliable join key.
const generatedName = /^_(mat|mfhist)_([0-9a-f-]{36})_(.*)$/i;

function objectsFor(group: SchemaGroup, series: Map<string, Entity>) {
    const objects: StorageObject[] = [];
    const suffixes = new Map<string, string>();

    for (const name of group.tables) {
        const match = generatedName.exec(name);
        if (!match) continue;

        // Both tables share a prefix of the same external ID. Keep the longest known part.
        const [, , id, suffix] = match;
        if (suffix.length > (suffixes.get(id)?.length ?? 0)) suffixes.set(id, suffix);
    }

    for (const name of group.tables) {
        // INFORMATION_SCHEMA.tables also includes ordinary views.
        if (group.views.has(name) || group.materialized.has(name)) continue;

        const match = generatedName.exec(name);
        if (!match) {
            objects.push({ name, kind: 'Table', title: name });
            continue;
        }

        const [, prefix, id] = match;
        const linked = series.get(id);
        objects.push({
            name,
            kind: prefix === 'mat' ? 'Current records' : 'Record history',
            title: linked?.name || linked?.external_id || suffixes.get(id) || name,
            series: linked,
        });
    }

    for (const name of group.views) {
        if (!group.materialized.has(name)) objects.push({ name, kind: 'View', title: name });
    }

    for (const name of group.materialized) {
        objects.push({ name, kind: 'Materialized view', title: name });
    }

    return objects.sort(
        (a, b) =>
            Number(!!b.series) - Number(!!a.series) ||
            a.title.localeCompare(b.title) ||
            a.kind.localeCompare(b.kind),
    );
}

export function inventory(report: StorageReport, accessible: Entity[]): StorageSchema[] {
    const series = new Map(accessible.map((item) => [String(item.id), item]));
    return Array.from(groupSchemas(report), (group) => ({
        engine: group.engine,
        name: group.name,
        modes: group.modes,
        objects: objectsFor(group, series),
    }));
}
