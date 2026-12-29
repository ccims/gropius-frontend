<template>
    <v-chip
        :color="model.length > 0 ? 'primary' : undefined"
        :variant="model.length > 0 ? 'tonal' : 'outlined'"
        rounded="lg"
        aria-haspopup="menu"
        :aria-label="`${label}: ${model.length > 0 ? selectedNames : 'all'}`"
    >
        {{ chipText }}
        <template #append>
            <v-icon
                v-if="model.length > 0"
                class="ml-1"
                icon="mdi-close-circle"
                :aria-label="`Remove the filter ${label}`"
                @click.stop="model = []"
            />
            <v-icon v-else class="ml-1" icon="mdi-menu-down" aria-hidden="true" />
        </template>
        <v-menu activator="parent" location="bottom" :close-on-content-click="false">
            <v-list
                rounded="lger"
                class="pa-2"
                bg-color="surface-elevated-3"
                select-strategy="leaf"
                :selected="model"
                @update:selected="model = choices.map(({ value }) => value).filter((value) => $event.includes(value))"
            >
                <v-list-item v-for="choice in choices" :key="choice.value" :title="choice.title" :value="choice.value">
                    <template #prepend="{ isSelected }">
                        <v-icon :icon="isSelected ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" />
                    </template>
                </v-list-item>
            </v-list>
        </v-menu>
    </v-chip>
</template>
<script setup lang="ts" generic="T extends string">
import { computed, type PropType } from "vue";

/** Some of a few fixed choices in the filters of a list, none means that all are shown */
const props = defineProps({
    label: {
        type: String,
        required: true
    },
    choices: {
        type: Array as PropType<{ value: T; title: string }[]>,
        required: true
    }
});

const model = defineModel<T[]>({ required: true });

const selectedNames = computed(() =>
    props.choices
        .filter(({ value }) => model.value.includes(value))
        .map(({ title }) => title)
        .join(", ")
);
const chipText = computed(() => {
    switch (model.value.length) {
        case 0:
            return props.label;
        case 1:
            return selectedNames.value;
        default:
            return `${model.value.length} selected`;
    }
});
</script>
