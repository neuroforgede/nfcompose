import { div, el, muted, loading, errorText } from '../components/dom.js';
import { auth, url } from '../rest.js';
import type { Workflow } from './context.js';
import type { Entity, Series } from '../types.js';
import { methods, grantRows } from './seriesGrants.js';

interface GlobalUser extends Entity {
    groups: string[];
    permissions: string;
}

interface GroupGrants {
    group_permissions: string[];
}

interface UserGrants {
    user_permissions: string[];
}

// Read only what this administrator can already inspect through the user
// and group APIs. A missing response cannot be interpreted as no access.
export function grantOverview(
    api: Workflow['api'],
    ds: Series,
    item: Entity,
    direct: string[],
    choices: string[],
) {
    const view = el('details', '', el('summary', '', 'Review saved access and missing grants'));
    const output = div('stack');
    view.append(output);
    view.ontoggle = async () => {
        if (!view.open) return;
        output.replaceChildren(loading('Reading user and group grants…'));

        try {
            const user = await api<GlobalUser>(auth + 'user/' + item.id + '/');
            const global = new Set((await api<UserGrants>(user.permissions)).user_permissions);
            const series = new Set(direct);

            for (const path of user.groups) {
                const id = url(path).pathname.split('/').at(-2);
                const [scoped, account] = await Promise.all([
                    api<GroupGrants>(ds.permission_group + id + '/'),
                    api<GroupGrants>(path + 'permission/'),
                ]);
                scoped.group_permissions.forEach((code) => series.add(code));
                account.group_permissions.forEach((code) => global.add(code));
            }

            const base = 'dataseries.ds_get_data_series';
            const lines = grantRows(choices).flatMap(({ title, codes }) =>
                codes.flatMap((code, index) => {
                    if (!code || (!series.has(code) && !global.has(code))) return [];
                    const missing = [];
                    if (!global.has(base)) missing.push('global series view');
                    if (!series.has(base)) missing.push('series view');
                    if (code !== base && !global.has(code)) missing.push('global grant');
                    if (code !== base && !series.has(code)) missing.push('series grant');

                    return [
                        el(
                            'li',
                            '',
                            methods[index][1] +
                                ' · ' +
                                title +
                                ' — ' +
                                (missing.length
                                    ? 'Missing ' + missing.join(', ')
                                    : 'Granted at both levels'),
                        ),
                    ];
                }),
            );
            output.replaceChildren(
                muted(
                    'Saved user and group grants. Account status, series locks and maintenance can still restrict access.',
                ),
                lines.length ? el('ul', '', lines) : muted('No matching grants.'),
            );
        } catch (e) {
            output.replaceChildren(
                muted('Cannot verify all account and group grants. ' + errorText(e)),
            );
        }
    };

    return view;
}
