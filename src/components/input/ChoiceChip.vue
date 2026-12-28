<template>
    <v-chip color="primary" variant="tonal" :aria-label="`${label}: ${choices[model]?.title}`" aria-haspopup="menu">
        {{ choices[model]?.title }}
        <template #append><v-icon class="ml-1" icon="mdi-menu-down" aria-hidden="true" /></template>
        <v-menu activator="parent" location="bottom">
            <v-list rounded="lger" class="pa-2" bg-color="surface-elevated-3">
                <v-list-item
                    v-for="(choice, index) in choices"
                    :key="choice.title"
                    :title="choice.title"
                    :prepend-icon="index == model ? 'mdi-check' : choice.icon"
                    :active="index == model"
                    @click="model = index"
                />
            </v-list>
        </v-menu>
    </v-chip>
</template>
<script setup lang="ts">
import type { PropType } from "vue";

/** One of a few choices in the filters of a list, where a segmented button would be too wide */
defineProps({
    label: {
        type: String,
        required: true
    },
    choices: {
        type: Array as PropType<{ title: string; icon: string }[]>,
        required: true
    }
});

const model = defineModel<number>({ required: true });
</script>
