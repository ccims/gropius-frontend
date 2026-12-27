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

/** JSON text which is the same for equal values, independent of the order of the keys */
export function canonicalJson(value: JsonValue): string {
    if (Array.isArray(value)) {
        return `[${value.map(canonicalJson).join(",")}]`;
    }
    if (value != null && typeof value == "object") {
        const entries = Object.keys(value)
            .sort()
            .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
        return `{${entries.join(",")}}`;
    }
    return JSON.stringify(value);
}

/**
 * Matches a case-insensitive text in which `*` stands for any text.
 * Not translated to a regular expression, and at most quadratic: the pattern comes from somebody else.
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
export function matchesFieldCondition(condition: FieldCondition, value: JsonValue | undefined): boolean {
    if (value === undefined) {
        return condition.op == "notEquals";
    }
    switch (condition.op) {
        case "equals":
            return canonicalJson(value) == canonicalJson(condition.value);
        case "notEquals":
            return canonicalJson(value) != canonicalJson(condition.value);
        case "in":
            return condition.value.some((entry) => canonicalJson(entry) == canonicalJson(value));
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
export function matchesMetaFilter<T extends object>(filter: MetaFilter<T>, matches: (filter: T) => boolean): boolean {
    const combination = combinationOf(filter);
    switch (combination?.kind) {
        case "and":
            return combination.operands.every((operand) => matchesMetaFilter(operand, matches));
        case "or":
            return combination.operands.some((operand) => matchesMetaFilter(operand, matches));
        case "not":
            return !matchesMetaFilter(combination.operands[0], matches);
        default:
            return matches(filter as T);
    }
}

function matchesTemplated(filter: TemplatedFilter, element: Omit<TemplatedElement, "id">): boolean {
    if (filter.template != undefined && !filter.template.includes(element.template)) {
        return false;
    }
    return Object.entries(filter.templatedFields ?? {}).every(([name, condition]) =>
        matchesFieldCondition(
            condition,
            Object.hasOwn(element.templatedFields, name) ? element.templatedFields[name] : undefined
        )
    );
}

export function matchesRelation(filter: MetaFilter<TemplatedFilter>, relation: TemplatedElement): boolean {
    return matchesMetaFilter(filter, (condition) => matchesTemplated(condition, relation));
}

function matchesNodeCondition(filter: NodeFilter, node: PropagationComponent | PropagationInterface): boolean {
    return matchesTemplated(filter, node) && (filter.name == undefined || matchesWildcard(filter.name, node.name));
}

export function matchesNode(
    filter: MetaFilter<NodeFilter>,
    node: PropagationComponent | PropagationInterface
): boolean {
    return matchesMetaFilter(filter, (condition) => matchesNodeCondition(condition, node));
}

/** @param inter the interface where the relation starts or ends, undefined if it is the component itself */
export function matchesPartner(
    filter: MetaFilter<PartnerFilter>,
    component: PropagationComponent,
    inter: PropagationInterface | undefined
): boolean {
    return matchesMetaFilter(filter, (condition) => {
        if (condition.kind != undefined && (condition.kind == "interface") != (inter != undefined)) {
            return false;
        }
        if (condition.component != undefined && !matchesNode(condition.component, component)) {
            return false;
        }
        return matchesNodeCondition(condition, inter ?? component);
    });
}

export function matchesIssue(
    filter: MetaFilter<IssueFilter>,
    issue: Omit<TemplatedElement, "id"> & { type: string; state: string; characteristics: string[] }
): boolean {
    return matchesMetaFilter(filter, (condition) => {
        if (condition.type != undefined && !condition.type.includes(issue.type)) {
            return false;
        }
        if (condition.state != undefined && !condition.state.includes(issue.state)) {
            return false;
        }
        if (
            condition.characteristics != undefined &&
            !condition.characteristics.some((characteristic) => issue.characteristics.includes(characteristic))
        ) {
            return false;
        }
        return matchesTemplated(condition, issue);
    });
}
