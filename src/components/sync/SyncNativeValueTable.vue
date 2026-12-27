<template>
    <div>
        <div v-if="entries.length == 0" class="text-body-2 text-medium-emphasis">{{ emptyText }}</div>
        <div v-for="row in rows" :key="row.id" class="value-row">
            <div class="text-body-2 min-width-0">
                {{ row.name }}
                <v-chip
                    v-if="row.open != undefined"
                    size="x-small"
                    :color="row.open ? 'success' : 'secondary'"
                    class="ml-1"
                >
                    {{ row.open ? "open" : "closed" }}
                </v-chip>
                <v-tooltip activator="parent" location="bottom">{{ row.id }}</v-tooltip>
            </div>
            <v-autocomplete
                v-if="nativeValues != undefined"
                :model-value="row.value"
                :items="nativeValues"
                :label="fieldLabel"
                density="compact"
                hide-details="auto"
                clearable
                :readonly="readonly"
                :error-messages="errorsFor(row.id)"
                @update:model-value="emit('set', row.id, $event || null)"
            />
            <v-text-field
                v-else
                :model-value="row.value ?? ''"
                :label="fieldLabel"
                density="compact"
                hide-details="auto"
                :readonly="readonly"
                :error-messages="errorsFor(row.id)"
                @update:model-value="emit('set', row.id, String($event ?? '').trim() || null)"
            />
            <div class="text-caption">
                <span v-if="row.mismatch" class="text-error">
                    <v-icon icon="mdi-alert" size="small" />
                    {{ row.valueClosed ? "closed" : "open" }} in the IMS
                </span>
                <span v-else-if="row.value == undefined" class="text-medium-emphasis">
                    {{ row.open == undefined ? "Not mapped" : "Not mapped: this state is held" }}
                </span>
                <span v-else-if="row.valueClosed != undefined" class="text-medium-emphasis">
                    {{ row.valueClosed ? "closed" : "open" }} in the IMS
                </span>
            </div>
        </div>
    </div>
</template>
<script lang="ts" setup>
import type { MappingIssue } from "@/util/sync/syncMapping";
import { computed, type PropType } from "vue";

/** Gropius states, types or priorities with their native value each */
const props = defineProps({
    /** [open] only for states */
    entries: {
        type: Array as PropType<{ id: string; name: string; open?: boolean }[]>,
        required: true
    },
    /** Entry id -> native value */
    values: {
        type: Object as PropType<Record<string, string>>,
        required: true
    },
    /** The values the IMS offers; unknown: free text */
    nativeValues: {
        type: Array as PropType<string[] | null>,
        required: false
    },
    /** The native values that count as closed (states); unknown: no open / closed check */
    closedValues: {
        type: Array as PropType<string[] | null>,
        required: false
    },
    /** Name of the native field */
    fieldLabel: {
        type: String,
        default: "Native value"
    },
    /** Findings of the mapping (paths `<basePath>/<id>`) */
    issues: {
        type: Array as PropType<MappingIssue[]>,
        default: () => []
    },
    basePath: {
        type: String,
        required: true
    },
    emptyText: {
        type: String,
        default: "Nothing to map yet."
    },
    readonly: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{
    (event: "set", id: string, value: string | null): void;
}>();

const rows = computed(() =>
    props.entries.map((entry) => {
        const value: string | undefined = props.values[entry.id];
        const valueClosed =
            value == undefined || props.closedValues == undefined ? undefined : props.closedValues.includes(value);
        return {
            ...entry,
            value,
            valueClosed,
            mismatch: entry.open != undefined && valueClosed != undefined && valueClosed == entry.open
        };
    })
);

function errorsFor(id: string): string[] {
    const path = `${props.basePath}/${id.replace(/~/g, "~0").replace(/\//g, "~1")}`;
    return props.issues.filter((issue) => issue.path == path).map((issue) => issue.message);
}
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.value-row {
    display: grid;
    grid-template-columns: minmax(140px, 1fr) minmax(160px, 1.2fr) minmax(140px, 1fr);
    column-gap: 12px;
    align-items: center;
    margin-bottom: 8px;

    @include layout.row;
}

.min-width-0 {
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
