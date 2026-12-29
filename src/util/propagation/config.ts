/**
 * The rules by which issues propagate through the architecture graph of a project (`Project.propagationConfig`),
 * version 1. All templates, types, states and relation types are referenced by id.
 */

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface PropagationConfig {
    version: 1;
    /** What the proposed issues look like, referenced by key from the rules between components */
    schemas: Record<string, IssueSchema>;
    /** How an issue on one component causes an issue on another one */
    interComponentRules: InterComponentRule[];
    /** How an issue reaches other parts (interfaces, the component itself) of the same component version */
    intraComponentRules: IntraComponentRule[];
}

/** In all properties, `true` stands for the value of the source issue */
export interface IssueSchema {
    name: string;
    template: string | true;
    type: string | true;
    state: string | true;
    /** null: the user has to enter the title */
    title: string | true | null;
    templatedFields: true | Record<string, true | { value: JsonValue }>;
    /** outgoing: from the proposed issue to the source issue */
    relationToSource?: RelationToSource;
    characteristics: string[];
}

export interface RelationToSource {
    /** null: a relation without a type */
    type: string | null;
    direction: "incoming" | "outgoing";
}

export type MetaFilter<T> = T | { and: MetaFilter<T>[] } | { or: MetaFilter<T>[] } | { not: MetaFilter<T> };

export type FieldOperator = "equals" | "notEquals" | "in" | "less" | "greater" | "exists";

/** A field that is missing only matches `notEquals` */
export type FieldCondition =
    | { op: "equals" | "notEquals"; value: JsonValue }
    | { op: "in"; value: JsonValue[] }
    /** Only matches values of the same kind */
    | { op: "less" | "greater"; value: number | string }
    /** The field is there and not null */
    | { op: "exists" };

export interface TemplatedFilter {
    template?: string[];
    templatedFields?: Record<string, FieldCondition>;
}

export interface NodeFilter extends TemplatedFilter {
    /** Case-insensitive, `*` stands for any text */
    name?: string;
}

export interface IssueFilter extends TemplatedFilter {
    type?: string[];
    state?: string[];
    /** Matches if the issue has any of them */
    characteristics?: string[];
}

export interface PartnerFilter extends NodeFilter {
    kind?: "component" | "interface";
    /** Filter for the component of an interface, or for the component itself */
    component?: MetaFilter<NodeFilter>;
}

export type Direction = "forward" | "backward" | "both";

export interface InterComponentRule {
    name: string;
    filterIssue: MetaFilter<IssueFilter>;
    filterRelation: MetaFilter<TemplatedFilter>;
    /** Start and end of the relation, whatever the direction of the propagation */
    filterRelationStart: MetaFilter<PartnerFilter>;
    filterRelationEnd: MetaFilter<PartnerFilter>;
    /** forward: from the start to the end of the relation */
    direction: Direction;
    schema: string;
}

export interface ComponentInterfaceRule {
    kind: "component-interface";
    name: string;
    filterIssue: MetaFilter<IssueFilter>;
    filterComponent: MetaFilter<NodeFilter>;
    filterInterface: MetaFilter<NodeFilter>;
    direction: "component-interface" | "interface-component" | "both";
}

export interface InterfaceInterfaceRule {
    kind: "interface-interface";
    name: string;
    filterIssue: MetaFilter<IssueFilter>;
    filterComponent: MetaFilter<NodeFilter>;
    filterDependencyName?: string;
    filterIncoming: MetaFilter<NodeFilter>;
    filterOutgoing: MetaFilter<NodeFilter>;
    /** forward: from the incoming to the outgoing interfaces of the dependency, which depend on the incoming ones */
    direction: Direction;
}

export type IntraComponentRule = ComponentInterfaceRule | InterfaceInterfaceRule;

export type Combination<T> =
    | { kind: "and"; operands: MetaFilter<T>[] }
    | { kind: "or"; operands: MetaFilter<T>[] }
    | { kind: "not"; operands: MetaFilter<T>[] };

/** Splits a filter into its operands, undefined if it is a plain condition */
export function combinationOf<T extends object>(filter: MetaFilter<T>): Combination<T> | undefined {
    if ("and" in filter) {
        return { kind: "and", operands: filter.and };
    }
    if ("or" in filter) {
        return { kind: "or", operands: filter.or };
    }
    if ("not" in filter) {
        return { kind: "not", operands: [filter.not] };
    }
    return undefined;
}

/** All plain conditions in a filter */
export function conditionsOf<T extends object>(filter: MetaFilter<T>): T[] {
    const combination = combinationOf(filter);
    return combination != undefined ? combination.operands.flatMap((operand) => conditionsOf(operand)) : [filter as T];
}

/** The characteristics at least one rule asks for, sorted. Others make no difference for an issue. */
export function askedCharacteristicsOf(config: PropagationConfig): string[] {
    const rules = [...config.interComponentRules, ...config.intraComponentRules];
    const conditions = rules.flatMap((rule) => conditionsOf(rule.filterIssue));
    return sortedTexts(conditions.flatMap((filter) => filter.characteristics ?? []));
}

/** All characteristics in the rules, sorted: those they ask for and those they give to proposed issues */
export function characteristicsOf(config: PropagationConfig): string[] {
    const given = Object.values(config.schemas).flatMap((schema) => schema.characteristics);
    return sortedTexts([...askedCharacteristicsOf(config), ...given]);
}

function sortedTexts(texts: string[]): string[] {
    return [...new Set(texts)].sort((a, b) => a.localeCompare(b));
}

/** All ids the document refers to */
export function referencedIds(config: PropagationConfig): string[] {
    const ids = new Set<string>();
    const add = (values: (string | true | null | undefined)[] | undefined) =>
        values?.forEach((value) => typeof value == "string" && ids.add(value));
    for (const schema of Object.values(config.schemas)) {
        add([schema.template, schema.type, schema.state, schema.relationToSource?.type]);
    }
    const addNodes = (filter: MetaFilter<PartnerFilter>) => {
        for (const condition of conditionsOf(filter)) {
            add(condition.template);
            if (condition.component != undefined) {
                addNodes(condition.component);
            }
        }
    };
    for (const rule of [...config.interComponentRules, ...config.intraComponentRules]) {
        for (const condition of conditionsOf(rule.filterIssue)) {
            add(condition.template);
            add(condition.type);
            add(condition.state);
        }
        if ("schema" in rule) {
            addNodes(rule.filterRelation);
            addNodes(rule.filterRelationStart);
            addNodes(rule.filterRelationEnd);
        } else {
            addNodes(rule.filterComponent);
            if (rule.kind == "component-interface") {
                addNodes(rule.filterInterface);
            } else {
                addNodes(rule.filterIncoming);
                addNodes(rule.filterOutgoing);
            }
        }
    }
    return [...ids].sort();
}
