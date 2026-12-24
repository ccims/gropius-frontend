/** Tests of where uploaded images go in the text of the editor */
import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { finishUpload, markUpload, positionInNewText, uploadPlaces } from "../../attachments/attachmentEditor";

/** The part of an EditorView that is used, which needs no browser */
function editor(doc: string, cursor = doc.length) {
    const view = {
        state: EditorState.create({ doc, selection: { anchor: cursor }, extensions: uploadPlaces }),
        dispatch(spec: TransactionSpec) {
            view.state = view.state.update(spec).state;
        }
    };
    return {
        view: view as unknown as EditorView,
        text: () => view.state.doc.toString(),
        cursor: () => view.state.selection.main.head,
        type(insert: string) {
            const at = view.state.selection.main.head;
            view.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length } });
        },
        replace(insert: string) {
            view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert } });
        }
    };
}

test("text typed during the upload stays, the image goes where it was added", () => {
    const e = editor("before ");
    markUpload(e.view, 1, "a.png", 7);
    assert.equal(e.text(), "before ");
    e.type("typed");
    finishUpload(e.view, 1, "![a](x)");
    assert.equal(e.text(), "before ![a](x)\ntyped");
    assert.equal(e.cursor(), e.text().length);
    assert.equal(e.view.state.field(uploadPlaces).length, 0);
});

test("the cursor goes behind an image added at it", () => {
    const e = editor("ab", 1);
    markUpload(e.view, 1, "a.png", 1);
    finishUpload(e.view, 1, "![a](x)");
    e.type("!");
    assert.equal(e.text(), "a![a](x)\n!b");
});

test("selected text is not replaced", () => {
    const e = editor("select me");
    e.view.dispatch({ selection: { anchor: 0, head: 9 } });
    markUpload(e.view, 1, "a.png", 9);
    finishUpload(e.view, 1, "![a](x)");
    assert.equal(e.text(), "select me![a](x)\n");
});

test("a failed or cancelled upload leaves the text alone", () => {
    const e = editor("text");
    markUpload(e.view, 1, "a.png", 4);
    e.type(" more");
    finishUpload(e.view, 1);
    finishUpload(e.view, 1, "![late](x)");
    assert.equal(e.text(), "text more");
});

test("images added together keep their order", () => {
    for (const order of [
        [1, 2, 3],
        [3, 2, 1],
        [2, 3, 1],
        [2, 1, 3],
        [3, 1, 2]
    ]) {
        const e = editor("");
        [1, 2, 3].forEach((id) => markUpload(e.view, id, `${id}`, 0));
        order.forEach((id) => finishUpload(e.view, id, `${id}`));
        assert.equal(e.text(), "1\n2\n3\n", order.join());
    }
});

test("the place survives when the whole text is replaced", () => {
    assert.equal(positionInNewText("- [ ] a\nb", "- [x] a\nb", 8), 8);
    assert.equal(positionInNewText("- [ ] a\n\n\nb", "- a\n\nb", 10), 5);
    assert.equal(positionInNewText("abc", "abcd", 2), 2);
    assert.equal(positionInNewText("abc", "xyz", 1), 3);
    const e = editor("- [ ] a\nhere\n- [ ] b", 13);
    markUpload(e.view, 1, "a.png", 13);
    e.replace("- [x] a\nhere\n- [ ] b");
    finishUpload(e.view, 1, "![a](x)");
    assert.equal(e.text(), "- [x] a\nhere\n![a](x)\n- [ ] b");
});
