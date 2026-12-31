import { inlineValidation } from './inputs.js';
import { leaveDraft, trackDraft } from './drafts.js';
import { bar, btn, div, el, errorText, row, type Action, type Child } from './dom.js';

interface Editor {
    title: string;
    content: Child;
    backLabel: string;
    close: () => void;
    submit?: Action;
    save?: string;
    danger?: boolean;
    actions?: Child;
}

export function renderEditor(page: HTMLElement, options: Editor) {
    const { title, content, close, submit, save, danger, actions } = options;
    const heading = el('h2', { tabIndex: -1 }, title);
    const error = div('error');
    error.setAttribute('role', 'alert');

    const discard = () => leaveDraft(close, form);
    const back = btn(options.backLabel, discard, 'chevron-left', 'ghost');
    const cancel = btn('Cancel', discard);
    const button = el('button', { type: 'submit', className: danger ? 'danger' : 'primary' }, save);

    // Detail pages may contain their own search forms. Only editors own a form.
    const form = submit ? el('form', 'panel stack') : null;
    const body = form ?? div('panel stack');
    body.append(bar(heading, actions), div('stack editor-content', content), error);

    if (form && submit) {
        form.append(row(button, cancel));
        trackDraft(form);
        inlineValidation(form);

        form.onsubmit = async (event) => {
            event.preventDefault();
            if (button.disabled) return;
            back.disabled = cancel.disabled = button.disabled = true;
            error.textContent = '';

            try {
                if ((await submit()) !== false && form.isConnected) close();
            } catch (reason) {
                error.textContent = errorText(reason);
                error.scrollIntoView({ block: 'nearest' });
            } finally {
                back.disabled = cancel.disabled = button.disabled = false;
            }
        };
    }

    page.replaceChildren(bar(back), body);
    heading.focus({ preventScroll: true });
}
