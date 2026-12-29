import type { InterComponentRule, IntraComponentRule, IssueSchema, PropagationConfig } from "./config";

/** A document without rules */
export function emptyConfig(): PropagationConfig {
    return { version: 1, schemas: {}, interComponentRules: [], intraComponentRules: [] };
}

/** An issue schema that takes over everything from the source issue, and refers to it */
export function defaultSchema(name: string): IssueSchema {
    return {
        name,
        template: true,
        type: true,
        state: true,
        title: true,
        templatedFields: true,
        relationToSource: { type: null, direction: "outgoing" },
        characteristics: []
    };
}

/** A rule that matches everything: an issue propagates from the end to the start of each relation */
export function defaultInterRule(name: string, schema: string): InterComponentRule {
    return {
        name,
        filterIssue: {},
        filterRelation: {},
        filterRelationStart: {},
        filterRelationEnd: {},
        direction: "backward",
        schema
    };
}

/** A rule that matches everything */
export function defaultIntraRule(name: string, kind: IntraComponentRule["kind"]): IntraComponentRule {
    return kind == "component-interface"
        ? {
              kind,
              name,
              filterIssue: {},
              filterComponent: {},
              filterInterface: {},
              direction: "component-interface"
          }
        : {
              kind,
              name,
              filterIssue: {},
              filterComponent: {},
              filterIncoming: {},
              filterOutgoing: {},
              direction: "forward"
          };
}

/**
 * Rules that work in every project, as they need no ids: whatever depends on a component is affected by its issues,
 * directly or through other components. Dependents are at the start of a relation. Interfaces are not told apart from
 * their component, as many projects do not describe which of them depend on each other.
 */
export function dependentsPreset(): PropagationConfig {
    const betweenComponentAndInterfaces = defaultIntraRule(
        "An issue of an interface concerns its component, and the other way round",
        "component-interface"
    );
    return {
        version: 1,
        schemas: { affected: defaultSchema("Same issue on the dependent component") },
        interComponentRules: [defaultInterRule("Dependents of a component are affected", "affected")],
        intraComponentRules: [{ ...betweenComponentAndInterfaces, direction: "both" } as IntraComponentRule]
    };
}
