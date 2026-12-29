<template>
    <div class="d-flex flex-column ga-4">
        <DetailCompartment name="Templated Fields">
            <div v-if="templatedFields.length == 0" class="mt-n1 text-medium-emphasis">
                No templated fields available
            </div>
            <InputWrapper
                v-for="templatedField in simpleFields"
                :key="templatedField.name"
                v-model="templatedField.value"
                :readonly="readonly"
                v-slot="{ modelValue }"
                @save="save({ templatedFields: [{ name: templatedField.name, value: $event }] })"
            >
                <SyncMappingInput
                    v-if="isSyncMappingSchema(templatedField.name, templatedField.schema)"
                    v-model="modelValue.value"
                    :readonly="readonly"
                    compact
                />
                <SyncUserInput
                    v-else-if="imsId != undefined && isImsUserFieldSchema(templatedField.schema)"
                    v-model="modelValue.value"
                    :ims-id="imsId"
                    :name="templatedField.name"
                    :label="templatedField.name"
                    :readonly="readonly"
                />
                <ImsUrlInput
                    v-else-if="imsId != undefined && isImsUrlFieldSchema(templatedField.schema)"
                    v-model="modelValue.value"
                    :label="templatedField.name"
                    :nullable="templatedField.schema.nullable"
                    :readonly="readonly"
                />
                <MetaForm
                    v-else
                    :schema="templatedField.schema"
                    :name="templatedField.name"
                    :root-schema="templatedField.schema"
                    v-model="modelValue.value"
                    :readonly="readonly"
                />
            </InputWrapper>
        </DetailCompartment>
        <DetailCompartment v-for="templatedField in policyFields" :key="templatedField.name">
            <InputWrapper
                v-model="templatedField.value"
                :readonly="readonly"
                v-slot="{ modelValue }"
                @save="save({ templatedFields: [{ name: templatedField.name, value: $event }] })"
            >
                <SyncPolicyInput
                    v-model="modelValue.value"
                    :readonly="readonly"
                    :schema="templatedField.schema"
                    :saved-value="templatedField.value ?? null"
                    :ims-project-id="imsProjectId"
                />
            </InputWrapper>
        </DetailCompartment>
    </div>
</template>
<script lang="ts" setup>
import { computed, type PropType } from "vue";
import DetailCompartment from "./DetailCompartment.vue";
import ImsUrlInput from "./input/ImsUrlInput.vue";
import InputWrapper from "./input/InputWrapper.vue";
import MetaForm from "./input/schema/MetaForm.vue";
import SyncMappingInput from "./input/SyncMappingInput.vue";
import SyncPolicyInput from "./input/SyncPolicyInput.vue";
import SyncUserInput from "./input/SyncUserInput.vue";
import { isImsUrlFieldSchema } from "@/util/sync/imsUrl";
import { LAST_NOTIFICATION_FIELD } from "@/util/sync/syncApi";
import { isSyncMappingSchema } from "@/util/sync/syncMapping";
import { isSyncPolicySchema } from "@/util/sync/syncPolicy";
import { isImsUserFieldSchema } from "@/util/sync/syncUser";

const props = defineProps({
    templatedNode: {
        type: Object as PropType<{
            template: { templateFieldSpecifications: { name: string; value?: any }[] };
            templatedFields: { name: string; value?: any }[];
        }>,
        required: false
    },
    readonly: {
        type: Boolean,
        required: true
    },
    /**
     * Set if the node is an IMS: templated fields that reference an IMSUser (e.g. `sync-user`) then get a picker of
     * the users of this IMS instead of a text field, and its URLs are checked
     */
    imsId: {
        type: String,
        required: false
    },
    /**
     * Set if the node is an IMSProject: the sync policy editor then checks its sync report (dry run in effect?), and
     * fields that are shown on the sync pages are left out
     */
    imsProjectId: {
        type: String,
        required: false
    },
    save: {
        type: Function as PropType<(input: { templatedFields: [{ name: string; value: any }] }) => unknown>,
        required: true
    }
});

const templatedFields = computed(() => {
    const templatedNode = props.templatedNode;
    if (templatedNode == undefined) {
        return [];
    }
    const templatedFieldsValues = new Map<string, any>();
    for (const field of templatedNode.templatedFields) {
        templatedFieldsValues.set(field.name, field.value);
    }
    return templatedNode.template.templateFieldSpecifications.map((field) => ({
        name: field.name,
        schema: field.value,
        value: templatedFieldsValues.get(field.name)
    }));
});

/** The policy is a form of its own, not one field among others */
const policyFields = computed(() =>
    templatedFields.value.filter(({ name, schema }) => isSyncPolicySchema(name, schema))
);
const simpleFields = computed(() =>
    templatedFields.value.filter(
        ({ name, schema, value }) => !isSyncPolicySchema(name, schema) && !isShownElsewhere(name, schema, value)
    )
);

/** The mapping of an IMSProject has a page of its own, and what the sync wrote last is on its status page */
function isShownElsewhere(name: string, schema: unknown, value: unknown): boolean {
    if (props.imsProjectId != undefined) {
        return name == LAST_NOTIFICATION_FIELD || isSyncMappingSchema(name, schema);
    }
    return props.imsId != undefined && name == LAST_NOTIFICATION_FIELD && value == undefined;
}
</script>
