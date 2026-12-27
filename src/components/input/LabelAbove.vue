<template>
    <div :class="above ? 'above flex-1-1' : 'd-contents'">
        <div v-if="above" class="text-body-2 text-medium-emphasis mb-1">{{ label }}</div>
        <slot :label="above ? undefined : label" :aria-label="above ? label : undefined" />
    </div>
</template>
<script setup lang="ts">
import { computed, inject } from "vue";
import { useDisplay } from "vuetify";
import { labelDepth } from "./labelDepth";

/** About as many characters fit into the label of an input on a phone, and how many less for every nesting */
const MAX_LABEL_LENGTH = 24;
const LESS_PER_LEVEL = 8;

/**
 * Inputs cut off a label that is longer than they are wide. If that is likely, the label is shown above the input
 * instead, else the input gets it from the slot.
 */
const props = defineProps({
    label: {
        type: String,
        required: false
    },
    /** The input can show a label of any length */
    disabled: {
        type: Boolean,
        required: false,
        default: false
    }
});

const { xs } = useDisplay();
const maxLength = Math.max(MAX_LABEL_LENGTH - LESS_PER_LEVEL * inject(labelDepth, 0), LESS_PER_LEVEL);
const above = computed(() => !props.disabled && xs.value && (props.label?.length ?? 0) > maxLength);
</script>
<style scoped>
.d-contents {
    display: contents;
}

.above {
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
