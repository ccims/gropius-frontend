<template>
    <div class="alias-table">
        <div v-if="rows.length == 0" class="text-body-2 text-medium-emphasis">{{ emptyText }}</div>
        <div v-for="row in rows" :key="row.id" class="alias-row">
            <div class="alias-name text-body-2">
                {{ row.name }}
                <v-tooltip activator="parent" location="bottom">{{ row.id }}</v-tooltip>
            </div>
            <v-text-field
                :model-value="aliases[row.id] ?? ''"
                :placeholder="row.suffix"
                :readonly="readonly"
                density="compact"
                hide-details="auto"
                :error-messages="errorsFor(row.id)"
                @update:model-value="emit('set', row.id, String($event ?? '').trim() || null)"
            />
            <div class="d-flex align-center ga-1">
                <v-chip size="small" variant="outlined" label class="label-chip">{{ row.label }}</v-chip>
                <v-tooltip v-if="row.source == 'expected-key'" location="bottom" max-width="320">
                    <template #activator="{ props: tooltipProps }">
                        <v-icon v-bind="tooltipProps" icon="mdi-information-outline" size="small" />
                    </template>
                    Expected label: the sync derives the key from the name when it first sees the entry (on a collision
                    it appends a hash) and never changes it on a rename. Set an alias to choose the label yourself.
                </v-tooltip>
                <IconButton
                    v-if="!readonly && row.orphan"
                    density="compact"
                    size="small"
                    @click="emit('set', row.id, null)"
                >
                    <v-icon icon="mdi-close" size="small" />
                    <v-tooltip activator="parent" location="bottom">Remove alias of an unknown entry</v-tooltip>
                </IconButton>
            </div>
        </div>
    </div>
</template>
<script lang="ts" setup>
import type { MappingIssue, MappingLabel } from "@/util/sync/syncMapping";
import { computed, type PropType } from "vue";

const props = defineProps({
    /** The entries an alias can be set for (scope trackables, types, priorities) */
    entries: {
        type: Array as PropType<{ id: string; name: string }[]>,
        required: true
    },
    aliases: {
        type: Object as PropType<Record<string, string>>,
        required: true
    },
    /** Preview labels of these entries ([mappingLabels] filtered by kind) */
    labels: {
        type: Array as PropType<MappingLabel[]>,
        required: true
    },
    /** Findings of this alias map (paths `<basePath>/<id>`) */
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
        default: "Nothing to name yet."
    },
    readonly: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{
    (event: "set", id: string, alias: string | null): void;
}>();

const rows = computed(() => {
    const known = new Set(props.entries.map((entry) => entry.id));
    const byId = new Map(props.labels.map((label) => [label.nodeId, label]));
    const entries = [
        ...props.entries.map((entry) => ({ ...entry, orphan: false })),
        ...Object.keys(props.aliases)
            .filter((id) => !known.has(id))
            .map((id) => ({ id, name: `${id} (unknown)`, orphan: true }))
    ];
    return entries.map((entry) => {
        const label = byId.get(entry.id);
        return {
            ...entry,
            suffix: label?.suffix ?? "",
            label: label?.label ?? "",
            source: label?.suffixSource
        };
    });
});

function errorsFor(id: string): string[] {
    const path = `${props.basePath}/${id.replace(/~/g, "~0").replace(/\//g, "~1")}`;
    return props.issues.filter((issue) => issue.path == path).map((issue) => issue.message);
}
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";
@use "@/styles/breakpoints";

.alias-row {
    display: grid;
    grid-template-columns: minmax(120px, 1fr) minmax(140px, 1fr) minmax(160px, 1.2fr);
    column-gap: 12px;
    align-items: center;
    margin-bottom: 8px;

    @include layout.row;
}

.alias-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;

    @media #{breakpoints.$mobile} {
        white-space: normal;
        overflow-wrap: anywhere;
    }
}

.label-chip {
    flex: 0 1 auto;
    font-family: monospace;
}
</style>
