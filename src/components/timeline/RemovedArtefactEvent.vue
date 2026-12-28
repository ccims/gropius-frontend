<template>
    <DefaultIconTimelineItem icon="mdi-file-code-outline" :item="item">
        removed <Artefact v-if="item.removedArtefact" :artefact="item.removedArtefact!" />
        <template v-else> an artefact </template>
    </DefaultIconTimelineItem>
</template>
<script setup lang="ts">
import type { PropType } from "vue";
import type { TimelineItemType } from "./TimelineItemBase.vue";
import DefaultIconTimelineItem from "./DefaultIconTimelineItem.vue";
import Artefact from "../info/Artefact.vue";

defineProps({
    item: {
        type: Object as PropType<TimelineItemType<"RemovedArtefactEvent">>,
        required: true
    }
});
</script>
