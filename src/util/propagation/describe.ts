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
    const fields = schema.templatedFields === true ? [] : Object.entries(schema.templatedFields);
    const more = fields.length - MAX_DESCRIBED_PARTS;
    const relation = schema.relationToSource;
    return [
        {
            label: "Title",
            text: [
                schema.title === true
                    ? { text: SAME }
                    : { text: schema.title == null ? "entered by the user" : `“${shorten(schema.title)}”` }
            ]
        },
        { label: "Template", text: value(schema.template) },
        { label: "Type", text: value(schema.type) },
        { label: "State", text: value(schema.state) },
        {
            label: "Fields",
            text:
                schema.templatedFields === true
                    ? [{ text: SAME }]
                    : [
                          {
                              text:
                                  fields
                                      .slice(0, MAX_DESCRIBED_PARTS)
                                      .map(([name, field]) =>
                                          field === true
                                              ? `${shorten(name)}: ${SAME}`
                                              : `${shorten(name)}: ${shorten(formatValue(field.value))}`
                                      )
                                      .join(", ") || "none"
                          },
                          ...(more > 0 ? [{ text: `, and ${more.toLocaleString("en")} more` }] : [])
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
            ? [{ label: "Characteristics", text: [{ text: shorten(schema.characteristics.join(", ")) }] }]
            : [])
    ];
}

const SAME = "as in the original issue";

/** Longer descriptions are cut off after this many parts, the rest is only counted */
const MAX_DESCRIBED_PARTS = 50;
const MAX_TEXT_LENGTH = 200;

export function describeFilter(filter: MetaFilter<AnyFilter>, names: Names): TextPart[] {
    const description = new FilterDescription(names);
    const parts = description.filter(filter) ?? [];
    return description.left > 0 ? [...parts, { text: `, and ${description.left.toLocaleString("en")} more` }] : parts;
}

/** Describes the first parts of a filter; what is a part is defined by the limit in the validator */
class FilterDescription {
    private described = 0;
    /** Number of parts that are not described */
    left = 0;

    constructor(private readonly names: Names) {}

    /** @returns undefined if there is no space for it */
    filter(filter: MetaFilter<AnyFilter>): TextPart[] | undefined {
        if (this.described >= MAX_DESCRIBED_PARTS) {
            this.left += countParts(filter);
            return undefined;
        }
        this.described++;
        const combination = combinationOf(filter);
        if (combination == undefined) {
            return this.condition(filter as AnyFilter);
        }
        const operands = combination.operands.flatMap((operand) => {
            const parts = this.filter(operand);
            return parts != undefined ? [parts] : [];
        });
        if (combination.kind == "not") {
            return [{ text: "not (" }, ...(operands[0] ?? CUT_OFF), { text: ")" }];
        }
        if (combination.operands.length == 0) {
            return [{ text: combination.kind == "and" ? "any" : "none" }];
        }
        if (operands.length == 0) {
            return CUT_OFF;
        }
        return combination.operands.length == 1
            ? operands[0]
            : join(
                  operands.map((operand) => [{ text: "(" }, ...operand, { text: ")" }]),
                  ` ${combination.kind} `
              );
    }

    private condition(filter: AnyFilter): TextPart[] {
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
                conditions.push(this.list(label, values, (id) => nameOf(id, this.names)));
            }
        }
        if (filter.characteristics != undefined) {
            conditions.push(this.list("characteristic", filter.characteristics, (text) => ({ text: shorten(text) })));
        }
        for (const [name, condition] of this.take(Object.entries(filter.templatedFields ?? {}))) {
            conditions.push([{ text: `field “${shorten(name)}” ${OPERATORS[condition.op]}${this.value(condition)}` }]);
        }
        if (filter.component != undefined) {
            conditions.push([{ text: "component: " }, ...(this.filter(filter.component) ?? CUT_OFF)]);
        }
        return conditions.length == 0 ? [{ text: "any" }] : join(conditions, ", ");
    }

    private value(condition: FieldCondition): string {
        if (condition.op == "exists") {
            return "";
        }
        const value = condition.op == "in" ? this.take(condition.value) : condition.value;
        return ` ${shorten(formatValue(value))}`;
    }

    private list(label: string, values: string[], describe: (value: string) => TextPart): TextPart[] {
        if (values.length == 0) {
            return [{ text: `no ${label}` }];
        }
        const described = this.take(values).map((value) => [describe(value)]);
        return [{ text: `${label} is ` }, ...(described.length > 0 ? join(described, " or ") : CUT_OFF)];
    }

    private take<T>(entries: T[]): T[] {
        const taken = entries.slice(0, Math.max(0, MAX_DESCRIBED_PARTS - this.described));
        this.described += taken.length;
        this.left += entries.length - taken.length;
        return taken;
    }
}

const CUT_OFF: TextPart[] = [{ text: "…" }];

/** Counted like the limit for the whole document */
function countParts(filter: MetaFilter<AnyFilter>): number {
    const combination = combinationOf(filter);
    if (combination != undefined) {
        return combination.operands.reduce((sum, operand) => sum + countParts(operand), 1);
    }
    const { template, type, state, characteristics, templatedFields, component } = filter as AnyFilter;
    const lists = [template, type, state, characteristics];
    const fields = Object.values(templatedFields ?? {});
    return (
        1 +
        lists.reduce((sum, list) => sum + (list?.length ?? 0), 0) +
        fields.reduce((sum, condition) => sum + 1 + (condition.op == "in" ? condition.value.length : 0), 0) +
        (component != undefined ? countParts(component) : 0)
    );
}

function join(parts: TextPart[][], separator: string): TextPart[] {
    return parts.flatMap((part, index) => (index == 0 ? part : [{ text: separator }, ...part]));
}

function shorten(text: string): string {
    return text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}…` : text;
}

function nameOf(id: string, names: Names): TextPart {
    const name = names.get(id);
    return name != undefined ? { text: name } : { text: `unknown (${shorten(id)})`, unknown: true };
}

/** A value as it is entered in a form: text without quotes, unless it could be taken for something else */
export function formatValue(value: JsonValue): string {
    return typeof value == "string" && parseValue(value) === value ? value : JSON.stringify(value);
}

/**
 * The reverse of {@link formatValue}: JSON, and everything that is not JSON is a text. So is a number that would not be
 * written like this again, e.g. the version `1.10`, which is not the number 1.1.
 */
export function parseValue(text: string): JsonValue {
    try {
        const value = JSON.parse(text);
        return typeof value == "number" && String(value) != text.trim() ? text : value;
    } catch {
        return text;
    }
}
