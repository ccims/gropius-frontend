<template>
    <v-dialog :model-value="modelValue" persistent width="500" max-width="calc(100vw - 32px)">
        <v-card color="surface-elevated-3" rounded="lger" class="pa-3" elevation="0">
            <v-card-title class="text-wrap">Somebody else changed the rules</v-card-title>
            <v-card-text>
                The rules of this project were changed after you opened this page. If you save yours, the other changes
                are lost. If you load the other rules, your last change is not saved.
            </v-card-text>
            <v-card-actions class="flex-wrap justify-end">
                <DefaultButton variant="text" color="" height="44px" @click="$emit('decide', 'cancel')">
                    Cancel
                </DefaultButton>
                <DefaultButton variant="text" height="44px" @click="$emit('decide', 'load')">
                    Load the other rules
                </DefaultButton>
                <DefaultButton variant="text" color="error" height="44px" @click="$emit('decide', 'overwrite')">
                    Save mine
                </DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import type { ConflictDecision } from "@/util/propagation/settings";

defineProps({
    modelValue: {
        type: Boolean,
        required: true
    }
});

defineEmits<{
    (event: "decide", decision: ConflictDecision): void;
}>();
</script>
