<template>
    <div class="component-home pa-4 h-100 d-flex flex-column" v-if="component != undefined">
        <div class="text-h4 name">{{ component.name }}</div>
        <div class="text-body-1 mt-2">{{ component.description }}</div>
        <v-sheet
            class="pa-4 mt-5 pinned-issues-sheet d-flex flex-column"
            rounded="lger"
            color="surface-elevated-2"
            :elevation="0"
            :class="{
                'flex-shrink-0': component.pinnedIssues.nodes.length == 0
            }"
        >
            <div class="text-h6 mb-2">Pinned issues</div>
            <div v-if="component.pinnedIssues.nodes.length == 0" class="text-medium-emphasis">No pinned issues</div>
            <div v-else class="overflow-y-auto flex-shrink-1">
                <CustomList :items="component.pinnedIssues.nodes" :to="issueRoute">
                    <template #item="{ item }">
                        <IssueListItem :item="item" />
                    </template>
                </CustomList>
            </div>
        </v-sheet>
        <v-sheet
            class="pa-4 mt-5 overflow-hidden d-flex flex-column"
            rounded="lger"
            color="surface-elevated-2"
            :elevation="0"
            :class="{
                'flex-shrink-0': component.issues.nodes.length == 0
            }"
        >
            <div class="d-flex align-center mb-2">
                <div class="text-h6">Recent issues</div>
                <v-spacer />
                <IconButton :to="issuesRoute">
                    <v-icon icon="mdi-arrow-right-circle-outline" />
                    <v-tooltip activator="parent">View all issues</v-tooltip>
                </IconButton>
            </div>
            <div v-if="component.issues.nodes.length == 0" class="text-medium-emphasis">No issues</div>
            <div v-else class="overflow-y-auto flex-shrink-1">
                <CustomList :items="component.issues.nodes" :to="issueRoute">
                    <template #item="{ item }">
                        <IssueListItem :item="item" />
                    </template>
                </CustomList>
            </div>
        </v-sheet>
    </div>
</template>
<script lang="ts" setup>
import CustomList from "@/components/CustomList.vue";
import IssueListItem from "@/components/IssueListItem.vue";
import type { IdObject } from "@/util/types";
import { computedAsync } from "@vueuse/core";
import { computed } from "vue";
import { type RouteLocationRaw } from "vue-router";
import { graphql } from "@/gql";
import { queryNodeThrow } from "@/gql/client";
import { withErrorMessage } from "@/util/withErrorMessage";
import { useRouteParam } from "@/util/routing/useRouteParam";

const getComponentDetailsQuery = graphql(`
    query getComponentDetails($id: ID!) {
        node(id: $id) {
            id
            ... on Component {
                name
                description
                issues(orderBy: [{ field: LAST_UPDATED_AT, direction: DESC }], first: 20) {
                    nodes {
                        ...IssueListItemInfo
                    }
                }
                pinnedIssues {
                    nodes {
                        ...IssueListItemInfo
                    }
                }
            }
        }
    }
`);

const componentId = useRouteParam("trackable");

const component = computedAsync(
    async () => {
        if (!componentId.value) {
            return null;
        }
        return await withErrorMessage(async () => {
            return await queryNodeThrow(getComponentDetailsQuery, "Component", { id: componentId.value });
        }, "Error loading component details");
    },
    null,
    { shallow: false }
);

function issueRoute(issue: IdObject): RouteLocationRaw {
    return {
        name: "component-issue",
        params: { issue: issue.id, trackable: componentId.value }
    };
}

const issuesRoute = computed(() => ({
    name: "component-issues",
    params: { trackable: componentId.value }
}));
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.name {
    overflow-wrap: anywhere;
}

.pinned-issues-sheet {
    overflow: hidden;
    max-height: 25vh;
}

/* the page scrolls as a whole, there is no room for lists that scroll on their own */
@media #{breakpoints.$phone} {
    .component-home {
        overflow-y: auto;

        > * {
            flex-shrink: 0;
        }
    }

    .pinned-issues-sheet {
        max-height: none;
    }
}
</style>
