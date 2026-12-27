<template>
    <v-dialog v-model="model" width="500" max-width="100%">
        <v-card color="surface-elevated-3" rounded="lger" class="pa-3" elevation="0">
            <v-card-title class="text-wrap">
                {{ views.length == 1 ? "Create 1 issue?" : `Create ${views.length} issues?` }}
            </v-card-title>
            <v-card-text>
                <ul class="pl-5 mb-3">
                    <li v-for="view in views" :key="view.id" class="issue">
                        {{ view.title }}
                        <span class="text-medium-emphasis">
                            on {{ view.component.name }}{{ view.status == "partial" ? ", only what is missing" : "" }}
                        </span>
                    </li>
                </ul>
                <p v-if="leftOut > 0" class="mb-3">
                    {{ leftOut == 1 ? "1 proposal is" : `${leftOut} proposals are` }} left out, as something has to be
                    entered there first.
                </p>
                <p v-for="note in notes" :key="note" class="mb-3 text-medium-emphasis">{{ note }}</p>
                <SyncTargetsHint :components="views.map(({ component }) => component)" />
            </v-card-text>
            <v-card-actions>
                <v-spacer />
                <DefaultButton variant="text" color="" height="44px" @click="model = false">Cancel</DefaultButton>
                <DefaultButton variant="text" height="44px" @click="$emit('confirm')">
                    {{ views.length == 1 ? "Create issue" : "Create issues" }}
                </DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import { type PropType, computed } from "vue";
import SyncTargetsHint from "./SyncTargetsHint.vue";
import type { ProposalView } from "./usePropagation";

const props = defineProps({
    /** The proposals that will be created */
    views: {
        type: Array as PropType<ProposalView[]>,
        required: true
    },
    /** Number of proposals which cannot be created yet */
    leftOut: {
        type: Number,
        required: true
    }
});

const model = defineModel({
    type: Boolean,
    required: true
});

defineEmits<{
    (event: "confirm"): void;
}>();

const notes = computed(() => [...new Set(props.views.flatMap(({ notes }) => notes))]);
</script>
<style scoped>
.issue {
    overflow-wrap: anywhere;
}
</style>
