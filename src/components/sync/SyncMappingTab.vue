<template>
    <div>
        <div v-if="fields === undefined" class="text-medium-emphasis">Loading...</div>
        <div v-else-if="fields === null" class="text-medium-emphasis">IMS project not found.</div>
        <v-alert v-else-if="fields.mapping.schema == null" type="info" variant="tonal" density="compact">
            The template of this IMS project has no <code>sync-mapping</code> field yet. The sync service adds it to its
            templates once it supports cohort sync (after the backend update).
        </v-alert>
        <template v-else>
            <v-alert v-if="engineFindings.length > 0" type="error" variant="tonal" density="compact" class="mb-4">
                <div class="font-weight-medium">The sync reported these problems with the saved mapping</div>
                <ul class="text-body-2 ml-4">
                    <li v-for="(issue, index) in engineFindings" :key="index">
                        {{ mappingFindingText(issue, catalog) }}
                        <v-tooltip activator="parent" location="bottom">{{ issue.code }} {{ issue.path }}</v-tooltip>
                    </li>
                </ul>
            </v-alert>
            <v-alert v-if="engineWarnings.length > 0" type="warning" variant="tonal" density="compact" class="mb-4">
                <ul class="text-body-2 ml-4">
                    <li v-for="(issue, index) in engineWarnings" :key="index">
                        {{ mappingFindingText(issue, catalog) }}
                        <v-tooltip activator="parent" location="bottom">{{ issue.code }} {{ issue.path }}</v-tooltip>
                    </li>
                </ul>
            </v-alert>
            <v-alert v-if="renamed.length > 0" type="info" variant="tonal" density="compact" class="mb-4">
                Renamed in Gropius since their label was made (set an alias to rename the label):
                {{ renamed.map((entry) => `${entry.label ?? entry.key} (now ${entry.renamedSince})`).join(", ") }}
            </v-alert>
            <SyncMappingInput
                v-model="edited"
                :readonly="!fields.canEdit"
                :catalog="catalog"
                :capabilities="report?.capabilities ?? null"
                :keys="keys"
                :ims-id="fields.imsId ?? undefined"
                :ims-project-id="imsProjectId"
                :can-apply-policy="fields.canEdit && fields.policy.schema != null"
                @apply-policy="applyPolicy"
                @invalid="invalid = $event"
            />
            <div v-if="fields.canEdit" class="d-flex align-center ga-2 mt-4 save-row">
                <span v-if="dirty" class="text-caption text-medium-emphasis">Unsaved changes</span>
                <v-spacer />
                <DefaultButton variant="text" color="" :disabled="!dirty || saving" @click="discard">
                    Discard
                </DefaultButton>
                <DefaultButton :disabled="!dirty || saving" :loading="saving" @click="!invalid && save()">
                    Save mapping
                    <ConfirmationDialog
                        v-if="invalid"
                        title="Save an invalid mapping?"
                        message="The sync would reject this mapping and not sync this IMS project until it is fixed."
                        confirm-text="Save anyway"
                        @confirm="save"
                    />
                </DefaultButton>
            </div>
        </template>
    </div>
</template>
<script lang="ts" setup>
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import SyncMappingInput from "@/components/input/SyncMappingInput.vue";
import {
    fetchProjectSyncCatalog,
    fetchProjectSyncFields,
    saveProjectSyncField,
    syncErrorMessage,
    type SyncFieldsView
} from "@/util/sync/syncApi";
import { cloneJson, mappingFindingText, SYNC_MAPPING_FIELD } from "@/util/sync/syncMapping";
import { SYNC_POLICY_FIELD, syncPolicyWideningKeys } from "@/util/sync/syncPolicy";
import { reportKeys, type SyncReport } from "@/util/sync/syncReport";
import { pushErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, ref, watch, type PropType } from "vue";

const props = defineProps({
    imsProjectId: {
        type: String,
        required: true
    },
    /** The IMSProject's report (capabilities, key table, engine findings); null = none yet */
    report: {
        type: Object as PropType<SyncReport | null>,
        default: null
    }
});

const emit = defineEmits<{
    /** The mapping or policy was saved */
    (event: "saved"): void;
}>();

const reloadDependency = ref(0);
const saving = ref(false);
/** The sync would reject the edited mapping */
const invalid = ref(false);

const fields = computedAsync<SyncFieldsView | null | undefined>(
    async () => {
        reloadDependency.value;
        return await withErrorMessage(
            () => fetchProjectSyncFields(props.imsProjectId),
            "Error loading the sync configuration"
        );
    },
    undefined,
    { shallow: false }
);

const catalog = computedAsync(
    async () => {
        reloadDependency.value;
        try {
            const result = await fetchProjectSyncCatalog(props.imsProjectId);
            return result.available ? result.value : null;
        } catch (error) {
            console.warn(error);
            return null;
        }
    },
    null,
    { shallow: false }
);

const edited = ref<any>(null);
const saved = computed(() => fields.value?.mapping.value ?? null);
watch(
    saved,
    (value) => {
        edited.value = cloneJson(value);
    },
    { immediate: true }
);

const dirty = computed(() => JSON.stringify(edited.value ?? null) != JSON.stringify(saved.value ?? null));

const keys = computed(() => reportKeys(props.report));
const engineFindings = computed(() => props.report?.mapping?.errors ?? []);
const engineWarnings = computed(() => props.report?.mapping?.warnings ?? []);
const renamed = computed(() => (props.report?.mapping?.vocabulary ?? []).filter((entry) => entry.renamedSince != null));

function discard() {
    edited.value = cloneJson(saved.value);
}

async function save() {
    saving.value = true;
    try {
        await saveProjectSyncField(props.imsProjectId, SYNC_MAPPING_FIELD, edited.value ?? null);
        reloadDependency.value++;
        emit("saved");
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error saving the sync mapping: ${syncErrorMessage(error)}`);
    } finally {
        saving.value = false;
    }
}

/** Merges a preset's proposed policy keys into the saved sync policy and saves it */
async function applyPolicy(proposed: Record<string, unknown>) {
    const current = fields.value?.policy.value;
    let base: Record<string, unknown> = {};
    if (current != null && typeof current === "object" && !Array.isArray(current)) {
        base = current as Record<string, unknown>;
    } else if (typeof current === "string") {
        try {
            base = JSON.parse(current);
        } catch {
            base = {};
        }
    }
    const next = { ...base, ...proposed };
    const widened = syncPolicyWideningKeys(next, base);
    if (widened.length > 0 && fields.value?.imsAdmin === false) {
        pushErrorMessage(
            `The proposed policy widens ${widened.join(", ")}, which needs ADMIN on the IMS. Ask an IMS admin to set it.`
        );
        return;
    }
    saving.value = true;
    try {
        await saveProjectSyncField(props.imsProjectId, SYNC_POLICY_FIELD, next);
        reloadDependency.value++;
        emit("saved");
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error saving the sync policy: ${syncErrorMessage(error)}`);
    } finally {
        saving.value = false;
    }
}
</script>
<style scoped>
.save-row {
    max-width: 1000px;
}
</style>
