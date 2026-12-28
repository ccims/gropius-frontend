<template>
    <v-sheet class="pa-4" rounded="lger" :elevation="0" :color="color">
        <div v-if="name" class="text-h6 mb-4">{{ name }}</div>
        <slot />
    </v-sheet>
</template>
<script lang="ts" setup>
defineProps({
    /** Not needed if the content has a title of its own */
    name: {
        type: String,
        required: false
    },
    color: {
        type: String,
        required: false,
        default: "surface-container-low"
    }
});
</script>
