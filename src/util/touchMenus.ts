/** Overlays that may be above a menu without belonging to it */
const PASSIVE_OVERLAYS = ".v-tooltip, .v-snackbar";
const GESTURE_END = ["pointercancel", "click"];
const GESTURE_EVENTS = [
    "pointermove",
    "pointerup",
    "touchstart",
    "touchmove",
    "touchend",
    "touchcancel",
    "mouseenter",
    "mouseover",
    "mousemove",
    "mousedown",
    "mouseup",
    ...GESTURE_END
];

/**
 * Whether a touch of the element only closes the open menu: there is one, nothing is above it, and the element neither
 * belongs to a menu nor to the field or button that opened one, these decide on their own what a tap does.
 */
function isOutsideOfOpenMenu(target: Element): boolean {
    const overlays = Array.from(document.querySelectorAll<HTMLElement>(".v-overlay--active")).filter(
        (overlay) => !overlay.matches(PASSIVE_OVERLAYS)
    );
    const zIndex = (overlay: HTMLElement) => Number(getComputedStyle(overlay).zIndex) || 0;
    const top = overlays.reduce<HTMLElement | undefined>(
        (highest, overlay) => (highest == undefined || zIndex(overlay) >= zIndex(highest) ? overlay : highest),
        undefined
    );
    if (!top?.matches(".v-menu:not(.v-overlay--persistent)") || target.closest(PASSIVE_OVERLAYS)) {
        return false;
    }
    return overlays
        .filter((overlay) => overlay.matches(".v-menu"))
        .every((menu) => {
            const activator = document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`);
            const opener = activator?.closest(".v-input") ?? activator;
            return !menu.contains(target) && !opener?.contains(target);
        });
}

/**
 * Lets a tap beside an open menu only close the menu. Vuetify does the same for a click, but the click also reaches what
 * lies beneath, and on a small screen there is hardly a place where nothing does.
 */
export function enableTouchMenus() {
    let blocked = false;

    // Stopping an event at the document still lets it reach the other listeners there, among them the one of Vuetify that
    // closes the menu
    const listen = (type: string, listener: (event: Event) => void) =>
        document.addEventListener(type, listener, { capture: true, passive: false });

    listen("pointerdown", (event) => {
        const { pointerType, isPrimary } = event as PointerEvent;
        if (isPrimary) {
            blocked = pointerType != "mouse" && event.target instanceof Element && isOutsideOfOpenMenu(event.target);
        }
        if (blocked) {
            event.stopPropagation();
        }
    });
    for (const type of GESTURE_EVENTS) {
        listen(type, (event) => {
            if (type == "pointermove" && (event as PointerEvent).pointerType == "mouse") {
                // The finger was lifted without a click. Other events do not tell, Safari also calls the click after a
                // touch one of a mouse
                blocked = false;
            }
            if (!blocked) {
                return;
            }
            event.stopPropagation();
            if (type == "mousedown") {
                // without the default action nothing beneath gets the focus, but the current field has to lose it
                event.preventDefault();
                (document.activeElement as HTMLElement | null)?.blur();
            } else if (type == "click") {
                event.preventDefault();
            }
            if (GESTURE_END.includes(type)) {
                blocked = false;
            }
        });
    }
}
