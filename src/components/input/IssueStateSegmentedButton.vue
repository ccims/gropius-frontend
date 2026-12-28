<template>
    <ChoiceChip v-if="compact" v-model="choice" label="Issues" :choices="choices" />
    <v-btn-toggle v-else class="segmented-button" multiple mandatory v-model="model">
        <v-btn class="issue-open" :prepend-icon="model.includes(0) ? 'mdi-check' : '$issue'"> Open </v-btn>
        <v-btn class="issue-closed" :prepend-icon="model.includes(1) ? 'mdi-check' : '$issue'"> Closed </v-btn>
    </v-btn-toggle>
</template>
<script setup lang="ts">
import { computed, type PropType } from "vue";
import ChoiceChip from "./ChoiceChip.vue";

defineProps({
    compact: {
        type: Boolean,
        default: false
    }
});

const model = defineModel({
    type: Array as PropType<number[]>,
    required: true
});

const choices = [
    { title: "Open", icon: "mdi-blank" },
    { title: "Closed", icon: "mdi-blank" },
    { title: "Open and closed", icon: "mdi-blank" }
];
const choice = computed({
    get: () => (model.value.length == 1 ? model.value[0] : 2),
    set: (value) => (model.value = value == 2 ? [0, 1] : [value])
});
</script>
<style scoped>
.issue-open :deep(.v-icon:not(.mdi-check)) {
    color: rgb(var(--v-theme-issue-open));
}

.issue-closed :deep(.v-icon:not(.mdi-check)) {
    color: rgb(var(--v-theme-issue-closed));
}
</style>
