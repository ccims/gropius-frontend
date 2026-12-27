import { graphql } from "@/gql";
import { queryNodeThrow, requestThrow } from "@/gql/client";
import type {
    PropagationIssueTemplateFragment,
    PropagationProjectFragment,
    PropagationRelatedIssueFragment,
    PropagationSourceIssueFragment
} from "@/gql/graphql";
import { mapLimited } from "@/util/mapLimited";
import { requestErrorMessage } from "@/util/requestError";
import type { PropagationConfig } from "./config";
import type { CreationApi, IssueDraft } from "./creation";
import type { ExistingIssue, MatchingApi, ProposalToMatch } from "./matching";

/** The clocks of the server and of the user can differ */
const CLOCK_TOLERANCE = 10 * 60 * 1000;

const getPropagationProjectQuery = graphql(`
    query getPropagationProject($project: ID!) {
        node(id: $project) {
            __typename
            ...PropagationProject
        }
    }
`);

const getPropagationSourceIssueQuery = graphql(`
    query getPropagationSourceIssue($issue: ID!) {
        node(id: $issue) {
            __typename
            ...PropagationSourceIssue
        }
    }
`);

const getPropagationRelatedIssuesQuery = graphql(`
    query getPropagationRelatedIssues($issue: ID!) {
        node(id: $issue) {
            __typename
            ... on Issue {
                outgoingRelations {
                    nodes {
                        type {
                            id
                        }
                        relatedIssue {
                            ...PropagationRelatedIssue
                        }
                    }
                }
                incomingRelations {
                    nodes {
                        type {
                            id
                        }
                        issue {
                            ...PropagationRelatedIssue
                        }
                    }
                }
            }
        }
    }
`);

const getPropagationIssueTemplatesQuery = graphql(`
    query getPropagationIssueTemplates($ids: [ID!]!) {
        issueTemplates(filter: { id: { in: $ids } }) {
            nodes {
                ...PropagationIssueTemplate
            }
        }
    }
`);

const getPropagationNamesQuery = graphql(`
    query getPropagationNames($ids: [ID!]!) {
        componentTemplates(filter: { id: { in: $ids } }) {
            nodes {
                id
                name
            }
        }
        interfaceSpecificationTemplates(filter: { id: { in: $ids } }) {
            nodes {
                id
                name
            }
        }
        relationTemplates(filter: { id: { in: $ids } }) {
            nodes {
                id
                name
            }
        }
        issueTemplates(
            filter: {
                or: [
                    { id: { in: $ids } }
                    { issueTypes: { any: { id: { in: $ids } } } }
                    { issueStates: { any: { id: { in: $ids } } } }
                    { relationTypes: { any: { id: { in: $ids } } } }
                ]
            }
        ) {
            nodes {
                ...PropagationIssueTemplate
            }
        }
    }
`);

const createPropagatedIssueMutation = graphql(`
    mutation createPropagatedIssue($input: CreateIssueInput!) {
        createIssue(input: $input) {
            issue {
                id
            }
        }
    }
`);

const addAffectedEntityToPropagatedIssueMutation = graphql(`
    mutation addAffectedEntityToPropagatedIssue($input: AddAffectedEntityToIssueInput!) {
        addAffectedEntityToIssue(input: $input) {
            __typename
        }
    }
`);

const createPropagatedIssueRelationMutation = graphql(`
    mutation createPropagatedIssueRelation($input: CreateIssueRelationInput!) {
        createIssueRelation(input: $input) {
            __typename
        }
    }
`);

const findPropagatedIssuesQuery = graphql(`
    query findPropagatedIssues($component: ID!, $filter: IssueFilterInput!) {
        currentUser {
            id
        }
        node(id: $component) {
            __typename
            ... on Component {
                issues(filter: $filter, orderBy: [{ field: CREATED_AT, direction: ASC }]) {
                    nodes {
                        id
                        createdBy {
                            id
                        }
                    }
                }
            }
        }
    }
`);

const findIssuesLikeProposalsQuery = graphql(`
    query findIssuesLikeProposals($components: [ID!]!, $titles: [String!]!, $templates: [ID!]!, $types: [ID!]!) {
        components(filter: { id: { in: $components } }) {
            nodes {
                id
                issues(
                    filter: {
                        title: { in: $titles }
                        template: { id: { in: $templates } }
                        type: { id: { in: $types } }
                    }
                ) {
                    nodes {
                        ...PropagationRelatedIssue
                    }
                }
            }
        }
    }
`);

const findKnownIssuesQuery = graphql(`
    query findKnownIssues($components: [ID!]!, $issues: [ID!]!) {
        components(filter: { id: { in: $components } }) {
            nodes {
                id
                issues(filter: { id: { in: $issues } }) {
                    nodes {
                        id
                    }
                }
            }
        }
    }
`);

const findKnownIssueQuery = graphql(`
    query findKnownIssue($issue: ID!) {
        node(id: $issue) {
            id
        }
    }
`);

const getPropagationConfigQuery = graphql(`
    query getPropagationConfig($project: ID!) {
        node(id: $project) {
            __typename
            ... on Project {
                propagationConfig
            }
        }
    }
`);

const updatePropagationConfigMutation = graphql(`
    mutation updatePropagationConfig($input: UpdateProjectInput!) {
        updateProject(input: $input) {
            project {
                id
                propagationConfig
            }
        }
    }
`);

export async function loadPropagationProject(project: string): Promise<PropagationProjectFragment> {
    return await queryNodeThrow(getPropagationProjectQuery, "Project", { project });
}

export async function loadSourceIssue(issue: string): Promise<PropagationSourceIssueFragment> {
    return await queryNodeThrow(getPropagationSourceIssueQuery, "Issue", { issue });
}

export async function loadIssueTemplates(ids: string[]): Promise<PropagationIssueTemplateFragment[]> {
    const res = await requestThrow(getPropagationIssueTemplatesQuery, { ids });
    return res.issueTemplates.nodes;
}

function mapExistingIssue(issue: PropagationRelatedIssueFragment): ExistingIssue {
    return {
        id: issue.id,
        title: issue.title,
        template: issue.template.id,
        type: issue.type.id,
        componentIds: issue.trackables.nodes.map(({ id }) => id),
        affected: issue.affects.nodes.map(({ id }) => id),
        relations: []
    };
}

/** The issues that are related to the issue, in any direction. None if the issue does not exist (any more). */
async function loadRelatedIssues(issue: string): Promise<ExistingIssue[]> {
    const { node } = await requestThrow(getPropagationRelatedIssuesQuery, { issue });
    if (node?.__typename != "Issue") {
        return [];
    }
    // the direction is seen from the related issue
    const map = (
        related: PropagationRelatedIssueFragment | null | undefined,
        type: string | undefined,
        direction: "incoming" | "outgoing"
    ): ExistingIssue[] =>
        related == undefined
            ? []
            : [{ ...mapExistingIssue(related), relations: [{ source: issue, type: type ?? null, direction }] }];
    return [
        ...node.incomingRelations.nodes.flatMap((relation) => map(relation.issue, relation.type?.id, "outgoing")),
        ...node.outgoingRelations.nodes.flatMap((relation) => map(relation.relatedIssue, relation.type?.id, "incoming"))
    ];
}

/** An issue that existed, and the components it was on */
export interface KnownIssue {
    id: string;
    componentIds: string[];
}

/**
 * Finds out which of the issues were deleted.
 *
 * The server does not say whether an issue does not exist or may not be read. But whoever can read a component can read
 * the issues on it, so an issue only counts as deleted if one of its components can still be read. The remaining
 * mistake: the issue was moved to other components that the user cannot read.
 *
 * @returns the ids of the deleted issues
 */
async function findDeletedIssues(issues: KnownIssue[]): Promise<string[]> {
    const res = await requestThrow(findKnownIssuesQuery, {
        components: [...new Set(issues.flatMap(({ componentIds }) => componentIds))],
        issues: issues.map(({ id }) => id)
    });
    const readable = new Set(res.components.nodes.map(({ id }) => id));
    const existing = new Set(res.components.nodes.flatMap((component) => component.issues.nodes.map(({ id }) => id)));
    const missing = issues.filter(
        ({ id, componentIds }) => !existing.has(id) && componentIds.some((component) => readable.has(component))
    );
    // it can also be on another component by now
    const nodes = await mapLimited(missing, ({ id }) => requestThrow(findKnownIssueQuery, { issue: id }));
    return missing.filter((_, index) => nodes[index].node == undefined).map(({ id }) => id);
}

export const matchingApi: MatchingApi = {
    loadRelatedIssues,
    async findIssuesLike(proposals: ProposalToMatch[]) {
        const all = (value: (proposal: ProposalToMatch) => string) => [...new Set(proposals.map(value))];
        const res = await requestThrow(findIssuesLikeProposalsQuery, {
            components: all(({ componentId }) => componentId),
            titles: all(({ title }) => title),
            templates: all(({ template }) => template),
            types: all(({ type }) => type)
        });
        const issues = res.components.nodes.flatMap((component) => component.issues.nodes);
        return [...new Map(issues.map((issue) => [issue.id, mapExistingIssue(issue)])).values()];
    }
};

/** Names of everything rules can refer to, by id */
export interface PropagationNames {
    names: Map<string, string>;
    issueTemplates: Map<string, PropagationIssueTemplateFragment>;
}

/** Ids that do not exist (any more) are missing in the result */
export async function loadPropagationNames(ids: string[]): Promise<PropagationNames> {
    const names = new Map<string, string>();
    if (ids.length == 0) {
        return { names, issueTemplates: new Map() };
    }
    const res = await requestThrow(getPropagationNamesQuery, { ids });
    const issueTemplates = res.issueTemplates.nodes;
    for (const { id, name } of [
        ...res.componentTemplates.nodes,
        ...res.interfaceSpecificationTemplates.nodes,
        ...res.relationTemplates.nodes,
        ...issueTemplates.flatMap((template) => [
            template,
            ...template.issueTypes.nodes,
            ...template.issueStates.nodes,
            ...template.relationTypes.nodes
        ])
    ]) {
        names.set(id, name);
    }
    return { names, issueTemplates: new Map(issueTemplates.map((template) => [template.id, template])) };
}

/** The stored rules, null if there are none. They can be invalid. */
export async function loadPropagationConfig(project: string): Promise<unknown> {
    return (await queryNodeThrow(getPropagationConfigQuery, "Project", { project })).propagationConfig ?? null;
}

/** @param config null removes the rules */
export async function savePropagationConfig(project: string, config: PropagationConfig | null): Promise<unknown> {
    const res = await requestThrow(updatePropagationConfigMutation, {
        input: { id: project, propagationConfig: config }
    });
    return res.updateProject.project.propagationConfig ?? null;
}

export const creationApi: CreationApi = {
    async createIssue({ componentId, title, body, template, type, state, templatedFields }: IssueDraft) {
        const res = await requestThrow(createPropagatedIssueMutation, {
            input: { title, body, template, type, state, templatedFields, trackables: [componentId] }
        });
        return res.createIssue.issue.id;
    },
    async findCreatedIssues({ componentId, title, template, type, state }: IssueDraft, since: Date) {
        const res = await requestThrow(findPropagatedIssuesQuery, {
            component: componentId,
            filter: {
                title: { eq: title },
                template: { id: { eq: template } },
                type: { id: { eq: type } },
                state: { id: { eq: state } },
                createdAt: { gte: new Date(since.getTime() - CLOCK_TOLERANCE).toISOString() }
            }
        });
        const issues = res.node?.__typename == "Component" ? res.node.issues.nodes : [];
        return issues.filter((issue) => issue.createdBy.id == res.currentUser?.id).map((issue) => issue.id);
    },
    async addAffectedEntity(issue, affectedEntity) {
        await requestThrow(addAffectedEntityToPropagatedIssueMutation, { input: { issue, affectedEntity } });
    },
    async createRelation(issue, relatedIssue, issueRelationType) {
        await requestThrow(createPropagatedIssueRelationMutation, {
            input: { issue, relatedIssue, issueRelationType }
        });
    },
    async hasRelation(from, to, type) {
        const related = await loadRelatedIssues(from);
        return related.some(
            ({ id, relations: [relation] }) =>
                id == to && relation.direction == "incoming" && relation.type == (type ?? null)
        );
    },
    describeError(error) {
        console.error(error);
        return requestErrorMessage(error);
    }
};

/** Everything the propagation of an issue needs */
export const propagationApi = {
    loadPropagationProject,
    loadSourceIssue,
    loadIssueTemplates,
    findDeletedIssues,
    loadPropagationNames,
    loadPropagationConfig,
    savePropagationConfig,
    matching: matchingApi,
    creation: creationApi
};

export type PropagationApi = typeof propagationApi;
