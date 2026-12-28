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
        <WatchMenu :setting="setting" />
    </v-btn>
</template>
<script setup lang="ts">
import { notificationLevelInfos, settingDescription } from "@/util/notifications/notificationSettings";
import { useNotificationSetting } from "@/util/useNotificationSetting";
import { computed } from "vue";
import WatchMenu from "./WatchMenu.vue";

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
const description = computed(() => settingDescription(setting.value!));
</script>
