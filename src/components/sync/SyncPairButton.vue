<template>
    <div class="d-flex align-center flex-wrap ga-2 mb-3">
        <DefaultButton
            variant="tonal"
            size="small"
            prepend-icon="mdi-link-variant"
            :disabled="count == 0"
            @click="emit('apply')"
        >
            Pair equal names
        </DefaultButton>
        <span class="text-caption text-medium-emphasis">
            <template v-if="nativeValues == undefined"
                >The IMS did not report its values, so enter them by hand.</template
            >
            <template v-else-if="count == 0">No further {{ what }} with equal names.</template>
            <template v-else> {{ count }} unmapped {{ what }} with equal names. Existing entries are kept. </template>
        </span>
    </div>
</template>
<script lang="ts" setup>
import { computed, type PropType } from "vue";

/** Fills in native values for entries with an equal name (`pairByName`); the parent applies the pairs */
const props = defineProps({
    /** The values the IMS offers; unknown: nothing to pair */
    nativeValues: {
        type: Array as PropType<string[] | null>,
        required: false
    },
    /** Entry id -> native value, the pairs the button would add */
    pairs: {
        type: Object as PropType<Record<string, string>>,
        required: true
    },
    /** Plural of what is paired, e.g. "types" */
    what: {
        type: String,
        required: true
    }
});

const emit = defineEmits<{
    (event: "apply"): void;
}>();

const count = computed(() => Object.keys(props.pairs).length);
</script>
