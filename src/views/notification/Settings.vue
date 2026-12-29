<template>
    <div class="pa-4 h-100 overflow-y-auto">
        <DetailCompartment>
            <div class="d-flex align-center ga-1 text-h6 mb-4">
                Your settings
                <HelpTip>
                    By default you are notified about what concerns you: mentions, assignments, issues you created or
                    take part in, and problems of a sync you are responsible for. Choose more or less with the eye at
                    the top of a component, project, IMS or IMS project, or in the details of an issue. Components
                    follow their projects, but not if these are ignored, and IMS projects follow their IMS.
                </HelpTip>
            </div>
            <p v-if="unavailable" class="text-medium-emphasis">This backend does not support notifications.</p>
            <template v-else>
                <v-text-field
                    v-model="search"
                    label="Search"
                    prepend-inner-icon="mdi-magnify"
                    clearable
                    hide-details
                    class="mb-2"
                />
                <div v-if="failed" class="d-flex flex-wrap align-center ga-3 text-medium-emphasis" role="alert">
                    The settings could not be loaded.
                    <DefaultButton variant="outlined" @click="load">Try again</DefaultButton>
                </div>
                <div v-else-if="settings == undefined" class="text-medium-emphasis">Loading...</div>
                <div v-else-if="settings.length == 0" class="text-medium-emphasis">
                    {{ searchText == "" ? "You have no settings of your own yet." : "No settings found" }}
                </div>
                <template v-for="(setting, index) in settings" :key="setting.target.id">
                    <v-divider v-if="index > 0" />
                    <div class="setting d-flex flex-wrap align-center ga-2 py-2">
                        <v-icon
                            :icon="placeKindInfos[setting.target.kind].icon"
                            color="primary"
                            class="flex-0-0"
                            aria-hidden="true"
                        />
                        <div class="place">
                            <component
                                :is="placeRoute(setting.target) == undefined ? 'span' : 'router-link'"
                                :to="placeRoute(setting.target)"
                                class="name"
                                >{{ setting.target.name }}</component
                            >
                            <div class="text-body-2 text-medium-emphasis">
                                {{ placeKindInfos[setting.target.kind].name }}
                                <template v-if="setting.target.parent"> in {{ setting.target.parent.name }}</template>
                            </div>
                        </div>
                        <div class="d-flex align-center ml-auto actions">
                            <DefaultButton
                                variant="tonal"
                                append-icon="mdi-menu-down"
                                aria-haspopup="dialog"
                                :aria-label="`${levelText(setting)}, change for ${setting.target.name}`"
                                class="level"
                            >
                                <template #prepend>
                                    <v-icon :icon="notificationLevelInfos[setting.level].icon" />
                                </template>
                                <span class="text-truncate">{{ levelText(setting) }}</span>
                                <NotificationLevelMenu :setting="setting" />
                            </DefaultButton>
                            <IconButton
                                class="ml-1"
                                :aria-label="`Remove the setting for ${setting.target.name}`"
                                :disabled="saving"
                                @click="save(setting.target.id, null)"
                            >
                                <v-icon icon="mdi-close" />
                                <v-tooltip activator="parent" location="bottom">Remove, use the default</v-tooltip>
                            </IconButton>
                        </div>
                    </div>
                </template>
                <v-pagination v-if="pageCount > 1" v-model="page" :length="pageCount" class="mt-2" />
            </template>
        </DetailCompartment>
    </div>
</template>
<script setup lang="ts">
import DetailCompartment from "@/components/DetailCompartment.vue";
import HelpTip from "@/components/HelpTip.vue";
import NotificationLevelMenu from "@/components/notification/NotificationLevelMenu.vue";
import {
    fetchNotificationSettings,
    levelText,
    notificationLevelInfos,
    type NotificationSetting,
    placeKindInfos,
    placeRoute,
    settingsVersion
} from "@/util/notifications/notificationSettings";
import { useSaveNotificationSetting } from "@/util/useNotificationSetting";
import { refDebounced } from "@vueuse/core";
import { computed, ref, shallowRef, watch } from "vue";

const pageSize = 25;

const search = ref<string | null>("");
const searchText = refDebounced(
    computed(() => search.value?.trim() ?? ""),
    250
);
const page = ref(1);
const settings = shallowRef<NotificationSetting[]>();
const totalCount = ref(0);
const unavailable = ref(false);
const failed = ref(false);
const pageCount = computed(() => Math.ceil(totalCount.value / pageSize));

const { save, saving } = useSaveNotificationSetting();

let lastRequest = 0;

async function load() {
    const request = ++lastRequest;
    try {
        const result = await fetchNotificationSettings(searchText.value, pageSize, (page.value - 1) * pageSize);
        if (request != lastRequest) {
            return;
        }
        failed.value = false;
        unavailable.value = result == null;
        settings.value = result?.nodes ?? [];
        totalCount.value = result?.totalCount ?? 0;
        // the last one of a page was removed
        page.value = Math.min(page.value, Math.max(1, pageCount.value));
    } catch (error) {
        console.error(error);
        if (request == lastRequest) {
            failed.value = true;
            settings.value = undefined;
        }
    }
}

watch(searchText, () => (page.value = 1));
watch([searchText, page, settingsVersion], load, { immediate: true });
</script>
<style scoped>
.place {
    flex: 1 1 180px;
    min-width: 0;
    overflow-wrap: anywhere;
}

.name {
    color: inherit;
    text-decoration: none;
}

a.name {
    color: rgb(var(--v-theme-primary));
}

.actions {
    min-width: 0;
}

.level {
    min-width: 0;
    max-width: min(320px, calc(100vw - 120px));
}

.level :deep(.v-btn__content) {
    min-width: 0;
}
</style>
