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
        <v-select
            :model-value="policy.exportPolicy"
            :items="exportPolicyOptions"
            item-title="title"
            item-value="value"
            label="Export policy: what may be written to this project"
            :readonly="readonly"
            :hint="defaultHint('exportPolicy')"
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
                        v-for="field in brakeFields"
                        :key="field.key"
                        type="number"
                        :model-value="policy[field.key]"
                        :label="field.title"
                        :hint="field.description + ' ' + defaultHint(field.key)"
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
                    <v-checkbox
                        :model-value="policy.editForeignIssues"
                        :readonly="readonly"
                        label="Edit issues the sync did not create"
                        :hint="
                            'Also change labels, state and assignees of native issues created by others. ' +
                            defaultHint('editForeignIssues')
                        "
                        persistent-hint
                        :error-messages="keyErrors('editForeignIssues')"
                        class="mb-4"
                        @update:model-value="set('editForeignIssues', !!$event)"
                    />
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
        <div v-if="!readonly" class="d-flex mt-3">
            <v-spacer />
            <DefaultButton variant="text" color="" size="small" :disabled="isDefault" @click="resetToDefaults">
                Reset to defaults
            </DefaultButton>
        </div>
    </div>
</template>
<script lang="ts" setup>
import {
    brakeFields,
    defaultSyncPolicy,
    directionOptions,
    effectiveSyncPolicy,
    exportPolicyOptions,
    isPolicyKeySet,
    originModeOptions,
    syncPolicyErrors,
    syncPolicyErrorText,
    syncPolicyKeys,
    untrustedCommentsOptions,
    withoutPolicyKeys,
    withPolicyValue,
    type StoredSyncPolicy,
    type SyncPolicy,
    type SyncPolicyKey
} from "@/util/sync/syncPolicy";
import { computed, type PropType } from "vue";

const props = defineProps({
    label: {
        type: String,
        default: "Sync policy"
    },
    readonly: {
        type: Boolean,
        default: false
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
