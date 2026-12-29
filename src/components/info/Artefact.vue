<template>
    <v-chip
        prepend-icon="mdi-file-code-outline"
        class="artefact"
        :color="address.url ? 'primary' : undefined"
        :href="address.url"
        v-bind="address.url ? { target: '_blank', rel: 'noopener noreferrer' } : {}"
    >
        {{ address.name }}{{ address.lines }}
        <v-tooltip activator="parent" location="bottom" max-width="min(600px, calc(100vw - 32px))">
            <span class="full">{{ address.full }}</span>
        </v-tooltip>
    </v-chip>
</template>
<script lang="ts" setup>
import type { ArtefactTimelineInfoFragment } from "@/gql/graphql";
import { parseArtefactAddress } from "@/util/artefacts/address";
import { computed, type PropType } from "vue";

const props = defineProps({
    artefact: {
        type: Object as PropType<ArtefactTimelineInfoFragment>,
        required: true
    }
});

const address = computed(() => parseArtefactAddress(props.artefact));
</script>
<style scoped>
/* the names of files can be long */
.artefact {
    max-width: 100%;
    height: auto;
    min-height: calc(var(--v-chip-height) + 0px);
    white-space: normal;
    overflow-wrap: anywhere;
}

.full {
    overflow-wrap: anywhere;
}
</style>
