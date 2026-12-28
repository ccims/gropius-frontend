import { attachmentReference } from "./attachmentReference";

/** How the user finds the image in the text: its label, which is not unique for pasted images, and its line */
function describe(text: string, id: string): string {
    const position = text.indexOf(attachmentReference(id));
    if (position < 0) {
        return "an image";
    }
    const before = text.slice(Math.max(0, position - 300), position);
    const label =
        /\[((?:\\.|[^\\[\]])*)\]\(\s*<?$/.exec(before)?.[1].replace(/\\(.)/g, "$1") ??
        /<img\b[^>]*$/i
            .exec(before + text.slice(position, position + 300).split(">")[0])?.[0]
            .match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
            ?.slice(1)
            .find((alt) => alt != undefined);
    const line = `line ${text.slice(0, position).split("\n").length}`;
    return label?.trim() ? `"${label.trim()}" (${line})` : `the one in ${line}`;
}

/** For images in a saved text that were deleted, do not exist or may not be seen. The server does not say which */
export function unavailableAttachmentsMessage(text: string, ids: string[]): string {
    const shown = ids.slice(0, 3).map((id) => describe(text, id));
    if (ids.length > shown.length) {
        shown.push(`${ids.length - shown.length} more`);
    }
    const names = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
    return ids.length == 1
        ? `Your text was saved, but an image in it is not available: ${names}. It was uploaded too long ago and ` +
              "deleted, or you may not see it. Edit the text and add the image again."
        : `Your text was saved, but ${ids.length} images in it are not available: ${names}. They were uploaded too ` +
              "long ago and deleted, or you may not see them. Edit the text and add the images again.";
}

/** What to know before an image is removed. Where else it is used is not told, the user may not see it */
export function removalMessage(isOnIMS: boolean): string {
    const message = "It is deleted for everybody and in every text that shows it. This cannot be undone.";
    return isOnIMS ? `${message} The issue tracker has this image, too. It is not deleted there.` : message;
}
