<template>
    <div>
        <div class="text-body-2 text-medium-emphasis mb-3">
            Normally the sync only takes a direct transition to the wanted status and holds the state if there is none.
            Here you can allow steps in between and give values for fields a transition asks for. Every step is a real
            transition: it can notify people and trigger automation in Jira.
        </div>
        <div v-if="targets.length == 0" class="text-body-2 text-medium-emphasis">
            Map states to native statuses first.
        </div>
        <v-expansion-panels v-else multiple variant="accordion">
            <v-expansion-panel v-for="target in targets" :key="target.status">
                <v-expansion-panel-title>
                    <span class="font-weight-medium">{{ target.status }}</span>
                    <span class="text-caption text-medium-emphasis ml-3">{{ target.summary }}</span>
                    <v-icon v-if="target.issues.length > 0" icon="mdi-alert" color="error" size="small" class="ml-2" />
                </v-expansion-panel-title>
                <v-expansion-panel-text>
                    <div v-if="!target.mapped" class="text-caption text-warning mb-2">
                        No state is mapped to this status, so the rule is not used.
                    </div>
                    <div v-for="(message, index) in target.issues" :key="index" class="text-caption text-error">
                        {{ message }}
                    </div>

                    <div class="text-subtitle-2 mb-1">Allowed steps on the way to "{{ target.status }}"</div>
                    <div v-if="target.rule.via.length == 0" class="text-body-2 text-medium-emphasis mb-2">
                        None: direct transition only.
                    </div>
                    <div v-for="(step, index) in target.rule.via" :key="`${index}-${step}`" class="step-row">
                        <span class="text-body-2">{{ index + 1 }}. {{ step }}</span>
                        <div v-if="!readonly" class="d-flex">
                            <IconButton
                                density="compact"
                                size="small"
                                :disabled="index == 0"
                                @click="moveStep(target, index)"
                            >
                                <v-icon icon="mdi-arrow-up" size="small" />
                                <v-tooltip activator="parent" location="bottom">Earlier</v-tooltip>
                            </IconButton>
                            <IconButton density="compact" size="small" @click="removeStep(target, index)">
                                <v-icon icon="mdi-close" size="small" />
                                <v-tooltip activator="parent" location="bottom">Remove step</v-tooltip>
                            </IconButton>
                        </div>
                    </div>
                    <template v-if="!readonly">
                        <v-autocomplete
                            v-if="nativeValues != undefined"
                            :key="`add-${target.rule.via.length}`"
                            :model-value="null"
                            :items="stepItems(target)"
                            label="Add a step"
                            density="compact"
                            hide-details
                            class="add-field mt-2"
                            @update:model-value="addStep(target, $event)"
                        />
                        <v-text-field
                            v-else
                            v-model="newSteps[target.status]"
                            :label="xs ? 'Add a step' : 'Add a step (status name, press enter)'"
                            :hint="xs ? 'Status name, press enter' : undefined"
                            density="compact"
                            :persistent-hint="xs"
                            :hide-details="!xs"
                            class="add-field mt-2"
                            @keydown.enter.prevent="addStep(target, newSteps[target.status])"
                        />
                    </template>

                    <div class="text-subtitle-2 mt-4 mb-1">Values for transition fields</div>
                    <div class="text-body-2 text-medium-emphasis mb-2">
                        For fields the transition requires, usually <code>resolution</code>. The sync never makes up a
                        value: without one here the state is held.
                    </div>
                    <div v-for="field in target.fields" :key="field.name" class="field-row">
                        <v-text-field
                            :model-value="field.text"
                            :label="field.name"
                            density="compact"
                            hide-details
                            :readonly="readonly || !field.isText"
                            :hint="field.isText ? undefined : 'Edit as JSON'"
                            @update:model-value="
                                emit('set', [target.status, 'fields', field.name], String($event ?? ''))
                            "
                        />
                        <IconButton
                            v-if="!readonly"
                            density="compact"
                            size="small"
                            @click="emit('unset', [target.status, 'fields', field.name])"
                        >
                            <v-icon icon="mdi-close" size="small" />
                            <v-tooltip activator="parent" location="bottom">Remove field</v-tooltip>
                        </IconButton>
                    </div>
                    <div
                        v-if="!readonly"
                        class="d-flex flex-column flex-sm-row align-stretch align-sm-center ga-3 ga-sm-2 mt-3 mt-sm-2 add-field"
                    >
                        <v-text-field
                            v-model="newFields[target.status]"
                            label="Field"
                            placeholder="resolution"
                            persistent-placeholder
                            density="compact"
                            hide-details
                        />
                        <v-text-field
                            v-model="newFieldValues[target.status]"
                            label="Value"
                            density="compact"
                            hide-details
                            @keydown.enter.prevent="addField(target)"
                        />
                        <DefaultButton
                            variant="tonal"
                            size="small"
                            :disabled="!newFieldValues[target.status]?.trim()"
                            @click="addField(target)"
                        >
                            Add
                        </DefaultButton>
                    </div>
                </v-expansion-panel-text>
            </v-expansion-panel>
        </v-expansion-panels>
    </div>
</template>
<script lang="ts" setup>
import type { MappingIssue, TransitionRule } from "@/util/sync/syncMapping";
import { computed, ref, type PropType } from "vue";
import { useDisplay } from "vuetify";

/** `vocabulary.state.transitions`: per target status the allowed intermediate steps and transition field values */
const props = defineProps({
    rules: {
        type: Object as PropType<Record<string, TransitionRule>>,
        required: true
    },
    /** Native statuses that states are mapped to */
    statuses: {
        type: Array as PropType<string[]>,
        required: true
    },
    /** All native statuses; unknown: free text */
    nativeValues: {
        type: Array as PropType<string[] | null>,
        required: false
    },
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
    /** Sets a value below `/vocabulary/state/transitions` */
    (event: "set", path: string[], value: unknown): void;
    /** Removes a value below `/vocabulary/state/transitions` */
    (event: "unset", path: string[]): void;
}>();

const { xs } = useDisplay();

const newSteps = ref<Record<string, string>>({});
const newFields = ref<Record<string, string>>({});
const newFieldValues = ref<Record<string, string>>({});

interface Target {
    status: string;
    mapped: boolean;
    rule: TransitionRule;
    summary: string;
    fields: { name: string; text: string; isText: boolean }[];
    issues: string[];
}

const targets = computed<Target[]>(() => {
    const mapped = new Set(props.statuses);
    return [...new Set([...props.statuses, ...Object.keys(props.rules)])].map((status) => {
        const rule = props.rules[status] ?? { via: [], fields: {} };
        const path = `/vocabulary/state/transitions/${status.replace(/~/g, "~0").replace(/\//g, "~1")}`;
        const fields = Object.entries(rule.fields).map(([name, value]) => ({
            name,
            isText: typeof value === "string",
            text: typeof value === "string" ? value : JSON.stringify(value)
        }));
        const summary = [
            rule.via.length > 0 ? `via ${rule.via.join(", ")}` : "direct only",
            ...fields.map((field) => `${field.name}: ${field.text}`)
        ].join(" · ");
        return {
            status,
            mapped: mapped.has(status),
            rule,
            summary,
            fields,
            issues: props.issues
                .filter((issue) => issue.path == path || issue.path.startsWith(`${path}/`))
                .map((issue) => issue.message)
        };
    });
});

function stepItems(target: Target): string[] {
    return (props.nativeValues ?? []).filter((value) => value != target.status && !target.rule.via.includes(value));
}

function setSteps(target: Target, via: string[]) {
    if (via.length == 0) {
        emit("unset", [target.status, "via"]);
    } else {
        emit("set", [target.status, "via"], via);
    }
}

function addStep(target: Target, value: string | null | undefined) {
    const step = (value ?? "").trim();
    if (step.length > 0 && !target.rule.via.includes(step)) {
        setSteps(target, [...target.rule.via, step]);
    }
    newSteps.value[target.status] = "";
}

function removeStep(target: Target, index: number) {
    setSteps(
        target,
        target.rule.via.filter((_, i) => i != index)
    );
}

/** Moves a step one place up */
function moveStep(target: Target, index: number) {
    const via = [...target.rule.via];
    [via[index - 1], via[index]] = [via[index], via[index - 1]];
    setSteps(target, via);
}

function addField(target: Target) {
    const name = (newFields.value[target.status] ?? "").trim() || "resolution";
    const value = (newFieldValues.value[target.status] ?? "").trim();
    if (value.length == 0) {
        return;
    }
    emit("set", [target.status, "fields", name], value);
    newFields.value[target.status] = "";
    newFieldValues.value[target.status] = "";
}
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.step-row,
.field-row {
    display: grid;
    grid-template-columns: minmax(0, 320px) auto;
    column-gap: 12px;
    align-items: center;
    justify-content: start;
    margin-bottom: 6px;
}

.add-field {
    max-width: 480px;
}
</style>
