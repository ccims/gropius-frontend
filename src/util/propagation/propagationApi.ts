import { graphql } from "@/gql";
import { queryNodeThrow, requestThrow } from "@/gql/client";
import type {
    PropagationIssueTemplateFragment,
    PropagationProjectFragment,
    PropagationRelatedIssueFragment,
    PropagationSourceIssueFragment
} from "@/gql/graphql";
import { syncErrorMessage } from "@/util/sync/syncApi";
import type { PropagationConfig } from "./config";
import type { CreationApi, IssueDraft, RelatedIssue } from "./creation";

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

/** The issues that are related to the issue, in any direction */
export async function loadRelatedIssues(issue: string): Promise<RelatedIssue[]> {
    const node = await queryNodeThrow(getPropagationRelatedIssuesQuery, "Issue", { issue });
    const map = (
        related: PropagationRelatedIssueFragment | null | undefined,
        type: string | null,
        direction: "incoming" | "outgoing"
    ): RelatedIssue[] =>
        related == undefined
            ? []
            : [
                  {
                      id: related.id,
                      title: related.title,
                      template: related.template.id,
                      type: related.type.id,
                      componentIds: related.trackables.nodes.map(({ id }) => id),
                      affected: related.affects.nodes.map(({ id }) => id),
                      relatedTo: issue,
                      relation: { type, direction }
                  }
              ];
    return [
        // the direction is seen from the related issue
        ...node.incomingRelations.nodes.flatMap((relation) =>
            map(relation.issue, relation.type?.id ?? null, "outgoing")
        ),
        ...node.outgoingRelations.nodes.flatMap((relation) =>
            map(relation.relatedIssue, relation.type?.id ?? null, "incoming")
        )
    ];
}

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
            (issue) => issue.id == to && issue.relation.direction == "incoming" && issue.relation.type == (type ?? null)
        );
    },
    describeError: syncErrorMessage
};
