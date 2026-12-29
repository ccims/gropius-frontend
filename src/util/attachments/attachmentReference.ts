/**
 * How texts in Gropius refer to an attachment: `gropius-attachment:<id>`, as the address of an image or a link.
 * The same rules are in gropius-backend and gropius-sync, checked by the shared `attachment-vectors.json`.
 */
export const ATTACHMENT_SCHEME = "gropius-attachment:";

const ID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ID = new RegExp(`^${ID_PATTERN}$`);
const REFERENCE = new RegExp(`${ATTACHMENT_SCHEME}(${ID_PATTERN})`, "g");

/** True for the id of an attachment (a UUID in lower case) */
export function isAttachmentId(id: string): boolean {
    return ID.test(id);
}

/** The address that refers to the attachment */
export function attachmentReference(id: string): string {
    if (!isAttachmentId(id)) {
        throw new Error("Not an attachment id");
    }
    return ATTACHMENT_SCHEME + id;
}

/** The id of the attachment an address refers to, null if it refers to something else */
export function attachmentIdOf(address: string): string | null {
    if (!address.startsWith(ATTACHMENT_SCHEME)) {
        return null;
    }
    const id = address.substring(ATTACHMENT_SCHEME.length);
    return isAttachmentId(id) ? id : null;
}

/**
 * The ids of all references that are in the text literally, wherever they are. The backend decides by them who may see an
 * image and whether it is still used, without reading Markdown. Same as `AttachmentReference.findIn` there.
 */
export function attachmentIdsIn(text: string): Set<string> {
    return new Set(Array.from(text.matchAll(REFERENCE), (match) => match[1]));
}
