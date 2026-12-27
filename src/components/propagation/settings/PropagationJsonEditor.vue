<template>
    <div>
        <v-textarea
            v-model="text"
            label="Rules as JSON"
            :readonly="readonly"
            auto-grow
            rows="8"
            max-rows="30"
            spellcheck="false"
            autocapitalize="off"
            class="json-text"
            hide-details
        />
        <div v-if="problems.length > 0" class="text-body-2 text-error mt-2">
            <div v-for="(problem, index) in problems.slice(0, MAX_SHOWN)" :key="index" class="problem">
                <code v-if="problem.path != ''">{{ problem.path }}</code> {{ problem.message }}
            </div>
            <div v-if="problems.length > MAX_SHOWN">and {{ problems.length - MAX_SHOWN }} more</div>
        </div>
        <div v-if="isOutdated" class="text-body-2 text-warning mt-2">
            Other rules were saved in the meantime. If you save this text, it replaces them.
        </div>
        <div v-if="!readonly" class="d-flex justify-end mt-2 ga-2">
            <DefaultButton variant="text" color="" height="44px" :disabled="!changed" @click="reset"
                >Reset</DefaultButton
            >
            <DefaultButton
                variant="tonal"
                height="44px"
                :disabled="!changed || problems.length > 0"
                :loading="saving"
                @click="$emit('save', JSON.parse(text))"
            >
                Save
            </DefaultButton>
        </div>
    </div>
</template>
<script setup lang="ts">
import type { PropagationConfig } from "@/util/propagation/config";
import { textAfterSave, textOfRules } from "@/util/propagation/settings";
import { type ConfigProblem, validatePropagationConfig } from "@/util/propagation/validate";
import { type PropType, computed, ref, watch } from "vue";

const MAX_SHOWN = 20;

const props = defineProps({
    /** The saved document, which can be invalid */
    config: {
        required: true
    },
    /** The problems of the saved document */
    savedProblems: {
        type: Array as PropType<ConfigProblem[]>,
        required: true
    },
    readonly: {
        type: Boolean,
        required: true
    },
    saving: {
        type: Boolean,
        required: true
    }
});

defineEmits<{
    (event: "save", config: PropagationConfig): void;
}>();

const saved = computed(() => textOfRules(props.config));
const text = ref(saved.value);
const changed = computed(() => text.value != saved.value);
/** The text is based on rules that are not the saved ones any more */
const isOutdated = ref(false);

watch(saved, (_, oldSaved) => {
    text.value = textAfterSave(text.value, oldSaved, props.config);
    isOutdated.value = changed.value;
});

function reset() {
    text.value = saved.value;
    isOutdated.value = false;
}

const problems = computed<ConfigProblem[]>(() => {
    if (!changed.value) {
        return props.savedProblems;
    }
    try {
        return validatePropagationConfig(JSON.parse(text.value));
    } catch (error) {
        return [{ path: "", message: `Not valid JSON: ${(error as Error).message}` }];
    }
});
</script>
<style scoped>
.json-text :deep(textarea) {
    font-family: monospace;
    font-size: 0.85rem;
}

.problem {
    overflow-wrap: anywhere;
}
</style>
