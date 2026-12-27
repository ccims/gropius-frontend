<template>
    <div class="text-body-2">
        <p v-if="invalid" class="mb-3">
            The propagation rules of this project are not valid, so nothing is propagated.
            <template v-if="!canEdit">Somebody who may administrate the project can correct them.</template>
        </p>
        <template v-else>
            <p class="mb-2">
                Rules say how an issue of one component leads to issues of others. This project does not have any yet.
            </p>
            <p v-if="canEdit" class="mb-3">
                You can start with a simple rule: whatever has a relation to an affected component is affected, too. It
                only leads to proposals, nothing is created without your confirmation.
            </p>
            <p v-else class="mb-3">Somebody who may administrate the project can set them up.</p>
        </template>
        <div v-if="canEdit" class="d-flex flex-wrap ga-2">
            <DefaultButton v-if="!invalid" variant="flat" height="44px" :loading="saving" @click="apply">
                Use the starter rule
            </DefaultButton>
            <DefaultButton
                variant="tonal"
                height="44px"
                :to="{ name: 'project-details-propagation', params: { trackable: project } }"
            >
                {{ invalid ? "Correct the rules" : "Set up own rules" }}
            </DefaultButton>
        </div>
    </div>
</template>
<script setup lang="ts">
import { type PropType, ref } from "vue";

const props = defineProps({
    /** Whether there are rules, but not valid ones */
    invalid: {
        type: Boolean,
        required: true
    },
    canEdit: {
        type: Boolean,
        required: true
    },
    project: {
        type: String,
        required: true
    },
    useStarterRules: {
        type: Function as PropType<() => Promise<void>>,
        required: true
    }
});

const saving = ref(false);

async function apply() {
    saving.value = true;
    try {
        await props.useStarterRules();
    } finally {
        saving.value = false;
    }
}
</script>
