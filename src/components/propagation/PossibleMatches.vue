<template>
    <div class="text-body-2">
        <div>
            {{ view.matches.length == 1 ? "This issue is similar:" : "These issues are similar:" }}
        </div>
        <div v-for="issue in shown" :key="issue.id" class="match pt-2">
            <div class="match-title">{{ issue.title }}</div>
            <div class="text-medium-emphasis">
                {{ issue.relations.length > 0 ? "Related to the original issue" : "Not related to the original issue" }}
            </div>
            <div class="d-flex flex-wrap justify-end">
                <OpenIssueButton :component="view.component.id" :issue="issue.id" class="action" />
                <DefaultButton
                    variant="text"
                    size="small"
                    class="action"
                    :disabled="disabled"
                    @click="$emit('choose', issue)"
                >
                    Use this issue
                </DefaultButton>
            </div>
        </div>
        <DefaultButton
            v-if="shown.length < view.matches.length"
            variant="text"
            color=""
            size="small"
            class="action ml-n2"
            @click="showAll = true"
        >
            Show {{ view.matches.length - shown.length }} more
        </DefaultButton>
    </div>
</template>
<script setup lang="ts">
import type { ExistingIssue } from "@/util/propagation/matching";
import { type PropType, computed, ref } from "vue";
import OpenIssueButton from "./OpenIssueButton.vue";
import type { ProposalView } from "./usePropagation";

const MAX_SHOWN = 3;

const props = defineProps({
    view: {
        type: Object as PropType<ProposalView>,
        required: true
    },
    disabled: {
        type: Boolean,
        required: false,
        default: false
    }
});

defineEmits<{
    (event: "choose", issue: ExistingIssue): void;
}>();

const showAll = ref(false);
const shown = computed(() => (showAll.value ? props.view.matches : props.view.matches.slice(0, MAX_SHOWN)));
</script>
<style scoped>
.match-title {
    overflow-wrap: anywhere;
}

.match + .match {
    border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

.action {
    min-height: 40px;
}

@media (pointer: coarse) {
    .action {
        min-height: 44px;
    }
}
</style>
