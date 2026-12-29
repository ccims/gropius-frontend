<template>
    <DetailCompartment name="Sync scope">
        <div v-if="scope == undefined" class="text-medium-emphasis">Loading...</div>
        <template v-else>
            <div class="scope-grid">
                <div class="text-medium-emphasis">Primary</div>
                <div>
                    <v-chip size="small" :prepend-icon="kindIcon(scope.primary.kind)">{{ scope.primary.name }}</v-chip>
                </div>
                <div class="text-medium-emphasis">
                    Also synced
                    <HelpTip class="ml-1">
                        The issues of these are exported here, too. To add one, you need MANAGE_IMS on the trackable of
                        this IMS project, and MANAGE_IMS and EXPORT_ISSUES on the one you add. New components are only
                        proposed.
                    </HelpTip>
                </div>
                <div class="chips d-flex flex-wrap ga-1">
                    <v-chip
                        v-for="trackable in scope.scope"
                        :key="trackable.id"
                        size="small"
                        :prepend-icon="kindIcon(trackable.kind)"
                        :closable="canRemove(trackable)"
                        :disabled="busy"
                        @click:close="pendingRemove = trackable"
                    >
                        {{ trackable.name }}
                    </v-chip>
                    <span v-if="scope.scope.length == 0" class="text-medium-emphasis">Nothing else</span>
                    <span v-if="hiddenCount > 0" class="text-caption text-medium-emphasis">
                        and {{ hiddenCount }} you cannot see
                    </span>
                </div>
                <template v-if="scope.candidates.length > 0">
                    <div class="text-medium-emphasis">Proposed</div>
                    <div>
                        <div class="chips d-flex flex-wrap ga-1 mb-2">
                            <v-chip
                                v-for="candidate in scope.candidates"
                                :key="candidate.id"
                                size="small"
                                variant="outlined"
                                :prepend-icon="canAdd(candidate) ? 'mdi-plus' : 'mdi-lock-outline'"
                                :disabled="busy || !canAdd(candidate)"
                                @click="add([candidate])"
                            >
                                {{ candidate.name }}
                                <v-tooltip activator="parent" location="bottom" max-width="300">
                                    {{
                                        canAdd(candidate)
                                            ? "Add this component: its issues are synced to the IMS project"
                                            : "Needs MANAGE_IMS and EXPORT_ISSUES on this component, and MANAGE_IMS on the IMS project's trackable"
                                    }}
                                </v-tooltip>
                            </v-chip>
                        </div>
                        <DefaultButton
                            v-if="addable.length > 1"
                            size="small"
                            variant="tonal"
                            prepend-icon="mdi-plus-box-multiple-outline"
                            :disabled="busy"
                            @click="add(addable)"
                        >
                            Add all components of this project ({{ addable.length }})
                        </DefaultButton>
                    </div>
                </template>
            </div>
            <v-alert
                v-for="(failure, index) in failures"
                :key="index"
                type="error"
                variant="tonal"
                density="compact"
                class="mt-3"
                closable
                @click:close="failures.splice(index, 1)"
            >
                {{ failure }}
            </v-alert>
        </template>
        <v-dialog
            :model-value="pendingRemove != undefined"
            max-width="520"
            @update:model-value="pendingRemove = undefined"
        >
            <v-card :title="`Remove ${pendingRemove?.name} from the sync scope?`">
                <v-card-text>
                    Its issues keep their native copies, but the sync stops updating them (out of scope) unless they are
                    also on another trackable of this IMS project. Adding it again resumes them.
                </v-card-text>
                <v-card-actions>
                    <v-spacer />
                    <DefaultButton variant="text" @click="pendingRemove = undefined">Cancel</DefaultButton>
                    <DefaultButton @click="remove(pendingRemove!)">Remove</DefaultButton>
                </v-card-actions>
            </v-card>
        </v-dialog>
    </DetailCompartment>
</template>
<script lang="ts" setup>
import HelpTip from "@/components/HelpTip.vue";
import DetailCompartment from "@/components/DetailCompartment.vue";
import {
    addTrackableToSyncScope,
    removeTrackableFromSyncScope,
    syncErrorMessage,
    type SyncScopeCandidate,
    type SyncScopeTrackable,
    type SyncScopeView
} from "@/util/sync/syncApi";
import { computed, ref, type PropType } from "vue";

const props = defineProps({
    imsProjectId: {
        type: String,
        required: true
    },
    scope: {
        type: Object as PropType<SyncScopeView>,
        required: false
    }
});

const emit = defineEmits<{
    (event: "changed"): void;
}>();

const busy = ref(false);
const pendingRemove = ref<SyncScopeTrackable>();
const failures = ref<string[]>([]);

const hiddenCount = computed(() => Math.max(0, (props.scope?.scopeCount ?? 0) - (props.scope?.scope.length ?? 0)));

function kindIcon(kind: string): string {
    return kind == "Project" ? "mdi-folder-outline" : "mdi-puzzle-outline";
}

function canAdd(candidate: SyncScopeCandidate): boolean {
    return !!props.scope?.primary.manageIMS && candidate.manageIMS && candidate.exportIssues;
}

function canRemove(trackable: SyncScopeTrackable): boolean {
    return !!props.scope?.primary.manageIMS || trackable.manageIMS;
}

const addable = computed(() => (props.scope?.candidates ?? []).filter(canAdd));

async function add(candidates: SyncScopeCandidate[]) {
    busy.value = true;
    try {
        // one mutation per trackable: each is permission-checked on its own
        for (const candidate of candidates) {
            try {
                await addTrackableToSyncScope(props.imsProjectId, candidate.id);
            } catch (error) {
                console.error(error);
                failures.value.push(`Could not add ${candidate.name}: ${syncErrorMessage(error)}`);
            }
        }
    } finally {
        busy.value = false;
        emit("changed");
    }
}

async function remove(trackable: SyncScopeTrackable) {
    pendingRemove.value = undefined;
    busy.value = true;
    try {
        await removeTrackableFromSyncScope(props.imsProjectId, trackable.id);
    } catch (error) {
        console.error(error);
        failures.value.push(`Could not remove ${trackable.name}: ${syncErrorMessage(error)}`);
    } finally {
        busy.value = false;
        emit("changed");
    }
}
</script>
<style scoped lang="scss">
@use "@/styles/layout";
@use "@/styles/breakpoints";

.scope-grid {
    display: grid;
    grid-template-columns: max-content 1fr;
    column-gap: 24px;
    row-gap: 12px;
    align-items: start;
    max-width: 900px;

    @include layout.facts;
}

/* room for a finger to hit the right one */
@media #{breakpoints.$mobile} {
    .chips {
        gap: 8px;

        .v-chip {
            min-height: 36px;
        }
    }
}
</style>
