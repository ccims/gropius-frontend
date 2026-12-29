import type { NotificationLevel, NotificationTopic } from "@/gql/graphql";
import {
    fetchNotificationSetting,
    type NotificationSetting,
    saveNotificationSetting,
    settingsVersion
} from "@/util/notifications/notificationSettings";
import { pushErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref } from "vue";

/**
 * What the current user is notified about for a node. Undefined while it is loading, if it cannot be loaded, and if the
 * backend has no notifications: what belongs to it is not shown then.
 */
export function useNotificationSetting(target: () => string | undefined) {
    const loaded = computedAsync<NotificationSetting | null>(async () => {
        settingsVersion.value;
        const id = target();
        if (id == undefined) {
            return null;
        }
        try {
            return await fetchNotificationSetting(id);
        } catch (error) {
            console.error(error);
            return null;
        }
    }, null);
    const setting = computed(() => (loaded.value?.target.id == target() ? loaded.value : undefined));
    return { setting, ...useSaveNotificationSetting() };
}

export function useSaveNotificationSetting() {
    const saving = ref(false);
    /** Shows an error message if it fails, and returns whether it was saved */
    async function save(target: string, level: NotificationLevel | null, topics?: NotificationTopic[]) {
        saving.value = true;
        try {
            await saveNotificationSetting(target, level, topics);
            return true;
        } catch (error) {
            console.error(error);
            pushErrorMessage("Error saving the notification setting");
            return false;
        } finally {
            saving.value = false;
        }
    }
    return { save, saving };
}
