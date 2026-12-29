<template>
    <EditableCompartment name="Sync" :editable="false">
        <template #display>
            <div class="pr-2 pb-2">
                <div class="d-flex align-start mb-2">
                    <v-icon :icon="isImported ? 'mdi-import' : 'mdi-home-outline'" size="small" class="mr-2 mt-1" />
                    <div class="flex-1-1 min-width-0">
                        <template v-if="isImported">
                            Imported from
                            <span class="text-high-emphasis">{{ issue.importedFrom?.name ?? "an IMS project" }}</span>
                            <div class="text-caption text-medium-emphasis">
                                {{ hopsDescription(issue.provenance.hops) }}
                            </div>
                        </template>
                        <template v-else>
                            Local issue
                            <div class="text-caption text-medium-emphasis">Created in this Gropius instance</div>
                        </template>
                        <div v-if="issue.origin" class="text-caption text-medium-emphasis origin-id">
                            Origin <code>{{ issue.origin }}</code>
                            <v-tooltip activator="parent" location="bottom">
                                <div>Family identity (origin id) of this issue, shared by all its copies.</div>
                                <div v-for="alias in issue.originAliases" :key="alias">Alias: {{ alias }}</div>
                            </v-tooltip>
                        </div>
                    </div>
                </div>
                <div class="text-subtitle-2 mt-3 mb-1">Synced copies</div>
                <div v-if="links == undefined" class="text-medium-emphasis text-body-2">Loading...</div>
                <div v-else-if="issueLinks.length == 0" class="text-medium-emphasis text-body-2">
                    Not synced to any IMS project you can see
                </div>
                <div v-for="link in issueLinks" :key="link.id" class="sync-link pa-2 mb-1">
                    <div class="d-flex align-center ga-1">
                        <span class="link-name text-high-emphasis text-truncate flex-1-1">
                            {{ link.imsProject?.name ?? "Unknown IMS project" }}
                        </span>
                        <v-chip
                            v-if="link.state != undefined"
                            size="x-small"
                            :color="syncLinkStateInfo(link).color"
                            :prepend-icon="syncLinkStateInfo(link).icon"
                            class="flex-0-0"
                        >
                            {{ syncLinkStateInfo(link).label }}
                            <v-tooltip activator="parent" location="bottom" max-width="300">
                                {{ syncLinkStateInfo(link).description }}
                            </v-tooltip>
                        </v-chip>
                    </div>
                    <div class="d-flex align-center flex-wrap ga-1 text-body-2 text-medium-emphasis">
                        <a
                            v-if="safeHttpUrl(link.nativeUrl)"
                            :href="safeHttpUrl(link.nativeUrl)"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="native-link"
                        >
                            {{ nativeLabel(link) }}<v-icon icon="mdi-open-in-new" size="x-small" class="ml-1" />
                        </a>
                        <span v-else-if="nativeLabel(link)">{{ nativeLabel(link) }}</span>
                        <template v-if="link.owned != undefined">
                            <span v-if="nativeLabel(link)">·</span>
                            <span>
                                {{ link.owned ? "owned" : "not owned" }}
                                <v-tooltip activator="parent" location="bottom" max-width="300">
                                    {{
                                        link.owned
                                            ? "Owned: this Gropius instance created the native issue and may edit it."
                                            : "Not owned: the native issue was created by someone else, the sync does not edit its fields."
                                    }}
                                </v-tooltip>
                            </span>
                        </template>
                        <template v-if="link.lastSyncedAt">
                            <span v-if="nativeLabel(link) || link.owned != undefined">·</span>
                            <span>synced <RelativeTimeWrapper :time="link.lastSyncedAt" /></span>
                        </template>
                    </div>
                    <v-alert
                        v-if="isUntrusted(link.trust)"
                        type="warning"
                        variant="tonal"
                        density="compact"
                        class="mt-1 text-body-2"
                        icon="mdi-shield-alert-outline"
                    >
                        Untrusted copy
                        <v-tooltip activator="parent" location="bottom" max-width="300">
                            {{ untrustedDescription }}
                        </v-tooltip>
                    </v-alert>
                </div>
                <div v-if="commentLinkCount > 0" class="text-caption text-medium-emphasis">
                    {{ commentLinkCount }} synced comment{{ commentLinkCount == 1 ? "" : "s" }}
                </div>
                <div v-if="fallback" class="text-caption text-medium-emphasis mt-1">
                    State, trust and ownership of copies are not available from this backend.
                </div>
                <template v-if="issue.publishedTo.nodes.length > 0 || canPublish">
                    <div class="text-subtitle-2 mt-3 mb-1">Published to</div>
                    <div class="published d-flex flex-wrap ga-1">
                        <v-chip
                            v-for="project in issue.publishedTo.nodes"
                            :key="project.id"
                            size="small"
                            prepend-icon="$ims"
                            :closable="canPublish"
                            @click:close="unpublish(project.id)"
                        >
                            {{ project.name }}
                        </v-chip>
                        <span v-if="issue.publishedTo.nodes.length == 0" class="text-medium-emphasis text-body-2">
                            Not published
                        </span>
                    </div>
                </template>
                <DefaultButton
                    v-if="canPublish"
                    variant="tonal"
                    size="small"
                    prepend-icon="mdi-publish"
                    class="mt-3"
                    @click="publishDialog = true"
                >
                    Publish to IMS project…
                </DefaultButton>
                <PublishIssueDialog
                    v-if="canPublish"
                    v-model="publishDialog"
                    :issue="issue.id"
                    :published-to="issue.publishedTo.nodes"
                    @update:published-to="updatePublishedTo"
                />
            </div>
        </template>
    </EditableCompartment>
</template>
<script lang="ts" setup>
import EditableCompartment from "@/components/EditableCompartment.vue";
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import PublishIssueDialog from "@/components/dialog/PublishIssueDialog.vue";
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type { IssueSyncInfoFragment, SyncImsProjectInfoFragment } from "@/gql/graphql";
import { safeHttpUrl } from "@/util/sync/safeUrl";
import { fetchIssueSyncLinks, type SyncLinkView } from "@/util/sync/syncApi";
import {
    hopsDescription,
    isUntrusted,
    nativeNumberText,
    syncLinkStateInfo,
    untrustedDescription
} from "@/util/sync/syncDisplay";
import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref, type PropType } from "vue";

const unpublishIssueFromIMSProjectForChipMutation = graphql(`
    mutation unpublishIssueFromIMSProjectForChip($issue: ID!, $imsProject: ID!) {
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

const props = defineProps({
    issue: {
        type: Object as PropType<IssueSyncInfoFragment & { id: string }>,
        required: true
    },
    /** MANAGE_ISSUES on the issue, required to (un)publish */
    canPublish: {
        type: Boolean,
        required: true
    },
    /** Changing this reloads the sync links */
    reloadDependency: {
        type: Number,
        default: 0
    }
});

const publishDialog = ref(false);

const linksResult = computedAsync(
    async () => {
        props.reloadDependency;
        return await withErrorMessage(() => fetchIssueSyncLinks(props.issue.id), "Error loading sync links");
    },
    undefined,
    { shallow: false }
);

const links = computed(() => (linksResult.value?.available ? linksResult.value.value : undefined));
const fallback = computed(() => linksResult.value?.available && linksResult.value.source == "fallback");

const issueLinks = computed(() => (links.value ?? []).filter((link) => link.kind == "ISSUE"));
const commentLinkCount = computed(() => (links.value ?? []).filter((link) => link.kind == "COMMENT").length);

const isImported = computed(() => props.issue.provenance.kind == "IMPORTED");

function nativeLabel(link: SyncLinkView): string {
    if (link.nativeNumber) {
        return nativeNumberText(link.nativeNumber);
    } else if (safeHttpUrl(link.nativeUrl)) {
        return "Open";
    } else if (link.nativeUrl) {
        // not an http(s) URL, so it is not rendered as a link, only shown as plain text
        return link.nativeUrl;
    } else if (link.state == "PENDING") {
        return "being created";
    }
    return "";
}

function updatePublishedTo(projects: SyncImsProjectInfoFragment[]) {
    // the issue is the reactive issue of the issue view, like the other compartments of the sidebar update it
    props.issue.publishedTo.nodes = projects;
}

async function unpublish(imsProject: string) {
    const res = await withErrorMessage(
        () => requestThrow(unpublishIssueFromIMSProjectForChipMutation, { issue: props.issue.id, imsProject }),
        "Error unpublishing the issue"
    );
    updatePublishedTo(res.unpublishIssueFromIMSProject.issue.publishedTo.nodes);
}
</script>
<style scoped lang="scss">
@use "@/styles/breakpoints";

.min-width-0 {
    min-width: 0;
}

.sync-link {
    border-radius: 12px;
    background: rgb(var(--v-theme-surface-container-high));
}

.native-link {
    color: rgb(var(--v-theme-primary));
    text-decoration: none;
}

.origin-id {
    word-break: break-all;
}

@media #{breakpoints.$mobile} {
    .link-name {
        white-space: normal;
        overflow-wrap: anywhere;
    }

    .native-link {
        display: inline-flex;
        align-items: center;
        min-width: 44px;
        min-height: 44px;
        overflow-wrap: anywhere;
    }

    .published {
        gap: 8px;

        .v-chip {
            min-height: 36px;
        }
    }
}
</style>
