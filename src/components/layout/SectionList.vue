<template>
    <nav class="pa-2" aria-label="Sections">
        <v-list class="section-list pa-0">
            <template v-for="(group, groupIndex) in items" :key="groupIndex">
                <v-divider v-if="groupIndex > 0" class="my-2 mx-4" />
                <template v-for="item in group" :key="item.name">
                    <v-list-subheader v-if="item.heading">{{ item.heading }}</v-list-subheader>
                    <v-list-item
                        :title="item.name"
                        :to="sectionLocation(item)"
                        :disabled="item.disabled"
                        :active="false"
                        :base-color="item.color == 'error' ? 'error' : undefined"
                        rounded="lger"
                        min-height="56"
                        append-icon="mdi-chevron-right"
                    >
                        <template #prepend>
                            <v-icon :icon="item.icon" />
                        </template>
                        <template v-if="item.badge" #append>
                            <v-badge :content="item.badge" color="warning" inline />
                            <v-icon icon="mdi-chevron-right" />
                        </template>
                    </v-list-item>
                </template>
            </template>
        </v-list>
    </nav>
</template>
<script setup lang="ts">
import type { PropType } from "vue";
import { type RouteLocationRaw, useRoute, useRouter } from "vue-router";
import type { IconSideBarItem } from "../SideBar.vue";
import { sectionQuery } from "@/util/routing/mobileNavigation";

/** The left bar as a page of its own */
defineProps({
    items: {
        type: Array as PropType<IconSideBarItem[][]>,
        required: true
    }
});

const route = useRoute();
const router = useRouter();

function sectionLocation(item: IconSideBarItem): RouteLocationRaw {
    const { path } = router.resolve(item.to);
    // the first section has the same address as this list
    return path == route.path ? { path, query: { [sectionQuery]: item.name.toLowerCase() } } : { path };
}
</script>
<style scoped>
.section-list {
    background: transparent;
}
</style>
