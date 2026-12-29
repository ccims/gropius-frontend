<template>
    <BaseLayout>
        <template #content>
            <div class="pa-4 pa-md-8 h-100 overflow-y-auto">
                <template v-if="isAttachmentId(attachmentId)">
                    <div v-if="attachment != undefined" class="d-flex flex-wrap align-center ga-2">
                        <div class="flex-1-1 details">
                            <h1 class="text-h5 text-break">{{ attachment.name }}</h1>
                            <div v-if="attachment.size != undefined && !isRemoved" class="text-medium-emphasis">
                                {{ formatBytes(attachment.size) }}
                                <template v-if="attachment.width != undefined && attachment.height != undefined">
                                    · {{ attachment.width }} × {{ attachment.height }}
                                </template>
                            </div>
                        </div>
                        <DefaultButton
                            v-if="attachment.removal != undefined && !isRemoved"
                            variant="text"
                            color="error"
                            class="mx-n4"
                            prepend-icon="mdi-delete"
                            :loading="removing"
                        >
                            Remove image
                            <ConfirmationDialog
                                title="Remove image?"
                                :message="removalMessage(attachment.removal.isOnIMS)"
                                confirm-text="Remove"
                                @confirm="removeImage"
                            />
                        </DefaultButton>
                    </div>
                    <Markdown
                        :key="attachmentId"
                        :model-value="attachmentImageMarkdown(attachmentId, attachment?.name ?? '')"
                        :edit-mode="false"
                        :editable="false"
                        class="my-4"
                    />
                    <template v-if="issues.length > 0">
                        <h2 class="text-h6">Used in</h2>
                        <ul class="ml-5 text-break">
                            <li v-for="issue in issues" :key="issue.id">
                                <router-link :to="issue.route">{{ issue.title }}</router-link>
                            </li>
                        </ul>
                    </template>
                </template>
                <div v-else class="text-medium-emphasis">This is not the address of an image.</div>
            </div>
        </template>
    </BaseLayout>
</template>
<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { computedAsync } from "@vueuse/core";
import BaseLayout from "@/components/BaseLayout.vue";
import Markdown from "@/components/Markdown.vue";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import { graphql } from "@/gql";
import { queryNodeThrow, requestThrow } from "@/gql/client";
import { formatBytes } from "@/util/attachments/attachmentError";
import { forgetRemovedAttachment } from "@/util/attachments/attachmentImages";
import { attachmentImageMarkdown } from "@/util/attachments/attachmentMarkdown";
import { isAttachmentId } from "@/util/attachments/attachmentReference";
import { removalMessage } from "@/util/attachments/attachmentMessage";
import { useRouteParam } from "@/util/routing/useRouteParam";
import { useBlockingWithErrorMessage } from "@/util/withErrorMessage";

const route = useRoute();
const attachmentId = useRouteParam("attachment");

const getAttachmentQuery = graphql(`
    query getAttachment($id: ID!) {
        node(id: $id) {
            __typename
            ... on Attachment {
                id
                name
                size
                width
                height
                state
                removal {
                    isOnIMS
                }
                issues(first: 20) {
                    nodes {
                        id
                        title
                        trackables(first: 1) {
                            nodes {
                                __typename
                                id
                            }
                        }
                    }
                }
            }
        }
    }
`);

const removeAttachmentMutation = graphql(`
    mutation removeAttachment($id: ID!) {
        removeAttachment(input: { attachment: $id }) {
            __typename
        }
    }
`);

// Only what is shown around the image. The image itself says what is wrong if it cannot be shown
const attachment = computedAsync(async () => {
    if (!isAttachmentId(attachmentId.value)) {
        return undefined;
    }
    try {
        return await queryNodeThrow(getAttachmentQuery, "Attachment", { id: attachmentId.value });
    } catch (error) {
        console.error("Failed to load the details of the attachment:", error);
        return undefined;
    }
});

const removedId = ref<string>();
const isRemoved = computed(() => attachment.value?.state === "REMOVED" || removedId.value === attachmentId.value);
const [removeWithErrorMessage, removing] = useBlockingWithErrorMessage();

async function removeImage() {
    const id = attachmentId.value;
    await removeWithErrorMessage(
        () => requestThrow(removeAttachmentMutation, { id }),
        "Failed to remove the image. Reload the page and try again."
    );
    forgetRemovedAttachment(id);
    removedId.value = id;
}

const issues = computed(() =>
    (attachment.value?.issues.nodes ?? []).flatMap((issue) => {
        const trackable = issue.trackables.nodes[0];
        return trackable != undefined
            ? [
                  {
                      id: issue.id,
                      title: issue.title,
                      route: {
                          name: trackable.__typename == "Component" ? "component-issue" : "project-issue",
                          params: { trackable: trackable.id, issue: issue.id }
                      }
                  }
              ]
            : [];
    })
);
</script>
<style scoped>
/* the button moves below a long name */
.details {
    min-width: min(100%, 200px);
}
</style>
