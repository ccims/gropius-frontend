<template>
    <DefaultIconTimelineItem icon="mdi-file-code-outline" :item="item">
        added <Artefact v-if="item.addedArtefact" :artefact="item.addedArtefact!" />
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
        type: Object as PropType<TimelineItemType<"AddedArtefactEvent">>,
        required: true
    }
});
</script>
