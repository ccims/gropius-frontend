<template>
    <router-link v-if="segments.length == 1 && 'name' in segments[0]" :to="segments[0].path" class="title">
        <span class="name text-subtitle-1 text-primary">{{ segments[0].name }}</span>
    </router-link>
    <button v-else type="button" class="title" :aria-label="`${currentName}, show path`" aria-haspopup="menu">
        <v-icon v-if="'icon' in segments[0]" :icon="segments[0].icon" color="primary" />
        <span class="names text-primary">
            <span v-if="parentNames != ''" class="text-caption text-ellipsis d-block">{{ parentNames }}</span>
            <span class="name text-subtitle-2" :class="{ 'name--single-line': parentNames != '' }">{{
                currentName
            }}</span>
        </span>
        <v-icon icon="mdi-menu-down" size="small" color="primary" class="ml-n1" />
        <v-menu activator="parent" location="bottom">
            <!-- names that are too long for the header can be read here -->
            <v-list rounded="lger" class="pa-2" bg-color="surface-elevated-3">
                <v-list-item
                    v-for="(segment, index) in segments"
                    :key="index"
                    :to="segment.path"
                    :active="false"
                    :title="'name' in segment ? segment.name : overviewName(segment)"
                    :prepend-icon="'icon' in segment ? segment.icon : 'mdi-subdirectory-arrow-right'"
                    :style="{ paddingInlineStart: `${16 + Math.max(0, index - 1) * 16}px` }"
                />
            </v-list>
        </v-menu>
    </button>
</template>
<script setup lang="ts">
import { computed, type PropType } from "vue";
import { useRouter } from "vue-router";
import type { TitleSegment } from "../BaseLayout.vue";

const props = defineProps({
    segments: {
        type: Array as PropType<TitleSegment[]>,
        required: true
    }
});

const router = useRouter();

const names = computed(() => props.segments.flatMap((segment) => ("name" in segment ? [segment.name] : [])));
const currentName = computed(() => names.value.at(-1) ?? "");
const parentNames = computed(() => names.value.slice(0, -1).join(" / "));

/** On desktop an icon stands for the list everything else is in, here there is room for its name */
function overviewName(segment: TitleSegment): string {
    const [root] = router.resolve(segment.path).path.split("/").filter(Boolean);
    const overviewNames: Record<string, string> = {
        components: "Components",
        projects: "Projects",
        imss: "IMSs",
        templates: "Templates",
        notifications: "Notifications"
    };
    return overviewNames[root] ?? "Overview";
}
</script>
<style scoped lang="scss">
.title {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: 44px;
    padding: 0;
    border: none;
    background: none;
    color: inherit;
    text-align: start;
    text-decoration: none;

    :deep(.v-icon) {
        flex: 0 0 auto;
    }
}

.names {
    min-width: 0;
}

.name--single-line {
    -webkit-line-clamp: 1 !important;
}

.name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-height: 1.3 !important;
    overflow-wrap: anywhere;
}
</style>
