<template>
    <span class="sync-issue-ref">
        <router-link v-if="route" :to="route" class="issue-link">{{ text }}</router-link>
        <span v-else>{{ text }}</span>
        <span v-if="nativeNumber" class="text-medium-emphasis"> ({{ nativeNumberText(nativeNumber) }})</span>
    </span>
</template>
<script lang="ts" setup>
import { resolveSyncIssue } from "@/util/sync/syncApi";
import { nativeNumberText } from "@/util/sync/syncDisplay";
import { computedAsync } from "@vueuse/core";
import { computed } from "vue";
import type { RouteLocationRaw } from "vue-router";

/**
 * An issue referenced by id in the sync report or an action: its title (resolved through api-public with the user's
 * permissions; the report never contains titles) linked to the issue, plus the native number if known
 */
const props = defineProps({
    issueId: {
        type: String,
        required: false
    },
    nativeNumber: {
        type: String,
        required: false
    }
});

const issue = computedAsync(async () => (props.issueId ? await resolveSyncIssue(props.issueId) : null), null);

const text = computed(() => {
    if (!props.issueId) {
        return "Native issue";
    }
    return issue.value?.title ?? `Issue ${props.issueId}`;
});

const route = computed<RouteLocationRaw | undefined>(() => {
    const value = issue.value;
    if (value?.trackableId == undefined) {
        return undefined;
    }
    const name = value.trackableType == "Component" ? "component-issue" : "project-issue";
    return { name, params: { trackable: value.trackableId, issue: value.id } };
});
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.issue-link {
    color: rgb(var(--v-theme-primary));

    // the padding of inline elements takes no space, so only the area that reacts gets larger
    @media #{breakpoints.$mobile} {
        padding-block: 12px;
    }
}
</style>
