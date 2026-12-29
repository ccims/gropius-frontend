/**
 * Finds issues that exist already for proposals, e.g. from before the page was reloaded.
 *
 * Only an issue with the same content and the same relation is taken for the proposal. Everything else that is close is
 * only shown, the user decides about it.
 */
import { mapLimited } from "@/util/mapLimited";
import type { IssueSchema } from "./config";
import { type PlannedRelation, isProposalId } from "./creation";
import type { IssueContent } from "./model";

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
    /** Whether the issue looks like one of another schema. Then the relation alone does not make it a match. */
    isOfOtherSchema?: (issue: ExistingIssue) => boolean;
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
 * @param chosen the issues the user chose for some of the proposals, returned as `same` with their relations of now
 */
export async function findMatches(
    proposals: ProposalToMatch[],
    sourceIssue: string,
    issueIds: Record<string, string>,
    api: MatchingApi,
    chosen: Record<string, ExistingIssue> = {}
): Promise<Matches> {
    const same = { ...chosen };
    // the relations can be others than at the time of the choice, and are loaded in any case
    const issues = new Map<string, ExistingIssue>(
        Object.values(chosen).map((issue) => [issue.id, { ...issue, relations: [] }])
    );
    const loaded = new Set<string>();
    const used = new Set([sourceIssue, ...Object.values(issueIds), ...issues.keys()]);
    const idOf = (source: string) => (isProposalId(source) ? (issueIds[source] ?? same[source]?.id) : source);
    const open = () => proposals.filter(({ id }) => !Object.hasOwn(same, id));

    const add = (found: ExistingIssue[]) => {
        for (const issue of found) {
            const known = issues.get(issue.id);
            const relations = [...(known?.relations ?? []), ...issue.relations];
            issues.set(issue.id, { ...issue, relations });
        }
    };
    /** @returns whether there was something that was not loaded before */
    const loadRelated = async (sources: string[]) => {
        const ids = new Set(sources.map(idOf).filter((source) => source != undefined && !loaded.has(source)));
        ids.forEach((source) => loaded.add(source!));
        add((await mapLimited([...ids] as string[], (source) => api.loadRelatedIssues(source))).flat());
        return ids.size > 0;
    };
    // step by step, as a proposal can follow from another one
    while (await loadRelated(open().flatMap(({ sources }) => sources))) {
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
        const isSimilar = (issue: ExistingIssue) => hasSameTitle(proposal, issue) || hasSameKind(proposal, issue);
        const isClose = (issue: ExistingIssue) =>
            isRelated(issue)
                ? isSimilar(issue) || (hasPlannedRelation(proposal, issue, idOf) && !proposal.isOfOtherSchema?.(issue))
                : hasSameTitle(proposal, issue) && hasSameKind(proposal, issue);
        const rank = (issue: ExistingIssue) =>
            isSimilar(issue) ? (hasSameTitle(proposal, issue) ? 0 : 2) + (isRelated(issue) ? 0 : 1) : 4;
        const candidates = [...issues.values()]
            .filter((issue) => !used.has(issue.id) && issue.componentIds.includes(proposal.componentId))
            .filter(isClose)
            .sort((a, b) => rank(a) - rank(b));
        if (candidates.length > 0) {
            possible[proposal.id] = candidates;
        }
    }
    // one relation is enough to recognise an issue, but all of them are needed to know what is missing
    const matched = proposals.filter(({ id }) => Object.hasOwn(same, id));
    await loadRelated(
        matched.flatMap(({ sources, relations }) => [...sources, ...relations.map(({ source }) => source)])
    );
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

/** The issue can be the proposal after title and template were changed, e.g. before the page was reloaded */
function hasPlannedRelation(
    proposal: ProposalToMatch,
    issue: ExistingIssue,
    idOf: (source: string) => string | undefined
): boolean {
    return proposal.relations.some(
        (relation) =>
            hasRelation(issue, relation, idOf) ||
            // it was created without the type if the other template does not have it
            (relation.direction == "outgoing" &&
                issue.template != proposal.template &&
                hasRelation(issue, { ...relation, type: null }, idOf))
    );
}

/**
 * Whether the issue has the template, the type and the title that a schema leads to, but none of the own schemas does
 *
 * @param own the keys of the schemas that lead to the proposal
 * @param sources what the proposal follows from
 */
export function fitsOtherSchema(
    issue: ExistingIssue,
    schemas: Record<string, IssueSchema>,
    own: Set<string>,
    sources: Pick<IssueContent, "template" | "type" | "title">[]
): boolean {
    const fits = (schema: IssueSchema) =>
        sources.some((source) => {
            // null: entered by the user, so it can be any
            const title = schema.title === true ? source.title : schema.title;
            return (
                issue.template == (schema.template === true ? source.template : schema.template) &&
                issue.type == (schema.type === true ? source.type : schema.type) &&
                (title == null || issue.title.trim() == title.trim())
            );
        });
    const fitting = Object.keys(schemas).filter((key) => fits(schemas[key]));
    return fitting.length > 0 && !fitting.some((key) => own.has(key));
}

function hasSameTitle(proposal: ProposalToMatch, issue: ExistingIssue): boolean {
    return proposal.title.trim() == issue.title.trim();
}

function hasSameKind(proposal: ProposalToMatch, issue: ExistingIssue): boolean {
    return proposal.template == issue.template && proposal.type == issue.type;
}
