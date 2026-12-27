/**
 * Keeps what the user is typing into visible when the on-screen keyboard takes a part of the screen. Has to be called
 * after `trackVisualViewport`, as the layout gets smaller by the variables that one sets.
 */
export function keepFocusedInputVisible() {
    const viewport = window.visualViewport;
    let height = viewport?.height ?? 0;
    viewport?.addEventListener("resize", () => {
        const shrunk = viewport.height < height;
        height = viewport.height;
        const focused = document.activeElement;
        if (!shrunk || viewport.scale > 1.01 || !(focused instanceof HTMLElement)) {
            return;
        }
        if (focused.isContentEditable) {
            // an editor can be much higher than the screen, so only the line with the cursor counts
            const node = document.getSelection()?.focusNode;
            const element = node instanceof Element ? node : node?.parentElement;
            (element?.closest(".cm-line") ?? element ?? focused).scrollIntoView({ block: "nearest" });
        } else if (focused.matches("input, textarea")) {
            (focused.closest(".v-field") ?? focused).scrollIntoView({ block: "nearest" });
        }
    });
}
