<template>
    <div>
        <div v-if="!canManage" class="text-medium-emphasis">
            Held items and actions are only visible to users who can manage this IMS project.
        </div>
        <template v-else>
            <v-alert
                v-if="mode == 'DRY_RUN' || mode == 'PAUSED'"
                type="info"
                variant="tonal"
                density="compact"
                class="mb-4"
            >
                The IMS project is in {{ mode == "DRY_RUN" ? "dry run" : "pause" }}: requested actions wait until it is
                live again{{ mode == "DRY_RUN" ? " (only Refresh runs in dry run)" : "" }}.
            </v-alert>
            <DetailCompartment name="Held" class="mb-4">
                <div v-if="report == null" class="text-medium-emphasis">No report yet.</div>
                <div v-else-if="report.held == null" class="text-medium-emphasis">Nothing reported.</div>
                <template v-else>
                    <div v-if="totalItems == 0" class="text-medium-emphasis">Nothing is held.</div>

                    <template v-if="stateHolds.length > 0">
                        <div class="text-subtitle-2 mb-1">States not set in the IMS</div>
                        <div class="text-body-2 text-medium-emphasis mb-2">
                            Only the state of these issues waits; everything else is synced. A hold ends by itself once
                            both sides have the same state.
                        </div>
                        <SyncStateHoldRow
                            v-for="(item, index) in stateHolds"
                            :key="`s${index}`"
                            :item="item"
                            :state-name="stateName(item.stateHold?.state)"
                            :closed-values="closedValues"
                            :disabled="busy"
                            class="mb-2"
                            @resolve="request('RESOLVE', item.issueId, { field: item.field, side: $event })"
                        />
                    </template>

                    <template v-if="heldFields.length > 0">
                        <div class="text-subtitle-2 mt-3 mb-1">Held fields</div>
                        <div class="text-body-2 text-medium-emphasis mb-2">
                            The labels, native fields or section of a native issue disagree; the field is neither
                            imported nor written until it is resolved.
                        </div>
                        <div v-for="(item, index) in heldFields" :key="`f${index}`" class="held-row">
                            <div>
                                <SyncIssueRef
                                    :issue-id="item.issueId ?? undefined"
                                    :native-number="item.nativeNumber ?? undefined"
                                />
                                <div class="text-caption text-medium-emphasis">
                                    {{ projectionFieldLabel(item.field) }}: {{ heldReasonDescription(item.reason) }}
                                    <template v-if="item.candidates">({{ item.candidates }} different values)</template>
                                    <template v-if="item.since">
                                        , since <RelativeTimeWrapper :time="item.since" />
                                    </template>
                                </div>
                            </div>
                            <div class="d-flex flex-wrap ga-1 justify-end">
                                <DefaultButton
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy || !item.issueId"
                                    @click="request('RESOLVE', item.issueId, { field: item.field, side: 'GROPIUS' })"
                                >
                                    Keep Gropius value
                                </DefaultButton>
                                <DefaultButton
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy || !item.issueId"
                                    @click="request('RESOLVE', item.issueId, { field: item.field, side: 'NATIVE' })"
                                >
                                    Take native value
                                </DefaultButton>
                                <DefaultButton
                                    v-if="item.field == 'assignments' && item.issueId"
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy"
                                    @click="openPrimary(item.issueId)"
                                >
                                    Set primary…
                                </DefaultButton>
                            </div>
                        </div>
                    </template>

                    <template v-if="report.held.issues.length > 0">
                        <div class="text-subtitle-2 mt-3 mb-1">Held issues</div>
                        <div v-for="(item, index) in report.held.issues" :key="`i${index}`" class="held-row">
                            <div>
                                <SyncIssueRef
                                    :issue-id="item.issueId ?? undefined"
                                    :native-number="item.nativeNumber ?? undefined"
                                />
                                <div class="text-caption text-medium-emphasis">
                                    {{ heldReasonDescription(item.reason) }}
                                    <template v-if="item.reason == 'WRITE_REJECTED'">
                                        ({{ item.fields.join(", ") || "write"
                                        }}<template v-if="item.status">, HTTP {{ item.status }}</template
                                        >; {{ item.retry ? "retried with back-off" : "held until the issue changes" }})
                                    </template>
                                    <template v-if="item.since">
                                        , since <RelativeTimeWrapper :time="item.since" />
                                    </template>
                                </div>
                            </div>
                            <div class="d-flex flex-wrap ga-1 justify-end">
                                <DefaultButton
                                    v-if="item.issueId && item.reason != 'DETACHED'"
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy"
                                    @click="request('RESYNC', item.issueId)"
                                >
                                    Full compare
                                </DefaultButton>
                                <DefaultButton
                                    v-if="item.issueId && item.reason != 'DETACHED'"
                                    size="small"
                                    variant="tonal"
                                    color="error"
                                    :disabled="busy"
                                    @click="confirmDetach = item.issueId"
                                >
                                    Detach
                                </DefaultButton>
                            </div>
                        </div>
                    </template>

                    <template v-if="report.held.copies.length > 0">
                        <div class="text-subtitle-2 mt-3 mb-1">Copies not synced</div>
                        <div v-for="(item, index) in report.held.copies" :key="`c${index}`" class="held-row">
                            <div>
                                <SyncIssueRef
                                    :issue-id="item.issueId ?? undefined"
                                    :native-number="item.nativeNumber ?? item.nativeId ?? undefined"
                                />
                                <div class="text-caption text-medium-emphasis">
                                    {{ heldReasonDescription(item.reason) }}
                                </div>
                            </div>
                            <div class="d-flex justify-end">
                                <DefaultButton
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy || !item.nativeId"
                                    @click="request('ADOPT_AS_NEW', null, { nativeId: item.nativeId })"
                                >
                                    Adopt as new issue
                                </DefaultButton>
                            </div>
                        </div>
                    </template>

                    <template v-if="report.held.intents.length > 0">
                        <div class="text-subtitle-2 mt-3 mb-1">Unresolved creates</div>
                        <div class="text-body-2 text-medium-emphasis mb-2">
                            The sync could not tell whether creating the native copy succeeded. Check the IMS for a copy
                            first: retrying may create a second one.
                        </div>
                        <div v-for="(item, index) in report.held.intents" :key="`n${index}`" class="held-row">
                            <div>
                                <SyncIssueRef :issue-id="item.issueId" />
                                <div v-if="item.since" class="text-caption text-medium-emphasis">
                                    since <RelativeTimeWrapper :time="item.since" />
                                </div>
                            </div>
                            <div class="d-flex justify-end">
                                <DefaultButton
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy"
                                    @click="request('RETRY_CREATE', item.issueId)"
                                >
                                    Retry create
                                </DefaultButton>
                            </div>
                        </div>
                    </template>

                    <template v-if="report.held.labels.length > 0">
                        <div class="text-subtitle-2 mt-3 mb-1">Changed labels</div>
                        <div v-for="(item, index) in report.held.labels" :key="`l${index}`" class="held-row">
                            <div>
                                <code>{{ item.name }}</code>
                                <div class="text-caption text-medium-emphasis">
                                    {{ heldReasonDescription(item.problem) }}
                                    <template v-if="item.currentName"
                                        >, now <code>{{ item.currentName }}</code></template
                                    >
                                </div>
                            </div>
                            <div class="d-flex justify-end">
                                <DefaultButton
                                    size="small"
                                    variant="tonal"
                                    :disabled="busy"
                                    @click="request('REPAIR_LABEL', null, { name: item.name })"
                                >
                                    Repair label
                                </DefaultButton>
                            </div>
                        </div>
                    </template>
                    <div v-if="report.held.truncated" class="text-caption text-medium-emphasis mt-2">
                        The lists are shortened; the counts on the Status tab are exact.
                    </div>
                </template>
            </DetailCompartment>

            <DetailCompartment v-if="images.length > 0" name="Images not uploaded" class="mb-4">
                <div class="text-body-2 text-medium-emphasis mb-2">
                    The IMS did not take images of these issues; their copies link to the images in Gropius instead.
                    Correct the cause first, e.g. the rights of the sync account. A retry is a full compare of the
                    issue. To leave it at the link, dismiss the notification on the Status tab.
                </div>
                <div v-for="item in images" :key="item.issueId" class="held-row">
                    <div>
                        <SyncIssueRef :issue-id="item.issueId" />
                        <div class="text-caption text-medium-emphasis">
                            {{ item.message }}
                            <RelativeTimeWrapper v-if="item.createdAt" :time="item.createdAt" />
                        </div>
                    </div>
                    <div class="d-flex justify-end">
                        <DefaultButton
                            size="small"
                            variant="tonal"
                            :disabled="busy || resyncPending.has(item.issueId)"
                            @click="request('RESYNC', item.issueId)"
                        >
                            {{ resyncPending.has(item.issueId) ? "Retry requested" : "Retry images" }}
                        </DefaultButton>
                    </div>
                </div>
            </DetailCompartment>

            <DetailCompartment name="Requested actions">
                <div class="d-flex align-center flex-wrap ga-2 mb-2">
                    <v-switch v-model="includeDone" label="Show completed" hide-details density="compact" />
                    <v-spacer />
                    <div class="d-flex align-center ga-3">
                        <HelpTip :text="actionKindInfo('RESYNC').description" />
                        <DefaultButton
                            size="small"
                            variant="tonal"
                            :disabled="busy || actions == undefined || resyncPending.has(null)"
                            @click="confirmCompareAll = true"
                        >
                            {{ actionKindInfo("RESYNC").label }}
                        </DefaultButton>
                    </div>
                    <IconButton @click="reload">
                        <v-icon icon="mdi-refresh" />
                        <v-tooltip activator="parent" location="bottom">Reload</v-tooltip>
                    </IconButton>
                </div>
                <div v-if="actions == undefined" class="text-medium-emphasis">Loading...</div>
                <div v-else-if="actions.length == 0" class="text-medium-emphasis">
                    {{ includeDone ? "No actions" : "No pending actions" }}
                </div>
                <div v-for="action in actions ?? []" :key="action.id" class="held-row">
                    <div>
                        <div class="d-flex align-center flex-wrap ga-2">
                            <v-chip
                                size="x-small"
                                :color="actionStateInfo(action.state).color"
                                :prepend-icon="actionStateInfo(action.state).icon"
                            >
                                {{ actionStateInfo(action.state).label }}
                                <v-tooltip activator="parent" location="bottom" max-width="300">
                                    {{ actionStateInfo(action.state).description }}
                                </v-tooltip>
                            </v-chip>
                            <span class="text-body-2 font-weight-medium">{{
                                actionKindInfo(action.kind, action.issueId).label
                            }}</span>
                            <SyncIssueRef v-if="action.issueId" :issue-id="action.issueId" class="text-body-2" />
                            <code v-if="Object.keys(action.args).length > 0" class="text-caption">
                                {{ JSON.stringify(action.args) }}
                            </code>
                        </div>
                        <div class="text-caption text-medium-emphasis">
                            requested <RelativeTimeWrapper :time="action.requestedAt" />
                            <template v-if="action.completedAt">
                                , {{ action.state == "CANCELLED" ? "cancelled" : "completed" }}
                                <RelativeTimeWrapper :time="action.completedAt" />
                            </template>
                            <template v-if="resultMessage(action.result)"
                                >: {{ resultMessage(action.result) }}</template
                            >
                        </div>
                        <template v-if="action.id == running?.id && report?.summary.resync">
                            <div class="text-caption">{{ resyncProgress(report.summary.resync) }}</div>
                            <v-progress-linear
                                :model-value="report.summary.resync.done"
                                :max="report.summary.resync.total || 1"
                                color="primary"
                                rounded
                                class="my-1"
                                aria-label="Issues compared"
                            />
                        </template>
                    </div>
                    <div class="d-flex justify-end">
                        <DefaultButton
                            v-if="action.state == 'PENDING'"
                            size="small"
                            variant="text"
                            color=""
                            :disabled="busy"
                            @click="cancel(action.id)"
                        >
                            Cancel
                        </DefaultButton>
                    </div>
                </div>
            </DetailCompartment>
        </template>

        <v-dialog
            :model-value="confirmDetach != undefined"
            max-width="520"
            @update:model-value="confirmDetach = undefined"
        >
            <v-card title="Detach this issue?">
                <v-card-text>
                    The sync stops syncing this issue with the IMS project for good. Both sides keep their content.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="confirmDetach = undefined">Cancel</DefaultButton>
                    <DefaultButton color="error" @click="detach">Detach</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <v-dialog v-model="confirmCompareAll" max-width="520">
            <v-card title="Compare all issues?">
                <v-card-text>
                    This can take many sync cycles and requests to the IMS. It can be cancelled at any time.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="confirmCompareAll = false">Cancel</DefaultButton>
                    <DefaultButton @click="compareAll">Compare</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <v-dialog
            :model-value="primaryIssue != undefined"
            max-width="520"
            @update:model-value="primaryIssue = undefined"
        >
            <v-card title="Primary assignment">
                <v-card-text>
                    <div class="text-body-2 mb-3">
                        The assignment that becomes the native assignee of <SyncIssueRef :issue-id="primaryIssue" />.
                    </div>
                    <v-radio-group v-model="primaryChoice" hide-details>
                        <v-radio label="Automatic" value="auto" />
                        <v-radio label="None (intentionally unassigned in the IMS)" value="none" />
                        <v-radio
                            v-for="assignment in primaryAssignments"
                            :key="assignment.id"
                            :label="assignment.user + (assignment.type ? ` (${assignment.type})` : '')"
                            :value="assignment.id"
                        />
                    </v-radio-group>
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="primaryIssue = undefined">Cancel</DefaultButton>
                    <DefaultButton @click="setPrimary">Request</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>
<script lang="ts" setup>
import DetailCompartment from "@/components/DetailCompartment.vue";
import HelpTip from "@/components/HelpTip.vue";
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import SyncIssueRef from "@/components/sync/SyncIssueRef.vue";
import SyncStateHoldRow from "@/components/sync/SyncStateHoldRow.vue";
import {
    cancelSyncAction,
    fetchProjectSyncActions,
    fetchProjectSyncCatalog,
    fetchProjectSyncNotifications,
    fetchSyncIssueAssignments,
    requestSyncAction,
    syncErrorMessage
} from "@/util/sync/syncApi";
import {
    actionKindInfo,
    actionStateInfo,
    heldReasonDescription,
    imagesNotUploaded,
    projectionFieldLabel,
    resyncProgress
} from "@/util/sync/syncDisplay";
import type { SyncReport } from "@/util/sync/syncReport";
import { pushErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref, type PropType } from "vue";

const props = defineProps({
    imsProjectId: {
        type: String,
        required: true
    },
    report: {
        type: Object as PropType<SyncReport | null>,
        default: null
    },
    canManage: {
        type: Boolean,
        default: false
    },
    /** Mode of the saved policy (or the report), for the note that actions wait */
    mode: {
        type: String,
        required: false
    }
});

const emit = defineEmits<{
    /** The report should be loaded again, too */
    (event: "reload"): void;
}>();

const busy = ref(false);
const includeDone = ref(true);
const reloadDependency = ref(0);
const confirmDetach = ref<string>();
const confirmCompareAll = ref(false);
const primaryIssue = ref<string>();
const primaryChoice = ref<string>("auto");
const primaryAssignments = ref<{ id: string; user: string; type: string | null }[]>([]);

const totalItems = computed(() => {
    const held = props.report?.held;
    return held == null
        ? 0
        : held.fields.length + held.issues.length + held.copies.length + held.intents.length + held.labels.length;
});

const stateHolds = computed(() => (props.report?.held?.fields ?? []).filter((item) => item.stateHold != null));
/** Native statuses that count as closed; only a status field has them */
const closedValues = computed(
    () => props.report?.capabilities?.nativeFields?.find((field) => field.closedValues != undefined)?.closedValues
);
const heldFields = computed(() => (props.report?.held?.fields ?? []).filter((item) => item.stateHold == null));

/** Names of the Gropius states, only loaded when a held state needs one */
const stateNames = computedAsync(async () => {
    const names = new Map<string, string>();
    if (props.canManage && stateHolds.value.some((item) => item.stateHold?.state != null)) {
        const imsProjectId = props.imsProjectId;
        const catalog = await fetchProjectSyncCatalog(imsProjectId).catch((error) => {
            console.warn(error);
            return undefined;
        });
        for (const template of (catalog?.available ? catalog.value?.templates : undefined) ?? []) {
            template.states.forEach((state) => names.set(state.id, state.name));
        }
    }
    return names;
}, new Map<string, string>());

function stateName(id: string | null | undefined): string | undefined {
    return id == null ? undefined : stateNames.value.get(id);
}

const actions = computedAsync(
    async () => {
        reloadDependency.value;
        if (!props.canManage) {
            return [];
        }
        try {
            const result = await fetchProjectSyncActions(props.imsProjectId, includeDone.value, 100);
            return result.available ? result.value : [];
        } catch (error) {
            console.error(error);
            pushErrorMessage(`Error loading the sync actions: ${syncErrorMessage(error)}`);
            return [];
        }
    },
    undefined,
    { shallow: false }
);

/** Issues with images the IMS did not take. They are not in the report, only in the notifications */
const images = computedAsync(async () => {
    reloadDependency.value;
    if (!props.canManage) {
        return [];
    }
    try {
        // the most the backend returns, there may be many others
        const result = await fetchProjectSyncNotifications(props.imsProjectId, false, 1000);
        return result.available ? imagesNotUploaded(result.value) : [];
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error loading the images not uploaded: ${syncErrorMessage(error)}`);
        return [];
    }
}, []);

const resyncPending = computed(
    () =>
        new Set(
            (actions.value ?? [])
                .filter((action) => action.kind == "RESYNC" && action.state == "PENDING")
                .map((action) => action.issueId ?? null)
        )
);

/** The resync of the whole project the report tells the progress of: the oldest one, a later one is refused */
const running = computed(() =>
    (actions.value ?? []).findLast(
        (action) => action.kind == "RESYNC" && action.state == "PENDING" && action.issueId == undefined
    )
);

function reload() {
    reloadDependency.value++;
    emit("reload");
}

function resultMessage(result: unknown): string | undefined {
    if (result != null && typeof result === "object" && "message" in result) {
        return String((result as { message: unknown }).message);
    }
    return undefined;
}

async function request(kind: string, issueId: string | null | undefined, args?: Record<string, unknown>) {
    busy.value = true;
    try {
        await requestSyncAction(props.imsProjectId, kind, issueId, args);
        reload();
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error requesting "${actionKindInfo(kind, issueId).label}": ${syncErrorMessage(error)}`);
    } finally {
        busy.value = false;
    }
}

async function cancel(id: string) {
    busy.value = true;
    try {
        await cancelSyncAction(id);
        reload();
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error cancelling the action: ${syncErrorMessage(error)}`);
    } finally {
        busy.value = false;
    }
}

async function detach() {
    const issueId = confirmDetach.value;
    confirmDetach.value = undefined;
    if (issueId != undefined) {
        await request("DETACH", issueId);
    }
}

async function compareAll() {
    confirmCompareAll.value = false;
    await request("RESYNC", null);
}

async function openPrimary(issueId: string) {
    primaryChoice.value = "auto";
    primaryAssignments.value = [];
    primaryIssue.value = issueId;
    try {
        primaryAssignments.value = await fetchSyncIssueAssignments(issueId);
    } catch (error) {
        console.error(error);
    }
}

async function setPrimary() {
    const issueId = primaryIssue.value;
    primaryIssue.value = undefined;
    if (issueId == undefined) {
        return;
    }
    // SET_PRIMARY {primary: <assignment id> | "auto" | null} (wp0-contract D14)
    const primary = primaryChoice.value == "none" ? null : primaryChoice.value;
    await request("SET_PRIMARY", issueId, { primary });
}
</script>
<style scoped lang="scss">
@use "@/styles/layout";

.held-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 16px;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
    max-width: 1000px;

    @include layout.row;
}
</style>
