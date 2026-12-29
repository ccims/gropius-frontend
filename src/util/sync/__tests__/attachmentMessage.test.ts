/** Tests of the message about images in a saved text that are not available */
import assert from "node:assert/strict";
import { test } from "node:test";
import { unavailableAttachmentsMessage } from "../../attachments/attachmentMessage";

const id = (n: number) => `3f0c8a52-6f0e-4c39-9a55-0c3f2b1d7e1${n}`;
const ref = (n: number) => `gropius-attachment:${id(n)}`;

test("an unavailable image is named by its label and line", () => {
    const named = (text: string) => /available: (.*)\. It was/.exec(unavailableAttachmentsMessage(text, [id(1)]))?.[1];
    assert.equal(named(`a\n\n![Login error](${ref(1)} "title")`), '"Login error" (line 3)');
    assert.equal(named(`![a](${ref(2)}) ![b](${ref(1)})`), '"b" (line 1)');
    assert.equal(named(`![a \\[b\\]](<${ref(1)}>)`), '"a [b]" (line 1)');
    assert.equal(named(`[log](${ref(1)})`), '"log" (line 1)');
    assert.equal(named(`<img src="${ref(1)}" alt="shot 1">`), '"shot 1" (line 1)');
    assert.equal(named(`<img alt='shot' src=${ref(1)}> <img alt="x">`), '"shot" (line 1)');
    assert.equal(named(`![](${ref(1)})`), "the one in line 1");
    assert.equal(named(`![a][b]\n\n[b]: ${ref(1)}`), "the one in line 3");
    assert.equal(named("nothing"), "an image");
});

test("several unavailable images in one message", () => {
    const text = [1, 2, 3, 4, 5].map((n) => `![image](${ref(n)})`).join("\n");
    assert.match(
        unavailableAttachmentsMessage(text, [id(1), id(4)]),
        /^Your text was saved, but 2 images in it are not available: "image" \(line 1\) and "image" \(line 4\)\. They/
    );
    assert.match(
        unavailableAttachmentsMessage(text, [1, 2, 3, 4, 5].map(id)),
        /5 images .*: "image" \(line 1\), "image" \(line 2\), "image" \(line 3\) and 2 more\. They/
    );
});
