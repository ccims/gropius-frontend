/** Tells the user after saving that images in the text do not work, e.g. because they were uploaded too long before */
import { pushErrorMessage } from "@/util/withErrorMessage";
import { AttachmentError } from "./attachmentError";
import { attachmentCache } from "./attachmentImages";
import { unavailableAttachmentsMessage } from "./attachmentMessage";

/**
 * @param text the text that was saved. That happens in any case, so nothing is lost
 * @param ids `unavailableAttachments` of the saved text
 */
export function reportUnavailableAttachments(text: string, ids: string[]): void {
    if (ids.length == 0) {
        return;
    }
    for (const id of ids) {
        // the image may still be in memory, and would look as if it was there
        attachmentCache.fail(id, new AttachmentError("NOT_FOUND"));
    }
    pushErrorMessage(unavailableAttachmentsMessage(text, ids));
}
