/** Turns proposals, together with what the user changed, into drafts that can be created. */
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import { generateDefaultData } from "@/components/input/schema/generateDefaultData";
import { cloneJson } from "@/util/sync/syncMapping";
import type { JsonValue } from "./config";
import {
    type CreationRecord,
    type IssueDraft,
    type PlannedRelation,
    isProposalId,
    newRecord,
    plannedRelations,
    relationKey
} from "./creation";
import { type ExistingIssue, hasRelation } from "./matching";
import type { ProposedIssue } from "./model";

/** What the user can change before the issue is created */
export interface DraftFields {
    title: string;
    body: string;
    template: string;
    type: string;
    state: string;
    templatedFields: { name: string; value: JsonValue }[];
    /** Component versions and interfaces the issue does not affect, although it was propagated there */
    notAffected: string[];
}

export type IssueTemplates = ReadonlyMap<string, PropagationIssueTemplateFragment>;

/** It can be seen in the trackers of the component, so it does not tell anything about the other component */
export const DEFAULT_BODY = "This issue follows from an issue of another component.";

/** The values for the fields of the template, a default value for the fields that are not given */
export function templatedFieldsFor(
    template: PropagationIssueTemplateFragment | undefined,
    values: Record<string, JsonValue>
): { name: string; value: JsonValue }[] {
    return (template?.templateFieldSpecifications ?? []).map(({ name, value: schema }) => ({
        name,
        value: Object.hasOwn(values, name)
            ? cloneJson(values[name])
            : (generateDefaultData(schema, schema) as JsonValue)
    }));
}

export function initialFields(proposal: ProposedIssue, templates: IssueTemplates): DraftFields {
    return {
        title: proposal.title ?? "",
        body: DEFAULT_BODY,
        template: proposal.template,
        type: proposal.type,
        state: proposal.state,
        templatedFields: templatedFieldsFor(templates.get(proposal.template), proposal.templatedFields),
        notAffected: []
    };
}

/** Another template: type and state have to be chosen again, fields with the same name keep their value */
export function withTemplate(
    fields: DraftFields,
    id: string,
    template: PropagationIssueTemplateFragment | undefined
): DraftFields {
    const values = Object.fromEntries(fields.templatedFields.map(({ name, value }) => [name, value]));
    return { ...fields, template: id, type: "", state: "", templatedFields: templatedFieldsFor(template, values) };
}

/** What has to be entered before the issue can be created */
export function missingInput(fields: DraftFields, templates: IssueTemplates): string[] {
    const template = templates.get(fields.template);
    if (template == undefined) {
        return ["template"];
    }
    const missing: string[] = [];
    if (fields.title.trim() == "") {
        missing.push("title");
    }
    if (!template.issueTypes.nodes.some(({ id }) => id == fields.type)) {
        missing.push("type");
    }
    if (!template.issueStates.nodes.some(({ id }) => id == fields.state)) {
        missing.push("state");
    }
    for (const { name, value: schema } of template.templateFieldSpecifications) {
        const value = fields.templatedFields.find((field) => field.name == name)?.value;
        if (value == undefined && !schema?.nullable) {
            missing.push(name);
        }
    }
    return missing;
}

export interface DraftContext {
    /** Whether the user may let the issue affect something */
    canAffect: boolean;
    /** Whether the user may add relations to an existing issue */
    canRelateFrom: (issue: string) => boolean;
    /** The template of an existing issue or of a proposal */
    templateOf: (issue: string) => string | undefined;
    templates: IssueTemplates;
}

/**
 * @returns the draft, what will be left out as sentences for the user, and all relations the issue should have, also
 * those the user may not create
 */
export function createDraft(
    proposal: ProposedIssue,
    fields: DraftFields,
    { canAffect, canRelateFrom, templateOf, templates }: DraftContext
): { draft: IssueDraft; notes: string[]; expectedRelations: PlannedRelation[] } {
    const notes = new Set<string>();
    const affected = canAffect ? proposal.nodes.filter((node) => !fields.notAffected.includes(node)) : [];
    if (!canAffect) {
        notes.add("You may not add what the issue affects.");
    }
    const relations = new Map<string, PlannedRelation>();
    const expectedRelations = new Map<string, PlannedRelation>();
    for (const relation of plannedRelations(proposal)) {
        const { source, direction } = relation;
        // the type has to be one of the template of the issue where the relation starts
        const template = templates.get((direction == "outgoing" ? fields.template : templateOf(source)) ?? "");
        const hasType = template?.relationTypes.nodes.some(({ id }) => id == relation.type) ?? false;
        const usable = { source, direction, type: hasType ? relation.type : null };
        expectedRelations.set(relationKey(usable), usable);
        if (direction == "incoming" && !isProposalId(source) && !canRelateFrom(source)) {
            notes.add("You may not add a relation to the original issue.");
            continue;
        }
        if (relation.type != null && !hasType) {
            notes.add("The relation is created without a type, as the template does not have the one from the rule.");
        }
        relations.set(relationKey(usable), usable);
    }
    return {
        draft: {
            id: proposal.id,
            componentId: proposal.componentId,
            template: fields.template,
            type: fields.type,
            state: fields.state,
            title: fields.title.trim(),
            body: fields.body,
            templatedFields: fields.templatedFields,
            affected,
            relations: [...relations.values()]
        },
        notes: [...notes],
        expectedRelations: [...expectedRelations.values()]
    };
}

/** The draft with everything the issue was created with, e.g. before relations were switched off */
export function mergeDrafts(draft: IssueDraft, created: IssueDraft): IssueDraft {
    const relations = [...created.relations, ...draft.relations].map(
        (relation) => [relationKey(relation), relation] as const
    );
    return {
        ...draft,
        affected: [...new Set([...created.affected, ...draft.affected])],
        relations: [...new Map(relations).values()]
    };
}

/**
 * The record for an issue that exists already: what it has does not have to be created again
 *
 * @param issueIdOf the id of the issue that exists for an issue or a proposal
 */
export function recordOfExistingIssue(
    issue: ExistingIssue,
    draft: IssueDraft,
    issueIdOf: (source: string) => string | undefined
): CreationRecord {
    return {
        ...newRecord(),
        issueId: issue.id,
        createdAs: draft,
        existedBefore: true,
        affected: draft.affected.filter((entity) => issue.affected.includes(entity)),
        relations: draft.relations.filter((relation) => hasRelation(issue, relation, issueIdOf)).map(relationKey),
        // others can exist too, so look before creating them
        requestedRelations: draft.relations.map(relationKey)
    };
}
