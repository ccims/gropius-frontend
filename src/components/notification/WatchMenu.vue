<template>
    <NotificationLevelMenu v-model="open" :setting="setting" :activator="activator">
        <template #append>
            <v-divider class="my-1" />
            <v-list class="more pa-0">
                <v-list-item
                    :to="{ name: 'notification-settings' }"
                    title="All notification settings"
                    prepend-icon="mdi-cog"
                    rounded="lger"
                />
            </v-list>
        </template>
    </NotificationLevelMenu>
</template>
<script setup lang="ts">
import type { NotificationSetting } from "@/util/notifications/notificationSettings";
import type { PropType } from "vue";
import NotificationLevelMenu from "./NotificationLevelMenu.vue";

/** The menu to choose what to be notified about for the node a page is about, with a link to all settings */
defineProps({
    setting: {
        type: Object as PropType<NotificationSetting>,
        required: true
    },
    /** See NotificationLevelMenu */
    activator: {
        type: String,
        required: false
    }
});

const open = defineModel<boolean>({ default: false });
</script>
<style scoped>
.more {
    background: transparent;
}
</style>
