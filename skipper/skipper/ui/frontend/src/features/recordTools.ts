import { btn, el, row, notify } from '../components/dom.js';
import { check } from '../components/inputs.js';
import type { ResourceList } from '../components/list.js';
import type { Entity } from '../types.js';

export function recordTools(scope: string) {
    const selection = new Set<string>();
    const copy = btn('Copy selected IDs', async () => {
        await navigator.clipboard.writeText([...selection].join('\n'));
        notify('Copied ' + selection.size + ' IDs');
    });
    const selectionBar = row(
        copy,
        btn('Clear selection', () => {
            for (const box of list.querySelectorAll<HTMLInputElement>('.record-select:checked')) {
                box.checked = false;
            }

            reset();
        }),
    );
    let list: ResourceList;

    function reset() {
        selection.clear();
        selectionBar.hidden = true;
    }

    reset();

    function attach(root: ResourceList) {
        list = root;
        const compact = check('Compact rows');
        const preference = scope + ':compact';
        try {
            compact.box.checked = localStorage.getItem(preference) === 'true';
        } catch {
            // The browser may have disabled storage.
        }
        root.classList.toggle('compact', compact.box.checked);
        compact.box.onchange = () => {
            root.classList.toggle('compact', compact.box.checked);
            try {
                localStorage.setItem(preference, String(compact.box.checked));
            } catch {
                notify('Row density changed for this page only.');
            }
        };
        root.querySelector('.tools')?.append(compact);
        root.querySelector('.panel')?.before(selectionBar);
        root.addEventListener('list-ready', reset);
    }

    function identifier(item: Entity) {
        const id = item.external_id;
        const box = el('input', { type: 'checkbox', className: 'record-select' });
        box.setAttribute('aria-label', 'Select ' + id);
        box.onchange = () => {
            if (box.checked) selection.add(id);
            else selection.delete(id);
            selectionBar.hidden = !selection.size;
            copy.textContent = 'Copy selected IDs (' + selection.size + ')';
        };
        const target = new URL(location.href);
        const [path, query] = target.hash.split('?');
        const params = new URLSearchParams(query);
        params.set('record', String(item.id));
        target.hash = path + '?' + params;
        const link = el('a', { href: target.href, className: 'mono' }, id);
        // Keep ordinary clicks inline. Modified clicks open a separate tab.
        link.onclick = (event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            link.closest('tr')?.click();
        };

        return row(
            box,
            link,
            btn(
                'Copy ' + id,
                async () => {
                    await navigator.clipboard.writeText(id);
                    notify('ID copied');
                },
                'copy',
                'ghost square',
            ),
        );
    }

    function markSaved(id: string) {
        list.addEventListener(
            'list-ready',
            () => {
                const links = list.querySelectorAll('td a.mono');
                const saved = Array.from(links)
                    .find((link) => link.textContent === id)
                    ?.closest('tr');
                if (saved) {
                    saved.classList.add('just-saved');
                    window.setTimeout(() => saved.classList.remove('just-saved'), 2500);
                } else notify('Record saved outside the current page or filters.');
            },
            { once: true },
        );
    }

    return { identifier, attach, markSaved };
}
