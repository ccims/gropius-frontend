/** Calculates which issues follow from an issue, according to the rules of the project */
import type { InterComponentRule, IntraComponentRule, IssueSchema, JsonValue, PropagationConfig } from "./config";
import {
    type Work,
    canonicalJson,
    matchesIssue,
    matchesNode,
    matchesPartner,
    matchesRelation,
    matchesWildcard
} from "./filters";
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
 * No more work than this is done, so that rules of somebody else do not block the browser. Counted in steps, and not
 * measured as time, as the result has to be the same everywhere. A step is e.g. one part of a filter for one node.
 */
export const MAX_STEPS = 3_000_000;
/** A reason takes more memory than the usual step */
const STEPS_FOR_REASON = 10;
/** For sorting the fields and writing one */
const STEPS_FOR_FIELD = 5;
const CHARACTERS_PER_STEP = 16;
const MAX_KEY_LENGTH = 200;

/**
 * Runs the propagation. Pure and deterministic: the result does not depend on the order of the graph.
 *
 * Always ends: an issue is only handled again on a node if it got a new characteristic in the meantime by merging,
 * and there are at most {@link MAX_PROPOSALS} proposals, a fixed number of nodes and a fixed number of characteristics.
 * As this can still be a lot, the propagation is cut off after {@link MAX_STEPS}.
 */
export function propagateIssues(input: PropagationInput, config: PropagationConfig): PropagationResult {
    return new Propagation(input, config).run();
}

/** A node inside of the same component version that a rule leads to */
interface InsideStep {
    to: GraphNode;
    /** Name of the dependency between the interfaces, if any */
    dependency?: string;
}

/** A node on the other side of a relation that a rule leads to */
interface RelationStep {
    to: GraphNode;
    relation: PropagationRelation;
}

interface GraphNode {
    id: string;
    component: PropagationComponent;
    /** undefined if the node is the component version itself */
    inter?: PropagationInterface;
    relations: PropagationRelation[];
    incomingOf: PropagationDependency[];
    outgoingOf: PropagationDependency[];
    /** Where the rules lead from here, by index of the rule. Does not depend on the issue, so calculated only once. */
    inside: InsideStep[][];
    over: RelationStep[][];
}

/** What a schema makes of an issue */
interface AppliedSchema {
    content: SharedContent;
    /** See {@link Propagation.contentKey} */
    key: string;
}

type SharedContent = Omit<IssueContent, "componentId">;

/** An issue on its way: a source issue or a proposal */
interface TravellingIssue extends SharedContent {
    id: string;
    /** Only grows, so its length says whether something changed */
    characteristics: string[];
    /** The same ones */
    characteristicSet: Set<string>;
    nodes: Set<string>;
    /** Number of characteristics when the issue was last handled on a node, by id of the node */
    handled: Map<string, number>;
    /** The rules whose filter matches the issue, for the given number of characteristics */
    rules?: { characteristics: number; intra: number[]; inter: number[] };
    /** By key of the schema */
    applied: Map<string, AppliedSchema>;
    reasonKeys: Set<string>;
    /** Where the issue came from, see {@link wayKey} */
    ways: Set<string>;
    /** undefined for source issues */
    proposal?: ProposedIssue;
}

const NO_STEPS: never[] = [];

class Propagation {
    private readonly nodes = new Map<string, GraphNode>();
    /** By content, a source issue once for each of its components */
    private readonly issues = new Map<string, TravellingIssue>();
    private readonly queue: { issue: TravellingIssue; node: GraphNode }[] = [];
    private readonly proposals: ProposedIssue[] = [];
    private readonly relations = new Set<string>();
    private readonly problems = new Set<string>();
    private readonly startNodes = new Map<string, Set<string>>();
    private readonly work: Work = { steps: 0 };
    /** See {@link valueKey} */
    private readonly valueKeys = new Map<JsonValue, string>();
    private tooManyProposals = false;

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
            this.work.steps++;
            if (issue.handled.get(node.id) != issue.characteristics.length) {
                issue.handled.set(node.id, issue.characteristics.length);
                const { intra, inter } = this.rulesFor(issue);
                intra.forEach((ruleIndex) => this.propagateInside(issue, node, ruleIndex));
                inter.forEach((ruleIndex) => this.propagateOverRelations(issue, node, ruleIndex));
            }
        }
        this.proposals.forEach(({ characteristics }) => characteristics.sort());
        const sources = [...new Set(this.issues.values())].filter((issue) => issue.proposal == undefined);
        const started = new Set([...this.startNodes.values()].flatMap((nodes) => [...nodes]));
        const reached = new Set<string>();
        for (const { nodes } of [...sources, ...this.proposals]) {
            nodes.forEach((node) => reached.add(node));
        }
        return {
            proposals: this.proposals,
            nodes: [...reached].filter((node) => !started.has(node)),
            relations: [...this.relations],
            sourceNodes: Object.fromEntries(
                sources.map((issue) => [
                    issue.id,
                    [...issue.nodes].filter((node) => !this.startNodes.get(issue.id)!.has(node))
                ])
            ),
            truncated: this.truncated,
            problems: [...this.problems]
        };
    }

    private get truncated(): boolean {
        return this.tooManyProposals || this.work.steps > MAX_STEPS;
    }

    private buildGraph({ graph, disabledRelations }: PropagationInput) {
        for (const unsorted of graph.components) {
            const component = {
                ...unsorted,
                interfaces: [...unsorted.interfaces].sort(byId),
                dependencies: [...unsorted.dependencies].sort(byId)
            };
            for (const inter of [undefined, ...component.interfaces]) {
                const id = inter?.id ?? component.id;
                const dependencies = inter != undefined ? component.dependencies : [];
                this.nodes.set(id, {
                    id,
                    component,
                    inter,
                    relations: [],
                    incomingOf: dependencies.filter((dependency) => dependency.incoming.includes(id)),
                    outgoingOf: dependencies.filter((dependency) => dependency.outgoing.includes(id)),
                    inside: [],
                    over: []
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
        const issue = travellingIssue(source, source.id, [...new Set(source.characteristics)].sort());
        const key = this.contentKey(source);
        source.componentIds.forEach((componentId) => this.issues.set(proposalId(componentId, key), issue));
        const start = [...new Set(source.nodes)].filter((node) => this.nodes.has(node)).sort();
        this.startNodes.set(source.id, new Set(start));
        start.forEach((node) => this.reach(issue, this.nodes.get(node)!));
    }

    /** Adds the node to the issue, and lets the issue propagate from there */
    private reach(issue: TravellingIssue, node: GraphNode) {
        if (!issue.nodes.has(node.id)) {
            issue.nodes.add(node.id);
            issue.proposal?.nodes.push(node.id);
            this.queue.push({ issue, node });
        }
    }

    private addReason(issue: TravellingIssue, reason: PropagationReason) {
        this.work.steps += STEPS_FOR_REASON;
        const detail = reason.kind == "relation" ? [reason.relation, reason.source] : [reason.dependency ?? null];
        const key = JSON.stringify([reason.kind, reason.ruleIndex, reason.from, reason.to, ...detail]);
        if (issue.proposal != undefined && !issue.reasonKeys.has(key)) {
            issue.reasonKeys.add(key);
            issue.proposal.reasons.push(reason);
        }
    }

    /** The indexes of the rules that apply to the issue */
    private rulesFor(issue: TravellingIssue): { intra: number[]; inter: number[] } {
        const characteristics = issue.characteristics.length;
        if (issue.rules?.characteristics != characteristics) {
            const matching = (rules: (IntraComponentRule | InterComponentRule)[]) =>
                rules.flatMap((rule, index) => (matchesIssue(rule.filterIssue, issue, this.work) ? [index] : []));
            issue.rules = {
                characteristics,
                intra: matching(this.config.intraComponentRules),
                inter: matching(this.config.interComponentRules)
            };
        }
        return issue.rules;
    }

    private propagateInside(issue: TravellingIssue, node: GraphNode, ruleIndex: number) {
        if (this.truncated) {
            return;
        }
        this.work.steps++;
        const rule = this.config.intraComponentRules[ruleIndex];
        node.inside[ruleIndex] ??= this.reachedInside(rule, node);
        for (const { to, dependency } of node.inside[ruleIndex]) {
            this.work.steps++;
            // other ways to a part the issue has already reached explain nothing
            if (!issue.nodes.has(to.id)) {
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
    }

    private reachedInside(rule: IntraComponentRule, { component, inter, ...node }: GraphNode): InsideStep[] {
        if (!matchesNode(rule.filterComponent, component, this.work)) {
            return NO_STEPS;
        }
        const nodeOf = ({ id }: { id: string }) => this.nodes.get(id)!;
        if (rule.kind == "component-interface") {
            if (inter == undefined) {
                return rule.direction == "interface-component"
                    ? NO_STEPS
                    : component.interfaces
                          .filter((candidate) => matchesNode(rule.filterInterface, candidate, this.work))
                          .map((candidate) => ({ to: nodeOf(candidate) }));
            }
            return rule.direction != "component-interface" && matchesNode(rule.filterInterface, inter, this.work)
                ? [{ to: nodeOf(component) }]
                : NO_STEPS;
        }
        if (inter == undefined) {
            return NO_STEPS;
        }
        const step = (
            dependencies: PropagationDependency[],
            [fromFilter, toFilter]: (typeof rule.filterIncoming)[],
            targets: (dependency: PropagationDependency) => string[]
        ): InsideStep[] =>
            dependencies.length > 0 && matchesNode(fromFilter, inter, this.work)
                ? dependencies
                      .filter(({ name }) => {
                          this.work.steps += 1 + name.length;
                          return (
                              rule.filterDependencyName == undefined || matchesWildcard(rule.filterDependencyName, name)
                          );
                      })
                      .flatMap((dependency) => {
                          const ids = new Set(targets(dependency));
                          this.work.steps += ids.size + component.interfaces.length;
                          return component.interfaces
                              .filter((candidate) => ids.has(candidate.id))
                              .filter((candidate) => matchesNode(toFilter, candidate, this.work))
                              .map((candidate) => ({ to: nodeOf(candidate), dependency: dependency.name }));
                      })
                : NO_STEPS;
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

    private propagateOverRelations(issue: TravellingIssue, node: GraphNode, ruleIndex: number) {
        if (this.truncated) {
            return;
        }
        this.work.steps++;
        const rule = this.config.interComponentRules[ruleIndex];
        if (!Object.hasOwn(this.config.schemas, rule.schema)) {
            this.problems.add(`The rule "${rule.name}" uses the issue schema "${rule.schema}", which does not exist`);
            return;
        }
        node.over[ruleIndex] ??= this.reachedOverRelations(rule, node);
        for (const { to, relation } of node.over[ruleIndex]) {
            if (this.truncated) {
                return;
            }
            this.propose(issue, node, to, relation, rule, ruleIndex);
        }
    }

    private reachedOverRelations(rule: InterComponentRule, node: GraphNode): RelationStep[] {
        const steps = node.relations.flatMap((relation) => {
            this.work.steps++;
            const start = this.nodes.get(relation.start);
            const end = this.nodes.get(relation.end);
            if (start == undefined || end == undefined || start == end) {
                return [];
            }
            const allowed = rule.direction == "both" || (rule.direction == "forward") == (node == start);
            return allowed &&
                matchesRelation(rule.filterRelation, relation, this.work) &&
                matchesPartner(rule.filterRelationStart, start.component, start.inter, this.work) &&
                matchesPartner(rule.filterRelationEnd, end.component, end.inter, this.work)
                ? [{ to: node == start ? end : start, relation }]
                : [];
        });
        return steps.length == 0 ? NO_STEPS : steps;
    }

    private propose(
        issue: TravellingIssue,
        from: GraphNode,
        to: GraphNode,
        relation: PropagationRelation,
        rule: InterComponentRule,
        ruleIndex: number
    ) {
        this.work.steps++;
        // an issue does not go back the way it came: over the same relation by the same rule
        if (issue.ways.has(wayKey(ruleIndex, relation, to))) {
            return;
        }
        const schema = this.config.schemas[rule.schema];
        const { content, key } = this.apply(schema, rule.schema, issue);
        const { componentId } = to.component;
        const id = proposalId(componentId, key);
        let target = this.issues.get(id);
        if (target == undefined) {
            if (this.proposals.length >= MAX_PROPOSALS) {
                this.tooManyProposals = true;
                return;
            }
            const characteristics: string[] = [];
            const proposal: ProposedIssue = { ...content, componentId, id, characteristics, nodes: [], reasons: [] };
            target = { ...travellingIssue(content, id, characteristics), proposal };
            this.issues.set(id, target);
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
        if (target.proposal != undefined) {
            target.ways.add(wayKey(ruleIndex, relation, from));
        }
        this.addCharacteristics(target, schema.characteristics);
        this.reach(target, to);
    }

    private apply(schema: IssueSchema, schemaKey: string, issue: TravellingIssue): AppliedSchema {
        let applied = issue.applied.get(schemaKey);
        if (applied == undefined) {
            const content = applySchema(schema, issue);
            applied = { content, key: this.contentKey(content) };
            issue.applied.set(schemaKey, applied);
        }
        return applied;
    }

    /** The same for the same content. Short, as it becomes a part of many ids. */
    private contentKey({ template, type, state, title, templatedFields }: SharedContent): string {
        const names = Object.keys(templatedFields).sort();
        this.work.steps += STEPS_FOR_FIELD * names.length;
        const fields = names.map((name) => `${JSON.stringify(name)}:${this.valueKey(templatedFields[name])}`);
        return this.shortKey(`${JSON.stringify([template, type, state])} ${this.valueKey(title)} {${fields.join()}}`);
    }

    /** The same for equal values. Calculated only once for each, as a value is passed on from issue to issue. */
    private valueKey(value: JsonValue): string {
        this.work.steps++;
        let key = this.valueKeys.get(value);
        if (key == undefined) {
            key = this.shortKey(canonicalJson(value, this.work));
            this.valueKeys.set(value, key);
        }
        return key;
    }

    /** A digest starts with a character with which no JSON text starts */
    private shortKey(text: string): string {
        this.work.steps += Math.ceil(text.length / CHARACTERS_PER_STEP);
        return text.length > MAX_KEY_LENGTH ? digest(text) : text;
    }

    private addCharacteristics(issue: TravellingIssue, characteristics: string[]) {
        // the characteristics of an existing issue are the choice of the user
        if (issue.proposal == undefined) {
            return;
        }
        this.work.steps += characteristics.length;
        const before = issue.characteristicSet.size;
        for (const characteristic of characteristics) {
            if (!issue.characteristicSet.has(characteristic)) {
                issue.characteristicSet.add(characteristic);
                issue.characteristics.push(characteristic);
            }
        }
        if (issue.characteristicSet.size > before) {
            this.work.steps += issue.nodes.size;
            // rules that ask for the new characteristic apply from now on
            issue.nodes.forEach((node) => this.queue.push({ issue, node: this.nodes.get(node)! }));
        }
    }
}

function travellingIssue(
    { template, type, state, title, templatedFields }: SharedContent,
    id: string,
    characteristics: string[]
): TravellingIssue {
    return {
        id,
        template,
        type,
        state,
        title,
        templatedFields,
        characteristics,
        characteristicSet: new Set(characteristics),
        nodes: new Set(),
        handled: new Map(),
        applied: new Map(),
        reasonKeys: new Set(),
        ways: new Set()
    };
}

/** @param from the node on the other side, from where the issue came */
function wayKey(ruleIndex: number, relation: PropagationRelation, from: GraphNode): string {
    return `${ruleIndex} ${relation.id} ${from.id}`;
}

/** A JSON list, which tells the id of a proposal from the id of an issue */
function proposalId(componentId: string, contentKey: string): string {
    return JSON.stringify([componentId, contentKey]);
}

/** Two hashes with 53 bits each (cyrb53) and the length */
function digest(text: string): string {
    const hash = (seed: number) => {
        let first = 0xdeadbeef ^ seed;
        let second = 0x41c6ce57 ^ seed;
        for (let index = 0; index < text.length; index++) {
            const code = text.charCodeAt(index);
            first = Math.imul(first ^ code, 2654435761);
            second = Math.imul(second ^ code, 1597334677);
        }
        first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909);
        second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909);
        return (4294967296 * (2097151 & second) + (first >>> 0)).toString(36);
    };
    return `#${hash(1)}-${hash(2)}-${text.length}`;
}

function applySchema(schema: IssueSchema, source: SharedContent): SharedContent {
    const { templatedFields } = schema;
    return {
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

function byId(a: { id: string }, b: { id: string }): number {
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
