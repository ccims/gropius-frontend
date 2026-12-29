/**
 * Where images that are being uploaded will go in the text of an editor. The places are marked in the editor, but are not
 * part of the text, and move along when the text around them changes.
 */
import { StateEffect, StateField, type Transaction } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";

interface UploadPlace {
    id: number;
    name: string;
    position: number;
}

const startUpload = StateEffect.define<UploadPlace>();
/** The place is no longer needed: its image was inserted, failed or was cancelled */
const endUpload = StateEffect.define<number>();

class UploadWidget extends WidgetType {
    constructor(private readonly name: string) {
        super();
    }

    eq(other: UploadWidget): boolean {
        return other.name === this.name;
    }

    toDOM(): HTMLElement {
        const element = document.createElement("span");
        element.className = "attachment-upload-place";
        element.textContent = `Uploading ${this.name}`;
        return element;
    }
}

/**
 * Where a position is after the whole text was replaced, as by the buttons that format or by ticking a task in the preview:
 * unchanged if the text up to it is the same, or counted from the end if the text after it is, else the end.
 */
export function positionInNewText(before: string, after: string, position: number): number {
    if (before.slice(0, position) === after.slice(0, position)) {
        return position;
    }
    const rest = before.slice(position);
    return after.endsWith(rest) ? after.length - rest.length : after.length;
}

function moved(place: UploadPlace, transaction: Transaction, ended: number | undefined): number {
    const { changes, startState, newDoc } = transaction;
    let replaced = false;
    changes.iterChanges((from, to) => {
        replaced ||= from == 0 && to == startState.doc.length && to > 0;
    });
    if (replaced) {
        return positionInNewText(startState.doc.toString(), newDoc.toString(), place.position);
    }
    // images that were added together stay in their order, whichever is uploaded first
    return changes.mapPos(place.position, ended != undefined && place.id > ended ? 1 : -1);
}

/** Has to be part of every editor that uses the functions below */
export const uploadPlaces = StateField.define<UploadPlace[]>({
    create: () => [],
    update(places, transaction) {
        const ended = transaction.effects.find((effect) => effect.is(endUpload))?.value as number | undefined;
        if (transaction.docChanged) {
            places = places.map((place) => ({ ...place, position: moved(place, transaction, ended) }));
        }
        if (ended != undefined) {
            places = places.filter((place) => place.id !== ended);
        }
        const started = transaction.effects.filter((effect) => effect.is(startUpload));
        return started.length > 0 ? [...places, ...started.map((effect) => effect.value)] : places;
    },
    provide: (field) =>
        EditorView.decorations.from(field, (places) =>
            Decoration.set(
                places.map((place) =>
                    Decoration.widget({ widget: new UploadWidget(place.name), side: -1 }).range(place.position)
                ),
                true
            )
        )
});

/** @param id higher than those before */
export function markUpload(view: EditorView, id: number, name: string, position: number): void {
    view.dispatch({ effects: startUpload.of({ id, name, position }) });
}

/** Puts the text in the place of the upload, or only removes the mark. Never replaces text */
export function finishUpload(view: EditorView, id: number, text?: string): void {
    const place = view.state.field(uploadPlaces).find((other) => other.id === id);
    if (place == undefined) {
        return;
    }
    if (text == undefined) {
        view.dispatch({ effects: endUpload.of(id) });
        return;
    }
    const insert = `${text}\n`;
    const { main, ranges } = view.state.selection;
    const cursorIsHere = ranges.length == 1 && main.empty && main.head == place.position;
    view.dispatch({
        changes: { from: place.position, insert },
        effects: endUpload.of(id),
        selection: cursorIsHere ? { anchor: place.position + insert.length } : undefined,
        userEvent: "input.paste"
    });
}
