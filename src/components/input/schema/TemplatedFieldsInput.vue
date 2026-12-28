<template>
    <v-defaults-provider :defaults="{ global: { hideDetails: 'auto' } }">
        <div class="d-flex flex-column ga-5 pb-5">
            <template v-for="(field, idx) in mergedFields" :key="idx">
                <SyncPolicyInput
                    v-if="isSyncPolicySchema(field.name, field.schema.value)"
                    v-model="field.value.value"
                    :schema="field.schema.value"
                />
                <SyncMappingInput
                    v-else-if="isSyncMappingSchema(field.name, field.schema.value)"
                    v-model="field.value.value"
                    compact
                />
                <SyncUserInput
                    v-else-if="imsUserFields && isImsUserFieldSchema(field.schema.value)"
                    v-model="field.value.value"
                    :ims-id="imsId"
                    :name="field.name"
                    :label="field.name"
                />
                <ImsUrlInput
                    v-else-if="imsUserFields && isImsUrlFieldSchema(field.schema.value)"
                    v-model="field.value.value"
                    :label="field.name"
                    :nullable="field.schema.value.nullable"
                />
                <MetaForm
                    v-else
                    :name="field.name"
                    v-model="field.value.value"
                    @update:model-value="field.value.value = $event"
                    :schema="field.schema.value"
                    :root-schema="field.schema.value"
                />
            </template>
            <div v-if="mergedFields.length == 0">No templated fields available</div>
        </div>
    </v-defaults-provider>
</template>
<script setup lang="ts">
import { type PropType, computed } from "vue";
import ImsUrlInput from "@/components/input/ImsUrlInput.vue";
import MetaForm from "@/components/input/schema/MetaForm.vue";
import SyncMappingInput from "@/components/input/SyncMappingInput.vue";
import SyncPolicyInput from "@/components/input/SyncPolicyInput.vue";
import SyncUserInput from "@/components/input/SyncUserInput.vue";
import { isImsUrlFieldSchema } from "@/util/sync/imsUrl";
import { LAST_NOTIFICATION_FIELD } from "@/util/sync/syncApi";
import { isSyncMappingSchema } from "@/util/sync/syncMapping";
import { isSyncPolicySchema } from "@/util/sync/syncPolicy";
import { isImsUserFieldSchema } from "@/util/sync/syncUser";

export interface Field {
    name: string;
    value?: any | null;
}

const props = defineProps({
    schema: {
        type: Array as PropType<Field[]>,
        required: true
    },
    modelValue: {
        type: Array as PropType<Field[]>,
        required: true
    },
    /**
     * True for the fields of an IMS: fields that reference an IMSUser (e.g. `sync-user`) get the IMS user picker
     * (of the IMS [imsId], or an explanation while the IMS is created), and its URLs are checked
     */
    imsUserFields: {
        type: Boolean,
        default: false
    },
    imsId: {
        type: String,
        required: false
    }
});

const mergedFields = computed(() => {
    const fields: { name: string; schema: Field; value: Field }[] = [];
    const valueLookup = new Map<string, Field>();
    for (const field of props.modelValue) {
        valueLookup.set(field.name, field);
    }
    for (const field of props.schema) {
        if (field.name == LAST_NOTIFICATION_FIELD && field.value?.nullable) {
            // written by the sync only
            continue;
        }
        fields.push({
            name: field.name,
            schema: field,
            value: valueLookup.get(field.name)!
        });
    }
    // the forms after the simple fields, some of those are required
    const isForm = (field: Field) =>
        isSyncPolicySchema(field.name, field.value) || isSyncMappingSchema(field.name, field.value);
    return [...fields.filter(({ schema }) => !isForm(schema)), ...fields.filter(({ schema }) => isForm(schema))];
});
</script>
