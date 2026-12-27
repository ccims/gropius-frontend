<template>
    <div>
        <div ref="text" class="text" :class="{ 'text--cut': !showAll }">{{ title }}</div>
        <DefaultButton v-if="isCut || showAll" variant="text" size="small" class="toggle" @click="showAll = !showAll">
            {{ showAll ? "Show less" : "Show the whole title" }}
        </DefaultButton>
    </div>
</template>
<script setup lang="ts">
import { useResizeObserver } from "@vueuse/core";
import { nextTick, ref, useTemplateRef, watch } from "vue";

const props = defineProps({
    title: {
        type: String,
        required: true
    }
});

const text = useTemplateRef("text");
const showAll = ref(false);
/** Whether a part of the title is not visible */
const isCut = ref(false);

function measure() {
    if (text.value != undefined && !showAll.value) {
        isCut.value = text.value.scrollHeight > text.value.clientHeight + 1;
    }
}

useResizeObserver(text, measure);
watch([() => props.title, showAll], () => nextTick(measure));
</script>
<style scoped>
.text {
    overflow-wrap: anywhere;
}

.text--cut {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
}

.toggle {
    min-height: 40px;
    margin-left: -12px;
}

@media (pointer: coarse) {
    .toggle {
        min-height: 44px;
    }
}
</style>
