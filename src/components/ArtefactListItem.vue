<template>
    <div class="d-flex align-center">
        <div class="flex-1-1 min-width-0">
            <component
                :is="address.url ? 'a' : 'div'"
                v-bind="address.url ? { href: address.url, target: '_blank', rel: 'noopener noreferrer' } : {}"
                class="name"
            >
                {{ address.name }}<span class="text-medium-emphasis">{{ address.lines }}</span>
                <v-icon v-if="address.url" icon="mdi-open-in-new" size="x-small" class="ml-1" />
            </component>
            <div v-if="details" class="text-caption text-medium-emphasis text-truncate">{{ details }}</div>
            <v-tooltip activator="parent" location="bottom" max-width="min(600px, calc(100vw - 32px))">
                <div v-if="showTrackable">{{ artefact.trackable.name }}</div>
                <div class="full">{{ address.full }}</div>
            </v-tooltip>
        </div>
        <IconButton
            v-if="copyable && address.editorPath"
            aria-label="Copy path and line"
            @click="copy(address.editorPath)"
        >
            <v-icon
                :icon="copied ? 'mdi-check' : 'mdi-content-copy'"
                :color="copied ? 'success' : undefined"
                size="small"
            />
            <v-tooltip activator="parent">Copy path and line</v-tooltip>
        </IconButton>
        <slot name="append" />
    </div>
</template>
<script lang="ts" setup>
import type { ArtefactTimelineInfoFragment } from "@/gql/graphql";
import { parseArtefactAddress } from "@/util/artefacts/address";
import { useClipboard } from "@vueuse/core";
import { computed, type PropType } from "vue";

const props = defineProps({
    artefact: {
        type: Object as PropType<ArtefactTimelineInfoFragment>,
        required: true
    },
    /** Also show the name of the component or project the artefact is part of */
    showTrackable: {
        type: Boolean,
        default: false
    },
    /** Offer to copy the path of a file */
    copyable: {
        type: Boolean,
        default: false
    }
});

const { copy, copied } = useClipboard({ legacy: true, copiedDuring: 1000 });

const address = computed(() => parseArtefactAddress(props.artefact));
const details = computed(() =>
    [props.showTrackable ? props.artefact.trackable.name : "", address.value.folder].filter(Boolean).join(" · ")
);
</script>
<style scoped>
.min-width-0 {
    min-width: 0;
}

.name,
.full {
    overflow-wrap: anywhere;
}

a.name {
    color: rgb(var(--v-theme-primary));
    text-decoration: none;
}
</style>
