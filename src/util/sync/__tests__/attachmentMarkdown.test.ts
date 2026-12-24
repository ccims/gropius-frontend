/** Tests of how attachments get through Markdown rendering and the XSS filter, with the real plugins of the editor */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import MarkdownIt from "markdown-it";
// @ts-expect-error has no types
import imageFigures from "markdown-it-image-figures";
import { XSSPlugin } from "md-editor-v3";
import {
    attachmentImageMarkdown,
    attachmentMarkdownPlugin,
    attachmentXssOptions
} from "../../attachments/attachmentMarkdown";
import { attachmentIdOf, attachmentIdsIn } from "../../attachments/attachmentReference";

const id = "3f0c8a52-6f0e-4c39-9a55-0c3f2b1d7e11";
const ref = `gropius-attachment:${id}`;

/** Set up like md-editor-v3 does it, once as before attachments and once with them */
function renderer(attachments: boolean) {
    const md = new MarkdownIt({ html: true, breaks: true, linkify: true });
    md.use(imageFigures, { figcaption: true, classes: "md-zoom" });
    md.use(XSSPlugin, attachments ? attachmentXssOptions : {});
    if (attachments) {
        md.use(attachmentMarkdownPlugin);
    }
    return (text: string) => md.render(text);
}
const before = renderer(false);
const render = renderer(true);

test("references become images without an address", () => {
    assert.equal(render(`a ![Login error](${ref}) b`), `<p>a <img alt="Login error" data-attachment="${id}"> b</p>\n`);
    for (const text of [
        `![a](${ref})`,
        `![a](<${ref}>)`,
        `![a](${ref} "title")`,
        `[![a](${ref})](https://example.org)`,
        `<img src="${ref}">`,
        `<img width=300 height='20' alt=x src=${ref} />`,
        `text <IMG SRC='${ref}'> text`,
        `<div>\n<img src="${ref}">\n</div>`,
        `- [ ] ![a](${ref})`,
        `| a |\n|-|\n| ![a](${ref}) |`
    ]) {
        const html = render(text);
        assert.ok(html.includes(`data-attachment="${id}"`), html);
        assert.ok(!html.includes("gropius-attachment:"), html);
        assert.ok(!/<img[^>]* src/i.test(html), html);
    }
    assert.ok(render(`<img width="300" height="20" src="${ref}">`).includes('width="300" height="20"'));
});

test("only a valid reference becomes one", () => {
    for (const address of [
        `gropius-attachment:../../auth`,
        `gropius-attachment:${id}/../x`,
        `gropius-attachment:${id}?x=1`,
        `gropius-attachment:${id.toUpperCase()}`,
        `GROPIUS-ATTACHMENT:${id}`,
        `gropius-attachment://evil.example/${id}`,
        `gropius-attachment:`,
        id
    ]) {
        for (const text of [`![a](${address})`, `<img src="${address}">`, `<img data-attachment="${address}">`]) {
            assert.ok(!render(text).includes("data-attachment"), text);
        }
    }
    // the attribute cannot be written by hand either
    assert.ok(!render(`<img data-attachment="${id}">`).includes("data-attachment"));
    assert.ok(!render(`<video src="${ref}"></video><a href="${ref}">x</a>`).includes(id));
    assert.ok(!render(`\`![a](${ref})\``).includes("data-attachment"));
});

test("a reference does not open a way around the filter", () => {
    for (const text of [
        `<img src="${ref}" onerror="alert(1)">`,
        `<img src='${ref}' onload=alert(1) srcset="https://evil.example/x">`,
        `<img src="${ref}" style="background:url(https://evil.example)">`,
        `<img src='${ref}" onerror="alert(1)'>`,
        `![" onerror="alert(1)](${ref})`,
        `<img src="${ref}"><script>alert(1)</script>`
    ]) {
        const html = render(text);
        // whatever is left of it is text or inside of a quoted value
        const tags = html.match(/<[a-z][^>]*>/g) ?? [];
        for (const tag of tags) {
            const names = tag.replace(/"[^"]*"/g, '""');
            assert.ok(!/<script|onerror|onload|srcset|style/i.test(names), html);
        }
        assert.ok(!html.includes("<script"), html);
    }
});

test("everything else is rendered as before", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    for (const text of [
        `![a](${png})`,
        `<img src="${png}" width="10">`,
        `![a](https://example.org/a.png "title")`,
        `<img src="https://example.org/a.png" onerror="alert(1)">`,
        `<img src="javascript:alert(1)">`,
        `![a](javascript:alert(1))`,
        `<img src="unknown:1">`,
        `![a](unknown:1)`,
        `![a](/relative.png) [b](https://example.org) https://example.org`,
        `<script>alert(1)</script><iframe src="https://example.org"></iframe>`,
        `<img src="gropius-attachment:1">`,
        "# Title\n\n- [ ] task\n\n```js\nlet a;\n```"
    ]) {
        assert.equal(render(text), before(text), text);
    }
});

test("links to attachments lead to their page", () => {
    assert.equal(
        render(`[log](${ref})`),
        `<p><a href="/attachments/${id}" target="_blank" rel="noopener">log</a></p>\n`
    );
});

test("text for an uploaded image", () => {
    assert.equal(attachmentImageMarkdown(id, "Bild 1_ä.final.png"), `![Bild 1_ä.final](${ref})`);
    assert.equal(attachmentImageMarkdown(id, "](javascript:alert(1)) [x].png"), `![javascript alert 1 x](${ref})`);
    assert.equal(attachmentImageMarkdown(id, "@user #12 <b>.png"), `![user 12 b](${ref})`);
    assert.equal(attachmentImageMarkdown(id, "***.png"), `![image](${ref})`);
    assert.equal(attachmentImageMarkdown(id, ""), `![image](${ref})`);
    const long = attachmentImageMarkdown(id, `${"𝒳".repeat(200)}.png`);
    assert.equal(long, `![${"𝒳".repeat(60)}](${ref})`);
});

const { scan } = JSON.parse(readFileSync(join(process.env.SYNC_TEST_FIXTURES!, "attachment-vectors.json"), "utf8")) as {
    scan: { name: string; text: string; found: { kind: string; address: string }[] }[];
};

/**
 * Cases in which the sync finds an image that is not shown: Markdown takes a line that starts with a comment as HTML to its
 * end
 */
const notShown = new Set(["HTML comment", "comment without end", "empty comments"]);

test("shown are the images and links that the sync finds, with known exceptions", () => {
    for (const { name, text, found } of scan) {
        const html = render(text);
        const shown = (pattern: RegExp) => [...new Set([...html.matchAll(pattern)].map((match) => match[1]))];
        const expected = (link: boolean) =>
            found
                .filter((entry) => entry.kind.startsWith("LINK") === link)
                .map((entry) => attachmentIdOf(entry.address))
                .filter((other) => other != null);
        const images = shown(/data-attachment="([^"]*)"/g);
        if (notShown.has(name)) {
            assert.deepEqual(images, [], name);
        } else {
            assert.deepEqual(images, expected(false), name);
        }
        assert.deepEqual(shown(/href="\/attachments\/([^"]*)"/g), expected(true), name);
    }
});

test("a reference counts only if it is in the text literally", () => {
    const upper = id.toUpperCase();
    const written = [
        `gropius-attachment&#58;${id}`,
        `gropius-attachment&#x3a;${id}`,
        `gropius-attachment&colon;${id}`,
        `gropius\\-attachment:${id}`,
        `gropius-attachment\\:${id}`,
        `&#103;ropius-attachment:${id}`,
        // in the id
        `gropius-attachment:&#51;${id.slice(1)}`,
        `gropius-attachment:${id.replace("-", "\\-")}`,
        `gropius-attachment:${id.replace("-", "&#45;")}`,
        `gropius-attachment:${id.slice(0, -1)}&#49;`,
        // percent encoding, upper case
        `gropius-attachment%3A${id}`,
        `gropius%2Dattachment:${id}`,
        `gropius-attachment:%33${id.slice(1)}`,
        `gropius-attachment:${id.replace("-", "%2D")}`,
        `gropius-attachment:${upper}`,
        `Gropius-Attachment:${id}`,
        `GROPIUS-ATTACHMENT&#58;${upper}`,
        `gropius-attachment&#58;${id.replace("-", "%2d")}`
    ];
    for (const address of written) {
        for (const text of [
            `![a](${address})`,
            `![a](<${address}> "t")`,
            `![a][1]\n\n[1]: ${address}`,
            `[a](${address})`,
            `[![a](${address})](https://example.org)`,
            `<img src="${address}">`,
            `text <img src=${address}> text`,
            `<div>\n<img src='${address}'>\n</div>`
        ]) {
            const html = render(text);
            assert.ok(!html.includes("data-attachment") && !html.includes("/attachments/"), `${text}\n${html}`);
            assert.equal(html, before(text), text);
        }
        // the backend finds the other one, and only that
        const other = "a1b2c3d4-0000-4000-8000-00000000000b";
        const mixed = render(`![a](${address}) ![b](gropius-attachment:${other}) <img src="${address}">`);
        assert.deepEqual(
            [...mixed.matchAll(/data-attachment="([^"]*)"/g)].map((match) => match[1]),
            [other]
        );
        // it is in the text, so the backend knows it
        assert.ok(render(`![a](${ref}) \`${address}\``).includes(`data-attachment="${id}"`));
    }
    assert.ok(render(`![a](gropius-attachment&#58;${id})\n\n\`${ref}\``).includes(`data-attachment="${id}"`));
    // a text does not count for the next one
    render(`![a](${ref}) <img src="${ref}">`);
    assert.ok(!render(`![a](gropius-attachment&#58;${id})`).includes("data-attachment"));
});

test("long texts with many images are searched once", () => {
    const ids = Array.from({ length: 5000 }, (_, i) => `3f0c8a52-6f0e-4c39-9a55-${i.toString(16).padStart(12, "0")}`);
    const text = ids
        .map((other) => `![a](gropius-attachment:${other}) <img src="gropius-attachment:${other}">`)
        .join("\n\n");
    const time = (run: () => string) => {
        const start = performance.now();
        const html = run();
        return { html, ms: performance.now() - start };
    };
    const plain = time(() => before(text));
    const { html, ms } = time(() => render(text));
    assert.equal(html.match(/data-attachment=/g)?.length, 10000);
    // a search for each image would take minutes
    assert.ok(ms < 5 * plain.ms + 1000, `${ms} ms, without attachments ${plain.ms} ms`);
    // parts of references
    for (const part of ["gropius-attachment:", "gropius-attachment:3f0c8a52-", "gropius-"]) {
        const search = time(() => String(attachmentIdsIn(part.repeat(100_000)).size));
        assert.equal(search.html, "0");
        assert.ok(search.ms < 1000, `${part}: ${search.ms} ms`);
    }
});
