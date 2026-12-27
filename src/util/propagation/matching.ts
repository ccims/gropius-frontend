/**
 * Finds issues that exist already for proposals, e.g. from before the page was reloaded.
 *
 * Only an issue with the same content and the same relation is taken for the proposal. Everything else that is close is
 * only shown, the user decides about it.
 */
import { type PlannedRelation, isProposalId } from "./creation";

export interface ExistingIssue {
    id: string;
    title: string;
    template: string;
    type: string;
    componentIds: string[];
    /** Ids of the entities it affects */
    affected: string[];
    /** The known relations, the source is the id of an issue */
    relations: PlannedRelation[];
}

export interface ProposalToMatch {
    /** Id of the proposal */
    id: string;
    componentId: string;
    title: string;
    template: string;
    type: string;
    /** The relations it will have */
    relations: PlannedRelation[];
    /** What it follows from, also if there will be no relation: ids of issues or of proposals */
    sources: string[];
}

export interface MatchingApi {
    /** The issues that are related to the issue, with this relation */
    loadRelatedIssues(issue: string): Promise<ExistingIssue[]>;
    /** Issues that have title, template, type and component of one of the proposals. May find more. */
    findIssuesLike(proposals: ProposalToMatch[]): Promise<ExistingIssue[]>;
}

/** By id of the proposal */
export interface Matches {
    /** The issue is the proposal */
    same: Record<string, ExistingIssue>;
    /** The issues can be the proposal, the closest ones first; never empty */
    possible: Record<string, ExistingIssue[]>;
}

/**
 * @param proposals the ones that have no issue yet
 * @param sourceIssue the issue that is propagated
 * @param issueIds the issues of the other proposals, by id of the proposal
 */
export async function findMatches(
    proposals: ProposalToMatch[],
    sourceIssue: string,
    issueIds: Record<string, string>,
    api: MatchingApi
): Promise<Matches> {
    const same: Record<string, ExistingIssue> = {};
    const issues = new Map<string, ExistingIssue>();
    const loaded = new Set<string>();
    const used = new Set([sourceIssue, ...Object.values(issueIds)]);
    const idOf = (source: string) => (isProposalId(source) ? (issueIds[source] ?? same[source]?.id) : source);
    const open = () => proposals.filter(({ id }) => !Object.hasOwn(same, id));

    const add = (found: ExistingIssue[]) => {
        for (const issue of found) {
            const known = issues.get(issue.id);
            const relations = [...(known?.relations ?? []), ...issue.relations];
            issues.set(issue.id, { ...issue, relations });
        }
    };
    // step by step, as a proposal can follow from another one
    for (;;) {
        const sources = new Set(open().flatMap((proposal) => proposal.sources.map(idOf)));
        const next = [...sources].filter((source) => source != undefined && !loaded.has(source)) as string[];
        if (next.length == 0) {
            break;
        }
        next.forEach((source) => loaded.add(source));
        add((await Promise.all(next.map((source) => api.loadRelatedIssues(source)))).flat());
        for (const proposal of open()) {
            const issue = [...issues.values()].find(
                (candidate) =>
                    !used.has(candidate.id) &&
                    candidate.componentIds.includes(proposal.componentId) &&
                    hasSameTitle(proposal, candidate) &&
                    hasSameKind(proposal, candidate) &&
                    proposal.relations.some((relation) => hasRelation(candidate, relation, idOf))
            );
            if (issue != undefined) {
                same[proposal.id] = issue;
                used.add(issue.id);
            }
        }
    }

    const titled = open().filter(({ title }) => title != "");
    if (titled.length > 0) {
        add(await api.findIssuesLike(titled));
    }
    const possible: Record<string, ExistingIssue[]> = {};
    for (const proposal of open()) {
        const sources = new Set(proposal.sources.map(idOf));
        const isRelated = ({ relations }: ExistingIssue) => relations.some(({ source }) => sources.has(source));
        const isClose = (issue: ExistingIssue) =>
            isRelated(issue)
                ? hasSameTitle(proposal, issue) || hasSameKind(proposal, issue)
                : hasSameTitle(proposal, issue) && hasSameKind(proposal, issue);
        const rank = (issue: ExistingIssue) => (hasSameTitle(proposal, issue) ? 0 : 2) + (isRelated(issue) ? 0 : 1);
        const candidates = [...issues.values()]
            .filter((issue) => !used.has(issue.id) && issue.componentIds.includes(proposal.componentId))
            .filter(isClose)
            .sort((a, b) => rank(a) - rank(b));
        if (candidates.length > 0) {
            possible[proposal.id] = candidates;
        }
    }
    // with the relations that were found later
    Object.entries(same).forEach(([id, issue]) => (same[id] = issues.get(issue.id)!));
    return { same, possible };
}

/** @param idOf the id of the existing issue for the source of a relation, if there is one */
export function hasRelation(
    issue: ExistingIssue,
    { source, type, direction }: PlannedRelation,
    idOf: (source: string) => string | undefined
): boolean {
    const id = idOf(source);
    return issue.relations.some(
        (relation) => relation.source == id && relation.type == type && relation.direction == direction
    );
}

function hasSameTitle(proposal: ProposalToMatch, issue: ExistingIssue): boolean {
    return proposal.title.trim() == issue.title.trim();
}

function hasSameKind(proposal: ProposalToMatch, issue: ExistingIssue): boolean {
    return proposal.template == issue.template && proposal.type == issue.type;
}
