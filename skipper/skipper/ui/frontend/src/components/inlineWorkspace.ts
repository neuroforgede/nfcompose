import { renderEditor } from './editor.js';
import { div, type Child } from './dom.js';

export type InlinePage = (
    title: string,
    content: Child,
    submit?: () => Promise<void>,
    save?: string,
    actions?: Child,
) => void;

export function inlineWorkspace(list: HTMLElement, backLabel: string) {
    const page = div('inline-page');
    const view = div('', list, page);
    let origin: HTMLElement | null = null;
    let scroll = 0;

    function close() {
        view.dispatchEvent(new Event('inline-close'));
        page.replaceChildren();
        list.hidden = false;
        origin?.focus({ preventScroll: true });
        window.scrollTo(0, scroll);
    }

    const present: InlinePage = (title, content, submit, save, actions) => {
        if (!view.isConnected) return;

        if (!list.hidden) {
            scroll = window.scrollY;
            origin = document.activeElement as HTMLElement;
        }

        list.hidden = true;
        renderEditor(page, { title, content, submit, save, actions, backLabel, close });
        page.scrollIntoView({ block: 'nearest' });
    };

    return { view, present, close };
}
