<template>
    <GraphSidePanel
        :open="selectedElementInfo != undefined"
        :title="selectedElementInfo?.componentVersion.component.name"
        @close="model = undefined"
    >
        <template v-if="selectedElementInfo != undefined" #actions>
            <IconButton
                :to="{
                    name: 'component-issues',
                    params: { trackable: selectedElementInfo.componentVersion.component.id }
                }"
                aria-label="View all issues"
            >
                <v-icon icon="mdi-arrow-right-circle-outline" />
                <v-tooltip activator="parent">View all issues</v-tooltip>
            </IconButton>
        </template>
        <PaginatedList
            v-if="selectedElementInfo != undefined"
            name="issues"
            :item-manager="itemManager"
            :sort-fields="sortFields"
            :to="issueRoute"
            :sort-ascending-initially="false"
            :dependencies="[
                selectedElementInfo.componentVersion.id,
                issueFilter,
                ...(filterFromDropdown?.dependencyArray ?? [])
            ]"
        >
            <template #item="{ item }">
                <div class="d-flex align-center">
                    <IssueListItem :item="item" hide-details class="issue-item flex-1-1" />
                    <IconButton
                        class="flex-0-0"
                        aria-label="Show where the issue propagates"
                        @mousedown.stop
                        @touchstart.stop.passive
                        @click.stop.prevent="$emit('propagate', item.id, propagationStart!)"
                    >
                        <v-icon icon="mdi-transit-connection-variant" />
                        <v-tooltip activator="parent" location="left"> Show where the issue propagates </v-tooltip>
                    </IconButton>
                </div>
            </template>
            <template #additional-filter>
                <div>
                    <div class="ga-2 d-flex flex-wrap mb-2">
                        <v-chip
                            v-if="issueFilter.affectedEntity != undefined"
                            rounded="lg"
                            variant="outlined"
                            closable
                            close-icon="mdi-close"
                            :prepend-icon="
                                selectedElementInfo.affectedEntity.__typename == 'ComponentVersion'
                                    ? '$component-version'
                                    : '$interface'
                            "
                            @click:close="issueFilter.affectedEntity = undefined"
                        >
                            {{ selectedElementInfo.affectedEntityName }}
                        </v-chip>
                        <v-chip
                            v-if="issueFilter.isOpen != undefined"
                            rounded="lg"
                            variant="outlined"
                            closable
                            close-icon="mdi-close"
                            :class="{
                                'open-issue-chip': issueFilter.isOpen,
                                'closed-issue-chip': !issueFilter.isOpen
                            }"
                            prepend-icon="mdi-circle"
                            @click:close="issueFilter.isOpen = undefined"
                        >
                            {{ issueFilter.isOpen ? "Open" : "Closed" }}
                        </v-chip>
                    </div>
                    <IssueFilterDropdowns
                        :item-manager="itemManager"
                        ref="filterDropdowns"
                        :state-indices="convertedIssueStateIndices"
                        :use-query-for-filter="false"
                    />
                </div>
            </template>
        </PaginatedList>
    </GraphSidePanel>
</template>
<script setup lang="ts">
import { type PropType, computed, ref, watch, watchEffect } from "vue";
import GraphSidePanel from "@/components/GraphSidePanel.vue";
import PaginatedList from "@/components/PaginatedList.vue";
import {
    type GraphAggregatedIssueInfoFragment,
    type GraphComponentVersionInfoFragment,
    type GraphRelationPartnerInfoFragment,
    type IssueFilterInput,
    type IssueListItemInfoFragment,
    type IssueOrder,
    type IssueOrderField,
    type GraphInfoFragment
} from "@/gql/graphql";
import type { SelectedElement } from "@gropius/graph-editor";
import type { ContextMenuData } from "./GraphEditor.vue";
import { request, queryNode } from "@/gql/client";
import { graphql } from "@/gql";
import IssueListItem from "@/components/IssueListItem.vue";
import type { IdObject } from "@/util/types";
import type { RouteLocationRaw } from "vue-router";
import { ItemManager } from "@/util/itemManager";
import IssueFilterDropdowns from "@/components/input/IssueFilterDropdowns.vue";
import { useTemplateRef } from "vue";

type ProjectGraph = GraphInfoFragment;
type Issue = IssueListItemInfoFragment;

const getIssueListQuery = graphql(`
    query getIssueListForProjectSidebar(
        $orderBy: [IssueOrder!]!
        $count: Int!
        $skip: Int!
        $filter: IssueFilterInput
        $trackable: ID!
    ) {
        node(id: $trackable) {
            __typename
            ... on Trackable {
                issues(filter: $filter, orderBy: $orderBy, first: $count, skip: $skip) {
                    nodes {
                        ...IssueListItemInfo
                    }
                    totalCount
                }
            }
        }
    }
`);

const getIssueListOnAggregatedIssueQuery = graphql(`
    query getIssueListOnAggregatedIssue(
        $orderBy: [IssueOrder!]!
        $count: Int!
        $skip: Int!
        $filter: IssueFilterInput
        $aggregatedIssue: ID!
    ) {
        node(id: $aggregatedIssue) {
            ... on AggregatedIssue {
                issues(filter: $filter, orderBy: $orderBy, first: $count, skip: $skip) {
                    nodes {
                        ...IssueListItemInfo
                    }
                    totalCount
                }
            }
        }
    }
`);

const getFilteredIssueListQuery = graphql(`
    query getFilteredIssueListForProjectSidebar($query: String!, $count: Int!, $filter: IssueFilterInput) {
        searchIssues(query: $query, first: $count, filter: $filter) {
            ...IssueListItemInfo
        }
    }
`);

const props = defineProps({
    originalGraph: {
        type: Object as PropType<ProjectGraph>,
        required: false
    }
});

const model = defineModel({
    type: Object as PropType<SelectedElement<ContextMenuData>>,
    required: false
});

defineEmits<{
    /** The user wants to see where an issue propagates from the component version or interface */
    (event: "propagate", issue: string, node: string): void;
}>();

const filterFromDropdown = useTemplateRef("filterDropdowns");
const convertedIssueStateIndices = computed(() => {
    const additionalFilter = issueFilter.value;
    if (additionalFilter.isOpen === undefined) {
        return [0, 1];
    } else if (additionalFilter.isOpen) {
        return [0];
    }
    return [1];
});

interface IssueFilterSpec {
    isOpen?: boolean;
    type?: { id: string; name: string; iconPath: string };
    aggregatedIssue?: string;
    affectedEntity?: GraphRelationPartnerInfoFragment;
}

const issueFilter = ref<IssueFilterSpec>({});

interface SelectableElementInfo {
    componentVersion: GraphComponentVersionInfoFragment;
    affectedEntity: GraphRelationPartnerInfoFragment;
    affectedEntityName: string;
    aggregatedIssue?: GraphAggregatedIssueInfoFragment;
}

const selectableElementLookup = computed(() => {
    const graph = props.originalGraph;
    const lookup = new Map<string, SelectableElementInfo>();
    if (graph != undefined) {
        graph.components.nodes.forEach((component) => {
            const componentName = `${component.component.name} (${component.version})`;
            lookup.set(component.id, {
                componentVersion: component,
                affectedEntity: component,
                affectedEntityName: componentName
            });
            component.aggregatedIssues.nodes.forEach((issue) => {
                lookup.set(issue.id, {
                    componentVersion: component,
                    affectedEntity: component,
                    aggregatedIssue: issue,
                    affectedEntityName: componentName
                });
            });
            component.interfaceDefinitions.nodes.forEach((definition) => {
                const interfaceName = `${definition.interfaceSpecificationVersion.interfaceSpecification.name} (${definition.interfaceSpecificationVersion.version})`;
                if (definition.visibleInterface != undefined) {
                    lookup.set(definition.visibleInterface.id, {
                        componentVersion: component,
                        affectedEntity: definition.visibleInterface,
                        affectedEntityName: interfaceName
                    });
                    definition.visibleInterface.aggregatedIssues.nodes.forEach((issue) => {
                        lookup.set(issue.id, {
                            componentVersion: component,
                            affectedEntity: definition.visibleInterface!,
                            aggregatedIssue: issue,
                            affectedEntityName: interfaceName
                        });
                    });
                }
            });
        });
    }
    return lookup;
});

const selectedElementInfo = computed<SelectableElementInfo | undefined>(() => {
    if (model.value == undefined) {
        return undefined;
    }
    return selectableElementLookup.value.get(model.value.id);
});

const propagationStart = computed(() => selectedElementInfo.value?.affectedEntity.id);

watch(
    selectedElementInfo,
    (newValue) => {
        if (newValue != undefined) {
            const aggregatedIssue = newValue.aggregatedIssue;
            if (aggregatedIssue != undefined) {
                issueFilter.value = {
                    aggregatedIssue: aggregatedIssue.id,
                    isOpen: aggregatedIssue.isOpen,
                    affectedEntity: newValue.affectedEntity,
                    type: aggregatedIssue.type
                };
                filterFromDropdown.value?.setSingleFilters({ type: aggregatedIssue.type?.id });
            } else {
                issueFilter.value = {
                    affectedEntity: newValue.affectedEntity
                };
            }
        } else {
            issueFilter.value = {};
        }
    },
    { flush: "sync" }
);

watchEffect(() => {
    filterFromDropdown.value?.setSingleFilters({ type: issueFilter.value?.type?.id });
});

const sortFields: Record<string, IssueOrderField | IssueOrderField[]> = {
    Updated: "LAST_UPDATED_AT"
};

class IssueItemManager extends ItemManager<Issue, IssueOrderField> {
    protected async fetchItems(
        filter: string | undefined,
        orderBy: IssueOrder[],
        count: number,
        page: number
    ): Promise<[Issue[], number]> {
        const additionalFilter = issueFilter.value;
        const useAggregatedIssue =
            additionalFilter.aggregatedIssue != undefined &&
            additionalFilter.affectedEntity != undefined &&
            additionalFilter.isOpen != undefined;
        const currentFilter = filterFromDropdown.value;
        const filterFields: IssueFilterInput = currentFilter
            ? {
                  labels: currentFilter.labelInput,
                  template: currentFilter.templateInput,
                  assignments: currentFilter.assignedToInput,
                  priority: currentFilter.priorityInput,
                  type: currentFilter.typeInput,
                  state: currentFilter.stateInput,
                  affects: currentFilter.affectedInput
              }
            : {};
        if (filter == undefined) {
            const parameters = {
                orderBy,
                count,
                skip: page * count
            };
            if (!useAggregatedIssue) {
                if (additionalFilter.isOpen != undefined) {
                    filterFields.state = { isOpen: { eq: additionalFilter.isOpen } };
                }
                if (additionalFilter.affectedEntity != undefined) {
                    filterFields.aggregatedBy = {
                        any: { relationPartner: { id: { eq: additionalFilter.affectedEntity.id } } }
                    };
                }
                const trackable = await queryNode(getIssueListQuery, "Component", {
                    ...parameters,
                    trackable: selectedElementInfo.value!.componentVersion.component.id,
                    filter: filterFields
                });
                if (trackable) {
                    return [trackable.issues.nodes, trackable.issues.totalCount];
                }
            } else {
                const aggregatedIssue = await queryNode(getIssueListOnAggregatedIssueQuery, "AggregatedIssue", {
                    ...parameters,
                    aggregatedIssue: additionalFilter.aggregatedIssue!,
                    filter: filterFields
                });
                if (aggregatedIssue) {
                    return [aggregatedIssue.issues.nodes, aggregatedIssue.issues.totalCount];
                }
            }
        } else {
            if (!useAggregatedIssue) {
                if (additionalFilter.isOpen != undefined) {
                    filterFields.state = { isOpen: { eq: additionalFilter.isOpen } };
                }
                if (additionalFilter.affectedEntity != undefined) {
                    filterFields.aggregatedBy = {
                        any: { relationPartner: { id: { eq: additionalFilter.affectedEntity.id } } }
                    };
                }
                filterFields.trackables = {
                    any: { id: { eq: selectedElementInfo.value!.componentVersion.component.id } }
                };
            } else {
                filterFields.aggregatedBy = { any: { id: { eq: additionalFilter.aggregatedIssue } } };
            }
            const res = await request(getFilteredIssueListQuery, {
                query: filter,
                count,
                filter: filterFields
            });
            if (res) {
                return [res.searchIssues, res.searchIssues.length];
            }
        }
        return [[], 0];
    }
}
const itemManager: ItemManager<Issue, IssueOrderField> = new IssueItemManager();

function issueRoute(issue: IdObject): RouteLocationRaw {
    return {
        name: "component-issue",
        params: { issue: issue.id, trackable: selectedElementInfo.value!.componentVersion.component.id }
    };
}
</script>
<style scoped>
.issue-item {
    min-width: 0;
}

.open-issue-chip :deep(.v-icon:not(.mdi-close)) {
    color: rgb(var(--v-theme-issue-open));
}
.closed-issue-chip :deep(.v-icon:not(.mdi-close)) {
    color: rgb(var(--v-theme-issue-closed));
}
</style>
