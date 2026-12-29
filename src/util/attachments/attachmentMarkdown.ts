/**
 * How attachments get through Markdown rendering: an image that refers to one is rendered without `src`, as
 * `<img data-attachment="<id>">`, and loaded afterwards by `attachmentImages.ts`.
 *
 * The XSS filter only sees raw HTML. Markdown images never pass it, markdown-it checks their addresses itself. Hence two
 * places: `attachmentXssOptions` for raw `<img>`, `attachmentMarkdownPlugin` for `![]()`.
 * Both put nothing but a valid id into the page, and every other address is treated as before.
 *
 * An address that only becomes a reference by reading Markdown or HTML, e.g. with `&#58;` for the colon, is not one. The
 * backend does not find it in the text: nobody but the uploader could see the image, and it would be deleted some day.
 */
import type MarkdownIt from "markdown-it";
import { attachmentIdOf, attachmentIdsIn, attachmentReference } from "./attachmentReference";

/** The text that the XSS filter is working on. Rendering is synchronous, so there is only one */
let filteredSource = "";
let searched: { source: string; ids: Set<string> } | undefined;

/** The id if the address refers to an attachment and the text has the reference literally. Searches each text once */
function literalIdOf(address: string, source: string): string | null {
    const id = attachmentIdOf(address);
    if (id == null) {
        return null;
    }
    if (searched?.source !== source) {
        searched = { source, ids: attachmentIdsIn(source) };
    }
    return searched.ids.has(id) ? id : null;
}

/**
 * Options for the `XSSPlugin` of md-editor-v3. White list and rules stay the default ones, this is called before them.
 * Needs `attachmentMarkdownPlugin`, too, without it no attachment is shown
 */
export const attachmentXssOptions = {
    xss: {
        onTagAttr(tag: string, name: string, value: string): string | undefined {
            const id = tag === "img" && name === "src" ? literalIdOf(value, filteredSource) : null;
            return id != null ? `data-attachment="${id}"` : undefined;
        }
    }
};

/** Path of the page that shows an attachment */
export function attachmentPagePath(id: string): string {
    return `/attachments/${id}`;
}

/** Has to be used after the `XSSPlugin` */
export function attachmentMarkdownPlugin(md: MarkdownIt): void {
    md.core.ruler.before("xss", "attachment-source", (state) => {
        filteredSource = state.src;
    });
    md.core.ruler.push("attachment", (state) => {
        for (const token of state.tokens) {
            for (const child of token.children ?? []) {
                const name = child.type === "image" ? "src" : child.type === "link_open" ? "href" : null;
                const id = name != null ? literalIdOf(child.attrGet(name) ?? "", state.src) : null;
                if (id == null) {
                    continue;
                }
                child.attrs = child.attrs!.filter(([attribute]) => attribute !== name);
                if (name === "src") {
                    child.attrSet("data-attachment", id);
                } else {
                    child.attrSet("href", attachmentPagePath(id));
                    child.attrSet("target", "_blank");
                    child.attrSet("rel", "noopener");
                }
            }
        }
    });
}

/**
 * The text for an uploaded image. The label only has characters which need no escaping in Markdown and which the sync can
 * use as the text of a link.
 */
export function attachmentImageMarkdown(id: string, fileName: string): string {
    const words = fileName
        .replace(/\.[A-Za-z0-9]{1,5}$/, "")
        .replace(/[^\p{L}\p{N}., _-]+/gu, " ")
        .replace(/ +/g, " ")
        .trim();
    const label = [...words].slice(0, 60).join("").trim();
    return `![${label || "image"}](${attachmentReference(id)})`;
}
