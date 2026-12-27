<template>
    <v-text-field ref="input" v-model="model" label="Field" hide-details="auto" :rules="[() => result]" />
</template>
<script setup lang="ts">
import { checkFieldName } from "@/util/propagation/settings";
import { type PropType, computed, useTemplateRef, watch } from "vue";

const model = defineModel<string | null>({ required: true });

const props = defineProps({
    /** All rows of the form, with this one */
    rows: {
        type: Array as PropType<{ name: string | null }[]>,
        required: true
    }
});

const input = useTemplateRef("input");
const result = computed(() => checkFieldName(model.value, props.rows));

// a change of another row can solve or cause a problem of this one
watch(result, () => input.value?.validate(), { flush: "post" });
</script>
