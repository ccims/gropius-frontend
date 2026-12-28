<template>
    <SettingsDialog
        v-model="model"
        title="Rule"
        :saving="saving"
        :has-changes="hasChanges"
        @save="$emit('save', value!)"
    >
        <template v-if="value != undefined">
            <v-text-field
                v-model="value.name"
                label="Name"
                :rules="[
                    (name: string) => !!name?.trim() || 'Name is a required field',
                    (name: string) => checkLength(name)
                ]"
            />
            <v-select v-model="value.direction" :items="directions" label="Direction" />
            <template v-if="'schema' in value">
                <v-select
                    v-model="value.schema"
                    :items="schemas"
                    item-value="key"
                    item-title="name"
                    label="Proposed issue"
                    :rules="[(key: string) => schemas.some((schema) => schema.key == key) || 'Choose a proposed issue']"
                />
            </template>
            <v-text-field
                v-else-if="value.kind == 'interface-interface'"
                :model-value="value.filterDependencyName"
                label="Name of the dependency"
                hint="Empty for any, * stands for any text"
                :rules="[(name: string) => checkLength(name)]"
                clearable
                persistent-clear
                @update:model-value="setDependencyName"
            />
            <v-expansion-panels variant="accordion" class="mt-2" bg-color="surface-container" elevation="0">
                <FilterInput
                    v-for="filter in filters"
                    :key="filter.key"
                    :model-value="(value as any)[filter.key]"
                    :label="filter.label"
                    :kind="filter.kind"
                    :names="names"
                    :issue-templates="issueTemplates"
                    :characteristics="characteristics"
                    @update:model-value="(value as any)[filter.key] = $event"
                    @needs-names="$emit('needs-names', $event)"
                />
            </v-expansion-panels>
        </template>
    </SettingsDialog>
</template>
<script setup lang="ts">
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import type { InterComponentRule, IntraComponentRule } from "@/util/propagation/config";
import {
    COMPONENT_INTERFACE_DIRECTIONS,
    INTERFACE_INTERFACE_DIRECTIONS,
    INTER_DIRECTIONS,
    type Names
} from "@/util/propagation/describe";
import { checkLength } from "@/util/propagation/settings";
import { cloneJson } from "@/util/sync/syncMapping";
import { useUnsavedChanges } from "@/util/useUnsavedChanges";
import { type PropType, computed, ref, watch } from "vue";
import FilterInput from "./FilterInput.vue";
import SettingsDialog from "./SettingsDialog.vue";

const props = defineProps({
    rule: {
        type: Object as PropType<InterComponentRule | IntraComponentRule>,
        required: false
    },
    /** What rules between components can propose */
    schemas: {
        type: Array as PropType<{ key: string; name: string }[]>,
        required: true
    },
    names: {
        type: Object as PropType<Names>,
        required: true
    },
    issueTemplates: {
        type: Array as PropType<PropagationIssueTemplateFragment[]>,
        required: true
    },
    characteristics: {
        type: Array as PropType<string[]>,
        required: true
    },
    saving: {
        type: Boolean,
        required: true
    }
});

const model = defineModel({
    type: Boolean,
    required: true
});

defineEmits<{
    (event: "save", rule: InterComponentRule | IntraComponentRule): void;
    /** Templates were chosen whose names are not in `names` */
    (event: "needs-names", ids: string[]): void;
}>();

const value = ref<InterComponentRule | IntraComponentRule>();

watch(model, (open) => {
    if (open) {
        value.value = cloneJson(props.rule);
    }
});
const hasChanges = useUnsavedChanges(model, () => value.value);

const kind = computed(() => (value.value != undefined && "kind" in value.value ? value.value.kind : "inter"));

const directions = computed(() => {
    const texts = {
        inter: INTER_DIRECTIONS,
        "component-interface": COMPONENT_INTERFACE_DIRECTIONS,
        "interface-interface": INTERFACE_INTERFACE_DIRECTIONS
    }[kind.value];
    return Object.entries(texts).map(([value, title]) => ({ value, title }));
});

const filters = computed(() => {
    const issue = { key: "filterIssue", label: "Issue", kind: "issue" } as const;
    const component = { key: "filterComponent", label: "Component", kind: "component" } as const;
    switch (kind.value) {
        case "component-interface":
            return [issue, component, { key: "filterInterface", label: "Interface", kind: "interface" } as const];
        case "interface-interface":
            return [
                issue,
                component,
                { key: "filterIncoming", label: "Incoming interface", kind: "interface" } as const,
                { key: "filterOutgoing", label: "Outgoing interface", kind: "interface" } as const
            ];
        default:
            return [
                issue,
                { key: "filterRelation", label: "Relation", kind: "relation" } as const,
                { key: "filterRelationStart", label: "Start of the relation", kind: "partner" } as const,
                { key: "filterRelationEnd", label: "End of the relation", kind: "partner" } as const
            ];
    }
});

function setDependencyName(name: string | null) {
    const rule = value.value;
    if (rule != undefined && "kind" in rule && rule.kind == "interface-interface") {
        if (name) {
            rule.filterDependencyName = name;
        } else {
            delete rule.filterDependencyName;
        }
    }
}
</script>
