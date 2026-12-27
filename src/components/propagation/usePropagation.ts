import type { PropagationIssueTemplateFragment, PropagationSourceIssueFragment } from "@/gql/graphql";
import type { ContextMenuData } from "@/components/GraphEditor.vue";
import { characteristicsOf, type PropagationConfig, referencedIds } from "@/util/propagation/config";
import {
    type CreationRecords,
    type IssueDraft,
    type RelatedIssue,
    createDrafts,
    findEarlierIssues,
    isFinished,
    newRecord,
    openSteps
} from "@/util/propagation/creation";
import {
    type DraftFields,
    createDraft,
    initialFields,
    mergeDrafts,
    missingInput,
    recordOfEarlierIssue
} from "@/util/propagation/drafts";
import { propagateIssues } from "@/util/propagation/engine";
import {
    type ComponentInfo,
    type PropagationData,
    type RelationInfo,
    mapProject,
    mapSourceIssue
} from "@/util/propagation/graphMapping";
import type { PropagationResult, ProposedIssue, SourceIssue } from "@/util/propagation/model";
import { dependentsPreset } from "@/util/propagation/presets";
import {
    creationApi,
    loadIssueTemplates,
    loadPropagationNames,
    loadPropagationProject,
    loadRelatedIssues,
    loadSourceIssue,
    savePropagationConfig
} from "@/util/propagation/propagationApi";
import { type ConfigProblem, validatePropagationConfig } from "@/util/propagation/validate";
import { syncErrorMessage } from "@/util/sync/syncApi";
import { withErrorMessage } from "@/util/withErrorMessage";
import type { Graph, Highlight } from "@gropius/graph-editor";
import { type Ref, computed, reactive, ref, shallowRef, watch } from "vue";

/**
 * - `open`: can be created
 * - `partial`: the issue exists, but something of it is missing
 * - `created`: created here
 * - `existing`: was there before
 */
export type ProposalStatus = "open" | "partial" | "created" | "existing";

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
    errors: string[];
}

export interface RelationView extends RelationInfo {
    enabled: boolean;
}

/**
 * The propagation of an issue through the architecture graph of a project: what is propagated, what it leads to, and
 * the creation of the proposed issues.
 *
 * @param project the id of the project
 * @param graph the graph as it is shown without a propagation
 */
export function usePropagation(project: Ref<string>, graph: Ref<Graph | null>) {
    /** The issue that is propagated, and the component version or interface where it was selected */
    const start = ref<{ issue: string; node: string }>();
    const active = ref(false);
    const loading = ref(false);
    const loadError = ref<string>();

    const data = shallowRef<PropagationData>();
    const rawConfig = shallowRef<unknown>(null);
    const sourceIssue = shallowRef<PropagationSourceIssueFragment>();
    const names = shallowRef(new Map<string, string>());
    const issueTemplates = shallowRef(new Map<string, PropagationIssueTemplateFragment>());

    const characteristics = ref<string[]>([]);
    const disabledRelations = ref(new Set<string>());

    const edits = reactive<Record<string, DraftFields>>({});
    const records = reactive<CreationRecords>({});
    /** The drafts as they were created, a proposal can disappear when a relation is switched off */
    const createdDrafts = reactive<Record<string, IssueDraft>>({});
    const creating = ref(false);

    const earlierIssues = shallowRef<Record<string, RelatedIssue>>({});
    const earlierIssuesError = ref(false);
    const lookingForEarlierIssues = ref(false);
    const relatedIssues = new Map<string, Promise<RelatedIssue[]>>();
    /** Proposals to create although there is an issue already */
    const createAnyway = ref(new Set<string>());

    const isConfigured = computed(() => rawConfig.value != null);
    const configProblems = computed<ConfigProblem[]>(() =>
        isConfigured.value ? validatePropagationConfig(rawConfig.value) : []
    );
    const config = computed(() =>
        isConfigured.value && configProblems.value.length == 0 ? (rawConfig.value as PropagationConfig) : undefined
    );
    const availableCharacteristics = computed(() => (config.value != undefined ? characteristicsOf(config.value) : []));

    const source = computed<SourceIssue | undefined>(() => {
        if (sourceIssue.value == undefined || data.value == undefined || start.value == undefined) {
            return undefined;
        }
        return {
            ...mapSourceIssue(sourceIssue.value, data.value, start.value.node),
            characteristics: characteristics.value
        };
    });

    const result = computed<PropagationResult | undefined>(() => {
        if (source.value == undefined || config.value == undefined) {
            return undefined;
        }
        return propagateIssues(
            { graph: data.value!.graph, issues: [source.value], disabledRelations: disabledRelations.value },
            config.value
        );
    });

    const proposals = computed<ProposalView[]>(() => (result.value?.proposals ?? []).map(viewOf));

    function viewOf(proposal: ProposedIssue): ProposalView {
        const { id } = proposal;
        const fields = edits[id] ?? initialFields(proposal, issueTemplates.value);
        const component = data.value!.components.get(proposal.componentId)!;
        const { draft: currentDraft, notes } = createDraft(proposal, fields, {
            canAffect: component.canAffect,
            canRelateFrom: () => sourceIssue.value?.manageIssues ?? false,
            templateOf,
            templates: issueTemplates.value
        });
        const draft = mergeDrafts(currentDraft, createdDrafts[id]);
        const record = records[id];
        const view = {
            id,
            title: (createdDrafts[id] ?? fields).title,
            proposal,
            fields,
            draft,
            edited: Object.hasOwn(edits, id),
            missing: missingInput(fields, issueTemplates.value),
            notes,
            component,
            errors: record?.errors ?? []
        };
        if (record?.issueId != undefined) {
            return {
                ...view,
                status: isFinished(draft, knownRecords.value) ? "created" : "partial",
                issueId: record.issueId
            };
        }
        const earlier = earlierIssueOf(id);
        if (earlier != undefined) {
            const steps = openSteps(draft, {
                ...knownRecords.value,
                [id]: recordOfEarlierIssue(earlier, draft, issueIdOf)
            });
            const complete = steps.affected.length == 0 && steps.relations.length == 0;
            return {
                ...view,
                status: complete || !component.canCreate ? "existing" : "partial",
                title: earlier.title,
                issueId: earlier.id
            };
        }
        return { ...view, status: "open" };
    }

    function earlierIssueOf(proposal: string): RelatedIssue | undefined {
        return createAnyway.value.has(proposal) ? undefined : earlierIssues.value[proposal];
    }

    /** Including the ones for issues that existed before */
    const knownRecords = computed<CreationRecords>(() => ({
        ...Object.fromEntries(
            Object.keys(earlierIssues.value).flatMap((id) => {
                const earlier = earlierIssueOf(id);
                return earlier != undefined ? [[id, { ...newRecord(), issueId: earlier.id }]] : [];
            })
        ),
        ...records
    }));

    function issueIdOf(proposal: string): string | undefined {
        return records[proposal]?.issueId ?? earlierIssueOf(proposal)?.id;
    }

    function templateOf(issue: string): string | undefined {
        if (issue == source.value?.id) {
            return source.value.template;
        }
        return (
            createdDrafts[issue]?.template ??
            edits[issue]?.template ??
            result.value?.proposals.find((proposal) => proposal.id == issue)?.template
        );
    }

    /** Proposals "create all" creates or completes */
    const creatable = computed(() =>
        proposals.value.filter(
            ({ status, missing, component }) =>
                component.canCreate && ((status == "open" && missing.length == 0) || status == "partial")
        )
    );

    /** The relations over which issues propagate, and the ones that are switched off */
    const relations = computed<RelationView[]>(() => {
        const used = result.value?.relations ?? [];
        // in the order of the project, so that a relation does not move when it is switched
        const ids = new Set([...used, ...disabledRelations.value]);
        return [...(data.value?.relations.values() ?? [])]
            .filter(({ id }) => ids.has(id))
            .map((relation) => ({ ...relation, enabled: !disabledRelations.value.has(relation.id) }));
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
        active.value = true;
        if (start.value?.issue == issue) {
            // keeps what was entered before the propagation was closed
            start.value = { issue, node };
        } else {
            reset();
            start.value = { issue, node };
        }
        await load();
    }

    function close(): void {
        active.value = false;
    }

    function reset(): void {
        start.value = undefined;
        sourceIssue.value = undefined;
        characteristics.value = [];
        disabledRelations.value = new Set();
        for (const entries of [edits, records, createdDrafts]) {
            Object.keys(entries).forEach((key) => delete entries[key]);
        }
        earlierIssues.value = {};
        createAnyway.value = new Set();
        relatedIssues.clear();
    }

    watch(project, () => {
        reset();
        active.value = false;
        data.value = undefined;
        rawConfig.value = null;
    });

    /** Loads everything anew, but keeps what the user entered */
    async function load(): Promise<void> {
        if (start.value == undefined || !active.value) {
            return;
        }
        const requested = start.value;
        loading.value = true;
        loadError.value = undefined;
        try {
            const [loadedProject, issue] = await Promise.all([
                loadPropagationProject(project.value),
                loadSourceIssue(requested.issue)
            ]);
            if (start.value != requested) {
                return;
            }
            data.value = mapProject(loadedProject);
            sourceIssue.value = issue;
            addTemplates([issue.template]);
            await applyConfig(loadedProject.propagationConfig ?? null);
        } catch (error) {
            console.error(error);
            if (start.value == requested) {
                loadError.value = syncErrorMessage(error);
            }
        } finally {
            if (start.value == requested) {
                loading.value = false;
            }
        }
    }

    async function applyConfig(newConfig: unknown): Promise<void> {
        if (newConfig != null && validatePropagationConfig(newConfig).length == 0) {
            const loaded = await loadPropagationNames(referencedIds(newConfig as PropagationConfig));
            names.value = loaded.names;
            addTemplates([...loaded.issueTemplates.values()]);
        }
        rawConfig.value = newConfig;
        const known = new Set(availableCharacteristics.value);
        characteristics.value = characteristics.value.filter((characteristic) => known.has(characteristic));
    }

    function addTemplates(templates: PropagationIssueTemplateFragment[]): void {
        issueTemplates.value = new Map([
            ...issueTemplates.value,
            ...templates.map((template) => [template.id, template] as const)
        ]);
    }

    async function loadTemplate(id: string): Promise<PropagationIssueTemplateFragment | undefined> {
        if (!issueTemplates.value.has(id)) {
            addTemplates(await loadIssueTemplates([id]));
        }
        return issueTemplates.value.get(id);
    }

    async function useStarterRules(): Promise<void> {
        await withErrorMessage(
            async () => applyConfig(await savePropagationConfig(project.value, dependentsPreset())),
            (error) => `Error saving the propagation rules: ${syncErrorMessage(error)}`
        );
    }

    function toggleRelation(id: string): void {
        const relations = new Set(disabledRelations.value);
        if (!relations.delete(id)) {
            relations.add(id);
        }
        disabledRelations.value = relations;
    }

    // looks for issues that were created for the proposals before, step by step: a proposal can follow from another one
    watch(
        () => JSON.stringify([source.value?.id, result.value?.proposals.map(({ id }) => id)]),
        async (_new, _old, onCleanup) => {
            let outdated = false;
            onCleanup(() => (outdated = true));
            const current = result.value;
            const issue = source.value?.id;
            if (current == undefined || issue == undefined || current.proposals.length == 0) {
                earlierIssues.value = {};
                lookingForEarlierIssues.value = false;
                return;
            }
            const created = Object.fromEntries(
                Object.entries(records).flatMap(([id, { issueId }]) => (issueId != undefined ? [[id, issueId]] : []))
            );
            const found: Record<string, RelatedIssue> = {};
            const related: RelatedIssue[] = [];
            let next = [issue];
            let failed = false;
            lookingForEarlierIssues.value = true;
            try {
                while (next.length > 0) {
                    related.push(...(await Promise.all(next.map(relatedIssuesOf))).flat());
                    const ids = Object.fromEntries(Object.entries(found).map(([id, { id: issueId }]) => [id, issueId]));
                    const step = findEarlierIssues(current.proposals, related, { ...created, ...ids });
                    Object.assign(found, step);
                    next = Object.values(step).map(({ id }) => id);
                }
            } catch (error) {
                console.error(error);
                failed = true;
            }
            if (!outdated) {
                earlierIssues.value = found;
                earlierIssuesError.value = failed;
                lookingForEarlierIssues.value = false;
            }
        }
    );

    function relatedIssuesOf(issue: string): Promise<RelatedIssue[]> {
        const known = relatedIssues.get(issue);
        if (known != undefined) {
            return known;
        }
        const loaded = loadRelatedIssues(issue);
        relatedIssues.set(issue, loaded);
        loaded.catch(() => relatedIssues.delete(issue));
        return loaded;
    }

    /** Creates the proposals, or what is still missing of them */
    async function create(ids: string[]): Promise<void> {
        const views = proposals.value.filter(({ id, component }) => ids.includes(id) && component.canCreate);
        for (const { id, draft } of views) {
            const earlier = earlierIssueOf(id);
            records[id] ??= earlier != undefined ? recordOfEarlierIssue(earlier, draft, issueIdOf) : newRecord();
            createdDrafts[id] = draft;
        }
        // the ones created before can wait for a relation to a new one
        const others = Object.values(createdDrafts).filter(
            (draft) => !ids.includes(draft.id) && records[draft.id].issueId != undefined
        );
        creating.value = true;
        try {
            await createDrafts([...views.map(({ draft }) => draft), ...others], knownRecords.value, creationApi);
        } finally {
            creating.value = false;
        }
    }

    return {
        active,
        loading,
        loadError,
        data,
        config,
        isConfigured,
        configProblems,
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
        earlierIssuesError,
        lookingForEarlierIssues,
        creating,
        edits,
        createAnyway,
        show,
        close,
        load,
        loadTemplate,
        useStarterRules,
        toggleRelation,
        create
    };
}

export type Propagation = ReturnType<typeof usePropagation>;
