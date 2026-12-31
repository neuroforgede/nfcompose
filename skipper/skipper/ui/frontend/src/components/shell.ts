import { openPage } from './pages.js';
import { btn, div, el, icon, link, loading, muted } from './dom.js';
import { field, input, inlineValidation } from './inputs.js';
import type { Route, User } from '../types.js';

const brand = () => div('brand', div('mark', icon('layers')), 'NF Compose');

export class Shell extends HTMLElement {
    private nav = this.querySelector('aside')!;
    private breadcrumbs = div('row');
    private main = el('main', 'stack', loading('Opening workspace…'));
    private activity = loading('Loading…');
    private previous?: Route;
    private error = div('error');

    connectedCallback() {
        if (this.main.isConnected) return;
        this.activity.classList.add('activity');
        this.activity.hidden = true;
        const feedback = div('');
        feedback.id = 'feedback';
        feedback.setAttribute('role', 'status');
        const header = el('header', '', this.breadcrumbs, feedback);
        this.append(div('workspace', header, this.activity, this.error, this.main));

        this.nav.addEventListener('click', (event) => {
            if (!(event.target instanceof Element)) return;
            if (event.target.closest('a, button')) this.nav.classList.remove('visible');
            if (event.target.closest('[data-about]')) {
                if (!this.querySelector('.about-page')) {
                    const content = this.licenseLinks();
                    content.classList.add('about-page');
                    openPage('About NF Compose', content);
                }
            }
            if (event.target.closest('[data-logout]')) {
                this.dispatchEvent(new CustomEvent('sign-out', { bubbles: true }));
            }
        });
    }

    set message(text: string) {
        if (text !== this.error.textContent) this.error.textContent = text;
        if (text) this.main.querySelector(':scope > .loading')?.remove();
    }

    set busy(active: boolean) {
        this.activity.hidden = !active;
    }

    hideSections(denied: string[]) {
        for (const link of this.nav.querySelectorAll('a')) {
            link.hidden = denied.includes(link.hash.slice(1).split('/')[0]);
        }
        for (const section of this.nav.querySelectorAll<HTMLElement>('nav section')) {
            section.hidden = !section.querySelector('a:not([hidden])');
        }
    }

    private licenseLinks() {
        return div(
            'stack',
            link('License', '/api/common/licensing/'),
            link('Open source licenses', '/api/common/licensing/oss/'),
        );
    }

    // Existing bookmarks for #services/ still open the combined list.
    serviceLinks() {
        const links = this.nav.querySelectorAll('nav a[target="_blank"]');
        return div(
            'panel stack',
            ...Array.from(links, (link) => link.cloneNode(true) as HTMLAnchorElement),
            this.licenseLinks(),
        );
    }

    beginNavigation(route: Route) {
        // Keep the last view in place, but prevent actions against the old resource.
        const sameSeries = route.id && route.id === this.previous?.id;
        const body = sameSeries && this.main.querySelector<HTMLElement>('.series-content');
        this.main.inert = !body;
        if (body) body.inert = true;
        this.main.setAttribute('aria-busy', 'true');

        for (const link of this.nav.querySelectorAll('a')) {
            link.classList.toggle('active', link.hash === '#' + route.page + '/');
        }
    }

    show(route: Route, content?: HTMLElement) {
        const { page, id, tab } = route;
        const tabOffset =
            id && id === this.previous?.id
                ? this.main.querySelector('.tabs')?.scrollLeft
                : undefined;
        this.previous = route;
        const active = this.nav.querySelector('nav a.active');
        const module = active?.closest('section')?.querySelector('h4')?.textContent;
        const title =
            active?.textContent?.trim() ?? (page === 'services' ? 'Services' : 'NF Compose');

        document.title = title + ' · NF Compose';
        this.breadcrumbs.replaceChildren(
            btn(
                'Menu',
                () => {
                    this.nav.classList.add('visible');
                    this.nav.querySelector<HTMLButtonElement>('[data-close]')?.focus();
                },
                'menu',
                'square mobile',
            ),
            muted(module ?? 'NF Compose'),
            icon('chevron-right'),
            el('a', { href: '#' + page + '/' }, title),
        );

        if (page === 'series' && id) {
            this.breadcrumbs.append(
                icon('chevron-right'),
                tab ? tab[0].toUpperCase() + tab.slice(1) : 'Records',
            );
        }

        const children: HTMLElement[] = page === 'series' && id ? [] : [el('h1', '', title)];
        if (content) children.push(content);
        this.main.replaceChildren(...children);

        const tabs = this.main.querySelector('.tabs');
        if (tabs && tabOffset) tabs.scrollLeft = tabOffset;

        this.main.inert = false;
        this.main.setAttribute('aria-busy', 'false');
    }
}

export class Authentication extends HTMLElement {
    private scrollPosition = 0;
    private error = div('error');
    private button = el('button', 'primary', 'Sign in', icon('arrow-right'));

    set message(text: string) {
        this.error.textContent = text;
    }

    set busy(active: boolean) {
        this.button.disabled = active;
    }

    set session(user: User | null | undefined) {
        if (user === undefined) {
            this.replaceChildren();
            window.scrollTo(0, this.scrollPosition);
            return;
        }

        if (this.hasChildNodes()) return;
        this.scrollPosition = window.scrollY;
        const expired = !!user;
        const username = input('Username', 'text', user?.username ?? '');
        const password = input('Password', 'password');
        username.required = password.required = true;
        username.autocomplete = 'username';
        password.autocomplete = 'current-password';
        const panel = el(
            'form',
            {
                className: 'login signin',
                onsubmit: (e) => {
                    e.preventDefault();
                    this.dispatchEvent(
                        new CustomEvent('sign-in', {
                            bubbles: true,
                            detail: { username: username.value, password: password.value },
                        }),
                    );
                },
            },
            brand(),
            el('h1', '', expired ? 'Session expired' : 'Sign in'),
            muted(
                expired
                    ? 'Sign in again to continue your work.'
                    : 'Access your NF Compose workspace.',
            ),
            field('Username', username),
            field('Password', password),
            this.error,
            this.button,
        );
        inlineValidation(panel);
        this.replaceChildren(div('login-page', panel));
        password.focus();
    }
}

customElements.define('nf-shell', Shell);
customElements.define('nf-auth', Authentication);
