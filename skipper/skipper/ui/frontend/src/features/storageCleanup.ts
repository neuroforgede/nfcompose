import { btn, div, el, errorText, muted, row, show } from '../components/dom.js';
import { check, field, input } from '../components/inputs.js';
import { reportTable } from '../components/reportTable.js';
import type { Workflow } from './context.js';
import { modeName } from './storageInventory.js';

interface DeletedSeries {
    id: string;
    name: string;
    external_id: string;
    backend_type: string;
    deleted_at: string;
}

export function storageCleanup(api: Workflow['api']) {
    const cutoff = input('', 'datetime-local');
    cutoff.required = true;
    const report = div('stack');
    const error = div('error');
    error.setAttribute('role', 'alert');

    cutoff.oninput = () => {
        report.replaceChildren();
        error.textContent = '';
    };

    async function request(date: string, accept: boolean) {
        const response = await api<Record<string, DeletedSeries[]>>(
            '/api/dataseries/prune/dataseries/',
            'POST',
            { older_than: date + 'Z', accept },
        );
        return Object.values(response).flat();
    }

    function results(entries: DeletedSeries[], date: string, submitted: boolean) {
        const title = submitted ? 'Cleanup submitted' : 'Deletion preview';
        const summary = muted(
            `${entries.length} series deleted before ${date.replace('T', ' ')} UTC`,
        );
        report.replaceChildren(el('h2', '', title), summary);
        if (!entries.length) return;

        const table = reportTable<DeletedSeries>(
            [
                ['Series', (item) => el('strong', '', item.name)],
                ['External ID', (item) => el('span', 'mono', item.external_id)],
                ['Storage', (item) => modeName(item.backend_type)],
                ['Deleted (UTC)', (item) => show(item.deleted_at)],
            ],
            (item) => item.id,
        );
        table.update(entries);
        report.append(table.view);
        if (submitted) return;

        const confirm = check('I understand that permanent deletion cannot be undone.');
        const submit = btn(
            'Permanently delete',
            async () => {
                if (!confirm.box.checked || cutoff.value !== date) return;
                error.textContent = '';
                cutoff.disabled = preview.disabled = confirm.box.disabled = true;

                try {
                    results(await request(date, true), date, true);
                } catch (problem) {
                    error.textContent = errorText(problem);
                } finally {
                    cutoff.disabled = preview.disabled = confirm.box.disabled = false;
                }
            },
            'trash-2',
            'danger',
        );

        submit.disabled = true;
        confirm.box.onchange = () => {
            submit.disabled = !confirm.box.checked;
        };
        report.append(
            div(
                'warning',
                'This removes all deleted series before the cutoff, including those on other pages.',
            ),
            confirm,
            row(submit),
        );
    }

    const preview = btn(
        'Preview',
        async () => {
            if (!cutoff.validity.valid) {
                error.textContent = cutoff.validationMessage;
                cutoff.focus();
                return;
            }
            const date = cutoff.value;
            error.textContent = '';
            report.replaceChildren();
            cutoff.disabled = true;

            try {
                results(await request(date, false), date, false);
            } catch (problem) {
                error.textContent = errorText(problem);
            } finally {
                cutoff.disabled = false;
            }
        },
        'eye',
        'primary',
    );

    return div(
        'stack',
        div(
            'panel stack',
            el('h2', '', 'Prune deleted series'),
            muted('Review deleted series in this tenant before permanently removing their data.'),
            div('storage-cutoff', field('Deleted before (UTC)', cutoff), preview),
        ),
        error,
        report,
    );
}
