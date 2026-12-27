<template>
    <v-autocomplete
        v-model="<any>model"
        :items="allItems"
        item-value="id"
        item-title="name"
        :multiple="multiple"
        :chips="multiple"
        :closable-chips="multiple"
    >
        <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :subtitle="item.description" />
        </template>
    </v-autocomplete>
</template>
<script setup lang="ts">
import type { Names } from "@/util/propagation/describe";
import { type PropType, computed } from "vue";

/** Selects some of a few known things, e.g. types of issue templates */
export interface SelectableItem {
    id: string;
    name: string;
    description?: string;
}

const props = defineProps({
    items: {
        type: Array as PropType<SelectableItem[]>,
        required: true
    },
    names: {
        type: Object as PropType<Names>,
        required: true
    },
    multiple: {
        type: Boolean,
        required: false,
        default: false
    }
});

const model = defineModel({
    type: [String, Array] as PropType<string | string[] | null>,
    required: false
});

/** The selected ones are always there, even if they do not exist any more */
const allItems = computed<SelectableItem[]>(() => {
    const known = new Set(props.items.map(({ id }) => id));
    const others = [model.value ?? []].flat().filter((id) => !known.has(id));
    return [...props.items, ...others.map((id) => ({ id, name: props.names.get(id) ?? `Unknown (${id})` }))];
});
</script>
