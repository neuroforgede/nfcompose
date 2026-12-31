import { btn, div, el, row } from './dom.js';

export function trackDraft(form: HTMLFormElement) {
    form.dataset.draft = 'true';
    const changed = () => {
        form.dataset.modified = 'true';
    };
    form.addEventListener('input', changed);
    form.addEventListener('change', changed);
    form.addEventListener(
        'click',
        (event) => {
            const target = event.target;
            if (target instanceof Element && target.closest('[data-changes-form]')) changed();
        },
        true,
    );
}

export function modified() {
    return (
        Array.from(document.querySelectorAll<HTMLFormElement>('form[data-modified]')).at(-1) ?? null
    );
}

export function leaveDraft(leave: () => void, form = modified()) {
    if (!form?.dataset.modified) {
        leave();
        return;
    }

    // A read-only child (for example About) may have hidden the draft.
    const parent = form.closest('main');
    if (parent?.hidden) {
        while (parent.nextElementSibling?.matches('.task-page')) {
            parent.nextElementSibling.remove();
        }
        parent.hidden = false;
    }

    const origin = document.activeElement;
    const keep = btn('Keep editing', () => {
        warning.remove();
        if (origin instanceof HTMLElement) origin.focus();
    });
    const discard = btn(
        'Discard changes',
        () => {
            warning.remove();
            delete form.dataset.modified;
            leave();
        },
        null,
        'danger',
    );

    const warning = div(
        'warning draft-warning',
        el('strong', '', 'Discard your unsaved changes?'),
        row(keep, discard),
    );
    warning.setAttribute('role', 'alert');
    form.querySelector('.draft-warning')?.remove();
    form.prepend(warning);
    keep.focus();
    warning.scrollIntoView({ block: 'nearest' });
}
