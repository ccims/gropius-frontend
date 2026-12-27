/** Calculates which issues follow from an issue, according to the rules of the project */
import type { InterComponentRule, IntraComponentRule, IssueSchema, JsonValue, PropagationConfig } from "./config";
import { canonicalJson, matchesIssue, matchesNode, matchesPartner, matchesRelation, matchesWildcard } from "./filters";
import type {
    IssueContent,
    PropagationComponent,
    PropagationDependency,
    PropagationInput,
    PropagationInterface,
    PropagationReason,
    PropagationRelation,
    PropagationResult,
    ProposedIssue,
    SourceIssue
} from "./model";

/** No more issues than this are proposed */
export const MAX_PROPOSALS = 1000;

/**
 * Runs the propagation. Pure and deterministic: the result does not depend on the order of the graph.
 *
 * Always ends: an issue is only handled again on a node if it got a new characteristic in the meantime by merging,
 * and there are at most {@link MAX_PROPOSALS} proposals, a fixed number of nodes and a fixed number of characteristics.
 */
export function propagateIssues(input: PropagationInput, config: PropagationConfig): PropagationResult {
    return new Propagation(input, config).run();
}

interface GraphNode {
    id: string;
    component: PropagationComponent;
    /** undefined if the node is the component version itself */
    inter?: PropagationInterface;
    relations: PropagationRelation[];
    incomingOf: PropagationDependency[];
    outgoingOf: PropagationDependency[];
}

/** An issue on its way: a source issue or a proposal */
interface TravellingIssue extends Omit<IssueContent, "componentId"> {
    id: string;
    characteristics: string[];
    nodes: string[];
    /** undefined for source issues */
    proposal?: ProposedIssue;
}

class Propagation {
    private readonly nodes = new Map<string, GraphNode>();
    /** By content, a source issue once for each of its components */
    private readonly issues = new Map<string, TravellingIssue>();
    private readonly queue: { issue: TravellingIssue; node: GraphNode }[] = [];
    private readonly handled = new Set<string>();
    private readonly proposals: ProposedIssue[] = [];
    private readonly relations = new Set<string>();
    private readonly reasonKeys = new Set<string>();
    private readonly problems = new Set<string>();
    private readonly startNodes = new Map<string, Set<string>>();
    private truncated = false;

    constructor(
        input: PropagationInput,
        private readonly config: PropagationConfig
    ) {
        this.buildGraph(input);
        for (const source of [...input.issues].sort(byId)) {
            this.addSource(source);
        }
    }

    run(): PropagationResult {
        // not `shift`, which is slow for long queues
        for (let index = 0; index < this.queue.length && !this.truncated; index++) {
            const { issue, node } = this.queue[index];
            const key = JSON.stringify([issue.id, node.id, issue.characteristics]);
            if (!this.handled.has(key)) {
                this.handled.add(key);
                this.propagateInside(issue, node);
                this.propagateOverRelations(issue, node);
            }
        }
        const sources = [...new Set(this.issues.values())].filter((issue) => issue.proposal == undefined);
        const started = new Set([...this.startNodes.values()].flatMap((nodes) => [...nodes]));
        const reached = new Set([...sources, ...this.proposals].flatMap((issue) => issue.nodes));
        return {
            proposals: this.proposals,
            nodes: [...reached].filter((node) => !started.has(node)),
            relations: [...this.relations],
            sourceNodes: Object.fromEntries(
                sources.map((issue) => [
                    issue.id,
                    issue.nodes.filter((node) => !this.startNodes.get(issue.id)!.has(node))
                ])
            ),
            truncated: this.truncated,
            problems: [...this.problems]
        };
    }

    private buildGraph({ graph, disabledRelations }: PropagationInput) {
        for (const component of graph.components) {
            for (const inter of [undefined, ...component.interfaces]) {
                const id = inter?.id ?? component.id;
                const dependencies = inter != undefined ? [...component.dependencies].sort(byId) : [];
                this.nodes.set(id, {
                    id,
                    component,
                    inter,
                    relations: [],
                    incomingOf: dependencies.filter((dependency) => dependency.incoming.includes(id)),
                    outgoingOf: dependencies.filter((dependency) => dependency.outgoing.includes(id))
                });
            }
        }
        const disabled = new Set(disabledRelations ?? []);
        for (const relation of [...graph.relations].sort(byId)) {
            if (!disabled.has(relation.id)) {
                this.nodes.get(relation.start)?.relations.push(relation);
                if (relation.end != relation.start) {
                    this.nodes.get(relation.end)?.relations.push(relation);
                }
            }
        }
    }

    private addSource(source: SourceIssue) {
        const issue: TravellingIssue = {
            ...source,
            characteristics: [...new Set(source.characteristics)].sort(),
            nodes: []
        };
        source.componentIds.forEach((componentId) => this.issues.set(contentKey({ ...source, componentId }), issue));
        const start = [...new Set(source.nodes)].filter((node) => this.nodes.has(node)).sort();
        this.startNodes.set(source.id, new Set(start));
        start.forEach((node) => this.reach(issue, this.nodes.get(node)!));
    }

    /** Adds the node to the issue, and lets the issue propagate from there */
    private reach(issue: TravellingIssue, node: GraphNode) {
        if (!issue.nodes.includes(node.id)) {
            issue.nodes.push(node.id);
            this.queue.push({ issue, node });
        }
    }

    private addReason(issue: TravellingIssue, reason: PropagationReason) {
        const key = JSON.stringify([issue.id, reason]);
        if (issue.proposal != undefined && !this.reasonKeys.has(key)) {
            this.reasonKeys.add(key);
            issue.proposal.reasons.push(reason);
        }
    }

    private propagateInside(issue: TravellingIssue, node: GraphNode) {
        this.config.intraComponentRules.forEach((rule, ruleIndex) => {
            if (!matchesIssue(rule.filterIssue, issue) || !matchesNode(rule.filterComponent, node.component)) {
                return;
            }
            for (const { target, dependency } of this.reachedInside(rule, node)) {
                const to = this.nodes.get(target);
                // other ways to a part the issue has already reached explain nothing
                if (to != undefined && !issue.nodes.includes(to.id)) {
                    this.addReason(issue, {
                        kind: "inside",
                        ruleIndex,
                        rule: rule.name,
                        from: node.id,
                        to: to.id,
                        ...(dependency != undefined ? { dependency } : {})
                    });
                    this.reach(issue, to);
                }
            }
        });
    }

    private reachedInside(rule: IntraComponentRule, node: GraphNode): { target: string; dependency?: string }[] {
        const { component, inter } = node;
        if (rule.kind == "component-interface") {
            if (inter == undefined) {
                return rule.direction == "interface-component"
                    ? []
                    : component.interfaces
                          .filter((candidate) => matchesNode(rule.filterInterface, candidate))
                          .map((candidate) => ({ target: candidate.id }));
            }
            return rule.direction != "component-interface" && matchesNode(rule.filterInterface, inter)
                ? [{ target: component.id }]
                : [];
        }
        if (inter == undefined) {
            return [];
        }
        const step = (
            dependencies: PropagationDependency[],
            [fromFilter, toFilter]: (typeof rule.filterIncoming)[],
            targets: (dependency: PropagationDependency) => string[]
        ) =>
            matchesNode(fromFilter, inter)
                ? dependencies
                      .filter(
                          ({ name }) =>
                              rule.filterDependencyName == undefined || matchesWildcard(rule.filterDependencyName, name)
                      )
                      .flatMap((dependency) =>
                          component.interfaces
                              .filter((candidate) => targets(dependency).includes(candidate.id))
                              .filter((candidate) => matchesNode(toFilter, candidate))
                              .map((candidate) => ({ target: candidate.id, dependency: dependency.name }))
                      )
                : [];
        const { filterIncoming, filterOutgoing, direction } = rule;
        return [
            ...(direction != "backward"
                ? step(node.incomingOf, [filterIncoming, filterOutgoing], ({ outgoing }) => outgoing)
                : []),
            ...(direction != "forward"
                ? step(node.outgoingOf, [filterOutgoing, filterIncoming], ({ incoming }) => incoming)
                : [])
        ];
    }

    private propagateOverRelations(issue: TravellingIssue, node: GraphNode) {
        this.config.interComponentRules.forEach((rule, ruleIndex) => {
            if (!matchesIssue(rule.filterIssue, issue)) {
                return;
            }
            if (!Object.hasOwn(this.config.schemas, rule.schema)) {
                this.problems.add(
                    `The rule "${rule.name}" uses the issue schema "${rule.schema}", which does not exist`
                );
                return;
            }
            for (const relation of node.relations) {
                const start = this.nodes.get(relation.start);
                const end = this.nodes.get(relation.end);
                if (start == undefined || end == undefined || start == end) {
                    continue;
                }
                const allowed = rule.direction == "both" || (rule.direction == "forward") == (node == start);
                if (
                    allowed &&
                    matchesRelation(rule.filterRelation, relation) &&
                    matchesPartner(rule.filterRelationStart, start.component, start.inter) &&
                    matchesPartner(rule.filterRelationEnd, end.component, end.inter)
                ) {
                    this.propose(issue, node, node == start ? end : start, relation, rule, ruleIndex);
                }
            }
        });
    }

    private propose(
        issue: TravellingIssue,
        from: GraphNode,
        to: GraphNode,
        relation: PropagationRelation,
        rule: InterComponentRule,
        ruleIndex: number
    ) {
        if (cameFrom(issue, relation, ruleIndex, to)) {
            return;
        }
        const schema = this.config.schemas[rule.schema];
        const content = applySchema(schema, issue, to.component.componentId);
        const key = contentKey(content);
        let target = this.issues.get(key);
        if (target == undefined) {
            if (this.proposals.length >= MAX_PROPOSALS) {
                this.truncated = true;
                return;
            }
            const characteristics: string[] = [];
            const nodes: string[] = [];
            const proposal: ProposedIssue = { ...content, id: key, characteristics, nodes, reasons: [] };
            target = { ...content, id: key, characteristics, nodes, proposal };
            this.issues.set(key, target);
            this.proposals.push(proposal);
        }
        this.relations.add(relation.id);
        this.addReason(target, {
            kind: "relation",
            ruleIndex,
            rule: rule.name,
            relation: relation.id,
            source: issue.id,
            from: from.id,
            to: to.id,
            schema: rule.schema,
            ...(schema.relationToSource != undefined ? { relationToSource: schema.relationToSource } : {})
        });
        this.addCharacteristics(target, schema.characteristics);
        this.reach(target, to);
    }

    private addCharacteristics(issue: TravellingIssue, characteristics: string[]) {
        const added = [...new Set(characteristics)].filter((entry) => !issue.characteristics.includes(entry));
        // the characteristics of an existing issue are the choice of the user
        if (added.length > 0 && issue.proposal != undefined) {
            issue.characteristics.push(...added);
            issue.characteristics.sort();
            // rules that ask for the new characteristic apply from now on
            issue.nodes.forEach((node) => this.queue.push({ issue, node: this.nodes.get(node)! }));
        }
    }
}

/** True if the issue exists because of the same rule and relation: it does not go back the way it came */
function cameFrom(issue: TravellingIssue, relation: PropagationRelation, ruleIndex: number, to: GraphNode): boolean {
    return (issue.proposal?.reasons ?? []).some(
        (reason) =>
            reason.kind == "relation" &&
            reason.relation == relation.id &&
            reason.ruleIndex == ruleIndex &&
            reason.from == to.id
    );
}

function applySchema(
    schema: IssueSchema,
    source: Omit<IssueContent, "componentId">,
    componentId: string
): IssueContent {
    const { templatedFields } = schema;
    return {
        componentId,
        template: schema.template === true ? source.template : schema.template,
        type: schema.type === true ? source.type : schema.type,
        state: schema.state === true ? source.state : schema.state,
        title: schema.title === true ? source.title : schema.title,
        templatedFields:
            templatedFields === true
                ? source.templatedFields
                : Object.fromEntries(
                      Object.entries(templatedFields)
                          .filter(([name, value]) => value !== true || Object.hasOwn(source.templatedFields, name))
                          .map<[string, JsonValue]>(([name, value]) => [
                              name,
                              value === true ? source.templatedFields[name] : value.value
                          ])
                  )
    };
}

function contentKey({ componentId, template, type, state, title, templatedFields }: IssueContent): string {
    return canonicalJson([componentId, template, type, state, title, templatedFields]);
}

function byId(a: { id: string }, b: { id: string }): number {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
