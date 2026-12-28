<template>
    <div>
        <task-lists
            sortable
            :disabled="!editable"
            @task-lists-move="handleTaskListsMove($event.detail)"
            @task-lists-check="handleTaskListsCheck($event.detail)"
        >
            <div
                ref="mdEditorContainer"
                :class="{ 'reorder-by-touch': !canHover }"
                @dragover="onDragOver"
                @drop.capture="onDrop"
                @click="openTaskMenu"
            >
                <MdEditor
                    v-if="editMode"
                    :key="offerUpload ? 'upload' : 'no-upload'"
                    ref="mdEditorRef"
                    class="editor"
                    v-model="model"
                    language="en-US"
                    :theme="theme.current.value.dark ? 'dark' : 'light'"
                    preview-theme="github"
                    :data-code-theme="theme.current.value.dark ? 'dark' : 'light'"
                    :code-foldable="false"
                    :toolbars="toolbars"
                    :no-upload-img="!offerUpload"
                    @update:model-value="handleModelUpdate"
                    @onUploadImg="onUploadImg"
                />
                <MdPreview
                    v-else
                    v-model="model"
                    language="en-US"
                    :theme="theme.current.value.dark ? 'dark' : 'light'"
                    preview-theme="github"
                    :data-code-theme="theme.current.value.dark ? 'dark' : 'light'"
                    :code-foldable="false"
                />
            </div>
        </task-lists>
        <!-- dragging needs a mouse -->
        <v-menu v-model="taskMenuOpen" :target="movedTask?.handle" location="bottom end">
            <v-list rounded="lger" class="pa-2" bg-color="surface-elevated-3">
                <v-list-item
                    v-for="move in taskMoves"
                    :key="move.title"
                    :title="move.title"
                    :prepend-icon="move.icon"
                    @click="moveTask(move.index)"
                />
            </v-list>
        </v-menu>
        <div v-for="upload in uploads.values()" :key="upload.id" class="attachment-upload" role="status">
            <span class="text-ellipsis">Uploading {{ upload.name }}</span>
            <v-progress-linear
                :model-value="upload.progress * 100"
                :indeterminate="upload.progress >= 1"
                color="primary"
                rounded
                :aria-label="`Uploading ${upload.name}`"
            />
            <v-btn
                icon="mdi-close"
                variant="text"
                size="x-small"
                :aria-label="`Cancel uploading ${upload.name}`"
                @click="upload.cancel()"
            />
        </div>
    </div>
</template>
<script setup lang="ts">
import { MdEditor, MdPreview, type ToolbarNames } from "md-editor-v3";
import { computed, nextTick, ref, shallowRef, watch } from "vue";
import type { EditorView } from "@codemirror/view";
import "@github/task-lists-element";
import { useDisplay, useTheme } from "vuetify";
import { useAppStore } from "@/store/app";
import { useResizeObserver } from "@vueuse/core";
import { pushErrorMessage } from "@/util/withErrorMessage";
import { useCanHover } from "@/util/useCanHover";
import { attachmentLimits, loadAttachmentLimits } from "@/util/attachments/attachmentApi";
import { useAttachmentImages } from "@/util/attachments/attachmentImages";
import { useAttachmentUploads } from "@/util/attachments/attachmentUploads";

type ListItemPos = [number, number];

interface SourceRange {
    start: number;
    end: number;
}

const theme = useTheme();
const { mobile } = useDisplay();
const canHover = useCanHover();
const store = useAppStore();

const model = defineModel({
    type: String,
    default: ""
});

/** True while images are being uploaded. The text must not be saved then, their references are not in it yet */
const uploading = defineModel<boolean>("uploading", { default: false });

const props = defineProps({
    editMode: {
        type: Boolean,
        required: true
    },
    editable: {
        type: Boolean,
        required: true
    },
    /** False for texts that do not belong to an issue: nobody else could see an image uploaded there */
    allowUpload: {
        type: Boolean,
        default: true
    }
});

const mdEditorContainer = ref<HTMLElement>();
const mdEditorRef = ref<any>();
const lastRerender = ref(Date.now());
const lastUpdateTime = ref(Date.now());
const containerWidth = ref(0);

useResizeObserver(mdEditorContainer, (entries) => {
    const width = entries[0]?.contentRect.width ?? 0;
    // hidden elements have no width, that says nothing about the room there is
    if (width > 0) {
        containerWidth.value = width;
    }
});

useAttachmentImages(mdEditorContainer);
const { uploads, uploading: hasUploads, upload } = useAttachmentUploads();
watch(hasUploads, (value) => (uploading.value = value), { flush: "sync" });

const offerUpload = computed(() => props.allowUpload && attachmentLimits.value !== null);
watch(
    () => props.editMode && props.allowUpload,
    (needed) => {
        if (needed) {
            loadAttachmentLimits();
        }
    },
    { immediate: true }
);

const isNarrow = computed(() => containerWidth.value > 0 && containerWidth.value < 500);

// the text and its preview only fit next to each other if there is enough room, also in an editor that appears later
watch(
    [mdEditorRef, isNarrow],
    ([editor, narrow], [, wasNarrow]) => {
        if (editor && narrow) {
            editor.togglePreview(false);
        } else if (editor && wasNarrow) {
            editor.togglePreview(true);
            editor.togglePreviewOnly(false);
        }
    },
    { flush: "post" }
);

const toolbars = computed<ToolbarNames[]>(() => {
    const items: ToolbarNames[] = [];

    items.push(
        "bold",
        "underline",
        "italic",
        "strikeThrough",
        "-",
        "title",
        "quote",
        "unorderedList",
        "orderedList",
        "task"
    );

    // on small screens the toolbar scrolls by touch
    if (containerWidth.value >= 710 || mobile.value) {
        items.push("-", "codeRow", "code", "link", "image", "table", "mermaid", "katex");
    } else {
        items.push("image");
    }

    if (containerWidth.value >= 500) {
        items.push("=", "prettier", "preview", "previewOnly");
    } else {
        items.unshift("previewOnly", "=");
    }

    return items;
});

async function handleModelUpdate() {
    const now = Date.now();
    const timeSinceLastUpdate = now - lastUpdateTime.value;

    lastUpdateTime.value = now;

    if (timeSinceLastUpdate >= 500) {
        if (mdEditorRef.value) {
            await nextTick();
            mdEditorRef.value.rerender();
            lastRerender.value = now;
        }
    }
}

/** Paste, the file picker and the crop dialog end here, dropped files in `onDrop` */
function onUploadImg(files: (File | null)[]) {
    // The dialog closes itself only when it gets addresses, and inserting these would replace what is selected.
    // It is not inside this component, but there is only one open at a time
    document
        .querySelectorAll<HTMLElement>(".md-editor-modal-clip .md-editor-modal-close")
        .forEach((button) => button.click());
    uploadFiles(files.filter((file) => file != null));
}

function uploadFiles(files: File[], position?: number) {
    const view: EditorView | undefined = mdEditorRef.value?.getEditorView();
    if (view == undefined) {
        return;
    }
    if (files.length == 0) {
        pushErrorMessage("Only images can be added to the text.");
    } else if (!props.allowUpload) {
        pushErrorMessage("Images cannot be uploaded here. Use the address of an image instead.");
    } else if (attachmentLimits.value === null) {
        pushErrorMessage("Images cannot be uploaded, this Gropius installation has no storage for them.");
    } else {
        upload(view, files, position ?? view.state.selection.main.to);
    }
}

function hasFiles(event: DragEvent): boolean {
    return props.editMode && (event.dataTransfer?.types.includes("Files") ?? false);
}

/** Without this the browser would open a file that is dropped next to the text, and leave the page */
function onDragOver(event: DragEvent) {
    if (hasFiles(event)) {
        event.preventDefault();
    }
}

/** Runs before the editor itself sees the event */
function onDrop(event: DragEvent) {
    const view: EditorView | undefined = mdEditorRef.value?.getEditorView();
    if (!hasFiles(event) || view == undefined) {
        return;
    }
    const inText = view.contentDOM.contains(event.target as Node);
    const files = Array.from(event.dataTransfer!.files);
    const images = files.filter((file) => file.type.startsWith("image/"));
    if (inText && images.length == 0 && files.some((file) => file.type.startsWith("text/"))) {
        // the editor inserts the content of text files
        return;
    }
    event.preventDefault();
    const position = inText ? view.posAtCoords({ x: event.clientX, y: event.clientY }, false) : undefined;
    uploadFiles(images, position);
}

const lines = computed(() => {
    return model.value.split("\n");
});

function handleTaskListsMove({ src, dst }: { src: [number, number]; dst: [number, number] }) {
    try {
        const newValue = moveItem(src, dst, lines.value);
        model.value = newValue;
    } catch (e) {
        store.pushError("Failed to move item");
        console.error(e);
    }
}

interface MovedTask {
    handle: HTMLElement;
    item: HTMLElement;
    index: number;
    /** How many items the list has */
    count: number;
}

const movedTask = shallowRef<MovedTask>();
const taskMenuOpen = ref(false);

const taskMoves = computed(() => {
    if (movedTask.value == undefined) {
        return [];
    }
    const { index, count } = movedTask.value;
    return [
        { title: "Move to top", icon: "mdi-arrow-collapse-up", index: 0, shown: index > 1 },
        { title: "Move up", icon: "mdi-arrow-up", index: index - 1, shown: index > 0 },
        { title: "Move down", icon: "mdi-arrow-down", index: index + 1, shown: index < count - 1 },
        { title: "Move to bottom", icon: "mdi-arrow-collapse-down", index: count - 1, shown: index < count - 2 }
    ].filter((move) => move.shown);
});

/** Without a mouse the handle of a task opens a menu, see the styles for when it is visible */
function openTaskMenu(event: MouseEvent) {
    const handle = (event.target as Element).closest<HTMLElement>(".task-list-item.enabled > .handle");
    const item = handle?.parentElement;
    if (canHover.value || handle == undefined || item?.parentElement == undefined) {
        return;
    }
    const items = Array.from(item.parentElement.children);
    movedTask.value = { handle, item, index: items.indexOf(item), count: items.length };
    taskMenuOpen.value = true;
}

/** Does what the task lists element does when an item is dropped: it moves the item, and then reports where it was */
function moveTask(index: number) {
    const { item, index: oldIndex } = movedTask.value!;
    const list = item.parentElement!;
    const listIndex = getLists().indexOf(list);
    const other = list.children[index];
    if (index > oldIndex) {
        other.after(item);
    } else {
        other.before(item);
    }
    handleTaskListsMove({ src: [listIndex, oldIndex], dst: [listIndex, index > oldIndex ? index + 1 : index] });
}

function handleTaskListsCheck({ position, checked }: { position: [number, number]; checked: boolean }) {
    try {
        const newValue = toggleTaskListItem(position, checked, lines.value);
        model.value = newValue;
    } catch (e) {
        console.error("Failed to toggle task list item:", e);
    }
}

function toggleTaskListItem(position: ListItemPos, checked: boolean, source: string[]): string {
    const range = getSourceRange(position, source);
    const lineIndex = range.start;
    const line = source[lineIndex];

    const taskListPattern = /^(\s*)([-*+])\s+\[([ x])\]\s+(.*)$/;
    const match = line.match(taskListPattern);

    if (!match) {
        throw new Error("Line is not a valid task list item");
    }

    const [, indentation, marker, , content] = match;
    const newCheckState = checked ? "x" : " ";
    const newLine = `${indentation}${marker} [${newCheckState}] ${content}`;

    const newSource = [...source];
    newSource[lineIndex] = newLine;

    return newSource.join("\n");
}

function moveItem(src: ListItemPos, dest: ListItemPos, source: string[]): string {
    const { src: srcRange, dest: destRange } = extractListItem(src, dest, source);
    const srcIndentation = calculateIndentation(source[srcRange.start]);
    const destIndentation = calculateIndentation(source[destRange.start]);
    const srcText = source.slice(srcRange.start, srcRange.end).join("\n");
    const indentedSrcText = changeIndentation(srcText, destIndentation - srcIndentation);
    const destLine = calculateDestLine(src, dest, source);
    const transformedText = transformText(source, indentedSrcText, srcRange, destLine);
    return transformedText;
}

function calculateDestLine(src: ListItemPos, dest: ListItemPos, source: string[]): number {
    const [ulIndex, liIndex] = dest;
    if (liIndex === 0) {
        const liAfter = getSourceRange([ulIndex, 1], source);
        return liAfter.start;
    } else {
        let afterLiIndex = liIndex - 1;
        if (src[0] === ulIndex && src[1] < liIndex) {
            afterLiIndex--;
        }
        const liBefore = getSourceRange([ulIndex, afterLiIndex], source);
        return liBefore.end;
    }
}

function transformText(source: string[], text: string, srcRange: SourceRange, destLine: number): string {
    const beforeSrc = source.slice(0, srcRange.start);
    const afterSrc = source.slice(srcRange.end);

    const sourceAfterRemoval = [...beforeSrc, ...afterSrc];

    let adjustedDestLine = destLine;
    if (destLine > srcRange.start) {
        adjustedDestLine = destLine - (srcRange.end - srcRange.start);
    }

    const result = [
        ...sourceAfterRemoval.slice(0, adjustedDestLine),
        text,
        ...sourceAfterRemoval.slice(adjustedDestLine)
    ];

    return result.join("\n");
}

function calculateIndentation(source: string): number {
    let indentation = 0;
    for (let i = 0; i < length; i++) {
        const char = source[i];
        if (char === "\t") {
            indentation += 4;
        } else if (char === " ") {
            indentation++;
        } else if (/^[^\s]$/.test(char)) {
            break;
        }
    }
    return indentation;
}

function extractListItem(
    src: ListItemPos,
    dest: ListItemPos,
    source: string[]
): {
    src: SourceRange;
    dest: SourceRange;
} {
    let [ulIndex, liIndex] = dest;
    if (src[0] === ulIndex && src[1] < liIndex) {
        liIndex--;
    }
    const srcPos = getSourceRange([ulIndex, liIndex], source);
    let destPos: SourceRange;
    if (liIndex === 0) {
        destPos = getSourceRange([ulIndex, 1], source);
    } else {
        let afterLiIndex = liIndex - 1;
        if (src[0] === ulIndex && src[1] < liIndex) {
            afterLiIndex--;
        }
        destPos = getSourceRange([ulIndex, afterLiIndex], source);
    }
    return {
        src: srcPos,
        dest: destPos
    };
}

function changeIndentation(text: string, indentationDiff: number): string {
    const lines = text.split("\n");
    if (indentationDiff >= 0) {
        return lines
            .map((line) => {
                if (line == "") {
                    return "";
                }
                return " ".repeat(indentationDiff) + line;
            })
            .join("\n");
    } else {
        return removeIndentation(lines, -indentationDiff);
    }
}

function removeIndentation(lines: string[], diff: number): string {
    return lines
        .map((line) => {
            let currentIndentation = 0;
            let startPos = 0;
            for (let i = 0; i < line.length; i++) {
                let additionalIndentation = 0;
                if (line[i] === " ") {
                    additionalIndentation = 1;
                } else if (line[i] === "\t") {
                    additionalIndentation = 4;
                } else {
                    break;
                }
                if (currentIndentation + additionalIndentation <= diff) {
                    currentIndentation += additionalIndentation;
                    startPos++;
                } else {
                    break;
                }
            }
            return line.slice(startPos);
        })
        .join("\n");
}

/** All lists in the order in which the task lists element counts them */
function getLists(): HTMLElement[] {
    return Array.from(mdEditorContainer.value!.querySelectorAll<HTMLElement>("ol, ul"));
}

function getListItem(listItemPos: ListItemPos): HTMLLIElement {
    const [ulIndex, liIndex] = listItemPos;
    const lists = getLists();

    if (ulIndex < 0 || ulIndex >= lists.length) {
        throw new Error("Invalid UL index");
    }

    const targetUl = lists[ulIndex];
    const allLis = targetUl.querySelectorAll(":scope > li");

    if (liIndex < 0 || liIndex >= allLis.length) {
        throw new Error("Invalid LI index");
    }

    return allLis[liIndex] as HTMLLIElement;
}

function getSourceRange(listItemPos: ListItemPos, source: string[]): SourceRange {
    const li = getListItem(listItemPos);
    let end = Number(li.dataset.lineEnd);
    while (source[end - 1].trim() === "") {
        end--;
    }
    return {
        start: Number(li.dataset.line),
        end: end
    };
}
</script>
<style lang="scss">
@use "sass:meta";
@use "@/styles/breakpoints";

*[data-code-theme="dark"] {
    @include meta.load-css("highlight.js/styles/github-dark.css");
}
*[data-code-theme="light"] {
    @include meta.load-css("highlight.js/styles/github.css");
}

.md-editor {
    --md-color: rgb(var(--v-theme-on-surface));
    --md-bk-color: transparent;
    --md-border-color: rgb(var(--v-theme-outline-variant));
    --md-scrollbar-bg-color: transparent;
    --md-bk-color-outstand: rgb(var(--v-theme-primary-container));
    border: none;

    .md-editor-dropdown-overlay {
        background: rgb(var(--v-theme-surface-container-low));
    }
}

.md-editor div.github-theme {
    --md-theme-code-before-bg-color: rgb(var(--v-theme-surface-elevated-2));
}

.md-editor.editor {
    height: max(300px, 30vh);
}

// The label of a field around the editor is in its first line while it is empty
.markdown-field .v-label.v-field-label {
    top: 65px;
}

.md-editor .md-editor-resize-operate {
    border-left: 1px solid var(--md-border-color);
}

.md-editor-code-flag {
    visibility: hidden;
}

.md-editor-preview .md-editor-code pre code {
    border-radius: var(--md-theme-code-block-radius) !important;
}

.md-editor-code-head {
    position: absolute !important;
    right: 0;
    width: unset !important;
}

.attachment-upload {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: 12px;
    padding: 4px 12px;
}

.attachment-upload-place {
    margin: 0 2px;
    padding: 0 6px;
    border-radius: 4px;
    color: rgb(var(--v-theme-on-secondary-container));
    background: rgb(var(--v-theme-secondary-container));
}

// on top of an enlarged image, whatever its colors are
.attachment-page-link {
    position: fixed;
    top: max(12px, env(safe-area-inset-top));
    right: max(12px, env(safe-area-inset-right));
    z-index: 100002;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    color: white;
    background: rgba(0, 0, 0, 0.6);
    font-size: 24px;
    text-decoration: none;
}

.md-editor-preview {
    font-family: "Roboto", sans-serif !important;

    img[data-attachment-state="loading"] {
        min-width: 120px;
        min-height: 80px;
        border-radius: 8px;
        color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
        background: rgba(var(--v-theme-on-surface), 0.08);
        // there is nothing to enlarge yet
        pointer-events: none;
    }

    .attachment-problem {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px 8px;
        padding: 8px 12px;
        border: 1px dashed rgb(var(--v-theme-outline));
        border-radius: 8px;
        color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));

        button {
            padding: 0;
            border: none;
            background: none;
            color: rgb(var(--v-theme-primary));
            text-decoration: underline;
        }
    }

    h1 {
        font-weight: 400 !important;
    }
    h2 {
        font-weight: 450 !important;
    }
    h3,
    h4,
    h5,
    h6 {
        font-weight: 500 !important;
    }

    & > *:first-child {
        margin-top: 0 !important;
    }

    & > *:last-child {
        margin-bottom: 0 !important;
    }

    .contains-task-list {
        padding: 0 !important;

        .task-list-item {
            padding: 2px 15px 2px 42px;
            margin-right: -15px;
            margin-left: -15px;

            .handle {
                display: none;
            }

            &.hovered .handle {
                display: block;
                float: left;
                width: 20px;
                padding: 2px 0 0 2px;
                margin-left: -43px;

                .drag-handle {
                    fill: var(--md-theme-color);
                }
            }
        }
        li:not(.task-list-item) {
            margin-left: 24px;
        }
    }
}

@media #{breakpoints.$mobile}, (pointer: coarse) {
    // the toolbar is higher
    .markdown-field .v-label.v-field-label {
        top: 87px;
    }

    .md-editor-toolbar-item {
        justify-content: center;
        min-width: 44px;
        height: 44px;
        margin-inline: 0 !important;
    }

    .md-editor-copy-button {
        padding: 12px !important;
    }

    .md-editor-preview .task-list-item-checkbox {
        width: 20px;
        height: 20px;
        position: relative;
        z-index: 1;
        vertical-align: text-bottom;

        // the text has no label, so only the box itself reacts
        &::after {
            content: "";
            position: absolute;
            inset: -13px;
        }
    }

    .md-editor-preview .task-list-item {
        min-height: 46px;
        align-content: center;
    }
}

// Next to the text instead of the checkbox, there both fit for a finger
.reorder-by-touch .md-editor-preview .contains-task-list .task-list-item.enabled:has(> .handle) {
    position: relative;
    padding-right: 44px;

    > .handle {
        position: absolute;
        top: 0;
        right: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        float: none;
        width: 44px;
        height: 46px;
        margin: 0;
        padding: 0;

        .drag-handle {
            transform: scale(1.4);
            fill: var(--md-theme-color);
        }
    }
}

@media #{breakpoints.$mobile} {
    // the table picker would leave the editor if its button is close to the edge
    .md-editor-dropdown:has(.md-editor-table-shape) {
        right: 0;
        left: auto !important;
    }

    // leaves room for the on-screen keyboard
    .md-editor.editor {
        height: clamp(160px, calc(var(--visual-viewport-height, 100dvh) / 2), 400px);
    }

    // what is wider than the text scrolls on its own, words and numbers stay in one piece
    .md-editor-preview {
        word-break: normal !important;
        overflow-wrap: anywhere;

        table {
            display: block;
            width: max-content !important;
            max-width: 100%;
            overflow-x: auto;
            word-break: normal;

            th,
            td {
                min-width: 72px;
                max-width: 60vw;
                overflow-wrap: break-word;
                word-break: normal !important;
            }
        }

        .katex-display,
        .md-editor-katex-block,
        .md-editor-mermaid {
            max-width: 100%;
            overflow: auto hidden;
        }
    }
}
</style>
