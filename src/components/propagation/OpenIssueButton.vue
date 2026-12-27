<template>
    <DefaultButton
        variant="text"
        size="small"
        target="_blank"
        append-icon="mdi-open-in-new"
        :to="{ name: 'component-issue', params: { trackable: component, issue } }"
    >
        Open issue
    </DefaultButton>
</template>
<script setup lang="ts">
/** In a new tab, as the changes to the proposals are lost otherwise */
defineProps({
    component: {
        type: String,
        required: true
    },
    issue: {
        type: String,
        required: true
    }
});
</script>
