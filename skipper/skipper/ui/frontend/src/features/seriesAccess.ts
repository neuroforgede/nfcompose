import { btn, div, el, icon, muted, row, notify } from '../components/dom.js';
import { check } from '../components/inputs.js';
import { inlineWorkspace } from '../components/inlineWorkspace.js';
import { auth } from '../rest.js';
import type { Entity, Series } from '../types.js';
import type { Workflow } from './context.js';
import type { Forms } from './forms.js';
import { workspaceLinks } from './workspaceLinks.js';
import { failure } from '../components/dom.js';
import { grantOverview } from './grantOverview.js';
import { can } from './access.js';
import { grantPresets, grantRows, mergeGrants, methods } from './seriesGrants.js';

function grantMatrix(choices: string[], initial: string[]) {
    const rows = grantRows(choices);
    if (!rows.length) throw Error('No series permissions are available for this account.');

    const inputs = new Map<string, HTMLInputElement>();
    const headings = methods.map(([verb, title]) =>
        el('th', { title: verb.toUpperCase(), scope: 'col' }, title),
    );

    const body = rows.map(({ title, codes }) => {
        const cells = codes.map((code, index) => {
            if (!code) return el('td', '', muted('—'));

            const box = el('input', {
                type: 'checkbox',
                checked: initial.includes(code),
                title: code,
            });
            box.setAttribute('aria-label', methods[index][1] + ' · ' + title);
            inputs.set(code, box);

            return el('td', '', box);
        });

        return el('tr', '', el('th', { scope: 'row' }, title), cells);
    });

    const table = el(
        'table',
        'grant-matrix',
        el('thead', '', el('tr', '', el('th', '', 'Resource'), headings)),
        el('tbody', '', body),
    );

    return {
        view: div(
            'stack',
            el(
                'details',
                '',
                el('summary', '', 'Add a permission preset'),
                muted(
                    'Presets select additional grants. Review the changes before saving. Series administrator includes permission management.',
                ),
                row(
                    ...grantPresets(choices).map(({ title, codes }) =>
                        btn(title, () => {
                            for (const code of codes) {
                                const box = inputs.get(code);
                                if (box && !box.checked) {
                                    box.checked = true;
                                    box.dispatchEvent(new Event('change', { bubbles: true }));
                                }
                            }
                        }),
                    ),
                ),
            ),
            div('scroll', table),
        ),
        read(current: string[]) {
            const selected = new Map<string, boolean>();
            inputs.forEach((box, code) => selected.set(code, box.checked));
            return mergeGrants(current, initial, selected);
        },
    };
}

type Grantee = 'user' | 'group';
type Assignments = Record<string, string[]>;

export function seriesAccess(ds: Series, { api, metadata, listing }: Workflow, forms: Forms) {
    const target = div('');
    const users = btn('User permissions', () => display('user'), 'user-round');
    const groups = btn('Group permissions', () => display('group'), 'users');
    const { view, present } = inlineWorkspace(
        div('stack', row(users, groups), target),
        'Back to permissions',
    );

    const links = workspaceLinks(view);
    const detail = links.get('grant')?.match(/^(user|group)-(global|series)-(\d+)$/);

    function display(kind: Grantee) {
        const user = kind === 'user';
        users.setAttribute('aria-pressed', String(user));
        groups.setAttribute('aria-pressed', String(!user));

        const path = user ? ds.permission_user : ds.permission_group;
        const account = auth + kind + '/';
        const field = kind + '_permissions';
        const key = user ? 'username' : 'name';
        const name = (item: Entity) => String(item[key]);

        async function configure(item: Entity, global = false) {
            if (!global && !can(ds, 'permission', 'PUT') && !can(ds, 'permission', 'PATCH')) {
                present(
                    'Series grants · ' + name(item),
                    el(
                        'ul',
                        '',
                        (item[field] as string[]).map((code) => el('li', '', code)),
                    ),
                );
                return;
            }
            const endpoint = global ? account + item.id + '/permission/' : item.url;
            const [direct, spec] = await Promise.all([
                api<Assignments>(endpoint),
                metadata(endpoint, 'PUT'),
            ]);

            if (!view.isConnected) return;
            links.open('grant', kind + '-' + (global ? 'global' : 'series') + '-' + item.id);
            const choices = spec[field]?.choices?.map((choice) => choice.value) ?? [];
            const matrix = grantMatrix(choices, direct[field]);
            const partial = check(
                'Use the partial update method (PATCH)',
                !global && !can(ds, 'permission', 'PUT'),
            );
            partial.box.disabled = !can(ds, 'permission', 'PATCH') || !can(ds, 'permission', 'PUT');
            const scope = global
                ? 'Global permissions can affect access to other series. This changes only the data series permissions shown here.'
                : `Direct permissions for ${ds.name} only. Matching global permissions are also required.`;

            present(
                (global ? 'Global permissions' : 'Series permissions') + ' · ' + name(item),
                div(
                    'stack',
                    div(global ? 'warning' : 'muted', scope),
                    user && !global && grantOverview(api, ds, item, direct[field], choices),
                    matrix.view,
                    !global && el('details', '', el('summary', '', 'Advanced'), partial),
                ),
                async () => {
                    const latest = await api<Assignments>(endpoint);
                    const permissions = matrix.read(latest[field]);
                    await api(endpoint, partial.box.checked ? 'PATCH' : 'PUT', {
                        [field]: permissions,
                    });
                    notify(global ? 'Global permissions saved' : 'Series permissions saved');
                    reload();
                },
                global ? 'Save global permissions' : 'Save series permissions',
            );
        }

        async function create() {
            const form = await forms.fields(await metadata(account, 'POST'));
            present(
                user ? 'New tenant user' : 'New group',
                div(
                    'stack',
                    muted(
                        'Create the ' +
                            kind +
                            ' in this tenant, then configure access to this series.',
                    ),
                    form.view,
                ),
                async () => {
                    const created = await api(account, 'POST', form.read());
                    root.searchFor(name(created));
                    notify(
                        'Created ' + name(created) + '. Choose Configure to assign permissions.',
                    );
                },
                user ? 'Create user' : 'Create group',
            );
        }

        const { root, reload } = listing(
            path,
            [
                [
                    user ? 'Tenant user' : 'Group',
                    (item) =>
                        row(icon(user ? 'user-round' : 'users'), el('strong', '', name(item))),
                ],
                [
                    'Direct grants',
                    (item) => {
                        const grants = item[field] as string[];
                        return el(
                            'span',
                            grants.length ? 'pill yes' : 'pill',
                            grants.length || 'None',
                        );
                    },
                ],
                [
                    'This series',
                    (item) => btn('Configure', () => configure(item), 'shield-check', 'purple'),
                ],
                [
                    'Account',
                    (item) =>
                        btn(
                            'Global permissions',
                            () => configure(item, true),
                            'key-round',
                            'ghost',
                        ),
                ],
            ],
            (item) => configure(item),
            {
                filters: [[key, user ? 'Username' : 'Name']],
                actions: [btn(user ? 'New tenant user' : 'New group', create, 'plus', 'primary')],
                emptyMessage: user
                    ? 'Check the username or create a tenant user. System accounts are excluded.'
                    : 'Check the group name or create a group in this tenant.',
            },
        );

        if (detail && detail[1] === kind) {
            root.addEventListener(
                'list-ready',
                () => {
                    if (links.get('grant') === detail[0]) {
                        void api(path + detail[3] + '/')
                            .then((item) => configure(item, detail[2] === 'global'))
                            .catch(failure);
                    }
                },
                { once: true },
            );
        }
        target.replaceChildren(
            div(
                'stack',
                el('h2', '', user ? 'Tenant users' : 'Tenant groups'),
                muted(
                    'Choose Configure to grant access to this series. The same actions must also be allowed globally, directly or through a group.',
                ),
                root,
            ),
        );
    }

    display(detail?.[1] === 'group' ? 'group' : 'user');

    return div('series-access', view);
}
