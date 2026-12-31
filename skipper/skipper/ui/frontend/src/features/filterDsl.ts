import type { Query, SchemaField } from '../types.js';

export const operators = {
    $eq: 'Equals',
    $ne: 'Does not equal',
    $lt: 'Less than',
    $lte: 'At most',
    $gt: 'Greater than',
    $gte: 'At least',
    $prefix: 'Starts with',
    $in: 'In list',
    $nin: 'Outside list',
};

export type Operator = keyof typeof operators;
export type Scalar = string | number | boolean;
export type Operand = Scalar | Scalar[] | null;

export interface Condition {
    field: SchemaField;
    operator: Operator;
    value: Operand;
    negate: boolean;
}

export interface Group {
    mode: '$and' | '$or';
    children: (Condition | Group)[];
    negate: boolean;
}

export function accepts(field: SchemaField, operator: string): operator is Operator {
    if (!Object.hasOwn(operators, operator)) return false;
    if (['file', 'image', 'json'].includes(field.kind)) return false;
    return operator !== '$prefix' || ['string', 'text'].includes(field.kind);
}

function object(value: unknown): value is Query {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function operand(field: SchemaField, operator: Operator, value: unknown): Operand {
    if (value === null && (operator === '$eq' || operator === '$ne')) return null;

    const list = operator === '$in' || operator === '$nin';
    if (list && !Array.isArray(value)) {
        throw Error(field.name + ' needs a list.');
    }

    const values = list ? (value as unknown[]) : [value];

    for (const item of values) {
        if (field.kind === 'float') {
            if (!Number.isFinite(item)) throw Error(field.name + ' needs a number.');
        } else if (field.kind === 'boolean') {
            if (typeof item !== 'boolean') throw Error(field.name + ' needs true or false.');
        } else if (typeof item !== 'string') {
            throw Error(field.name + ' needs a string.');
        } else if (field.kind === 'timestamp' && !Number.isFinite(Date.parse(item))) {
            throw Error(field.name + ' needs a valid timestamp.');
        }
    }

    return value as Operand;
}

// Django combines sibling keys and multiple comparisons on a field with AND.
export function parseFilter(input: unknown, fields: SchemaField[]): Group {
    function parse(node: unknown, depth: number): Condition | Group {
        if (depth > 10) throw Error('Filters can be nested up to 10 levels, including NOT.');
        if (!object(node)) throw Error('Each filter must be a JSON object.');

        const children: Group['children'] = [];

        for (const [key, value] of Object.entries(node)) {
            if (key === '$not') {
                if (!object(value) || !Object.keys(value).length) {
                    throw Error('NOT needs a condition or group.');
                }

                const child = parse(value, depth + 1);
                children.push({ ...child, negate: !child.negate });
                continue;
            }

            if (key === '$and' || key === '$or') {
                if (!Array.isArray(value) || !value.length) {
                    throw Error(key + ' needs at least one condition.');
                }

                children.push({
                    mode: key,
                    children: value.map((part) => parse(part, depth + 1)),
                    negate: false,
                });
                continue;
            }

            const field = fields.find((candidate) => candidate.external_id === key);
            if (!field) throw Error('Unknown filter field or operator “' + key + '”.');

            const comparisons = object(value) ? Object.entries(value) : [['$eq', value] as const];
            if (!comparisons.length) throw Error('Choose a comparison for ' + field.name + '.');

            for (const [operator, argument] of comparisons) {
                if (!accepts(field, operator)) {
                    throw Error(field.name + ' does not support ' + operator + '.');
                }

                children.push({
                    field,
                    operator,
                    value: operand(field, operator, argument),
                    negate: false,
                });
            }
        }

        if (depth && !children.length) throw Error('Remove the empty group or add a condition.');
        if (children.length === 1) return children[0];
        return { mode: '$and', children, negate: false };
    }

    const expression = parse(input, 0);
    if ('mode' in expression) return expression;
    return { mode: '$and', children: [expression], negate: false };
}

export function encodeFilter(node: Group | Condition): Query {
    let result: Query;

    if ('mode' in node) {
        if (!node.children.length) throw Error('Remove the empty group or add a condition.');
        result = { [node.mode]: node.children.map(encodeFilter) };
    } else {
        result = { [node.field.external_id]: { [node.operator]: node.value } };
    }

    return node.negate ? { $not: result } : result;
}
