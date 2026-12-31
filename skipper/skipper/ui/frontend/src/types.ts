export type Path = string | URL;
export type Query = Record<string, unknown>;
export type Method = 'GET' | 'OPTIONS' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface User {
    username: string;
    groups: string[];
    staff: boolean;
    superuser: boolean;
}

export interface Credentials {
    username: string;
    password: string;
}

export interface Route {
    page: string;
    id?: string;
    tab?: string;
}

export interface FieldSpec {
    type: string;
    required?: boolean;
    read_only?: boolean;
    max_length?: number;
    choices?: { value: string; display_name: string }[];
}

export type Spec = Record<string, FieldSpec>;
export type Payload = Record<string, unknown>;

export interface RecordInput {
    external_id: string;
    identify_dimensions_by_external_id: boolean;
    payload: Payload;
}

export interface Version {
    point_in_time: string;
    record_source: string;
}

export interface Target {
    target_id: string;
    target_type: string;
    target_external_id?: string;
}

// DRF returns different projections for each resource. Keep dynamic fields unknown.
export interface Entity {
    [key: string]: unknown;
    url: string;
    id: string | number;
    external_id: string;
    name?: string;
    username?: string;
    key?: string;
    payload?: Payload;
    history_url?: string;
    versions?: { data_point: Version[] };
}

export interface Series extends Entity {
    id: string;
    name: string;
    capabilities?: Record<string, Method[]>;
    backend: string;
    allow_extra_fields: boolean;
    data_point_structure?: { payload: Record<string, string> };
    dimensions: string;
    data_points: string;
    history_data_points: string;
    data_points_bulk: string;
    data_point_validate_external_ids: string;
    consumers: string;
    permission_user: string;
    permission_group: string;
    indexes?: string;
    cube_sql: string;
    create_view: string;
    prune_history: string;
    prune_meta_model: string;
    truncate: string;
}

export type Kind =
    | 'string'
    | 'text'
    | 'timestamp'
    | 'boolean'
    | 'float'
    | 'dimension'
    | 'image'
    | 'file'
    | 'json';

export interface SchemaField {
    id?: string;
    url?: string;
    external_id: string;
    name: string;
    kind: Kind;
    reference?: string;
    optional: boolean;
    last_modified_at?: string;
}

export interface Page {
    results?: Entity[];
    data?: Entity[];
    next?: string;
    previous?: string;
    count?: number;
}

export type Collection = Page | Entity[];
export type Filter = [key: string, title: string, hint?: string];

export interface ListQuery {
    search: string;
    key: string;
    size: number;
    direction?: 'next' | 'previous' | 'refresh';
    custom: Query;
}

export interface ListState {
    items: Entity[];
    count: number;
    previous?: string;
    next?: string;
    loading: boolean;
    error?: string;
    cursor: string;
    back: string[];
    request: number;
}
