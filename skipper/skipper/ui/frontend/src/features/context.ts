import type { ComposeContract } from '../contract.js';
import type { Entity, Filter, Path } from '../types.js';
import type { ColumnSource } from '../components/table.js';
import type { ListOptions, ResourceList } from '../components/list.js';

export interface ListingOptions extends ListOptions {
    // Aggregated resources, such as schema fields, have no single list endpoint.
    localRows?: () => Promise<Entity[]>;
}

export interface Workflow {
    username(): string;
    administrator(): boolean;
    api: ComposeContract['request'];
    all: ComposeContract['all'];
    metadata: ComposeContract['metadata'];
    listing(
        path: Path,
        cols: ColumnSource,
        open: (x: Entity) => unknown,
        options?: ListingOptions,
    ): { root: ResourceList; reload: () => void };
}

export const exact = (...keys: string[]): Filter[] =>
    keys.map((k) => [
        k,
        k === 'external_id' ? 'External ID' : k[0].toUpperCase() + k.slice(1).replaceAll('_', ' '),
    ]);
