import { btn, div, el, errorText, muted, row } from '../components/dom.js';
import { field } from '../components/inputs.js';
import type { Query } from '../types.js';

function highlighted(json: string) {
    const pre = el('pre', 'dsl-preview');
    // Input here is serialized JSON. Keep strings intact, including escaped quotes.
    const tokens =
        /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|true|false|null|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;
    let offset = 0;

    for (const match of json.matchAll(tokens)) {
        const start = match.index;
        const token = match[0];
        const end = start + token.length;
        const style =
            json[end] === ':' ? 'dsl-key' : token.startsWith('"') ? 'dsl-string' : 'dsl-literal';
        pre.append(json.slice(offset, start), el('span', style, token));
        offset = end;
    }

    pre.append(json.slice(offset));
    return pre;
}

export function dslEditor(read: () => Query) {
    const input = el('textarea', {
        rows: 8,
        spellcheck: false,
        className: 'mono',
        placeholder: 'Paste a filter expression here',
    });
    const output = div('stack');
    const actions = row(
        btn('Format JSON', () => review(true)),
        btn('Check expression', () => review(false)),
    );

    function review(format: boolean) {
        try {
            const json = JSON.stringify(read(), null, 2);
            if (format) input.value = json;
            output.replaceChildren(
                muted('Valid filter. Choose Apply to update the results.'),
                highlighted(json),
            );
        } catch (error) {
            output.replaceChildren(div('error', errorText(error)));
        }
    }

    input.oninput = () => output.replaceChildren();
    output.setAttribute('aria-live', 'polite');

    return {
        input,
        view: div('stack', field('Filter DSL (JSON)', input), actions, output),
        set(text: string) {
            input.value = text;
            output.replaceChildren();
        },
    };
}
