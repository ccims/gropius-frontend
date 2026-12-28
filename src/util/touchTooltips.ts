/** How long a finger has to stay on an element until its tooltip opens */
const HOLD_DURATION = 500;
/** Elements that do something on a tap, also for the tooltips inside of them */
const INTERACTIVE = 'a[href], button, input, label, [role="button"], [tabindex="0"]';
/** Can be focused, but only to read its tooltip (see components/HelpTip.vue) */
const EXPLANATION = "[data-help-tip]";
/** Vuetify connects the element a tooltip belongs to with the tooltip by this attribute */
const ACTIVATOR = '[aria-describedby^="v-tooltip"]';
/** How far the finger may move meanwhile, more is scrolling */
const MOVE_TOLERANCE = 10;

/**
 * Makes the tooltips of buttons and links readable by touch: holding the finger on the element opens the tooltip instead
 * of triggering the element, the next touch closes it again. A tap only triggers the element, its tooltip would cover
 * what comes next. Tooltips of elements that do nothing on their own open on a tap, the browser reports it as hovering.
 */
export function enableTouchTooltips() {
    let timer: number | undefined;
    let start: { x: number; y: number } | undefined;
    let opened: Element | undefined;
    let suppressClick = false;
    let touch = false;

    const cancel = () => window.clearTimeout(timer);
    const listen = <K extends keyof DocumentEventMap>(type: K, listener: (event: DocumentEventMap[K]) => void) =>
        document.addEventListener(type, listener, { capture: true, passive: type != "click" && type != "contextmenu" });

    listen("pointerdown", (event) => {
        cancel();
        suppressClick = false;
        opened?.dispatchEvent(new MouseEvent("mouseleave"));
        opened = undefined;
        touch = event.pointerType == "touch";
        const activator = (event.target as Element | null)?.closest?.(ACTIVATOR);
        if (!touch || !event.isPrimary || activator == undefined) {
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
    listen("contextmenu", (event) => {
        // Android opens the menu of a link at the same time, and then cancels the touch
        if (touch && (event.target as Element | null)?.closest?.(ACTIVATOR)) {
            event.preventDefault();
        }
    });
    listen("pointerup", cancel);
    listen("pointercancel", cancel);
    listen("mouseenter", (event) => {
        const element = event.target as Element | null;
        if (
            touch &&
            event.isTrusted &&
            element?.matches?.(ACTIVATOR) &&
            !element.matches(EXPLANATION) &&
            element.closest(INTERACTIVE)
        ) {
            event.stopPropagation();
        }
    });
    listen("click", (event) => {
        if (suppressClick) {
            suppressClick = false;
            event.preventDefault();
            event.stopPropagation();
        }
    });
}
