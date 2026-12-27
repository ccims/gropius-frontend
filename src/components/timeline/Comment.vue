<template>
    <TimelineItemBase>
        <div
            class="d-flex align-start"
            :class="{
                'mb-5': !newComment
            }"
        >
            <User
                v-if="item.createdBy"
                :user="item.createdBy"
                :show-name="false"
                size="x-large"
                class="comment-avatar"
            ></User>
            <v-icon
                v-else
                icon="mdi-account"
                color="background"
                size="x-large"
                class="backup-icon rounded-circle comment-avatar"
            ></v-icon>
            <v-hover>
                <template #default="{ isHovering, props }">
                    <v-sheet
                        :border="selected ? 'primary-container md medium-emphasis' : true"
                        class="flex-1-1 overflow-hidden pa-3 comment-content"
                        rounded="lger"
                        v-bind="props"
                    >
                        <v-sheet
                            v-if="!newComment"
                            class="d-flex align-center mx-n3 mt-n3 px-3 py-1 comment-top-bar"
                            :color="selected ? 'primary-container' : 'surface-container'"
                            rounded="lg"
                        >
                            <div
                                class="text-subtitle text-medium-emphasis flex-1-1"
                                :class="{
                                    'text-on-primary-container': selected,
                                    'text-decoration-line-through': isDeleted
                                }"
                            >
                                <User v-if="item.createdBy != undefined" :user="item.createdBy" :show-avatar="xs" />
                                commented
                                <RelativeTimeWrapper :time="item.createdAt" />
                                <template v-if="!newComment">
                                    <SyncViaMarker
                                        :provenance="item.provenance"
                                        :imported-from="item.importedFrom"
                                        class="ml-2"
                                    />
                                    <SyncViaMarker
                                        v-if="showBodyEditMarker"
                                        :provenance="item.bodyProvenance"
                                        :imported-from="bodyEditImportedFrom"
                                        edit
                                        class="ml-2"
                                    />
                                </template>
                            </div>
                            <v-spacer />
                            <v-fade-transition>
                                <div
                                    v-show="issue?.comment && (isHovering || menuOpen || !canHover)"
                                    class="flex-shrink-0"
                                >
                                    <IconButton :disabled="isDeleted || !issue?.comment" @click="reply">
                                        <v-icon icon="mdi-reply" />
                                        <v-tooltip activator="parent" location="top"> Reply </v-tooltip>
                                    </IconButton>
                                    <IconButton>
                                        <v-icon icon="mdi-dots-vertical" />
                                        <v-menu
                                            activator="parent"
                                            location="bottom end"
                                            @update:model-value="(isOpen) => (menuOpen = isOpen)"
                                        >
                                            <v-list>
                                                <v-list-item
                                                    :disabled="!canCurrentlyModify || editMode"
                                                    @click="activateEditMode"
                                                >
                                                    <v-list-item-title>Edit</v-list-item-title>
                                                    <template #prepend>
                                                        <v-icon icon="mdi-pencil" />
                                                    </template>
                                                </v-list-item>
                                                <v-list-item
                                                    :disabled="
                                                        !canCurrentlyModify ||
                                                        item.__typename === 'Body' ||
                                                        editMode ||
                                                        submitDisabled
                                                    "
                                                    @click=""
                                                >
                                                    <v-list-item-title>Delete</v-list-item-title>
                                                    <template #prepend>
                                                        <v-icon icon="mdi-delete" />
                                                    </template>
                                                    <ConfirmationDialog
                                                        title="Delete comment?"
                                                        message="Are you sure you want to delete this comment?"
                                                        confirm-text="Delete"
                                                        @confirm="deleteComment"
                                                    />
                                                </v-list-item>
                                            </v-list>
                                        </v-menu>
                                    </IconButton>
                                </div>
                            </v-fade-transition>
                        </v-sheet>
                        <v-expand-transition>
                            <div v-if="answers">
                                <v-card
                                    color="surface-container"
                                    rounded="lg"
                                    elevation="1"
                                    class="answer-card pa-3 d-flex align-center"
                                    :class="{
                                        'mt-3': !newComment
                                    }"
                                    @click="selectAnswers"
                                >
                                    <div class="flex-1-1 answer-wrapper">
                                        <div
                                            class="text-medium-emphasis text-subtitle flex-1-1"
                                            :class="{
                                                'text-decoration-line-through': isItemDeleted(answers)
                                            }"
                                        >
                                            <User v-if="answers.createdBy != undefined" :user="answers.createdBy" />
                                            commented
                                            <RelativeTimeWrapper :time="answers.createdAt" />
                                        </div>
                                        <div v-if="!isItemDeleted(answers)" class="text-ellipsis">
                                            {{ markdownToText(answers.body) }}
                                        </div>
                                        <div v-else class="text-medium-emphasis font-italic text-ellipsis">
                                            {{ deletedText }}
                                        </div>
                                    </div>
                                    <v-btn
                                        v-if="newComment"
                                        icon
                                        variant="plain"
                                        size="x-large"
                                        density="compact"
                                        class="mr-n3"
                                        color="error"
                                        @click="resetAnswers"
                                    >
                                        <v-icon icon="mdi-close-circle-outline" />
                                    </v-btn>
                                </v-card>
                            </div>
                        </v-expand-transition>
                        <Markdown
                            v-if="!isDeleted && (!!itemBody || editMode)"
                            v-model="itemBody"
                            v-model:uploading="uploading"
                            :edit-mode="editMode"
                            :editable="canCurrentlyModify"
                            class="mt-2"
                            @update:model-value="updatedItemBody($event)"
                        />
                        <div v-else class="mt-2 text-medium-emphasis font-italic">
                            {{ isDeleted ? deletedText : noDescriptionText }}
                        </div>
                        <div v-if="editMode" class="mx-n3">
                            <v-divider />
                            <div class="d-flex justify-end mt-2">
                                <template v-if="!newComment">
                                    <DefaultButton
                                        variant="outlined"
                                        color="error"
                                        @click="!hasChanged && cancelComment()"
                                    >
                                        Cancel
                                        <ConfirmationDialog
                                            v-if="hasChanged"
                                            title="Discard changes?"
                                            message="Are you sure you want to discard your changes?"
                                            confirm-text="Discard"
                                            @confirm="cancelComment"
                                        />
                                    </DefaultButton>
                                    <DefaultButton
                                        color="primary"
                                        class="mx-3"
                                        :disabled="submitDisabled || uploading"
                                        @click="saveComment(itemBody)"
                                        >Save</DefaultButton
                                    >
                                </template>
                                <DefaultButton
                                    v-else
                                    color="primary"
                                    class="mx-3"
                                    :disabled="submitDisabled || uploading"
                                    @click="createComment"
                                >
                                    Comment
                                </DefaultButton>
                            </div>
                        </div>
                    </v-sheet>
                </template>
            </v-hover>
        </div>
    </TimelineItemBase>
</template>
<script setup lang="ts">
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import { computed, inject, type PropType, ref } from "vue";
import TimelineItemBase, { type TimelineItemType } from "./TimelineItemBase.vue";
import User from "@/components/info/User.vue";
import RelativeTimeWrapper from "../RelativeTimeWrapper.vue";
import Markdown from "@/components/Markdown.vue";
import { useBlockingWithErrorMessage } from "@/util/withErrorMessage";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import { reportUnavailableAttachments } from "@/util/attachments/attachmentUnavailable";
import { markdownToText } from "@/util/markdownToText";
import { useRouter } from "vue-router";
import { useDisplay } from "vuetify";
import { issueKey } from "@/util/keys";
import type { CommentTimelineInfoFragment, SyncImsProjectInfoFragment } from "@/gql/graphql";
import SyncViaMarker from "@/components/sync/SyncViaMarker.vue";
import { resolveSyncProject } from "@/util/sync/syncApi";
import { computedAsync } from "@vueuse/core";
import { useCanHover } from "@/util/useCanHover";

const updateBodyMutation = graphql(`
    mutation updateBodyForTimeline($id: ID!, $body: String!) {
        updateBody(input: { id: $id, body: $body }) {
            body {
                id
                body
                unavailableAttachments
                bodyLastEditedAt
                bodyLastEditedBy {
                    ...DefaultUserInfo
                }
                bodyProvenance {
                    ...SyncProvenanceInfo
                }
            }
        }
    }
`);

const updateIssueCommentMutation = graphql(`
    mutation updateIssueCommentForTimeline($id: ID!, $body: String!) {
        updateIssueComment(input: { id: $id, body: $body }) {
            issueComment {
                id
                body
                unavailableAttachments
                bodyLastEditedAt
                bodyLastEditedBy {
                    ...DefaultUserInfo
                }
                bodyProvenance {
                    ...SyncProvenanceInfo
                }
            }
        }
    }
`);

const createIssueCommentMutation = graphql(`
    mutation createIssueCommentForTimeline($issue: ID!, $body: String!, $answers: ID) {
        createIssueComment(input: { issue: $issue, body: $body, answers: $answers }) {
            issueComment {
                ...IssueCommentTimelineInfo
                unavailableAttachments
            }
        }
    }
`);

const deleteIssueCommentMutation = graphql(`
    mutation deleteIssueCommentForTimeline($id: ID!) {
        deleteIssueComment(input: { id: $id }) {
            issueComment {
                ...IssueCommentTimelineInfo
            }
        }
    }
`);

export type Comment = (
    Omit<TimelineItemType<"IssueComment">, "createdBy"> | Omit<TimelineItemType<"Body">, "createdBy">
) &
    Partial<Pick<TimelineItemType<"IssueComment">, "createdBy">>;

const props = defineProps({
    item: {
        type: Object as PropType<Comment>,
        required: true
    },
    newComment: {
        type: Boolean,
        default: false
    },
    selected: {
        type: Boolean,
        default: false
    },
    isModerator: {
        type: Boolean,
        required: true
    }
});
const emit = defineEmits<{
    (event: "updateItem", value: Comment): void;
    (event: "addItem", value: TimelineItemType<"IssueComment">): void;
    (event: "replyTo", value: string): void;
    (event: "resetAnswers"): void;
}>();

const issue = inject(issueKey);
const menuOpen = ref(false);
const editMode = ref(props.newComment);
const itemBody = ref(props.item.body);
const hasChanged = ref(false);
const uploading = ref(false);
const router = useRouter();
const { xs } = useDisplay();
const canHover = useCanHover();
const [blockWithErrorMessage, submitDisabled] = useBlockingWithErrorMessage();

const deletedText = "This comment has been deleted";
const noDescriptionText = "No description provided";

const answersId = computed(() => {
    const item = props.item;
    const currentIssue = issue?.value;
    if (
        item.__typename === "IssueComment" &&
        currentIssue != undefined &&
        "comment" in currentIssue &&
        item.answers?.id != undefined
    ) {
        return item.answers?.id;
    }
    return null;
});

const answers = computed(() => {
    const id = answersId.value;
    const currentIssue = issue?.value;
    if (id != undefined && currentIssue && "timelineItems" in currentIssue) {
        return currentIssue.timelineItems?.nodes?.find((c: any) => c.id === id) as Comment;
    }
    return null;
});

const isDeleted = computed(() => {
    const item = props.item;
    return isItemDeleted(item);
});

const canCurrentlyModify = computed(() => {
    return props.isModerator && !isDeleted.value;
});

// the body was last changed by an imported edit which is not part of the imported item itself
const showBodyEditMarker = computed(() => {
    const bodyProvenance = props.item.bodyProvenance;
    const provenance = props.item.provenance;
    if (bodyProvenance?.kind !== "IMPORTED" || props.item.bodyLastEditedAt == props.item.createdAt) {
        return false;
    }
    return (
        provenance?.kind !== "IMPORTED" ||
        provenance.projectId !== bodyProvenance.projectId ||
        provenance.nativeId !== bodyProvenance.nativeId
    );
});

// importedFrom is the project of the item; the project of a later edit from another project is resolved by id
const bodyEditImportedFrom = computedAsync(async (): Promise<SyncImsProjectInfoFragment | null> => {
    const importedFrom = props.item.importedFrom;
    const projectId = props.item.bodyProvenance?.projectId;
    if (importedFrom != undefined && importedFrom.id === projectId) {
        return importedFrom;
    }
    if (!showBodyEditMarker.value || projectId == undefined) {
        return null;
    }
    const project = await resolveSyncProject(projectId);
    return project != null ? { __typename: "IMSProject", id: projectId, name: project.name, ims: null } : null;
}, null);

function isItemDeleted(item: Comment) {
    return item.__typename === "IssueComment" && item.isDeleted;
}

function activateEditMode() {
    editMode.value = true;
}

async function updatedItemBody(value: string) {
    hasChanged.value = true;
    if (canCurrentlyModify.value && !editMode.value) {
        saveComment(value);
    }
}

async function saveComment(newContent: string) {
    let newItem: CommentTimelineInfoFragment & { unavailableAttachments: string[] };
    if (props.item.__typename === "Body") {
        const newBody = await blockWithErrorMessage(async () => {
            return await requestThrow(updateBodyMutation, { id: props.item.id, body: newContent });
        }, "Error updating body");
        newItem = newBody.updateBody.body;
    } else {
        const newComment = await blockWithErrorMessage(async () => {
            return await requestThrow(updateIssueCommentMutation, { id: props.item.id, body: newContent });
        }, "Error updating comment");
        newItem = newComment.updateIssueComment.issueComment!;
    }
    props.item.bodyLastEditedAt = newItem.bodyLastEditedAt;
    props.item.bodyLastEditedBy = newItem.bodyLastEditedBy;
    props.item.body = newItem.body;
    props.item.bodyProvenance = newItem.bodyProvenance;
    if (editMode.value) {
        // not after ticking a task, which has nothing to do with the images
        reportUnavailableAttachments(newItem.body, newItem.unavailableAttachments);
    }
    editMode.value = false;
    hasChanged.value = false;
}

async function createComment() {
    const newComment = await blockWithErrorMessage(async () => {
        const currentIssue = issue?.value;
        if (!currentIssue || !("id" in currentIssue)) {
            throw new Error("Issue not available");
        }
        return await requestThrow(createIssueCommentMutation, {
            issue: currentIssue.id,
            body: itemBody.value,
            answers: answersId.value
        });
    }, "Error creating comment");
    const { unavailableAttachments, ...item } = newComment.createIssueComment.issueComment!;
    reportUnavailableAttachments(item.body, unavailableAttachments);
    emit("addItem", item);
    itemBody.value = "";
}

function cancelComment() {
    itemBody.value = props.item.body;
    editMode.value = false;
}

function reply() {
    emit("replyTo", props.item.id);
}

function resetAnswers() {
    emit("resetAnswers");
}

function selectAnswers() {
    router.replace({
        query: {
            item: answersId.value
        }
    });
}

async function deleteComment() {
    const newItem = await blockWithErrorMessage(async () => {
        return await requestThrow(deleteIssueCommentMutation, { id: props.item.id });
    }, "Error deleting comment");
    emit("updateItem", newItem.deleteIssueComment.issueComment);
}
</script>
<style scoped lang="scss">
@use "sass:map";
@use "@/styles/settings.scss";
@use "vuetify/settings" as vuetify;

.comment-top-bar {
    min-height: 45px;
}

.answer-card {
    border-left: solid 5px rgb(var(--v-theme-tertiary));
}

.answer-wrapper {
    min-width: 0;
}

.comment-content {
    margin-inline-start: 8px;
    // wide content scrolls on its own
    min-width: 0;
}

// the author moves into the bar above the text
@media #{map.get(vuetify.$display-breakpoints, "xs")} {
    .comment-avatar {
        display: none;
    }

    .comment-content {
        margin-inline-start: 0;
    }
}

.backup-icon {
    background: rgb(var(--v-theme-secondary));
}
</style>
