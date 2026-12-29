<script setup lang="ts">
import { computed, type PropType } from "vue";
import BaseLayout, { type TabSegment, type TitleSegment } from "@/components/BaseLayout.vue";
import NotFound from "@/components/NotFound.vue";
import type { SideBarItem } from "@/components/SideBar.vue";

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
    },
    /** See BaseLayout */
    watchTarget: {
        type: String,
        required: false
    },
    dataPresent: {
        type: Boolean
    },
    evaluating: {
        type: Boolean
    }
});

// while loading, the segments that need the data have no name yet
const loadingTitleSegments = computed(() =>
    props.titleSegments.filter((segment) => !("name" in segment) || segment.name.length > 0)
);
</script>

<template>
    <BaseLayout
        v-if="dataPresent"
        :title-segments="titleSegments"
        :tabs="tabs"
        :right-sidebar-items="rightSidebarItems"
        :left-sidebar-items="leftSidebarItems"
        :watch-target="watchTarget"
    >
        <template #content>
            <slot name="content"></slot>
        </template>
    </BaseLayout>
    <BaseLayout v-else-if="evaluating" :title-segments="loadingTitleSegments">
        <template #content>
            <div class="d-flex justify-center align-center h-100" role="status" aria-label="Loading">
                <v-progress-circular indeterminate color="primary" />
            </div>
        </template>
    </BaseLayout>
    <BaseLayout v-else :title-segments="loadingTitleSegments">
        <template #content>
            <NotFound />
        </template>
    </BaseLayout>
</template>

<style scoped lang="scss"></style>
