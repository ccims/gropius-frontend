/** Tests of how the addresses of artefacts are shown and searched */
import assert from "node:assert/strict";
import { test } from "node:test";
import { artefactSearchPattern, parseArtefactAddress } from "../address";

const component = "5b0f8a52-7a52-4d3c-a7ab-1c2d3e4f5a6b";

test("a portable address is shown as the path in its component", () => {
    assert.deepEqual(parseArtefactAddress({ file: `gropius-file://${component}/src/util/keys.ts`, from: 3, to: 7 }), {
        name: "keys.ts",
        lines: ":3-7",
        folder: "src/util",
        full: "src/util/keys.ts:3-7",
        editorPath: "src/util/keys.ts:3"
    });
    const inRoot = parseArtefactAddress({ file: `gropius-file://${component}/README.md` });
    assert.deepEqual([inRoot.name, inRoot.folder, inRoot.full], ["README.md", "", "README.md"]);
});

test("absolute addresses of older versions keep their root", () => {
    const paths = {
        "file:///home/me/shop/a.ts": "/home/me/shop/a.ts",
        "file:/home/me/a.ts": "/home/me/a.ts",
        "file:///a.ts": "/a.ts",
        "file:///c%3A/shop/a.ts": "c:/shop/a.ts",
        "file://server/share/a.ts": "//server/share/a.ts"
    };
    for (const [file, path] of Object.entries(paths)) {
        const address = parseArtefactAddress({ file });
        assert.equal(address.editorPath, path);
        assert.equal(address.name, "a.ts");
        assert.equal(address.url, undefined);
    }
    assert.equal(parseArtefactAddress({ file: "file:///a.ts" }).folder, "/");
});

test("missing and odd lines", () => {
    const file = `gropius-file://${component}/a.ts`;
    const linesOf = (from?: number | null, to?: number | null) => parseArtefactAddress({ file, from, to }).lines;
    assert.equal(linesOf(), "");
    assert.equal(linesOf(null, null), "");
    assert.equal(linesOf(null, 5), "");
    assert.equal(linesOf(5, null), ":5");
    assert.equal(linesOf(5, 5), ":5");
    assert.equal(linesOf(5, 2), ":5");
    assert.equal(parseArtefactAddress({ file }).editorPath, "a.ts");
});

test("encoded characters are decoded, if they can be seen", () => {
    const pathOf = (path: string) => parseArtefactAddress({ file: `gropius-file://${component}/${path}` }).full;
    assert.equal(pathOf("my%20docs/%C3%9Cbersicht%20%231%3F.md"), "my docs/Übersicht #1?.md");
    assert.equal(pathOf("100%25.md"), "100%.md");
    assert.equal(pathOf("a/%C3.md"), "a/%C3.md");
    assert.equal(pathOf("a%0Arm%20-rf.sh"), "a%0Arm%20-rf.sh");
    assert.equal(pathOf("a%E2%80%AEst.exe"), "a%E2%80%AEst.exe");
});

test("only http and https addresses are links", () => {
    const file = "https://github.com/acme/shop/blob/main/a%20b.ts?plain=1#L3";
    assert.deepEqual(parseArtefactAddress({ file, from: 3 }), {
        name: "a b.ts",
        lines: ":3",
        folder: "github.com/acme/shop/blob/main",
        full: `${file}:3`,
        url: file
    });
    assert.equal(parseArtefactAddress({ file: "http://example.org" }).name, "example.org");
    assert.equal(parseArtefactAddress({ file: "https://example.org@evil.test/" }).name, "evil.test");
    for (const other of [
        "javascript:alert(1)",
        "JavaScript://example.org/%0Aalert(1)",
        "data:text/html,<script>alert(1)</script>",
        "vscode://file/a.ts",
        "src/a.ts",
        `gropius-file://${component}/`,
        ""
    ]) {
        assert.deepEqual(parseArtefactAddress({ file: other }), { name: other, lines: "", folder: "", full: other });
    }
});

test("the search finds all words in the path, but not in the scheme or the component id", () => {
    const finds = (search: string, file: string) =>
        // like in the backend: the expression has to match everything
        new RegExp(`^(?:${artefactSearchPattern(search).replace("(?i)", "")})$`, "i").test(file);
    const file = `gropius-file://${component}/src/%C3%9Cbersicht%20(1).ts`;
    for (const search of ["", " ", "SRC", "src/Übersicht", "übersicht", "(1)", "  .ts src "]) {
        assert.ok(finds(search, file), search);
    }
    for (const search of ["gropius", "file", "5b0f", "xts", "src missing", ".*", "\\"]) {
        assert.ok(!finds(search, file), search);
    }
    assert.ok(finds("home a.ts", "file:///home/a.ts"));
    assert.ok(finds("github", "https://github.com/a.ts"));
});
