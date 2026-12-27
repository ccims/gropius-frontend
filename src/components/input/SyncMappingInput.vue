<template>
    <div class="sync-mapping-input w-100">
        <div class="text-subtitle-1 mb-1">{{ label }}</div>
        <div class="text-body-2 text-medium-emphasis mb-3">
            How Gropius components, states, types, priorities, enum fields, assignments and relations are represented in
            the IMS (labels, native fields and links, a section in the description). Without a mapping the sync only
            syncs title, description, open/closed, labels, assignees and comments.
        </div>
        <v-alert v-if="structureErrors.length > 0" type="error" variant="tonal" density="compact" class="mb-4">
            <div class="font-weight-medium">This mapping is invalid, the IMS project is not synced</div>
            <div class="text-body-2">
                The sync reads the mapping strictly (unknown keys, wrong types and wrong spelling are errors) and stops
                syncing this IMS project with MAPPING_INVALID until it is fixed.
            </div>
            <ul class="text-body-2 ml-4 mt-1">
                <li v-for="(issue, index) in structureErrors.slice(0, 20)" :key="index">
                    {{ mappingIssueText(issue) }}
                </li>
            </ul>
        </v-alert>

        <div class="d-flex flex-wrap align-center ga-2 mb-3">
            <v-chip v-if="profile == null" size="small">No mapping: plain sync</v-chip>
            <v-chip v-else size="small" color="primary">{{ summary }}</v-chip>
            <v-spacer />
            <v-menu v-if="!readonly">
                <template #activator="{ props: menuProps }">
                    <DefaultButton v-bind="menuProps" variant="tonal" size="small" prepend-icon="mdi-auto-fix">
                        Presets
                    </DefaultButton>
                </template>
                <v-list max-width="520">
                    <v-list-item
                        v-for="preset in mappingPresets"
                        :key="preset.id"
                        :title="preset.title"
                        :subtitle="preset.description"
                        lines="three"
                        @click="askPreset(preset)"
                    />
                </v-list>
            </v-menu>
            <v-menu v-if="!readonly && imsId != undefined" @update:model-value="$event && loadOtherMappings()">
                <template #activator="{ props: menuProps }">
                    <DefaultButton v-bind="menuProps" variant="tonal" size="small" prepend-icon="mdi-content-copy">
                        Copy from…
                    </DefaultButton>
                </template>
                <v-list max-width="420">
                    <v-list-item v-if="otherMappings == undefined" title="Loading..." />
                    <v-list-item
                        v-else-if="otherMappings.length == 0"
                        title="No other IMS project of this IMS has a mapping"
                    />
                    <v-list-item
                        v-for="other in otherMappings ?? []"
                        :key="other.id"
                        :title="other.name"
                        subtitle="Copies the vocabulary; routing aliases and ids of other templates may not apply here"
                        lines="two"
                        @click="copyFrom(other.mapping)"
                    />
                </v-list>
            </v-menu>
            <DefaultButton
                v-if="!readonly && model != null"
                variant="text"
                color=""
                size="small"
                @click="confirmRemove = true"
            >
                Remove mapping
            </DefaultButton>
        </div>

        <v-alert
            v-if="appliedPreset?.proposedPolicy || appliedPreset?.notes"
            type="info"
            variant="tonal"
            density="compact"
            closable
            class="mb-4"
            @click:close="appliedPreset = undefined"
        >
            <div class="font-weight-medium">{{ appliedPreset.title }}</div>
            <div v-if="appliedPreset.notes" class="text-body-2">{{ appliedPreset.notes }}</div>
            <div v-if="appliedPreset.proposedPolicy" class="text-body-2 mt-1">
                Proposed sync policy: <code>{{ JSON.stringify(appliedPreset.proposedPolicy) }}</code>
                <template v-if="!canApplyPolicy">(set it in the sync policy of this IMS project)</template>
            </div>
            <DefaultButton
                v-if="appliedPreset.proposedPolicy && canApplyPolicy"
                size="small"
                variant="tonal"
                class="mt-2"
                @click="emit('applyPolicy', appliedPreset.proposedPolicy!)"
            >
                Apply to the sync policy
            </DefaultButton>
        </v-alert>

        <template v-if="compact">
            <div v-if="profile != null" class="text-body-2 mb-2">
                <div v-for="line in summaryLines" :key="line">{{ line }}</div>
            </div>
            <div v-if="editorRoute" class="text-body-2 mb-2">
                <router-link :to="editorRoute" class="editor-link">Open the mapping editor</router-link>
                for template policies, aliases, the label preview and the checks against this IMS.
            </div>
            <v-expansion-panels variant="accordion" bg-color="surface-container-high">
                <v-expansion-panel title="JSON">
                    <v-expansion-panel-text>
                        <SyncJsonEditor
                            :model-value="model"
                            :readonly="readonly"
                            :check-text="checkText"
                            @update:model-value="replace"
                        />
                    </v-expansion-panel-text>
                </v-expansion-panel>
            </v-expansion-panels>
        </template>

        <template v-else-if="profile != null">
            <v-alert v-if="findings.errors.length > 0" type="error" variant="tonal" density="compact" class="mb-3">
                <div class="font-weight-medium">The sync would reject this mapping</div>
                <ul class="text-body-2 ml-4">
                    <li v-for="(issue, index) in findings.errors" :key="index">
                        {{ mappingFindingText(issue, catalog) }}
                        <v-tooltip activator="parent" location="bottom">{{ issue.path }}</v-tooltip>
                    </li>
                </ul>
            </v-alert>
            <v-alert v-if="findings.warnings.length > 0" type="warning" variant="tonal" density="compact" class="mb-3">
                <ul class="text-body-2 ml-4">
                    <li v-for="(issue, index) in findings.warnings" :key="index">
                        {{ mappingFindingText(issue, catalog) }}
                        <v-tooltip activator="parent" location="bottom">{{ issue.path }}</v-tooltip>
                    </li>
                </ul>
            </v-alert>
            <div v-if="contextNote" class="text-caption text-medium-emphasis mb-3">{{ contextNote }}</div>

            <v-expansion-panels v-model="openPanels" multiple variant="accordion" bg-color="surface-container-high">
                <v-expansion-panel value="routing" title="Routing to components">
                    <v-expansion-panel-text>
                        <div class="text-body-2 text-medium-emphasis mb-3">
                            In a repository shared by several components, labels say which components an issue belongs
                            to. Only trackables in the sync scope are routed.
                        </div>
                        <div class="grid-2">
                            <v-select
                                :model-value="profile.routing.components.carrier"
                                :items="routingItems"
                                label="Carrier"
                                :readonly="readonly"
                                @update:model-value="setCarrier(['routing', 'components'], $event, 'component/')"
                            />
                            <v-text-field
                                v-if="profile.routing.components.carrier == 'label'"
                                :model-value="profile.routing.components.prefix ?? ''"
                                label="Label prefix"
                                :readonly="readonly"
                                :error-messages="messages('/routing/components/prefix')"
                                @update:model-value="setText(['routing', 'components', 'prefix'], $event)"
                            />
                        </div>
                        <v-switch
                            :model-value="profile.routing.keepOnPrimary"
                            :readonly="readonly"
                            label="Keep every issue on the IMS project's own trackable"
                            class="mb-3"
                            @update:model-value="set(['routing', 'keepOnPrimary'], !!$event)"
                        />
                        <template v-if="profile.routing.components.carrier == 'label'">
                            <div class="text-subtitle-2 mb-2">Component labels</div>
                            <SyncAliasTable
                                :entries="scopeTrackables"
                                :aliases="profile.routing.components.aliases"
                                :labels="labelsOf('trackable')"
                                :issues="allIssues"
                                base-path="/routing/components/aliases"
                                empty-text="No scope trackables: add components to the sync scope first."
                                :readonly="readonly"
                                @set="(id, alias) => setAlias(['routing', 'components', 'aliases'], id, alias)"
                            />
                        </template>
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="vocabulary" title="State, type and priority">
                    <v-expansion-panel-text>
                        <div class="grid-3">
                            <v-select
                                :model-value="profile.vocabulary.state.carrier"
                                :items="carrierItems('state')"
                                label="State carrier"
                                hint="Open/closed is always synced"
                                persistent-hint
                                :readonly="readonly"
                                :error-messages="messages('/vocabulary/state/carrier')"
                                @update:model-value="setCarrier(['vocabulary', 'state'], $event, 'workflow/', 'state')"
                            />
                            <v-text-field
                                v-if="profile.vocabulary.state.carrier == 'label'"
                                :model-value="profile.vocabulary.state.prefix ?? ''"
                                label="State label prefix"
                                :readonly="readonly"
                                :error-messages="messages('/vocabulary/state/prefix')"
                                @update:model-value="setText(['vocabulary', 'state', 'prefix'], $event)"
                            />
                            <v-select
                                v-if="profile.vocabulary.state.carrier == 'label'"
                                :model-value="profile.vocabulary.state.labelStyle"
                                :items="labelStyleItems"
                                label="Label style"
                                :readonly="readonly"
                                :error-messages="messages('/vocabulary/state/labelStyle')"
                                @update:model-value="set(['vocabulary', 'state', 'labelStyle'], $event)"
                            />
                            <v-select
                                v-if="profile.vocabulary.state.carrier == 'native-status'"
                                :model-value="profile.vocabulary.state.field"
                                :items="nativeFieldItems('state')"
                                label="Native status field"
                                :readonly="readonly"
                                :error-messages="messages('/vocabulary/state/field')"
                                @update:model-value="set(['vocabulary', 'state', 'field'], $event)"
                            />
                        </div>
                        <div
                            v-if="profile.vocabulary.state.carrier == 'label'"
                            class="text-body-2 text-medium-emphasis mb-3"
                        >
                            State buckets and defaults are set per template below.
                        </div>
                        <div v-if="profile.vocabulary.state.carrier == 'native-status'" class="mb-6">
                            <div class="text-body-2 text-medium-emphasis mb-2">
                                The native status each Gropius state stands for. Several states may share one status:
                                moving between them changes nothing in the IMS, and an issue that gets the status in the
                                IMS takes the default state. If the IMS does not allow a status change, only the state
                                is held; everything else is still synced.
                            </div>
                            <SyncPairButton
                                v-if="!readonly"
                                :native-values="nativeValuesOf('state')"
                                :pairs="missingPairs('state')"
                                what="states and statuses"
                                @apply="applyPairs('state')"
                            />
                            <div v-if="stateGroups.length == 0" class="text-body-2 text-medium-emphasis">
                                No states yet: add a template policy below first.
                            </div>
                            <div v-for="group in stateGroups" :key="group.id" class="mb-4">
                                <div class="text-subtitle-2 mb-2">{{ group.name }}</div>
                                <SyncNativeValueTable
                                    :entries="group.states"
                                    :values="profile.vocabulary.state.values"
                                    :native-values="nativeValuesOf('state')"
                                    :closed-values="closedValues"
                                    field-label="Native status"
                                    :issues="allIssues"
                                    base-path="/vocabulary/state/values"
                                    :readonly="readonly"
                                    @set="setStateStatus"
                                />
                                <div v-for="shared in group.shared" :key="shared.status" class="shared-row">
                                    <div class="text-body-2">Default state for "{{ shared.status }}"</div>
                                    <v-select
                                        :model-value="shared.defaultState"
                                        :items="shared.states"
                                        item-title="name"
                                        item-value="id"
                                        density="compact"
                                        hide-details="auto"
                                        clearable
                                        :readonly="readonly"
                                        :error-messages="shared.messages"
                                        @update:model-value="setOrUnset(shared.path, $event)"
                                    />
                                    <div class="text-caption text-medium-emphasis">
                                        shared by {{ shared.states.map((state) => state.name).join(", ") }}
                                    </div>
                                </div>
                            </div>
                            <div
                                v-for="(message, index) in messages('/vocabulary/state/values')"
                                :key="index"
                                class="text-caption text-warning"
                            >
                                {{ message }}
                            </div>
                            <v-expansion-panels variant="accordion" class="mt-2">
                                <v-expansion-panel title="Advanced: how a status is reached">
                                    <v-expansion-panel-text>
                                        <SyncTransitionRules
                                            :rules="profile.vocabulary.state.transitions"
                                            :statuses="mappedStatuses"
                                            :native-values="nativeValuesOf('state')"
                                            :issues="allIssues"
                                            :readonly="readonly"
                                            @set="
                                                (path, value) =>
                                                    set(['vocabulary', 'state', 'transitions', ...path], value)
                                            "
                                            @unset="(path) => unset(['vocabulary', 'state', 'transitions', ...path])"
                                        />
                                    </v-expansion-panel-text>
                                </v-expansion-panel>
                            </v-expansion-panels>
                        </div>
                        <template v-for="kind in ['type', 'priority'] as const" :key="kind">
                            <div class="grid-3">
                                <v-select
                                    :model-value="profile.vocabulary[kind].carrier"
                                    :items="carrierItems(kind)"
                                    :label="kind == 'type' ? 'Type carrier' : 'Priority carrier'"
                                    :readonly="readonly"
                                    @update:model-value="setCarrier(['vocabulary', kind], $event, `${kind}/`, kind)"
                                />
                                <v-text-field
                                    v-if="profile.vocabulary[kind].carrier == 'label'"
                                    :model-value="profile.vocabulary[kind].prefix ?? ''"
                                    :label="kind == 'type' ? 'Type label prefix' : 'Priority label prefix'"
                                    :readonly="readonly"
                                    :error-messages="messages(`/vocabulary/${kind}/prefix`)"
                                    @update:model-value="setText(['vocabulary', kind, 'prefix'], $event)"
                                />
                                <v-select
                                    v-if="profile.vocabulary[kind].carrier.startsWith('native-')"
                                    :model-value="profile.vocabulary[kind].field"
                                    :items="nativeFieldItems(kind)"
                                    label="Native field"
                                    :readonly="readonly"
                                    :error-messages="messages(`/vocabulary/${kind}/field`)"
                                    @update:model-value="set(['vocabulary', kind, 'field'], $event)"
                                />
                            </div>
                            <SyncAliasTable
                                v-if="profile.vocabulary[kind].carrier == 'label'"
                                :entries="vocabularyEntries(kind)"
                                :aliases="profile.vocabulary[kind].aliases"
                                :labels="labelsOf(kind)"
                                :issues="allIssues"
                                :base-path="`/vocabulary/${kind}/aliases`"
                                :empty-text="`No ${kind == 'type' ? 'types' : 'priorities'} in the mapped templates.`"
                                :readonly="readonly"
                                class="mb-4"
                                @set="(id, alias) => setAlias(['vocabulary', kind, 'aliases'], id, alias)"
                            />
                            <div v-if="profile.vocabulary[kind].carrier.startsWith('native-')" class="mb-6">
                                <SyncPairButton
                                    v-if="!readonly"
                                    :native-values="nativeValuesOf(kind)"
                                    :pairs="missingPairs(kind)"
                                    :what="kind == 'type' ? 'types' : 'priorities'"
                                    @apply="applyPairs(kind)"
                                />
                                <SyncNativeValueTable
                                    :entries="nativeEntries(kind)"
                                    :values="profile.vocabulary[kind].values"
                                    :native-values="nativeValuesOf(kind)"
                                    :field-label="kind == 'type' ? 'Native type' : 'Native priority'"
                                    :issues="allIssues"
                                    :base-path="`/vocabulary/${kind}/values`"
                                    :empty-text="`No ${kind == 'type' ? 'types' : 'priorities'} in the mapped templates.`"
                                    :readonly="readonly"
                                    @set="(id, value) => setOrUnset(['vocabulary', kind, 'values', id], value)"
                                />
                                <v-alert
                                    v-if="kind == 'priority' && unmappedPriorities.length > 0"
                                    type="warning"
                                    variant="tonal"
                                    density="compact"
                                    class="mb-2 text-body-2"
                                >
                                    Not mapped: {{ unmappedPriorities.join(", ") }}. The sync cannot read these: while
                                    an issue has one of them in the IMS, its priority may be held. The IMS can also set
                                    a default priority on issues that have none in Gropius (Jira: usually Medium), so
                                    map at least that one.
                                </v-alert>
                                <div
                                    v-for="(message, index) in messages(`/vocabulary/${kind}/values`)"
                                    :key="index"
                                    class="text-caption text-warning"
                                >
                                    {{ message }}
                                </div>
                            </div>
                        </template>
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="templates" title="Templates">
                    <v-expansion-panel-text>
                        <div class="text-body-2 text-medium-emphasis mb-3">
                            Issues of a template without a policy are held while the mapping projects vocabulary.
                        </div>
                        <v-alert
                            v-if="templatesWithoutPolicy.length > 0"
                            type="warning"
                            variant="tonal"
                            density="compact"
                            class="mb-3"
                        >
                            In use without a policy (their issues are held):
                            {{ templatesWithoutPolicy.map((template) => template.name).join(", ") }}
                        </v-alert>
                        <div class="grid-2 mb-3">
                            <v-select
                                :model-value="profile.templates.default"
                                :items="templateItems"
                                label="Template of incoming issues"
                                hint="Empty: the IMS project's default-template field"
                                persistent-hint
                                clearable
                                :readonly="readonly"
                                :error-messages="messages('/templates/default')"
                                @update:model-value="setOrUnset(['templates', 'default'], $event)"
                            />
                            <v-select
                                v-if="!readonly"
                                :model-value="null"
                                :items="addableTemplates"
                                label="Add a template policy"
                                :disabled="addableTemplates.length == 0"
                                @update:model-value="addTemplate($event)"
                            />
                        </div>
                        <SyncMappingTemplateCard
                            v-for="(policy, templateId) in profile.templates.policies"
                            :key="templateId"
                            :template-id="String(templateId)"
                            :template="templateById.get(String(templateId))"
                            :policy="policy"
                            :profile="profile"
                            :context="context"
                            :issues="allIssues"
                            :readonly="readonly"
                            @set="(path, value) => set(['templates', 'policies', String(templateId), ...path], value)"
                            @unset="(path) => unset(['templates', 'policies', String(templateId), ...path])"
                            @remove="unset(['templates', 'policies', String(templateId)])"
                        />
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="relations" title="Relations">
                    <v-expansion-panel-text>
                        <div class="grid-2">
                            <v-select
                                :model-value="profile.relations.mode"
                                :items="relationModeItems"
                                label="Mode"
                                :hint="
                                    relationModeItems.find((item) => item.value == profile!.relations.mode)?.description
                                "
                                persistent-hint
                                :readonly="readonly"
                                @update:model-value="set(['relations', 'mode'], $event)"
                            />
                            <v-select
                                v-if="profile.relations.mode == 'ALL_AS_LINK'"
                                :model-value="profile.relations.link"
                                :items="linkKindItems"
                                label="Native link kind"
                                :readonly="readonly"
                                :error-messages="messages('/relations/link')"
                                @update:model-value="set(['relations', 'link'], $event)"
                            />
                        </div>
                        <template v-if="profile.relations.mode == 'BY_TYPE'">
                            <div v-for="(rule, index) in profile.relations.byType" :key="index" class="rule-row">
                                <v-select
                                    :model-value="rule.type"
                                    :items="relationTypeItems"
                                    label="Relation type"
                                    density="compact"
                                    hide-details="auto"
                                    :readonly="readonly"
                                    :error-messages="messages(`/relations/byType/${index}/type`)"
                                    @update:model-value="set(['relations', 'byType', String(index), 'type'], $event)"
                                />
                                <v-select
                                    :model-value="rule.native"
                                    :items="linkKindItems"
                                    label="Native"
                                    density="compact"
                                    hide-details="auto"
                                    :readonly="readonly"
                                    :error-messages="messages(`/relations/byType/${index}/native`)"
                                    @update:model-value="set(['relations', 'byType', String(index), 'native'], $event)"
                                />
                                <v-checkbox
                                    :model-value="rule.reverse"
                                    label="Reverse"
                                    density="compact"
                                    hide-details
                                    :readonly="readonly"
                                    @update:model-value="
                                        set(['relations', 'byType', String(index), 'reverse'], !!$event)
                                    "
                                />
                                <IconButton v-if="!readonly" @click="removeRule(index)">
                                    <v-icon icon="mdi-delete-outline" />
                                </IconButton>
                            </div>
                            <DefaultButton
                                v-if="!readonly"
                                variant="tonal"
                                size="small"
                                prepend-icon="mdi-plus"
                                class="mb-3"
                                @click="addRule"
                            >
                                Add rule
                            </DefaultButton>
                        </template>
                        <v-switch
                            v-if="profile.relations.mode != 'OFF'"
                            :model-value="profile.relations.importUntyped"
                            :readonly="readonly"
                            label="Import native links that no relation stands for as relations"
                            @update:model-value="set(['relations', 'importUntyped'], !!$event)"
                        />
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="section" title="Description section and labels">
                    <v-expansion-panel-text>
                        <div class="grid-2">
                            <v-select
                                :model-value="profile.section.mode"
                                :items="sectionItems"
                                label="Sync section in the description"
                                :hint="sectionItems.find((item) => item.value == profile!.section.mode)?.description"
                                persistent-hint
                                :readonly="readonly"
                                :error-messages="messages('/section/mode')"
                                @update:model-value="set(['section', 'mode'], $event)"
                            />
                        </div>
                        <v-switch
                            :model-value="profile.labels.ordinary"
                            :readonly="readonly"
                            label="Sync ordinary labels (all labels without a carrier prefix)"
                            class="mt-3"
                            @update:model-value="set(['labels', 'ordinary'], !!$event)"
                        />
                        <v-combobox
                            :model-value="profile.labels.ignorePrefixes"
                            :readonly="readonly"
                            label="Ignored label prefixes"
                            hint="Labels with these prefixes are neither imported nor exported, e.g. the projection labels of a partner instance. Press enter to add."
                            persistent-hint
                            multiple
                            chips
                            closable-chips
                            class="mt-3"
                            @update:model-value="setList(['labels', 'ignorePrefixes'], $event)"
                        />
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="preview" :title="`Label preview (${labels.length})`">
                    <v-expansion-panel-text>
                        <div class="text-body-2 text-medium-emphasis mb-2">
                            The native labels this mapping manages. The sync creates them and reserves their prefixes:
                            such labels are never synced as ordinary labels.
                            <template v-if="labels.some((label) => label.suffixSource == 'expected-key')">
                                Labels marked "expected" use a key the sync derives on first sight; the report shows the
                                real ones.
                            </template>
                        </div>
                        <v-table density="compact" class="card-table">
                            <thead>
                                <tr>
                                    <th>Label</th>
                                    <th>Stands for</th>
                                    <th>Kind</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="(label, index) in labels" :key="index">
                                    <td data-label="Label">
                                        <span class="label-cell">{{ label.label }}</span>
                                    </td>
                                    <td data-label="Stands for">{{ label.title }}</td>
                                    <td data-label="Kind">{{ label.kind }}</td>
                                    <td class="text-caption text-medium-emphasis">
                                        {{ label.suffixSource == "expected-key" ? "expected" : label.suffixSource }}
                                    </td>
                                </tr>
                            </tbody>
                        </v-table>
                    </v-expansion-panel-text>
                </v-expansion-panel>

                <v-expansion-panel value="json" title="JSON">
                    <v-expansion-panel-text>
                        <SyncJsonEditor
                            :model-value="model"
                            :readonly="readonly"
                            :check-text="checkText"
                            @update:model-value="replace"
                        />
                    </v-expansion-panel-text>
                </v-expansion-panel>
            </v-expansion-panels>
        </template>
        <template v-else>
            <div class="text-body-2 text-medium-emphasis mb-2">
                Choose a preset to start{{ structureErrors.length > 0 ? ", or fix the stored value as JSON" : "" }}.
            </div>
            <SyncJsonEditor
                v-if="structureErrors.length > 0"
                :model-value="model"
                :readonly="readonly"
                :check-text="checkText"
                @update:model-value="replace"
            />
        </template>

        <v-dialog v-model="confirmPresetOpen" max-width="520">
            <v-card :title="`Replace the mapping with “${pendingPreset?.title}”?`">
                <v-card-text>The current mapping is replaced. Nothing is saved until you save.</v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="confirmPresetOpen = false">Cancel</DefaultButton>
                    <DefaultButton @click="applyPreset(pendingPreset!)">Replace</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
        <v-dialog v-model="confirmRemove" max-width="520">
            <v-card title="Remove the mapping?">
                <v-card-text>
                    The IMS project is synced without projections again (plain sync). Projection labels stay in the IMS
                    and become ordinary labels.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="confirmRemove = false">Cancel</DefaultButton>
                    <DefaultButton @click="removeMapping">Remove</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </div>
</template>
<script lang="ts" setup>
import SyncAliasTable from "@/components/sync/SyncAliasTable.vue";
import SyncJsonEditor from "@/components/sync/SyncJsonEditor.vue";
import SyncMappingTemplateCard from "@/components/sync/SyncMappingTemplateCard.vue";
import SyncNativeValueTable from "@/components/sync/SyncNativeValueTable.vue";
import SyncPairButton from "@/components/sync/SyncPairButton.vue";
import SyncTransitionRules from "@/components/sync/SyncTransitionRules.vue";
import { fetchImsSyncMappings } from "@/util/sync/syncApi";
import {
    buildPreset,
    cloneJson,
    effectiveMapping,
    mappingFindingText,
    mappingIssueText,
    mappingLabels,
    mappingPresets,
    mapsVocabulary,
    nativeFieldValues,
    nativeLinkKinds,
    pairByName,
    sharedStatuses,
    suitableNativeFields,
    syncMappingErrors,
    syncMappingTextErrors,
    validateMapping,
    withMappingValue,
    withoutMappingValue,
    withStateCarrier,
    unmappedNativeValues,
    withStateStatus,
    defaultTemplatePolicy,
    type MappingCapabilities,
    type MappingCatalog,
    type MappingContext,
    type MappingLabelKind,
    type MappingPreset,
    type NativeValueKind,
    type StateCarrier,
    type StoredSyncMapping
} from "@/util/sync/syncMapping";
import { computed, ref, watch, type PropType } from "vue";
import type { RouteLocationRaw } from "vue-router";

const props = defineProps({
    label: {
        type: String,
        default: "Sync mapping"
    },
    readonly: {
        type: Boolean,
        default: false
    },
    /** Only presets, a summary and the JSON (templated field forms); the full editor is on the Sync page */
    compact: {
        type: Boolean,
        default: false
    },
    /** Where the full editor is (compact mode) */
    editorRoute: {
        type: [String, Object] as PropType<RouteLocationRaw>,
        required: false
    },
    /** The Gropius vocabulary (catalog); unknown: no id checks and no pickers */
    catalog: {
        type: Object as PropType<MappingCatalog | null>,
        required: false
    },
    /** Adapter capabilities from the report; unknown: no capability checks */
    capabilities: {
        type: Object as PropType<MappingCapabilities | null>,
        required: false
    },
    /** Key table from the report */
    keys: {
        type: Object as PropType<Record<string, string>>,
        required: false
    },
    /** The IMS, for "Copy from…" */
    imsId: {
        type: String,
        required: false
    },
    /** True if the caller handles the `applyPolicy` event (applying a preset's proposed policy) */
    canApplyPolicy: {
        type: Boolean,
        default: false
    }
});

const emit = defineEmits<{
    (event: "applyPolicy", policy: Record<string, unknown>): void;
    /** Whether the sync would reject the edited mapping (as far as it can be checked here) */
    (event: "invalid", invalid: boolean): void;
}>();

const model = defineModel({
    // a stored value that is not an object is invalid, but has to be shown (and replaced) as well
    type: [Object, String, Number, Boolean, Array] as PropType<StoredSyncMapping>,
    required: false
});

/**
 * The value being edited. Edits are applied here synchronously (several edits in one tick, e.g. a prefix and the
 * labels using it, must not overwrite each other) and then emitted.
 */
const current = ref<StoredSyncMapping>(model.value);
watch(
    () => model.value,
    (value) => {
        current.value = value;
    }
);

function update(value: StoredSyncMapping) {
    current.value = value;
    model.value = value;
}

const profile = computed(() => effectiveMapping(current.value));
const structureErrors = computed(() => syncMappingErrors(current.value));

const context = computed<MappingContext>(() => ({
    catalog: props.catalog ?? undefined,
    capabilities: props.capabilities ?? undefined,
    keys: props.keys
}));

const findings = computed(() =>
    profile.value == null || structureErrors.value.length > 0
        ? { errors: [], warnings: [] }
        : validateMapping(profile.value, context.value)
);
watch(
    () => structureErrors.value.length > 0 || findings.value.errors.length > 0,
    (invalid) => emit("invalid", invalid),
    { immediate: true }
);
const allIssues = computed(() => [...findings.value.errors, ...findings.value.warnings]);

function messages(path: string): string[] {
    return allIssues.value.filter((issue) => issue.path == path).map((issue) => issue.message);
}

const contextNote = computed(() => {
    const missing: string[] = [];
    if (props.catalog == undefined) {
        missing.push("the Gropius vocabulary (needs MANAGE_IMS)");
    }
    if (props.capabilities == undefined) {
        missing.push("the IMS capabilities (from the first report)");
    }
    return missing.length == 0 ? undefined : `Checked without ${missing.join(" and ")}; the sync checks everything.`;
});

/** The managed labels (each name once, like the sync) for the preview; all occurrences for the per-entry tables */
const labels = computed(() => (profile.value == null ? [] : mappingLabels(profile.value, context.value)));
const allLabels = computed(() =>
    profile.value == null ? [] : mappingLabels(profile.value, context.value, { distinct: false })
);

function labelsOf(kind: MappingLabelKind) {
    return allLabels.value.filter((label) => label.kind == kind);
}

const summary = computed(() => {
    const p = profile.value;
    if (p == null) {
        return "";
    }
    if (!mapsVocabulary(p) && p.routing.components.carrier == "none" && p.relations.mode == "OFF") {
        return "Plain mapping";
    }
    return "Cohort mapping";
});

const summaryLines = computed(() => {
    const p = profile.value;
    if (p == null) {
        return [];
    }
    const carrier = (value: { carrier: string; prefix: string | null }) =>
        value.carrier == "label" ? `labels ${value.prefix ?? ""}…` : value.carrier;
    return [
        `Routing: ${carrier(p.routing.components)}`,
        `State: ${carrier(p.vocabulary.state)}, type: ${carrier(p.vocabulary.type)}, priority: ${carrier(p.vocabulary.priority)}`,
        `Template policies: ${Object.keys(p.templates.policies).length}`,
        `Relations: ${p.relations.mode}, section: ${p.section.mode}`
    ];
});

// ------------------------------------------------------------------ editing

function set(path: string[], value: unknown) {
    if (props.readonly) {
        return;
    }
    update(withMappingValue(current.value, path, value));
}

function unset(path: string[]) {
    if (props.readonly) {
        return;
    }
    update(withoutMappingValue(current.value, path) ?? { version: 1 });
}

function setOrUnset(path: string[], value: unknown) {
    if (value == null || value === "") {
        unset(path);
    } else {
        set(path, value);
    }
}

/**
 * Sets a carrier; a label carrier without a prefix gets [defaultPrefix], a native carrier without a field the best native
 * field for [kind]
 */
function setCarrier(base: string[], carrier: string, defaultPrefix: string, kind?: NativeValueKind) {
    if (props.readonly) {
        return;
    }
    let value: StoredSyncMapping =
        kind == "state"
            ? withStateCarrier(current.value, carrier as StateCarrier)
            : withMappingValue(current.value, [...base, "carrier"], carrier);
    const node = base.reduce((entry: any, segment) => entry?.[segment], value);
    if (carrier == "label" && !node?.prefix) {
        value = withMappingValue(value, [...base, "prefix"], defaultPrefix);
    }
    if (kind != undefined && carrier.startsWith("native-") && !node?.field) {
        const field = suitableNativeFields(props.capabilities, kind)[0]?.name;
        if (field != undefined) {
            value = withMappingValue(value, [...base, "field"], field);
        }
    }
    update(value);
}

function setStateStatus(stateId: string, status: string | null) {
    if (!props.readonly) {
        update(withStateStatus(current.value, stateId, status) ?? { version: 1 });
    }
}

function setText(path: string[], value: unknown) {
    setOrUnset(path, typeof value === "string" ? value.trim() : value);
}

function setAlias(path: string[], id: string, alias: string | null) {
    setOrUnset([...path, id], alias);
}

function setList(path: string[], value: unknown) {
    const list = Array.isArray(value)
        ? [...new Set(value.map((entry) => String(entry).trim()).filter((entry) => entry.length > 0))]
        : [];
    if (list.length == 0) {
        unset(path);
    } else {
        set(path, list);
    }
}

/** What JSON.parse loses: the sync rejects `"version": 1.0` */
function checkText(text: string): string | undefined {
    const errors = syncMappingTextErrors(text);
    return errors.length == 0 ? undefined : errors.map(mappingIssueText).join("; ");
}

function replace(value: StoredSyncMapping) {
    if (!props.readonly) {
        update(value);
    }
}

// ------------------------------------------------------------------ presets, copy, remove

const appliedPreset = ref<MappingPreset>();
const pendingPreset = ref<MappingPreset>();
const confirmPresetOpen = ref(false);
const confirmRemove = ref(false);

function askPreset(preset: MappingPreset) {
    if (current.value == null) {
        applyPreset(preset);
    } else {
        pendingPreset.value = preset;
        confirmPresetOpen.value = true;
    }
}

function applyPreset(preset: MappingPreset) {
    confirmPresetOpen.value = false;
    update(buildPreset(preset.id, context.value));
    appliedPreset.value = preset;
    openPanels.value = ["routing", "vocabulary", "templates"];
}

function removeMapping() {
    confirmRemove.value = false;
    update(null);
}

const otherMappings = ref<{ id: string; name: string; mapping: unknown }[]>();

async function loadOtherMappings() {
    if (props.imsId == undefined || otherMappings.value != undefined) {
        return;
    }
    try {
        otherMappings.value = await fetchImsSyncMappings(props.imsId);
    } catch (error) {
        console.warn(error);
        otherMappings.value = [];
    }
}

function copyFrom(mapping: unknown) {
    const value = typeof mapping === "string" ? mapping : cloneJson(mapping);
    update(value as StoredSyncMapping);
}

// ------------------------------------------------------------------ items

const openPanels = ref<string[]>([]);

const routingItems = [
    { title: "Labels", value: "label" },
    { title: "None (issues stay on the IMS project's trackable)", value: "none" },
    { title: "Native components (not supported yet)", value: "native-component", props: { disabled: true } }
];

const nativeCarriers = {
    state: { title: "Native status", value: "native-status", what: "status" },
    type: { title: "Native issue type", value: "native-type", what: "issue type" },
    priority: { title: "Native priority", value: "native-priority", what: "priority" }
};

/** The carriers; the native one is disabled, with the reason, unless the IMS reports a field for it */
function carrierItems(kind: NativeValueKind) {
    const { title, value, what } = nativeCarriers[kind];
    const reason =
        props.capabilities == undefined
            ? "Available once the sync has reported what the IMS supports (first report)"
            : suitableNativeFields(props.capabilities, kind).length == 0
              ? `This IMS has no ${what} field the sync can write`
              : undefined;
    return [
        { title: "Labels", value: "label" },
        { title, value, props: reason == undefined ? {} : { disabled: true, subtitle: reason } },
        { title: "None", value: "none" }
    ];
}

/** Native fields for a carrier: the suitable ones and the one that is set */
function nativeFieldItems(kind: NativeValueKind): string[] {
    const stored = profile.value?.vocabulary[kind].field;
    const names = suitableNativeFields(props.capabilities, kind).map((field) => field.name);
    return stored == undefined || names.includes(stored) ? names : [...names, stored];
}

/** The values of the field chosen for [kind], null if unknown */
function nativeValuesOf(kind: NativeValueKind): string[] | null {
    return nativeFieldValues(props.capabilities, profile.value?.vocabulary[kind].field ?? null);
}

const closedValues = computed(
    () =>
        props.capabilities?.nativeFields?.find((field) => field.name == profile.value?.vocabulary.state.field)
            ?.closedValues
);

const mappedStatuses = computed(() => [...new Set(Object.values(profile.value?.vocabulary.state.values ?? {}))]);

const mappedTemplates = computed(() =>
    (props.catalog?.templates ?? []).filter((template) => template.id in (profile.value?.templates.policies ?? {}))
);

/** The states per mapped template with the statuses they share, then mapped states no such template has */
const stateGroups = computed(() => {
    const p = profile.value;
    if (p == null) {
        return [];
    }
    const values = p.vocabulary.state.values;
    const groups = mappedTemplates.value.map((template) => ({
        id: template.id,
        name: template.name,
        states: template.states as { id: string; name: string; open?: boolean }[],
        shared: [...sharedStatuses(template, values)].map(([status, states]) => {
            const path = ["templates", "policies", template.id, "bucketDefaults", status];
            return {
                status,
                states,
                path,
                defaultState: p.templates.policies[template.id].bucketDefaults[status] ?? null,
                messages: messages(
                    `/${path.map((segment) => segment.replace(/~/g, "~0").replace(/\//g, "~1")).join("/")}`
                )
            };
        })
    }));
    const known = new Set(mappedTemplates.value.flatMap((template) => template.states.map((state) => state.id)));
    const others = unknownEntries(values, known, (template) => template.states);
    return others.length == 0
        ? groups
        : [...groups, { id: "", name: "Not in a mapped template", states: others, shared: [] }];
});

/** Entries with a value that [known] does not have, named if any catalog template has them */
function unknownEntries(
    values: Record<string, string>,
    known: Set<string>,
    list: (template: MappingCatalog["templates"][number]) => { id: string; name: string }[]
) {
    const named = new Map((props.catalog?.templates ?? []).flatMap(list).map((entry) => [entry.id, entry]));
    return Object.keys(values)
        .filter((id) => !known.has(id))
        .map((id) => named.get(id) ?? { id, name: `${id} (unknown)` });
}

/** The types or priorities of the mapped templates, then mapped ones no such template has */
function nativeEntries(kind: "type" | "priority") {
    const entries = vocabularyEntries(kind);
    const known = new Set(entries.map((entry) => entry.id));
    const values = profile.value?.vocabulary[kind].values ?? {};
    return [
        ...entries,
        ...unknownEntries(values, known, (template) => (kind == "type" ? template.types : template.priorities))
    ];
}

const unmappedPriorities = computed(() =>
    unmappedNativeValues(nativeValuesOf("priority"), profile.value?.vocabulary.priority.values ?? {})
);

/** New pairs of equal names; a status may stand for several states, a type or priority value for one entry only */
function missingPairs(kind: NativeValueKind): Record<string, string> {
    const p = profile.value;
    if (p == null) {
        return {};
    }
    const entries = kind == "state" ? mappedTemplates.value.flatMap((t) => t.states) : vocabularyEntries(kind);
    return pairByName(entries, nativeValuesOf(kind) ?? [], p.vocabulary[kind].values, kind != "state");
}

function applyPairs(kind: NativeValueKind) {
    if (props.readonly) {
        return;
    }
    let value: StoredSyncMapping = current.value;
    for (const [id, nativeValue] of Object.entries(missingPairs(kind))) {
        value = withMappingValue(value, ["vocabulary", kind, "values", id], nativeValue);
    }
    update(value);
}

const labelStyleItems = computed(() => {
    const scopes = props.capabilities?.exclusiveLabelScopes;
    return [
        { title: "Plain labels", value: "PLAIN" },
        {
            title:
                scopes == "DOUBLE_COLON"
                    ? "Scoped (workflow::todo)"
                    : scopes == "EXCLUSIVE_FLAG"
                      ? "Scoped (exclusive labels)"
                      : "Scoped (needs exclusive labels in the IMS)",
            value: "SCOPED"
        }
    ];
});

const scopeTrackables = computed(() => (props.catalog?.trackables ?? []).filter((trackable) => !trackable.primary));

const templateById = computed(() => new Map((props.catalog?.templates ?? []).map((t) => [t.id, t])));

const templateItems = computed(() =>
    (props.catalog?.templates ?? [])
        .filter((template) => !template.abstract)
        .map((template) => ({ title: template.name, value: template.id }))
);

const addableTemplates = computed(() =>
    (props.catalog?.templates ?? [])
        .filter((template) => !template.abstract && !(template.id in (profile.value?.templates.policies ?? {})))
        .map((template) => ({ title: template.name + (template.inUse ? " (in use)" : ""), value: template.id }))
);

const templatesWithoutPolicy = computed(() =>
    (props.catalog?.templates ?? []).filter(
        (template) => template.inUse && !(template.id in (profile.value?.templates.policies ?? {}))
    )
);

function addTemplate(id: string | null) {
    if (id == null) {
        return;
    }
    const mode = profile.value?.routing.components.carrier == "label" ? "PRIMARY" : "ALL";
    set(["templates", "policies", id], defaultTemplatePolicy(templateById.value.get(id), mode));
}

function vocabularyEntries(kind: "type" | "priority") {
    const entries = new Map<string, { id: string; name: string }>();
    for (const template of props.catalog?.templates ?? []) {
        if (!(template.id in (profile.value?.templates.policies ?? {}))) {
            continue;
        }
        for (const entry of kind == "type" ? template.types : template.priorities) {
            entries.set(entry.id, entry);
        }
    }
    return [...entries.values()];
}

const relationModeItems = [
    { title: "Off", value: "OFF", description: "Relations stay in Gropius (and the description section)" },
    {
        title: "All as one link",
        value: "ALL_AS_LINK",
        description: "Every relation between two synced issues becomes one native link per issue pair (iPraktikum)"
    },
    { title: "By type", value: "BY_TYPE", description: "Rules per relation type, e.g. depends on = blocked by" }
];

const linkKindItems = computed(() =>
    nativeLinkKinds
        .filter((kind) => kind != "OTHER")
        .map((kind) => {
            const supported = props.capabilities?.linkKinds == undefined || props.capabilities.linkKinds.includes(kind);
            return { title: supported ? kind : `${kind} (not supported by this IMS)`, value: kind };
        })
);

const relationTypeItems = computed(() => {
    const items = new Map<string, { title: string; value: string }>();
    for (const template of props.catalog?.templates ?? []) {
        for (const type of template.relationTypes) {
            items.set(type.id, { title: `${type.name} (${template.name})`, value: type.id });
        }
    }
    return [...items.values()];
});

function addRule() {
    const rules = [...(profile.value?.relations.byType ?? [])];
    rules.push({ type: relationTypeItems.value[0]?.value ?? "", native: "BLOCKS", reverse: false });
    set(["relations", "byType"], rules);
}

function removeRule(index: number) {
    const rules = [...(profile.value?.relations.byType ?? [])];
    rules.splice(index, 1);
    set(["relations", "byType"], rules);
}

const sectionItems = [
    {
        title: "On",
        value: "ON",
        description:
            "A collapsed, editable YAML block in the description carries the exact state, type, priority, fields, " +
            "assignments and relations"
    },
    { title: "Off", value: "OFF", description: "Exact values travel through labels and native fields only" }
];
</script>
<style scoped lang="scss">
@use "@/components/sync/layout";

.sync-mapping-input {
    max-width: 1000px;
}

/* the panels are nested, so their padding adds up */
@media #{layout.$narrow} {
    .sync-mapping-input :deep(:is(.v-expansion-panel-title, .v-expansion-panel-text__wrapper)) {
        padding-inline: 12px;
    }
}

.grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 12px;
}

.grid-3 {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 12px;
    margin-bottom: 8px;
}

.rule-row {
    display: grid;
    grid-template-columns: 2fr 1fr auto auto;
    gap: 12px;
    align-items: center;
    margin-bottom: 8px;

    @include layout.row;

    @media #{layout.$narrow} {
        grid-template-columns: minmax(0, 1fr) auto;

        > :nth-child(-n + 2) {
            grid-column: 1 / -1;
        }
    }
}

.shared-row {
    display: grid;
    grid-template-columns: minmax(140px, 1fr) minmax(160px, 1.2fr) minmax(140px, 1fr);
    column-gap: 12px;
    align-items: center;
    margin-bottom: 8px;

    @include layout.row;
}

.card-table {
    @include layout.card-table;
}

.label-cell {
    font-family: monospace;
}

.editor-link {
    color: rgb(var(--v-theme-primary));
}
</style>
