/** Decides whether the filters of the rules match */
import {
    combinationOf,
    type FieldCondition,
    type IssueFilter,
    type JsonValue,
    type MetaFilter,
    type NodeFilter,
    type PartnerFilter,
    type TemplatedFilter
} from "./config";
import type { PropagationComponent, PropagationInterface, TemplatedElement } from "./model";

/** Counts the work that is done, in steps of about the same size */
export interface Work {
    steps: number;
}

/** Sorting the keys and writing one takes more time than the usual step */
const STEPS_FOR_KEY = 5;

/** JSON text which is the same for equal values, independent of the order of the keys */
export function canonicalJson(value: JsonValue, work: Work = { steps: 0 }): string {
    work.steps++;
    if (Array.isArray(value)) {
        return `[${value.map((entry) => canonicalJson(entry, work)).join(",")}]`;
    }
    if (value != null && typeof value == "object") {
        const keys = Object.keys(value).sort();
        work.steps += STEPS_FOR_KEY * keys.length;
        return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key], work)}`).join(",")}}`;
    }
    return JSON.stringify(value);
}

/** Whether two values are equal, independent of the order of the keys. Stops at the first difference. */
export function equalsJson(a: JsonValue, b: JsonValue, work: Work = { steps: 0 }): boolean {
    work.steps++;
    if (a === b) {
        return true;
    }
    if (a == null || b == null || typeof a != "object" || typeof b != "object") {
        return false;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
        return (
            Array.isArray(a) &&
            Array.isArray(b) &&
            a.length == b.length &&
            a.every((entry, index) => equalsJson(entry, b[index], work))
        );
    }
    const keys = Object.keys(a);
    work.steps += keys.length;
    return (
        keys.length == Object.keys(b).length &&
        keys.every((key) => Object.hasOwn(b, key) && equalsJson(a[key], b[key], work))
    );
}

/**
 * Matches a case-insensitive text in which `*` stands for any text.
 * Not translated to a regular expression, as the pattern comes from somebody else. There is no backtracking: each part
 * between two `*` is searched once, after the end of the one before.
 */
export function matchesWildcard(pattern: string, text: string): boolean {
    const parts = pattern.toLowerCase().split("*");
    const value = text.toLowerCase();
    if (parts.length == 1) {
        return value == parts[0];
    }
    const first = parts[0];
    const last = parts[parts.length - 1];
    if (value.length < first.length + last.length || !value.startsWith(first) || !value.endsWith(last)) {
        return false;
    }
    let position = first.length;
    for (const part of parts.slice(1, -1)) {
        const index = value.indexOf(part, position);
        if (index < 0) {
            return false;
        }
        position = index + part.length;
    }
    return position <= value.length - last.length;
}

/** @param value undefined if there is no such field */
export function matchesFieldCondition(
    condition: FieldCondition,
    value: JsonValue | undefined,
    work: Work = { steps: 0 }
): boolean {
    work.steps++;
    if (value === undefined) {
        return condition.op == "notEquals";
    }
    switch (condition.op) {
        case "equals":
            return equalsJson(value, condition.value, work);
        case "notEquals":
            return !equalsJson(value, condition.value, work);
        case "in":
            return condition.value.some((entry) => equalsJson(entry, value, work));
        case "less":
            return typeof value == typeof condition.value && value! < condition.value;
        case "greater":
            return typeof value == typeof condition.value && value! > condition.value;
        case "exists":
            return value != null;
        default:
            return false;
    }
}

/** Evaluates `and`, `or` and `not`; `matches` decides about the plain conditions */
export function matchesMetaFilter<T extends object>(
    filter: MetaFilter<T>,
    matches: (filter: T) => boolean,
    work: Work = { steps: 0 }
): boolean {
    work.steps++;
    const combination = combinationOf(filter);
    switch (combination?.kind) {
        case "and":
            return combination.operands.every((operand) => matchesMetaFilter(operand, matches, work));
        case "or":
            return combination.operands.some((operand) => matchesMetaFilter(operand, matches, work));
        case "not":
            return !matchesMetaFilter(combination.operands[0], matches, work);
        default:
            return matches(filter as T);
    }
}

function includes(entries: string[], value: string, work: Work): boolean {
    work.steps += entries.length;
    return entries.includes(value);
}

function matchesTemplated(filter: TemplatedFilter, element: Omit<TemplatedElement, "id">, work: Work): boolean {
    if (filter.template != undefined && !includes(filter.template, element.template, work)) {
        return false;
    }
    return Object.entries(filter.templatedFields ?? {}).every(([name, condition]) =>
        matchesFieldCondition(
            condition,
            Object.hasOwn(element.templatedFields, name) ? element.templatedFields[name] : undefined,
            work
        )
    );
}

export function matchesRelation(
    filter: MetaFilter<TemplatedFilter>,
    relation: TemplatedElement,
    work: Work = { steps: 0 }
): boolean {
    return matchesMetaFilter(filter, (condition) => matchesTemplated(condition, relation, work), work);
}

function matchesNodeCondition(
    filter: NodeFilter,
    node: PropagationComponent | PropagationInterface,
    work: Work
): boolean {
    if (!matchesTemplated(filter, node, work)) {
        return false;
    }
    if (filter.name == undefined) {
        return true;
    }
    work.steps += filter.name.length + node.name.length;
    return matchesWildcard(filter.name, node.name);
}

export function matchesNode(
    filter: MetaFilter<NodeFilter>,
    node: PropagationComponent | PropagationInterface,
    work: Work = { steps: 0 }
): boolean {
    return matchesMetaFilter(filter, (condition) => matchesNodeCondition(condition, node, work), work);
}

/** @param inter the interface where the relation starts or ends, undefined if it is the component itself */
export function matchesPartner(
    filter: MetaFilter<PartnerFilter>,
    component: PropagationComponent,
    inter: PropagationInterface | undefined,
    work: Work = { steps: 0 }
): boolean {
    const matches = (condition: PartnerFilter) => {
        if (condition.kind != undefined && (condition.kind == "interface") != (inter != undefined)) {
            return false;
        }
        if (condition.component != undefined && !matchesNode(condition.component, component, work)) {
            return false;
        }
        return matchesNodeCondition(condition, inter ?? component, work);
    };
    return matchesMetaFilter(filter, matches, work);
}

export function matchesIssue(
    filter: MetaFilter<IssueFilter>,
    issue: Omit<TemplatedElement, "id"> & { type: string; state: string; characteristics: string[] },
    work: Work = { steps: 0 }
): boolean {
    const matches = (condition: IssueFilter) => {
        if (condition.type != undefined && !includes(condition.type, issue.type, work)) {
            return false;
        }
        if (condition.state != undefined && !includes(condition.state, issue.state, work)) {
            return false;
        }
        if (
            condition.characteristics != undefined &&
            !condition.characteristics.some((entry) => includes(issue.characteristics, entry, work))
        ) {
            return false;
        }
        return matchesTemplated(condition, issue, work);
    };
    return matchesMetaFilter(filter, matches, work);
}
