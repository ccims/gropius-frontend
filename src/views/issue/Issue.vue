<template>
    <IssueDialogs />
    <!-- Selecting a teleported menu item can close the inline label editor. -->
    <CreateLabelDialog
        v-if="trackable"
        :trackable="trackable.id"
        :initial-name="initialLabelName"
        @created-label="addLabel"
    />
    <div v-if="issue" class="pl-3 pt-3 h-100 d-flex flex-column" :class="{ 'issue-page--single-column': singleColumn }">
        <div class="mb-5">
            <div class="d-flex issue-header">
                <IssueIcon :issue="issue" height="50px" class="mr-3"></IssueIcon>
                <div class="flex-1-1-0">
                    <div class="d-flex align-center" :class="{ 'flex-wrap ga-2': mobile && editTitle }">
                        <v-text-field
                            v-if="editTitle"
                            v-model="editTitleText"
                            hide-details
                            autofocus
                            class="mr-3 title-field"
                        />
                        <div v-else class="mr-3" :class="singleColumn ? 'text-h6' : mobile ? 'text-h5' : 'text-h4'">
                            {{ issue.title }}
                        </div>
                        <IconButton v-if="!!issue.manageIssues && !editTitle" @click="startEditTitle">
                            <v-icon icon="mdi-pencil" />
                            <v-tooltip activator="parent"> Edit title </v-tooltip>
                        </IconButton>
                        <template v-if="editTitle">
                            <DefaultButton variant="outlined" color="error" @click="cancelEditTitle">
                                Cancel
                            </DefaultButton>
                            <DefaultButton color="primary" class="mx-3" :disabled="disableSaveTitle" @click="saveTitle"
                                >Save</DefaultButton
                            >
                        </template>
                    </div>
                    <div class="text-medium-emphasis text-subtitle-1">
                        Opened by <User :user="issue.createdBy" /> <RelativeTimeWrapper :time="issue.createdAt" /> ·
                        last updated <RelativeTimeWrapper :time="issue.lastUpdatedAt" />
                    </div>
                </div>
                <v-btn-toggle
                    v-if="!singleColumn"
                    class="segmented-button mr-3 ml-10"
                    multiple
                    mandatory
                    v-model="store.visibleTimelineItems"
                >
                    <v-btn :prepend-icon="store.visibleTimelineItems.includes(0) ? 'mdi-check' : 'mdi-comment-outline'">
                        Comments
                    </v-btn>
                    <v-btn :prepend-icon="store.visibleTimelineItems.includes(1) ? 'mdi-check' : 'mdi-history'">
                        History
                    </v-btn>
                </v-btn-toggle>
            </div>
        </div>
        <div v-if="singleColumn" class="view-switch d-flex align-center ga-1">
            <v-btn-toggle v-model="showDetails" class="segmented-button flex-1-1-0" mandatory>
                <v-btn :value="false" prepend-icon="mdi-timeline-text-outline">Timeline</v-btn>
                <v-btn :value="true" prepend-icon="mdi-card-text-outline">Details</v-btn>
            </v-btn-toggle>
            <v-btn icon variant="text" class="mr-n2" aria-label="Filter timeline" :disabled="showDetails">
                <v-badge :model-value="store.visibleTimelineItems.length < 2" dot color="primary">
                    <v-icon icon="mdi-filter-variant" />
                </v-badge>
                <v-menu activator="parent" location="bottom end" :close-on-content-click="false">
                    <v-list
                        v-model:selected="store.visibleTimelineItems"
                        select-strategy="leaf"
                        mandatory
                        rounded="lger"
                        class="pa-2"
                        bg-color="surface-elevated-3"
                    >
                        <v-list-item
                            v-for="(name, index) in ['Comments', 'History']"
                            :key="name"
                            :title="name"
                            :value="index"
                        >
                            <template #prepend="{ isSelected }">
                                <v-icon :icon="isSelected ? 'mdi-checkbox-marked' : 'mdi-checkbox-blank-outline'" />
                            </template>
                        </v-list-item>
                    </v-list>
                </v-menu>
            </v-btn>
        </div>
        <div class="overflow-auto position-relative d-flex flex-fill columns">
            <div v-show="!singleColumn || !showDetails" class="timeline">
                <IssueSyncNotifications :issue="issue.id" :reload-dependency="issueReloadDependency" />
                <TimelineItem
                    v-for="item in filteredTimeline"
                    :key="item.id"
                    :ref="(el: any) => registerItemElement(item.id, el)"
                    :item="item"
                    :selected="item.id == selectedItem"
                    :is-moderator="issue.moderator"
                    @replyTo="replyToComment"
                    @updateItem="updateItem"
                />
                <TimelineBreak />
                <Comment
                    v-if="issue.comment"
                    :key="issue.id"
                    ref="newComment"
                    :item="newCommentItem"
                    new-comment
                    is-moderator
                    class="mt-3"
                    @addItem="addComment"
                    @resetAnswers="resetAnswers"
                />
                <div class="pt-3" />
            </div>
            <v-sheet
                v-show="!singleColumn || showDetails"
                class="sidebar mr-3 mb-3 pa-2"
                :class="{ 'ml-8': !mobile, 'ml-3': mobile && !singleColumn }"
                color="surface-container"
                rounded="xl"
            >
                <EditableCompartment
                    name="Type"
                    :editable="!!issue.manageIssues"
                    close-on-value-change
                    :model-value="issue.type"
                >
                    <template #display>
                        <IssueType :type="issue.type" />
                    </template>
                    <template #edit>
                        <IssueTypeAutocomplete
                            class="mb-2"
                            autofocus
                            menu-mode="initial"
                            hide-details
                            :template="issue.template.id"
                            :initial-items="[issue.type]"
                            :model-value="issue.type.id"
                            @update:model-value="updateIssueType"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <EditableCompartment
                    name="State"
                    :editable="!!issue.manageIssues"
                    close-on-value-change
                    :model-value="issue.state"
                >
                    <template #display>
                        <IssueState :state="issue.state" />
                    </template>
                    <template #edit>
                        <IssueStateAutocomplete
                            class="mb-2"
                            autofocus
                            hide-details
                            menu-mode="initial"
                            :template="issue.template.id"
                            :initial-items="[issue.state]"
                            :model-value="issue.state.id"
                            @update:model-value="updateIssueState"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <EditableCompartment
                    name="Components & Projects"
                    :editable="!!issue.manageIssues"
                    close-on-value-change
                    :model-value="issue.state"
                >
                    <template #display>
                        <div class="d-flex flex-wrap ga-1">
                            <AffectedByIssue
                                v-for="(onTrackable, index) in trackables"
                                :key="index"
                                :affected-entity="onTrackable"
                            />
                        </div>
                    </template>
                    <template #edit>
                        <div v-for="(onTrackable, index) in trackables" :key="index">
                            <v-list-item
                                class="px-0 py-2"
                                :title="onTrackable.name"
                                :subtitle="onTrackable.description || 'No description provided'"
                            >
                                <template #title>
                                    <v-list-item-title class="mb-1">{{ onTrackable.name }}</v-list-item-title>
                                </template>
                                <template #prepend>
                                    <v-icon
                                        color="primary"
                                        class="mr-2 opacity-100"
                                        :icon="affectedByIssueIcon(onTrackable.__typename)"
                                    />
                                </template>
                                <template #append>
                                    <IconButton
                                        @click="removeFromTrackable(onTrackable.id)"
                                        :disabled="onTrackable.id == trackable?.id"
                                    >
                                        <v-icon icon="mdi-close" />
                                        <v-tooltip activator="parent"> Remove from trackable </v-tooltip>
                                    </IconButton>
                                </template>
                            </v-list-item>
                            <v-divider />
                        </div>
                        <TrackableAutocomplete
                            :ignore="trackables.map((trackable) => trackable.id)"
                            :dependency="[trackables]"
                            :disabled="!issue.exportIssues"
                            :menu-mode="!!issue.exportIssues ? 'repeating' : undefined"
                            hide-details
                            class="mt-3 mb-2"
                            label="Add to trackable"
                            autofocus
                            auto-select-first
                            @selected-item="addToTrackable"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <EditableCompartment name="Labels" :editable="!!issue.manageIssues">
                    <template #display>
                        <div class="d-flex flex-wrap ga-1">
                            <Label v-for="(label, index) in labels" :key="index" :label="label" />
                        </div>
                    </template>
                    <template #edit>
                        <div v-for="(label, index) in labels" :key="index">
                            <v-list-item
                                class="px-0 py-2"
                                :title="label.name"
                                :subtitle="label.description || 'No description provided'"
                            >
                                <template #title>
                                    <v-list-item-title class="mb-1">{{ label.name }}</v-list-item-title>
                                </template>
                                <template #prepend>
                                    <v-icon :color="label.color" class="mr-2 opacity-100" icon="mdi-circle " />
                                </template>
                                <template #append>
                                    <IconButton @click="removeLabel(label.id)">
                                        <v-icon icon="mdi-close" />
                                        <v-tooltip activator="parent"> Remove label </v-tooltip>
                                    </IconButton>
                                </template>
                            </v-list-item>
                            <v-divider />
                        </div>
                        <LabelAutocomplete
                            :issue="issueId"
                            :ignore="labels.map((label) => label.id)"
                            :dependency="[labels]"
                            menu-mode="repeating"
                            hide-details
                            class="mt-3 mb-2"
                            label="Add label"
                            autofocus
                            auto-select-first
                            create-new
                            @selected-item="addLabel"
                            @create-new="createLabel"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <TypedEditableCompartment
                    name="Assignments"
                    name-inline="assignment"
                    :editable="!!issue.manageIssues"
                    :items="assignments"
                    :edited-types="editedAssignmentTypes"
                    :type-name="(type) => type.name"
                    @remove-item="removeAssignment"
                    @toggle-type-edit="editedAssignmentTypes[$event] = !editedAssignmentTypes[$event]"
                >
                    <template #ItemInfo="{ item }">
                        <User :user="item.user" class="d-block my-2 ml-2" />
                    </template>
                    <template #EditedItemInfo="{ item }">
                        <User :user="item.user" class="d-block mb-2" />
                    </template>
                    <template #TypeAutocomplete="{ item }">
                        <AssignmentTypeAutocomplete
                            density="compact"
                            hide-details
                            autofocus
                            menu-mode="initial"
                            clearable
                            persistent-clear
                            class="mt-1 mb-3"
                            :template="issue.template.id"
                            :initial-items="item.type ? [item.type] : []"
                            :model-value="item.type?.id"
                            @update:model-value="updateAssignmentType(item, $event)"
                            @click:clear="removeAssignmentType(item)"
                        />
                    </template>
                    <template #ItemAutocomplete>
                        <GropiusUserAutocomplete
                            :filter="assignmentUserFilter"
                            label="Assign user"
                            class="mb-2"
                            hide-details
                            autofocus
                            @selected-item="assignUser"
                        />
                    </template>
                </TypedEditableCompartment>
                <v-divider class="mx-2" />
                <EditableCompartment
                    name="Priority"
                    :editable="!!issue.manageIssues"
                    close-on-value-change
                    :model-value="issue.priority"
                >
                    <template #display>
                        <IssuePriority v-if="issue.priority != undefined" :priority="issue.priority" />
                    </template>
                    <template #edit>
                        <IssuePriorityAutocomplete
                            class="mb-2"
                            autofocus
                            hide-details
                            menu-mode="initial"
                            :template="issue.template.id"
                            :initial-items="issue.priority ? [issue.priority] : []"
                            :model-value="issue.priority?.id"
                            @update:model-value="updateIssuePriority"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <TypedEditableCompartment
                    name="Outgoing Relations"
                    name-inline="relation"
                    :editable="!!issue.manageIssues"
                    :items="outgoingRelations"
                    :edited-types="editedRelationTypes"
                    :type-name="(type) => type.name"
                    @remove-item="removeOutgoingRelation"
                    @toggle-type-edit="editedRelationTypes[$event] = !editedRelationTypes[$event]"
                >
                    <template #ItemInfo="{ item }">
                        <IssueInfo
                            v-if="item.relatedIssue != undefined"
                            :issue="item.relatedIssue!"
                            class="d-block my-2 ml-2"
                        />
                    </template>
                    <template #EditedItemInfo="{ item }">
                        <IssueInfo
                            v-if="item.relatedIssue != undefined"
                            :issue="item.relatedIssue!"
                            class="d-block mb-2"
                        />
                    </template>
                    <template #TypeAutocomplete="{ item }">
                        <IssueRelationTypeAutocomplete
                            density="compact"
                            hide-details
                            autofocus
                            menu-mode="initial"
                            clearable
                            persistent-clear
                            class="mt-1 mb-3"
                            :template="issue.template.id"
                            :initial-items="item.type ? [item.type] : []"
                            :model-value="item.type?.id"
                            @update:model-value="updateRelationType(item, $event)"
                            @click:clear="removeRelationType(item)"
                        />
                    </template>
                    <template #ItemAutocomplete>
                        <ExternalIssueAutocomplete
                            label="Add related issue"
                            class="mb-2"
                            hide-details
                            autofocus
                            menu-mode="initial"
                            :initial-context="trackable ?? undefined"
                            :ignore="[issueId]"
                            @selected-item="addOutgoingRelation"
                        />
                    </template>
                </TypedEditableCompartment>
                <v-divider class="mx-2" />
                <TypedEditableCompartment
                    name="Incoming Relations"
                    name-inline="relation"
                    :editable="false"
                    :items="issue.incomingRelations.nodes"
                    :type-name="(type) => type.inverseName"
                >
                    <template #ItemInfo="{ item }">
                        <IssueInfo v-if="item.issue != undefined" :issue="item.issue!" class="d-block my-2 ml-2" />
                    </template>
                </TypedEditableCompartment>
                <v-divider class="mx-2" />
                <EditableCompartment name="Affects" :editable="!!issue.manageIssues">
                    <template #display>
                        <div v-for="(itemGroup, index) in groupedAffectedEntities" :key="index">
                            <span class="text-subtitle-2">
                                {{ itemGroup?.type }}
                            </span>
                            <div>
                                <AffectedByIssue
                                    v-for="(item, index) in itemGroup.items"
                                    :key="index"
                                    :affected-entity="item"
                                    class="mr-1"
                                />
                            </div>
                        </div>
                    </template>
                    <template #edit>
                        <div v-for="(affectedEntity, index) in affectedEntities" :key="index">
                            <v-list-item
                                class="px-0 py-2"
                                :subtitle="affectedByIssueDescription(affectedEntity) || 'No description provided'"
                            >
                                <template #title>
                                    <v-list-item-title class="mb-1">{{
                                        affectedByIssueName(affectedEntity)
                                    }}</v-list-item-title>
                                </template>
                                <template #prepend>
                                    <v-icon
                                        color="primary"
                                        class="mr-2 opacity-100"
                                        :icon="affectedByIssueIcon(affectedEntity.__typename)"
                                    />
                                </template>
                                <template #append>
                                    <IconButton @click="removeAffectedEntity(affectedEntity.id)">
                                        <v-icon icon="mdi-close" />
                                        <v-tooltip activator="parent"> Remove affected entity </v-tooltip>
                                    </IconButton>
                                </template>
                            </v-list-item>
                            <v-divider />
                        </div>
                        <AffectedByIssueAutocomplete
                            :dependency="[affectedEntities]"
                            :initial-context="trackable ?? undefined"
                            :ignore="affectedEntities.map((entity) => entity.id)"
                            menu-mode="repeating"
                            hide-details
                            class="mt-3 mb-2"
                            label="Add affected entity"
                            autofocus
                            auto-select-first
                            item-title="name"
                            item-value="id"
                            @selected-item="addAffectedEntity"
                        />
                    </template>
                </EditableCompartment>
                <v-divider class="mx-2" />
                <template v-if="artefacts.length > 0 || issue.manageIssues">
                    <EditableCompartment name="Artefacts" :editable="!!issue.manageIssues">
                        <template #display>
                            <ArtefactListItem
                                v-for="artefact in artefacts"
                                :key="artefact.id"
                                :artefact="artefact"
                                :show-trackable="trackables.length > 1"
                                copyable
                                class="mb-1"
                            />
                        </template>
                        <template #edit>
                            <div v-for="artefact in artefacts" :key="artefact.id">
                                <ArtefactListItem
                                    :artefact="artefact"
                                    :show-trackable="trackables.length > 1"
                                    class="py-2"
                                >
                                    <template #append>
                                        <IconButton aria-label="Remove artefact" @click="removeArtefact(artefact.id)">
                                            <v-icon icon="mdi-close" />
                                            <v-tooltip activator="parent"> Remove artefact </v-tooltip>
                                        </IconButton>
                                    </template>
                                </ArtefactListItem>
                                <v-divider />
                            </div>
                            <div class="d-flex align-center ga-2 mt-3 mb-2">
                                <ArtefactAutocomplete
                                    :issue="issueId"
                                    :show-trackable="trackables.length > 1"
                                    :dependency="[artefacts, trackables]"
                                    menu-mode="repeating"
                                    hide-details
                                    label="Add artefact"
                                    autofocus
                                    auto-select-first
                                    @selected-item="addArtefact"
                                />
                                <HelpTip>
                                    Artefacts are files or lines of files. They are created in VS Code with the Gropius
                                    extension.
                                </HelpTip>
                            </div>
                        </template>
                    </EditableCompartment>
                    <v-divider class="mx-2" />
                </template>
                <IssueSyncCompartment
                    :issue="issue"
                    :can-publish="!!issue.manageIssues"
                    :reload-dependency="issueReloadDependency"
                />
                <template v-for="field in templatedFields" :key="field.name">
                    <v-divider class="mx-2" />
                    <TemplatedFieldEditableCompartment
                        :name="field.name"
                        :schema="field.schema"
                        :model-value="field.value"
                        :editable="!!issue.manageIssues"
                        @save="updateTemplatedField(field.name, $event)"
                    />
                </template>
                <IssueNotificationCompartment :issue="issue.id" />
            </v-sheet>
        </div>
    </div>
    <NotFound v-else-if="!evaluating" />
</template>
<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { useRoute } from "vue-router";
import { useDisplay } from "vuetify";
import { markIssueRead } from "@/util/notifications/inbox";
import { usePhone } from "@/util/usePageScroll";
import { computedAsync } from "@vueuse/core";
import TimelineItem from "@/components/timeline/TimelineItem";
import IssueIcon from "@/components/IssueIcon.vue";
import NotFound from "@/components/NotFound.vue";
import User from "@/components/info/User.vue";
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import { provide } from "vue";
import TimelineBreak from "@/components/timeline/TimelineBreak.vue";
import { useAppStore } from "@/store/app";
import Comment, { type Comment as CommentType } from "@/components/timeline/Comment.vue";
import type { TimelineItemType } from "@/components/timeline/TimelineItemBase.vue";
import { nextTick } from "vue";
import EditableCompartment from "@/components/EditableCompartment.vue";
import ArtefactListItem from "@/components/ArtefactListItem.vue";
import HelpTip from "@/components/HelpTip.vue";
import Label from "@/components/info/Label.vue";
import IssueState from "@/components/info/IssueState.vue";
import IssueType from "@/components/info/IssueType.vue";
import IssuePriority from "@/components/info/IssuePriority.vue";
import type {
    ArtefactTimelineInfoFragment,
    AssignmentTimelineInfoFragment,
    DefaultAffectedByIssueInfoFragment,
    DefaultIssueInfoFragment,
    DefaultLabelInfoFragment,
    DefaultTrackableInfoFragment,
    DefaultUserInfoFragment,
    GropiusUserFilterInput,
    OutgoingRelationTimelineInfoFragment
} from "@/gql/graphql";
import { eventBusKey, issueKey, trackableKey } from "@/util/keys";
import IssueTypeAutocomplete from "@/components/input/IssueTypeAutocomplete.vue";
import IssueStateAutocomplete from "@/components/input/IssueStateAutocomplete.vue";
import IssuePriorityAutocomplete from "@/components/input/IssuePriorityAutocomplete.vue";
import IssueInfo from "@/components/info/Issue.vue";
import IssueRelationTypeAutocomplete from "@/components/input/IssueRelationTypeAutocomplete.vue";
import ExternalIssueAutocomplete from "@/components/input/ExternalIssueAutocomplete.vue";
import TypedEditableCompartment from "@/components/TypedEditableCompartment.vue";
import AssignmentTypeAutocomplete from "@/components/input/AssignmentTypeAutocomplete.vue";
import GropiusUserAutocomplete from "@/components/input/GropiusUserAutocomplete.vue";
import { inject } from "vue";
import AffectedByIssueAutocomplete from "@/components/input/AffectedByIssueAutocomplete.vue";
import ArtefactAutocomplete from "@/components/input/ArtefactAutocomplete.vue";
import LabelAutocomplete from "@/components/input/LabelAutocomplete.vue";
import AffectedByIssue from "@/components/info/AffectedByIssue.vue";
import TemplatedFieldEditableCompartment from "@/components/TemplatedFieldEditableCompartment.vue";
import TrackableAutocomplete from "@/components/input/TrackableAutocomplete.vue";
import IssueDialogs from "@/components/IssueDialogs.vue";
import { affectedByIssueDescription, affectedByIssueIcon } from "@/util/affectedByIssueUtils";
import { affectedByIssueName } from "@/util/affectedByIssueUtils";
import CreateLabelDialog from "@/components/dialog/CreateLabelDialog.vue";
import { graphql } from "@/gql";
import { request, queryNodeThrow, requestThrow } from "@/gql/client";
import { useBlockingWithErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import IssueNotificationCompartment from "@/components/notification/IssueNotificationCompartment.vue";
import IssueSyncCompartment from "@/components/sync/IssueSyncCompartment.vue";
import IssueSyncNotifications from "@/components/sync/IssueSyncNotifications.vue";
import { useRouteParam } from "@/util/routing/useRouteParam";

const getIssueQuery = graphql(`
    query getIssue($id: ID!) {
        node(id: $id) {
            __typename
            ... on Issue {
                id
                title
                createdBy {
                    ...DefaultUserInfo
                }
                createdAt
                lastUpdatedAt
                timelineItems(orderBy: [{ field: CREATED_AT }]) {
                    nodes {
                        ...DefaultTimelineItemInfo
                    }
                }
                artefacts {
                    nodes {
                        ...ArtefactTimelineInfo
                    }
                }
                outgoingRelations {
                    nodes {
                        id
                        ...OutgoingRelationTimelineInfo
                    }
                    totalCount
                }
                incomingRelations {
                    nodes {
                        id
                        ...IncomingRelationTimelineInfo
                    }
                    totalCount
                }
                labels {
                    nodes {
                        ...DefaultLabelInfo
                    }
                }
                affects {
                    nodes {
                        ...AffectedByIssueTimelineInfo
                    }
                }
                assignments {
                    nodes {
                        ...AssignmentTimelineInfo
                    }
                }
                type {
                    ...DefaultIssueTypeInfo
                }
                state {
                    ...DefaultIssueStateInfo
                }
                priority {
                    ...DefaultIssuePriorityInfo
                }
                trackables {
                    nodes {
                        ...DefaultTrackableInfo
                    }
                }
                templatedFields {
                    name
                    value
                }
                template {
                    ...DefaultIssueTemplateInfo
                }
                ...IssueSyncInfo
                manageIssues: hasPermission(permission: MANAGE_ISSUES)
                comment: hasPermission(permission: COMMENT)
                moderator: hasPermission(permission: MODERATOR)
                exportIssues: hasPermission(permission: EXPORT_ISSUES)
            }
        }
    }
`);

const changeIssueTypeMutation = graphql(`
    mutation changeIssueType($issue: ID!, $type: ID!) {
        changeIssueType(input: { issue: $issue, type: $type }) {
            typeChangedEvent {
                ...TypeChangedEventTimelineInfo
            }
        }
    }
`);

const changeIssueStateMutation = graphql(`
    mutation changeIssueState($issue: ID!, $state: ID!) {
        changeIssueState(input: { issue: $issue, state: $state }) {
            stateChangedEvent {
                ...StateChangedEventTimelineInfo
            }
        }
    }
`);

const changeIssuePriorityMutation = graphql(`
    mutation changeIssuePriority($issue: ID!, $priority: ID!) {
        changeIssuePriority(input: { issue: $issue, priority: $priority }) {
            priorityChangedEvent {
                ...PriorityChangedEventTimelineInfo
            }
        }
    }
`);

const addLabelToIssueMutation = graphql(`
    mutation addLabelToIssue($issue: ID!, $label: ID!) {
        addLabelToIssue(input: { issue: $issue, label: $label }) {
            addedLabelEvent {
                ...AddedLabelEventTimelineInfo
            }
        }
    }
`);

const removeLabelFromIssueMutation = graphql(`
    mutation removeLabelFromIssue($issue: ID!, $label: ID!) {
        removeLabelFromIssue(input: { issue: $issue, label: $label }) {
            removedLabelEvent {
                ...RemovedLabelEventTimelineInfo
            }
        }
    }
`);

const addArtefactToIssueMutation = graphql(`
    mutation addArtefactToIssue($issue: ID!, $artefact: ID!) {
        addArtefactToIssue(input: { issue: $issue, artefact: $artefact }) {
            addedArtefactEvent {
                ...AddedArtefactEventTimelineInfo
            }
        }
    }
`);

const removeArtefactFromIssueMutation = graphql(`
    mutation removeArtefactFromIssue($issue: ID!, $artefact: ID!) {
        removeArtefactFromIssue(input: { issue: $issue, artefact: $artefact }) {
            removedArtefactEvent {
                ...RemovedArtefactEventTimelineInfo
            }
        }
    }
`);

const removeAssignmentMutation = graphql(`
    mutation removeAssignment($id: ID!) {
        removeAssignment(input: { assignment: $id }) {
            removedAssignmentEvent {
                ...RemovedAssignmentEventTimelineInfo
            }
        }
    }
`);

const changeAssignmentTypeMutation = graphql(`
    mutation changeAssignmentType($assignment: ID!, $type: ID) {
        changeAssignmentType(input: { assignment: $assignment, type: $type }) {
            assignmentTypeChangedEvent {
                ...AssignmentTypeChangedEventTimelineInfo
            }
        }
    }
`);

const createAssignmentMutation = graphql(`
    mutation createAssignment($issue: ID!, $user: ID!) {
        createAssignment(input: { issue: $issue, user: $user }) {
            assignment {
                ...AssignmentTimelineInfo
            }
        }
    }
`);

const removeIssueRelationMutation = graphql(`
    mutation removeIssueRelation($id: ID!) {
        removeIssueRelation(input: { issueRelation: $id }) {
            removedOutgoingRelationEvent {
                ...RemovedOutgoingRelationEventTimelineInfo
            }
        }
    }
`);

const changeIssueRelationTypeMutation = graphql(`
    mutation changeIssueRelationType($issueRelation: ID!, $type: ID) {
        changeIssueRelationType(input: { issueRelation: $issueRelation, type: $type }) {
            outgoingRelationTypeChangedEvent {
                ...OutgoingRelationTypeChangedEventTimelineInfo
            }
        }
    }
`);

const createIssueRelationMutation = graphql(`
    mutation createIssueRelation($issue: ID!, $relatedIssue: ID!) {
        createIssueRelation(input: { issue: $issue, relatedIssue: $relatedIssue }) {
            issueRelation {
                ...IssueRelationTimelineInfo
            }
        }
    }
`);

const changeIssueTitleMutation = graphql(`
    mutation changeIssueTitle($id: ID!, $title: String!) {
        changeIssueTitle(input: { issue: $id, title: $title }) {
            titleChangedEvent {
                ...TitleChangedEventTimelineInfo
            }
        }
    }
`);

const addAffectedEntityToIssueMutation = graphql(`
    mutation addAffectedEntityToIssue($issue: ID!, $affectedEntity: ID!) {
        addAffectedEntityToIssue(input: { issue: $issue, affectedEntity: $affectedEntity }) {
            addedAffectedEntityEvent {
                ...AddedAffectedEntityEventTimelineInfo
            }
        }
    }
`);

const removeAffectedEntityFromIssueMutation = graphql(`
    mutation removeAffectedEntityFromIssue($issue: ID!, $affectedEntity: ID!) {
        removeAffectedEntityFromIssue(input: { issue: $issue, affectedEntity: $affectedEntity }) {
            removedAffectedEntityEvent {
                ...RemovedAffectedEntityEventTimelineInfo
            }
        }
    }
`);

const changeIssueTemplatedFieldMutation = graphql(`
    mutation changeIssueTemplatedField($input: ChangeIssueTemplatedFieldInput!) {
        changeIssueTemplatedField(input: $input) {
            templatedFieldChangedEvent {
                ...TemplatedFieldChangedEventTimelineInfo
            }
        }
    }
`);

const addIssueToTrackableMutation = graphql(`
    mutation addIssueToTrackable($issue: ID!, $trackable: ID!) {
        addIssueToTrackable(input: { issue: $issue, trackable: $trackable }) {
            addedToTrackableEvent {
                ...AddedToTrackableEventTimelineInfo
            }
        }
    }
`);

const removeIssueFromTrackableMutation = graphql(`
    mutation removeIssueFromTrackable($issue: ID!, $trackable: ID!) {
        removeIssueFromTrackable(input: { issue: $issue, trackable: $trackable }) {
            removedFromTrackableEvent {
                ...RemovedFromTrackableEventTimelineInfo
            }
        }
    }
`);

const route = useRoute();
const store = useAppStore();
const issueId = useRouteParam("issue");
const selectedItem = computed(() => route.query.item as string | undefined);

/**
 * On phones (portrait or landscape) there is no room for the details next to the timeline, so one of the two is shown.
 * The switch stays visible while scrolling, each of them keeps its scroll position.
 */
const { mobile } = useDisplay();
const singleColumn = usePhone();
const showDetails = ref(false);
let otherScrollPosition = 0;

watch(showDetails, async () => {
    const position = window.scrollY;
    await nextTick();
    window.scrollTo(0, otherScrollPosition);
    otherScrollPosition = position;
});
const trackable = inject(trackableKey);
const eventBus = inject(eventBusKey);

const evaluating = ref(false);
const isReady = computed(() => !evaluating.value && issue.value != null);
const issueReloadDependency = ref(0);
const issue = computedAsync(
    async () => {
        if (!issueId.value) {
            return null;
        }
        const dependency = issueReloadDependency.value;
        const issue = await withErrorMessage(
            () => queryNodeThrow(getIssueQuery, "Issue", { id: issueId.value }),
            `Error loading issue: (${dependency})`
        );
        const timeline = issue.timelineItems.nodes;
        const body = timeline.find((item) => item.__typename == "Body")!;
        issue.timelineItems.nodes = [body, ...timeline.filter((item) => item.__typename != "Body")];
        return issue;
    },
    null,
    {
        evaluating,
        shallow: false
    }
);

const answers = ref<string | null>(null);
const newCommentItem = computed(() => {
    return {
        __typename: "IssueComment",
        body: "",
        createdBy: store.user,
        answers: answers.value ? { id: answers.value } : undefined
    } as CommentType;
});
const newComment = ref<InstanceType<typeof Comment> | null>(null);

const itemElementLookup = new Map<string, any>();

provide(issueKey, issue);

const timeline = computed(() => issue.value!.timelineItems.nodes);
const labels = computed(() => issue.value!.labels.nodes);
const artefacts = computed(() => issue.value!.artefacts.nodes);
const trackables = computed(() => issue.value!.trackables.nodes);
const outgoingRelations = computed(() => issue.value!.outgoingRelations.nodes);
const assignments = computed(() => issue.value!.assignments.nodes);
const affectedEntities = computed(() => issue.value!.affects.nodes);

const initialLabelName = ref("");

watch(
    () => issue.value?.id,
    (id) => {
        if (id != undefined) {
            void markIssueRead(id);
        }
    }
);

const filteredTimeline = computed(() => {
    const includeComments = store.visibleTimelineItems.includes(0);
    const includeHistory = store.visibleTimelineItems.includes(1);
    return timeline.value.filter((item) => {
        if (item.__typename === "Body" || item.id == selectedItem.value) {
            return true;
        } else if (item.__typename === "IssueComment") {
            return includeComments;
        } else {
            return includeHistory;
        }
    });
});

function addComment(comment: TimelineItemType<"IssueComment">) {
    timeline.value.push(comment);
    answers.value = null;
}

async function replyToComment(id: string) {
    answers.value = id;
    await nextTick();
    const editor: HTMLElement | undefined = newComment.value?.$el;
    if (editor == undefined) {
        return;
    }
    editor.scrollIntoView({ behavior: "smooth", block: "end" });
    // the quoted comment only unfolds now and moves the end of the editor down
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const unfolding = editor
        .getAnimations({ subtree: true })
        .filter((animation) => animation instanceof CSSTransition && animation.transitionProperty == "height");
    if (unfolding.length > 0) {
        await Promise.allSettled(unfolding.map((animation) => animation.finished));
        editor.scrollIntoView({ behavior: "smooth", block: "end" });
    }
}

function resetAnswers() {
    answers.value = null;
}

function registerItemElement(id: string, element: any) {
    itemElementLookup.set(id, element);
}

watch(selectedItem, () => (showDetails.value = false));

watch([isReady, selectedItem], async ([newIsReady], [oldIsReady]) => {
    await nextTick();
    if (isReady.value && selectedItem.value) {
        const behavior = oldIsReady ? "smooth" : "auto";
        itemElementLookup.get(selectedItem.value)?.scrollIntoView({ behavior });
    }
});

function updateItem(item: TimelineItemType<any>) {
    const index = timeline.value.findIndex((i) => i.id == item.id);
    if (index != -1) {
        timeline.value.splice(index, 1, item);
    }
}

function addTimelineItem(item: TimelineItemType<any> | undefined | null) {
    if (item != undefined) {
        timeline.value.push(item);
    }
}

function reloadIssue() {
    issueReloadDependency.value++;
}

async function updateIssueType(type: string | null) {
    if (!type) {
        return;
    }
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssueTypeMutation, { issue: issueId.value, type });
        return res.changeIssueType.typeChangedEvent;
    }, "Error updating issue type");
    addTimelineItem(event);
    if (event != undefined) {
        issue.value!.type = event.newIssueType;
    } else {
        reloadIssue();
    }
}

async function updateIssueState(state: string | null) {
    if (!state) {
        return;
    }
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssueStateMutation, { issue: issueId.value, state });
        return res.changeIssueState.stateChangedEvent;
    }, "Error updating issue state");
    addTimelineItem(event);
    if (event != undefined) {
        issue.value!.state = event.newState;
    } else {
        reloadIssue();
    }
}

async function updateIssuePriority(priority: string | null) {
    if (!priority) {
        return;
    }
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssuePriorityMutation, { issue: issueId.value, priority: priority });
        return res.changeIssuePriority.priorityChangedEvent;
    }, "Error updating issue priority");
    addTimelineItem(event);
    if (event != undefined) {
        issue.value!.priority = event.newPriority;
    } else {
        reloadIssue();
    }
}

async function addLabel(label: DefaultLabelInfoFragment) {
    const labelId = label.id;
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(addLabelToIssueMutation, { issue: issueId.value, label: labelId });
        return res.addLabelToIssue.addedLabelEvent;
    }, "Error adding label to issue");
    addTimelineItem(event);
    if (event != undefined) {
        labels.value.push(event.addedLabel!);
    } else {
        reloadIssue();
    }
}

async function removeLabel(labelId: string) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(removeLabelFromIssueMutation, { issue: issueId.value, label: labelId });
        return res.removeLabelFromIssue.removedLabelEvent;
    }, "Error removing label from issue");
    addTimelineItem(event);
    const index = labels.value.findIndex((label) => label.id == labelId);
    if (index != -1) {
        labels.value.splice(index, 1);
    }
}

function createLabel(name: string) {
    initialLabelName.value = name;
    eventBus?.emit("create-label");
}

async function addArtefact(artefact: ArtefactTimelineInfoFragment) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(addArtefactToIssueMutation, { issue: issueId.value, artefact: artefact.id });
        return res.addArtefactToIssue.addedArtefactEvent;
    }, "Error adding artefact to issue");
    addTimelineItem(event);
    if (event != undefined) {
        artefacts.value.push(event.addedArtefact!);
    } else {
        reloadIssue();
    }
}

async function removeArtefact(artefactId: string) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(removeArtefactFromIssueMutation, {
            issue: issueId.value,
            artefact: artefactId
        });
        return res.removeArtefactFromIssue.removedArtefactEvent;
    }, "Error removing artefact from issue");
    addTimelineItem(event);
    const index = artefacts.value.findIndex((artefact) => artefact.id == artefactId);
    if (index != -1) {
        artefacts.value.splice(index, 1);
    }
}

const editedAssignmentTypes = ref<Record<string, boolean>>({});

async function removeAssignment(relationId: string) {
    const res = await request(removeAssignmentMutation, { id: relationId });
    if (!res) {
        return;
    }
    const event = res.removeAssignment.removedAssignmentEvent;
    addTimelineItem(event);
    const index = assignments.value.findIndex((relation) => relation.id == relationId);
    if (index != -1) {
        assignments.value.splice(index, 1);
    }
}

async function updateAssignmentType(assignment: AssignmentTimelineInfoFragment, type: string | null) {
    if (type == undefined) {
        return;
    }
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeAssignmentTypeMutation, { assignment: assignment.id, type });
        return res.changeAssignmentType.assignmentTypeChangedEvent;
    }, "Error updating assignment type");
    addTimelineItem(event);
    if (event != undefined) {
        assignment.type = event.newAssignmentType;
        editedAssignmentTypes.value[assignment.id] = false;
    } else {
        reloadIssue();
    }
}

async function removeAssignmentType(assignment: AssignmentTimelineInfoFragment) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeAssignmentTypeMutation, { assignment: assignment.id, type: null });
        return res.changeAssignmentType.assignmentTypeChangedEvent;
    }, "Error updating assignment type");
    addTimelineItem(event);
    assignment.type = null;
    editedAssignmentTypes.value[assignment.id] = false;
}

const assignmentUserFilter = computed(
    () => ({ hasNodePermission: { node: issueId.value, permission: "MANAGE_ISSUES" } }) as GropiusUserFilterInput
);

async function assignUser(user: DefaultUserInfoFragment) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(createAssignmentMutation, { issue: issueId.value, user: user.id });
        return res.createAssignment.assignment;
    }, "Error creating assignment");
    addTimelineItem(event);
    if (event != undefined) {
        assignments.value.push(event);
        editedAssignmentTypes.value[event.id] = true;
    } else {
        reloadIssue();
    }
}

const editedRelationTypes = ref<Record<string, boolean>>({});

async function removeOutgoingRelation(relationId: string) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(removeIssueRelationMutation, { id: relationId });
        return res.removeIssueRelation.removedOutgoingRelationEvent;
    }, "Error removing outgoing relation from issue");
    addTimelineItem(event);
    const index = outgoingRelations.value.findIndex((relation) => relation.id == relationId);
    if (index != -1) {
        outgoingRelations.value.splice(index, 1);
    }
}

async function updateRelationType(relation: OutgoingRelationTimelineInfoFragment, type: string | null) {
    if (type == undefined) {
        return;
    }
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssueRelationTypeMutation, { issueRelation: relation.id, type });
        return res.changeIssueRelationType.outgoingRelationTypeChangedEvent;
    }, "Error updating issue relation type");
    addTimelineItem(event);
    if (event != undefined) {
        relation.type = event.newRelationType;
        editedRelationTypes.value[relation.id] = false;
    } else {
        reloadIssue();
    }
}

async function removeRelationType(relation: OutgoingRelationTimelineInfoFragment) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssueRelationTypeMutation, { issueRelation: relation.id, type: null });
        return res.changeIssueRelationType.outgoingRelationTypeChangedEvent;
    }, "Error updating issue relation type");
    addTimelineItem(event);
    relation.type = null;
    editedRelationTypes.value[relation.id] = false;
}

async function addOutgoingRelation(relatedIssue: DefaultIssueInfoFragment) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(createIssueRelationMutation, {
            issue: issueId.value,
            relatedIssue: relatedIssue.id
        });
        return res.createIssueRelation.issueRelation;
    }, "Error creating issue relation");
    addTimelineItem(event);
    if (event != undefined) {
        outgoingRelations.value.push(event);
        editedRelationTypes.value[event.id] = true;
    } else {
        reloadIssue();
    }
}

const editTitle = ref(false);
const editTitleText = ref("");
const [titleBlockWithErrorMessage, disableSaveTitle] = useBlockingWithErrorMessage();

function startEditTitle() {
    editTitleText.value = issue.value!.title;
    editTitle.value = true;
}

function cancelEditTitle() {
    editTitle.value = false;
}

async function saveTitle() {
    const event = await titleBlockWithErrorMessage(async () => {
        const res = await requestThrow(changeIssueTitleMutation, { id: issueId.value, title: editTitleText.value });
        return res.changeIssueTitle.titleChangedEvent;
    }, "Error updating issue title");
    addTimelineItem(event);
    if (event != undefined) {
        issue.value!.title = event.newTitle;
        editTitle.value = false;
    } else {
        reloadIssue();
    }
}

const groupedAffectedEntities = computed(() => {
    const types = [
        "Project",
        "Component",
        "ComponentVersion",
        "Interface",
        "InterfaceSpecification",
        "InterfaceSpecificationVersion",
        "InterfacePart"
    ] as const;
    type Group = { type: (typeof types)[number]; items: DefaultAffectedByIssueInfoFragment[] };
    const groups = new Map<(typeof types)[number], Group>();
    for (const item of affectedEntities.value) {
        const group = groups.get(item.__typename);
        if (group) {
            group.items.push(item);
        } else {
            groups.set(item.__typename, {
                type: item.__typename,
                items: [item]
            });
        }
    }
    return types.map((type) => groups.get(type)).filter((group): group is Group => group != undefined);
});

async function addAffectedEntity(affectedEntity: DefaultAffectedByIssueInfoFragment) {
    const affectedEntityId = affectedEntity.id;
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(addAffectedEntityToIssueMutation, {
            issue: issueId.value,
            affectedEntity: affectedEntityId
        });
        return res.addAffectedEntityToIssue.addedAffectedEntityEvent;
    }, "Error adding affectedentity to issue");
    addTimelineItem(event);
    if (event != undefined) {
        affectedEntities.value.push(event.addedAffectedEntity!);
    } else {
        reloadIssue();
    }
}

async function removeAffectedEntity(affectedEntityId: string) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(removeAffectedEntityFromIssueMutation, {
            issue: issueId.value,
            affectedEntity: affectedEntityId
        });
        return res.removeAffectedEntityFromIssue.removedAffectedEntityEvent;
    }, "Error removing affectedentity from issue");
    addTimelineItem(event);
    const index = affectedEntities.value.findIndex((affectedentity) => affectedentity.id == affectedEntityId);
    if (index != -1) {
        affectedEntities.value.splice(index, 1);
    }
}

const templatedFields = computed(() => {
    if (issue.value == undefined) {
        return [];
    }
    const templatedFieldsValues = new Map<string, any>();
    for (const field of issue.value.templatedFields) {
        templatedFieldsValues.set(field.name, field.value);
    }
    return issue.value.template.templateFieldSpecifications.map((field) => ({
        name: field.name,
        schema: field.value,
        value: templatedFieldsValues.get(field.name)
    }));
});

async function updateTemplatedField(name: string, value: any) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(changeIssueTemplatedFieldMutation, {
            input: { issue: issueId.value, name, value }
        });
        return res.changeIssueTemplatedField.templatedFieldChangedEvent;
    }, "Error updating templated field");
    addTimelineItem(event);
    const fields = issue.value!.templatedFields;
    for (const field of fields) {
        if (field.name == name) {
            field.value = event?.newValue ?? value;
            break;
        }
    }
}

async function addToTrackable(trackable: DefaultTrackableInfoFragment) {
    const trackableId = trackable.id;
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(addIssueToTrackableMutation, { issue: issueId.value, trackable: trackableId });
        return res.addIssueToTrackable.addedToTrackableEvent;
    }, "Error adding issue to component or project");
    addTimelineItem(event);
    if (event != undefined) {
        trackables.value.push(event.addedToTrackable!);
    } else {
        reloadIssue();
    }
}

async function removeFromTrackable(trackableId: string) {
    const event = await withErrorMessage(async () => {
        const res = await requestThrow(removeIssueFromTrackableMutation, {
            issue: issueId.value,
            trackable: trackableId
        });
        return res.removeIssueFromTrackable.removedFromTrackableEvent;
    }, "Error removing issue from component or project");
    addTimelineItem(event);
    const index = trackables.value.findIndex((trackable) => trackable.id == trackableId);
    if (index != -1) {
        trackables.value.splice(index, 1);
    }
    // the backend removes them together with the component or project
    issue.value!.artefacts.nodes = artefacts.value.filter((artefact) => artefact.trackable.id != trackableId);
}
</script>
<style scoped lang="scss">
@use "@/styles/settings.scss";
@use "@/styles/breakpoints";
@use "sass:map";

.type-icon {
    width: map.get(settings.$avatar-sizes, "large");
    height: map.get(settings.$avatar-sizes, "large");
}

.timeline {
    flex: 1 1;
    min-width: 0;
}

.sidebar {
    position: sticky;
    top: 0;
    right: 0;
    width: min(40%, 400px);
    max-height: calc(100% - 12px);
    height: fit-content;
    overflow-y: auto;
}

@media #{breakpoints.$mobile} {
    // the buttons move below the field
    .title-field {
        flex: 1 0 100%;
        margin-inline-end: 0 !important;
    }
}

.issue-page--single-column {
    padding-inline: 12px !important;

    .issue-header {
        flex-wrap: wrap;
        gap: 8px 0;
        overflow-wrap: anywhere;
    }

    .view-switch {
        position: sticky;
        top: var(--page-top);
        z-index: 2;
        flex: 0 0 auto;
        margin-inline: -12px;
        padding: 8px 12px;
        background: rgb(var(--v-theme-surface));
        transition: top 0.2s ease-out;
    }

    .columns {
        flex: 0 0 auto !important;
        overflow: visible !important;
    }

    .timeline > :deep(*) {
        scroll-margin-block: 64px 12px;
    }

    .sidebar {
        position: static;
        width: 100%;
        max-height: none;
        margin-inline-end: 0 !important;
    }
}
</style>
