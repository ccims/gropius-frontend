import { useEventListener } from "@vueuse/core";
import { computed, type ComputedRef, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useDisplay } from "vuetify";

declare module "vue-router" {
    interface RouteMeta {
        /** The page always fills the screen and has its own way to move in it, such as the graph */
        fixedLayout?: boolean;
        /** There is text to read and write at the lower edge, so the first action does not float above it */
        actionInHeader?: boolean;
    }
}

/** Phones in portrait or landscape, the same as `$phone` in styles/_breakpoints.scss */
export function usePhone(): ComputedRef<boolean> {
    const { mobile, xs, height } = useDisplay();
    return computed(() => xs.value || (mobile.value && height.value < 480));
}

/**
 * On phones the document scrolls instead of a part of the page, so that the browser can hide its address bar and returns
 * to the old position on "back". Not for pages with a fixed layout.
 */
export function usePageScroll(): ComputedRef<boolean> {
    const phone = usePhone();
    const route = useRoute();
    return computed(() => phone.value && !route.meta.fixedLayout);
}

const tolerance = 8;

/**
 * True after scrolling down, until the user scrolls up a little or is back at the top
 *
 * @param enabled false: never hidden
 * @param height what is hidden, it stays until it would have left the screen anyway
 */
export function useHiddenOnScroll(enabled: Ref<boolean>, height: Ref<number>): Ref<boolean> {
    const hidden = ref(false);
    let last = 0;
    useEventListener(
        window,
        "scroll",
        () => {
            const root = document.documentElement;
            // an open dialog keeps the page in place, which looks like a jump to the top
            if (!enabled.value || root.classList.contains("v-overlay-scroll-blocked")) {
                return;
            }
            // iOS scrolls beyond both ends and springs back
            const position = Math.max(0, Math.min(window.scrollY, root.scrollHeight - window.innerHeight));
            if (position <= height.value) {
                hidden.value = false;
            } else if (Math.abs(position - last) < tolerance) {
                return;
            } else {
                hidden.value = position > last;
            }
            last = position;
        },
        { passive: true }
    );
    watch(enabled, () => (hidden.value = false));
    return hidden;
}
