<template>
    <v-dialog v-model="model" persistent width="600" max-width="calc(100vw - 32px)">
        <v-card color="surface-elevated-3" rounded="lger" class="pa-3" elevation="0">
            <v-card-title class="text-wrap">Copy a mapping</v-card-title>
            <v-card-text class="pt-2">
                <p class="mb-4">
                    The mapping of the other IMS project replaces the one in the editor. Aliases of components and ids
                    of other templates may not apply here. Nothing is saved until you save.
                </p>
                <FetchingAutocomplete
                    mode="model"
                    :fetch="search"
                    label="IMS project"
                    item-title="name"
                    no-data-text="No other IMS project with a mapping found"
                    hide-details
                    autofocus
                    @selected-item="selected = $event"
                >
                    <template #item="{ props: itemProps, item }">
                        <v-list-item :title="item.raw.name" v-bind="itemProps" />
                    </template>
                </FetchingAutocomplete>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <DefaultButton variant="text" color="" data-cancel @click="model = false">Cancel</DefaultButton>
                <DefaultButton variant="tonal" :disabled="selected == undefined" @click="copy">Copy</DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import FetchingAutocomplete from "@/components/input/FetchingAutocomplete.vue";
import { searchSyncMappings, type SyncMappingSource } from "@/util/sync/syncApi";
import { withErrorMessage } from "@/util/withErrorMessage";
import { shallowRef, watch } from "vue";

const props = defineProps({
    imsId: {
        type: String,
        required: true
    },
    /** The IMS project that is edited, it is not offered */
    imsProjectId: {
        type: String,
        required: false
    }
});

const model = defineModel({
    type: Boolean,
    required: true
});

const emit = defineEmits<{
    (event: "copy", mapping: unknown): void;
}>();

const selected = shallowRef<SyncMappingSource>();

watch(model, () => {
    selected.value = undefined;
});

function search(text: string, count: number): Promise<SyncMappingSource[]> {
    return withErrorMessage(
        () => searchSyncMappings(props.imsId, text, count, props.imsProjectId),
        "Error searching IMS projects"
    );
}

function copy() {
    emit("copy", selected.value!.mapping);
    model.value = false;
}
</script>
