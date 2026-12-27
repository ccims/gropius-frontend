/** Short ways to write graphs, issues and rules for the tests */
import type { InterComponentRule, IntraComponentRule, IssueSchema, JsonValue, PropagationConfig } from "../config";
import type { PropagationComponent, PropagationGraph, PropagationRelation, SourceIssue } from "../model";
import { defaultInterRule, defaultIntraRule, defaultSchema } from "../presets";

type Fields = Record<string, JsonValue>;

/** The component version `name` of the component `name-component`, its interfaces have the ids given */
export function component(
    name: string,
    interfaces: string[] = [],
    options: {
        componentId?: string;
        template?: string;
        fields?: Fields;
        dependencies?: { name: string; incoming: string[]; outgoing: string[] }[];
    } = {}
): PropagationComponent {
    return {
        id: name,
        componentId: options.componentId ?? `${name}-component`,
        name,
        template: options.template ?? "component-template",
        templatedFields: options.fields ?? {},
        interfaces: interfaces.map((id) => ({
            id,
            name: id,
            template: "interface-template",
            templatedFields: {}
        })),
        dependencies: (options.dependencies ?? []).map((dependency, index) => ({
            id: `${name}-dependency-${index}`,
            ...dependency
        }))
    };
}

export function relation(start: string, end: string, template = "uses", fields: Fields = {}): PropagationRelation {
    return { id: `${start}->${end}`, start, end, template, templatedFields: fields };
}

export function graph(components: PropagationComponent[], relations: PropagationRelation[]): PropagationGraph {
    return { components, relations };
}

/** An issue on the component of the component version `node` */
export function issueOn(node: string, options: Partial<SourceIssue> = {}): SourceIssue {
    return {
        id: "issue",
        componentIds: [`${node}-component`],
        template: "issue-template",
        type: "bug",
        state: "open",
        title: "Source",
        templatedFields: {},
        characteristics: [],
        nodes: [node],
        ...options
    };
}

export function schema(options: Partial<IssueSchema> = {}): IssueSchema {
    return { ...defaultSchema("Schema"), ...options };
}

export function inter(options: Partial<InterComponentRule> = {}): InterComponentRule {
    return { ...defaultInterRule("Inter", "default"), ...options };
}

export function componentInterface(options: object = {}): IntraComponentRule {
    return { ...defaultIntraRule("Component and interface", "component-interface"), ...options } as IntraComponentRule;
}

export function interfaceInterface(options: object = {}): IntraComponentRule {
    return { ...defaultIntraRule("Dependency", "interface-interface"), ...options } as IntraComponentRule;
}

export function config(
    interComponentRules: InterComponentRule[],
    intraComponentRules: IntraComponentRule[] = [],
    schemas: Record<string, IssueSchema> = { default: schema() }
): PropagationConfig {
    return { version: 1, schemas, interComponentRules, intraComponentRules };
}
