<template>
    <nav class="mobile-navigation" :class="{ 'mobile-navigation--vertical': vertical }" aria-label="Areas">
        <router-link
            v-for="area in mainAreas"
            :key="area.path"
            :to="area.path"
            class="entry"
            :class="{ 'entry--active': area == currentArea }"
            :aria-current="area == currentArea ? 'page' : undefined"
            @click="onAreaClick(area)"
        >
            <span class="pill"><v-icon :icon="area.icon" /></span>
            <span class="text-caption">{{ area.name }}</span>
        </router-link>
        <button
            type="button"
            class="entry"
            :class="{ 'entry--active': currentArea == undefined }"
            aria-haspopup="dialog"
            :aria-expanded="showMore"
            :aria-label="unread > 0 ? `More, ${unreadText(unread)}` : undefined"
            @click="showMore = true"
        >
            <span class="pill">
                <v-badge :model-value="unread > 0" :content="unreadCountText(unread)" color="warning">
                    <v-icon icon="mdi-menu" />
                </v-badge>
            </span>
            <span class="text-caption">More</span>
        </button>
        <!-- the page stays where it is, blocking its scrolling would move the header and this bar -->
        <v-bottom-sheet v-model="showMore" scroll-strategy="none" aria-label="More">
            <v-sheet color="surface-elevated-3" class="more pa-2">
                <v-list class="area-list pa-0">
                    <v-list-item
                        v-if="available"
                        title="Notifications"
                        to="/notifications"
                        :active="route.path == '/notifications'"
                        rounded="lger"
                        min-height="56"
                        @click="showMore = false"
                    >
                        <template #prepend>
                            <v-icon icon="mdi-bell-outline" />
                        </template>
                        <template v-if="unread > 0" #append>
                            <v-badge :content="unreadCountText(unread)" color="warning" inline />
                        </template>
                    </v-list-item>
                    <v-list-item
                        v-for="area in moreAreas"
                        :key="area.path"
                        :title="area.name"
                        :to="area.path"
                        rounded="lger"
                        min-height="56"
                        @click="showMore = false"
                    >
                        <template #prepend>
                            <v-icon :icon="area.icon" />
                        </template>
                    </v-list-item>
                </v-list>
                <v-divider class="my-2" />
                <AccountSettings v-model:light-mode="lightMode" />
            </v-sheet>
        </v-bottom-sheet>
    </nav>
</template>
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useDisplay } from "vuetify";
import { type Area, areaOf, useAreas } from "@/util/areas";
import { useUnreadCount } from "@/util/notifications/inbox";
import { unreadCountText, unreadText } from "@/util/notifications/inboxTexts";
import AccountSettings from "./AccountSettings.vue";

/** The areas of Gropius on phones, at the lower edge or, in landscape, at the left one */
defineProps({
    vertical: {
        type: Boolean,
        default: false
    }
});

const lightMode = defineModel<boolean>("lightMode", { required: true });

const route = useRoute();
const areas = useAreas();
/** The header has no room for a bell, and "More" is visible on every page */
const { count: unread, available } = useUnreadCount();
const { width } = useDisplay();
/** Five entries need 72px each for their names, on narrower screens the IMSs are below "More" */
const mainPaths = computed(() => ["/", "/projects", "/components", ...(width.value >= 360 ? ["/imss"] : [])]);
const mainAreas = computed(() =>
    mainPaths.value.flatMap((path) => areas.value.find((area) => area.path == path) ?? [])
);
const moreAreas = computed(() => areas.value.filter((area) => !mainPaths.value.includes(area.path)));
const currentArea = computed(() => areaOf(mainAreas.value, route.path));

const showMore = ref(false);
watch(
    () => route.fullPath,
    () => (showMore.value = false)
);

function onAreaClick(area: Area) {
    if (route.path == area.path) {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
}
</script>
<style scoped lang="scss">
.mobile-navigation {
    display: flex;
    justify-content: space-around;
}

.mobile-navigation--vertical {
    flex-direction: column;
    justify-content: flex-start;
    gap: 4px;
}

.entry {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    min-width: 0;
    min-height: 52px;
    padding: 0;
    border: none;
    background: none;
    color: rgb(var(--v-theme-on-surface-variant));
    text-decoration: none;
}

.mobile-navigation--vertical .entry {
    flex: 0 0 auto;
}

.pill {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 32px;
    border-radius: 16px;
    transition: background-color 0.2s;
}

.entry:active .pill {
    background: rgba(var(--v-theme-on-surface), 0.1);
}

.entry--active {
    color: rgb(var(--v-theme-on-surface));

    .pill {
        background: rgb(var(--v-theme-secondary-container)) !important;
        color: rgb(var(--v-theme-on-secondary-container));
    }
}

.area-list {
    background: transparent;
}

.more {
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-bottom: calc(8px + env(safe-area-inset-bottom)) !important;
    border-radius: 16px 16px 0 0;
}
</style>
