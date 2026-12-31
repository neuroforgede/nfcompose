export type Child = Node | string | number | boolean | null | undefined | Child[];
export type Action = () => unknown;
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    props: string | Partial<HTMLElementTagNameMap[K]> = {},
    ...children: Child[]
) {
    const node = document.createElement(tag);

    if (typeof props === 'string') {
        node.className = props;
    } else Object.assign(node, props);

    function append(child: Child) {
        if (Array.isArray(child)) {
            child.forEach(append);
        } else if (child != null && child !== false) {
            node.append(child instanceof Node ? child : String(child));
        }
    }

    children.forEach(append);
    return node;
}

export const div = (cls: string, ...kids: Child[]) => el('div', cls, ...kids);
export function loading(message: string) {
    const status = div('loading', message);
    status.setAttribute('role', 'status');
    return status;
}

export const row = (...kids: Child[]) => div('row', ...kids);
export const bar = (...kids: Child[]) => div('bar', ...kids);
export const muted = (t: Child) => el('span', 'muted', t);

export const label = (k: string) =>
    k
        .replaceAll('_', ' ')
        .replace(/^./, (x) => x.toUpperCase())
        .replace(/\bid\b/gi, 'ID');

export function icon(name: string) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
}

export function btn(title: string, action: Action, i?: string | null, cls = '') {
    const b = el(
        'button',
        {
            type: 'button',
            title,
            className: cls,
            async onclick(e) {
                e.stopPropagation();
                b.disabled = true;

                try {
                    await action();
                } catch (err) {
                    failure(err);
                } finally {
                    b.disabled = false;
                }
            },
        },
        i && icon(i),
        cls.includes('square') ? null : title,
    );

    return b;
}

export const link = (title: string, href: string, i = 'external-link') =>
    el(
        'a',
        { href, target: '_blank', rel: 'noopener noreferrer', className: 'link' },
        title,
        icon(i),
    );

export function failure(err: unknown) {
    const error = document.querySelector('main:not([hidden]) .editor-content + .error');
    if (!error) return notify(errorText(err), true);
    error.textContent = errorText(err);
    error.scrollIntoView({ block: 'nearest' });
}

let timer: number;

export function notify(text: string, bad = false) {
    clearTimeout(timer);
    const t = document.querySelector('#feedback')!;
    t.className = bad ? 'error' : '';
    t.textContent = text;
    timer = window.setTimeout(() => (t.textContent = ''), bad ? 8000 : 3000);
}

export function show(v: unknown) {
    if (v == null || v === '') return muted('—');
    if (typeof v === 'boolean') return el('span', v ? 'pill yes' : 'pill', v ? 'Yes' : 'No');
    if (typeof v === 'object') return el('pre', '', JSON.stringify(v, null, 2));
    if (typeof v !== 'string') return String(v);
    if (/^https?:\/\//.test(v)) return link('Open link', v);

    if (/^\d{4}-\d\d-\d\dT\d\d:/.test(v)) {
        return el('time', { title: v }, v.slice(0, 16).replace('T', ' '));
    }

    return String(v);
}

export function details(data: unknown): HTMLElement {
    if (!data || typeof data !== 'object') return el('pre', '', String(data ?? 'Done'));

    if (Array.isArray(data)) {
        return div('stack', data.length ? data.map(details) : muted('No entries'));
    }

    return el(
        'dl',
        '',
        Object.entries(data).map(([k, v]) => [
            el('dt', '', label(k)),
            el('dd', '', v instanceof Node ? v : show(v)),
        ]),
    );
}
