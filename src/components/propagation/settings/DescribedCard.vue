<template>
    <v-sheet rounded="lg" color="surface-container" class="pa-3">
        <div class="d-flex align-center">
            <div class="flex-1-1 text-subtitle-1 name">{{ name || "Without a name" }}</div>
            <template v-if="!readonly">
                <IconButton class="flex-0-0 touch-target" aria-label="Edit" @click="$emit('edit')">
                    <v-icon icon="mdi-pencil" />
                    <v-tooltip activator="parent">Edit</v-tooltip>
                </IconButton>
                <IconButton class="flex-0-0 touch-target" aria-label="Delete" :disabled="deleteDisabled != undefined">
                    <v-icon icon="mdi-delete" />
                    <v-tooltip activator="parent">Delete</v-tooltip>
                    <ConfirmationDialog
                        :title="`Delete “${name}”?`"
                        message="This cannot be undone."
                        confirm-text="Delete"
                        @confirm="$emit('delete')"
                    />
                </IconButton>
            </template>
        </div>
        <dl class="aspects text-body-2">
            <template v-for="aspect in aspects" :key="aspect.label">
                <dt class="text-medium-emphasis">{{ aspect.label }}</dt>
                <dd><DescribedText :parts="aspect.text" /></dd>
            </template>
        </dl>
        <div v-if="deleteDisabled != undefined && !readonly" class="text-body-2 text-medium-emphasis mt-1">
            {{ deleteDisabled }}
        </div>
    </v-sheet>
</template>
<script setup lang="ts">
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import type { DescribedAspect } from "@/util/propagation/describe";
import type { PropType } from "vue";
import DescribedText from "./DescribedText.vue";

/** A rule or a schema in a readable form */
defineProps({
    name: {
        type: String,
        required: true
    },
    aspects: {
        type: Array as PropType<DescribedAspect[]>,
        required: true
    },
    readonly: {
        type: Boolean,
        required: true
    },
    /** Why it cannot be deleted */
    deleteDisabled: {
        type: String,
        required: false
    }
});

defineEmits<{
    (event: "edit"): void;
    (event: "delete"): void;
}>();
</script>
<style scoped lang="scss">
.name {
    overflow-wrap: anywhere;
}

.touch-target {
    min-width: 44px;
    min-height: 44px;
}

.aspects {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 16px;
    row-gap: 4px;
}

@media (max-width: 599px) {
    .aspects {
        grid-template-columns: 1fr;
        row-gap: 0;
    }

    .aspects dd {
        margin-bottom: 6px;
    }
}
</style>
