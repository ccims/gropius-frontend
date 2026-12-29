import type { ContextMenuData } from "@/components/GraphEditor.vue";
import type { PropagationIssueTemplateFragment, PropagationSourceIssueFragment } from "@/gql/graphql";
import {
    type JsonValue,
    type PropagationConfig,
    askedCharacteristicsOf,
    referencedIds
} from "@/util/propagation/config";
import {
    type CreationRecord,
    type CreationRecords,
    type IssueDraft,
    createDrafts,
    findRequestedIssue,
    forgetRelationsTo,
    isFinished,
    newRecord
} from "@/util/propagation/creation";
import {
    type DraftFields,
    createDraft,
    initialFields,
    mergeDrafts,
    missingInput,
    recordOfExistingIssue
} from "@/util/propagation/drafts";
import { propagateIssues } from "@/util/propagation/engine";
import { equalsJson } from "@/util/propagation/filters";
import {
    type ComponentInfo,
    type PropagationData,
    type RelationInfo,
    mapProject,
    mapSourceIssue
} from "@/util/propagation/graphMapping";
import {
    type ExistingIssue,
    type Matches,
    type MatchingApi,
    type ProposalToMatch,
    findMatches,
    fitsOtherSchema
} from "@/util/propagation/matching";
import type { PropagationResult, ProposedIssue, SourceIssue } from "@/util/propagation/model";
import { dependentsPreset } from "@/util/propagation/presets";
import { type KnownIssue, type PropagationApi, propagationApi } from "@/util/propagation/propagationApi";
import { parsePropagationConfig } from "@/util/propagation/validate";
import { onLogout } from "@/util/onLogout";
import { requestErrorMessage } from "@/util/requestError";
import { withUnloadWarning } from "@/util/unloadWarning";
import { pushErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import type { Graph, Highlight } from "@gropius/graph-editor";
import { type Ref, computed, onScopeDispose, reactive, ref, shallowReactive, shallowRef, watch } from "vue";

/**
 * - `open`: can be created
 * - `undecided`: there are issues that can be the proposed one, the user has to decide
 * - `partial`: the issue exists, but something of it is missing
 * - `created`: created here
 * - `existing`: was there before
 */
export type ProposalStatus = "open" | "undecided" | "partial" | "created" | "existing";

/** A proposal with everything that is shown about it */
export interface ProposalView {
    id: string;
    /** The one of the issue if it exists already */
    title: string;
    proposal: ProposedIssue;
    fields: DraftFields;
    draft: IssueDraft;
    edited: boolean;
    /** What has to be entered before it can be created */
    missing: string[];
    /** What will be left out */
    notes: string[];
    component: ComponentInfo;
    status: ProposalStatus;
    issueId?: string;
    /** For `undecided`: the issues that can be the proposed one */
    matches: ExistingIssue[];
    /** Whether the user chose or created the issue here; others are only changed if the user asks for exactly that */
    ownIssue: boolean;
    /** Whether the user can still decide between an existing issue and a new one */
    canPropose: boolean;
    /** Whether the user decided to propose a new one although there are other issues */
    rejectedMatches: boolean;
    /** The issue was created by an earlier attempt, without the changes made after it */
    changesLost: boolean;
    errors: string[];
}

export interface RelationView extends RelationInfo {
    enabled: boolean;
}

/** What the user did with a proposal. What is not there was not done yet. */
interface ProposalState {
    /** The changes of the user */
    fields?: DraftFields;
    /** The decision about issues that exist already: one of them, or a new one instead of these */
    choice?: { use: ExistingIssue } | { rejected: string[] };
    /** Once the user started to create it, or to complete an existing issue. Without an `issueId` that failed. */
    record?: CreationRecord;
}

/** The propagation of one issue in one project */
interface SourceState {
    project: string;
    issue: string;
    /** The component version or interface where the issue was selected */
    node: string;
    characteristics: string[];
    disabledRelations: Set<string>;
    /** By id of the proposal. A proposal can disappear and come back when a relation is switched. */
    proposals: Record<string, ProposalState>;
    /** Existing issues for the proposals without a choice and without an issue */
    matches: Matches;
    matchingFailed: boolean;
    creating: boolean;
    /** Counts the reasons to look up the existing issues again, e.g. that everything was loaded */
    loads: number;
}

function newSourceState(project: string, issue: string, node: string): SourceState {
    return {
        project,
        issue,
        node,
        characteristics: [],
        disabledRelations: new Set(),
        proposals: {},
        matches: { same: {}, possible: {} },
        matchingFailed: false,
        creating: false,
        loads: 0
    };
}

/**
 * Takes over the views that are still the same, as each other one is rendered again. With hundreds of proposals that
 * takes longer than the requests that create them.
 */
function keepUnchanged(old: ProposalView[], current: ProposalView[]): ProposalView[] {
    const known = new Map(old.map((view) => [view.id, view]));
    const views = current.map((view) => {
        const before = known.get(view.id);
        return before != undefined && equalsJson(before as unknown as JsonValue, view as unknown as JsonValue)
            ? before
            : view;
    });
    return views.length == old.length && views.every((view, index) => view === old[index]) ? old : views;
}

/**
 * By project and issue. Not a part of the page: a creation goes on when the user leaves it, and what was created is
 * known when the user comes back, so nothing is created twice.
 */
const states = shallowReactive(new Map<string, SourceState>());
onLogout(() => states.clear());

/** Also in another project: the issue can lead to the same components there, so everything would be created twice */
function isCreating(current: SourceState): boolean {
    return current.creating || [...states.values()].some(({ issue, creating }) => creating && issue == current.issue);
}

/** Called after something was created for an issue in a project, as the page may be another one than at the start */
const creationListeners = new Set<(project: string, issue: string) => void>();

/**
 * The propagation of an issue through the architecture graph of a project: what is propagated, what it leads to, and
 * the creation of the proposed issues.
 *
 * @param project the id of the project
 * @param graph the graph as it is shown without a propagation
 * @param onCreated called after issues of the project, or parts of them, were created
 */
export function usePropagation(
    project: Ref<string>,
    graph: Ref<Graph | null>,
    { onCreated, api = propagationApi }: { onCreated?: () => void; api?: PropagationApi } = {}
) {
    const active = ref(false);
    const loading = ref(false);
    const loadError = ref<string>();

    const data = shallowRef<PropagationData>();
    const isConfigured = ref(false);
    /** undefined if there are no rules, or if they are not valid */
    const config = shallowRef<PropagationConfig>();
    const names = shallowRef(new Map<string, string>());
    const issueTemplates = shallowRef(new Map<string, PropagationIssueTemplateFragment>());

    /** The one of the issue that is shown */
    const state = shallowRef<SourceState>();
    const sourceIssue = shallowRef<PropagationSourceIssueFragment>();

    const availableCharacteristics = computed(() =>
        config.value != undefined ? askedCharacteristicsOf(config.value) : []
    );
    const characteristics = computed({
        get: () => {
            const available = new Set(availableCharacteristics.value);
            return (state.value?.characteristics ?? []).filter((characteristic) => available.has(characteristic));
        },
        set: (chosen) => {
            if (state.value != undefined) {
                state.value.characteristics = chosen;
            }
        }
    });

    const source = computed<SourceIssue | undefined>(() => {
        if (sourceIssue.value == undefined || data.value == undefined || state.value == undefined) {
            return undefined;
        }
        return {
            ...mapSourceIssue(sourceIssue.value, data.value, state.value.node),
            characteristics: characteristics.value
        };
    });

    const result = computed<PropagationResult | undefined>(() => {
        if (source.value == undefined || config.value == undefined) {
            return undefined;
        }
        const { disabledRelations } = state.value!;
        return propagateIssues({ graph: data.value!.graph, issues: [source.value], disabledRelations }, config.value);
    });

    /** The proposals with the changes of the user */
    const drafts = computed(() =>
        (result.value?.proposals ?? []).map((proposal) => {
            const { fields: changed, choice, record } = state.value!.proposals[proposal.id] ?? {};
            const fields = changed ?? initialFields(proposal, issueTemplates.value);
            // an issue that exists stays as it is
            const existing = record?.createdAs ?? (choice != undefined && "use" in choice ? choice.use : undefined);
            if (existing != undefined) {
                const { title, template, type } = existing;
                // of an issue that was not created here, the state is not known
                const state = record?.createdAs?.state ?? fields.state;
                return { proposal, fields: { ...fields, title, template, type, state } };
            }
            return { proposal, fields };
        })
    );

    const templates = computed(
        () => new Map(drafts.value.map(({ proposal, fields }) => [proposal.id, fields.template]))
    );

    const views = computed(() =>
        drafts.value.map(({ proposal, fields }) => {
            const { id, componentId } = proposal;
            const component = data.value!.components.get(componentId)!;
            const { draft, notes, expectedRelations } = createDraft(proposal, fields, {
                canAffect: component.canAffect,
                canRelateFrom: () => sourceIssue.value?.manageIssues ?? false,
                templateOf,
                templates: issueTemplates.value
            });
            const created = state.value!.proposals[id]?.record?.createdAs;
            return {
                proposal,
                fields,
                component,
                notes,
                draft: created != undefined ? mergeDrafts(draft, created) : draft,
                expectedRelations
            };
        })
    );

    function templateOf(issue: string): string | undefined {
        return issue == source.value?.id ? source.value.template : templates.value.get(issue);
    }

    /** The issue that existed before for a proposal, as long as nothing was done with it here */
    function existingIssueOf({ proposals, matches }: SourceState, id: string): ExistingIssue | undefined {
        const { choice, record } = proposals[id] ?? {};
        if (record?.issueId != undefined) {
            return undefined;
        }
        if (choice != undefined) {
            if (!("use" in choice)) {
                return undefined;
            }
            // with the relations to issues that were not known at the time of the choice
            return matches.same[id]?.id == choice.use.id ? matches.same[id] : choice.use;
        }
        return matches.same[id];
    }

    /** The templates of what the user did, which can be others than the ones of the rules */
    function templatesOf({ proposals }: SourceState): string[] {
        return Object.values(proposals).flatMap(({ fields, choice, record }) =>
            [
                fields?.template,
                choice != undefined && "use" in choice ? choice.use.template : undefined,
                record?.createdAs?.template
            ].filter((id) => id != undefined && id != "")
        ) as string[];
    }

    /** What exists of all proposals */
    function recordsOf(current: SourceState): CreationRecords {
        const records: CreationRecords = {};
        for (const id of new Set([...Object.keys(current.proposals), ...Object.keys(current.matches.same)])) {
            const existing = existingIssueOf(current, id);
            const record = current.proposals[id]?.record;
            if (existing != undefined) {
                records[id] = { ...newRecord(), issueId: existing.id };
            } else if (record != undefined) {
                records[id] = record;
            }
        }
        return records;
    }

    // while issues are created they change with every step, but only one of them at a time
    const proposals = computed<ProposalView[]>((old) =>
        keepUnchanged(old ?? [], state.value != undefined ? proposalsOf(state.value, views.value) : [])
    );

    function proposalsOf(current: SourceState, shown: typeof views.value): ProposalView[] {
        const records = recordsOf(current);
        const issueIdOf = (id: string) => (id == current.issue ? id : records[id]?.issueId);
        return shown.map(({ proposal, fields, draft, notes, component }) => {
            const { id } = proposal;
            const { choice, record, fields: changed } = current.proposals[id] ?? {};
            const existing = existingIssueOf(current, id);
            const view = {
                id,
                title: existing?.title ?? fields.title,
                proposal,
                fields,
                draft,
                edited: changed != undefined,
                missing: missingInput(fields, issueTemplates.value),
                notes,
                component,
                issueId: records[id]?.issueId,
                matches: [],
                ownIssue: record?.issueId != undefined || choice != undefined,
                canPropose: record?.issueId == undefined,
                rejectedMatches: record?.issueId == undefined && choice != undefined && "rejected" in choice,
                changesLost: record?.changesLost ?? false,
                // that it was not created does not matter any more once there is another issue
                // a copy, as the record goes on changing
                errors: existing == undefined ? [...(record?.errors ?? [])] : []
            };
            if (record?.issueId != undefined) {
                const complete = record.existedBefore ? "existing" : "created";
                return { ...view, status: isFinished(draft, records) ? complete : "partial" };
            }
            if (existing != undefined) {
                const known = { ...records, [id]: recordOfExistingIssue(existing, draft, issueIdOf) };
                const canComplete = component.canCreate && !isFinished(draft, known);
                return { ...view, status: canComplete ? "partial" : "existing" };
            }
            const matches = current.matches.possible[id] ?? [];
            return choice == undefined && matches.length > 0
                ? { ...view, status: "undecided", matches }
                : { ...view, status: "open" };
        });
    }

    /** Proposals "create all" creates or completes */
    const creatable = computed(() =>
        proposals.value.filter(
            ({ status, missing, component, ownIssue }) =>
                component.canCreate && ((status == "open" && missing.length == 0) || (status == "partial" && ownIssue))
        )
    );

    /** The relations over which issues propagate, and the ones that are switched off */
    const relations = computed<RelationView[]>(() => {
        const used = result.value?.relations ?? [];
        const disabled = state.value?.disabledRelations ?? new Set();
        // in the order of the project, so that a relation does not move when it is switched
        const ids = new Set([...used, ...disabled]);
        return [...(data.value?.relations.values() ?? [])]
            .filter(({ id }) => ids.has(id))
            .map((relation) => ({ ...relation, enabled: !disabled.has(relation.id) }));
    });

    const nodeHighlights = computed(() => {
        const highlights = new Map<string, Highlight>();
        result.value?.nodes.forEach((node) => highlights.set(node, "reached"));
        const sourceNodes = Object.values(result.value?.sourceNodes ?? {}).flat();
        [...sourceNodes, ...(source.value?.nodes ?? [])].forEach((node) => highlights.set(node, "source"));
        return highlights;
    });

    /** The graph, with the propagation highlighted while there is one */
    const highlightedGraph = computed<Graph | null>(() => {
        if (graph.value == null || !active.value) {
            return graph.value;
        }
        const nodes = nodeHighlights.value;
        const relationHighlights = new Map<string, Highlight>(
            relations.value.map(({ id, enabled }) => [id, enabled ? "reached" : "inactive"])
        );
        return {
            ...graph.value,
            components: graph.value.components.map((component) => ({
                ...component,
                highlight: nodes.get(component.id),
                interfaces: component.interfaces.map((inter) => ({ ...inter, highlight: nodes.get(inter.id) }))
            })),
            relations: graph.value.relations.map((relation) => {
                const highlight = relationHighlights.get(relation.id);
                return {
                    ...relation,
                    highlight,
                    contextMenu: {
                        ...(relation.contextMenu as ContextMenuData),
                        propagates: highlight == undefined ? undefined : highlight == "reached"
                    }
                };
            })
        };
    });

    const highlightedNodes = computed(() => [...nodeHighlights.value.keys()]);

    /** Ids of everything that is shown in the graph, some components can be hidden there */
    const shownNodes = computed(
        () =>
            new Set(
                graph.value?.components.flatMap((component) => [
                    component.id,
                    ...component.interfaces.map((inter) => inter.id)
                ])
            )
    );

    async function show(issue: string, node: string): Promise<void> {
        if (state.value?.issue != issue) {
            sourceIssue.value = undefined;
        }
        const key = JSON.stringify([project.value, issue]);
        if (!states.has(key)) {
            states.set(key, reactive(newSourceState(project.value, issue, node)));
        }
        state.value = states.get(key)!;
        state.value.node = node;
        active.value = true;
        await load();
    }

    function close(): void {
        active.value = false;
    }

    watch(project, () => {
        latestLoad++;
        loading.value = false;
        state.value = undefined;
        sourceIssue.value = undefined;
        active.value = false;
        data.value = undefined;
        isConfigured.value = false;
        config.value = undefined;
    });

    let latestLoad = 0;
    /** Settled when the latest load is finished */
    let currentLoad = Promise.resolve();

    /** Loads everything anew, but keeps what the user did */
    async function load(): Promise<void> {
        if (state.value != undefined && active.value) {
            currentLoad = loadState(state.value);
            await currentLoad;
        }
    }

    async function settleLoading(): Promise<void> {
        let settled;
        do {
            settled = currentLoad;
            await settled;
        } while (settled != currentLoad);
    }

    async function loadState(current: SourceState): Promise<void> {
        const id = ++latestLoad;
        const isCurrent = () => id == latestLoad;
        loading.value = true;
        loadError.value = undefined;
        try {
            const [loadedProject, issue, deleted] = await Promise.all([
                api.loadPropagationProject(current.project),
                api.loadSourceIssue(current.issue),
                findDeletedIssues(current)
            ]);
            const templateIds = new Set(templatesOf(current));
            templateIds.delete(issue.template.id);
            const missingTemplates = [...templateIds].filter((template) => !issueTemplates.value.has(template));
            if (missingTemplates.length > 0) {
                addTemplates(await api.loadIssueTemplates(missingTemplates));
            }
            if (!isCurrent()) {
                return;
            }
            forgetIssues(current, deleted);
            knownIssues.clear();
            current.loads++;
            data.value = mapProject(loadedProject);
            sourceIssue.value = issue;
            addTemplates([issue.template]);
            await applyConfig(loadedProject.propagationConfig ?? null, isCurrent);
        } catch (error) {
            console.error(error);
            if (isCurrent()) {
                loadError.value = requestErrorMessage(error);
            }
        } finally {
            if (isCurrent()) {
                loading.value = false;
            }
        }
    }

    /** Which of the issues that were created or chosen here do not exist any more */
    async function findDeletedIssues({ proposals }: SourceState): Promise<Set<string>> {
        const issues = Object.values(proposals).flatMap<KnownIssue>(({ choice, record }) => {
            if (record?.issueId != undefined) {
                return [{ id: record.issueId, componentIds: [record.createdAs!.componentId] }];
            }
            return choice != undefined && "use" in choice ? [choice.use] : [];
        });
        try {
            return new Set(issues.length > 0 ? await api.findDeletedIssues(issues) : []);
        } catch (error) {
            // not known, so they count as existing
            console.error(error);
            return new Set();
        }
    }

    /** The proposals of the issues can be created again */
    function forgetIssues(current: SourceState, issues: Set<string>): void {
        for (const [id, { choice, record }] of Object.entries(current.proposals)) {
            const isChosen = choice != undefined && "use" in choice && issues.has(choice.use.id);
            const isRecorded = record?.issueId != undefined && issues.has(record.issueId);
            if (issues.has(current.matches.same[id]?.id)) {
                delete current.matches.same[id];
            }
            if (!isChosen && !isRecorded) {
                continue;
            }
            change(id, { choice: isChosen ? undefined : choice, record: isRecorded ? undefined : record }, current);
            for (const other of Object.values(current.proposals)) {
                if (other.record != undefined) {
                    forgetRelationsTo(id, other.record);
                }
            }
        }
    }

    /** @param isCurrent whether the rules are still those of the project that is shown */
    async function applyConfig(newConfig: unknown, isCurrent: () => boolean): Promise<void> {
        const valid = parsePropagationConfig(newConfig);
        if (valid != undefined) {
            const loaded = await api.loadPropagationNames(referencedIds(valid));
            if (!isCurrent()) {
                return;
            }
            names.value = loaded.names;
            addTemplates([...loaded.issueTemplates.values()]);
        }
        isConfigured.value = newConfig != null;
        config.value = valid;
    }

    function addTemplates(templates: PropagationIssueTemplateFragment[]): void {
        issueTemplates.value = new Map([
            ...issueTemplates.value,
            ...templates.map((template) => [template.id, template] as const)
        ]);
    }

    async function loadTemplate(id: string): Promise<PropagationIssueTemplateFragment | undefined> {
        if (!issueTemplates.value.has(id)) {
            addTemplates(await api.loadIssueTemplates([id]));
        }
        return issueTemplates.value.get(id);
    }

    async function useStarterRules(): Promise<void> {
        const requested = project.value;
        await withErrorMessage(
            async () => {
                // somebody else can have set up rules in the meantime
                const stored = await api.loadPropagationConfig(requested);
                const newConfig = stored ?? (await api.savePropagationConfig(requested, dependentsPreset()));
                if (project.value == requested) {
                    await applyConfig(newConfig, () => project.value == requested);
                }
            },
            (error) => `Error saving the propagation rules: ${requestErrorMessage(error)}`
        );
    }

    function toggleRelation(id: string): void {
        const { disabledRelations } = state.value!;
        if (!disabledRelations.delete(id)) {
            disabledRelations.add(id);
        }
    }

    function change(id: string, changes: Partial<ProposalState>, { proposals }: SourceState = state.value!): void {
        proposals[id] = { ...proposals[id], ...changes };
    }

    /** Keeps the changes of the user, undefined for none */
    function setFields(id: string, fields: DraftFields | undefined): void {
        change(id, { fields });
    }

    async function chooseIssue(id: string, issue: ExistingIssue): Promise<void> {
        const current = state.value;
        // it says which types of relations the issue can have
        await withErrorMessage(() => loadTemplate(issue.template), "Error loading the template of the issue");
        change(id, { choice: { use: issue } }, current);
    }

    /** The issues found for the proposal are something else */
    function chooseNew(id: string): void {
        const { matches } = state.value!;
        const existing = existingIssueOf(state.value!, id);
        const found = [...(matches.possible[id] ?? []), ...(existing != undefined ? [existing] : [])];
        change(id, { choice: { rejected: found.map((issue) => issue.id) } });
    }

    /** Takes back the decision about existing issues */
    function resetChoice(id: string): void {
        change(id, { choice: undefined });
    }

    // the same questions are asked again and again when relations are switched
    const knownIssues = new Map<string, Promise<ExistingIssue[]>>();
    function remember(key: string, find: () => Promise<ExistingIssue[]>): Promise<ExistingIssue[]> {
        const known = knownIssues.get(key);
        if (known != undefined) {
            return known;
        }
        const found = find();
        knownIssues.set(key, found);
        found.catch(() => knownIssues.delete(key));
        return found;
    }
    const rememberingApi: MatchingApi = {
        loadRelatedIssues: (issue) => remember(issue, () => api.matching.loadRelatedIssues(issue)),
        findIssuesLike: (wanted) => remember(JSON.stringify(wanted), () => api.matching.findIssuesLike(wanted))
    };

    /** What existing issues are compared with */
    const proposalsToMatch = computed<ProposalToMatch[]>(() => {
        const contents = new Map<string, SourceIssue | ProposedIssue>(
            views.value.map(({ proposal }) => [proposal.id, proposal])
        );
        if (source.value != undefined) {
            contents.set(source.value.id, source.value);
        }
        const schemas = config.value?.schemas ?? {};
        return views.value.map(({ proposal, draft, expectedRelations }) => {
            const reasons = proposal.reasons.filter((reason) => reason.kind == "relation");
            const sources = [...new Set(reasons.map((reason) => reason.source))];
            const ownSchemas = new Set(reasons.map(({ schema }) => schema));
            return {
                id: proposal.id,
                componentId: draft.componentId,
                title: draft.title,
                template: draft.template,
                type: draft.type,
                relations: expectedRelations,
                sources,
                isOfOtherSchema: (issue) =>
                    fitsOtherSchema(
                        issue,
                        schemas,
                        ownSchemas,
                        sources.flatMap((id) => contents.get(id) ?? [])
                    )
            };
        });
    });

    const matching = ref(false);

    watch(
        () => {
            const { issue, loads, proposals: changes } = state.value ?? {};
            const choices = Object.entries(changes ?? {}).map(([id, { choice }]) => [
                id,
                choice != undefined && ("use" in choice ? choice.use.id : true)
            ]);
            return JSON.stringify([issue, loads, proposalsToMatch.value, choices]);
        },
        (_new, _old, onCleanup) => {
            let outdated = false;
            onCleanup(() => (outdated = true));
            const current = state.value;
            matching.value = current != undefined && result.value != undefined;
            if (current != undefined && matching.value) {
                findExistingIssues(current).then((matches) => {
                    if (!outdated) {
                        setMatches(current, matches);
                        matching.value = false;
                    }
                });
            }
        }
    );

    /** @returns undefined if it failed */
    async function findExistingIssues(current: SourceState): Promise<Matches | undefined> {
        const wanted = proposalsToMatch.value.filter(({ id }) => {
            const { choice, record } = current.proposals[id] ?? {};
            return record?.issueId == undefined && (choice == undefined || "use" in choice);
        });
        const issueIds: Record<string, string> = {};
        const chosen: Record<string, ExistingIssue> = {};
        for (const [id, { choice, record }] of Object.entries(current.proposals)) {
            if (record?.issueId != undefined) {
                issueIds[id] = record.issueId;
            } else if (choice != undefined && "use" in choice) {
                chosen[id] = choice.use;
            }
        }
        try {
            const matches = await findMatches(wanted, current.issue, issueIds, rememberingApi, chosen);
            const others = new Set([
                ...Object.values(issueIds),
                ...Object.values(matches.same).map((issue) => issue.id)
            ]);
            for (const id of Object.keys(matches.possible)) {
                const record = current.proposals[id]?.record;
                // if only the answer was lost, the next attempt continues with that issue: there is nothing to decide
                if (record != undefined && (await findRequestedIssue(record, others, api.creation)) != undefined) {
                    delete matches.possible[id];
                }
            }
            return matches;
        } catch (error) {
            console.error(error);
            return undefined;
        }
    }

    function setMatches(current: SourceState, matches: Matches | undefined): void {
        // what was found before is better than nothing
        current.matches = matches ?? current.matches;
        current.matchingFailed = matches == undefined;
    }

    /**
     * Creates the proposals, or what is still missing of them. Does nothing if it is already running for the issue.
     * As soon as the existing issues are looked up it does not need the page any more, so the user can leave it.
     */
    async function create(ids: string[]): Promise<void> {
        const current = state.value;
        if (current == undefined || isCreating(current)) {
            return;
        }
        current.creating = true;
        const knewOfFailure = current.matchingFailed;
        let started = false;
        try {
            await settleLoading();
            if (state.value != current || loadError.value != undefined) {
                pushErrorMessage("Nothing was created: the project was still being loaded");
                return;
            }
            // after a change the proposal can be the same as an existing issue
            const shown = views.value;
            setMatches(current, await findExistingIssues(current));
            if (current.matchingFailed && !knewOfFailure) {
                // the user has not seen the warning yet, and can have left the page
                pushErrorMessage(
                    "Nothing was created: it could not be checked whether some of the issues exist already"
                );
                return;
            }
            const chosen = proposalsOf(current, shown).filter(
                ({ id, component, status, missing }) =>
                    ids.includes(id) &&
                    component.canCreate &&
                    (status == "partial" || (status == "open" && missing.length == 0))
            );
            const records = recordsOf(current);
            const issueIdOf = (id: string) => (id == current.issue ? id : records[id]?.issueId);
            for (const { id, draft } of chosen) {
                const { choice, record } = current.proposals[id] ?? {};
                const existing = existingIssueOf(current, id);
                if (existing != undefined) {
                    change(id, { record: recordOfExistingIssue(existing, draft, issueIdOf) }, current);
                } else if (record?.issueId == undefined) {
                    const rejected = choice != undefined && "rejected" in choice ? choice.rejected : [];
                    change(id, { record: { ...(record ?? newRecord()), rejected } }, current);
                }
            }
            // the ones created before can wait for a relation to a new one
            const others = Object.entries(current.proposals).flatMap(([id, { record }]) =>
                record?.issueId != undefined && !chosen.some((view) => view.id == id) ? [record.createdAs!] : []
            );
            started = chosen.length > 0;
            if (started) {
                const drafts = [...chosen.map(({ draft }) => draft), ...others];
                await withUnloadWarning(() => createDrafts(drafts, recordsOf(current), api.creation));
            }
        } finally {
            current.creating = false;
            if (started) {
                creationListeners.forEach((listener) => listener(current.project, current.issue));
            }
        }
    }

    const creationListener = (changed: string, issue: string) => {
        if (changed == project.value) {
            onCreated?.();
        } else if (state.value?.issue == issue) {
            // what was created there can be what is proposed here
            knownIssues.clear();
            state.value.loads++;
        }
    };
    creationListeners.add(creationListener);
    onScopeDispose(() => creationListeners.delete(creationListener), true);

    return {
        active,
        loading,
        loadError,
        data,
        config,
        isConfigured,
        names,
        issueTemplates,
        sourceIssue,
        source,
        availableCharacteristics,
        characteristics,
        result,
        proposals,
        creatable,
        relations,
        shownNodes,
        highlightedGraph,
        highlightedNodes,
        matchingFailed: computed(() => state.value?.matchingFailed ?? false),
        matching,
        creating: computed(() => state.value != undefined && isCreating(state.value)),
        show,
        close,
        load,
        loadTemplate,
        useStarterRules,
        toggleRelation,
        setFields,
        chooseIssue,
        chooseNew,
        resetChoice,
        create
    };
}

export type Propagation = ReturnType<typeof usePropagation>;
