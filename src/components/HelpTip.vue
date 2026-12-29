<template>
    <v-tooltip location="top" max-width="min(400px, calc(100vw - 32px))" :open-delay="0">
        <template #activator="{ props: activatorProps }">
            <!-- not a button: it does nothing itself, so on touch a tap opens the tooltip (see util/touchTooltips.ts) -->
            <v-icon
                v-bind="{ ...$attrs, ...activatorProps }"
                icon="mdi-help-circle-outline"
                size="20"
                tabindex="0"
                role="img"
                aria-label="Explanation"
                class="help-tip"
                data-help-tip
            />
        </template>
        <slot>{{ text }}</slot>
    </v-tooltip>
</template>
<script setup lang="ts">
/** A question mark that shows an explanation while one points at it */
defineOptions({ inheritAttrs: false });

defineProps({
    text: {
        type: String,
        required: false
    }
});
</script>
<style scoped>
.help-tip {
    color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
    cursor: help;
    box-sizing: content-box;
    /* easier to hit, without taking more space */
    padding: 10px;
    margin: -10px;
}
</style>
