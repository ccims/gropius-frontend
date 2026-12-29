/** What the engine works on, and what it returns. Independent of the API and of the graph editor. */
import type { JsonValue, RelationToSource } from "./config";

export interface TemplatedElement {
    id: string;
    /** Id of the template */
    template: string;
    templatedFields: Record<string, JsonValue>;
}

/** A component version, the node which is shown in the graph */
export interface PropagationComponent extends TemplatedElement {
    /** Id of the component the version belongs to: issues are created there */
    componentId: string;
    name: string;
    interfaces: PropagationInterface[];
    dependencies: PropagationDependency[];
}

export interface PropagationInterface extends TemplatedElement {
    name: string;
}

/** A dependency inside of a component version: the outgoing interfaces depend on the incoming ones */
export interface PropagationDependency {
    id: string;
    name: string;
    incoming: string[];
    outgoing: string[];
}

export interface PropagationRelation extends TemplatedElement {
    /** Id of a component version or of an interface */
    start: string;
    end: string;
}

export interface PropagationGraph {
    components: PropagationComponent[];
    relations: PropagationRelation[];
}

/** Everything that decides whether two issues on a component are the same one */
export interface IssueContent {
    /** Id of the component (not of a version) */
    componentId: string;
    template: string;
    type: string;
    state: string;
    /** null: has to be entered */
    title: string | null;
    templatedFields: Record<string, JsonValue>;
}

/** An existing issue which is the start of the propagation */
export interface SourceIssue extends Omit<IssueContent, "componentId"> {
    id: string;
    /** An issue can be on several components */
    componentIds: string[];
    characteristics: string[];
    /** The component versions and interfaces from which the issue propagates */
    nodes: string[];
}

/** One step of the propagation that led to a proposed issue */
export type PropagationReason =
    | {
          kind: "relation";
          /** Index in `interComponentRules` */
          ruleIndex: number;
          rule: string;
          relation: string;
          /** Id of the source issue or of the proposed issue that propagated */
          source: string;
          from: string;
          to: string;
          schema: string;
          relationToSource?: RelationToSource;
      }
    | {
          kind: "inside";
          /** Index in `intraComponentRules` */
          ruleIndex: number;
          rule: string;
          from: string;
          to: string;
          /** Name of the dependency between the interfaces, if any */
          dependency?: string;
      };

export interface ProposedIssue extends IssueContent {
    /** Same for the same content, also if the propagation runs again with other relations */
    id: string;
    characteristics: string[];
    /** The component versions and interfaces the issue affects, in the order they were reached */
    nodes: string[];
    /** Why this issue is proposed, in the order of the propagation */
    reasons: PropagationReason[];
}

export interface PropagationInput {
    graph: PropagationGraph;
    issues: SourceIssue[];
    /** Relations over which nothing propagates */
    disabledRelations?: Iterable<string>;
}

export interface PropagationResult {
    /** In the order of the propagation: a proposal comes after the issue that first led to it */
    proposals: ProposedIssue[];
    /** The nodes that were reached, without the ones the propagation started from */
    nodes: string[];
    /** The relations over which issues propagate */
    relations: string[];
    /** Nodes the source issues reach in addition to those they started from, by id of the issue */
    sourceNodes: Record<string, string[]>;
    /** There would be more proposals, or more work, than allowed: the result is only a part */
    truncated: boolean;
    /** Parts of the rules that cannot be used */
    problems: string[];
}
