<template>
    <v-expansion-panel>
        <v-expansion-panel-title>
            <div class="min-width-0">
                <div>{{ label }}</div>
                <div class="text-body-2 text-medium-emphasis mt-1">
                    <DescribedText :parts="describeFilter(model, names)" />
                </div>
            </div>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
            <div v-if="!isSimple">
                <p class="mb-2">This condition is composed of others, it can only be changed in the JSON document.</p>
                <DefaultButton variant="text" @click="model = {}">Replace it by a simple one</DefaultButton>
            </div>
            <template v-else>
                <p class="text-body-2 text-medium-emphasis mb-3">Everything that is left empty matches anything.</p>
                <v-select
                    v-if="kind == 'partner'"
                    :model-value="value.kind"
                    :items="[
                        { value: 'component', title: 'Component' },
                        { value: 'interface', title: 'Interface' }
                    ]"
                    label="Kind"
                    clearable
                    persistent-clear
                    @update:model-value="set('kind', $event)"
                />
                <v-text-field
                    v-if="kind != 'issue' && kind != 'relation'"
                    :model-value="value.name"
                    label="Name"
                    hint="* stands for any text"
                    clearable
                    persistent-clear
                    @update:model-value="set('name', $event)"
                />
                <TemplateAutocomplete
                    :key="templateType"
                    :model-value="value.template ?? NO_IDS"
                    :type="templateType"
                    :initial-items="initialTemplates"
                    multiple
                    @update:model-value="setTemplates"
                />
                <template v-if="kind == 'issue'">
                    <IdSelect
                        :model-value="value.type ?? NO_IDS"
                        :items="types"
                        :names="names"
                        label="Type"
                        multiple
                        @update:model-value="set('type', $event)"
                    />
                    <IdSelect
                        :model-value="value.state ?? NO_IDS"
                        :items="states"
                        :names="names"
                        label="State"
                        multiple
                        @update:model-value="set('state', $event)"
                    />
                    <v-combobox
                        :model-value="value.characteristics ?? NO_IDS"
                        :items="characteristics"
                        label="Characteristics"
                        hint="Chosen by the user when an issue is propagated, or given by other rules. Any of them is enough."
                        multiple
                        chips
                        closable-chips
                        class="mb-2"
                        @update:model-value="set('characteristics', $event)"
                    />
                </template>
                <FieldConditionsInput
                    :model-value="value.templatedFields"
                    @update:model-value="set('templatedFields', $event)"
                />
            </template>
        </v-expansion-panel-text>
    </v-expansion-panel>
</template>
<script setup lang="ts">
import TemplateAutocomplete from "@/components/input/TemplateAutocomplete.vue";
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import { type IssueFilter, type MetaFilter, type PartnerFilter, combinationOf } from "@/util/propagation/config";
import { type Names, describeFilter } from "@/util/propagation/describe";
import type { SearchableTemplateType } from "@/util/templateSearch";
import { type PropType, computed } from "vue";
import DescribedText from "./DescribedText.vue";
import FieldConditionsInput from "./FieldConditionsInput.vue";
import IdSelect, { type SelectableItem } from "./IdSelect.vue";

type AnyFilter = PartnerFilter & IssueFilter;

/** Always the same one, as the autocomplete takes another array for a change. Frozen, so Vue does not wrap it. */
const NO_IDS = Object.freeze([]) as unknown as string[];

const props = defineProps({
    label: {
        type: String,
        required: true
    },
    /** What the filter is for, `partner` is a component or an interface */
    kind: {
        type: String as PropType<"issue" | "relation" | "component" | "interface" | "partner">,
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
    /** Characteristics that are used somewhere else */
    characteristics: {
        type: Array as PropType<string[]>,
        required: true
    }
});

const model = defineModel({
    type: Object as PropType<MetaFilter<AnyFilter>>,
    required: true
});

const emit = defineEmits<{
    /** Templates were chosen whose names are not in `names` */
    (event: "needs-names", ids: string[]): void;
}>();

const value = computed(() => model.value as AnyFilter);
const isSimple = computed(() => combinationOf(model.value) == undefined && value.value.component == undefined);

const templateType = computed<SearchableTemplateType>(() => {
    switch (props.kind) {
        case "interface":
            return "interfaceSpecification";
        case "partner":
            return value.value.kind == undefined
                ? "relationPartner"
                : value.value.kind == "interface"
                  ? "interfaceSpecification"
                  : "component";
        default:
            return props.kind;
    }
});
const initialTemplates = computed(() =>
    (value.value.template ?? []).map((id) => ({ id, name: props.names.get(id) ?? `Unknown (${id})` }))
);

/** Only the ones of the selected templates, if there are any */
const usableIssueTemplates = computed(() => {
    const selected = value.value.template;
    const templates = props.issueTemplates.filter(({ id }) => selected == undefined || selected.includes(id));
    return templates.length > 0 ? templates : props.issueTemplates;
});
const types = computed(() => itemsOf((template) => template.issueTypes.nodes));
const states = computed(() => itemsOf((template) => template.issueStates.nodes));

function itemsOf(entries: (template: PropagationIssueTemplateFragment) => { id: string; name: string }[]) {
    const items = new Map<string, SelectableItem>();
    for (const template of usableIssueTemplates.value) {
        for (const { id, name } of entries(template)) {
            items.set(id, { id, name, description: template.name });
        }
    }
    return [...items.values()];
}

function setTemplates(ids: string[]) {
    const added = ids.filter((id) => !props.names.has(id) && !value.value.template?.includes(id));
    if (added.length > 0) {
        emit("needs-names", added);
    }
    set("template", ids);
}

/** Without a value the key is left out, null is not allowed */
function set(key: keyof AnyFilter, newValue: unknown) {
    const { [key]: _old, ...others } = value.value;
    const isEmpty = newValue == undefined || newValue === "" || (Array.isArray(newValue) && newValue.length == 0);
    model.value = isEmpty ? others : { ...others, [key]: newValue };
}
</script>
<style scoped>
.min-width-0 {
    min-width: 0;
}
</style>
