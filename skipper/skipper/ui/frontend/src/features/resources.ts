import { openPage } from '../components/pages.js';
import {
    el,
    div,
    row,
    bar,
    btn,
    label,
    muted,
    notify,
    details,
    link,
    show,
} from '../components/dom.js';
import { field, input, select } from '../components/inputs.js';
import type { Workflow } from './context.js';
import { resources } from './resourceCatalog.js';

import type { Entity, SchemaField, Target } from '../types.js';
import type { Columns } from '../components/table.js';
import type { Forms } from './forms.js';

export type Resources = ReturnType<typeof createResources>;
type Tile = [string, string, string, () => unknown];

export function createResources(
    { api, all, listing }: Workflow,
    { edit, permission, remove }: Forms,
) {
    const nameOf = (x: Entity) => String(x.username ?? x.name ?? x.external_id ?? x.key ?? x.id);

    function eventFilters() {
        const nodes: Record<string, HTMLSelectElement | HTMLInputElement> = {
            state: select(['NEW', 'RETRY', 'FAILED', 'SUCCESS']),
            event_type: select([
                'DATA_POINT_CHANGED',
                'DATA_POINT_DELETED',
                'DATA_SERIES_TRUNCATED',
            ]),
        };

        for (const name of ['point_in_time', 'last_updated_at']) {
            for (const suffix of ['before', 'after']) {
                nodes[name + '_' + suffix] = input('', 'datetime-local');
            }
        }

        return {
            view: div(
                'filters',
                Object.entries(nodes).map(([k, n]) => field(label(k), n)),
            ),
            restore(query: Record<string, unknown>) {
                for (const [key, node] of Object.entries(nodes)) {
                    node.value = String(query[key] ?? '').replace(/Z$/, '');
                }
            },
            reset: () => Object.values(nodes).forEach((n) => (n.value = '')),
            read: () =>
                Object.fromEntries(
                    Object.entries(nodes).map(([k, n]) => [
                        k,
                        n.value && n.type === 'datetime-local' ? n.value + 'Z' : n.value,
                    ]),
                ),
        };
    }

    function engineFilter() {
        const s = select([], null, 'All engines');
        all(resources.engines.path!)
            .then((data) => data.forEach((x) => s.add(new Option(x.external_id, String(x.id)))))
            .catch(() => (s.disabled = true));

        return {
            view: div('filters', field('Engine', s)),
            restore(query: Record<string, unknown>) {
                if (query.engine_id) {
                    s.add(new Option('Selected engine', String(query.engine_id), true, true));
                }
            },
            read: () => ({ engine_id: s.value }),
            reset: () => (s.value = ''),
        };
    }

    function access(obj: Entity) {
        const target = div('');
        const tabs = bar(
            btn('User permissions', () => load('people'), 'user-round'),
            btn('Group permissions', () => load('teams'), 'users'),
        );

        function load(key: string) {
            target.replaceChildren(
                resource(
                    key,
                    String(key === 'people' ? obj.permission_user : obj.permission_group),
                ),
            );
        }

        load('people');
        return div('stack', tabs, target);
    }

    function resource(key: string, path?: string, schema: SchemaField[] = [], methods?: string[]) {
        if (!Object.hasOwn(resources, key)) throw Error('Unknown resource');
        const { path: base, noun, columns: keys, filters } = resources[key];
        const endpoint = path ?? base;
        if (!endpoint) throw Error('Open this resource from its parent.');

        const perms = ['people', 'teams'].includes(key);
        const readonly = ['health', 'events'].includes(key);
        const cols: Columns = keys.map((k) => [
            label(k),
            (x) =>
                k === 'targets'
                    ? (x[k] as Target[]).map((t) => t.target_external_id).join(', ')
                    : Array.isArray(x[k])
                      ? x[k].length + ' assigned'
                      : show(x[k]),
        ]);
        const actions =
            perms || readonly || (methods && !methods.includes('POST'))
                ? []
                : [
                      btn(
                          'New ' + noun,
                          () => edit('New ' + noun, endpoint, refresh, null, schema),
                          'plus',
                          'primary',
                      ),
                  ];
        const { root, reload: refresh } = listing(endpoint, cols, open, {
            filters:
                filters ??
                (perms || key === 'health'
                    ? [[keys[0], label(keys[0]), 'Search by ' + label(keys[0]).toLowerCase()]]
                    : []),
            localRows: perms || key === 'health' ? () => all(endpoint) : undefined,
            actions,
            custom: key === 'events' ? eventFilters() : key === 'endpoints' ? engineFilter() : null,
        });

        async function open(item: Entity) {
            if (perms) return permission(item.url, nameOf(item), refresh);

            const x = await api<
                Entity & {
                    user: string;
                    access: string;
                    path: string;
                    engine?: string;
                    groups?: string[];
                }
            >(item.url);
            const done = () => {
                d.close();
                refresh();
            };
            const controls = row(
                !readonly &&
                    (!methods || methods.includes('PATCH')) &&
                    btn('Edit', () => edit('Edit ' + noun, x.url, done, x, schema), 'pencil'),
                (!methods || methods.includes('DELETE')) &&
                    btn(
                        'Delete',
                        () => remove(noun, x.url, done, key === 'engines'),
                        'trash-2',
                        'red',
                    ),
            );

            if (x.permissions && typeof x.permissions === 'string') {
                controls.append(
                    btn(
                        'Permissions',
                        () => permission(String(x.permissions), nameOf(x), done),
                        'shield-check',
                    ),
                );
            }

            if (x.permission_user) {
                controls.append(
                    btn(
                        'Permissions',
                        () => openPage('Permissions · ' + nameOf(x), access(x)),
                        'shield-check',
                    ),
                );
            }

            if (key === 'tenants') {
                controls.append(
                    btn(
                        'Members',
                        () => openPage('Members · ' + x.name, resource('members', x.user)),
                        'users',
                    ),
                );
            }

            if (key === 'consumers') {
                controls.append(
                    btn(
                        'Delivery events',
                        () => openPage('Delivery events', resource('events', x.url + 'event/')),
                        'history',
                    ),
                );
            }

            if (key === 'engines') {
                controls.append(
                    btn('Secret', () => secret(x), 'key-round'),
                    link('Open engine', x.access),
                );
            }

            if (
                key === 'endpoints' &&
                x.method === 'GET' &&
                /^\/api\/flow\/impl\/[\w/-]+$/.test(x.path)
            ) {
                controls.append(x.public ? publicLink(x.path) : link('Open endpoint', x.path));
            }

            const visible = Object.fromEntries(
                Object.entries(x).filter(
                    ([k]) =>
                        ![
                            'url',
                            'permission_user',
                            'permission_group',
                            'permissions',
                            'access',
                            'secret',
                            'events',
                        ].includes(k),
                ),
            );

            if (key === 'tenants') delete visible.user;

            if (x.engine) {
                visible.engine = await api(x.engine)
                    .then(nameOf)
                    .catch(() => muted('Engine unavailable'));
            }

            if (x.groups) {
                visible.groups = (
                    await Promise.all(
                        x.groups.map((g) =>
                            api(g)
                                .then(nameOf)
                                .catch(() => g),
                        ),
                    )
                ).join(', ');
            }

            const d = openPage(
                label(noun) + ' · ' + nameOf(x),
                div('stack', controls, details(visible)),
            );
        }

        return root;
    }

    function publicLink(path: string) {
        return btn(
            'Public link',
            () => {
                const tenant = input('Tenant name');
                tenant.required = true;
                openPage(
                    'Public endpoint',
                    field('Tenant name', tenant),
                    () => {
                        const prefix =
                            '/api/flow/public/impl/' + encodeURIComponent(tenant.value) + '/';
                        openPage(
                            'Public endpoint',
                            link('Open endpoint', path.replace('/api/flow/impl/', prefix)),
                        );
                    },
                    'Create link',
                );
            },
            'link',
        );
    }

    async function secret(x: Entity) {
        const path = String(x.secret);
        const data = await api(path);
        const d = openPage(
            'Engine secret',
            div(
                'stack',
                details(data),
                row(
                    btn(
                        'Change secret',
                        () => edit('Change secret', path, () => d.close(), {}, [], 'PUT'),
                        'key-round',
                    ),
                    btn(
                        'Rotate secret',
                        () => {
                            openPage(
                                'Invalidate the current secret?',
                                'Connected services will need the new secret.',
                                async () => {
                                    await api(path, 'DELETE');
                                    d.close();
                                    notify('Secret rotated');
                                },
                                'Rotate',
                                true,
                            );
                        },
                        'refresh-cw',
                        'red',
                    ),
                ),
            ),
        );
    }

    function tiles(items: (Tile | false)[]) {
        return div(
            'tiles',
            items
                .filter((item): item is Tile => !!item)
                .map(([name, description, i, action]) => btnTile(name, description, i, action)),
        );
    }

    function btnTile(name: string, description: string, i: string, action: () => unknown) {
        const tile = btn(name, action, i, 'tile square');
        tile.append(div('stack', el('strong', '', name), muted(description)));
        return tile;
    }

    return { resource, access, tiles };
}
