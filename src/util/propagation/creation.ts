/**
 * Creates proposed issues step by step: the issue, what it affects, and the relations to the issues it follows from.
 * Each step is recorded, so that it can be continued after a failure without creating anything twice.
 */
import type { JsonValue, RelationToSource } from "./config";
import type { ProposedIssue } from "./model";

export interface PlannedRelation {
    /** Id of an existing issue, or of the proposal it follows from */
    source: string;
    type: string | null;
    /** outgoing: from the new issue to the source */
    direction: RelationToSource["direction"];
}

/** What is to be created for a proposal, after it was edited */
export interface IssueDraft {
    /** Id of the proposal */
    id: string;
    componentId: string;
    template: string;
    type: string;
    state: string;
    title: string;
    body: string;
    templatedFields: { name: string; value: JsonValue }[];
    /** Component versions and interfaces */
    affected: string[];
    relations: PlannedRelation[];
}

export interface CreationRecord {
    /** When the issue was requested for the first time; set but no `issueId`: it is not known whether it exists */
    requestedAt?: Date;
    issueId?: string;
    /** Entities the issue affects for sure */
    affected: string[];
    /** Keys of the relations that exist for sure, see {@link relationKey} */
    relations: string[];
    /** Keys of the relations that were requested */
    requestedRelations: string[];
    /** What went wrong in the last run */
    errors: string[];
}

/** The API calls needed, all of them reject if they fail */
export interface CreationApi {
    /** @returns the id of the created issue */
    createIssue(draft: IssueDraft): Promise<string>;
    /** Ids of the issues the user created like this since the given time, the oldest one first */
    findCreatedIssues(draft: IssueDraft, since: Date): Promise<string[]>;
    /** Does nothing if the issue already affects the entity */
    addAffectedEntity(issue: string, entity: string): Promise<void>;
    createRelation(from: string, to: string, type: string | null): Promise<void>;
    hasRelation(from: string, to: string, type: string | null): Promise<boolean>;
    describeError(error: unknown): string;
}

/** By id of the proposal */
export type CreationRecords = Record<string, CreationRecord>;

export function newRecord(): CreationRecord {
    return { affected: [], relations: [], requestedRelations: [], errors: [] };
}

/** The relations of a proposal to the issues it follows from, each of them once */
export function plannedRelations(proposal: Pick<ProposedIssue, "reasons">): PlannedRelation[] {
    const relations = new Map<string, PlannedRelation>();
    for (const reason of proposal.reasons) {
        if (reason.kind == "relation" && reason.relationToSource != undefined) {
            const relation = { source: reason.source, ...reason.relationToSource };
            relations.set(relationKey(relation), relation);
        }
    }
    return [...relations.values()];
}

export function relationKey({ source, type, direction }: PlannedRelation): string {
    return JSON.stringify([source, type, direction]);
}

export interface OpenSteps {
    issue: boolean;
    affected: string[];
    /** Relations that can be created now */
    relations: PlannedRelation[];
    /** Relations to proposals that do not exist yet */
    waiting: PlannedRelation[];
}

/** What is still to be done for a draft */
export function openSteps(
    draft: Pick<IssueDraft, "id" | "affected" | "relations">,
    records: CreationRecords
): OpenSteps {
    const record = records[draft.id] ?? newRecord();
    const relations = draft.relations.filter((relation) => !record.relations.includes(relationKey(relation)));
    const hasSource = ({ source }: PlannedRelation) => sourceIssueId(source, records) != undefined;
    return {
        issue: record.issueId == undefined,
        affected: draft.affected.filter((entity) => !record.affected.includes(entity)),
        relations: relations.filter(hasSource),
        waiting: relations.filter((relation) => !hasSource(relation))
    };
}

/** Whether everything that can be done for the draft is done */
export function isFinished(
    draft: Pick<IssueDraft, "id" | "affected" | "relations">,
    records: CreationRecords
): boolean {
    const { issue, affected, relations } = openSteps(draft, records);
    return !issue && affected.length == 0 && relations.length == 0;
}

/** Ids of proposals are JSON lists, ids of issues are not */
export function isProposalId(id: string): boolean {
    return id.startsWith("[");
}

function sourceIssueId(source: string, records: CreationRecords): string | undefined {
    return isProposalId(source) ? records[source]?.issueId : source;
}

/**
 * Does the open steps of the drafts. A failed step does not stop the others.
 * Issues come first and relations last, as a relation needs the issues on both sides.
 *
 * @param drafts the proposals to create, and the ones already created that may wait for a relation to one of them
 * @param records what was done so far, updated after each step
 */
export async function createDrafts(drafts: IssueDraft[], records: CreationRecords, api: CreationApi): Promise<void> {
    for (const draft of drafts) {
        records[draft.id] ??= newRecord();
        records[draft.id].errors = [];
    }
    for (const draft of drafts) {
        const record = records[draft.id];
        try {
            record.issueId ??= await createOrFindIssue(draft, record, records, api);
        } catch (error) {
            record.errors.push(`The issue was not created: ${api.describeError(error)}`);
            continue;
        }
        for (const entity of openSteps(draft, records).affected) {
            try {
                await api.addAffectedEntity(record.issueId, entity);
                record.affected.push(entity);
            } catch (error) {
                record.errors.push(`An affected entity was not added: ${api.describeError(error)}`);
            }
        }
    }
    for (const draft of drafts) {
        const record = records[draft.id];
        if (record.issueId == undefined) {
            continue;
        }
        for (const relation of openSteps(draft, records).relations) {
            const key = relationKey(relation);
            const source = sourceIssueId(relation.source, records)!;
            const [from, to] = relation.direction == "outgoing" ? [record.issueId, source] : [source, record.issueId];
            try {
                // unlike adding an affected entity, this would create a second one
                const requested = record.requestedRelations.includes(key);
                if (!requested) {
                    record.requestedRelations.push(key);
                }
                if (!requested || !(await api.hasRelation(from, to, relation.type))) {
                    await api.createRelation(from, to, relation.type);
                }
                record.relations.push(key);
            } catch (error) {
                record.errors.push(`The relation was not created: ${api.describeError(error)}`);
            }
        }
    }
}

/** After a failed request the issue can exist nevertheless, e.g. if only the answer was lost: look before trying again */
async function createOrFindIssue(
    draft: IssueDraft,
    record: CreationRecord,
    records: CreationRecords,
    api: CreationApi
): Promise<string> {
    if (record.requestedAt != undefined) {
        const known = new Set(Object.values(records).map((other) => other.issueId));
        const found = (await api.findCreatedIssues(draft, record.requestedAt)).find((issue) => !known.has(issue));
        if (found != undefined) {
            return found;
        }
    } else {
        record.requestedAt = new Date();
    }
    return await api.createIssue(draft);
}

/** An existing issue that is related to an issue the proposal follows from */
export interface RelatedIssue {
    id: string;
    title: string;
    template: string;
    type: string;
    componentIds: string[];
    /** Ids of the entities it affects */
    affected: string[];
    /** Id of the source issue it is related to */
    relatedTo: string;
    /** The relation to the source issue */
    relation: Omit<PlannedRelation, "source">;
}

/**
 * Finds the existing issues that look like proposals which were created before, e.g. before the page was reloaded:
 * on the same component, related to an issue the proposal follows from, and with the same title, or type and template.
 *
 * @param issueIds the issues that exist for proposals, by id of the proposal
 * @returns the issue by id of the proposal
 */
export function findEarlierIssues(
    proposals: ProposedIssue[],
    related: RelatedIssue[],
    issueIds: Record<string, string>
): Record<string, RelatedIssue> {
    const result: Record<string, RelatedIssue> = {};
    const used = new Set(Object.values(issueIds));
    const comparisons = [
        (proposal: ProposedIssue, issue: RelatedIssue) => proposal.title == issue.title,
        (proposal: ProposedIssue, issue: RelatedIssue) =>
            proposal.type == issue.type && proposal.template == issue.template
    ];
    for (const isSame of comparisons) {
        for (const proposal of proposals) {
            if (Object.hasOwn(issueIds, proposal.id) || Object.hasOwn(result, proposal.id)) {
                continue;
            }
            const sources = proposal.reasons.flatMap((reason) =>
                reason.kind == "relation" ? [issueIds[reason.source] ?? reason.source] : []
            );
            const issue = related.find(
                (candidate) =>
                    !used.has(candidate.id) &&
                    candidate.componentIds.includes(proposal.componentId) &&
                    sources.includes(candidate.relatedTo) &&
                    isSame(proposal, candidate)
            );
            if (issue != undefined) {
                result[proposal.id] = issue;
                used.add(issue.id);
            }
        }
    }
    return result;
}
