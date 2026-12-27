<template>
    <div class="root h-100 w-100 d-flex flex-column" :class="{ 'root--mobile': mobile, 'root--xs': xs }">
        <div v-if="mobile" class="mobile-header">
            <router-link to="/" class="mobile-logo" aria-label="Gropius">
                <img src="@/assets/logo.svg" width="36" alt="" />
            </router-link>
            <slot name="header-title">
                <MobileTitlePath :segments="titleSegments" class="mobile-title" />
            </slot>
            <div class="mobile-tabs">
                <slot name="header-content">
                    <LayoutTabs v-if="tabs.length > 0" :tabs="tabs" class="mobile-strip" />
                </slot>
            </div>
            <MobileActions :items="rightSidebarItems">
                <template v-if="$slots['right-bar']" #default>
                    <slot name="right-bar" />
                </template>
            </MobileActions>
            <MobileAccountMenu v-model:light-mode="lightMode" />
        </div>
        <div v-else class="header d-flex align-center my-2">
            <div class="ml-5">
                <router-link to="/">
                    <DefaultButton class="d-flex" variant="text" icon size="small">
                        <img src="@/assets/logo.svg" width="40" />
                    </DefaultButton>
                </router-link>
            </div>
            <slot name="header-title">
                <div v-for="(segment, index) in titleSegments" :key="index" class="d-flex align-center">
                    <span v-if="index != 0" class="text-h6">/</span>
                    <router-link :to="segment.path" class="header-title-link">
                        <DefaultButton variant="text" class="px-1" min-width="0" rounded="lger">
                            <span v-if="'name' in segment" class="text-h6">{{ segment.name }}</span>
                            <v-icon v-else :icon="segment.icon" size="large" />
                        </DefaultButton>
                    </router-link>
                </div>
            </slot>
            <slot name="header-content">
                <LayoutTabs v-if="tabs.length > 0" :tabs="tabs" class="ml-5" />
            </slot>
            <v-spacer />
            <div class="mr-5 d-flex">
                <v-btn icon variant="tonal" size="small" @click="lightMode = !lightMode">
                    <v-icon :icon="lightMode ? 'mdi-weather-sunny' : 'mdi-weather-night'" size="large" />
                    <v-tooltip activator="parent" location="bottom"> Toggle light/dark mode </v-tooltip>
                </v-btn>
                <v-btn v-if="store.user != undefined" icon size="small" variant="text" class="ml-3 avatar-button">
                    <img :src="store.user.avatar" class="avatar rounded-circle" />
                    <v-menu activator="parent" :close-on-content-click="false">
                        <AccountCard :user="store.user" />
                    </v-menu>
                </v-btn>
            </div>
        </div>
        <div class="main h-0 d-flex flex-grow-1" :class="{ 'mb-3': !mobile }">
            <div v-if="!mobile || (!xs && hasLeftBar)" class="left-bar">
                <slot name="left-bar">
                    <SideBar :items="leftSidebarItems" class="w-100" />
                </slot>
            </div>
            <!-- the content has to keep its place in the template, or rotating the device would reset the page -->
            <v-sheet color="surface" class="content h-100 w-0 overflow-hidden flex-grow-1" rounded="xl">
                <slot name="content"></slot>
            </v-sheet>
            <div v-if="!mobile" class="right-bar">
                <slot name="right-bar">
                    <SideBar :items="rightSidebarItems" class="w-100" />
                </slot>
            </div>
        </div>
        <div v-if="xs && hasLeftBar" class="bottom-bar">
            <slot name="left-bar">
                <SideBar :items="leftSidebarItems" horizontal />
            </slot>
        </div>
        <div
            v-if="!mobile && (store.legalInformation?.length ?? 0) > 0"
            class="d-flex justify-end mr-3 mt-n2 mb-1 ga-3"
        >
            <RouterLink
                v-for="info in store.legalInformation"
                :key="info.id"
                :to="{
                    name: 'legal-information',
                    params: { legalInformation: info.id }
                }"
                class="text-decoration-none text-medium-emphasis text-caption"
            >
                {{ info.label }}
            </RouterLink>
        </div>
    </div>
    <ErrorSnackbar :class="{ 'snackbar--mobile': mobile, 'snackbar--raised': xs && hasLeftBar }" />
</template>
<script setup lang="ts">
import { useLocalStorage } from "@vueuse/core";
import { computed, type PropType, useSlots, watch } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { useDisplay, useTheme } from "vuetify";
import SideBar, { type SideBarItem } from "./SideBar.vue";
import ErrorSnackbar from "./ErrorSnackbar.vue";
import { useAppStore } from "@/store/app";
import AccountCard from "./AccountCard.vue";
import LayoutTabs from "./layout/LayoutTabs.vue";
import MobileAccountMenu from "./layout/MobileAccountMenu.vue";
import MobileActions from "./layout/MobileActions.vue";
import MobileTitlePath from "./layout/MobileTitlePath.vue";

export type TitleSegment = {
    path: RouteLocationRaw;
} & (
    | {
          name: string;
      }
    | {
          icon: string;
      }
);
export interface TabSegment {
    name: string;
    path: RouteLocationRaw;
}

const props = defineProps({
    titleSegments: {
        type: Array as PropType<TitleSegment[]>,
        default: () => [{ name: "Gropius", path: "/" }]
    },
    tabs: {
        type: Array as PropType<TabSegment[]>,
        default: () => []
    },
    leftSidebarItems: {
        type: Array as PropType<SideBarItem[][]>,
        default: () => []
    },
    rightSidebarItems: {
        type: Array as PropType<SideBarItem[][]>,
        default: () => []
    }
});

const theme = useTheme();
const lightMode = useLocalStorage("gropiusFrontend__lightMode", true);
const store = useAppStore();

const slots = useSlots();
/** On small screens the actions of the right bar and the account are in the header, and the left bar only exists if needed */
const { mobile, xs } = useDisplay();
const hasLeftBar = computed(
    () => slots["left-bar"] != undefined || props.leftSidebarItems.some((group) => group.length > 0)
);

watch(lightMode, (value) => theme.change(value ? "light" : "dark"), { immediate: true });
</script>
<style scoped lang="scss">
@use "@/styles/settings.scss";

.root {
    background: rgb(var(--v-theme-surface-container));
}

.left-bar,
.right-bar,
.side-bar-width {
    width: settings.$side-bar-width;
}

.left-bar,
.right-bar {
    height: 100%;
}

.avatar-button :deep(.v-btn__content),
.avatar {
    width: calc(var(--v-btn-height) + 12px);
    height: calc(var(--v-btn-height) + 12px);
}

.text-ellipsis {
    max-width: 100%;
}

.header-title-link {
    text-decoration-line: none;
}

.root--mobile {
    padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);

    .mobile-header {
        display: flex;
        align-items: center;
        gap: 0 4px;
        padding-block: 4px;
        padding-inline: 8px;
    }

    .mobile-logo {
        display: flex;
        flex: 0 0 auto;
        padding: 4px;
    }

    .mobile-title {
        flex: 0 1 auto;
        max-width: 40%;
    }

    .mobile-tabs {
        flex: 1 1 0;
        min-width: 0;
    }

    .left-bar {
        overflow-y: auto;
        scrollbar-width: none;
    }

    .content {
        border-radius: 16px 16px 0 0 !important;
    }
}

// Vuetify's variable for what a layout keeps free: the message must not cover the navigation
.snackbar--mobile {
    --covered-height: calc(100dvh - var(--visual-viewport-height, 100dvh) - var(--visual-viewport-top, 0px));
    --v-layout-bottom: calc(env(safe-area-inset-bottom) + var(--covered-height));
}

.snackbar--raised {
    --v-layout-bottom: calc(60px + env(safe-area-inset-bottom) + var(--covered-height));
}

.root--xs {
    // the tabs get their own row
    .mobile-header {
        flex-wrap: wrap;
    }

    .mobile-title {
        flex: 1 1 0;
        min-width: 0;
        max-width: none;
    }

    .mobile-tabs {
        order: 1;
        flex: 1 0 100%;
        margin-inline: -8px;
    }

    .bottom-bar {
        flex: 0 0 auto;
        padding-top: 4px;
    }
}
</style>
