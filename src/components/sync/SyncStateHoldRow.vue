<template>
    <div class="hold-row">
        <div>
            <SyncIssueRef :issue-id="item.issueId ?? undefined" :native-number="item.nativeNumber ?? undefined" />
            <div class="d-flex align-center flex-wrap ga-1 my-1 text-body-2">
                <v-chip size="small">{{ hold.current ?? "unknown" }}</v-chip>
                <v-icon icon="mdi-arrow-right" size="small" aria-label="should become" />
                <v-chip size="small" color="warning">{{ hold.wanted ?? stateName ?? "no status" }}</v-chip>
                <span v-if="showStateName" class="text-medium-emphasis">(state "{{ stateName }}" in Gropius)</span>
            </div>
            <div class="text-caption text-medium-emphasis">
                {{ text.cause
                }}<template v-if="item.since">, since <RelativeTimeWrapper :time="item.since" /></template>.
                {{ text.retry }}.
            </div>
            <div v-if="hold.missingFields.length > 0" class="text-caption">
                Missing values: {{ hold.missingFields.join(", ") }}. Add them to the rules for "{{ hold.wanted }}" on
                the Mapping tab.
            </div>
            <div v-else-if="statuses != undefined" class="text-caption">{{ statuses }}</div>
            <div v-if="hold.waiting.length > 0" class="text-caption">
                The tracker does not allow edits in this status. Also waiting: {{ hold.waiting.join(", ") }}
            </div>
        </div>
        <div class="d-flex flex-wrap ga-1 justify-end">
            <DefaultButton
                v-if="text.canRetry"
                size="small"
                variant="tonal"
                :disabled="disabled || !item.issueId"
                @click="emit('resolve', 'GROPIUS')"
            >
                Try again
            </DefaultButton>
            <DefaultButton
                size="small"
                variant="tonal"
                :disabled="disabled || !item.issueId"
                @click="emit('resolve', 'NATIVE')"
            >
                Take over the tracker's state
            </DefaultButton>
        </div>
    </div>
</template>
<script lang="ts" setup>
import RelativeTimeWrapper from "@/components/RelativeTimeWrapper.vue";
import SyncIssueRef from "@/components/sync/SyncIssueRef.vue";
import { stateHoldStatuses, stateHoldText } from "@/util/sync/syncDisplay";
import type { ReportHeldField, ReportStateHold } from "@/util/sync/syncReport";
import { computed, type PropType } from "vue";

/** An issue whose native state could not be set: where it is, where it should be, why, and the two ways out */
const props = defineProps({
    /** A held field with a `stateHold` */
    item: {
        type: Object as PropType<ReportHeldField>,
        required: true
    },
    /** Name of the wanted Gropius state, if known */
    stateName: {
        type: String,
        required: false
    },
    /** Native statuses that count as closed, if the tracker reports them */
    closedValues: {
        type: Array as PropType<string[] | null>,
        required: false
    },
    disabled: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{
    /** The side of the RESOLVE action: GROPIUS = try again, NATIVE = take over the tracker's state */
    (event: "resolve", side: "GROPIUS" | "NATIVE"): void;
}>();

const hold = computed<ReportStateHold>(() => props.item.stateHold!);
const text = computed(() => stateHoldText(hold.value, props.stateName));
const statuses = computed(() => stateHoldStatuses(hold.value, props.closedValues));
const showStateName = computed(
    () =>
        props.stateName != undefined &&
        hold.value.wanted != null &&
        props.stateName.toLowerCase() != hold.value.wanted.toLowerCase()
);
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.hold-row {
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
