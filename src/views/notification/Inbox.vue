<template>
    <div v-if="available === false" class="empty text-medium-emphasis">
        <v-icon icon="mdi-bell-off-outline" size="48" />
        <div>This Gropius has no notifications.</div>
    </div>
    <PaginatedList
        v-else
        name="notifications"
        query-param-prefix=""
        plain-search
        :sort-fields="{}"
        :item-manager="itemManager"
        :dependencies="[filter, reloadDependency]"
        :to="entryRoute"
        @open="onOpen"
    >
        <template #additional-filter>
            <div class="d-flex align-center ga-2" :class="{ 'flex-wrap': !mobile }">
                <v-chip
                    v-if="hasNew && view != 'done'"
                    color="primary"
                    variant="flat"
                    rounded="lg"
                    prepend-icon="mdi-refresh"
                    @click="reload"
                >
                    Show new
                </v-chip>
                <template v-if="phone">
                    <FilterChip
                        label="Unread"
                        :model-value="view == 'unread'"
                        @update:model-value="setQuery({ view: $event ? 'unread' : undefined })"
                    />
                    <FilterChip
                        label="Done"
                        :model-value="view == 'done'"
                        @update:model-value="setQuery({ view: $event ? 'done' : undefined })"
                    />
                </template>
                <ChoicesFilter
                    label="Reason"
                    :choices="reasonChoices"
                    :model-value="reasons"
                    @update:model-value="setQuery({ reason: $event.join(',') || undefined })"
                />
                <ChoicesFilter
                    label="Kind"
                    :choices="kindChoices"
                    :model-value="kinds"
                    @update:model-value="setQuery({ kind: $event.join(',') || undefined })"
                />
            </div>
        </template>
        <template #item="{ item }">
            <NotificationListItem :entry="item" @change="changeState(item, $event)" />
        </template>
        <template #empty>
            <div class="empty text-medium-emphasis">
                <template v-if="isFiltered">
                    <v-icon icon="mdi-filter-off-outline" size="48" />
                    <div>No notification matches the search and the filters.</div>
                    <DefaultButton
                        variant="outlined"
                        @click="setQuery({ reason: undefined, kind: undefined, search: undefined })"
                    >
                        Show all
                    </DefaultButton>
                </template>
                <template v-else>
                    <v-icon :icon="emptyTexts[view].icon" size="48" />
                    <div class="text-body-1 text-high-emphasis">{{ emptyTexts[view].title }}</div>
                    <div>
                        {{ emptyTexts[view].text }}
                        <router-link v-if="view == 'inbox'" to="/notifications/settings" class="text-primary"
                            >Choose what you are notified about</router-link
                        >
                    </div>
                </template>
            </div>
        </template>
    </PaginatedList>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useDisplay } from "vuetify";
import type { NotificationKind, NotificationReason, NotificationState } from "@/gql/graphql";
import PaginatedList from "@/components/PaginatedList.vue";
import FilterChip from "@/components/input/FilterChip.vue";
import ChoicesFilter from "@/components/notification/ChoicesFilter.vue";
import NotificationListItem from "@/components/notification/NotificationListItem.vue";
import { onEvent } from "@/util/eventBus";
import { ItemManager } from "@/util/itemManager";
import { changeEntries, markAllRead, useUnreadCount } from "@/util/notifications/inbox";
import { fetchInbox, type InboxEntry } from "@/util/notifications/inboxApi";
import { entryRoute, kindTexts, reasonTexts } from "@/util/notifications/inboxTexts";
import { type InboxView, parseChoices, parseView, seenUntil, viewStates } from "@/util/notifications/inboxView";
import { usePhone } from "@/util/usePageScroll";
import { withErrorMessage } from "@/util/withErrorMessage";

const route = useRoute();
const router = useRouter();
const { mobile } = useDisplay();
const phone = usePhone();
const { available, arrivals } = useUnreadCount();

const reasonChoices = Object.entries(reasonTexts).map(([value, title]) => ({
    value: value as NotificationReason,
    title
}));
const kindChoices = Object.entries(kindTexts).map(([value, title]) => ({ value: value as NotificationKind, title }));

const emptyTexts: Record<InboxView, { icon: string; title: string; text: string }> = {
    inbox: {
        icon: "mdi-bell-outline",
        title: "Your inbox is empty",
        text: "Here you see what happens in your issues and in everything you watch."
    },
    unread: { icon: "mdi-bell-check-outline", title: "You have read everything", text: "" },
    done: {
        icon: "mdi-check",
        title: "Nothing is done yet",
        text: "Notifications you mark as done move from the inbox to here."
    }
};

const view = computed(() => parseView(route.query.view));
const reasons = computed(() =>
    parseChoices(
        route.query.reason,
        reasonChoices.map(({ value }) => value)
    )
);
const kinds = computed(() =>
    parseChoices(
        route.query.kind,
        kindChoices.map(({ value }) => value)
    )
);
const isFiltered = computed(() => reasons.value.length > 0 || kinds.value.length > 0 || !!route.query.search);

const filter = computed(() => ({
    states: viewStates[view.value],
    ...(reasons.value.length > 0 ? { reasons: reasons.value } : {}),
    ...(kinds.value.length > 0 ? { kinds: kinds.value } : {})
}));

/** The state of the list is in the address, another filter starts at its first page */
function setQuery(change: Record<string, string | undefined>) {
    void router.replace({ query: { ...route.query, page: undefined, ...change } });
}

let loadedAt = new Date();
const hasNew = ref(false);
const reloadDependency = ref(0);

const itemManager = new (class extends ItemManager<InboxEntry, "ID"> {
    protected async fetchItems(
        search: string | undefined,
        _orderBy: unknown,
        count: number,
        page: number
    ): Promise<[InboxEntry[], number]> {
        const start = new Date();
        const result = await fetchInbox({ ...filter.value, search }, count, page * count);
        loadedAt = start;
        hasNew.value = false;
        return result;
    }
})();

watch(arrivals, () => (hasNew.value = true));

function reload() {
    reloadDependency.value++;
}

async function changeState(entry: InboxEntry, state: NotificationState) {
    await withErrorMessage(() => changeEntries([entry.id], state), "Error changing the notification");
    if (entry.state == "DONE" || state == "DONE") {
        reload();
    } else {
        // it stays where it is, also in the list of the unread ones, so that this can be undone
        entry.state = state;
    }
}

/** An issue marks its notifications itself, also if it is opened in another way */
function onOpen(entry: InboxEntry) {
    if (entry.issue == undefined && entry.state == "UNREAD" && entryRoute(entry) != undefined) {
        changeEntries([entry.id], "READ").catch(console.warn);
    }
}

onEvent("mark-all-notifications-read", async () => {
    const shown = itemManager.cachedItems.value?.[0] ?? [];
    const until = seenUntil(
        loadedAt,
        shown.map(({ updatedAt }) => updatedAt)
    );
    await withErrorMessage(() => markAllRead(until), "Error marking the notifications as read");
    reload();
});
</script>
<style scoped lang="scss">
.empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 48px 16px;
    text-align: center;
}
</style>
