<template>
    <div class="sync-policy-input w-100">
        <div class="text-subtitle-1 mb-1">{{ label }}</div>
        <div class="text-body-2 text-medium-emphasis mb-3">
            What the sync may write to this IMS project and forward from it. Unset options use their defaults.
        </div>
        <v-alert v-if="errors.length > 0" type="error" variant="tonal" density="compact" class="mb-4">
            <div class="font-weight-medium">This sync policy is invalid, the IMS project is not synced</div>
            <div class="text-body-2">
                The sync does not fall back to defaults: it stops syncing this IMS project and reports CONFIG_INVALID
                until the policy is fixed.
            </div>
            <ul class="text-body-2 ml-4 mt-1">
                <li v-for="(error, index) in errors" :key="index">{{ syncPolicyErrorText(error) }}</li>
            </ul>
            <div class="text-body-2 mt-1">
                The options below show the defaults in place of the invalid values. Choose a value for each invalid
                option{{ readonly ? "" : ', or use "Reset to defaults"' }}, then save.
            </div>
        </v-alert>
        <v-sheet
            class="sensitive-card pa-3 mb-4"
            rounded="lg"
            :color="isSensitive ? 'primary-container' : 'surface-container-high'"
        >
            <div class="d-flex align-center">
                <v-icon icon="mdi-shield-lock-outline" class="mr-3" />
                <div class="flex-1-1">
                    <div class="text-subtitle-2">Sensitive project</div>
                    <div class="text-body-2 text-medium-emphasis">
                        Only content made by users of this Gropius instance (and issues explicitly published here) is
                        written to this project, never content the sync imported from elsewhere.
                    </div>
                </div>
                <v-switch
                    :model-value="isSensitive"
                    :readonly="readonly"
                    color="primary"
                    hide-details
                    inset
                    class="ml-3 flex-0-0"
                    @update:model-value="setSensitive(!!$event)"
                />
            </div>
        </v-sheet>
        <template v-if="showCohortKeys">
            <v-select
                :model-value="policy.mode"
                :items="syncModeOptions"
                item-title="title"
                item-value="value"
                label="Mode"
                :readonly="readonly"
                :hint="(selectedMode?.description ?? '') + ' ' + defaultHint('mode') + wideningHint('mode')"
                persistent-hint
                :error-messages="keyErrors('mode')"
                class="mb-4"
                @update:model-value="set('mode', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="two" />
                </template>
            </v-select>
            <v-alert v-if="modeWarning" type="warning" variant="tonal" density="compact" class="mb-4">
                {{ modeWarning }}
            </v-alert>
            <v-alert v-else-if="modeNote" type="info" variant="tonal" density="compact" class="mb-4">
                {{ modeNote }}
            </v-alert>
        </template>
        <v-select
            :model-value="policy.exportPolicy"
            :items="exportPolicyOptions"
            item-title="title"
            item-value="value"
            :label="xs ? 'Export policy' : 'Export policy: what may be written to this project'"
            :readonly="readonly"
            :hint="defaultHint('exportPolicy') + wideningHint('exportPolicy')"
            persistent-hint
            :error-messages="keyErrors('exportPolicy')"
            class="mb-4"
            @update:model-value="set('exportPolicy', $event)"
        >
            <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
            </template>
        </v-select>
        <div class="text-body-2 text-medium-emphasis mb-2">{{ selectedExportPolicy?.description }}</div>
        <v-alert v-if="policy.exportPolicy == 'ALL'" type="warning" variant="tonal" density="compact" class="mb-3">
            Everything relays copies of copies. If several Gropius instances or other sync tools connect the same
            projects, issues can be copied around in a cycle again and again. Only choose this if this project is not
            part of such a cycle.
        </v-alert>
        <v-alert
            v-else-if="policy.exportPolicy == 'LOCAL_ONLY' && policy.forwardImported"
            type="info"
            variant="tonal"
            density="compact"
            class="mb-3"
        >
            A sensitive project blocks relaying <em>into</em> this project. To also stop issues imported from it being
            relayed to other projects, turn off "Forward imported issues" below.
        </v-alert>
        <v-select
            :model-value="policy.direction"
            :items="directionOptions"
            item-title="title"
            item-value="value"
            label="Direction"
            :readonly="readonly"
            :hint="selectedDirection?.description"
            persistent-hint
            :error-messages="keyErrors('direction')"
            class="mb-3"
            @update:model-value="set('direction', $event)"
        >
            <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="item.description" />
            </template>
        </v-select>
        <v-checkbox
            :model-value="policy.forwardImported"
            :readonly="readonly"
            label="Forward imported issues"
            :hint="
                'Issues and changes imported from this project may be exported to other IMS projects. ' +
                defaultHint('forwardImported')
            "
            persistent-hint
            :error-messages="keyErrors('forwardImported')"
            class="mb-4"
            @update:model-value="set('forwardImported', !!$event)"
        />
        <template v-if="showAttachmentKeys">
            <v-select
                :model-value="policy.importAttachments"
                :items="importAttachmentsOptions"
                item-title="title"
                item-value="value"
                label="Images from this project"
                :readonly="readonly"
                :hint="
                    (selectedImportAttachments?.description ?? '') +
                    ' ' +
                    defaultHint('importAttachments') +
                    wideningHint('importAttachments')
                "
                persistent-hint
                :error-messages="keyErrors('importAttachments')"
                class="mb-4"
                @update:model-value="set('importAttachments', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
            </v-select>
            <v-select
                :model-value="policy.exportAttachments"
                :items="exportAttachmentsOptions"
                item-title="title"
                item-value="value"
                label="Images from Gropius"
                :readonly="readonly"
                :hint="
                    (selectedExportAttachments?.description ?? '') +
                    ' ' +
                    defaultHint('exportAttachments') +
                    wideningHint('exportAttachments')
                "
                persistent-hint
                :error-messages="keyErrors('exportAttachments')"
                class="mb-4"
                @update:model-value="set('exportAttachments', $event)"
            >
                <template #item="{ props: itemProps, item }">
                    <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                </template>
            </v-select>
        </template>
        <v-checkbox
            :model-value="policy.identityPreserving"
            :readonly="readonly"
            label="Identity preserving"
            :hint="
                'Turn off if tools between Gropius and this project strip the hidden sync markers: then unmarked ' +
                'items are matched by content and held back before they are exported. ' +
                defaultHint('identityPreserving')
            "
            persistent-hint
            :error-messages="keyErrors('identityPreserving')"
            class="mb-4"
            @update:model-value="set('identityPreserving', !!$event)"
        />
        <v-combobox
            :model-value="policy.trustedSyncAccounts"
            :readonly="readonly"
            label="Trusted sync accounts"
            hint="Native usernames of partner sync accounts (e.g. another Gropius instance's sync bot) whose sync markers are trusted. Press enter to add."
            persistent-hint
            :error-messages="keyErrors('trustedSyncAccounts')"
            multiple
            chips
            closable-chips
            class="mt-2 mb-2"
            @update:model-value="set('trustedSyncAccounts', normalizeAccounts($event))"
        />
        <v-expansion-panels class="mt-3" variant="accordion" bg-color="surface-container-high">
            <v-expansion-panel title="Advanced">
                <v-expansion-panel-text>
                    <div class="text-body-2 text-medium-emphasis mb-3">
                        Brakes stop runaway copying. The defaults are safe for most setups.
                    </div>
                    <v-text-field
                        v-for="field in visibleBrakeFields"
                        :key="field.key"
                        type="number"
                        :model-value="policy[field.key]"
                        :label="field.title"
                        :hint="field.description + ' ' + defaultHint(field.key) + wideningHint(field.key)"
                        persistent-hint
                        :readonly="readonly"
                        :min="field.min"
                        :rules="[integerRule(field.min)]"
                        :error-messages="keyErrors(field.key)"
                        class="mb-4"
                        @update:model-value="setInteger(field.key, $event)"
                    />
                    <v-select
                        :model-value="policy.originMode"
                        :items="originModeOptions"
                        item-title="title"
                        item-value="value"
                        label="Origin ids"
                        :hint="selectedOriginMode?.description"
                        persistent-hint
                        :readonly="readonly"
                        :error-messages="keyErrors('originMode')"
                        class="mb-4"
                        @update:model-value="set('originMode', $event)"
                    />
                    <v-select
                        :model-value="policy.untrustedComments"
                        :items="untrustedCommentsOptions"
                        item-title="title"
                        item-value="value"
                        label="Comments on untrusted copies"
                        :hint="(selectedUntrustedComments?.description ?? '') + ' ' + defaultHint('untrustedComments')"
                        persistent-hint
                        :readonly="readonly"
                        :error-messages="keyErrors('untrustedComments')"
                        class="mb-4"
                        @update:model-value="set('untrustedComments', $event)"
                    >
                        <template #item="{ props: itemProps, item }">
                            <v-list-item v-bind="itemProps" :subtitle="item.description" lines="two" />
                        </template>
                    </v-select>
                    <v-select
                        :model-value="policy.editForeignIssues"
                        :items="foreignIssueEditsItems"
                        item-title="title"
                        item-value="value"
                        label="Edit issues the sync did not create"
                        :hint="
                            (selectedForeignIssueEdits?.description ?? '') +
                            ' ' +
                            defaultHint('editForeignIssues') +
                            wideningHint('editForeignIssues')
                        "
                        persistent-hint
                        :readonly="readonly"
                        :error-messages="keyErrors('editForeignIssues')"
                        class="mb-4"
                        @update:model-value="set('editForeignIssues', $event)"
                    >
                        <template #item="{ props: itemProps, item }">
                            <v-list-item v-bind="itemProps" :subtitle="item.description" lines="three" />
                        </template>
                    </v-select>
                    <v-select
                        v-if="showCohortKeys"
                        :model-value="policy.foreignCommentEdits"
                        :items="foreignCommentEditsOptions"
                        item-title="title"
                        item-value="value"
                        :label="xs ? 'Edits of comments by others' : 'Gropius edits of comments the sync did not write'"
                        :hint="
                            (selectedForeignCommentEdits?.description ?? '') +
                            ' ' +
                            defaultHint('foreignCommentEdits') +
                            wideningHint('foreignCommentEdits')
                        "
                        persistent-hint
                        :readonly="readonly"
                        :error-messages="keyErrors('foreignCommentEdits')"
                        class="mb-4"
                        @update:model-value="set('foreignCommentEdits', $event)"
                    >
                        <template #item="{ props: itemProps, item }">
                            <v-list-item v-bind="itemProps" :subtitle="item.description" lines="two" />
                        </template>
                    </v-select>
                    <v-checkbox
                        :model-value="policy.echoMatching"
                        :readonly="readonly"
                        label="Echo matching"
                        :hint="
                            'Match unmarked bot-authored items by content against recently synced issues. ' +
                            defaultHint('echoMatching')
                        "
                        persistent-hint
                        :error-messages="keyErrors('echoMatching')"
                        class="mb-4"
                        @update:model-value="set('echoMatching', !!$event)"
                    />
                    <v-checkbox
                        :model-value="policy.resolveRaces"
                        :readonly="readonly"
                        label="Resolve races"
                        :hint="
                            'Close surplus copies the sync created itself when several copies of one issue exist. ' +
                            defaultHint('resolveRaces')
                        "
                        persistent-hint
                        :error-messages="keyErrors('resolveRaces')"
                        class="mb-4"
                        @update:model-value="set('resolveRaces', !!$event)"
                    />
                </v-expansion-panel-text>
            </v-expansion-panel>
        </v-expansion-panels>
        <v-alert v-if="!readonly && widened.length > 0" type="info" variant="tonal" density="compact" class="mt-3">
            <div class="font-weight-medium">This change widens the policy</div>
            <div class="text-body-2">
                {{ widened.join(", ") }}: more data may leave Gropius or reach this project. Saving it needs ADMIN
                permission on the IMS{{ imsAdmin === false ? ", which you do not have" : "" }}.
            </div>
        </v-alert>
        <div v-if="!readonly" class="d-flex mt-3">
            <v-spacer />
            <DefaultButton variant="text" color="" size="small" :disabled="isDefault" @click="resetToDefaults">
                Reset to defaults
            </DefaultButton>
        </div>
    </div>
</template>
<script lang="ts" setup>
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
import { useDisplay } from "vuetify";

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

const { xs } = useDisplay();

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
    return widened.value.includes(key) ? " Widening: saving needs ADMIN on the IMS." : "";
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

function defaultHint(key: SyncPolicyKey): string {
    if (isPolicyKeySet(model.value, key)) {
        return "";
    }
    const value = defaultSyncPolicy[key];
    return `(default${typeof value === "boolean" ? (value ? ": on" : ": off") : ""})`;
}

function resetToDefaults() {
    // unknown keys (e.g. of a newer sync) are kept
    const remaining = withoutPolicyKeys(model.value, syncPolicyKeys);
    model.value = remaining != undefined && Object.keys(remaining).length > 0 ? remaining : null;
}
</script>
<style scoped>
.sync-policy-input {
    max-width: 700px;
}
</style>
