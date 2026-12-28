<template>
    <template v-if="setting != undefined">
        <v-divider class="mx-2" />
        <EditableCompartment name="Notifications" :editable="false">
            <template #display>
                <div class="pr-2 pb-2">
                    <div class="text-body-2 mb-3">
                        {{ issueSettingSummary(setting) }}
                        <HelpTip class="ml-1" :text="issueSettingText(setting)" />
                    </div>
                    <div class="d-flex flex-wrap ga-2">
                        <DefaultButton
                            v-for="button in buttons"
                            :key="button.text"
                            variant="tonal"
                            :prepend-icon="button.icon"
                            :disabled="saving"
                            @click="save(issue, button.level)"
                        >
                            {{ button.text }}
                        </DefaultButton>
                    </div>
                </div>
            </template>
        </EditableCompartment>
    </template>
</template>
<script setup lang="ts">
import EditableCompartment from "@/components/EditableCompartment.vue";
import HelpTip from "@/components/HelpTip.vue";
import { issueSettingSummary, issueSettingText } from "@/util/notifications/notificationSettings";
import { useNotificationSetting } from "@/util/useNotificationSetting";
import { computed } from "vue";

const props = defineProps({
    /** The id of the issue */
    issue: {
        type: String,
        required: true
    }
});

const { setting, save, saving } = useNotificationSetting(() => props.issue);

const buttons = computed(() => {
    const own = setting.value!.ownLevel;
    return [
        own == "ALL"
            ? { text: "Unsubscribe", icon: "mdi-eye-minus", level: null }
            : { text: "Subscribe", icon: "mdi-eye", level: "ALL" as const },
        own == "IGNORE"
            ? { text: "Unmute", icon: "mdi-eye-outline", level: null }
            : { text: "Mute", icon: "mdi-eye-off", level: "IGNORE" as const }
    ];
});
</script>
