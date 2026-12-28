<template>
    <BaseLayoutWithError
        :title-segments="titleSegments"
        :tabs="tabs"
        :right-sidebar-items="rightSidebarItems"
        :left-sidebar-items="leftSidebarItems"
        :data-present="!!ims"
        :evaluating="evaluating"
        :watch-target="imsProjectId || imsId"
    >
        <template #content>
            <router-view />
        </template>
    </BaseLayoutWithError>
</template>

<script lang="ts" setup>
import { queryNodeThrow } from "@/gql/client";
import { graphql } from "@/gql";
import { computedAsync } from "@vueuse/core";
import { computed, inject, provide, ref, shallowRef } from "vue";
import { type RouteLocationRaw, useRoute } from "vue-router";
import { eventBusKey } from "@/util/keys";
import { onEvent } from "@/util/eventBus";
import BaseLayoutWithError from "@/components/BaseLayoutWithError.vue";
import type { SideBarItem } from "@/components/SideBar.vue";
import { projectSyncReportKey, useProjectSyncReport } from "@/util/sync/projectSyncReport";
import { withErrorMessage } from "@/util/withErrorMessage";
import { useRouteParam } from "@/util/routing/useRouteParam";

const getIMSQuery = graphql(`
    query getIMS($id: ID!) {
        node(id: $id) {
            __typename
            ... on IMS {
                name
                description
                syncTrackables: hasPermission(permission: SYNC_TRACKABLES)
                admin: hasPermission(permission: ADMIN)
            }
        }
    }
`);

const getNamedNodeQuery = graphql(`
    query getNamedNode($id: ID!) {
        node(id: $id) {
            __typename
            id
            ... on Named {
                name
            }
        }
    }
`);

const route = useRoute();
const imsId = useRouteParam("ims");
const imsProjectId = useRouteParam<string | undefined>("project");
const eventBus = inject(eventBusKey);

const titleSegmentDependency = ref(0);
onEvent("title-segment-changed", () => {
    titleSegmentDependency.value++;
});
const evaluating = shallowRef(false);
const ims = computedAsync(
    async () => {
        if (!imsId.value) {
            return null;
        }
        titleSegmentDependency.value;
        return await withErrorMessage(() => {
            return queryNodeThrow(getIMSQuery, "IMS", { id: imsId.value });
        }, "Error loading IMS");
    },
    null,
    { shallow: false, evaluating }
);

const project = computedAsync(
    async () => {
        if (!imsProjectId.value) {
            return null;
        }
        titleSegmentDependency.value;
        return (await withErrorMessage(() => {
            return queryNodeThrow(getNamedNodeQuery, "Named", { id: imsProjectId.value! });
        }, "Error loading IMS project")) as { id: string; name: string };
    },
    null,
    { shallow: false }
);

const syncReport = useProjectSyncReport(imsProjectId);
provide(projectSyncReportKey, syncReport);

function imsPath(name: string): RouteLocationRaw {
    return {
        name,
        params: { ims: imsId.value }
    };
}

function imsProjectPath(name: string): RouteLocationRaw {
    return {
        name,
        params: { ims: imsId.value, project: imsProjectId.value }
    };
}

const titleSegments = computed(() => {
    const segments = [
        { icon: "$ims", path: "/imss" },
        { name: ims.value?.name ?? "", path: imsPath("ims") }
    ];
    const projectValue = project.value;
    if (projectValue != undefined && imsProjectId.value != undefined) {
        segments.push({ name: projectValue.name, path: imsProjectPath("ims-project-general") });
    }
    return segments;
});

const tabs = computed(() => {
    if (imsProjectId.value != undefined) {
        return [];
    }
    return [
        { name: "Projects", path: imsPath("ims") },
        { name: "Details", path: imsPath("ims-details-general"), exact: false }
    ];
});

const syncItems = computed<SideBarItem[]>(() => {
    const status = {
        icon: "mdi-sync",
        name: "Status",
        heading: "Sync",
        color: "secondary",
        to: imsPath("ims-project-sync")
    };
    if (syncReport.available.value == false) {
        return [status];
    }
    return [
        status,
        {
            icon: "mdi-swap-horizontal",
            name: "Mapping",
            color: "secondary",
            to: imsPath("ims-project-sync-mapping")
        },
        {
            icon: "mdi-eye",
            name: "Preview",
            color: "secondary",
            to: imsPath("ims-project-sync-preview")
        },
        {
            icon: "mdi-wrench",
            name: "Actions",
            color: "secondary",
            to: imsPath("ims-project-sync-actions"),
            badge: syncReport.heldTotal.value
        }
    ];
});

const leftSidebarItems = computed<SideBarItem[][]>(() => {
    if (route.path.includes("/details")) {
        return [
            [
                {
                    icon: "mdi-home",
                    name: "General",
                    color: "secondary",
                    to: imsPath("ims-details-general")
                },
                {
                    icon: "mdi-shield-lock",
                    name: "Access",
                    color: "secondary",
                    to: imsPath("ims-details-permissions"),
                    disabled: !(ims?.value?.admin ?? false)
                }
            ],
            [
                {
                    // not only for admins: it holds the "Allow sync others" consent of the current user
                    icon: "mdi-alert",
                    name: "Danger",
                    color: "error",
                    to: imsPath("ims-details-danger")
                }
            ]
        ];
    } else if (route.name?.toString().startsWith("ims-project-")) {
        return [
            [
                {
                    icon: "mdi-home",
                    name: "General",
                    color: "secondary",
                    to: imsPath("ims-project-general")
                }
            ],
            syncItems.value,
            [
                {
                    icon: "mdi-alert",
                    name: "Danger",
                    color: "error",
                    to: imsPath("ims-project-danger")
                }
            ]
        ];
    } else {
        return [];
    }
});

const rightSidebarItems = computed(() => {
    if (route.name == "ims-details-permissions") {
        return [
            [
                {
                    icon: "mdi-plus",
                    description: `Create permission`,
                    color: "secondary",
                    onClick: () => {
                        eventBus?.emit("create-permission", undefined);
                    }
                },
                {
                    icon: "mdi-import",
                    description: "Import permission",
                    color: "secondary",
                    onClick: () => {
                        eventBus?.emit("import-permission", undefined);
                    }
                }
            ]
        ];
    } else if (route.name == "ims") {
        return [
            [
                {
                    icon: "mdi-plus",
                    description: `Create IMS project`,
                    color: "secondary",
                    onClick: () => {
                        eventBus?.emit("create-ims-project", undefined);
                    }
                }
            ]
        ];
    } else {
        return [];
    }
});
</script>
