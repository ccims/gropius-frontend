import { type ComputedRef, computed } from "vue";
import { useDisplay } from "vuetify";

/**
 * Where details about the graph are shown: beside it, or on small screens over a part of it, at the bottom or, on a
 * phone held in landscape, at the side.
 */
export function useGraphPanelPlacement(): ComputedRef<"beside" | "bottom" | "side"> {
    const { mobile, width, height } = useDisplay();
    return computed(() => {
        if (!mobile.value) {
            return "beside";
        }
        return width.value <= height.value ? "bottom" : "side";
    });
}
