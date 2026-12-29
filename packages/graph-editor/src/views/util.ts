import type { VNode } from "snabbdom";
import { svg } from "sprotty";
import { Point } from "sprotty-protocol";
import type { Highlight } from "../gropiusModel.js";

export function wrapForeignElement(element: VNode | undefined, offset: Point): VNode {
    return svg(
        "foreignObject",
        {
            attrs: {
                width: "99999",
                height: "99999",
                ...offset
            }
        },
        element
    );
}

/** A broad line behind the outline of a shape or behind a relation */
export function highlightPath(path: string, highlight: Highlight): VNode {
    return svg("path", {
        attrs: {
            d: path
        },
        class: {
            "highlight-path": true,
            [`highlight-${highlight}`]: true
        }
    });
}
