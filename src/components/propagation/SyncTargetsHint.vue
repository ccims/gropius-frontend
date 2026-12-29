<template>
    <v-alert v-if="targets.length > 0" type="info" variant="tonal" density="compact" class="text-body-2">
        {{ targets.length == 1 ? "This tracker syncs" : "These trackers sync" }} the issues, so they can also appear
        there: {{ targets.join(", ") }}
    </v-alert>
</template>
<script setup lang="ts">
import type { ComponentInfo } from "@/util/propagation/graphMapping";
import { type PropType, computed } from "vue";

/** Tells that new issues on the components can also reach the connected trackers */
const props = defineProps({
    components: {
        type: Array as PropType<ComponentInfo[]>,
        required: true
    }
});

const targets = computed(() => [
    ...new Set(
        props.components
            .flatMap(({ syncTargets }) => syncTargets)
            .map(({ name, ims }) => (ims != undefined ? `${name} (${ims})` : name))
    )
]);
</script>
