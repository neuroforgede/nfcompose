import type { Payload, SchemaField } from '../types.js';

export function changedValues(original: Payload, values: Payload): Payload {
    return Object.fromEntries(
        Object.entries(values).filter(
            ([key, value]) =>
                value instanceof File || JSON.stringify(original[key]) !== JSON.stringify(value),
        ),
    );
}

export function differences(before: Payload, after: Payload, fields: SchemaField[]) {
    const names = new Map(fields.map((f) => [f.external_id, f.name]));
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
        .map((key) => ({
            key,
            label: names.get(key) ?? key,
            before: before[key],
            after: after[key],
        }));
}
