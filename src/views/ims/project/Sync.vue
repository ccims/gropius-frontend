<template>
    <div class="pa-4 h-100 overflow-y-auto">
        <DetailCompartment name="Sync status">
            <div v-if="status == undefined" class="text-medium-emphasis">Loading...</div>
            <div v-else-if="!status.available" class="text-medium-emphasis">{{ status.reason }}</div>
            <div v-else class="status-grid">
                <div class="text-medium-emphasis">State</div>
                <div class="d-flex align-center flex-wrap ga-2">
                    <v-chip size="small" :color="healthInfo!.color" :prepend-icon="healthInfo!.icon">
                        {{ healthInfo!.label }}
                        <v-tooltip activator="parent" location="bottom" max-width="300">
                            {{ healthInfo!.description }}
                        </v-tooltip>
                    </v-chip>
                    <span v-if="status.value.health == 'failing'" class="text-caption text-medium-emphasis">
                        <template v-if="status.value.consecutiveFailures != undefined">
                            {{ status.value.consecutiveFailures }} failed
                            {{ status.value.consecutiveFailures == 1 ? "cycle" : "cycles" }} in a row
                        </template>
                        <template v-if="status.value.lastSuccessAt">
                            , last success <RelativeTimeWrapper :time="status.value.lastSuccessAt" />
                        </template>
                    </span>
                    <span v-else-if="status.value.health == 'recovered'" class="text-caption text-medium-emphasis">
                        last error
                        <RelativeTimeWrapper v-if="status.value.lastErrorAt" :time="status.value.lastErrorAt" />
                    </span>
                </div>
                <div class="text-medium-emphasis">Last cycle</div>
                <div>
                    <RelativeTimeWrapper v-if="status.value.lastCycleAt" :time="status.value.lastCycleAt" />
                    <span v-else class="text-medium-emphasis">No cycle reported yet</span>
                </div>
                <template v-if="status.value.lastSuccessAt">
                    <div class="text-medium-emphasis">Last success</div>
                    <div><RelativeTimeWrapper :time="status.value.lastSuccessAt" /></div>
                </template>
                <div class="text-medium-emphasis">Last error</div>
                <div>
                    <v-alert
                        v-if="status.value.lastError"
                        :type="lastErrorType"
                        variant="tonal"
                        density="compact"
                        class="error-message"
                    >
                        <div v-if="status.value.health != 'failing'" class="text-caption font-weight-bold">
                            Recovered since then
                        </div>
                        {{ status.value.lastError }}
                        <div v-if="status.value.lastErrorAt" class="text-caption">
                            <RelativeTimeWrapper :time="status.value.lastErrorAt" />
                        </div>
                    </v-alert>
                    <!-- the backend hides the error text without MANAGE_IMS, but keeps its time -->
                    <span
                        v-else-if="status.value.lastErrorAt && imsProject && !canAcknowledge"
                        class="text-medium-emphasis"
                    >
                        Hidden: details are only visible to users who can manage this IMSProject (<RelativeTimeWrapper
                            :time="status.value.lastErrorAt"
                        />)
                    </span>
                    <span v-else class="text-medium-emphasis">None</span>
                </div>
                <div class="text-medium-emphasis">Synced issues</div>
                <div class="d-flex flex-wrap ga-1">
                    <v-chip
                        v-for="entry in status.value.issueLinks"
                        :key="entry.state"
                        size="small"
                        :color="linkStateInfo(entry.state).color"
                        :prepend-icon="linkStateInfo(entry.state).icon"
                    >
                        {{ entry.count }} {{ linkStateInfo(entry.state).label.toLowerCase() }}
                        <v-tooltip activator="parent" location="bottom" max-width="300">
                            {{ linkStateInfo(entry.state).description }}
                        </v-tooltip>
                    </v-chip>
                    <span v-if="status.value.issueLinks.length == 0" class="text-medium-emphasis">None</span>
                </div>
                <template v-if="status.value.commentLinks != undefined">
                    <div class="text-medium-emphasis">Synced comments</div>
                    <div>{{ status.value.commentLinks }}</div>
                </template>
                <template v-if="status.value.openNotifications != undefined">
                    <div class="text-medium-emphasis">Open notifications</div>
                    <div>{{ status.value.openNotifications }}</div>
                </template>
            </div>
        </DetailCompartment>
        <DetailCompartment name="Sync notifications" class="mt-4">
            <div class="d-flex align-center mb-3">
                <v-switch
                    v-model="includeAcknowledged"
                    label="Show dismissed and resolved"
                    hide-details
                    density="compact"
                    color="primary"
                    :disabled="fallback"
                />
                <v-spacer />
                <IconButton @click="reload">
                    <v-icon icon="mdi-refresh" />
                    <v-tooltip activator="parent" location="bottom">Reload</v-tooltip>
                </IconButton>
            </div>
            <div v-if="notifications == undefined" class="text-medium-emphasis">Loading...</div>
            <div v-else-if="notifications.length == 0" class="text-medium-emphasis">No sync notifications</div>
            <SyncNotificationList
                v-else
                :notifications="notifications"
                :can-acknowledge="canAcknowledge"
                :disabled="acknowledging"
                density="comfortable"
                @acknowledge="acknowledge"
            >
                <template #append="{ notification }">
                    <router-link
                        v-if="notification.issueId && issueRoute(notification.issueId)"
                        :to="issueRoute(notification.issueId)!"
                        class="text-caption issue-link"
                    >
                        Open issue
                    </router-link>
                </template>
            </SyncNotificationList>
            <div v-if="fallback" class="text-caption text-medium-emphasis mt-2">
                This backend only reports the newest notification of the IMS project.
            </div>
        </DetailCompartment>
    </div>
</template>
<script lang="ts" setup>
import DetailCompartment from "@/components/DetailCompartment.vue";
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import SyncNotificationList from "@/components/sync/SyncNotificationList.vue";
import { graphql } from "@/gql";
import { queryNodeThrow } from "@/gql/client";
import {
    acknowledgeSyncNotification,
    fetchProjectSyncNotifications,
    fetchProjectSyncStatus,
    type SyncNotificationView
} from "@/util/sync/syncApi";
import { linkStateInfo, syncHealthInfo } from "@/util/sync/syncDisplay";
import { pushErrorMessage, useBlockingWithErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref } from "vue";
import { useRoute, type RouteLocationRaw } from "vue-router";

const getIMSProjectSyncPermissionsQuery = graphql(`
    query getIMSProjectSyncPermissions($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                trackable {
                    __typename
                    id
                    manageIMS: hasPermission(permission: MANAGE_IMS)
                }
            }
        }
    }
`);

const route = useRoute();
const imsProjectId = computed(() => route.params.project as string);
const reloadDependency = ref(0);
const includeAcknowledged = ref(false);
const [blockWithErrorMessage, acknowledging] = useBlockingWithErrorMessage();

const imsProject = computedAsync(async () => {
    if (!imsProjectId.value) {
        return null;
    }
    return await withErrorMessage(
        () => queryNodeThrow(getIMSProjectSyncPermissionsQuery, "IMSProject", { id: imsProjectId.value }),
        "Error loading IMS project"
    );
}, null);

// acknowledging needs MANAGE_IMS on the IMSProject, which is granted by its trackable
const canAcknowledge = computed(() => !!imsProject.value?.trackable.manageIMS);

const status = computedAsync(
    async () => {
        if (!imsProjectId.value) {
            return undefined;
        }
        reloadDependency.value;
        return await withErrorMessage(
            () => fetchProjectSyncStatus(imsProjectId.value),
            "Error loading the sync status"
        );
    },
    undefined,
    { shallow: false }
);

const lastErrorType = computed(() => {
    const health = status.value?.available ? status.value.value.health : undefined;
    return health == "failing" ? "error" : health == "recovered" ? "warning" : "info";
});
const healthInfo = computed(() => (status.value?.available ? syncHealthInfo(status.value.value.health) : undefined));

const notificationsResult = computedAsync(
    async () => {
        if (!imsProjectId.value) {
            return undefined;
        }
        reloadDependency.value;
        return await withErrorMessage(
            () => fetchProjectSyncNotifications(imsProjectId.value, includeAcknowledged.value),
            "Error loading the sync notifications"
        );
    },
    undefined,
    { shallow: false }
);

const notifications = computed(() =>
    notificationsResult.value?.available ? notificationsResult.value.value : undefined
);
const fallback = computed(
    () => notificationsResult.value?.available == true && notificationsResult.value.source == "fallback"
);

function reload() {
    reloadDependency.value++;
}

async function acknowledge(notification: SyncNotificationView) {
    const supported = await blockWithErrorMessage(
        () => acknowledgeSyncNotification(notification.id),
        "Error dismissing the notification"
    );
    if (!supported) {
        pushErrorMessage("This backend does not support dismissing sync notifications");
        return;
    }
    reload();
}

function issueRoute(issueId: string): RouteLocationRaw | undefined {
    const trackable = imsProject.value?.trackable;
    if (trackable == undefined) {
        return undefined;
    }
    const name = trackable.__typename == "Component" ? "component-issue" : "project-issue";
    return { name, params: { trackable: trackable.id, issue: issueId } };
}
</script>
<style scoped>
.status-grid {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 24px;
    row-gap: 12px;
    align-items: center;
    max-width: 800px;
}

.error-message {
    white-space: pre-wrap;
    word-break: break-word;
}

.issue-link {
    color: rgb(var(--v-theme-primary));
}
</style>
