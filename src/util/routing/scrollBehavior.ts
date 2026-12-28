import type { RouterScrollBehavior } from "vue-router";
import { sectionQuery } from "./mobileNavigation";

const longestWait = 3000;

/** Resolves once the page is long enough for the position, or if waiting for its content makes no sense anymore */
function waitForHeight(top: number): Promise<boolean> {
    return new Promise((resolve) => {
        const root = document.documentElement;
        const start = performance.now();
        let touched = false;
        const onTouch = () => (touched = true);
        const events = ["touchstart", "wheel", "keydown", "popstate"];
        events.forEach((event) => window.addEventListener(event, onTouch, { passive: true, once: true }));
        const check = () => {
            const reached = root.scrollHeight >= top + window.innerHeight;
            if (!touched && !reached && performance.now() - start < longestWait) {
                requestAnimationFrame(check);
                return;
            }
            events.forEach((event) => window.removeEventListener(event, onTouch));
            resolve(!touched);
        };
        check();
    });
}

/**
 * Where a page starts if the document scrolls (see usePageScroll): at the top, or after "back" where the user left it.
 * A change of the query, such as another filter, does not move the page.
 */
export const scrollBehavior: RouterScrollBehavior = async (to, from, savedPosition) => {
    if (savedPosition != null) {
        return (await waitForHeight(savedPosition.top)) && savedPosition;
    }
    const samePage = to.path == from.path && to.query[sectionQuery] == from.query[sectionQuery];
    return !samePage && { top: 0 };
};
