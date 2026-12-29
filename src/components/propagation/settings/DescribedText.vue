<template>
    <span v-for="(part, index) in parts" :key="index" :class="{ 'text-error': part.unknown }"
        ><v-icon v-if="part.unknown" icon="mdi-alert-circle-outline" size="x-small" class="mr-1" />{{ part.text }}</span
    >
</template>
<script setup lang="ts">
import type { TextPart } from "@/util/propagation/describe";
import type { PropType } from "vue";

defineProps({
    parts: {
        type: Array as PropType<TextPart[]>,
        required: true
    }
});
</script>
<style scoped>
span {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
}
</style>
