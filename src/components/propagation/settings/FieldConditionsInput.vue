<template>
    <div>
        <div v-for="(row, index) in rows" :key="index" class="field-row d-flex flex-wrap align-start ga-2">
            <FieldNameInput v-model="row.name" :rows="rows" class="field" />
            <v-select v-model="row.op" label="Condition" :items="operators" hide-details class="field" />
            <v-text-field
                v-if="row.op != 'exists'"
                v-model="row.value"
                label="Value"
                hide-details="auto"
                class="field"
                :hint="VALUE_HINTS[row.op]"
                persistent-hint
                :rules="[(value: string) => checkValue(value), (value: string) => checkOperand(row.op, value)]"
            />
            <IconButton class="mt-1 flex-0-0" aria-label="Remove the condition" @click="rows.splice(index, 1)">
                <v-icon icon="mdi-close" />
            </IconButton>
        </div>
        <DefaultButton variant="text" prepend-icon="mdi-plus" @click="rows.push({ name: '', op: 'equals', value: '' })">
            Condition on a field
        </DefaultButton>
    </div>
</template>
<script setup lang="ts">
import type { FieldCondition, FieldOperator, JsonValue } from "@/util/propagation/config";
import { formatValue, parseValue } from "@/util/propagation/describe";
import { checkValue } from "@/util/propagation/settings";
import { type PropType, ref, watch } from "vue";
import FieldNameInput from "./FieldNameInput.vue";

const model = defineModel({
    type: Object as PropType<Record<string, FieldCondition>>,
    required: false
});

interface Row {
    name: string;
    op: FieldOperator;
    value: string;
}

const operators: { value: FieldOperator; title: string }[] = [
    { value: "equals", title: "is" },
    { value: "notEquals", title: "is not" },
    { value: "in", title: "is one of" },
    { value: "less", title: "is less than" },
    { value: "greater", title: "is greater than" },
    { value: "exists", title: "is set" }
];

const VALUE_HINTS: Record<FieldOperator, string> = {
    equals: 'A text, a number, true, false, or JSON. "5" in quotes is a text.',
    notEquals: 'A text, a number, true, false, or JSON. "5" in quotes is a text.',
    in: 'Separated by commas, or a JSON list. "5" in quotes is a text.',
    less: 'A number or a text. "5" in quotes is a text.',
    greater: 'A number or a text. "5" in quotes is a text.',
    exists: ""
};

const rows = ref<Row[]>(
    Object.entries(model.value ?? {}).map(([name, condition]) => ({
        name,
        op: condition.op,
        value: condition.op == "exists" ? "" : formatValue(condition.value)
    }))
);

function listOf(text: string): JsonValue[] {
    const value = parseValue(text);
    return Array.isArray(value) ? value : text.split(",").map((entry) => parseValue(entry.trim()));
}

function checkOperand(op: FieldOperator, text: string): true | string {
    if (op == "less" || op == "greater") {
        const value = parseValue(text ?? "");
        return typeof value == "number" || typeof value == "string" || "Has to be a number or a text";
    }
    return true;
}

watch(
    rows,
    (newRows) => {
        const conditions = newRows
            .filter(({ name }) => name != "")
            .map(({ name, op, value }) => {
                const text = value ?? "";
                const condition = op == "exists" ? { op } : { op, value: op == "in" ? listOf(text) : parseValue(text) };
                return [name, condition as FieldCondition] as const;
            });
        model.value = conditions.length > 0 ? Object.fromEntries(conditions) : undefined;
    },
    { deep: true }
);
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
