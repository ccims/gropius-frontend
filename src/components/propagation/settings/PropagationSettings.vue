<template>
    <div class="d-flex flex-column ga-4">
        <DetailCompartment name="Issue propagation">
            <p class="mb-3">
                Rules say how an issue of one component leads to issues of others. In the graph of the project, choose
                an issue of a component and then <v-icon icon="mdi-transit-connection-variant" size="small" /> to see
                what it leads to. Nothing is created without a confirmation.
            </p>
            <template v-if="config === null">
                <p class="mb-3">There are no rules yet.</p>
                <div v-if="!readonly" class="d-flex flex-wrap ga-2">
                    <DefaultButton variant="flat" height="44px" :loading="saving" @click="save(dependentsPreset())">
                        Use the starter rule
                    </DefaultButton>
                    <DefaultButton variant="tonal" height="44px" :disabled="saving" @click="save(emptyConfig())">
                        Start without a rule
                    </DefaultButton>
                </div>
                <p v-if="!readonly" class="text-body-2 text-medium-emphasis mt-2">
                    The starter rule: whatever has a relation to an affected component is affected, too, also through
                    other components.
                </p>
            </template>
            <v-alert v-else-if="valid == undefined" type="error" variant="tonal">
                The rules are not valid, so nothing is propagated. The problems are listed below the JSON document.
            </v-alert>
        </DetailCompartment>
        <template v-if="valid != undefined">
            <DetailCompartment name="Between components">
                <div class="d-flex flex-column ga-2">
                    <p v-if="valid.interComponentRules.length == 0" class="text-medium-emphasis">No rules</p>
                    <DescribedCard
                        v-for="(rule, index) in valid.interComponentRules"
                        :key="index"
                        :name="rule.name"
                        :aspects="describeInterRule(rule, valid, names)"
                        :readonly="readonly"
                        @edit="editRule({ list: 'interComponentRules', index }, rule)"
                        @delete="deleteRule({ list: 'interComponentRules', index })"
                    />
                </div>
                <DefaultButton
                    v-if="!readonly"
                    variant="text"
                    height="44px"
                    prepend-icon="mdi-plus"
                    class="mt-2"
                    @click="addInterRule"
                >
                    Rule for relations
                </DefaultButton>
            </DetailCompartment>
            <DetailCompartment name="Inside of components">
                <div class="d-flex flex-column ga-2">
                    <p v-if="valid.intraComponentRules.length == 0" class="text-medium-emphasis">No rules</p>
                    <DescribedCard
                        v-for="(rule, index) in valid.intraComponentRules"
                        :key="index"
                        :name="rule.name"
                        :aspects="describeIntraRule(rule, names)"
                        :readonly="readonly"
                        @edit="editRule({ list: 'intraComponentRules', index }, rule)"
                        @delete="deleteRule({ list: 'intraComponentRules', index })"
                    />
                </div>
                <div v-if="!readonly" class="d-flex flex-wrap mt-2">
                    <DefaultButton
                        variant="text"
                        height="44px"
                        prepend-icon="mdi-plus"
                        @click="addIntraRule('component-interface')"
                    >
                        Component and interfaces
                    </DefaultButton>
                    <DefaultButton
                        variant="text"
                        height="44px"
                        prepend-icon="mdi-plus"
                        @click="addIntraRule('interface-interface')"
                    >
                        Dependencies of interfaces
                    </DefaultButton>
                </div>
            </DetailCompartment>
            <DetailCompartment name="Proposed issues">
                <div class="d-flex flex-column ga-2">
                    <p v-if="schemas.length == 0" class="text-medium-emphasis">None</p>
                    <DescribedCard
                        v-for="{ key, schema } in schemas"
                        :key="key"
                        :name="schema.name"
                        :aspects="describeSchema(schema, names)"
                        :readonly="readonly"
                        :delete-disabled="isUsed(key) ? 'Used by a rule, so it cannot be deleted.' : undefined"
                        @edit="editSchema(key, schema)"
                        @delete="deleteSchema(key)"
                    />
                </div>
                <DefaultButton
                    v-if="!readonly"
                    variant="text"
                    height="44px"
                    prepend-icon="mdi-plus"
                    class="mt-2"
                    @click="editSchema(newKey(), defaultSchema(''))"
                >
                    Proposed issue
                </DefaultButton>
            </DetailCompartment>
        </template>
        <DetailCompartment v-if="config !== null" name="JSON document">
            <PropagationJsonEditor
                :config="config"
                :saved-problems="problems"
                :readonly="readonly"
                :saving="saving"
                @save="save"
            />
            <DefaultButton v-if="!readonly" variant="text" color="error" height="44px" class="mt-2" :disabled="saving">
                Remove all rules
                <ConfirmationDialog
                    title="Remove all rules?"
                    message="Issues are not propagated in this project any more. This cannot be undone."
                    confirm-text="Remove"
                    @confirm="save(null)"
                />
            </DefaultButton>
        </DetailCompartment>
        <RuleDialog
            v-model="showRuleDialog"
            :rule="editedRule"
            :schemas="schemasForRules"
            :names="names"
            :issue-templates="allIssueTemplates"
            :characteristics="characteristics"
            :saving="saving"
            @save="saveRule"
            @needs-names="loadNames"
        />
        <SchemaDialog
            v-model="showSchemaDialog"
            :schema="editedSchema"
            :names="names"
            :issue-templates="allIssueTemplates"
            :characteristics="characteristics"
            :saving="saving"
            @save="saveSchema"
            @needs-template="loadTemplate"
        />
        <ConflictDialog :model-value="decideConflict != undefined" @decide="decideConflict?.($event)" />
    </div>
</template>
<script setup lang="ts">
import DetailCompartment from "@/components/DetailCompartment.vue";
import ConfirmationDialog from "@/components/dialog/ConfirmationDialog.vue";
import type { PropagationIssueTemplateFragment } from "@/gql/graphql";
import {
    type InterComponentRule,
    type IntraComponentRule,
    type IssueSchema,
    type PropagationConfig,
    characteristicsOf,
    referencedIds
} from "@/util/propagation/config";
import { describeInterRule, describeIntraRule, describeSchema } from "@/util/propagation/describe";
import {
    defaultInterRule,
    defaultIntraRule,
    defaultSchema,
    dependentsPreset,
    emptyConfig
} from "@/util/propagation/presets";
import {
    loadIssueTemplates,
    loadPropagationConfig,
    loadPropagationNames,
    savePropagationConfig
} from "@/util/propagation/propagationApi";
import { type ConflictDecision, saveRules } from "@/util/propagation/settings";
import { validatePropagationConfig } from "@/util/propagation/validate";
import { requestErrorMessage } from "@/util/requestError";
import { useBlockingWithErrorMessage, withErrorMessage } from "@/util/withErrorMessage";
import { type PropType, computed, ref, shallowRef, watch } from "vue";
import ConflictDialog from "./ConflictDialog.vue";
import DescribedCard from "./DescribedCard.vue";
import PropagationJsonEditor from "./PropagationJsonEditor.vue";
import RuleDialog from "./RuleDialog.vue";
import SchemaDialog from "./SchemaDialog.vue";

const props = defineProps({
    /** The id of the project */
    project: {
        type: String,
        required: true
    },
    /** The issue templates that are used in the project */
    issueTemplates: {
        type: Array as PropType<PropagationIssueTemplateFragment[]>,
        required: true
    },
    readonly: {
        type: Boolean,
        required: true
    }
});

/** The saved document, null if there is none */
const config = defineModel<unknown>("config", { required: true });

const [blockWithErrorMessage, saving] = useBlockingWithErrorMessage();

const problems = computed(() => (config.value != null ? validatePropagationConfig(config.value) : []));
const valid = computed(() =>
    config.value != null && problems.value.length == 0 ? (config.value as PropagationConfig) : undefined
);
const characteristics = computed(() => (valid.value != undefined ? characteristicsOf(valid.value) : []));
/** Objects have no order after they were saved */
const schemas = computed(() =>
    Object.entries(valid.value?.schemas ?? {})
        .map(([key, schema]) => ({ key, schema }))
        .sort((a, b) => a.schema.name.localeCompare(b.schema.name) || a.key.localeCompare(b.key))
);

const loadedIssueTemplates = shallowRef(new Map<string, PropagationIssueTemplateFragment>());
const allIssueTemplates = computed(() => [
    ...new Map([
        ...props.issueTemplates.map((template) => [template.id, template] as const),
        ...loadedIssueTemplates.value
    ]).values()
]);

const loadedNames = shallowRef(new Map<string, string>());
const names = computed(() => {
    const result = new Map(loadedNames.value);
    for (const template of allIssueTemplates.value) {
        const { issueTypes, issueStates, relationTypes } = template;
        for (const { id, name } of [template, ...issueTypes.nodes, ...issueStates.nodes, ...relationTypes.nodes]) {
            result.set(id, name);
        }
    }
    return result;
});

watch(
    valid,
    async (newConfig) => {
        if (newConfig != undefined) {
            await loadNames(referencedIds(newConfig));
        }
    },
    { immediate: true }
);

async function loadNames(ids: string[]) {
    const loaded = await withErrorMessage(
        () => loadPropagationNames(ids),
        "Error loading the names of the templates in the rules"
    );
    loadedNames.value = new Map([...loadedNames.value, ...loaded.names]);
    loadedIssueTemplates.value = new Map([...loadedIssueTemplates.value, ...loaded.issueTemplates]);
}

async function loadTemplate(id: string) {
    if (!allIssueTemplates.value.some((template) => template.id == id)) {
        const templates = await withErrorMessage(() => loadIssueTemplates([id]), "Error loading template");
        loadedIssueTemplates.value = new Map([
            ...loadedIssueTemplates.value,
            ...templates.map((template) => [template.id, template] as const)
        ]);
    }
}

/** Set while the user decides what to do about changes of somebody else */
const decideConflict = shallowRef<(decision: ConflictDecision) => void>();

/** @returns false if the user wants to go on editing */
async function save(newConfig: PropagationConfig | null): Promise<boolean> {
    const current = await blockWithErrorMessage(
        () =>
            saveRules(config.value, newConfig, {
                load: () => loadPropagationConfig(props.project),
                save: () => savePropagationConfig(props.project, newConfig),
                decide: () => new Promise((resolve) => (decideConflict.value = resolve))
            }).finally(() => (decideConflict.value = undefined)),
        (error) => `Error saving the propagation rules: ${requestErrorMessage(error)}`
    );
    if (current === undefined) {
        return false;
    }
    config.value = current;
    return true;
}

interface RulePosition {
    list: "interComponentRules" | "intraComponentRules";
    index: number;
}

const showRuleDialog = ref(false);
const editedRule = shallowRef<InterComponentRule | IntraComponentRule>();
const editedRulePosition = ref<RulePosition>();

function editRule(position: RulePosition, rule: InterComponentRule | IntraComponentRule) {
    editedRulePosition.value = position;
    editedRule.value = rule;
    showRuleDialog.value = true;
}

/** The first rule needs something to propose, it is saved together with the rule */
const usableSchemas = computed<PropagationConfig["schemas"]>(() =>
    schemas.value.length > 0 ? valid.value!.schemas : { "issue-1": defaultSchema("Same issue") }
);
const schemasForRules = computed(() =>
    Object.entries(usableSchemas.value).map(([key, { name }]) => ({ key, name: name || key }))
);

function addInterRule() {
    editRule(
        { list: "interComponentRules", index: valid.value!.interComponentRules.length },
        defaultInterRule("", schemasForRules.value[0].key)
    );
}

function addIntraRule(kind: IntraComponentRule["kind"]) {
    editRule(
        { list: "intraComponentRules", index: valid.value!.intraComponentRules.length },
        defaultIntraRule("", kind)
    );
}

async function saveRule(rule: InterComponentRule | IntraComponentRule) {
    const { list, index } = editedRulePosition.value!;
    const rules = [...valid.value![list]];
    rules[index] = rule;
    const isInterRule = list == "interComponentRules";
    const isSaved = await save({
        ...valid.value!,
        schemas: isInterRule ? usableSchemas.value : valid.value!.schemas,
        [list]: rules
    });
    showRuleDialog.value = !isSaved;
}

async function deleteRule({ list, index }: RulePosition) {
    await save({ ...valid.value!, [list]: valid.value![list].filter((_, other) => other != index) });
}

const showSchemaDialog = ref(false);
const editedSchema = shallowRef<IssueSchema>();
const editedSchemaKey = ref("");

function newKey(): string {
    let number = 1;
    while (Object.hasOwn(valid.value!.schemas, `issue-${number}`)) {
        number++;
    }
    return `issue-${number}`;
}

function isUsed(key: string): boolean {
    return valid.value!.interComponentRules.some((rule) => rule.schema == key);
}

function editSchema(key: string, schema: IssueSchema) {
    editedSchemaKey.value = key;
    editedSchema.value = schema;
    showSchemaDialog.value = true;
}

async function saveSchema(schema: IssueSchema) {
    const isSaved = await save({
        ...valid.value!,
        schemas: { ...valid.value!.schemas, [editedSchemaKey.value]: schema }
    });
    showSchemaDialog.value = !isSaved;
}

async function deleteSchema(key: string) {
    const { [key]: _deleted, ...others } = valid.value!.schemas;
    await save({ ...valid.value!, schemas: others });
}
</script>
