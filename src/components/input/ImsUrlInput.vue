<template>
    <LabelAbove v-slot="{ label: fieldLabel, ariaLabel }" :label="label">
        <v-text-field
            v-model="model"
            :label="fieldLabel"
            :aria-label="ariaLabel"
            :rules="[(value: unknown) => imsUrlRule(value, nullable)]"
            :readonly="readonly"
            :clearable="nullable && !readonly"
            @blur="normalize"
        />
    </LabelAbove>
</template>
<script lang="ts" setup>
import LabelAbove from "@/components/input/LabelAbove.vue";
import { imsUrlRule, normalizeImsUrl } from "@/util/sync/imsUrl";

/** A URL field of an IMS: checked like the sync does it, trailing slashes are removed when the field is left */
const props = defineProps({
    label: {
        type: String,
        required: true
    },
    nullable: {
        type: Boolean,
        default: false
    },
    readonly: {
        type: Boolean,
        default: false
    }
});

const model = defineModel<string | null>({ required: false });

function normalize() {
    const value = normalizeImsUrl(model.value, props.nullable);
    // an untouched empty field (null) stays as it is
    if (!props.readonly && value !== (model.value ?? (props.nullable ? null : ""))) {
        model.value = value;
    }
}
</script>
