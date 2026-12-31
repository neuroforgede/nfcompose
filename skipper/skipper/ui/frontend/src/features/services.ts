import { openPage } from '../components/pages.js';
import { auth } from '../rest.js';
import { details, label, show } from '../components/dom.js';
import type { Workflow } from './context.js';
import type { Forms } from './forms.js';
import type { Resources } from './resources.js';

export function createServices(
    { api, listing }: Workflow,
    { fields }: Forms,
    tiles: Resources['tiles'],
) {
    function tokens() {
        return tiles(
            [
                ['API token', 'authtoken/', 'username', 'password'],
                ['Obtain JWT', 'jwt/obtain/', 'username', 'password'],
                ['Refresh JWT', 'jwt/refresh/', 'refresh'],
                ['Verify JWT', 'jwt/verify/', 'token'],
                ['Blacklist JWT', 'jwt/blacklist/', 'refresh'],
            ].map(([title, path, ...keys]) => [
                title,
                keys.includes('username')
                    ? 'Use your username and password'
                    : 'Use your ' + keys[0] + ' token',
                'key-round',
                async () => {
                    const form = await fields(
                        Object.fromEntries(
                            keys.map((k) => [k, { type: 'string', required: true }]),
                        ),
                    );
                    openPage(
                        title,
                        form.view,
                        async () => {
                            const result = await api(auth + path, 'POST', form.read());
                            openPage(
                                title,
                                Object.keys(result).length ? details(result) : 'Success',
                            );
                        },
                        title,
                    );
                },
            ]),
        );
    }

    async function queues() {
        const data = await api<Record<string, string>>('/api/task/queue/');

        return tiles(
            Object.entries(data).map(([k, p]) => [
                label(k),
                'View queued tasks',
                'list-checks',
                () =>
                    openPage(
                        label(k),
                        listing(
                            p,
                            (items) =>
                                Object.keys(items[0] ?? {}).map((k) => [
                                    label(k),
                                    (x) => show(x[k]),
                                ]),
                            (x) => openPage('Task', details(x)),
                        ).root,
                    ),
            ]),
        );
    }

    return { tokens, queues };
}
