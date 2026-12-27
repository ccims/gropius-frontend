<template>
    <div>
        <div class="d-flex flex-column flex-sm-row align-start align-sm-center ga-2 ga-sm-0 mb-3">
            <div class="text-body-2 text-medium-emphasis">
                What the sync would do (in dry run) and how it resolved the mapping. Titles are looked up with your
                permissions; the report only holds ids.
            </div>
            <v-spacer />
            <DefaultButton
                v-if="canManage"
                variant="tonal"
                size="small"
                prepend-icon="mdi-refresh"
                :loading="requesting"
                @click="refresh"
            >
                Refresh report
                <v-tooltip activator="parent" location="bottom" max-width="300">
                    Asks the sync to run discovery and write the report at the start of its next cycle (also in dry run)
                </v-tooltip>
            </DefaultButton>
        </div>
        <v-alert v-if="refreshRequested" type="info" variant="tonal" density="compact" class="mb-3" closable>
            Refresh requested. The report is updated at the start of the next cycle; reload then.
        </v-alert>
        <div v-if="report == null" class="text-medium-emphasis">No report yet.</div>
        <div v-else-if="!detailed" class="text-medium-emphasis">
            The details of the report are only visible to users who can manage this IMS project.
        </div>
        <template v-else>
            <DetailCompartment name="Plan" class="mb-4">
                <template v-if="report.plan">
                    <div class="d-flex flex-wrap ga-1 mb-3">
                        <v-chip v-for="(count, key) in report.plan.counts" :key="key" size="small">
                            {{ count }} {{ planCountLabel(String(key)) }}
                        </v-chip>
                    </div>
                    <v-table v-if="report.plan.items.length > 0" density="compact" class="card-table">
                        <thead>
                            <tr>
                                <th>Operation</th>
                                <th>Issue</th>
                                <th>Details</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="(item, index) in report.plan.items" :key="index">
                                <td data-label="Operation">{{ planOpLabel(item.op) }}</td>
                                <td data-label="Issue">
                                    <SyncIssueRef
                                        v-if="item.issueId || item.nativeNumber"
                                        :issue-id="item.issueId ?? undefined"
                                        :native-number="item.nativeNumber ?? undefined"
                                    />
                                </td>
                                <td data-label="Details" class="text-body-2">
                                    <span v-if="item.fields.length > 0">
                                        {{ item.fields.map(projectionFieldLabel).join(", ") }}
                                    </span>
                                    <code v-if="item.label">{{ item.label }}</code>
                                    <span v-if="item.targetIssueId">
                                        {{ item.kind ?? "link" }} to
                                        <SyncIssueRef :issue-id="item.targetIssueId" />
                                    </span>
                                </td>
                            </tr>
                        </tbody>
                    </v-table>
                    <div v-if="report.plan.truncated" class="text-caption text-medium-emphasis mt-2">
                        The list is shortened; the counts are exact.
                    </div>
                </template>
                <div v-else class="text-medium-emphasis">
                    The plan is only computed in dry run. Set the mode of the sync policy to "Dry run" to see what the
                    sync would write.
                </div>
            </DetailCompartment>

            <DetailCompartment name="Discovery" class="mb-4">
                <div class="preview-grid">
                    <div class="text-medium-emphasis">Proposed components</div>
                    <div>
                        <template v-if="(report.discovery?.scopeCandidates.length ?? 0) > 0">
                            {{ report.discovery!.scopeCandidates.length }} not in the sync scope (see Status)
                        </template>
                        <span v-else class="text-medium-emphasis">None</span>
                    </div>
                    <div class="text-medium-emphasis">Templates without policy</div>
                    <div>
                        <template v-if="(report.discovery?.templatesWithoutPolicy.length ?? 0) > 0">
                            {{ report.discovery!.templatesWithoutPolicy.map(templateName).join(", ") }}
                            <div class="text-caption text-medium-emphasis">Their issues are held.</div>
                        </template>
                        <span v-else class="text-medium-emphasis">None</span>
                    </div>
                    <div class="text-medium-emphasis">IMS capabilities</div>
                    <div class="d-flex flex-wrap ga-1">
                        <v-chip v-for="capability in capabilityChips" :key="capability" size="small" variant="outlined">
                            {{ capability }}
                        </v-chip>
                        <span v-if="capabilityChips.length == 0" class="text-medium-emphasis">Not reported</span>
                    </div>
                </div>
            </DetailCompartment>

            <DetailCompartment v-if="report.mapping" name="Resolved vocabulary">
                <v-table v-if="report.mapping.vocabulary.length > 0" density="compact" class="card-table">
                    <thead>
                        <tr>
                            <th>Kind</th>
                            <th>Gropius</th>
                            <th>Key</th>
                            <th>Native</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="(entry, index) in report.mapping.vocabulary" :key="index">
                            <td data-label="Kind">{{ entry.kind }}</td>
                            <td data-label="Gropius">{{ vocabularyName(entry) }}</td>
                            <td data-label="Key">
                                <code>{{ entry.alias ?? entry.key ?? "" }}</code>
                                <span v-if="entry.alias && entry.key" class="text-caption text-medium-emphasis">
                                    (key {{ entry.key }})
                                </span>
                            </td>
                            <td data-label="Native">
                                <code v-if="entry.label">{{ entry.label }}</code>
                                <code v-else-if="entry.nativeValue != undefined">{{ entry.nativeValue }}</code>
                            </td>
                            <td data-label="" class="text-caption text-warning">
                                <template v-if="entry.renamedSince">renamed: {{ entry.renamedSince }}</template>
                            </td>
                        </tr>
                    </tbody>
                </v-table>
                <div v-else class="text-medium-emphasis">Nothing resolved (no vocabulary carriers).</div>
                <div v-if="report.mapping.truncated" class="text-caption text-medium-emphasis mt-2">
                    The list is shortened.
                </div>
            </DetailCompartment>
        </template>
    </div>
</template>
<script lang="ts" setup>
import DetailCompartment from "@/components/DetailCompartment.vue";
import SyncIssueRef from "@/components/sync/SyncIssueRef.vue";
import { fetchProjectSyncCatalog, requestSyncAction, syncErrorMessage } from "@/util/sync/syncApi";
import { planCountLabel, planOpLabel, projectionFieldLabel } from "@/util/sync/syncDisplay";
import type { ReportVocabularyEntry, SyncReport } from "@/util/sync/syncReport";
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
    }
});

const requesting = ref(false);
const refreshRequested = ref(false);

/** Without MANAGE_IMS api-public redacts the report to its summary */
const detailed = computed(
    () =>
        props.report != null &&
        (props.report.plan != null ||
            props.report.mapping != null ||
            props.report.discovery != null ||
            props.report.held != null ||
            props.report.capabilities != null)
);

/** Names of templates, states, ... for the ids in the report (needs MANAGE_IMS, like the details) */
const catalog = computedAsync(async () => {
    if (!props.canManage) {
        return null;
    }
    try {
        const result = await fetchProjectSyncCatalog(props.imsProjectId);
        return result.available ? result.value : null;
    } catch {
        return null;
    }
}, null);

const names = computed(() => {
    const map = new Map<string, string>();
    for (const trackable of catalog.value?.trackables ?? []) {
        map.set(trackable.id, trackable.name);
    }
    for (const template of catalog.value?.templates ?? []) {
        map.set(template.id, template.name);
        for (const entry of [
            ...template.states,
            ...template.types,
            ...template.priorities,
            ...template.assignmentTypes,
            ...template.relationTypes
        ]) {
            map.set(entry.id, entry.name);
        }
    }
    return map;
});

function templateName(id: string): string {
    return names.value.get(id) ?? id;
}

function vocabularyName(entry: ReportVocabularyEntry): string {
    if (entry.kind == "bucket") {
        return `bucket ${entry.value ?? ""}`;
    }
    if (entry.kind == "enumValue") {
        return `${entry.field ?? ""} = ${entry.value ?? ""}`;
    }
    return entry.nodeId == null ? "" : (names.value.get(entry.nodeId) ?? entry.nodeId);
}

const capabilityChips = computed(() => {
    const c = props.report?.capabilities;
    if (c == null) {
        return [];
    }
    const chips: string[] = [];
    if (c.maxAssignees != null) chips.push(c.maxAssignees == 1 ? "single assignee" : `${c.maxAssignees} assignees`);
    if (c.labelNameMaxLength != null) chips.push(`labels ≤ ${c.labelNameMaxLength} chars`);
    if (c.exclusiveLabelScopes && c.exclusiveLabelScopes != "NONE")
        chips.push(`scoped labels (${c.exclusiveLabelScopes})`);
    if (Array.isArray(c.linkKinds))
        chips.push(c.linkKinds.length > 0 ? `links: ${c.linkKinds.join(", ")}` : "no links");
    if (c.crossProjectLinks) chips.push("cross-project links");
    for (const field of c.nativeFields ?? []) {
        chips.push(`field ${field.name}${field.writable === false ? " (read-only)" : ""}`);
    }
    if (c.structuredCarrier) chips.push(`section: ${c.structuredCarrier}`);
    return chips;
});

async function refresh() {
    requesting.value = true;
    try {
        await requestSyncAction(props.imsProjectId, "REFRESH");
        refreshRequested.value = true;
    } catch (error) {
        console.error(error);
        pushErrorMessage(`Error requesting a refresh: ${syncErrorMessage(error)}`);
    } finally {
        requesting.value = false;
    }
}
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.preview-grid {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 24px;
    row-gap: 12px;
    align-items: start;
    max-width: 900px;

    @include layout.facts;
}

.card-table {
    @include layout.card-table;
}
</style>
