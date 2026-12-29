<template>
    <div class="d-flex flex-column ga-2">
        <v-alert
            v-for="notification in sortedNotifications"
            :key="notification.id"
            :color="severityInfo(notification.severity).color"
            :icon="severityInfo(notification.severity).icon"
            variant="tonal"
            :density="density"
            class="sync-notification"
            :class="{ 'sync-notification--acknowledged': notification.acknowledgedAt != undefined }"
        >
            <div class="d-flex align-start">
                <div class="flex-1-1 min-width-0">
                    <div class="d-flex align-center flex-wrap ga-2">
                        <span class="font-weight-medium">{{ notification.code }}</span>
                        <span v-if="projectName(notification)" class="text-body-2 text-medium-emphasis">
                            {{ projectName(notification) }}
                        </span>
                        <span v-if="notification.createdAt" class="text-body-2 text-medium-emphasis">
                            <RelativeTimeWrapper :time="notification.createdAt" />
                        </span>
                        <span v-if="notification.acknowledgedAt" class="text-body-2 text-medium-emphasis">
                            · {{ notification.resolvedBySync ? "resolved by sync" : "dismissed" }}
                            <RelativeTimeWrapper :time="notification.acknowledgedAt" />
                            <v-tooltip v-if="notification.resolvedBySync" activator="parent" location="bottom">
                                The sync closed this notification because its cause is gone
                            </v-tooltip>
                        </span>
                    </div>
                    <div v-if="notification.message" class="text-body-2 notification-message">
                        {{ notification.message }}
                    </div>
                    <div v-else class="text-body-2 text-medium-emphasis">
                        Details are only visible to users who can manage this IMSProject.
                    </div>
                    <div
                        v-if="notificationCodeDescription(notification.code)"
                        class="text-caption text-medium-emphasis"
                    >
                        {{ notificationCodeDescription(notification.code) }}
                    </div>
                    <slot name="append" :notification="notification" />
                </div>
                <IconButton
                    v-if="canAcknowledge && notification.canAcknowledge && notification.acknowledgedAt == undefined"
                    size="small"
                    class="ml-2 mt-n1"
                    :disabled="disabled"
                    @click="$emit('acknowledge', notification)"
                >
                    <v-icon icon="mdi-close" />
                    <v-tooltip activator="parent" location="bottom">Dismiss for all users</v-tooltip>
                </IconButton>
            </div>
        </v-alert>
    </div>
</template>
<script lang="ts" setup>
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import type { SyncNotificationView } from "@/util/sync/syncApi";
import { notificationCodeDescription, severityInfo } from "@/util/sync/syncDisplay";
import { computed, type PropType } from "vue";

const props = defineProps({
    notifications: {
        type: Array as PropType<SyncNotificationView[]>,
        required: true
    },
    /** Shows the dismiss button (the backend still checks the permission) */
    canAcknowledge: {
        type: Boolean,
        default: false
    },
    disabled: {
        type: Boolean,
        default: false
    },
    /** IMSProject id -> name, to show which project a notification is about */
    projectNames: {
        type: Object as PropType<Record<string, string>>,
        required: false
    },
    density: {
        type: String as PropType<"default" | "comfortable" | "compact">,
        default: "compact"
    }
});

defineEmits<{
    (event: "acknowledge", notification: SyncNotificationView): void;
}>();

// latest first, as returned by the backend; acknowledged ones last
const sortedNotifications = computed(() =>
    [...props.notifications].sort(
        (a, b) => Number(a.acknowledgedAt != undefined) - Number(b.acknowledgedAt != undefined)
    )
);

function projectName(notification: SyncNotificationView): string | undefined {
    if (notification.imsProjectId == undefined) {
        return undefined;
    }
    return props.projectNames?.[notification.imsProjectId];
}
</script>
<style scoped>
.min-width-0 {
    min-width: 0;
}

.notification-message {
    white-space: pre-wrap;
    word-break: break-word;
}

.sync-notification--acknowledged {
    opacity: 0.6;
}
</style>
