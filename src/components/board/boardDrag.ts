import type { IssueBoardItemInfoFragment } from "@/gql/graphql";

/**
 * What is currently dragged on an Issue Board.
 * Cards and columns are both dragged with the HTML drag and drop API, the kind determines
 * which drop targets accept the drag.
 */
export type BoardDragState =
    | { kind: "card"; item: IssueBoardItemInfoFragment; columnId: string | undefined }
    | { kind: "column"; columnId: string };

/** Dragging needs a mouse, by touch cards are moved with their menu. These are the moves it offers for a card. */
export interface BoardCardMoves {
    up: boolean;
    down: boolean;
    /** the other columns */
    columns: { id: string; name: string }[];
}
