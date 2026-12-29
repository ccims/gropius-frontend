/** Maps what the API returns to the input of the engine, and to what is shown about it. */
import type {
    PropagationComponentVersionFragment,
    PropagationProjectFragment,
    PropagationSourceIssueFragment
} from "@/gql/graphql";
import type { JsonValue } from "./config";
import type {
    PropagationComponent,
    PropagationGraph,
    PropagationReason,
    PropagationRelation,
    SourceIssue
} from "./model";

/** An IMS project that syncs the issues of a component */
export interface SyncTarget {
    id: string;
    name: string;
    ims?: string;
}

/** What is known about a component version, or an interface */
export interface NodeInfo {
    id: string;
    kind: "component" | "interface";
    /** With the version */
    name: string;
    /** Id of the component version it is, or is part of */
    componentVersion: string;
    /** Ids of all entities that stand for the node if an issue affects them */
    entities: string[];
}

/** What is known about a component (not a version of it) */
export interface ComponentInfo {
    id: string;
    name: string;
    /** Whether the user may create issues with everything that belongs to them */
    canCreate: boolean;
    /** Whether the user may let issues affect the versions and interfaces */
    canAffect: boolean;
    syncTargets: SyncTarget[];
}

export interface RelationInfo {
    id: string;
    start: string;
    end: string;
    template: string;
}

export interface PropagationData {
    graph: PropagationGraph;
    nodes: Map<string, NodeInfo>;
    components: Map<string, ComponentInfo>;
    relations: Map<string, RelationInfo>;
}

type TemplatedNode = { templatedFields: { name: string; value?: unknown }[] };

/** Fields of the later nodes have precedence, e.g. those of a version over those of the component */
function fieldsOf(...nodes: TemplatedNode[]): Record<string, JsonValue> {
    return Object.fromEntries(
        nodes.flatMap((node) => node.templatedFields.map(({ name, value }) => [name, (value ?? null) as JsonValue]))
    );
}

type VisibleInterface = NonNullable<
    PropagationComponentVersionFragment["interfaceDefinitions"]["nodes"][number]["visibleInterface"]
>;

export function mapProject(project: PropagationProjectFragment): PropagationData {
    const nodes = new Map<string, NodeInfo>();
    const components = new Map<string, ComponentInfo>();
    const relations = new Map<string, RelationInfo>();
    const graph: PropagationGraph = { components: [], relations: [] };

    const addRelations = (start: PropagationComponentVersionFragment | VisibleInterface) => {
        for (const relation of start.outgoingRelations.nodes) {
            if (relation.end != undefined) {
                const mapped: PropagationRelation = {
                    id: relation.id,
                    start: start.id,
                    end: relation.end.id,
                    template: relation.template.id,
                    templatedFields: fieldsOf(relation)
                };
                graph.relations.push(mapped);
                relations.set(relation.id, {
                    id: relation.id,
                    start: start.id,
                    end: relation.end.id,
                    template: relation.template.name
                });
            }
        }
    };

    for (const version of project.components.nodes) {
        const component = version.component;
        const mapped: PropagationComponent = {
            id: version.id,
            componentId: component.id,
            name: component.name,
            template: component.template.id,
            templatedFields: fieldsOf(component, version),
            interfaces: [],
            dependencies: version.intraComponentDependencySpecifications.nodes.map((dependency) => ({
                id: dependency.id,
                name: dependency.name,
                incoming: dependency.incomingParticipants.nodes.map((participant) => participant.interface.id),
                outgoing: dependency.outgoingParticipants.nodes.map((participant) => participant.interface.id)
            }))
        };
        graph.components.push(mapped);
        nodes.set(version.id, {
            id: version.id,
            kind: "component",
            name: `${component.name} (${version.version})`,
            componentVersion: version.id,
            entities: [version.id, component.id]
        });
        const known = components.get(component.id);
        components.set(component.id, {
            id: component.id,
            name: component.name,
            // creating needs both: the second one for the affected entities and the relations
            canCreate: component.createIssues && component.manageIssues,
            canAffect: version.affectEntities && (known?.canAffect ?? true),
            syncTargets: syncTargetsOf(project, version)
        });
        addRelations(version);
        for (const { visibleInterface, interfaceSpecificationVersion } of version.interfaceDefinitions.nodes) {
            if (visibleInterface == undefined) {
                continue;
            }
            const specification = interfaceSpecificationVersion.interfaceSpecification;
            mapped.interfaces.push({
                id: visibleInterface.id,
                name: specification.name,
                template: specification.template.id,
                templatedFields: fieldsOf(specification, interfaceSpecificationVersion)
            });
            nodes.set(visibleInterface.id, {
                id: visibleInterface.id,
                kind: "interface",
                name: `${specification.name} (${interfaceSpecificationVersion.version})`,
                componentVersion: version.id,
                entities: [visibleInterface.id, interfaceSpecificationVersion.id, specification.id]
            });
            addRelations(visibleInterface);
        }
    }
    distinguishInterfaces(nodes);
    return { graph, nodes, components, relations };
}

/** Several versions of a component can have the same version of an interface */
function distinguishInterfaces(nodes: Map<string, NodeInfo>): void {
    const counts = new Map<string, number>();
    nodes.forEach(({ name }) => counts.set(name, (counts.get(name) ?? 0) + 1));
    const equal = [...nodes.values()].filter(({ kind, name }) => kind == "interface" && counts.get(name)! > 1);
    equal.forEach((node) => (node.name = `${node.name} of ${nodes.get(node.componentVersion)!.name}`));
}

/** The IMS projects of the component, and the ones of the project that also sync the component */
function syncTargetsOf(
    project: PropagationProjectFragment,
    { component }: PropagationComponentVersionFragment
): SyncTarget[] {
    const targets = [
        ...component.syncsTo.nodes,
        ...project.syncsTo.nodes.filter((target) => target.syncScope.nodes.some(({ id }) => id == component.id))
    ];
    return [...new Map(targets.map((target) => [target.id, target])).values()].map(({ id, name, ims }) => ({
        id,
        name,
        ims: ims?.name
    }));
}

/**
 * The issue as the start of a propagation: from everything in the graph that it affects, or from the given node if it
 * affects nothing there.
 */
export function mapSourceIssue(
    issue: PropagationSourceIssueFragment,
    data: PropagationData,
    selectedNode: string
): Omit<SourceIssue, "characteristics"> {
    const affected = new Set(
        issue.affects.nodes.flatMap((entity) =>
            "partOf" in entity && entity.partOf != undefined ? [entity.id, entity.partOf.id] : [entity.id]
        )
    );
    const nodes = [...data.nodes.values()].filter((node) => node.entities.some((entity) => affected.has(entity)));
    return {
        id: issue.id,
        componentIds: issue.trackables.nodes.map((trackable) => trackable.id),
        template: issue.template.id,
        type: issue.type.id,
        state: issue.state.id,
        title: issue.title,
        templatedFields: fieldsOf(issue),
        nodes: nodes.length > 0 ? nodes.map((node) => node.id) : [selectedNode]
    };
}

/** "Start -> end" in the way it is shown to the user */
export function relationName({ start, end }: RelationInfo, data: PropagationData): string {
    const name = (id: string) => data.nodes.get(id)?.name ?? "unknown";
    return `${name(start)} → ${name(end)}`;
}

/** One step of the propagation as a sentence */
export function explainReason(
    reason: PropagationReason,
    data: PropagationData,
    titleOf: (issue: string) => string
): string {
    const name = (id: string) => data.nodes.get(id)?.name ?? "unknown";
    const path = `from ${name(reason.from)} to ${name(reason.to)}`;
    if (reason.kind == "relation") {
        const template = data.relations.get(reason.relation)?.template ?? "unknown";
        return `Rule “${reason.rule}”: “${titleOf(reason.source)}” propagates ${path} over the relation “${template}”.`;
    }
    const dependency = reason.dependency != undefined ? ` because of the dependency “${reason.dependency}”` : "";
    return `Rule “${reason.rule}”: the issue reaches other parts of the component, ${path}${dependency}.`;
}
