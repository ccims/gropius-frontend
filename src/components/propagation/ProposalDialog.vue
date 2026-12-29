<template>
    <v-dialog v-model="model" persistent width="1000" max-width="calc(100vw - 32px)" scrollable>
        <v-card
            v-if="fields != undefined && view != undefined"
            color="surface-elevated-3"
            rounded="lger"
            class="pa-3"
            elevation="0"
        >
            <v-card-title class="text-wrap">Issue on {{ view.component.name }}</v-card-title>
            <v-card-text class="pt-2">
                <v-form ref="form">
                    <v-text-field
                        v-model="fields.title"
                        label="Title"
                        class="mb-1"
                        :rules="[(value: string) => !!value?.trim() || 'Title is a required field']"
                    />
                    <div class="d-flex flex-wrap mx-n2">
                        <IssueTemplateAutocomplete
                            :model-value="fields.template"
                            :initial-items="template != undefined ? [template] : []"
                            class="wrap-input mx-2 mb-1 flex-1-1-0"
                            @update:model-value="changeTemplate"
                        />
                        <IssueTypeAutocomplete
                            v-model="fields.type"
                            :template="fields.template"
                            :initial-items="template?.issueTypes.nodes ?? []"
                            :error-messages="missing.includes('type') ? ['Type is a required field'] : []"
                            class="wrap-input mx-2 mb-1 flex-1-1-0"
                        />
                        <IssueStateAutocomplete
                            v-model="fields.state"
                            :template="fields.template"
                            :initial-items="template?.issueStates.nodes ?? []"
                            :error-messages="missing.includes('state') ? ['State is a required field'] : []"
                            class="wrap-input mx-2 mb-1 flex-1-1-0"
                        />
                    </div>
                    <SimpleField v-model="fields.body" label="Body" class="markdown-field mb-4">
                        <Markdown
                            v-model="fields.body"
                            v-model:uploading="uploading"
                            edit-mode
                            editable
                            class="w-100 ma-2 markdown"
                        />
                    </SimpleField>
                    <TemplatedFieldsInput
                        v-if="template != undefined && template.templateFieldSpecifications.length > 0"
                        :key="template.id"
                        :schema="template.templateFieldSpecifications"
                        :model-value="fields.templatedFields"
                    />
                </v-form>
                <template v-if="view.component.canAffect && view.proposal.nodes.length > 0">
                    <div class="text-subtitle-2 mt-2">Affects</div>
                    <v-checkbox
                        v-for="node in view.proposal.nodes"
                        :key="node"
                        :label="data.nodes.get(node)?.name ?? 'unknown'"
                        :model-value="!fields.notAffected.includes(node)"
                        hide-details
                        @update:model-value="setAffected(node, $event ?? false)"
                    />
                </template>
                <p v-for="note in view.notes" :key="note" class="mt-3 text-body-2 text-medium-emphasis">{{ note }}</p>
                <SyncTargetsHint :components="[view.component]" class="mt-3" />
            </v-card-text>
            <v-card-actions>
                <DefaultButton v-if="view.edited" variant="text" color="" @click="$emit('reset')">
                    Undo changes
                </DefaultButton>
                <v-spacer />
                <DefaultButton variant="text" color="" data-cancel @click="!hasChanges && (model = false)">
                    Cancel
                    <ConfirmationDialog
                        v-if="hasChanges"
                        title="Discard changes?"
                        message="Are you sure you want to discard the changes?"
                        confirm-text="Discard"
                        @confirm="model = false"
                    />
                </DefaultButton>
                <DefaultButton variant="text" color="" :disabled="uploading" @click="save(false)">
                    Keep for later
                </DefaultButton>
                <DefaultButton variant="tonal" :disabled="uploading" @click="save(true)"> Create issue </DefaultButton>
            </v-card-actions>
        </v-card>
    </v-dialog>
</template>
<script setup lang="ts">
import Markdown from "@/components/Markdown.vue";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import IssueStateAutocomplete from "@/components/input/IssueStateAutocomplete.vue";
import IssueTemplateAutocomplete from "@/components/input/IssueTemplateAutocomplete.vue";
import IssueTypeAutocomplete from "@/components/input/IssueTypeAutocomplete.vue";
import SimpleField from "@/components/input/SimpleField.vue";
import TemplatedFieldsInput from "@/components/input/schema/TemplatedFieldsInput.vue";
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import { type DraftFields, type IssueTemplates, missingInput, withTemplate } from "@/util/propagation/drafts";
import type { PropagationData } from "@/util/propagation/graphMapping";
import { validateAndShowFirstError } from "@/util/scrollToFirstError";
import { cloneJson } from "@/util/sync/syncMapping";
import { useUnsavedChanges } from "@/util/useUnsavedChanges";
import { withErrorMessage } from "@/util/withErrorMessage";
import { type PropType, computed, ref, watch } from "vue";
import SyncTargetsHint from "./SyncTargetsHint.vue";
import type { ProposalView } from "./usePropagation";

const props = defineProps({
    view: {
        type: Object as PropType<ProposalView>,
        required: false
    },
    data: {
        type: Object as PropType<PropagationData>,
        required: true
    },
    templates: {
        type: Object as PropType<IssueTemplates>,
        required: true
    },
    loadTemplate: {
        type: Function as PropType<(id: string) => Promise<PropagationIssueTemplateFragment | undefined>>,
        required: true
    }
});

const model = defineModel({
    type: Boolean,
    required: true
});

const emit = defineEmits<{
    (event: "save", fields: DraftFields, createNow: boolean): void;
    (event: "reset"): void;
}>();

const form = ref<any>(null);
const uploading = ref(false);
const fields = ref<DraftFields>();

watch(model, (open) => {
    if (open && props.view != undefined) {
        fields.value = cloneJson(props.view.fields);
    }
});
const hasChanges = useUnsavedChanges(model, () => fields.value);

const template = computed(() => props.templates.get(fields.value?.template ?? ""));
const missing = computed(() => (fields.value != undefined ? missingInput(fields.value, props.templates) : []));

async function changeTemplate(id: unknown) {
    const current = fields.value;
    if (typeof id != "string" || current == undefined || id == current.template) {
        return;
    }
    const newTemplate = await withErrorMessage(() => props.loadTemplate(id), "Error loading template");
    if (fields.value != current) {
        // the dialog was closed in the meantime
        return;
    }
    fields.value = withTemplate(current, id, newTemplate);
}

function setAffected(node: string, affected: boolean) {
    const others = fields.value!.notAffected.filter((id) => id != node);
    fields.value!.notAffected = affected ? others : [...others, node];
}

async function save(createNow: boolean) {
    if (createNow) {
        const { valid } = await form.value.validate();
        if (!valid || missing.value.length > 0) {
            await validateAndShowFirstError(form.value);
            return;
        }
    }
    emit("save", fields.value!, createNow);
}
</script>
<style scoped lang="scss">
.wrap-input {
    min-width: 200px;
}

.markdown {
    min-width: 0;
}
</style>
