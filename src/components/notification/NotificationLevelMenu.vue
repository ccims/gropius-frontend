<template>
    <v-menu
        v-model="open"
        :activator="activator ?? 'parent'"
        :open-on-click="activator == undefined"
        location="bottom end"
        :close-on-content-click="false"
        width="360"
        max-width="calc(100vw - 16px)"
    >
        <v-sheet color="surface-elevated-3" rounded="lger" class="menu pa-2">
            <div class="d-flex align-center ga-1 text-subtitle-2 px-4 pt-2 pb-1">
                Notifications
                <HelpTip>
                    <template v-if="isSync">
                        You are always notified about problems of a sync you are responsible for, unless you choose
                        Ignore.
                    </template>
                    <template v-else>
                        You are always notified about mentions, assignments and issues you created or take part in,
                        unless you choose Ignore.
                    </template>
                </HelpTip>
            </div>
            <v-list class="levels pa-0" role="radiogroup" :aria-label="heading">
                <v-list-item
                    v-for="choice in levelChoices(setting)"
                    :key="choice.level ?? 'default'"
                    :title="choice.title"
                    :active="isShownActive(choice)"
                    :disabled="saving"
                    color="primary"
                    rounded="lger"
                    class="py-2"
                    role="radio"
                    :aria-checked="isShownActive(choice)"
                    @click="choose(choice)"
                >
                    <template #prepend>
                        <v-icon :icon="choice.icon" />
                    </template>
                    <div v-if="choice.description != ''" class="text-body-2 text-medium-emphasis">
                        {{ choice.description }}
                    </div>
                    <template #append>
                        <v-icon :icon="isShownActive(choice) ? 'mdi-check' : 'mdi-blank'" size="small" class="ml-2" />
                    </template>
                </v-list-item>
            </v-list>
            <div v-if="choosesTopics" role="group" aria-label="Topics" class="pl-10 pr-2 pb-2">
                <v-checkbox
                    v-for="topic in topicsOf(setting.target.kind)"
                    :key="topic"
                    v-model="topics"
                    :value="topic"
                    :label="notificationTopicNames[topic]"
                    hide-details
                />
                <div class="d-flex justify-end">
                    <DefaultButton
                        variant="tonal"
                        :disabled="topics.length == 0"
                        :loading="saving"
                        @click="save('CUSTOM', topics)"
                    >
                        Apply
                    </DefaultButton>
                </div>
            </div>
            <slot name="append" />
        </v-sheet>
    </v-menu>
</template>
<script setup lang="ts">
import type { NotificationLevel, NotificationTopic } from "@/gql/graphql";
import {
    type LevelChoice,
    levelChoices,
    type NotificationSetting,
    notificationTopicNames,
    topicsOf
} from "@/util/notifications/notificationSettings";
import { useSaveNotificationSetting } from "@/util/useNotificationSetting";
import HelpTip from "@/components/HelpTip.vue";
import { computed, type PropType, ref, watch } from "vue";

/** The menu to choose what the user is notified about for a node */
const props = defineProps({
    setting: {
        type: Object as PropType<NotificationSetting>,
        required: true
    },
    /** The selector of the element the menu is shown at and that does not open it, by default its parent opens it */
    activator: {
        type: String,
        required: false
    }
});

const { save: saveSetting, saving } = useSaveNotificationSetting();

const heading = computed(() => `Notifications for ${props.setting.target.name}`);
const isSync = computed(() => ["IMS", "IMS_PROJECT"].includes(props.setting.target.kind));
const open = defineModel<boolean>({ default: false });
/** Custom is only saved together with the topics */
const choosesTopics = ref(false);
const topics = ref<NotificationTopic[]>([]);

watch(open, () => {
    choosesTopics.value = props.setting.ownLevel == "CUSTOM";
    topics.value = choosesTopics.value ? [...props.setting.topics] : [];
});

function isShownActive({ level, active }: LevelChoice): boolean {
    return choosesTopics.value ? level == "CUSTOM" : active;
}

async function choose({ level }: LevelChoice) {
    choosesTopics.value = level == "CUSTOM";
    if (level != "CUSTOM") {
        await save(level);
    }
}

async function save(level: NotificationLevel | null, topics?: NotificationTopic[]) {
    if (await saveSetting(props.setting.target.id, level, topics)) {
        open.value = false;
    }
}
</script>
<style scoped lang="scss">
.menu {
    overflow-y: auto;
    // the page behind it must not scroll, the menu would move with it
    overscroll-behavior: contain;
}

.levels {
    background: transparent;
}
</style>
