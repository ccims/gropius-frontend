<template>
    <div class="h-100 position-relative" @mousedown.capture="pressedButtons = false">
        <div :id="editorId" class="sprotty" />
        <!-- Beside the selected element, or on small screens at a fixed place that is always visible.
             The buttons act on click, so that holding one with a finger only shows its tooltip. The editor must not get
             the events before it, it would take them as a click beside the element and remove the buttons -->
        <Teleport
            v-if="selected?.contextMenu != undefined"
            :key="`${selected.id}-${mobile}`"
            :to="mobile ? `#${editorId}-toolbar` : `#${selected.contextMenu.containerId} .context-menu`"
        >
            <div
                class="context-menu"
                :class="mobile ? 'd-flex flex-row-reverse ga-2' : 'd-flex flex-column ga-2 ml-2'"
                @pointerdown="usesTouch = $event.pointerType != 'mouse'"
                @mousedown.stop.prevent="pressedButtons = true"
                @mouseup="keepSelection"
            >
                <template
                    v-if="
                        selected.contextMenu.data.type == 'component' || selected.contextMenu.data.type == 'interface'
                    "
                >
                    <SmallFAB
                        icon
                        color="primary-container"
                        :disabled="!selected.contextMenu.data.createRelation"
                        aria-label="Create relation"
                        @mousedown="!usesTouch && startRelation()"
                        @click="usesTouch && startRelation()"
                    >
                        <v-icon icon="mdi-arrow-top-right" />
                        <v-tooltip activator="parent">Create relation</v-tooltip>
                    </SmallFAB>
                </template>
                <template v-if="selected.contextMenu.data.type == 'component'">
                    <SmallFAB
                        icon
                        color="primary-container"
                        aria-label="Add interface"
                        @click="$emit('addInterface', selected.id)"
                    >
                        <v-icon icon="$interface" />
                        <v-tooltip activator="parent">Add interface</v-tooltip>
                    </SmallFAB>
                    <SmallFAB
                        icon
                        color="primary-container"
                        :disabled="!selected.contextMenu.data.remove"
                        aria-label="Remove component version from project"
                        @click="removeComponent(selected!.id)"
                    >
                        <v-icon icon="mdi-close" />
                        <v-tooltip activator="parent">Remove component version from project</v-tooltip>
                    </SmallFAB>
                </template>
                <template v-if="selected.contextMenu.data.type == 'relation'">
                    <SmallFAB
                        v-if="selected.contextMenu.data.propagates != undefined"
                        icon
                        color="primary-container"
                        :aria-label="propagationToggleText"
                        @click="$emit('togglePropagation', selected!.id)"
                    >
                        <v-icon
                            :icon="
                                selected.contextMenu.data.propagates
                                    ? 'mdi-transit-connection-variant'
                                    : 'mdi-transit-skip'
                            "
                        />
                        <v-tooltip activator="parent">{{ propagationToggleText }}</v-tooltip>
                    </SmallFAB>
                    <SmallFAB
                        icon
                        color="primary-container"
                        :disabled="!selected.contextMenu.data.delete"
                        aria-label="Delete relation"
                        @click="deleteRelation(selected!.id)"
                    >
                        <v-icon icon="mdi-close" />
                        <v-tooltip activator="parent">Delete relation</v-tooltip>
                    </SmallFAB>
                </template>
            </div>
        </Teleport>
        <div :id="`${editorId}-toolbar`" class="context-toolbar" />
        <div ref="overlay" class="position-absolute top-0 right-0 h-100 w-100 pa-3 pointer-events-none">
            <slot :mobile="mobile" />
        </div>
        <v-sheet
            v-if="connecting && usesTouch"
            class="connect-hint px-4 py-2"
            color="inverse-surface"
            rounded="lg"
            :elevation="4"
        >
            Tap the component or interface where the relation ends, or an empty place to cancel.
        </v-sheet>
        <!-- ConfirmationDialog uses its parent as activator, so it is wrapped to keep the editor itself from opening it -->
        <div class="d-none">
            <ConfirmationDialog
                v-model="confirmationDialog"
                :title="confirmation?.title ?? ''"
                :message="confirmation?.message ?? ''"
                :confirm-text="confirmation?.confirmText"
                @confirm="confirmation?.action()"
            />
        </div>
    </div>
</template>
<script setup lang="ts">
import "reflect-metadata";
import {
    type Graph,
    type GraphLayout,
    GraphModelSource,
    type SelectedElement,
    createContainer,
    type CreateRelationContext
} from "@gropius/graph-editor";
import { TYPES } from "sprotty";
import { type PropType, computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue";
import { v4 as uuidv4 } from "uuid";
import { useDisplay } from "vuetify";
import ConfirmationDialog from "./dialog/ConfirmationDialog.vue";

export type ContextMenuData =
    | {
          type: "component";
          remove: boolean;
          createRelation: boolean;
      }
    | {
          type: "interface";
          createRelation: boolean;
      }
    | {
          type: "relation";
          delete: boolean;
          /** Whether the current issue propagates over the relation, not set if it cannot or if there is none */
          propagates?: boolean;
      };

const props = defineProps({
    graph: {
        type: Object as PropType<Graph>,
        required: true
    },
    layout: {
        type: Object as PropType<GraphLayout>,
        required: true
    }
});

const localLayout = ref<GraphLayout>(props.layout);

const emit = defineEmits<{
    (event: "update:layout", value: GraphLayout): void;
    (event: "update:selected", value: SelectedElement<ContextMenuData> | undefined): void;
    (event: "removeComponent", value: string): void;
    (event: "createRelation", value: CreateRelationContext): void;
    (event: "deleteRelation", value: string): void;
    (event: "addInterface", value: string): void;
    (event: "togglePropagation", value: string): void;
    (event: "navigateTo", value: string): void;
}>();

const { mobile } = useDisplay();
/** Whether the context menu was last used with a finger or a pen: there it is not possible to drag out of a button */
const usesTouch = ref(false);
/** Whether the end of a new relation has to be chosen */
const connecting = ref(false);

class ModelSource extends GraphModelSource {
    protected override handleCreateRelation(context: CreateRelationContext): void {
        emit("createRelation", context);
    }

    protected override connectingChanged(newValue: boolean): void {
        connecting.value = newValue;
    }

    protected override layoutUpdated(partialUpdate: GraphLayout, resultingLayout: GraphLayout): void {
        localLayout.value = resultingLayout;
        emit("update:layout", resultingLayout);
    }

    protected override handleSelectionChanged(selectedElements: SelectedElement<any>[]): void {
        selecteds.value = selectedElements;
    }

    protected override navigateToElement(element: string): void {
        emit("navigateTo", element);
    }
}

const editorId = ref(`graph-editor-${uuidv4()}`);
const modelSource = shallowRef<ModelSource | undefined>();
const selecteds = ref<SelectedElement<ContextMenuData>[]>([]);
const selected = computed(() => {
    if (selecteds.value.length == 1) {
        return selecteds.value[0];
    } else {
        return undefined;
    }
});

const propagationToggleText = computed(() => {
    const data = selected.value?.contextMenu?.data;
    return data?.type == "relation" && data.propagates
        ? "Do not propagate over this relation"
        : "Propagate over this relation";
});

function startRelation() {
    modelSource.value!.startRelation(selected.value!.id);
}

/** Whether the mouse was last pressed on the context menu */
const pressedButtons = ref(false);

/** What was dragged in the editor or out of a button ends there, also if the mouse is released on a button */
function keepSelection(event: MouseEvent) {
    if (pressedButtons.value && !connecting.value) {
        event.stopPropagation();
    }
}

interface Confirmation {
    title: string;
    message: string;
    confirmText: string;
    action: () => void;
}

const confirmationDialog = ref(false);
/** What the dialog asks for, kept while the dialog closes */
const confirmation = shallowRef<Confirmation>();

/** Asks before the action when a finger is used, as it hits the wrong button more easily than a mouse */
function confirmTouch(value: Confirmation) {
    if (usesTouch.value) {
        confirmation.value = value;
        confirmationDialog.value = true;
    } else {
        value.action();
    }
}

/** The name of a component version or an interface */
function nameOf(id: string): string {
    const element = props.graph.components
        .flatMap((component) => [component, ...component.interfaces])
        .find((element) => element.id == id);
    return [element?.name, element?.version].filter(Boolean).join(" ");
}

function removeComponent(id: string) {
    confirmTouch({
        title: "Remove component version?",
        message: `Are you sure you want to remove ${nameOf(id)} from the project?`,
        confirmText: "Remove",
        action: () => emit("removeComponent", id)
    });
}

function deleteRelation(id: string) {
    const relation = props.graph.relations.find((relation) => relation.id == id);
    confirmTouch({
        title: "Delete relation?",
        message: `Are you sure you want to delete the relation "${relation?.name}" from ${nameOf(relation?.start ?? "")} to ${nameOf(relation?.end ?? "")}?`,
        confirmText: "Delete",
        action: () => emit("deleteRelation", id)
    });
}

const overlay = useTemplateRef("overlay");

/**
 * Shows the components and interfaces in the part of the graph that is not covered by a panel
 *
 * @param keepZoom only moves the graph, and only if they are not visible yet
 */
async function reveal(ids: Iterable<string>, keepZoom = false) {
    await nextTick();
    const { clientWidth, clientHeight } = overlay.value!;
    const area = { x: 0, y: 0, width: clientWidth, height: clientHeight };
    const panel = overlay.value!.querySelector<HTMLElement>("[data-graph-panel]");
    if (panel != undefined) {
        // the position without the transition when it is opened
        if (panel.offsetLeft > 0) {
            // with space for the context menu, which is on the right of an element
            area.width = panel.offsetLeft - 50;
        } else {
            area.height = panel.offsetTop;
        }
    }
    await modelSource.value!.reveal(ids, area, keepZoom);
}

defineExpose({ reveal });

watch(selected, () => {
    emit("update:selected", selected.value);
});

onMounted(async () => {
    const container = createContainer(editorId.value);
    container.bind(ModelSource).toSelf().inSingletonScope();
    container.bind(TYPES.ModelSource).toService(ModelSource);
    modelSource.value = container.get(ModelSource);
    modelSource.value!.updateGraph({ graph: props.graph, layout: props.layout, fitToBounds: false });
    modelSource.value!.updateGraph({ graph: props.graph, layout: props.layout, fitToBounds: true });
});

watch(
    () => props.graph,
    () => {
        modelSource.value!.updateGraph({ graph: props.graph, fitToBounds: false });
    }
);
watch(
    () => props.layout,
    () => {
        if (props.layout != localLayout.value) {
            modelSource.value!.updateGraph({ layout: props.layout, fitToBounds: true });
        }
    }
);
</script>
<style scoped>
.context-menu {
    pointer-events: all;
}

.pointer-events-none {
    pointer-events: none;
}

.context-toolbar {
    position: absolute;
    right: calc(var(--graph-right-inset, 0px) + 12px);
    bottom: calc(var(--graph-bottom-inset, 0px) + 12px);
    transition: bottom 0.2s;
}

/* the size of a small FAB is for a mouse */
.context-toolbar :deep(.v-btn) {
    width: 48px !important;
    height: 48px !important;
}

.connect-hint {
    position: absolute;
    left: 50%;
    bottom: calc(var(--graph-bottom-inset, 0px) + 72px);
    transform: translateX(-50%);
    width: max-content;
    max-width: calc(100% - 24px);
    /* the end of the relation may be beneath */
    pointer-events: none;
}

/* Sprotty */
:deep(.sprotty) {
    display: flex;
    height: 100%;
}

:deep(.sprotty svg) {
    width: 100%;
    flex: 1;
    border-style: none;
    border-width: 0px;
    outline: none;
    touch-action: none;
    --diagram-grid: rgba(var(--v-theme-on-surface), 0.45);
    --background-overlay-color: rgba(var(--v-theme-surface), 0.6);
    --shape-stroke-color: rgb(var(--v-theme-on-surface));
    --version-chip-background: rgb(var(--v-theme-primary-container));
    --version-chip-color: rgb(var(--v-theme-on-primary-container));
    --selected-shape-stroke-color: rgb(var(--v-theme-primary));
    --selected-shape-fill-color: rgba(var(--v-theme-primary), 0.4);
    --issue-closed-color: rgb(var(--v-theme-issue-closed));
    --issue-open-color: rgb(var(--v-theme-issue-open));
    --issue-relation-stroke-color: rgba(var(--v-theme-on-surface), 0.4);
    --highlight-stroke-color: rgb(var(--v-theme-primary));
    --highlight-fill-color: rgba(var(--v-theme-primary), 0.4);
    --highlight-source-color: rgba(var(--v-theme-primary), 0.55);
    --highlight-reached-color: rgba(var(--v-theme-error), 0.45);
    --highlight-inactive-color: rgba(var(--v-theme-on-surface), 0.45);
}
</style>
