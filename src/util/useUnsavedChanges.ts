import { computed, type Ref, ref, watch } from "vue";

/**
 * Whether the input of a dialog differs from what it was when the dialog was opened. Has to be called after the watcher
 * that fills the input when the dialog opens.
 */
export function useUnsavedChanges(open: Ref<boolean>, input: () => unknown) {
    const snapshot = () => JSON.stringify(input());
    const initial = ref<string>();
    watch(open, (isOpen) => {
        initial.value = isOpen ? snapshot() : undefined;
    });
    return computed(() => initial.value != undefined && initial.value != snapshot());
}
