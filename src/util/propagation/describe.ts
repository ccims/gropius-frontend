/** Describes rules in a readable form, with names instead of ids. */
import {
    type FieldCondition,
    type InterComponentRule,
    type IntraComponentRule,
    type IssueFilter,
    type IssueSchema,
    type JsonValue,
    type MetaFilter,
    type PartnerFilter,
    type PropagationConfig,
    combinationOf
} from "./config";

/** A piece of a text */
export interface TextPart {
    text: string;
    /** Refers to something that does not exist (any more) */
    unknown?: boolean;
}

/** One aspect of a rule, e.g. which relations it is about */
export interface DescribedAspect {
    label: string;
    text: TextPart[];
}

export type Names = ReadonlyMap<string, string>;

type AnyFilter = PartnerFilter & IssueFilter;

const OPERATORS: Record<FieldCondition["op"], string> = {
    equals: "is",
    notEquals: "is not",
    in: "is one of",
    less: "is less than",
    greater: "is greater than",
    exists: "is set"
};

export function describeInterRule(
    rule: InterComponentRule,
    config: PropagationConfig,
    names: Names
): DescribedAspect[] {
    const schema = Object.hasOwn(config.schemas, rule.schema) ? config.schemas[rule.schema] : undefined;
    return [
        { label: "Issue", text: describeFilter(rule.filterIssue, names) },
        { label: "Relation", text: describeFilter(rule.filterRelation, names) },
        { label: "Start of the relation", text: describeFilter(rule.filterRelationStart, names) },
        { label: "End of the relation", text: describeFilter(rule.filterRelationEnd, names) },
        { label: "Direction", text: [{ text: INTER_DIRECTIONS[rule.direction] }] },
        {
            label: "Proposes",
            text: [schema != undefined ? { text: schema.name } : { text: rule.schema, unknown: true }]
        }
    ];
}

export const INTER_DIRECTIONS = {
    backward: "From the end of the relation to its start: to what depends on the affected one",
    forward: "From the start of the relation to its end: to what the affected one depends on",
    both: "In both directions"
};

export const COMPONENT_INTERFACE_DIRECTIONS = {
    "component-interface": "From the component to its interfaces",
    "interface-component": "From the interfaces to their component",
    both: "In both directions"
};

export const INTERFACE_INTERFACE_DIRECTIONS = {
    forward: "From the incoming to the outgoing interfaces of a dependency",
    backward: "From the outgoing to the incoming interfaces of a dependency",
    both: "In both directions"
};

export function describeIntraRule(rule: IntraComponentRule, names: Names): DescribedAspect[] {
    const common = [
        { label: "Issue", text: describeFilter(rule.filterIssue, names) },
        { label: "Component", text: describeFilter(rule.filterComponent, names) }
    ];
    if (rule.kind == "component-interface") {
        return [
            ...common,
            { label: "Interface", text: describeFilter(rule.filterInterface, names) },
            { label: "Direction", text: [{ text: COMPONENT_INTERFACE_DIRECTIONS[rule.direction] }] }
        ];
    }
    return [
        ...common,
        ...(rule.filterDependencyName != undefined
            ? [{ label: "Dependency", text: [{ text: `name matches “${rule.filterDependencyName}”` }] }]
            : []),
        { label: "Incoming interface", text: describeFilter(rule.filterIncoming, names) },
        { label: "Outgoing interface", text: describeFilter(rule.filterOutgoing, names) },
        { label: "Direction", text: [{ text: INTERFACE_INTERFACE_DIRECTIONS[rule.direction] }] }
    ];
}

export function describeSchema(schema: IssueSchema, names: Names): DescribedAspect[] {
    const value = (id: string | true): TextPart[] => (id === true ? [{ text: SAME }] : [nameOf(id, names)]);
    const fields = schema.templatedFields;
    const relation = schema.relationToSource;
    return [
        {
            label: "Title",
            text: [
                schema.title === true
                    ? { text: SAME }
                    : { text: schema.title == null ? "entered by the user" : `“${schema.title}”` }
            ]
        },
        { label: "Template", text: value(schema.template) },
        { label: "Type", text: value(schema.type) },
        { label: "State", text: value(schema.state) },
        {
            label: "Fields",
            text:
                fields === true
                    ? [{ text: SAME }]
                    : [
                          {
                              text:
                                  Object.entries(fields)
                                      .map(([name, field]) =>
                                          field === true ? `${name}: ${SAME}` : `${name}: ${formatValue(field.value)}`
                                      )
                                      .join(", ") || "none"
                          }
                      ]
        },
        {
            label: "Relation",
            text:
                relation == undefined
                    ? [{ text: "none" }]
                    : [
                          {
                              text:
                                  relation.direction == "outgoing"
                                      ? "from the new issue to the original one"
                                      : "from the original issue to the new one"
                          },
                          ...(relation.type != null ? [{ text: ", " }, nameOf(relation.type, names)] : [])
                      ]
        },
        ...(schema.characteristics.length > 0
            ? [{ label: "Characteristics", text: [{ text: schema.characteristics.join(", ") }] }]
            : [])
    ];
}

const SAME = "as in the original issue";

export function describeFilter(filter: MetaFilter<AnyFilter>, names: Names): TextPart[] {
    const combination = combinationOf(filter);
    if (combination == undefined) {
        return describeCondition(filter as AnyFilter, names);
    }
    const operands = combination.operands.map((operand) => describeFilter(operand, names));
    if (combination.kind == "not") {
        return [{ text: "not (" }, ...operands[0], { text: ")" }];
    }
    if (operands.length == 0) {
        return [{ text: combination.kind == "and" ? "any" : "none" }];
    }
    return operands.length == 1
        ? operands[0]
        : join(
              operands.map((operand) => [{ text: "(" }, ...operand, { text: ")" }]),
              ` ${combination.kind} `
          );
}

function describeCondition(filter: AnyFilter, names: Names): TextPart[] {
    const conditions: TextPart[][] = [];
    if (filter.kind != undefined) {
        conditions.push([{ text: `is ${filter.kind == "component" ? "a component" : "an interface"}` }]);
    }
    if (filter.name != undefined) {
        conditions.push([{ text: `name matches “${filter.name}”` }]);
    }
    const ids = { template: filter.template, type: filter.type, state: filter.state };
    for (const [label, values] of Object.entries(ids)) {
        if (values != undefined) {
            conditions.push(
                describeList(
                    label,
                    values.map((id) => nameOf(id, names))
                )
            );
        }
    }
    if (filter.characteristics != undefined) {
        conditions.push(
            describeList(
                "characteristic",
                filter.characteristics.map((text) => ({ text }))
            )
        );
    }
    for (const [name, condition] of Object.entries(filter.templatedFields ?? {})) {
        const value = condition.op == "exists" ? "" : ` ${formatValue(condition.value)}`;
        conditions.push([{ text: `field “${name}” ${OPERATORS[condition.op]}${value}` }]);
    }
    if (filter.component != undefined) {
        conditions.push([{ text: "component: " }, ...describeFilter(filter.component, names)]);
    }
    return conditions.length == 0 ? [{ text: "any" }] : join(conditions, ", ");
}

function describeList(label: string, values: TextPart[]): TextPart[] {
    if (values.length == 0) {
        return [{ text: `no ${label}` }];
    }
    return [
        { text: `${label} is ` },
        ...join(
            values.map((value) => [value]),
            " or "
        )
    ];
}

function join(parts: TextPart[][], separator: string): TextPart[] {
    return parts.flatMap((part, index) => (index == 0 ? part : [{ text: separator }, ...part]));
}

function nameOf(id: string, names: Names): TextPart {
    const name = names.get(id);
    return name != undefined ? { text: name } : { text: `unknown (${id})`, unknown: true };
}

/** A value as it is entered in a form: text without quotes, unless it could be taken for something else */
export function formatValue(value: JsonValue): string {
    return typeof value == "string" && parseValue(value) === value ? value : JSON.stringify(value);
}

/** The reverse of {@link formatValue}: JSON, and everything that is not JSON is a text */
export function parseValue(text: string): JsonValue {
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}
