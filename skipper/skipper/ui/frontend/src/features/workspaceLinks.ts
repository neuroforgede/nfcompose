// The fragment belongs to the UI. Never pass editor state to the REST API.
export const detailKeys = ['record', 'from', 'to', 'grant', 'bulk', 'new'] as const;
type Key = (typeof detailKeys)[number];

export function workspaceLinks(view: HTMLElement) {
    const read = () => new URLSearchParams(location.hash.split('?')[1]);

    function write(key?: Key, id?: string) {
        if (!view.isConnected) return;
        const params = read();
        const previous = detailKeys.some((k) => params.has(k));
        if (!previous && !key) return;
        detailKeys.forEach((k) => params.delete(k));
        if (key && id) params.set(key, id);
        const hash = location.hash.split('?')[0] + '?' + params;
        if (!previous) history.pushState(history.state, '', hash);
        else history.replaceState(history.state, '', hash);
    }

    view.addEventListener('inline-close', () => write());

    return { get: (key: Key) => read().get(key), open: write };
}
