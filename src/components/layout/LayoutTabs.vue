<template>
    <div ref="container">
        <router-link
            v-for="(tab, index) in tabs"
            :key="`${index}-${tab.name}`"
            :to="tab.path"
            v-slot="{ isActive }"
            custom
        >
            <DefaultButton :value="tab.name" :to="tab.path" variant="text" :color="isActive ? 'primary' : 'default'">
                {{ tab.name }}
            </DefaultButton>
        </router-link>
    </div>
</template>
<script setup lang="ts">
import { nextTick, onMounted, type PropType, useTemplateRef, watch } from "vue";
import { useRoute } from "vue-router";
import type { TabSegment } from "../BaseLayout.vue";

const props = defineProps({
    tabs: {
        type: Array as PropType<TabSegment[]>,
        required: true
    }
});

const route = useRoute();
const container = useTemplateRef("container");

/** The tabs may be wider than the screen, the current one must not be outside of it */
async function showActiveTab() {
    await nextTick();
    const element = container.value;
    const active = element?.querySelector<HTMLElement>(".v-btn--active");
    if (element == undefined || active == undefined || element.scrollWidth <= element.clientWidth) {
        return;
    }
    const offset = active.getBoundingClientRect().left - element.getBoundingClientRect().left;
    element.scrollLeft += offset - (element.clientWidth - active.clientWidth) / 2;
}

onMounted(showActiveTab);
watch([() => route.path, () => props.tabs.length], showActiveTab);
</script>
