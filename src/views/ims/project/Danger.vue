<template>
    <div class="pa-4 h-100 overflow-y-auto">
        <DetailCompartment name="Danger Zone" color="error-container">
            <DefaultButton color="error">
                Delete IMS project
                <ConfirmationDialog
                    title="Delete IMS project"
                    message="Are you sure you want to delete this IMS project?"
                    confirm-text="Delete IMS project"
                    @confirm="deleteIMSProject"
                />
            </DefaultButton>
        </DetailCompartment>
    </div>
</template>
<script lang="ts" setup>
import DetailCompartment from "@/components/DetailCompartment.vue";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import { request } from "@/gql/client";
import { graphql } from "@/gql";
import { useRoute, useRouter } from "vue-router";
import { useRouteParam } from "@/util/routing/useRouteParam";

const deleteIMSProjectMutation = graphql(`
    mutation deleteIMSProject($id: ID!) {
        deleteIMSProject(input: { id: $id }) {
            __typename
        }
    }
`);

const route = useRoute();
const router = useRouter();
const imsProjectId = useRouteParam("project");

async function deleteIMSProject() {
    const res = await request(deleteIMSProjectMutation, { id: imsProjectId.value });
    if (res) {
        router.push({ name: "ims", params: { trackable: route.params.ims } });
    }
}
</script>
