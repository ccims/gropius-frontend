<template>
    <ListItem class="notification" :class="{ 'notification--unread': unread }">
        <template #prepend>
            <span class="dot flex-0-0 mr-2" aria-hidden="true" />
            <IssueTypeIcon
                v-if="entry.issue != undefined"
                :path="entry.issue.iconPath"
                :fill="`rgb(var(--v-theme-issue-${entry.issue.isOpen ? 'open' : 'closed'}))`"
                height="40px"
                width="40px"
                class="entry-icon mr-2 flex-0-0"
                aria-hidden="true"
            />
            <div v-else class="entry-icon mr-2 flex-0-0 d-flex align-center justify-center">
                <v-icon
                    :icon="entry.resolvedAt ? 'mdi-check-circle-outline' : 'mdi-sync-alert'"
                    :color="entry.resolvedAt ? 'success' : 'warning'"
                    size="28"
                />
            </div>
        </template>
        <template #title>
            <v-chip
                v-if="trackable != undefined"
                color="primary"
                size="small"
                class="mr-2 flex-shrink-0 trackable"
                :prepend-icon="trackable.kind == 'COMPONENT' ? '$component' : '$project'"
            >
                <span class="text-ellipsis">{{ trackable.name }}</span>
            </v-chip>
            <span v-if="unread" class="d-sr-only">Unread:</span>
            <v-list-item-title class="entry-title">{{ text.title }}</v-list-item-title>
        </template>
        <template #subtitle>
            <div class="text-medium-emphasis text-body-2 details">
                <template v-if="eventText != ''">
                    <User v-if="entry.actor" :user="entry.actor" size="small" class="mr-1" />{{ eventText }} ·
                </template>
                <RelativeTimeWrapper :time="entry.updatedAt" />
                <template v-if="entry.count > 1"> · {{ entry.count }} events</template>
                <template v-if="entry.kind != 'SYNC_PROBLEM' && !reasonIsInText">
                    · {{ reasonTexts[entry.reason] }}
                </template>
                <template v-if="entry.resolvedAt">
                    · <span class="text-high-emphasis">Solved</span>&nbsp;<RelativeTimeWrapper
                        :time="entry.resolvedAt"
                    />
                </template>
                <!-- the entry itself is a link -->
                <span v-if="text.hint" class="ml-1"><HelpTip :text="text.hint" @click.stop.prevent /></span>
            </div>
        </template>
        <template #append-line>
            <v-btn
                v-if="ownAccountProblem && !entry.resolvedAt"
                :href="accountPage"
                variant="tonal"
                color="primary"
                size="small"
                rounded="lger"
                class="mt-1"
                prepend-icon="mdi-account-key-outline"
                @click.stop
            >
                Open account page
            </v-btn>
        </template>
        <template #append>
            <div class="d-flex">
                <v-btn
                    v-for="action in actions"
                    :key="action.label"
                    icon
                    variant="text"
                    size="small"
                    :aria-label="action.label"
                    @click.stop.prevent="emit('change', action.state)"
                >
                    <v-icon :icon="action.icon" size="large" />
                    <v-tooltip activator="parent" location="bottom">{{ action.label }}</v-tooltip>
                </v-btn>
            </div>
        </template>
    </ListItem>
</template>
<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotificationState } from "@/gql/graphql";
import type { InboxEntry } from "@/util/notifications/inboxApi";
import { accountPage, entryText, isOwnAccountProblem, reasonTexts } from "@/util/notifications/inboxTexts";
import HelpTip from "../HelpTip.vue";
import IssueTypeIcon from "../IssueTypeIcon.vue";
import ListItem from "../ListItem.vue";
import RelativeTimeWrapper from "../RelativeTimeWrapper.vue";
import User from "../info/User.vue";

const props = defineProps({
    entry: {
        type: Object as PropType<InboxEntry>,
        required: true
    }
});

const emit = defineEmits<{ change: [state: NotificationState] }>();

const unread = computed(() => props.entry.state == "UNREAD");
const text = computed(() => entryText(props.entry));
const eventText = computed(() => text.value.text ?? "");
const trackable = computed(() => props.entry.issue?.trackable);
const ownAccountProblem = computed(() => isOwnAccountProblem(props.entry));
/** "mentioned you · You were mentioned" says the same twice */
const reasonIsInText = computed(
    () =>
        (props.entry.kind == "MENTION" && props.entry.reason == "MENTIONED") ||
        (props.entry.kind == "ASSIGNMENT" && props.entry.reason == "ASSIGNED")
);

const actions = computed<{ label: string; icon: string; state: NotificationState }[]>(() => {
    if (props.entry.state == "DONE") {
        return [{ label: "Move back to the inbox", icon: "mdi-inbox-arrow-up-outline", state: "READ" }];
    }
    return [
        unread.value
            ? { label: "Mark as read", icon: "mdi-email-open-outline", state: "READ" }
            : { label: "Mark as unread", icon: "mdi-email-outline", state: "UNREAD" },
        { label: "Done", icon: "mdi-check", state: "DONE" }
    ];
});
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.entry-icon {
    width: 40px;
    height: 40px;
}

.dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
}

.notification--unread .dot {
    background: rgb(var(--v-theme-primary));
}

.notification--unread .entry-title {
    font-weight: 700;
}

.trackable {
    max-width: 40%;

    :deep(.v-chip__content) {
        min-width: 0;
        overflow: hidden;
    }
}

.details {
    white-space: normal;
    overflow-wrap: anywhere;
}

@media #{breakpoints.$mobile} {
    .entry-icon {
        align-self: flex-start;
    }

    .dot {
        align-self: flex-start;
        margin-top: 16px;
    }

    // the row has a gap here
    .trackable {
        max-width: 100%;
        margin-inline-end: 0 !important;
    }

    // there is room for the whole title
    .entry-title {
        white-space: normal;
        overflow-wrap: anywhere;
    }
}
</style>
