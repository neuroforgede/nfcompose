import { el, type Action, type Child } from './dom.js';
import { renderEditor } from './editor.js';

// Keep parent views mounted so nested edits retain list state and draft inputs.
export function openPage(
    title: string,
    content: Child,
    submit?: Action,
    save = 'Save',
    danger = false,
) {
    const parent = document.querySelector<HTMLElement>('.workspace > main:not([hidden])')!;
    const origin = document.activeElement;
    const scroll = window.scrollY;
    const page = el('main', 'inline-page task-page');
    const previous = parent.querySelector('form[data-draft]')
        ? null
        : parent.querySelector('h1, h2')?.textContent;
    const backLabel = previous ? 'Back to ' + previous : 'Back';

    function close() {
        if (!page.isConnected) return;
        const current = !page.hidden;
        page.remove();

        // A successful submission can also close its parent or open a result.
        if (!current) return;
        const prior = document.querySelector<HTMLElement>('.workspace > main:last-of-type')!;
        prior.hidden = false;
        if (origin instanceof HTMLElement && origin.isConnected) {
            origin.focus({ preventScroll: true });
        }
        window.scrollTo(0, scroll);
    }

    parent.hidden = true;
    parent.parentElement!.append(page);
    renderEditor(page, { title, content, backLabel, close, submit, save, danger });
    window.scrollTo(0, 0);
    return { close };
}

export function resetPages() {
    for (const page of document.querySelectorAll('.task-page')) page.remove();
    const main = document.querySelector<HTMLElement>('.workspace > main');
    if (main) main.hidden = false;
}
