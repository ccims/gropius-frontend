<template>
    <component :is="bottom ? VSlideYReverseTransition : VSlideXReverseTransition">
        <v-sheet
            v-if="open"
            data-graph-panel
            class="side-panel d-flex flex-column pointer-events-all"
            :class="{
                'side-panel--bottom': bottom,
                'side-panel--side': mobile && !bottom,
                'side-panel--expanded': bottom && expanded,
                'mt-3 flex-1-1-0 h-0': !mobile
            }"
            color="surface-elevated-3"
            :rounded="mobile ? undefined : 'xl'"
            :elevation="mobile ? 4 : 0"
        >
            <div class="d-flex align-center px-2 pt-2 flex-0-0">
                <div class="flex-1-1 min-width-0 ml-2">
                    <slot name="title">
                        <div class="text-subtitle-1 text-truncate" :title="title">{{ title }}</div>
                    </slot>
                </div>
                <slot name="actions" />
                <IconButton
                    v-if="bottom"
                    :aria-label="expanded ? 'Show the graph' : 'Enlarge'"
                    @click="expanded = !expanded"
                >
                    <v-icon :icon="expanded ? 'mdi-chevron-down' : 'mdi-chevron-up'" />
                </IconButton>
                <IconButton aria-label="Close" @click="$emit('close')">
                    <v-icon icon="mdi-close" />
                </IconButton>
            </div>
            <div class="flex-1-1-0 h-0">
                <slot />
            </div>
        </v-sheet>
    </component>
</template>
<script setup lang="ts">
import { useGraphPanelPlacement } from "@/util/useGraphPanelPlacement";
import { computed, ref } from "vue";
import { VSlideXReverseTransition, VSlideYReverseTransition } from "vuetify/components";

/**
 * A panel for details of the graph: on the right, on small screens at the bottom, so that the upper half of the graph
 * stays visible and usable.
 */
defineProps({
    open: {
        type: Boolean,
        required: true
    },
    title: {
        type: String,
        required: false,
        default: ""
    }
});

defineEmits<{
    (event: "close"): void;
}>();

const placement = useGraphPanelPlacement();
const mobile = computed(() => placement.value != "beside");
const bottom = computed(() => placement.value == "bottom");
const expanded = ref(false);
</script>
<style scoped lang="scss">
.side-panel {
    width: 600px;
    max-width: 100%;
    overflow: hidden;
    padding-bottom: 8px;
}

.side-panel--bottom,
.side-panel--side {
    position: absolute;
    right: 0;
    bottom: 0;
}

.side-panel--bottom {
    width: 100%;
    height: 50%;
    border-radius: 24px 24px 0 0;
    transition: height 0.2s;
}

.side-panel--expanded {
    height: 100%;
}

.side-panel--side {
    top: 0;
    width: min(420px, 55%);
    border-radius: 24px 0 0 24px;
}

.min-width-0 {
    min-width: 0;
}
</style>
