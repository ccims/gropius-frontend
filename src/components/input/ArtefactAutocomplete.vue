<template>
    <FetchingAutocomplete
        mode="add"
        :fetch="searchArtefacts"
        item-title="file"
        item-value="id"
        no-data-text="No artefacts found"
    >
        <template #item="{ props: itemProps, item }">
            <v-list-item v-bind="itemProps" :title="undefined">
                <ArtefactListItem :artefact="item.raw" :show-trackable="showTrackable" />
            </v-list-item>
        </template>
    </FetchingAutocomplete>
</template>
<script setup lang="ts">
import { queryNodeThrow } from "@/gql/client";
import { graphql } from "@/gql";
import type { ArtefactTimelineInfoFragment } from "@/gql/graphql";
import { artefactSearchPattern } from "@/util/artefacts/address";
import { withErrorMessage } from "@/util/withErrorMessage";
import ArtefactListItem from "../ArtefactListItem.vue";
import FetchingAutocomplete from "./FetchingAutocomplete.vue";

const props = defineProps({
    /** Artefacts of its components and projects are offered, without those it already has */
    issue: {
        type: String,
        required: true
    },
    showTrackable: {
        type: Boolean,
        default: false
    }
});

const searchArtefactsQuery = graphql(`
    query searchArtefactsForIssue($issue: ID!, $pattern: String!, $count: Int!) {
        node(id: $issue) {
            id
            ... on Issue {
                trackables {
                    nodes {
                        artefacts(
                            first: $count
                            filter: { file: { matches: $pattern }, issues: { none: { id: { eq: $issue } } } }
                            orderBy: [{ field: FILE }, { field: FROM }, { field: ID }]
                        ) {
                            nodes {
                                ...ArtefactTimelineInfo
                            }
                        }
                    }
                }
            }
        }
    }
`);

async function searchArtefacts(search: string, count: number): Promise<ArtefactTimelineInfoFragment[]> {
    return await withErrorMessage(async () => {
        const issue = await queryNodeThrow(searchArtefactsQuery, "Issue", {
            issue: props.issue,
            pattern: artefactSearchPattern(search),
            count
        });
        return issue.trackables.nodes.flatMap((trackable) => trackable.artefacts.nodes);
    }, "Error searching artefacts");
}
</script>
