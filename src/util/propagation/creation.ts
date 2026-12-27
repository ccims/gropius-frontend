/**
 * Creates proposed issues step by step: the issue, the relations to the issues it follows from, and what it affects.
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
    /** The requests to create the issue. Some, but no `issueId`: it is not known whether it exists */
    requests: { draft: IssueDraft; at: Date }[];
    issueId?: string;
    /** What the issue was created like, once it exists */
    createdAs?: IssueDraft;
    /** The issue exists because of an earlier request, and the draft was changed after that */
    changesLost: boolean;
    /** The issue was there before, only something was added to it here */
    existedBefore: boolean;
    /** Existing issues that are not this one, as the user said */
    rejected: string[];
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
    /**
     * Ids of the issues the user created like this since the given time, the oldest one first. Compares component,
     * title, template, type and state.
     */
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
    return {
        requests: [],
        changesLost: false,
        existedBefore: false,
        rejected: [],
        affected: [],
        relations: [],
        requestedRelations: [],
        errors: []
    };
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

/** Forgets the relations to the issue of a proposal, as they were deleted together with it */
export function forgetRelationsTo(proposal: string, record: CreationRecord): void {
    const isOther = (key: string) => JSON.parse(key)[0] != proposal;
    record.relations = record.relations.filter(isOther);
    record.requestedRelations = record.requestedRelations.filter(isOther);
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
 * A relation is created as soon as the issues on both sides exist, as an issue is recognised by it later.
 *
 * @param drafts the proposals to create, and the ones already created that may wait for a relation to one of them
 * @param records what was done so far, updated after each step
 */
export async function createDrafts(drafts: IssueDraft[], records: CreationRecords, api: CreationApi): Promise<void> {
    for (const { id } of drafts) {
        records[id] ??= newRecord();
        records[id].errors = [];
    }
    const createdDrafts: IssueDraft[] = [];
    const triedRelations = new Set<string>();
    for (const draft of drafts) {
        const record = records[draft.id];
        if (record.issueId == undefined) {
            try {
                await createIssue(draft, records, api);
            } catch (error) {
                record.errors.push(`The issue was not created: ${api.describeError(error)}`);
                continue;
            }
        } else {
            record.createdAs = draft;
        }
        // after a lost answer this can be an earlier version of the draft
        const created = record.createdAs!;
        createdDrafts.push(created);
        // others can have waited for this one
        for (const other of createdDrafts) {
            await createRelations(other, records, api, triedRelations);
        }
        for (const entity of openSteps(created, records).affected) {
            try {
                await api.addAffectedEntity(record.issueId!, entity);
                record.affected.push(entity);
            } catch (error) {
                record.errors.push(`An affected entity was not added: ${api.describeError(error)}`);
            }
        }
    }
}

/** @param tried relations that were tried already, updated */
async function createRelations(draft: IssueDraft, records: CreationRecords, api: CreationApi, tried: Set<string>) {
    const record = records[draft.id];
    for (const relation of openSteps(draft, records).relations) {
        const key = relationKey(relation);
        const triedKey = JSON.stringify([draft.id, key]);
        if (tried.has(triedKey)) {
            continue;
        }
        tried.add(triedKey);
        const source = sourceIssueId(relation.source, records)!;
        const [from, to] = relation.direction == "outgoing" ? [record.issueId!, source] : [source, record.issueId!];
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

/**
 * After a failed request the issue can exist nevertheless, e.g. if only the answer was lost
 *
 * @param others ids of issues that are not this one
 */
export async function findRequestedIssue(
    { requests }: CreationRecord,
    others: Set<string | undefined>,
    api: CreationApi
): Promise<{ issue: string; sent: IssueDraft } | undefined> {
    for (const { draft, at } of requests) {
        const issue = (await api.findCreatedIssues(draft, at)).find((id) => !others.has(id));
        if (issue != undefined) {
            return { issue, sent: draft };
        }
    }
    return undefined;
}

/**
 * Looks for the issue of an earlier request before trying again.
 * It has the content that was sent then, the draft can be another one by now.
 */
async function createIssue(draft: IssueDraft, records: CreationRecords, api: CreationApi): Promise<void> {
    const record = records[draft.id];
    const others = new Set([...Object.values(records).map(({ issueId }) => issueId), ...record.rejected]);
    const found = await findRequestedIssue(record, others, api);
    if (found != undefined) {
        const { issue, sent } = found;
        record.issueId = issue;
        // only the issue itself was created then, the rest is still to be done as the user wants it now
        record.createdAs = { ...sent, affected: draft.affected, relations: relationsWith(sent, draft) };
        record.changesLost = contentOf(sent) != contentOf(draft);
        return;
    }
    record.requests.push({ draft, at: new Date() });
    record.issueId = await api.createIssue(draft);
    record.createdAs = draft;
}

/** The relations of the draft for an issue that was created with another draft, and maybe with another template */
function relationsWith(sent: IssueDraft, draft: IssueDraft): PlannedRelation[] {
    if (sent.template == draft.template) {
        return draft.relations;
    }
    return draft.relations.map((relation) => {
        const { source, direction } = relation;
        // the type of an outgoing relation belongs to the template of the issue
        return direction == "incoming"
            ? relation
            : (sent.relations.find((other) => other.source == source && other.direction == direction) ?? {
                  ...relation,
                  type: null
              });
    });
}

/** What {@link CreationApi.createIssue} sends */
function contentOf({ title, body, template, type, state, templatedFields }: IssueDraft): string {
    return JSON.stringify([title, body, template, type, state, templatedFields]);
}
