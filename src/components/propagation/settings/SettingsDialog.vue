<template>
    <v-dialog v-model="model" persistent width="800" max-width="calc(100vw - 32px)" scrollable>
        <v-card color="surface-elevated-3" rounded="lger" class="pa-3" elevation="0">
            <v-card-title class="text-wrap">{{ title }}</v-card-title>
            <v-card-text class="pt-2">
                <v-form ref="form">
                    <slot />
                </v-form>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <DefaultButton variant="text" color="" data-cancel @click="model = false">Cancel</DefaultButton>
                <DefaultButton variant="tonal" :loading="saving" @click="save">Save</DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import { validateAndShowFirstError } from "@/util/scrollToFirstError";
import { ref } from "vue";

defineProps({
    title: {
        type: String,
        required: true
    },
    saving: {
        type: Boolean,
        required: true
    }
});

const model = defineModel({
    type: Boolean,
    required: true
});

const emit = defineEmits<{
    (event: "save"): void;
}>();

const form = ref<any>(null);

async function save() {
    const { valid } = await form.value.validate();
    if (valid) {
        emit("save");
    } else {
        await validateAndShowFirstError(form.value);
    }
}
</script>
