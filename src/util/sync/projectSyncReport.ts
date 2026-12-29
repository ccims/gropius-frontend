import { withErrorMessage } from "@/util/withErrorMessage";
import { computedAsync } from "@vueuse/core";
import { computed, type InjectionKey, type Ref, ref } from "vue";
import { fetchProjectSyncReport } from "./syncApi";
import { heldCount } from "./syncReport";

/** The sync report of the open IMS project: its pages show it, and the left bar shows which pages there are */
export function useProjectSyncReport(imsProjectId: Ref<string | undefined>) {
    const reloadDependency = ref(0);
    const result = computedAsync(
        async () => {
            reloadDependency.value;
            const id = imsProjectId.value;
            return id
                ? await withErrorMessage(() => fetchProjectSyncReport(id), "Error loading the sync report")
                : undefined;
        },
        undefined,
        { shallow: false }
    );
    const report = computed(() => (result.value?.available ? result.value.value : null));
    return {
        /** Whether the backend supports cohort sync, undefined while loading */
        available: computed(() => result.value?.available),
        report,
        heldTotal: computed(() => (report.value == null ? 0 : heldCount(report.value))),
        reload: () => {
            reloadDependency.value++;
        }
    };
}

export const projectSyncReportKey: InjectionKey<ReturnType<typeof useProjectSyncReport>> = Symbol("projectSyncReport");
