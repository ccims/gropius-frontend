<template>
    <v-sheet class="pa-3" rounded="lg" color="surface-container-low">
        <div class="d-flex align-start">
            <IssueTypeIcon v-if="type != undefined" :path="type.iconPath" :fill="iconFill" class="type-icon mr-2" />
            <v-icon v-else icon="mdi-help-circle-outline" size="32" class="mr-2" />
            <div class="flex-1-1 min-width-0">
                <div class="proposal-title" :class="{ 'text-medium-emphasis': view.title == '' }">
                    {{ view.title || "No title yet" }}
                </div>
                <div class="text-body-2 text-medium-emphasis">
                    <v-icon icon="$component" size="small" class="mr-1" />{{ view.component.name }}
                    <template v-if="type != undefined && state != undefined">
                        · {{ type.name }}, {{ state.name }}
                    </template>
                </div>
                <div class="d-flex flex-wrap ga-1 mt-1">
                    <v-chip v-if="view.status == 'created'" size="small" color="success">Created</v-chip>
                    <v-chip v-else-if="view.status == 'existing'" size="small" color="primary">Exists already</v-chip>
                    <v-chip v-else-if="view.status == 'partial'" size="small" color="warning">Not complete</v-chip>
                    <v-chip v-else-if="view.status == 'undecided'" size="small" color="warning">Possible match</v-chip>
                    <v-chip v-if="view.status == 'open' && view.edited" size="small">Edited</v-chip>
                    <v-chip v-if="hidden" size="small" prepend-icon="mdi-eye-off-outline"
                        >Not shown in the graph</v-chip
                    >
                </div>
            </div>
        </div>
        <div v-if="!view.component.canCreate && !view.issueId" class="text-body-2 text-medium-emphasis mt-2">
            You may not create issues on this component.
        </div>
        <div v-else-if="view.status == 'open' && view.missing.length > 0" class="text-body-2 text-warning mt-2">
            To be entered first: {{ view.missing.join(", ") }}
        </div>
        <PossibleMatches
            v-if="view.status == 'undecided'"
            :view="view"
            :disabled="disabled"
            class="mt-2"
            @choose="$emit('chooseIssue', $event)"
        />
        <div v-if="view.changesLost" class="text-body-2 text-warning mt-2">
            The first attempt has created this issue after all. What you changed after that is not in it.
        </div>
        <div v-for="error in view.errors" :key="error" class="text-body-2 text-error mt-2">{{ error }}</div>
        <v-expand-transition>
            <ul v-if="showReasons" class="text-body-2 mt-2 pl-5">
                <li v-for="reason in reasons" :key="reason">{{ reason }}</li>
                <li v-if="affected != ''">Affects {{ affected }}.</li>
            </ul>
        </v-expand-transition>
        <div class="d-flex flex-wrap align-center mt-1 ml-n2">
            <DefaultButton variant="text" color="" size="small" class="action" @click="showReasons = !showReasons">
                {{ showReasons ? "Hide reasons" : "Why?" }}
            </DefaultButton>
            <v-spacer />
            <OpenIssueButton
                v-if="view.issueId != undefined"
                :component="view.component.id"
                :issue="view.issueId"
                class="action"
            />
            <template v-if="view.component.canCreate">
                <DefaultButton
                    v-if="view.canPropose && view.status != 'open'"
                    variant="text"
                    size="small"
                    class="action"
                    :disabled="disabled"
                    @click="$emit('chooseNew')"
                >
                    Propose a new one
                </DefaultButton>
                <DefaultButton
                    v-if="view.rejectedMatches"
                    variant="text"
                    size="small"
                    class="action"
                    :disabled="disabled"
                    @click="$emit('resetChoice')"
                >
                    Use an existing one
                </DefaultButton>
                <DefaultButton
                    v-if="view.status == 'partial'"
                    variant="tonal"
                    size="small"
                    class="action"
                    :disabled="disabled"
                    @click="$emit('complete')"
                >
                    Add what is missing
                </DefaultButton>
                <DefaultButton
                    v-if="view.status == 'open'"
                    variant="tonal"
                    size="small"
                    class="action"
                    :disabled="disabled"
                    @click="$emit('edit')"
                >
                    Edit and create
                </DefaultButton>
            </template>
        </div>
    </v-sheet>
</template>
<script setup lang="ts">
import IssueTypeIcon from "@/components/IssueTypeIcon.vue";
import type { IssueTemplates } from "@/util/propagation/drafts";
import { type PropagationData, explainReason } from "@/util/propagation/graphMapping";
import type { ExistingIssue } from "@/util/propagation/matching";
import { type PropType, computed, ref } from "vue";
import OpenIssueButton from "./OpenIssueButton.vue";
import PossibleMatches from "./PossibleMatches.vue";
import type { ProposalView } from "./usePropagation";

const props = defineProps({
    view: {
        type: Object as PropType<ProposalView>,
        required: true
    },
    data: {
        type: Object as PropType<PropagationData>,
        required: true
    },
    templates: {
        type: Object as PropType<IssueTemplates>,
        required: true
    },
    /** The title of an issue or of a proposal, by id */
    titleOf: {
        type: Function as PropType<(issue: string) => string>,
        required: true
    },
    /** Whether nothing of what it affects is shown in the graph */
    hidden: {
        type: Boolean,
        required: false,
        default: false
    },
    disabled: {
        type: Boolean,
        required: false,
        default: false
    }
});

defineEmits<{
    (event: "edit"): void;
    (event: "complete"): void;
    /** One of the possible issues is the proposed one */
    (event: "chooseIssue", issue: ExistingIssue): void;
    /** None of the existing issues is the proposed one */
    (event: "chooseNew"): void;
    (event: "resetChoice"): void;
}>();

const showReasons = ref(false);

const template = computed(() => props.templates.get(props.view.fields.template));
const type = computed(() => template.value?.issueTypes.nodes.find(({ id }) => id == props.view.fields.type));
const state = computed(() => template.value?.issueStates.nodes.find(({ id }) => id == props.view.fields.state));
const iconFill = computed(() => `rgb(var(--v-theme-issue-${state.value?.isOpen == false ? "closed" : "open"}))`);
const reasons = computed(() => [
    ...new Set(props.view.proposal.reasons.map((reason) => explainReason(reason, props.data, props.titleOf)))
]);
const affected = computed(() =>
    props.view.draft.affected.map((node) => props.data.nodes.get(node)?.name ?? "unknown").join(", ")
);
</script>
<style scoped lang="scss">
.type-icon {
    width: 32px;
    height: 32px;
    flex: none;
}

.min-width-0 {
    min-width: 0;
}

.proposal-title {
    overflow-wrap: anywhere;
}

/* buttons of the default size are high enough to be tapped */
.action {
    min-height: 40px;
}

@media (pointer: coarse) {
    .action {
        min-height: 44px;
    }
}
</style>
