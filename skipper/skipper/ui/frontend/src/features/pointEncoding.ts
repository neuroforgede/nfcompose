import type { RecordInput, SchemaField } from '../types.js';

// Django's multipart parser decodes dotted keys and batch-N prefixes.
export function encodePoints(points: RecordInput[], schema: SchemaField[], bulk: boolean) {
    if (!points.some((p) => Object.values(p.payload).some((v) => v instanceof File))) {
        return bulk ? { batch: points } : points[0];
    }

    const data = new FormData();
    points.forEach((p, i) => {
        const prefix = bulk ? 'batch-' + i + '.' : '';
        data.append(prefix + 'external_id', p.external_id);
        data.append(prefix + 'identify_dimensions_by_external_id', 'true');

        for (const [k, v] of Object.entries(p.payload)) {
            const json = schema.find((f) => f.external_id === k)?.kind === 'json';
            data.append(
                prefix + 'payload.' + k,
                json ? JSON.stringify(v) : v instanceof File ? v : String(v ?? ''),
            );
        }
    });

    return data;
}
