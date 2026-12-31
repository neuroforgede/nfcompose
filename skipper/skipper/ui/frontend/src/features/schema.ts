import { ApiError } from '../contract.js';
import type { Kind, SchemaField, Series } from '../types.js';
import { label } from '../components/dom.js';

export const types: Record<Kind, string> = {
    string: 'type',
    float: 'hash',
    boolean: 'toggle-right',
    timestamp: 'calendar',
    dimension: 'link',
    text: 'file-text',
    json: 'braces',
    file: 'paperclip',
    image: 'image',
};

export const fieldKey = (k: Kind) => (k === 'dimension' ? 'dimensions' : k + '_facts');

export async function schemaFor(
    ds: Partial<Series>,
    api: (path: string) => Promise<Omit<SchemaField, 'kind'>[]>,
): Promise<SchemaField[]> {
    const groups = await Promise.all(
        (Object.keys(types) as Kind[]).map(async (kind) => {
            const path = ds[fieldKey(kind)];
            if (!path || (ds.capabilities && !ds.capabilities.structure_element?.includes('GET')))
                return [];

            try {
                return (await api(String(path))).map((f) => ({ ...f, kind }));
            } catch (e) {
                if (!(e instanceof ApiError) || e.status !== 403) throw e;
                return [];
            }
        }),
    );
    const fields: SchemaField[] = groups.flat();

    // A record reader may lack permission to list structure elements.
    for (const [external_id, desc] of Object.entries(ds.data_point_structure?.payload ?? {})) {
        if (fields.some((f) => f.external_id === external_id)) continue;
        const kind = (desc.match(/value for (\w+)/)?.[1] ?? 'string') as Kind;
        fields.push({
            external_id,
            kind,
            name: desc.match(/\('(.*)'\)$/)?.[1] ?? label(external_id),
            optional: desc.startsWith('optional'),
        });
    }

    return fields;
}
