<template>
    <SettingsDialog v-model="model" title="Proposed issue" :saving="saving" :has-changes="hasChanges" @save="save">
        <template v-if="value != undefined">
            <v-text-field
                v-model="value.name"
                label="Name"
                hint="To recognise it in the rules"
                :rules="[
                    (name: string) => !!name?.trim() || 'Name is a required field',
                    (name: string) => checkLength(name)
                ]"
            />
            <v-select v-model="titleMode" :items="titleModes" label="Title" />
            <v-text-field
                v-if="titleMode == 'fixed'"
                v-model="fixedTitle"
                label="Text of the title"
                :rules="[
                    (title: string) => !!title?.trim() || 'Text of the title is a required field',
                    (title: string) => checkLength(title, MAX_TITLE_LENGTH)
                ]"
            />
            <v-checkbox
                :model-value="value.template === true"
                label="Same template as the original issue"
                hide-details
                @update:model-value="value.template = $event ? true : ''"
            />
            <IssueTemplateAutocomplete
                v-if="value.template !== true"
                :model-value="value.template || undefined"
                :initial-items="
                    value.template != '' ? [{ id: value.template, name: names.get(value.template) ?? 'Unknown' }] : []
                "
                :rules="[(template: string) => !!template || 'Template is a required field']"
                class="mt-2"
                @update:model-value="value.template = ($event as string | undefined) ?? ''"
            />
            <template v-for="entry in entries" :key="entry.key">
                <v-checkbox
                    :model-value="value[entry.key] === true"
                    :label="`Same ${entry.label.toLowerCase()} as the original issue`"
                    hide-details
                    @update:model-value="value[entry.key] = $event ? true : ''"
                />
                <IdSelect
                    v-if="value[entry.key] !== true"
                    :model-value="value[entry.key] === true ? null : (value[entry.key] as string) || null"
                    :items="entry.items"
                    :names="names"
                    :label="entry.label"
                    :rules="[(id: string) => !!id || `${entry.label} is a required field`]"
                    class="mt-2"
                    @update:model-value="value[entry.key] = ($event as string | null) ?? ''"
                />
            </template>
            <v-checkbox v-model="sameFields" label="Same values for the templated fields" hide-details />
            <div v-if="!sameFields" class="mt-2">
                <div v-for="(row, index) in fields" :key="index" class="field-row d-flex flex-wrap align-start ga-2">
                    <FieldNameInput v-model="row.name" :rows="fields" class="field" />
                    <v-checkbox v-model="row.same" label="as in the original" hide-details class="field" />
                    <v-text-field
                        v-if="!row.same"
                        v-model="row.value"
                        label="Value"
                        hide-details="auto"
                        hint='A text, a number, true, false, or JSON. "5" in quotes is a text.'
                        persistent-hint
                        :rules="[(text: string) => checkValue(text)]"
                        class="field"
                    />
                    <IconButton class="mt-1 flex-0-0" aria-label="Remove the field" @click="fields.splice(index, 1)">
                        <v-icon icon="mdi-close" />
                    </IconButton>
                </div>
                <DefaultButton
                    variant="text"
                    prepend-icon="mdi-plus"
                    :disabled="fields.length >= MAX_FIELDS"
                    @click="fields.push({ name: '', same: true, value: '' })"
                >
                    Field
                </DefaultButton>
            </div>
            <v-select v-model="relationMode" :items="relationModes" label="Relation" class="mt-4" />
            <IdSelect
                v-if="value.relationToSource != undefined"
                v-model="value.relationToSource.type"
                :items="relationTypes"
                :names="names"
                label="Type of the relation"
                hint="Optional. Has to be one of the template of the issue where the relation starts."
                clearable
                persistent-clear
                @click:clear="value.relationToSource.type = null"
            />
            <v-combobox
                v-model="value.characteristics"
                :items="characteristics"
                :rules="[(entries: string[]) => checkCharacteristics(entries)]"
                label="Characteristics"
                hint="Given to the proposed issue, other rules can ask for them"
                multiple
                chips
                closable-chips
            />
        </template>
    </SettingsDialog>
</template>
<script setup lang="ts">
import IssueTemplateAutocomplete from "@/components/input/IssueTemplateAutocomplete.vue";
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import type { IssueSchema } from "@/util/propagation/config";
import { type Names, formatValue, parseValue } from "@/util/propagation/describe";
import { checkCharacteristics, checkLength, checkValue } from "@/util/propagation/settings";
import { MAX_FIELDS, MAX_TITLE_LENGTH } from "@/util/propagation/validate";
import { cloneJson } from "@/util/sync/syncMapping";
import { useUnsavedChanges } from "@/util/useUnsavedChanges";
import { type PropType, computed, ref, watch } from "vue";
import FieldNameInput from "./FieldNameInput.vue";
import IdSelect from "./IdSelect.vue";
import { itemsOf } from "./selectableItems";
import SettingsDialog from "./SettingsDialog.vue";

const props = defineProps({
    schema: {
        type: Object as PropType<IssueSchema>,
        required: false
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

const emit = defineEmits<{
    (event: "save", schema: IssueSchema): void;
    /** Another template was chosen, its types and states are needed */
    (event: "needs-template", id: string): void;
}>();

const value = ref<IssueSchema>();
const titleMode = ref<"same" | "fixed" | "entered">("same");
const fixedTitle = ref("");
const sameFields = ref(true);
const fields = ref<{ name: string; same: boolean; value: string }[]>([]);

const titleModes = [
    { value: "same", title: "Same as the original issue" },
    { value: "fixed", title: "A fixed text" },
    { value: "entered", title: "Entered by the user" }
];
const relationModes = [
    { value: "none", title: "No relation" },
    { value: "outgoing", title: "From the new issue to the original one" },
    { value: "incoming", title: "From the original issue to the new one" }
];

watch(model, (open) => {
    if (!open || props.schema == undefined) {
        return;
    }
    const schema: IssueSchema = cloneJson(props.schema);
    value.value = schema;
    titleMode.value = schema.title === true ? "same" : schema.title == null ? "entered" : "fixed";
    fixedTitle.value = typeof schema.title == "string" ? schema.title : "";
    sameFields.value = schema.templatedFields === true;
    fields.value = Object.entries(schema.templatedFields === true ? {} : schema.templatedFields).map(
        ([name, field]) => ({
            name,
            same: field === true,
            value: field === true ? "" : formatValue(field.value)
        })
    );
});
const hasChanges = useUnsavedChanges(model, () => [
    value.value,
    titleMode.value,
    fixedTitle.value,
    sameFields.value,
    fields.value
]);

watch(
    () => value.value?.template,
    (template) => {
        if (typeof template == "string" && template != "") {
            emit("needs-template", template);
        }
    }
);

const relationMode = computed({
    get: () => value.value?.relationToSource?.direction ?? "none",
    set: (mode) => {
        if (mode == "none") {
            delete value.value!.relationToSource;
        } else {
            value.value!.relationToSource = {
                type: value.value!.relationToSource?.type ?? null,
                direction: mode
            };
        }
    }
});

const usableTemplates = computed(() => {
    const template = value.value?.template;
    return props.issueTemplates.filter(({ id }) => template === true || id == template);
});
const entries = computed(() => [
    {
        key: "type" as const,
        label: "Type",
        items: itemsOf(usableTemplates.value, (template) => template.issueTypes.nodes)
    },
    {
        key: "state" as const,
        label: "State",
        items: itemsOf(usableTemplates.value, (template) => template.issueStates.nodes)
    }
]);
const relationTypes = computed(() =>
    itemsOf(
        // a relation from the original issue has a type of its template, which can be any
        value.value?.relationToSource?.direction == "incoming" ? props.issueTemplates : usableTemplates.value,
        (template) => template.relationTypes.nodes
    )
);

function save() {
    const schema = value.value!;
    emit("save", {
        ...schema,
        title: titleMode.value == "same" ? true : titleMode.value == "entered" ? null : fixedTitle.value,
        templatedFields:
            sameFields.value ||
            Object.fromEntries(
                fields.value.map(({ name, same, value: text }) => [name, same || { value: parseValue(text ?? "") }])
            )
    });
}
</script>
<style scoped lang="scss">
@use "@/styles/layout";

.field-row {
    margin-bottom: 8px;
    @include layout.separated;
}

.field {
    flex: 1 1 160px;
    min-width: 0;
}
</style>
