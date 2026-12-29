<template>
    <CreateIssueDialog :trackable="trackableId" @created-issue="(issue: IdObject) => selectIssue(issue)" />
    <ImportIssueDialog :trackable="trackableId" @imported-issue="(issue: IdObject) => selectIssue(issue)" />
</template>
<script lang="ts" setup>
import type { IdObject } from "@/util/types";
import { useRouter, useRoute, type RouteLocationRaw } from "vue-router";
import CreateIssueDialog from "./dialog/CreateIssueDialog.vue";
import ImportIssueDialog from "./dialog/ImportIssueDialog.vue";
import { useRouteParam } from "@/util/routing/useRouteParam";

const router = useRouter();
const route = useRoute();

const trackableId = useRouteParam("trackable");

function selectIssue(issue: IdObject) {
    router.push(issueRoute(issue));
}

function issueRoute(issue: IdObject): RouteLocationRaw {
    return {
        name: (route.name as string).replace(/s$/, ""),
        params: { issue: issue.id, trackable: trackableId.value }
    };
}
</script>
