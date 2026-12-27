<template>
    <v-dialog v-model="dialog" width="auto">
        <v-card color="surface-elevated-3" rounded="lger" class="pa-3 publish-dialog-content" elevation="0">
            <v-card-title class="pl-4">Publish to IMS project</v-card-title>
            <v-card-text class="text-medium-emphasis pb-4">
                Publishing lets the sync export this issue to the IMS project, even if the project only accepts content
                made in this Gropius instance ("sensitive" projects). It is exported in the next sync cycle.
                Unpublishing stops the export, but does not delete a copy that already exists.
            </v-card-text>
            <div class="targets px-4">
                <div v-if="targets == undefined" class="d-flex justify-center pa-4">
                    <v-progress-circular indeterminate />
                </div>
                <div v-else-if="targets.length == 0" class="text-medium-emphasis pb-2">
                    None of the components and projects of this issue syncs to an IMS project you can see.
                </div>
                <div v-else class="d-flex flex-column ga-2">
                    <div v-for="target in targets" :key="target.id" class="publish-target d-flex align-center pa-3">
                        <v-icon icon="$ims" class="mr-3 flex-0-0" />
                        <div class="flex-1-1 min-width-0">
                            <div class="d-flex align-center flex-wrap ga-1">
                                <span class="text-high-emphasis">{{ target.name }}</span>
                                <v-chip v-if="target.policyErrors.length > 0" size="x-small" color="error">
                                    Invalid sync policy
                                </v-chip>
                                <v-chip
                                    v-else-if="target.policy.exportPolicy == 'LOCAL_ONLY'"
                                    size="x-small"
                                    color="primary"
                                >
                                    Sensitive
                                </v-chip>
                                <v-chip v-if="isPublished(target.id)" size="x-small" color="success">
                                    Published
                                </v-chip>
                            </div>
                            <div class="text-body-2 text-medium-emphasis">
                                {{ target.ims?.name }} · syncs {{ target.trackableName }}
                            </div>
                            <div v-if="target.policyErrors.length > 0" class="text-body-2 text-error">
                                The sync policy of this IMS project is invalid ({{
                                    target.policyErrors.map(syncPolicyErrorText).join("; ")
                                }}), so the sync does not sync it at all until the policy is fixed.
                            </div>
                            <div v-else-if="target.policy.direction == 'IMPORT_ONLY'" class="text-body-2 text-warning">
                                This IMS project is import only, the sync does not export to it.
                            </div>
                            <div
                                v-else-if="target.policy.exportPolicy != 'LOCAL_ONLY'"
                                class="text-body-2 text-medium-emphasis"
                            >
                                Exports issues of {{ target.trackableName }} without publishing.
                            </div>
                        </div>
                        <DefaultButton
                            v-if="isPublished(target.id)"
                            variant="text"
                            color="error"
                            class="ml-3"
                            :disabled="blocked"
                            @click="unpublish(target)"
                        >
                            Unpublish
                        </DefaultButton>
                        <DefaultButton
                            v-else
                            variant="tonal"
                            color="primary"
                            class="ml-3"
                            :disabled="blocked"
                            @click="publish(target)"
                        >
                            Publish
                        </DefaultButton>
                    </div>
                </div>
            </div>
            <v-card-actions>
                <v-spacer />
                <DefaultButton variant="text" color="" @click="dialog = false">Close</DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script lang="ts" setup>
import { graphql } from "@/gql";
import { queryNodeThrow, requestThrow } from "@/gql/client";
import type { SyncImsProjectInfoFragment } from "@/gql/graphql";
import {
    effectiveSyncPolicy,
    SYNC_POLICY_FIELD,
    syncPolicyErrors,
    syncPolicyErrorText,
    type SyncPolicy,
    type SyncPolicyError
} from "@/util/sync/syncPolicy";
import { useBlockingWithErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, type PropType } from "vue";

const getIssuePublishTargetsQuery = graphql(`
    query getIssuePublishTargets($id: ID!, $policyField: String!) {
        node(id: $id) {
            id
            ... on Issue {
                trackables {
                    nodes {
                        id
                        name
                        syncsTo {
                            nodes {
                                ...SyncIMSProjectInfo
                                syncPolicy: templatedField(name: $policyField)
                            }
                        }
                    }
                }
            }
        }
    }
`);

const publishIssueToIMSProjectMutation = graphql(`
    mutation publishIssueToIMSProject($issue: ID!, $imsProject: ID!) {
        publishIssueToIMSProject(input: { issue: $issue, imsProject: $imsProject }) {
            issue {
                id
                publishedTo {
                    nodes {
                        ...SyncIMSProjectInfo
                    }
                }
            }
        }
    }
`);

const unpublishIssueFromIMSProjectMutation = graphql(`
    mutation unpublishIssueFromIMSProject($issue: ID!, $imsProject: ID!) {
        unpublishIssueFromIMSProject(input: { issue: $issue, imsProject: $imsProject }) {
            issue {
                id
                publishedTo {
                    nodes {
                        ...SyncIMSProjectInfo
                    }
                }
            }
        }
    }
`);

interface PublishTarget extends SyncImsProjectInfoFragment {
    trackableName: string;
    policy: SyncPolicy;
    /** Not empty if the stored policy is invalid: then the sync does not sync the IMS project at all */
    policyErrors: SyncPolicyError[];
}

const props = defineProps({
    issue: {
        type: String,
        required: true
    },
    publishedTo: {
        type: Array as PropType<SyncImsProjectInfoFragment[]>,
        required: true
    }
});

const emit = defineEmits<{
    (event: "update:publishedTo", value: SyncImsProjectInfoFragment[]): void;
}>();

const dialog = defineModel({
    type: Boolean,
    default: false
});

const [blockWithErrorMessage, blocked] = useBlockingWithErrorMessage();

const targets = computedAsync(
    async () => {
        if (!dialog.value) {
            return undefined;
        }
        const issue = await withErrorMessage(
            () =>
                queryNodeThrow(getIssuePublishTargetsQuery, "Issue", {
                    id: props.issue,
                    policyField: SYNC_POLICY_FIELD
                }),
            "Error loading the IMS projects of the issue"
        );
        const result: PublishTarget[] = [];
        for (const trackable of issue.trackables.nodes) {
            for (const imsProject of trackable.syncsTo.nodes) {
                const { syncPolicy, ...info } = imsProject;
                result.push({
                    ...info,
                    trackableName: trackable.name,
                    policy: effectiveSyncPolicy(syncPolicy),
                    policyErrors: syncPolicyErrors(syncPolicy)
                });
            }
        }
        return result;
    },
    undefined,
    { lazy: true }
);

const publishedIds = computed(() => new Set(props.publishedTo.map((project) => project.id)));

function isPublished(id: string): boolean {
    return publishedIds.value.has(id);
}

async function publish(target: PublishTarget) {
    const res = await blockWithErrorMessage(
        () => requestThrow(publishIssueToIMSProjectMutation, { issue: props.issue, imsProject: target.id }),
        "Error publishing the issue"
    );
    emit("update:publishedTo", res.publishIssueToIMSProject.issue.publishedTo.nodes);
}

async function unpublish(target: PublishTarget) {
    const res = await blockWithErrorMessage(
        () => requestThrow(unpublishIssueFromIMSProjectMutation, { issue: props.issue, imsProject: target.id }),
        "Error unpublishing the issue"
    );
    emit("update:publishedTo", res.unpublishIssueFromIMSProject.issue.publishedTo.nodes);
}
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.publish-dialog-content {
    width: min(600px, 90vw);
}

// with many projects the list scrolls, so that the button below it stays visible
.targets {
    min-height: 0;
    overflow-y: auto;
}

.publish-target {
    border-radius: 12px;
    background: rgb(var(--v-theme-surface-container));
}

.min-width-0 {
    min-width: 0;
}

// the dialog itself scrolls, and the button of a project is below its text
@media #{breakpoints.$phone} {
    .targets {
        flex-shrink: 0;
        overflow: visible;
    }

    .publish-target {
        flex-wrap: wrap;
        justify-content: flex-end;
    }

    .min-width-0 {
        flex-basis: calc(100% - 48px) !important;
    }
}
</style>
