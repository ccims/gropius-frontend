<template>
    <div class="sync-policy-input w-100 d-flex flex-column ga-5">
        <div class="d-flex align-center ga-2">
            <span class="text-h6">{{ label }}</span>
            <HelpTip>What the sync may write to this IMS project, and what it may pass on from it.</HelpTip>
        </div>
        <v-alert v-if="errors.length > 0" type="error" variant="tonal" density="compact">
            <div class="font-weight-medium">This sync policy is invalid, the IMS project is not synced</div>
            <ul class="text-body-2 ml-4 mt-1">
                <li v-for="(error, index) in errors" :key="index">{{ syncPolicyErrorText(error) }}</li>
            </ul>
            <div class="text-body-2 mt-1">
                The invalid options show their defaults below. Choose a value for each option{{
                    readonly ? "" : ', or use "Reset to defaults"'
                }}, then save.
            </div>
        </v-alert>
        <v-sheet
            class="sensitive py-2 px-4 d-flex align-center ga-3"
            rounded="lger"
            :color="isSensitive ? 'primary-container' : 'transparent'"
        >
            <v-icon icon="mdi-shield-lock-outline" />
            <span class="text-body-1">Sensitive project</span>
            <HelpTip>
                Only what users of this Gropius instance write, and issues that are explicitly published here, is
                written to this project. Nothing the sync imported from elsewhere.
            </HelpTip>
            <v-spacer />
            <v-switch
                :model-value="isSensitive"
                :readonly="readonly"
                color="primary"
                hide-details
                aria-label="Sensitive project"
                class="flex-0-0"
                @update:model-value="setSensitive(!!$event)"
            />
        </v-sheet>
        <div class="fields">
            <v-select
                v-if="showCohortKeys"
                :model-value="policy.mode"
                :items="syncModeOptions"
                item-title="title"
                item-value="value"
                label="Mode"
                :readonly="readonly"
                :hint="wideningHint('mode')"
                persistent-hint
                :error-messages="keyErrors('mode')"
                @update:model-value="set('mode', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
                <template #append><HelpTip :text="selectedMode?.description" /></template>
            </v-select>
            <v-select
                :model-value="policy.direction"
                :items="directionOptions"
                item-title="title"
                item-value="value"
                label="Direction"
                :readonly="readonly"
                :hint="wideningHint('direction')"
                persistent-hint
                :error-messages="keyErrors('direction')"
                @update:model-value="set('direction', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
                <template #append><HelpTip :text="selectedDirection?.description" /></template>
            </v-select>
            <v-select
                :model-value="policy.exportPolicy"
                :items="exportPolicyOptions"
                item-title="title"
                item-value="value"
                label="Export policy"
                :readonly="readonly"
                :hint="wideningHint('exportPolicy')"
                persistent-hint
                :error-messages="keyErrors('exportPolicy')"
                @update:model-value="set('exportPolicy', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
                <template #append><HelpTip :text="selectedExportPolicy?.description" /></template>
            </v-select>
            <v-combobox
                :model-value="policy.trustedSyncAccounts"
                :readonly="readonly"
                label="Trusted sync accounts"
                :error-messages="keyErrors('trustedSyncAccounts')"
                multiple
                chips
                closable-chips
                @update:model-value="set('trustedSyncAccounts', normalizeAccounts($event))"
            >
                <template #append>
                    <HelpTip>
                        User names of the sync accounts of partners in the IMS, for example of another Gropius instance.
                        Their sync markers are trusted. Press enter to add a name.
                    </HelpTip>
                </template>
            </v-combobox>
            <v-select
                v-if="showAttachmentKeys"
                :model-value="policy.importAttachments"
                :items="importAttachmentsOptions"
                item-title="title"
                item-value="value"
                label="Images from this project"
                :readonly="readonly"
                :hint="wideningHint('importAttachments')"
                persistent-hint
                :error-messages="keyErrors('importAttachments')"
                @update:model-value="set('importAttachments', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
                <template #append><HelpTip :text="selectedImportAttachments?.description" /></template>
            </v-select>
            <v-select
                v-if="showAttachmentKeys"
                :model-value="policy.exportAttachments"
                :items="exportAttachmentsOptions"
                item-title="title"
                item-value="value"
                label="Images from Gropius"
                :readonly="readonly"
                :hint="wideningHint('exportAttachments')"
                persistent-hint
                :error-messages="keyErrors('exportAttachments')"
                @update:model-value="set('exportAttachments', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
                <template #append><HelpTip :text="selectedExportAttachments?.description" /></template>
            </v-select>
            <div class="d-flex align-center ga-3">
                <v-checkbox
                    :model-value="policy.forwardImported"
                    :readonly="readonly"
                    label="Forward imported issues"
                    :error-messages="keyErrors('forwardImported')"
                    class="flex-0-1"
                    @update:model-value="set('forwardImported', !!$event)"
                />
                <HelpTip
                    :text="`Issues and changes imported from this project may be exported to other IMS projects. ${defaultText('forwardImported')}`"
                />
            </div>
            <div class="d-flex align-center ga-3">
                <v-checkbox
                    :model-value="policy.identityPreserving"
                    :readonly="readonly"
                    label="Identity preserving"
                    :error-messages="keyErrors('identityPreserving')"
                    class="flex-0-1"
                    @update:model-value="set('identityPreserving', !!$event)"
                />
                <HelpTip
                    :text="`Turn this off if a tool between Gropius and this project removes the hidden sync markers. Items without them are then compared by content before they are exported. ${defaultText('identityPreserving')}`"
                />
            </div>
        </div>
        <v-alert v-if="showCohortKeys && modeWarning" type="warning" variant="tonal" density="compact">
            {{ modeWarning }}
        </v-alert>
        <v-alert v-else-if="showCohortKeys && modeNote" type="info" variant="tonal" density="compact">
            {{ modeNote }}
        </v-alert>
        <v-alert v-if="policy.exportPolicy == 'ALL'" type="warning" variant="tonal" density="compact">
            Copies of copies are exported, too. Do not use this if other sync tools connect the same projects: issues
            could be copied in a circle.
        </v-alert>
        <v-alert
            v-else-if="policy.exportPolicy == 'LOCAL_ONLY' && policy.forwardImported"
            type="info"
            variant="tonal"
            density="compact"
        >
            Issues from this project still go to other projects. Turn off "Forward imported issues" to stop that.
        </v-alert>
        <v-expansion-panels>
            <v-expansion-panel title="Advanced">
                <v-expansion-panel-text>
                    <div class="fields">
                        <v-text-field
                            v-for="field in visibleBrakeFields"
                            :key="field.key"
                            type="number"
                            :model-value="policy[field.key]"
                            :label="field.title"
                            :hint="wideningHint(field.key)"
                            persistent-hint
                            :readonly="readonly"
                            :min="field.min"
                            :rules="[integerRule(field.min)]"
                            :error-messages="keyErrors(field.key)"
                            @update:model-value="setInteger(field.key, $event)"
                        >
                            <template #append>
                                <HelpTip :text="`${field.description} ${defaultText(field.key)}`" />
                            </template>
                        </v-text-field>
                        <v-select
                            :model-value="policy.originMode"
                            :items="originModeOptions"
                            item-title="title"
                            item-value="value"
                            label="Origin ids"
                            :readonly="readonly"
                            :hint="wideningHint('originMode')"
                            persistent-hint
                            :error-messages="keyErrors('originMode')"
                            @update:model-value="set('originMode', $event)"
                        >
                            <template #item="{ props: itemProps, item }">
                                <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                            </template>
                            <template #append><HelpTip :text="selectedOriginMode?.description" /></template>
                        </v-select>
                        <v-select
                            :model-value="policy.untrustedComments"
                            :items="untrustedCommentsOptions"
                            item-title="title"
                            item-value="value"
                            label="Comments on untrusted copies"
                            :readonly="readonly"
                            :hint="wideningHint('untrustedComments')"
                            persistent-hint
                            :error-messages="keyErrors('untrustedComments')"
                            @update:model-value="set('untrustedComments', $event)"
                        >
                            <template #item="{ props: itemProps, item }">
                                <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                            </template>
                            <template #append><HelpTip :text="selectedUntrustedComments?.description" /></template>
                        </v-select>
                        <v-select
                            :model-value="policy.editForeignIssues"
                            :items="foreignIssueEditsItems"
                            item-title="title"
                            item-value="value"
                            label="Edit issues of others"
                            :readonly="readonly"
                            :hint="wideningHint('editForeignIssues')"
                            persistent-hint
                            :error-messages="keyErrors('editForeignIssues')"
                            @update:model-value="set('editForeignIssues', $event)"
                        >
                            <template #item="{ props: itemProps, item }">
                                <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                            </template>
                            <template #append
                                ><HelpTip
                                    :text="`Issues the sync did not create. ${selectedForeignIssueEdits?.description ?? ''}`"
                            /></template>
                        </v-select>
                        <v-select
                            v-if="showCohortKeys"
                            :model-value="policy.foreignCommentEdits"
                            :items="foreignCommentEditsOptions"
                            item-title="title"
                            item-value="value"
                            label="Edits of comments by others"
                            :readonly="readonly"
                            :hint="wideningHint('foreignCommentEdits')"
                            persistent-hint
                            :error-messages="keyErrors('foreignCommentEdits')"
                            @update:model-value="set('foreignCommentEdits', $event)"
                        >
                            <template #item="{ props: itemProps, item }">
                                <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                            </template>
                            <template #append
                                ><HelpTip
                                    :text="`Comments the sync did not write, edited in Gropius. ${selectedForeignCommentEdits?.description ?? ''}`"
                            /></template>
                        </v-select>
                        <div class="d-flex align-center ga-3">
                            <v-checkbox
                                :model-value="policy.echoMatching"
                                :readonly="readonly"
                                label="Echo matching"
                                :error-messages="keyErrors('echoMatching')"
                                class="flex-0-1"
                                @update:model-value="set('echoMatching', !!$event)"
                            />
                            <HelpTip
                                :text="`Items of bots without a sync marker are compared with recently synced issues. ${defaultText('echoMatching')}`"
                            />
                        </div>
                        <div class="d-flex align-center ga-3">
                            <v-checkbox
                                :model-value="policy.resolveRaces"
                                :readonly="readonly"
                                label="Resolve races"
                                :error-messages="keyErrors('resolveRaces')"
                                class="flex-0-1"
                                @update:model-value="set('resolveRaces', !!$event)"
                            />
                            <HelpTip
                                :text="`If the sync created several copies of one issue, it closes the surplus ones. ${defaultText('resolveRaces')}`"
                            />
                        </div>
                    </div>
                </v-expansion-panel-text>
            </v-expansion-panel>
        </v-expansion-panels>
        <v-alert v-if="!readonly && widened.length > 0" type="info" variant="tonal" density="compact">
            <div class="font-weight-medium">More data may leave Gropius or reach this project</div>
            <div class="text-body-2">
                {{ widened.join(", ") }}: saving this needs ADMIN on the IMS{{
                    imsAdmin === false ? ", which you do not have" : ""
                }}.
            </div>
        </v-alert>
        <div v-if="!readonly" class="d-flex justify-end">
            <DefaultButton variant="text" color="" size="small" :disabled="isDefault" @click="resetToDefaults">
                Reset to defaults
            </DefaultButton>
        </div>
    </div>
</template>
<script lang="ts" setup>
import HelpTip from "@/components/HelpTip.vue";
import { fetchProjectSyncReport } from "@/util/sync/syncApi";
import {
    attachmentPolicyKeys,
    brakeFields,
    cohortPolicyKeys,
    defaultSyncPolicy,
    directionOptions,
    effectiveSyncPolicy,
    exportAttachmentsOptions,
    exportPolicyOptions,
    foreignCommentEditsOptions,
    foreignIssueEditsOptions,
    importAttachmentsOptions,
    isAttachmentPolicySchema,
    isCohortPolicySchema,
    isPolicyKeySet,
    originModeOptions,
    syncModeOptions,
    syncPolicyErrors,
    syncPolicyErrorText,
    syncPolicyKeys,
    syncPolicyWideningKeys,
    untrustedCommentsOptions,
    withoutPolicyKeys,
    withPolicyValue,
    type StoredSyncPolicy,
    type SyncPolicy,
    type SyncPolicyKey
} from "@/util/sync/syncPolicy";
import type { SyncReport } from "@/util/sync/syncReport";
import { computedAsync } from "@vueuse/core";
import { computed, type PropType } from "vue";

const props = defineProps({
    label: {
        type: String,
        default: "Sync policy"
    },
    readonly: {
        type: Boolean,
        default: false
    },
    /** JTD schema of the field: the cohort keys and those for images are offered only if it admits them (else saving them fails) */
    schema: {
        required: false
    },
    /** The saved value, to show which changes widen the policy (saving a widening needs ADMIN on the IMS) */
    savedValue: {
        type: [Object, String, Number, Boolean, Array] as PropType<StoredSyncPolicy>,
        required: false
    },
    /** True / false if known whether the user has ADMIN on the IMS */
    imsAdmin: {
        type: Boolean,
        default: undefined
    },
    /**
     * The IMSProject whose policy this is (absent while it is created): its report tells whether the mode is in
     * effect. Not needed if [report] is given.
     */
    imsProjectId: {
        type: String,
        required: false
    },
    /** The IMSProject's report, if the caller already has it (null = no report yet) */
    report: {
        type: Object as PropType<SyncReport | null>,
        default: undefined
    }
});

const model = defineModel({
    // a stored value that is not an object is invalid, but has to be shown (and replaced) as well
    type: [Object, String, Number, Boolean, Array] as PropType<StoredSyncPolicy>,
    required: false
});

const policy = computed(() => effectiveSyncPolicy(model.value));

const errors = computed(() => syncPolicyErrors(model.value));

const isSensitive = computed(() => policy.value.exportPolicy == "LOCAL_ONLY");

const isDefault = computed(
    () =>
        model.value == undefined ||
        (errors.value.length == 0 && typeof model.value === "object" && Object.keys(model.value).length == 0)
);

const selectedExportPolicy = computed(() =>
    exportPolicyOptions.find((option) => option.value == policy.value.exportPolicy)
);
const selectedDirection = computed(() => directionOptions.find((option) => option.value == policy.value.direction));
const selectedOriginMode = computed(() => originModeOptions.find((option) => option.value == policy.value.originMode));
const selectedUntrustedComments = computed(() =>
    untrustedCommentsOptions.find((option) => option.value == policy.value.untrustedComments)
);
const selectedMode = computed(() => syncModeOptions.find((option) => option.value == policy.value.mode));
const selectedForeignIssueEdits = computed(() =>
    foreignIssueEditsOptions.find((option) => option.value == policy.value.editForeignIssues)
);
const selectedForeignCommentEdits = computed(() =>
    foreignCommentEditsOptions.find((option) => option.value == policy.value.foreignCommentEdits)
);

const selectedImportAttachments = computed(() =>
    importAttachmentsOptions.find((option) => option.value == policy.value.importAttachments)
);
const selectedExportAttachments = computed(() =>
    exportAttachmentsOptions.find((option) => option.value == policy.value.exportAttachments)
);

/** Offered under the same condition as the cohort keys below */
const showAttachmentKeys = computed(
    () => isAttachmentPolicySchema(props.schema) || attachmentPolicyKeys.some((key) => isPolicyKeySet(model.value, key))
);

/**
 * Cohort keys (mode, write budget, comment corrections, editing everything of foreign issues) are offered if the
 * field's schema admits them, and always shown when the stored value already has one
 */
const cohortSchema = computed(() => isCohortPolicySchema(props.schema));
const showCohortKeys = computed(
    () =>
        cohortSchema.value ||
        cohortPolicyKeys.some((key) => isPolicyKeySet(model.value, key)) ||
        policy.value.editForeignIssues == "ALL"
);

const visibleBrakeFields = computed(() =>
    showCohortKeys.value ? brakeFields : brakeFields.filter((field) => !cohortPolicyKeys.includes(field.key))
);

const foreignIssueEditsItems = computed(() =>
    showCohortKeys.value ? foreignIssueEditsOptions : foreignIssueEditsOptions.filter((option) => option.value != "ALL")
);

/** Keys in which the edited policy is wider than the saved one (a new IMSProject is compared with the defaults) */
const widened = computed(() => syncPolicyWideningKeys(model.value, props.savedValue ?? null));

function wideningHint(key: SyncPolicyKey): string {
    return widened.value.includes(key) ? "Saving this needs ADMIN on the IMS" : "";
}

const fetchedReport = computedAsync(
    async () => {
        if (props.report !== undefined || props.imsProjectId == undefined) {
            return undefined;
        }
        try {
            const result = await fetchProjectSyncReport(props.imsProjectId);
            return result.available ? result.value : undefined;
        } catch {
            return undefined;
        }
    },
    undefined,
    { shallow: true }
);

/** The IMSProject's report: null = none yet, undefined = unknown (new project, not loaded, error) */
const projectReport = computed(() => (props.report !== undefined ? props.report : fetchedReport.value));

/**
 * D5: syncs before cohort sync ignore `mode` and keep syncing LIVE. A sync that understands it writes a report with
 * `summary.mode` every cycle, so without one the mode cannot be trusted to be in effect.
 */
const modeWarning = computed(() => {
    if (policy.value.mode == "LIVE") {
        return undefined;
    }
    const report = projectReport.value;
    if (report != null && report.summary.mode != null) {
        return undefined;
    }
    const what = policy.value.mode == "DRY_RUN" ? "Dry run" : "Paused";
    return (
        `${what} is only in effect once the sync service writes a report for this IMS project` +
        (report === null ? " (none so far)" : "") +
        ". Sync services before cohort sync ignore the mode and keep syncing live: check the Sync page for a " +
        "report before relying on it."
    );
});

const modeNote = computed(() => {
    const reported = projectReport.value?.summary.mode;
    if (reported == undefined || reported == policy.value.mode) {
        return undefined;
    }
    return `The last report was written in mode ${reported}; the mode applies from the next cycle after saving.`;
});

/** Error messages of an invalid stored value of [key] */
function keyErrors(key: SyncPolicyKey): string[] {
    return errors.value
        .filter((error) => error.key == key)
        .map((error) => `Invalid stored value, the IMS project is not synced: ${syncPolicyErrorText(error)}`);
}

function set<K extends SyncPolicyKey>(key: K, value: SyncPolicy[K] | null) {
    if (props.readonly) {
        return;
    }
    if (value == null) {
        model.value = withoutPolicyKeys(model.value, [key]);
    } else {
        model.value = withPolicyValue(model.value, key, value);
    }
}

function setSensitive(sensitive: boolean) {
    set("exportPolicy", sensitive ? "LOCAL_ONLY" : defaultSyncPolicy.exportPolicy);
}

function setInteger(key: SyncPolicyKey, value: string | number | null) {
    if (value == null || value === "") {
        set(key, null);
        return;
    }
    const parsed = Number(value);
    if (Number.isInteger(parsed)) {
        set(key, parsed as never);
    }
}

function integerRule(min: number) {
    return (value: unknown) => {
        if (value == null || value === "") {
            return true;
        }
        const parsed = Number(value);
        return (Number.isInteger(parsed) && parsed >= min) || `Must be a whole number of at least ${min}`;
    };
}

function normalizeAccounts(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const accounts = value.map((entry) => String(entry).trim()).filter((entry) => entry.length > 0);
    return [...new Set(accounts)];
}

/** The options of the lists are marked as default themselves */
function defaultText(key: SyncPolicyKey): string {
    const value = defaultSyncPolicy[key];
    return `Default: ${typeof value == "boolean" ? (value ? "on" : "off") : value}.`;
}

function resetToDefaults() {
    // unknown keys (e.g. of a newer sync) are kept
    const remaining = withoutPolicyKeys(model.value, syncPolicyKeys);
    model.value = remaining != undefined && Object.keys(remaining).length > 0 ? remaining : null;
}
</script>
<style scoped>
/* like expandable parts, see styles/expansion.scss */
.sensitive.bg-transparent {
    background: rgba(var(--v-theme-on-surface), 0.06) !important;
}

.fields {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
    column-gap: 24px;
    row-gap: 20px;
    /* a message below one field does not stretch the one next to it */
    align-items: start;
}
</style>
