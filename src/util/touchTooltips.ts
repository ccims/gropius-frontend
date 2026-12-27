/** How long a finger has to stay on an element until its tooltip opens */
const HOLD_DURATION = 500;
/** How far the finger may move meanwhile, more is scrolling */
const MOVE_TOLERANCE = 10;

/**
 * Makes the tooltips of buttons and links readable by touch: holding the finger on the element opens the tooltip instead
 * of triggering the element, the next touch closes it again. Tooltips of elements that do nothing on their own need no
 * help, for them the browser reports a tap as hovering.
 */
export function enableTouchTooltips() {
    let timer: number | undefined;
    let start: { x: number; y: number } | undefined;
    let opened: Element | undefined;
    let suppressClick = false;

    const cancel = () => window.clearTimeout(timer);
    const listen = <K extends keyof DocumentEventMap>(type: K, listener: (event: DocumentEventMap[K]) => void) =>
        document.addEventListener(type, listener, { capture: true, passive: type != "click" });

    listen("pointerdown", (event) => {
        cancel();
        suppressClick = false;
        opened?.dispatchEvent(new MouseEvent("mouseleave"));
        opened = undefined;
        // Vuetify connects the activator with its tooltip by this attribute
        const activator = (event.target as Element | null)?.closest?.('[aria-describedby^="v-tooltip"]');
        if (event.pointerType != "touch" || !event.isPrimary || activator == undefined) {
            return;
        }
        start = { x: event.clientX, y: event.clientY };
        timer = window.setTimeout(() => {
            opened = activator;
            suppressClick = true;
            activator.dispatchEvent(new MouseEvent("mouseenter"));
        }, HOLD_DURATION);
    });
    listen("pointermove", (event) => {
        if (
            start != undefined &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE &&
            !suppressClick
        ) {
            cancel();
        }
    });
    listen("pointerup", cancel);
    listen("pointercancel", cancel);
    listen("click", (event) => {
        if (suppressClick) {
            suppressClick = false;
            event.preventDefault();
            event.stopPropagation();
        }
    });
}
