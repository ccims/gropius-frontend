import type { Highlightable, ShapeStyle } from "../gropiusModel.js";
import type { Selectable } from "./selectable.js";

export interface IssueAffected extends Selectable, Highlightable {
    style: ShapeStyle;
    x: number;
    y: number;
}
