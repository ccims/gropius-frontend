<template>
    <div v-if="horizontal" class="horizontal mobile-strip">
        <template v-for="(item, index) in items.flat()" :key="index">
            <SideBarButton
                v-if="'name' in item"
                :icon="item.icon"
                :text="item.name"
                :color="item.color"
                :to="item.to"
                :disabled="item.disabled"
                class="horizontal-item"
            />
        </template>
    </div>
    <div v-else class="d-flex flex-column">
        <div v-for="(itemGroup, idx) in items" :key="idx" class="d-flex flex-column align-center w-100">
            <div v-if="idx > 0" class="mx-3 mb-3 mt-1 align-self-stretch">
                <v-divider></v-divider>
            </div>
            <div
                v-for="(item, index) in itemGroup"
                :key="index"
                class="sidebar-item mb-2 d-flex align-center justify-center"
            >
                <SideBarButton
                    v-if="'name' in item"
                    :icon="item.icon"
                    :text="item.name"
                    :color="item.color"
                    :to="item.to"
                    :disabled="item.disabled"
                ></SideBarButton>
                <FAB
                    v-else
                    :color="`${item.color}-container`"
                    elevation="0"
                    :disabled="item.disabled"
                    @click="item.onClick"
                >
                    <v-icon class="fab-icon" :icon="item.icon" />
                    <v-tooltip v-if="item.description" activator="parent" location="bottom">{{
                        item.description
                    }}</v-tooltip>
                </FAB>
            </div>
        </div>
    </div>
</template>
<script lang="ts">
import type { RouteLocationRaw } from "vue-router";

export interface BaseSideBarItem {
    color?: string;
    icon: string;
    disabled?: boolean;
}

export interface FABSideBarItem extends BaseSideBarItem {
    description?: string;
    onClick: () => void;
}

export interface IconSideBarItem extends BaseSideBarItem {
    name: string;
    to: RouteLocationRaw;
    exact?: boolean;
}

export type SideBarItem = FABSideBarItem | IconSideBarItem;

/** The first action that is allowed, it is always visible on small screens */
export function directActionOf(items: SideBarItem[][]): FABSideBarItem | undefined {
    return items.flat().find((item): item is FABSideBarItem => !item.disabled && "onClick" in item);
}

export function itemName(item: SideBarItem): string {
    return ("name" in item ? item.name : item.description) ?? "Action";
}
</script>
<script setup lang="ts">
import type { PropType } from "vue";
import SideBarButton from "./SideBarButton.vue";

const props = defineProps({
    items: {
        type: Array as PropType<SideBarItem[][]>,
        default: () => []
    },
    /** One row for the lower edge of small screens instead of a column, only for items with a name */
    horizontal: {
        type: Boolean,
        default: false
    }
});
</script>
<style scoped>
.horizontal {
    /* centered as long as everything fits */
    justify-content: safe center;
    gap: 8px;
}

.horizontal-item {
    flex: 1 0 auto;
    min-width: 56px;
    max-width: 120px;
}

.fab-icon {
    --v-icon-size-multiplier: 1;
}
</style>
