import type { Router } from "vue-router";

/** On the cancel button of a dialog that cannot be closed by a click outside of it: "back" does the same as this button */
const cancelSelector = "[data-cancel]";

/** What is open above the page, without what closes by itself or belongs to a part of the page */
const overlaySelector = ".v-overlay--active:not(.v-tooltip, .v-snackbar, .v-overlay--contained)";

function topOverlay(): HTMLElement | undefined {
    return Array.from(document.querySelectorAll<HTMLElement>(overlaySelector))
        .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
        .at(-1);
}

function close(overlay: HTMLElement) {
    const cancel = overlay.querySelector<HTMLElement>(cancelSelector);
    if (cancel != undefined) {
        // may ask whether to discard the changes
        cancel.click();
    } else {
        // Vuetify closes the uppermost dialog or menu
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    }
}

/**
 * "Back" closes the uppermost dialog, menu or sheet and does not leave the page. Vuetify's `close-on-back` cannot do so
 * here: it only works if no other navigation guard has to wait, and never closes persistent dialogs. Has to be called
 * before any other guard is added.
 */
export function closeOverlaysOnBack(router: Router) {
    /** The position of the current page in the history */
    let position: unknown;
    router.beforeEach(() => {
        // after "back" the browser already is at the other page, on a link it is not yet
        const isHistoryStep = position != undefined && window.history.state?.position !== position;
        const overlay = isHistoryStep ? topOverlay() : undefined;
        if (overlay == undefined) {
            return true;
        }
        close(overlay);
        // the router returns to the position of the current page
        return false;
    });
    router.afterEach((_to, _from, failure) => {
        if (failure == undefined) {
            position = window.history.state?.position;
        }
    });
}
