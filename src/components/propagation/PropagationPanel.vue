<template>
    <GraphSidePanel :open="active" title="Propagation" @close="close">
        <template #title>
            <div class="text-subtitle-1 text-truncate">Issue propagation</div>
        </template>
        <template v-if="result != undefined" #actions>
            <IconButton aria-label="Show in the graph" @click="$emit('reveal')">
                <v-icon icon="mdi-image-filter-center-focus" />
                <v-tooltip activator="parent">Show in the graph</v-tooltip>
            </IconButton>
        </template>
        <div class="d-flex flex-column h-100">
            <div class="flex-1-1-0 h-0 overflow-y-auto px-4 pb-4">
                <div v-if="sourceIssue != undefined" class="d-flex align-center mb-3">
                    <IssueTypeIcon
                        v-if="sourceIcon"
                        :path="sourceIcon.path"
                        :fill="sourceIcon.fill"
                        class="type-icon"
                    />
                    <IssueTitle :title="sourceIssue.title" class="ml-2" />
                </div>
                <v-alert v-if="loadError != undefined" type="error" variant="tonal" class="mb-3">
                    The propagation could not be loaded: {{ loadError }}
                    <template #append>
                        <DefaultButton variant="text" color="" @click="load">Retry</DefaultButton>
                    </template>
                </v-alert>
                <div v-else-if="data == undefined || sourceIssue == undefined" class="d-flex justify-center pa-4">
                    <v-progress-circular indeterminate />
                </div>
                <PropagationSetupHint
                    v-else-if="config == undefined"
                    :invalid="isConfigured"
                    :can-edit="canEdit"
                    :project="project"
                    :use-starter-rules="useStarterRules"
                />
                <template v-else>
                    <template v-if="availableCharacteristics.length > 0">
                        <div class="text-body-2 text-medium-emphasis">What applies to the issue?</div>
                        <v-chip-group v-model="characteristics" multiple column class="mb-2">
                            <v-chip
                                v-for="characteristic in availableCharacteristics"
                                :key="characteristic"
                                :value="characteristic"
                                filter
                                variant="outlined"
                                rounded="lg"
                            >
                                {{ characteristic }}
                            </v-chip>
                        </v-chip-group>
                    </template>
                    <v-alert
                        v-for="problem in result?.problems"
                        :key="problem"
                        type="warning"
                        variant="tonal"
                        class="mb-3"
                    >
                        {{ problem }}
                    </v-alert>
                    <v-alert v-if="result?.truncated" type="warning" variant="tonal" class="mb-3">
                        The rules lead to more than can be shown, so only a part of the issues is proposed. The rules
                        are probably too general.
                    </v-alert>
                    <v-alert v-if="matchingFailed" type="warning" variant="tonal" class="mb-3">
                        It could not be checked whether some of the issues exist already.
                    </v-alert>
                    <div v-if="additionalNodes != ''" class="text-body-2 text-medium-emphasis mb-3">
                        The issue itself also reaches {{ additionalNodes }}.
                    </div>
                    <div class="text-subtitle-2 mb-2">
                        {{ proposals.length == 1 ? "1 proposed issue" : `${proposals.length} proposed issues` }}
                    </div>
                    <div v-if="proposals.length == 0" class="text-medium-emphasis text-body-2">
                        No rule propagates this issue to another component.
                    </div>
                    <div class="d-flex flex-column ga-2">
                        <ProposalCard
                            v-for="view in proposals"
                            :key="view.id"
                            :view="view"
                            :data="data"
                            :templates="issueTemplates"
                            :title-of="titleOf"
                            :hidden="!view.proposal.nodes.some((node) => shownNodes.has(node))"
                            :disabled="busy"
                            @edit="editProposal(view.id)"
                            @complete="create([view.id])"
                            @choose-issue="chooseIssue(view.id, $event)"
                            @choose-new="chooseNew(view.id)"
                            @reset-choice="resetChoice(view.id)"
                        />
                    </div>
                    <template v-if="relations.length > 0">
                        <div class="text-subtitle-2 mt-5">Relations</div>
                        <div class="text-body-2 text-medium-emphasis mb-1">
                            Switch off the ones over which the issue does not propagate.
                        </div>
                        <v-switch
                            v-for="relation in relations"
                            :key="relation.id"
                            :model-value="relation.enabled"
                            class="relation-switch"
                            @update:model-value="toggleRelation(relation.id)"
                        >
                            <template #label>
                                <span class="ml-2 text-body-2">
                                    {{ relationName(relation, data) }}
                                    <span class="text-medium-emphasis">({{ relation.template }})</span>
                                </span>
                            </template>
                        </v-switch>
                    </template>
                </template>
            </div>
            <div v-if="creatable.length > 0" class="d-flex align-center px-4 pt-2 footer">
                <span class="text-body-2 text-medium-emphasis">
                    <div v-if="needInput > 0">{{ needInput }} need{{ needInput == 1 ? "s" : "" }} input first</div>
                    <div v-if="undecided > 0">{{ undecided }} to decide first</div>
                </span>
                <v-spacer />
                <DefaultButton
                    variant="flat"
                    height="44px"
                    :loading="creating"
                    :disabled="busy"
                    @click="confirmAll = true"
                >
                    Create all ({{ creatable.length }})
                </DefaultButton>
            </div>
        </div>
        <CreateProposalsDialog
            v-model="confirmAll"
            :views="creatable"
            :need-input="needInput"
            :undecided="undecided"
            @confirm="createAll"
        />
        <ProposalDialog
            v-if="data != undefined"
            v-model="showEditDialog"
            :view="editedView"
            :data="data"
            :templates="issueTemplates"
            :load-template="loadTemplate"
            @save="saveFields"
            @reset="resetFields"
        />
    </GraphSidePanel>
</template>
<script setup lang="ts">
import GraphSidePanel from "@/components/GraphSidePanel.vue";
import IssueTypeIcon from "@/components/IssueTypeIcon.vue";
import { isProposalId } from "@/util/propagation/creation";
import type { DraftFields } from "@/util/propagation/drafts";
import { relationName } from "@/util/propagation/graphMapping";
import { type PropType, computed, ref } from "vue";
import CreateProposalsDialog from "./CreateProposalsDialog.vue";
import IssueTitle from "./IssueTitle.vue";
import PropagationSetupHint from "./PropagationSetupHint.vue";
import ProposalCard from "./ProposalCard.vue";
import ProposalDialog from "./ProposalDialog.vue";
import type { Propagation } from "./usePropagation";

const MAX_TITLE_IN_SENTENCE = 100;

const props = defineProps({
    propagation: {
        type: Object as PropType<Propagation>,
        required: true
    },
    /** The id of the project */
    project: {
        type: String,
        required: true
    },
    /** Whether the user may change the rules */
    canEdit: {
        type: Boolean,
        required: true
    }
});

defineEmits<{
    /** The user wants to see the reached components in the graph */
    (event: "reveal"): void;
}>();

// the object stays the same, only the refs in it change
const {
    active,
    data,
    config,
    isConfigured,
    loading,
    loadError,
    sourceIssue,
    source,
    issueTemplates,
    availableCharacteristics,
    characteristics,
    result,
    proposals,
    creatable,
    relations,
    shownNodes,
    matchingFailed,
    matching,
    creating,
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
} = props.propagation;

/** Without the existing issues, the same issue could be created again */
const busy = computed(() => creating.value || loading.value || matching.value);

const sourceIcon = computed(() => {
    const issue = sourceIssue.value;
    const type = issue?.template.issueTypes.nodes.find(({ id }) => id == issue.type.id);
    const isOpen = issue?.template.issueStates.nodes.find(({ id }) => id == issue.state.id)?.isOpen ?? true;
    return type != undefined
        ? { path: type.iconPath, fill: `rgb(var(--v-theme-issue-${isOpen ? "open" : "closed"}))` }
        : undefined;
});

const additionalNodes = computed(() =>
    (result.value?.sourceNodes[source.value?.id ?? ""] ?? [])
        .map((node) => data.value?.nodes.get(node)?.name ?? "unknown")
        .join(", ")
);

const needInput = computed(
    () =>
        proposals.value.filter(
            ({ status, missing, component }) => status == "open" && missing.length > 0 && component.canCreate
        ).length
);
const undecided = computed(
    () => proposals.value.filter(({ status, component }) => status == "undecided" && component.canCreate).length
);

/** For sentences, so long ones are cut off; the whole title is shown at the issue itself */
function titleOf(issue: string): string {
    const title = isProposalId(issue)
        ? proposals.value.find(({ id }) => id == issue)?.title || "No title yet"
        : (sourceIssue.value?.title ?? "unknown");
    return title.length > MAX_TITLE_IN_SENTENCE ? `${title.slice(0, MAX_TITLE_IN_SENTENCE)}…` : title;
}

const confirmAll = ref(false);
const showEditDialog = ref(false);
const editedProposal = ref<string>();
const editedView = computed(() => proposals.value.find(({ id }) => id == editedProposal.value));

function editProposal(id: string) {
    editedProposal.value = id;
    showEditDialog.value = true;
}

async function saveFields(fields: DraftFields, createNow: boolean) {
    const id = editedProposal.value!;
    setFields(id, fields);
    showEditDialog.value = false;
    if (createNow) {
        await create([id]);
    }
}

function resetFields() {
    setFields(editedProposal.value!, undefined);
    showEditDialog.value = false;
}

async function createAll() {
    confirmAll.value = false;
    await create(creatable.value.map(({ id }) => id));
}
</script>
<style scoped lang="scss">
.type-icon {
    width: 32px;
    height: 32px;
    flex: none;
}

.relation-switch :deep(.v-label) {
    opacity: 1;
}

.relation-switch :deep(.v-selection-control) {
    min-height: 44px;
}

.footer {
    border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
</style>
