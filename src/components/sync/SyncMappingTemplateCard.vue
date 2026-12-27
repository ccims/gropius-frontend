<template>
    <v-sheet class="pa-3 mb-3" rounded="lg" color="surface-container-high">
        <div class="d-flex align-center mb-2">
            <div class="flex-1-1 d-flex align-center flex-wrap min-width-0">
                <div class="text-subtitle-1">{{ template?.name ?? templateId }}</div>
                <v-chip v-if="template == undefined" size="x-small" color="error" class="ml-2">unknown template</v-chip>
                <v-chip v-else-if="template.inUse" size="x-small" class="ml-2">in use</v-chip>
                <v-chip v-if="isDefault" size="x-small" color="primary" class="ml-2"
                    >default for incoming issues</v-chip
                >
            </div>
            <IconButton v-if="!readonly" @click="emit('remove')">
                <v-icon icon="mdi-delete-outline" />
                <v-tooltip activator="parent" location="bottom">
                    Remove the policy (issues of this template are then held)
                </v-tooltip>
            </IconButton>
        </div>
        <div class="grid-2">
            <v-select
                :model-value="policy.defaultType"
                :items="template?.types ?? []"
                item-title="name"
                item-value="id"
                label="Default type"
                hint="Type of incoming issues without a type label"
                persistent-hint
                clearable
                :readonly="readonly"
                :error-messages="messages('/defaultType')"
                @update:model-value="setOrUnset(['defaultType'], $event)"
            />
            <v-select
                :model-value="policy.initialState"
                :items="openStates"
                item-title="name"
                item-value="id"
                label="Initial state"
                hint="Open state of new incoming issues"
                persistent-hint
                clearable
                :readonly="readonly"
                :error-messages="messages('/initialState')"
                @update:model-value="setOrUnset(['initialState'], $event)"
            />
            <v-select
                :model-value="policy.closedState"
                :items="closedStates"
                item-title="name"
                item-value="id"
                label="Closed state"
                hint="State when an issue is closed natively without other state information"
                persistent-hint
                clearable
                :readonly="readonly"
                :error-messages="messages('/closedState')"
                @update:model-value="setOrUnset(['closedState'], $event)"
            />
            <v-select
                :model-value="policy.reopenState"
                :items="openStates"
                item-title="name"
                item-value="id"
                label="Reopen state"
                hint="State when an issue is reopened natively without other state information"
                persistent-hint
                clearable
                :readonly="readonly"
                :error-messages="messages('/reopenState')"
                @update:model-value="setOrUnset(['reopenState'], $event)"
            />
        </div>

        <template v-if="stateLabels">
            <div class="text-subtitle-2 mt-4">State labels</div>
            <v-switch
                :model-value="policy.autoStates"
                :readonly="readonly"
                label="One label per state unless the state is put into a bucket"
                class="mb-2"
                @update:model-value="emit('set', ['autoStates'], !!$event)"
            />
            <div class="text-body-2 text-medium-emphasis mb-2">
                A bucket groups states under one label (a board column), e.g. "In progress" and "In review" under
                <code>{{ statePrefix }}doing</code>. A bucket never mixes open and closed states; moving an issue into a
                bucket picks the bucket's default state.
            </div>
            <div v-for="row in stateRows" :key="row.state.id" class="state-row">
                <div class="text-body-2">
                    {{ row.state.name }}
                    <v-chip size="x-small" :color="row.state.open ? 'success' : 'secondary'" class="ml-1">
                        {{ row.state.open ? "open" : "closed" }}
                    </v-chip>
                </div>
                <v-text-field
                    :model-value="policy.stateBuckets[row.state.id] ?? ''"
                    :placeholder="policy.autoStates ? row.key : 'bucket (required)'"
                    density="compact"
                    hide-details="auto"
                    :readonly="readonly"
                    :error-messages="messages(`/stateBuckets/${escape(row.state.id)}`)"
                    @update:model-value="setMapEntry(['stateBuckets', row.state.id], $event)"
                />
                <v-chip v-if="row.label" size="small" variant="outlined" label class="label-chip">
                    {{ row.label }}
                </v-chip>
                <span v-else class="text-caption text-error">no label</span>
            </div>
            <div v-for="bucket in bucketsNeedingDefault" :key="bucket.name" class="state-row">
                <div class="text-body-2">Default of bucket "{{ bucket.name }}"</div>
                <v-select
                    :model-value="policy.bucketDefaults[bucket.name] ?? null"
                    :items="bucket.states"
                    item-title="name"
                    item-value="id"
                    density="compact"
                    hide-details="auto"
                    clearable
                    :readonly="readonly"
                    :error-messages="messages(`/bucketDefaults/${escape(bucket.name)}`)"
                    @update:model-value="setOrUnset(['bucketDefaults', bucket.name], $event)"
                />
                <div />
            </div>
            <div v-for="message in messages('/stateBuckets').concat(messages('/bucketDefaults'))" :key="message">
                <span class="text-caption text-error">{{ message }}</span>
            </div>
        </template>

        <div class="text-subtitle-2 mt-4">Enum fields</div>
        <div v-if="enumFields.length == 0" class="text-body-2 text-medium-emphasis">
            This template has no string enum fields.
        </div>
        <div v-for="field in enumFields" :key="field.name" class="mb-2">
            <v-checkbox
                :model-value="field.mapping != undefined"
                :label="`${field.name} (${field.values.join(', ')})`"
                :readonly="readonly"
                hide-details
                @update:model-value="toggleEnumField(field.name, field.values, !!$event)"
            />
            <div v-if="field.mapping != undefined" class="ml-8">
                <v-text-field
                    :model-value="field.mapping.labelPrefix ?? ''"
                    label="Label prefix"
                    density="compact"
                    class="mb-2"
                    :readonly="readonly"
                    :error-messages="messages(`/enumFields/${escape(field.name)}/labelPrefix`)"
                    @update:model-value="setEnumPrefix(field.name, field.mapping, String($event ?? ''))"
                />
                <div v-for="value in field.values" :key="value" class="state-row">
                    <div class="text-body-2">{{ value }}</div>
                    <v-text-field
                        :model-value="field.mapping.labels[value] ?? ''"
                        density="compact"
                        hide-details="auto"
                        :readonly="readonly"
                        :error-messages="messages(`/enumFields/${escape(field.name)}/labels/${escape(value)}`)"
                        @update:model-value="setMapEntry(['enumFields', field.name, 'labels', value], $event)"
                    />
                    <v-text-field
                        v-if="field.mapping.native != null"
                        :model-value="nativeValueText(field.mapping.native.values[value])"
                        :label="field.mapping.native.field"
                        density="compact"
                        hide-details="auto"
                        :readonly="readonly"
                        @update:model-value="setNativeValue(field.name, field.mapping.native.field, value, $event)"
                    />
                    <div v-else />
                </div>
                <div v-for="message in fieldMessages(field.name)" :key="message">
                    <span class="text-caption text-error">{{ message }}</span>
                </div>
                <v-select
                    v-if="nativeFieldItems.length > 0 || field.mapping.native != null"
                    :model-value="field.mapping.native?.field ?? null"
                    :items="nativeFieldItems"
                    label="Also as native field"
                    hint="e.g. GitLab weight (Premium); one templated field per native field"
                    persistent-hint
                    clearable
                    density="compact"
                    class="mt-2"
                    :readonly="readonly"
                    @update:model-value="setNativeField(field.name, field.values, $event)"
                />
            </div>
        </div>

        <template v-if="textFields.length > 0">
            <div class="text-subtitle-2 mt-4">Text fields</div>
            <div class="text-body-2 text-medium-emphasis mb-2">
                A text field of the template can be kept in a text field of the IMS. The text is copied as it is, and an
                empty native field clears it here. Without a native field it stays in Gropius only.
            </div>
            <div v-for="field in textFields" :key="field.name" class="state-row">
                <div class="text-body-2">
                    {{ field.name }}
                    <v-chip v-if="field.timestamp" size="x-small" class="ml-1">date and time</v-chip>
                </div>
                <v-autocomplete
                    v-if="context.capabilities != undefined"
                    :model-value="field.native"
                    :items="nativeTextItems(field.native)"
                    label="Native text field"
                    no-data-text="This IMS has no text field the sync can write"
                    density="compact"
                    hide-details="auto"
                    clearable
                    :readonly="readonly"
                    :error-messages="textMessages(field.name)"
                    @update:model-value="setTextField(field.name, $event)"
                />
                <v-text-field
                    v-else
                    :model-value="field.native ?? ''"
                    label="Native text field"
                    density="compact"
                    hide-details="auto"
                    :readonly="readonly"
                    :error-messages="textMessages(field.name)"
                    @update:model-value="setTextField(field.name, $event)"
                />
                <div v-if="field.timestamp" class="text-caption text-medium-emphasis">
                    Needs a full date and time, e.g. 2026-12-22T10:00:00Z; other text is held.
                </div>
                <div v-else />
            </div>
        </template>

        <div class="text-subtitle-2 mt-4">Native assignee</div>
        <div class="grid-2">
            <v-select
                :model-value="policy.nativeAssignee.mode"
                :items="assigneeModeItems"
                label="Mode"
                :hint="assigneeModeItems.find((item) => item.value == policy.nativeAssignee.mode)?.description"
                persistent-hint
                :readonly="readonly"
                :error-messages="messages('/nativeAssignee/mode')"
                @update:model-value="emit('set', ['nativeAssignee', 'mode'], $event)"
            />
            <v-select
                :model-value="policy.nativeAssignee.role"
                :items="roleItems"
                label="Assignment type"
                hint="Assignments of this type become native assignees"
                persistent-hint
                :readonly="readonly"
                :error-messages="messages('/nativeAssignee/role')"
                @update:model-value="emit('set', ['nativeAssignee', 'role'], $event)"
            />
        </div>
        <div v-if="Object.keys(policy.requiredFields).length > 0" class="text-body-2 text-medium-emphasis mt-2">
            Required field defaults: {{ Object.keys(policy.requiredFields).join(", ") }} (edit them as JSON).
        </div>
    </v-sheet>
</template>
<script lang="ts" setup>
import {
    enumFieldValues,
    labelName,
    slugKey,
    stateBucket,
    stateKey,
    textFieldSchema,
    type CatalogState,
    type CatalogTemplate,
    type EnumFieldMapping,
    type MappingContext,
    type MappingIssue,
    type MappingProfile,
    type TemplatePolicy
} from "@/util/sync/syncMapping";
import { computed, type PropType } from "vue";

const props = defineProps({
    templateId: {
        type: String,
        required: true
    },
    template: {
        type: Object as PropType<CatalogTemplate>,
        required: false
    },
    policy: {
        type: Object as PropType<TemplatePolicy>,
        required: true
    },
    profile: {
        type: Object as PropType<MappingProfile>,
        required: true
    },
    context: {
        type: Object as PropType<MappingContext>,
        required: true
    },
    /** Findings of the whole mapping; the card shows those under its path */
    issues: {
        type: Array as PropType<MappingIssue[]>,
        default: () => []
    },
    readonly: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{
    /** Sets a value below `/templates/policies/<templateId>` */
    (event: "set", path: string[], value: unknown): void;
    /** Removes a value below `/templates/policies/<templateId>` */
    (event: "unset", path: string[]): void;
    (event: "remove"): void;
}>();

function escape(segment: string): string {
    return segment.replace(/~/g, "~0").replace(/\//g, "~1");
}

const basePath = computed(() => `/templates/policies/${escape(props.templateId)}`);

function messages(relative: string): string[] {
    const path = basePath.value + relative;
    return props.issues.filter((issue) => issue.path == path).map((issue) => issue.message);
}

function fieldMessages(field: string): string[] {
    const prefix = `${basePath.value}/enumFields/${escape(field)}`;
    return props.issues
        .filter(
            (issue) =>
                issue.path == prefix || issue.path == `${prefix}/labels` || issue.path.startsWith(`${prefix}/native`)
        )
        .map((issue) => issue.message);
}

const isDefault = computed(() => props.profile.templates.default == props.templateId);
const openStates = computed(() => (props.template?.states ?? []).filter((state) => state.open));
const closedStates = computed(() => (props.template?.states ?? []).filter((state) => !state.open));
const stateLabels = computed(() => props.profile.vocabulary.state.carrier == "label");
const statePrefix = computed(() => props.profile.vocabulary.state.prefix ?? "");

function setOrUnset(path: string[], value: unknown) {
    if (value == null || value === "") {
        emit("unset", path);
    } else {
        emit("set", path, value);
    }
}

function setMapEntry(path: string[], value: unknown) {
    setOrUnset(path, typeof value === "string" ? value.trim() : value);
}

const stateRows = computed(() =>
    (props.template?.states ?? []).map((state) => {
        const bucket = stateBucket(props.policy, state, props.context);
        const key = stateKey(props.context, state);
        return {
            state,
            key,
            label:
                bucket == null
                    ? null
                    : labelName(
                          statePrefix.value,
                          bucket,
                          props.profile.vocabulary.state.labelStyle,
                          props.context.capabilities?.exclusiveLabelScopes
                      )
        };
    })
);

/** Buckets that need a default state: explicit buckets (named in stateBuckets) */
const bucketsNeedingDefault = computed(() => {
    const buckets = new Map<string, CatalogState[]>();
    for (const state of props.template?.states ?? []) {
        const bucket = props.policy.stateBuckets[state.id];
        if (bucket != undefined) {
            buckets.set(bucket, [...(buckets.get(bucket) ?? []), state]);
        }
    }
    return [...buckets.entries()].map(([name, states]) => ({ name, states }));
});

const enumFields = computed(() => {
    const result: { name: string; values: string[]; mapping: EnumFieldMapping | undefined }[] = [];
    for (const [name, schema] of Object.entries(props.template?.fieldSpecs ?? {})) {
        const values = enumFieldValues(schema);
        if (values != null) {
            result.push({ name, values, mapping: props.policy.enumFields[name] });
        }
    }
    // mapped fields the template does not have (shown so they can be removed)
    for (const [name, mapping] of Object.entries(props.policy.enumFields)) {
        if (!result.some((field) => field.name == name)) {
            result.push({ name, values: Object.keys(mapping.labels), mapping });
        }
    }
    return result;
});

function toggleEnumField(name: string, values: string[], enabled: boolean) {
    if (!enabled) {
        emit("unset", ["enumFields", name]);
        return;
    }
    const prefix = `${slugKey(name)}/`;
    emit("set", ["enumFields", name], {
        labelPrefix: prefix,
        labels: Object.fromEntries(values.map((value) => [value, prefix + value]))
    });
}

/** Changes the prefix and rewrites the labels that used the old prefix */
function setEnumPrefix(name: string, mapping: EnumFieldMapping, prefix: string) {
    const old = mapping.labelPrefix ?? "";
    const labels = Object.fromEntries(
        Object.entries(mapping.labels).map(([value, label]) => [value, label == old + value ? prefix + value : label])
    );
    emit("set", ["enumFields", name, "labels"], labels);
    setOrUnset(["enumFields", name, "labelPrefix"], prefix);
}

const nativeFieldItems = computed(() =>
    (props.context.capabilities?.nativeFields ?? [])
        .filter((field) => field.writable !== false && (field.type == "int" || field.type == "enum"))
        .map((field) => ({ title: `${field.name} (${field.type})`, value: field.name }))
);

function setNativeField(name: string, values: string[], field: string | null) {
    if (field == null) {
        emit("unset", ["enumFields", name, "native"]);
        return;
    }
    const descriptor = props.context.capabilities?.nativeFields?.find((entry) => entry.name == field);
    const nativeValues: Record<string, unknown> = {};
    values.forEach((value, index) => {
        nativeValues[value] =
            descriptor?.type == "int" || descriptor == undefined
                ? index + 1
                : String(descriptor.values?.[index] ?? value);
    });
    emit("set", ["enumFields", name, "native"], { field, values: nativeValues });
}

function nativeValueText(value: unknown): string {
    return value == undefined ? "" : String(value);
}

function setNativeValue(name: string, field: string, value: string, text: unknown) {
    const descriptor = props.context.capabilities?.nativeFields?.find((entry) => entry.name == field);
    const raw = String(text ?? "").trim();
    if (raw === "") {
        emit("unset", ["enumFields", name, "native", "values", value]);
        return;
    }
    const number = Number(raw);
    const isInt = descriptor?.type == "int" || field == "weight";
    emit("set", ["enumFields", name, "native", "values", value], isInt && Number.isFinite(number) ? number : raw);
}

/** The text fields of the template (and mapped ones it does not have, so they can be removed) */
const textFields = computed(() => {
    const result: { name: string; timestamp: boolean; native: string | null }[] = [];
    for (const [name, schema] of Object.entries(props.template?.fieldSpecs ?? {})) {
        const text = textFieldSchema(schema);
        if (text != null || name in props.policy.textFields) {
            const native = props.policy.textFields[name]?.native ?? null;
            result.push({ name, timestamp: text?.timestamp ?? false, native });
        }
    }
    for (const [name, mapping] of Object.entries(props.policy.textFields)) {
        if (!result.some((field) => field.name == name)) {
            result.push({ name, timestamp: false, native: mapping.native });
        }
    }
    return result;
});

function nativeTextItems(stored: string | null): string[] {
    const names = (props.context.capabilities?.nativeFields ?? [])
        .filter((field) => field.writable !== false && field.type == "string")
        .map((field) => field.name);
    return stored == null || names.includes(stored) ? names : [...names, stored];
}

function textMessages(name: string): string[] {
    const path = `/textFields/${escape(name)}`;
    return [...messages(path), ...messages(`${path}/native`)];
}

function setTextField(name: string, value: unknown) {
    const native = typeof value === "string" ? value.trim() : "";
    if (native === "") {
        emit("unset", ["textFields", name]);
    } else {
        emit("set", ["textFields", name, "native"], native);
    }
}

const assigneeModeItems = [
    {
        title: "Primary",
        value: "PRIMARY",
        description: "One assignment per issue (chosen per issue, automatically by default) is the native assignee"
    },
    {
        title: "All",
        value: "ALL",
        description: "All assignments of the type are native assignees (as without a mapping)"
    },
    { title: "Off", value: "OFF", description: "Assignments are not shown as native assignees" }
];

const roleItems = computed(() => [
    { title: "Any type", value: null },
    ...(props.template?.assignmentTypes ?? []).map((type) => ({ title: type.name, value: type.id }))
]);
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
    gap: 12px;
}

.state-row {
    display: grid;
    grid-template-columns: minmax(140px, 1fr) minmax(140px, 1fr) minmax(140px, 1fr);
    column-gap: 12px;
    align-items: center;
    margin-bottom: 6px;

    @include layout.row;
}

.min-width-0 {
    min-width: 0;
    overflow-wrap: anywhere;
}

.label-chip {
    font-family: monospace;
}
</style>
