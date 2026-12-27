<template>
    <div>
        <v-textarea
            v-model="text"
            :readonly="readonly"
            auto-grow
            rows="6"
            max-rows="30"
            spellcheck="false"
            class="json-text"
            :error-messages="parseError ? [parseError] : []"
            hide-details="auto"
        />
        <div v-if="!readonly" class="d-flex mt-2 ga-2">
            <v-spacer />
            <DefaultButton variant="text" color="" size="small" :disabled="!changed" @click="reset"
                >Reset</DefaultButton
            >
            <DefaultButton variant="tonal" size="small" :disabled="!changed" @click="apply">Apply JSON</DefaultButton>
        </div>
    </div>
</template>
<script lang="ts" setup>
import { computed, ref, watch, type PropType } from "vue";

const props = defineProps({
    modelValue: {
        required: false
    },
    readonly: {
        type: Boolean,
        default: false
    },
    /** Checks of the text itself (what JSON.parse loses, e.g. `1.0` vs `1`); a message keeps the text from applying */
    checkText: {
        type: Function as PropType<(text: string) => string | undefined>,
        required: false
    }
});

const emit = defineEmits<{
    (event: "update:modelValue", value: any): void;
}>();

function format(value: unknown): string {
    if (value == undefined) {
        return "null";
    }
    if (typeof value === "string") {
        // the field may hold a string with a JSON object (read like the sync does); show it pretty if it parses
        try {
            return JSON.stringify(JSON.parse(value), null, 2);
        } catch {
            return JSON.stringify(value);
        }
    }
    return JSON.stringify(value, null, 2);
}

const text = ref(format(props.modelValue));
const parseError = ref<string>();

watch(
    () => props.modelValue,
    (value) => {
        text.value = format(value);
        parseError.value = undefined;
    },
    { deep: true }
);

const changed = computed(() => text.value != format(props.modelValue));

function reset() {
    text.value = format(props.modelValue);
    parseError.value = undefined;
}

function apply() {
    try {
        const value = JSON.parse(text.value);
        parseError.value = props.checkText?.(text.value);
        if (parseError.value == undefined) {
            emit("update:modelValue", value);
        }
    } catch (error) {
        parseError.value = `Not valid JSON: ${(error as Error).message}`;
    }
}
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.json-text :deep(textarea) {
    font-family: monospace;
    font-size: 0.85rem;

    // smaller fonts make iOS zoom in
    @media #{breakpoints.$mobile}, (pointer: coarse) {
        font-size: 16px;
    }
}
</style>
