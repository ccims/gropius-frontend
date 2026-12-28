<template>
    <v-field variant="outlined" class="px-3 py-4 wrapper-field" :label="name" :active="false">
        <v-defaults-provider v-if="!isNull" :defaults="{ global: { hideDetails: 'auto' } }">
            <slot />
        </v-defaults-provider>
        <DefaultButton class="mx-auto" variant="tonal" v-else @click="$emit('addValue')">Add value</DefaultButton>
    </v-field>
</template>
<script setup lang="ts">
import { labelDepth } from "@/components/input/labelDepth";
import { inject, provide } from "vue";

provide(labelDepth, inject(labelDepth, 0) + 1);

defineProps({
    name: {
        type: String,
        required: false
    },
    isNull: {
        type: Boolean,
        required: true
    }
});

defineEmits<{
    (event: "addValue"): true;
}>();
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.wrapper-field :deep(> .v-field__outline > .v-field__outline__notch::before) {
    opacity: 0;
}

.wrapper-field :deep(> .v-field__outline > .v-field__outline__notch > .v-field-label) {
    visibility: unset;
}

.wrapper-field :deep(> .v-field__field > .v-field-label) {
    visibility: hidden;
}

/* forms may be nested several times */
@media #{breakpoints.$phone} {
    .wrapper-field {
        padding-inline: 8px;
    }
}
</style>
