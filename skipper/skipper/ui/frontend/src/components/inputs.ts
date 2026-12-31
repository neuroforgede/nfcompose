import { el, label, type Child } from './dom.js';

export type OptionItem = string | [string, string];

export const input = (placeholder = '', type = 'text', value = '') =>
    el('input', { type, value, placeholder });

export function select(
    items: OptionItem[],
    value?: string | boolean | null,
    placeholder: string | null = 'Choose…',
) {
    const s = el('select');
    if (placeholder) s.add(new Option(placeholder, ''));

    for (const item of items) {
        const [k, v] = Array.isArray(item) ? item : [item, label(item)];
        s.add(new Option(v, k));
    }

    if (value !== '' && value != null) s.value = String(value);
    return s;
}

export const field = (title: string, node: Node, hint?: string) =>
    el('label', 'field', title, node, hint && el('span', 'muted', hint));

export function check(title: Child, checked = false) {
    const box = el('input', { type: 'checkbox', checked });
    return Object.assign(el('label', 'check', box, title), { box });
}

// Use native constraints, but keep the message next to the field until corrected.
export function inlineValidation(form: HTMLFormElement) {
    form.addEventListener(
        'invalid',
        (event) => {
            const control = event.target;
            if (
                !(control instanceof HTMLInputElement) &&
                !(control instanceof HTMLSelectElement) &&
                !(control instanceof HTMLTextAreaElement)
            ) {
                return;
            }

            event.preventDefault();

            if (control.hasAttribute('data-validation')) return;
            const message = el('span', 'validation-message', control.validationMessage);
            message.setAttribute('role', 'alert');
            control.setAttribute('aria-invalid', 'true');
            control.dataset.validation = 'true';
            control.after(message);

            for (const section of form.querySelectorAll('details')) {
                if (section.contains(control)) section.open = true;
            }

            if (form.querySelector('[data-validation]') === control) control.focus();
            control.addEventListener(
                'input',
                () => {
                    message.remove();
                    control.removeAttribute('aria-invalid');
                    delete control.dataset.validation;
                },
                { once: true },
            );
        },
        true,
    );
}
