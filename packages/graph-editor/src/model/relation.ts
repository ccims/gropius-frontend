import { Point } from "sprotty-protocol";
import type { Highlightable, RelationStyle } from "../gropiusModel.js";
import { SegmentLayout } from "../line/model/segmentLayout.js";
import type { Element } from "./element.js";
import type { Selectable } from "./selectable.js";

export interface Relation extends Selectable, Highlightable {
    type: typeof Relation.TYPE;
    start: string;
    end?: string | Point;
    style: RelationStyle;
    points: Point[];
}

export namespace Relation {
    export const TYPE = "relation";

    export function is(element: Element): element is Relation {
        return element.type === TYPE;
    }
}
