<template>
    <span v-if="isImported" class="sync-via-marker text-medium-emphasis text-caption">
        <v-icon icon="mdi-sync" size="x-small" class="mr-1" />{{ prefix }} {{ projectName }}
        <v-tooltip activator="parent" location="top">
            <div>{{ tooltipTitle }} {{ projectName }}</div>
            <div v-if="importedFrom?.ims">IMS: {{ importedFrom.ims.name }}</div>
            <div v-if="provenance?.nativeId">Native id: {{ provenance.nativeId }}</div>
            <div>{{ hopsText }}</div>
        </v-tooltip>
    </span>
</template>
<script setup lang="ts">
import type { SyncImsProjectInfoFragment, SyncProvenanceInfoFragment } from "@/gql/graphql";
import { computed, type PropType } from "vue";
import { hopsDescription } from "@/util/sync/syncDisplay";

const props = defineProps({
    provenance: {
        type: Object as PropType<SyncProvenanceInfoFragment | null>,
        required: false
    },
    importedFrom: {
        type: Object as PropType<SyncImsProjectInfoFragment | null>,
        required: false
    },
    /** True if the marker describes the latest edit of a body rather than the item itself */
    edit: {
        type: Boolean,
        default: false
    }
});

const isImported = computed(() => props.provenance?.kind === "IMPORTED");

// the IMSProject may not be readable for the user, the provenance still says that it was imported
const projectName = computed(() => props.importedFrom?.name ?? "an IMS project");

const prefix = computed(() => (props.edit ? "edited via" : "via"));

const tooltipTitle = computed(() => (props.edit ? "Last edit imported by the sync from" : "Imported by the sync from"));

const hopsText = computed(() => hopsDescription(props.provenance?.hops ?? 0));
</script>
<style scoped>
.sync-via-marker {
    white-space: nowrap;
}
</style>
