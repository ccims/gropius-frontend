<template>
    <IconTimelineItem :icon="icon">
        <div class="text-medium-emphasis content-wrapper">
            <User :user="item.createdBy" /> <slot /> <RelativeTimeWrapper :time="item.createdAt" />
            <SyncViaMarker :provenance="item.provenance" :imported-from="item.importedFrom" class="ml-1" />
        </div>
        <template #content>
            <slot name="content" />
        </template>
    </IconTimelineItem>
</template>
<script setup lang="ts">
import type { PropType } from "vue";
import IconTimelineItem from "./IconTimelineItem.vue";
import User from "@/components/info/User.vue";
import type { TimelineItemType } from "./TimelineItemBase.vue";
import RelativeTimeWrapper from "../RelativeTimeWrapper.vue";
import SyncViaMarker from "../sync/SyncViaMarker.vue";

defineProps({
    item: {
        type: Object as PropType<TimelineItemType<any>>,
        required: true
    },
    icon: {
        type: String,
        required: true
    }
});
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.content-wrapper {
    line-height: 2;
}

@media #{breakpoints.$mobile} {
    .content-wrapper {
        min-width: 0;
        padding-block: 6px;
        overflow-wrap: anywhere;
    }

    .content-wrapper :deep(.sync-via-marker) {
        white-space: normal;
    }
}
</style>
