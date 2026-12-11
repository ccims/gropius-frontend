<template>
    <div class="pa-4 h-100 overflow-y-auto">
        <DetailCompartment name="Danger Zone" color="error-container">
            <SyncOthersAllowedSwitch :target="imsId" />
            <div class="text-body-2 text-medium-emphasis mb-2">
                Required if your account is this IMS's sync account (IMS field sync-user): without it the sync gets no
                token for your account. The sync then writes all users' issues and comments on this IMS through your
                account, with an attribution line naming the Gropius author.
            </div>
            <template v-if="ims?.admin">
                <v-divider class="mb-3 mt-1" />
                <DefaultButton color="error">
                    Delete IMS
                    <ConfirmationDialog
                        title="Delete IMS"
                        message="Are you sure you want to delete this IMS? This deletes all associated IMS projects."
                        confirm-text="Delete IMS"
                        @confirm="deleteIMS"
                    />
                </DefaultButton>
            </template>
        </DetailCompartment>
    </div>
</template>
<script lang="ts" setup>
import DetailCompartment from "@/components/DetailCompartment.vue";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import SyncOthersAllowedSwitch from "@/components/input/SyncOthersAllowedSwitch.vue";
import { queryNodeThrow, request } from "@/gql/client";
import { graphql } from "@/gql";
// the getIMS query of Root.vue (not declared twice: operation names must be unique for codegen)
import { GetImsDocument } from "@/gql/graphql";
import { computed } from "vue";
import { computedAsync } from "@vueuse/core";
import { withErrorMessage } from "@/util/withErrorMessage";
import { useRoute, useRouter } from "vue-router";

const deleteIMSMutation = graphql(`
    mutation deleteIMS($id: ID!) {
        deleteIMS(input: { id: $id }) {
            __typename
        }
    }
`);

const route = useRoute();
const router = useRouter();
const imsId = computed(() => route.params.ims as string);

// the consent switch is for every user who can read the IMS (the owner of its sync account is usually no admin),
// deleting the IMS needs ADMIN
const ims = computedAsync(
    () => withErrorMessage(() => queryNodeThrow(GetImsDocument, "IMS", { id: imsId.value }), "Error loading IMS"),
    null
);

async function deleteIMS() {
    const res = await request(deleteIMSMutation, { id: imsId.value });
    if (res) {
        router.push({ name: "home" });
    }
}
</script>
