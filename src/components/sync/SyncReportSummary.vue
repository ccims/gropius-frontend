<template>
    <div class="status-grid">
        <template v-if="report == null">
            <div class="text-medium-emphasis">Report</div>
            <div class="text-medium-emphasis">
                No report yet. The sync writes one every cycle while the project has a sync mapping, is in dry run or
                has a held state; otherwise only after "Refresh report" on the Preview tab.
                <template v-if="policyMode == 'DRY_RUN' || policyMode == 'PAUSED'">
                    Until there is one, the {{ policyMode == "DRY_RUN" ? "dry run" : "pause" }} set in the sync policy
                    may not be in effect.
                </template>
            </div>
        </template>
        <template v-else-if="report.schema != SUPPORTED_REPORT_SCHEMA">
            <div class="text-medium-emphasis">Report</div>
            <div class="text-medium-emphasis">
                The report has format {{ report.schema }}, which this frontend does not know.
            </div>
        </template>
        <template v-else>
            <div class="text-medium-emphasis">Mode</div>
            <div class="d-flex align-center flex-wrap ga-2">
                <v-chip v-if="report.summary.mode" size="small" :color="modeInfo!.color" :prepend-icon="modeInfo!.icon">
                    {{ modeInfo!.label }}
                    <v-tooltip activator="parent" location="bottom" max-width="300">
                        {{ modeInfo!.description }}
                    </v-tooltip>
                </v-chip>
                <span class="text-caption text-medium-emphasis">
                    report
                    <RelativeTimeWrapper v-if="report.generatedAt" :time="report.generatedAt" />
                    <template v-if="report.cycle != null">, cycle {{ report.cycle }}</template>
                </span>
                <span
                    v-if="policyMode && report.summary.mode && policyMode != report.summary.mode"
                    class="text-caption text-warning"
                >
                    The policy says {{ policyMode }}; it applies from the next cycle.
                </span>
            </div>
            <template v-if="report.summary.cohortSupported === false">
                <div class="text-medium-emphasis">Cohort support</div>
                <v-alert type="warning" variant="tonal" density="compact">
                    The backend's sync API does not support cohort sync: a mapping blocks this IMS project
                    (MAPPING_INVALID); without one it is synced as before.
                </v-alert>
            </template>
            <template v-if="report.summary.mappingPresent">
                <div class="text-medium-emphasis">Mapping</div>
                <div>
                    <v-chip
                        size="small"
                        :color="report.summary.mappingValid ? 'success' : 'error'"
                        :prepend-icon="report.summary.mappingValid ? 'mdi-check-circle' : 'mdi-alert-circle'"
                    >
                        {{ report.summary.mappingValid ? "Valid" : "Invalid: the IMS project is not synced" }}
                    </v-chip>
                    <span v-if="counts.mappingWarnings" class="text-caption text-medium-emphasis ml-2">
                        {{ counts.mappingWarnings }} {{ counts.mappingWarnings == 1 ? "warning" : "warnings" }}
                    </span>
                </div>
            </template>
            <template v-if="report.summary.budget">
                <div class="text-medium-emphasis">Write budget</div>
                <div class="d-flex align-center ga-3">
                    <v-progress-linear
                        :model-value="budgetPercent"
                        :color="report.summary.budget.deferred > 0 ? 'warning' : 'primary'"
                        height="8"
                        rounded
                        class="budget-bar"
                    />
                    <span class="text-body-2">
                        {{ report.summary.budget.used }} of {{ report.summary.budget.maxWritesPerCycle }} writes
                        <template v-if="report.summary.budget.deferred > 0">
                            , {{ report.summary.budget.deferred }} deferred to the next cycle
                        </template>
                    </span>
                </div>
            </template>
            <div class="text-medium-emphasis">Held</div>
            <div class="d-flex flex-wrap ga-1">
                <template v-for="entry in heldEntries" :key="entry.key">
                    <v-chip v-if="entry.count > 0" size="small" color="warning">
                        {{ entry.count }} {{ entry.count == 1 ? entry.one : entry.many }}
                        <template v-if="entry.key == 'heldFields' && heldStates > 0">
                            ({{ heldStates }} {{ heldStates == 1 ? "state" : "states" }} not set in the IMS)
                        </template>
                    </v-chip>
                </template>
                <span v-if="totalHeld == 0" class="text-medium-emphasis">Nothing</span>
                <slot name="held-append" />
            </div>
            <template v-if="counts.linkedIssues != undefined">
                <div class="text-medium-emphasis">Linked issues</div>
                <div>
                    {{ counts.linkedIssues }}
                    <span v-if="counts.outOfScope" class="text-caption text-medium-emphasis">
                        ({{ counts.outOfScope }} out of scope)
                    </span>
                </div>
            </template>
            <template v-if="counts.pendingActions">
                <div class="text-medium-emphasis">Pending actions</div>
                <div>{{ counts.pendingActions }}</div>
            </template>
        </template>
    </div>
</template>
<script lang="ts" setup>
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import { syncModeInfo } from "@/util/sync/syncDisplay";
import { heldCount, SUPPORTED_REPORT_SCHEMA, type SyncReport } from "@/util/sync/syncReport";
import { computed, type PropType } from "vue";

const props = defineProps({
    /** null = no report yet */
    report: {
        type: Object as PropType<SyncReport | null>,
        default: null
    },
    /** The mode of the saved sync policy, if known */
    policyMode: {
        type: String,
        required: false
    }
});

const modeInfo = computed(() => (props.report?.summary.mode ? syncModeInfo(props.report.summary.mode) : undefined));
const counts = computed(() => props.report?.summary.counts ?? {});
const totalHeld = computed(() => (props.report == null ? 0 : heldCount(props.report)));

/** States that wait for the tracker; unknown (0) without the lists or when they are shortened */
const heldStates = computed(() => {
    const held = props.report?.held;
    return held == null || held.truncated ? 0 : held.fields.filter((item) => item.stateHold != null).length;
});

const heldEntries = computed(() => [
    { key: "heldFields", one: "held field", many: "held fields", count: counts.value.heldFields ?? 0 },
    { key: "heldIssues", one: "held issue", many: "held issues", count: counts.value.heldIssues ?? 0 },
    { key: "copies", one: "copy", many: "copies", count: counts.value.copies ?? 0 },
    {
        key: "unresolvedIntents",
        one: "unresolved create",
        many: "unresolved creates",
        count: counts.value.unresolvedIntents ?? 0
    },
    { key: "changedLabels", one: "changed label", many: "changed labels", count: counts.value.changedLabels ?? 0 }
]);

const budgetPercent = computed(() => {
    const budget = props.report?.summary.budget;
    if (budget == null || budget.maxWritesPerCycle <= 0) {
        return 0;
    }
    return Math.min(100, (budget.used / budget.maxWritesPerCycle) * 100);
});
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.status-grid {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 24px;
    row-gap: 12px;
    align-items: center;
    max-width: 800px;

    @include layout.facts;
}

.budget-bar {
    max-width: 200px;
}
</style>
