<template>
    <div v-if="notifications.length > 0" class="issue-sync-notifications mb-4">
        <SyncNotificationList :notifications="visibleNotifications" :project-names="projectNames">
            <template #append="{ notification }">
                <router-link
                    v-if="projectRoute(notification.imsProjectId)"
                    :to="projectRoute(notification.imsProjectId)!"
                    class="text-caption project-link"
                >
                    Open sync status of the IMS project
                </router-link>
            </template>
        </SyncNotificationList>
        <DefaultButton
            v-if="notifications.length > collapsedCount"
            variant="text"
            size="small"
            class="mt-1"
            @click="expanded = !expanded"
        >
            {{ expanded ? "Show less" : `Show all ${notifications.length} sync notifications` }}
        </DefaultButton>
    </div>
</template>
<script lang="ts" setup>
import SyncNotificationList from "@/components/sync/SyncNotificationList.vue";
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import { fetchIssueSyncNotifications, type SyncNotificationView } from "@/util/sync/syncApi";
import { compareSeverity } from "@/util/sync/syncDisplay";
import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";

const getSyncNotificationProjectQuery = graphql(`
    query getSyncNotificationProject($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                name
                ims {
                    id
                }
            }
        }
    }
`);

const props = defineProps({
    issue: {
        type: String,
        required: true
    },
    /** Changing this reloads the notifications */
    reloadDependency: {
        type: Number,
        default: 0
    }
});

const collapsedCount = 3;
const expanded = ref(false);

const notifications = computedAsync(
    async () => {
        props.reloadDependency;
        const result = await withErrorMessage(
            () => fetchIssueSyncNotifications(props.issue),
            "Error loading sync notifications"
        );
        return result.available ? result.value : [];
    },
    [] as SyncNotificationView[],
    { shallow: false }
);

// the most severe first, keeping the backend order (latest first) within a severity
const sortedNotifications = computed(() =>
    notifications.value
        .map((notification, index) => ({ notification, index }))
        .sort((a, b) => compareSeverity(a.notification.severity, b.notification.severity) || a.index - b.index)
        .map(({ notification }) => notification)
);

const visibleNotifications = computed(() =>
    expanded.value ? sortedNotifications.value : sortedNotifications.value.slice(0, collapsedCount)
);

const projects = computedAsync(
    async () => {
        const ids = [
            ...new Set(
                notifications.value
                    .map((notification) => notification.imsProjectId)
                    .filter((id): id is string => id != undefined)
            )
        ];
        const result: Record<string, { name: string; ims: string | undefined }> = {};
        await Promise.all(
            ids.map(async (id) => {
                try {
                    const res = await requestThrow(getSyncNotificationProjectQuery, { id });
                    const node = res.node;
                    if (node != undefined && "name" in node) {
                        result[id] = { name: node.name, ims: node.ims?.id };
                    }
                } catch (error) {
                    // not readable or deleted projects simply have no name
                    console.warn(error);
                }
            })
        );
        return result;
    },
    {} as Record<string, { name: string; ims: string | undefined }>
);

const projectNames = computed(() =>
    Object.fromEntries(Object.entries(projects.value).map(([id, project]) => [id, project.name]))
);

function projectRoute(id: string | null): RouteLocationRaw | undefined {
    const project = id != undefined ? projects.value[id] : undefined;
    if (project?.ims == undefined) {
        return undefined;
    }
    return { name: "ims-project-sync", params: { ims: project.ims, project: id } };
}
</script>
<style scoped>
.issue-sync-notifications {
    max-width: 900px;
}

.project-link {
    color: rgb(var(--v-theme-primary));
}
</style>
