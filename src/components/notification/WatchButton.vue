<template>
    <v-btn
        v-if="setting != undefined"
        :icon="compact"
        :variant="compact ? 'text' : 'tonal'"
        :height="compact ? undefined : 40"
        :rounded="compact ? undefined : 'xl'"
        :aria-label="description"
        aria-haspopup="dialog"
        class="flex-0-0"
    >
        <v-icon :icon="notificationLevelInfos[setting.level].icon" :start="!compact" />
        <template v-if="!compact">{{ label }}</template>
        <v-tooltip activator="parent" location="bottom" max-width="300">{{ description }}</v-tooltip>
        <NotificationLevelMenu :setting="setting">
            <template #append>
                <v-divider class="my-1" />
                <v-list class="pa-0" bg-color="transparent">
                    <v-list-item
                        :to="{ name: 'notification-settings' }"
                        title="All notification settings"
                        prepend-icon="mdi-cog"
                        rounded="lger"
                    />
                </v-list>
            </template>
        </NotificationLevelMenu>
    </v-btn>
</template>
<script setup lang="ts">
import { inheritedFromText, levelText, notificationLevelInfos } from "@/util/notifications/notificationSettings";
import { useNotificationSetting } from "@/util/useNotificationSetting";
import { computed } from "vue";
import NotificationLevelMenu from "./NotificationLevelMenu.vue";

/** Shows and changes what the user is notified about for a component, project, IMS or IMS project */
const props = defineProps({
    target: {
        type: String,
        required: true
    },
    compact: {
        type: Boolean,
        default: false
    }
});

const { setting } = useNotificationSetting(() => props.target);

const label = computed(
    () => ({ PARTICIPATING: "Watch", ALL: "Watching", CUSTOM: "Watching", IGNORE: "Ignored" })[setting.value!.level]
);
const description = computed(() => {
    const from = inheritedFromText(setting.value!);
    return `Notifications: ${levelText(setting.value!)}${from == undefined ? "" : `, ${from}`}`;
});
</script>
