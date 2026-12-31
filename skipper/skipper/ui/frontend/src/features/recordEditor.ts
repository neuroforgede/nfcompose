import { can } from './access.js';
import { changedValues } from './recordChanges.js';
import { displayValue, compare } from './recordHistory.js';
import type { InlinePage } from '../components/inlineWorkspace.js';
import { encodePoints } from './pointEncoding.js';
import { btn, div, muted, notify } from '../components/dom.js';
import { field, check } from '../components/inputs.js';
import type { Workflow } from './context.js';
import { url } from '../rest.js';
import type { Entity, Series, SchemaField, Method } from '../types.js';
import type { Forms } from './forms.js';

export const identify = { identify_dimensions_by_external_id: true };

export function recordEditor(api: Workflow['api'], { control, pairs, picker, remove }: Forms) {
    function pointForm(ds: Series, schema: SchemaField[], point?: Entity) {
        const id = control('External ID', 'string', point?.external_id, true);
        if (point) id.node.setAttribute('readonly', '');
        const replace = check(
            'Replace the entire record, clearing omitted fields',
            !!point && !can(ds, 'data_point', 'PATCH'),
        );
        replace.box.disabled = !!point && !can(ds, 'data_point', 'PATCH');
        const controls = schema.map((f) => {
            const old = point?.payload?.[f.external_id];
            const isFile = ['file', 'image'].includes(f.kind);
            const required = !f.optional && !(isFile && old);
            const c = control(f.name, f.kind, old, required);

            if (f.reference) {
                const p = picker(f.reference, old);
                p.node.required = required;
                c.view = field(
                    f.name + (required ? ' *' : ''),
                    p.view,
                    'Choose a linked record or enter its external ID',
                );
                c.read = () => p.node.value || undefined;
            }

            // Compare against the displayed value, which may have less precision than the API.
            const initial = isFile ? undefined : c.read();
            const clear = isFile && old && f.optional ? check('Remove existing file') : null;

            return {
                view: div('', c.view, isFile && !!old && displayValue(old), clear),
                read: () => {
                    const value = c.read();

                    if (replace.box.checked && isFile && old && !value && !clear?.box.checked) {
                        throw Error(
                            'Select a new file for ' +
                                f.name +
                                ' or use a partial edit to keep it.',
                        );
                    }

                    if (clear?.box.checked) return null;
                    if (point && !isFile && JSON.stringify(initial) === JSON.stringify(value)) {
                        return replace.box.checked ? old : undefined;
                    }
                    if (point && value === undefined && !isFile && old != null) return null;

                    return value;
                },
                key: f.external_id,
            };
        });
        const extra = ds.allow_extra_fields
            ? pairs(
                  'Additional fields',
                  Object.fromEntries(
                      Object.entries(point?.payload ?? {}).filter(
                          ([k]) => !schema.some((f) => f.external_id === k),
                      ),
                  ),
                  true,
              )
            : undefined;

        return {
            view: div(
                'stack',
                div(
                    'record-fields',
                    id.view,
                    controls.map((x) => x.view),
                ),
                extra?.view,
                point && can(ds, 'data_point', 'PUT') && replace,
            ),
            method: (): Method => (point ? (replace.box.checked ? 'PUT' : 'PATCH') : 'POST'),
            read: () => ({
                external_id: String(id.read()),
                identify_dimensions_by_external_id: true,
                payload: {
                    ...(point && !replace.box.checked
                        ? changedValues(point.payload ?? {}, extra?.read() ?? {})
                        : extra?.read()),
                    ...Object.fromEntries(
                        controls.map((c) => [c.key, c.read()]).filter(([, v]) => v !== undefined),
                    ),
                },
            }),
        };
    }

    function editPoint(
        present: InlinePage,
        ds: Series,
        schema: SchemaField[],
        done: (savedId?: string) => void,
        point?: Entity,
    ) {
        const form = pointForm(ds, schema, point);
        const conflict = div('stack');
        let reviewed = point?.point_in_time;
        present(
            point ? 'Edit record · ' + point.external_id : 'New record',
            div('stack', form.view, conflict),
            async () => {
                const input = form.read();
                if (point) {
                    const latest = await api(url(point.url, identify));
                    if (latest.point_in_time !== reviewed) {
                        conflict.replaceChildren(
                            div(
                                'warning',
                                'Another edit was saved. Review the changes below. Your draft is still here.',
                            ),
                            compare(point.payload ?? {}, latest.payload ?? {}, schema),
                            btn('Keep my draft and allow saving over this version', () => {
                                reviewed = latest.point_in_time;
                                conflict.replaceChildren(
                                    muted('Review your draft and save again to confirm.'),
                                );
                            }),
                        );
                        throw Error('The saved record has changed. Nothing was overwritten.');
                    }
                }
                await api(
                    point?.url ?? ds.data_points,
                    form.method(),
                    encodePoints([input], schema, false),
                );
                notify('Record saved');
                done(input.external_id);
            },
            point ? 'Save changes' : 'Create record',
            point &&
                can(ds, 'data_point', 'DELETE') &&
                btn(
                    'Delete',
                    () => remove('record ' + point.external_id, point.url, done),
                    'trash-2',
                    'red',
                ),
        );
    }

    return { pointForm, editPoint };
}
