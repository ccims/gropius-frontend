<template>
    <div v-if="project != undefined" class="pa-4 h-100 overflow-y-auto">
        <PropagationSettings
            :key="project.id"
            v-model:config="config"
            :project="project.id"
            :issue-templates="project.usedIssueTemplates.nodes"
            :readonly="!project.admin"
        />
    </div>
</template>
<script setup lang="ts">
import PropagationSettings from "@/components/propagation/settings/PropagationSettings.vue";
import { graphql } from "@/gql";
import { queryNodeThrow } from "@/gql/client";
import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { useRoute } from "vue-router";

const getProjectPropagationDetailsQuery = graphql(`
    query getProjectPropagationDetails($id: ID!) {
        node(id: $id) {
            id
            ... on Project {
                propagationConfig
                admin: hasPermission(permission: ADMIN)
                usedIssueTemplates {
                    nodes {
                        ...PropagationIssueTemplate
                    }
                }
            }
        }
    }
`);

const route = useRoute();
const projectId = computed(() => route.params.trackable as string);
const config = shallowRef<unknown>(null);

const project = computedAsync(
    async () => {
        if (!projectId.value) {
            return null;
        }
        const res = await withErrorMessage(
            () => queryNodeThrow(getProjectPropagationDetailsQuery, "Project", { id: projectId.value }),
            "Error loading the propagation rules"
        );
        return res;
    },
    null,
    { shallow: true }
);

watch(
    project,
    (newProject) => {
        config.value = newProject?.propagationConfig ?? null;
    },
    { flush: "sync" }
);
</script>
