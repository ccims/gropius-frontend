import type { NotificationState } from "@/gql/graphql";
import { useAppStore } from "@/store/app";
import { onLogout } from "@/util/onLogout";
import { isSchemaMismatch } from "@/util/sync/syncApi";
import { useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { computed, watch } from "vue";
import { fetchUnreadCount, markAllEntriesRead, markIssueEntriesRead, updateEntries } from "./inboxApi";
import { createUnreadCount } from "./unreadCount";

const REFRESH_INTERVAL_MS = 60 * 1000;

const unread = createUnreadCount(async () => {
    if (!(await useAppStore().isLoggedIn())) {
        throw new Error("Not logged in");
    }
    return await fetchUnreadCount();
}, isSchemaMismatch);
onLogout(unread.reset);

/** The number of unread notifications, `available` is false if the backend has none */
export function useUnreadCount() {
    return { count: unread.count, available: unread.available, refreshes: unread.refreshes };
}

/** Keeps the number up to date while somebody is logged in and looks at the page. For the app, once. */
export function useUnreadCountUpdates() {
    const store = useAppStore();
    const visibility = useDocumentVisibility();
    const active = computed(() => store.user != undefined && visibility.value == "visible");
    const { pause, resume } = useIntervalFn(unread.refresh, REFRESH_INTERVAL_MS, { immediate: false });
    watch(
        active,
        (active) => {
            if (active) {
                void unread.refresh();
                resume();
            } else {
                pause();
            }
        },
        { immediate: true }
    );
}

export async function changeEntries(ids: string[], state: NotificationState): Promise<void> {
    unread.set(await updateEntries(ids, state));
}

export async function markAllRead(until: Date): Promise<void> {
    unread.set(await markAllEntriesRead(until));
}

/** For an issue the user looks at. Never fails, it is not what the user came for. */
export async function markIssueRead(issue: string): Promise<void> {
    if (unread.available.value == undefined) {
        await unread.refresh();
    }
    if (!unread.available.value) {
        return;
    }
    try {
        unread.set(await markIssueEntriesRead(issue));
    } catch (error) {
        console.warn(error);
    }
}
