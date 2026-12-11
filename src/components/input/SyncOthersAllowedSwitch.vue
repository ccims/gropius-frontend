<template>
    <v-switch
        v-if="targetNode != undefined"
        :model-value="switchValue"
        @update:model-value="toggleSyncOthersAllowed($event ?? false)"
        label="Allow sync others"
        @click.stop
    />
    <ConfirmationDialog
        v-model="confirmationDialog"
        title="Allow sync others?"
        message="
            Caution: this allows the sync to use your account on this IMS to write the issues and comments of other
            Gropius users to the remote issue management system. On the remote system you will appear as the author;
            the sync adds an attribution line naming the Gropius author. Intended for bot or sync accounts.
        "
        :activator="undefined"
        @confirm="updateSyncOthersAllowed(true)"
        @cancel="resetSwitch"
    />
</template>
<script setup lang="ts">
import { requestThrow, queryNodeThrow } from "@/gql/client";
import { graphql } from "@/gql";
import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import ConfirmationDialog from "../dialog/ConfirmationDialog.vue";
import { ref, watch } from "vue";

const props = defineProps({
    target: {
        type: String,
        required: true
    }
});

const getSyncPermissionTargetQuery = graphql(`
    query getSyncPermissionTargetForSwitch($id: ID!) {
        node(id: $id) {
            id
            ... on IMS {
                isSyncOthersAllowed
            }
        }
    }
`);

const updateSyncPermissionsMutation = graphql(`
    mutation updateSyncPermissionsForSwitch($input: UpdateSyncPermissionsInput!) {
        updateSyncPermissions(input: $input) {
            __typename
        }
    }
`);

const targetNode = computedAsync(
    async () => {
        return await withErrorMessage(async () => {
            return await queryNodeThrow(getSyncPermissionTargetQuery, "IMS", {
                id: props.target
            });
        }, "Failed to get sync permission target");
    },
    null,
    { shallow: false }
);

const confirmationDialog = ref(false);

// Own model of the switch: the switch's native checkbox toggles on click, so a cancelled confirmation (or a failed
// update) must set the model back explicitly; binding the stored value directly left the checkbox checked after a
// cancel, and the next click then switched consent off without asking.
const switchValue = ref(false);
watch(
    () => targetNode.value?.isSyncOthersAllowed,
    (value) => {
        switchValue.value = value ?? false;
    },
    { immediate: true }
);

function resetSwitch() {
    switchValue.value = targetNode.value?.isSyncOthersAllowed ?? false;
}

function toggleSyncOthersAllowed(value: boolean) {
    switchValue.value = value;
    if (value) {
        confirmationDialog.value = true;
    } else {
        updateSyncOthersAllowed(false);
    }
}

async function updateSyncOthersAllowed(value: boolean) {
    try {
        await withErrorMessage(async () => {
            await requestThrow(updateSyncPermissionsMutation, {
                input: {
                    id: props.target,
                    canSyncOthers: value
                }
            });
            targetNode.value!.isSyncOthersAllowed = value;
        }, "Failed to update sync others permission");
    } finally {
        resetSwitch();
    }
}
</script>
