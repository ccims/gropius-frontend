<template>
    <v-dialog v-model="model" persistent :fullscreen="xs" width="800" max-width="calc(100vw - 32px)" scrollable>
        <v-card color="surface-elevated-3" :rounded="xs ? '0' : 'lger'" class="pa-3 settings-dialog" elevation="0">
            <v-card-title class="text-wrap">{{ title }}</v-card-title>
            <v-card-text class="pt-2">
                <v-form ref="form">
                    <slot />
                </v-form>
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <DefaultButton variant="text" color="" height="44px" @click="model = false">Cancel</DefaultButton>
                <DefaultButton variant="tonal" height="44px" :loading="saving" @click="save">Save</DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import { validateAndShowFirstError } from "@/util/scrollToFirstError";
import { ref } from "vue";
import { useDisplay } from "vuetify";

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

const { xs } = useDisplay();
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
<style scoped>
.settings-dialog {
    max-height: 100dvh;
}
</style>
