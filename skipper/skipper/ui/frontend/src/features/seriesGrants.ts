export const methods = [
    ['get', 'View'],
    ['post', 'Create'],
    ['patch', 'Edit'],
    ['put', 'Replace'],
    ['delete', 'Delete'],
    ['options', 'Metadata'],
    ['head', 'Headers'],
] as const;

export const subjects = [
    ['data_series', 'Data series'],
    ['data_point', 'Records'],
    ['history_data_point', 'Record history'],
    ['structure_element', 'Schema fields'],
    ['data_point_bulk', 'Bulk records'],
    ['check_external_ids', 'External ID checks'],
    ['consumer', 'Consumers'],
    ['cube_sql', 'Cube SQL'],
    ['create_view', 'Database views'],
    ['prune_history', 'History cleanup'],
    ['permission', 'Permissions'],
] as const;

// Only include codes offered by this endpoint. Global responses also contain
// unrelated account permissions, which the series editor must leave alone.
export function grantRows(choices: string[]) {
    const available = new Set(choices);

    return subjects
        .map(([action, title]) => ({
            title,
            codes: methods.map(([verb]) => {
                const code = `dataseries.ds_${verb}_${action}`;
                return available.has(code) ? code : undefined;
            }),
        }))
        .filter((row) => row.codes.some(Boolean));
}

// Both PATCH and PUT replace the entire list of direct grants. Apply only
// edited checkboxes to a fresh read so other grants survive the update.
export function mergeGrants(
    current: string[],
    initial: string[],
    selections: Map<string, boolean>,
) {
    const result = new Set(current);

    for (const [code, checked] of selections) {
        if (initial.includes(code) === checked) continue;

        if (checked) result.add(code);
        else result.delete(code);
    }

    return [...result];
}

const reader = ['get_data_series', 'get_data_point'];
const contributor = [...reader, 'post_data_point', 'patch_data_point'];
const manager = [
    ...contributor,
    'delete_data_point',
    'put_data_point',
    'get_history_data_point',
    'post_data_point_bulk',
    'post_check_external_ids',
];
const structure = [
    'get_data_series',
    'get_structure_element',
    'options_structure_element',
    'post_structure_element',
    'patch_structure_element',
    'put_structure_element',
    'delete_structure_element',
];

// Presets are additive. Never revoke unrelated grants or assign a code
// that the endpoint has not offered.
export function grantPresets(choices: string[]) {
    const templates: Record<string, string[]> = {
        Reader: reader,
        Analyst: [...reader, 'get_history_data_point'],
        Contributor: contributor,
        'Data manager': manager,
        'Schema manager': structure,
        'Series administrator': [
            ...manager,
            ...structure,
            'get_permission',
            'options_permission',
            'put_permission',
            'patch_permission',
            'get_consumer',
            'get_cube_sql',
            'options_data_series',
            'patch_data_series',
            'put_data_series',
        ],
    };
    return Object.entries(templates)
        .map(([title, keys]) => ({
            title,
            codes: [...new Set(keys)].map((key) => 'dataseries.ds_' + key),
        }))
        .filter(({ codes }) => codes.every((code) => choices.includes(code)));
}
