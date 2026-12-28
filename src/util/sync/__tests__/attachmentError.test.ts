/** Tests of the errors of the attachment endpoints */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
    AttachmentError,
    attachmentErrorOf,
    displayProblem,
    uploadErrorMessage
} from "../../attachments/attachmentError";

const limits = { maxBytes: 10 * 1024 * 1024, contentTypes: ["image/png", "image/jpeg", "image/gif", "image/webp"] };

test("the code of the body decides, without one the status", () => {
    assert.equal(attachmentErrorOf(400, { code: "TOO_LARGE" }).code, "TOO_LARGE");
    const byStatus: [number, string][] = [
        [400, "INVALID_UPLOAD"],
        [401, "UNAUTHENTICATED"],
        [404, "NOT_FOUND"],
        [409, "NO_CONTENT"],
        [413, "TOO_LARGE"],
        [415, "TYPE_NOT_ALLOWED"],
        [429, "TOO_MANY_UPLOADS"],
        [503, "STORAGE_UNAVAILABLE"],
        [502, "NO_ANSWER"],
        [504, "NO_ANSWER"],
        [507, "QUOTA"],
        [500, "UNKNOWN"]
    ];
    for (const [status, code] of byStatus) {
        for (const body of [undefined, "<html>413</html>", { code: "SOMETHING_NEW" }, { code: 7 }, null]) {
            assert.equal(attachmentErrorOf(status, body).code, code);
        }
    }
    assert.equal(attachmentErrorOf(429, {}, "90").details.retryAfterSeconds, 90);
    assert.equal(attachmentErrorOf(429, {}, "Wed, 21 Oct 2026 07:28:00 GMT").details.retryAfterSeconds, undefined);
    assert.equal(attachmentErrorOf(429, {}, null).details.retryAfterSeconds, undefined);
});

test("messages for failed uploads", () => {
    const message = (code: AttachmentError["code"], details = {}) =>
        uploadErrorMessage(["a.png"], new AttachmentError(code, details), limits);
    assert.equal(message("TOO_LARGE"), '"a.png" was not uploaded: images may have at most 10 MB.');
    assert.equal(
        message("TYPE_NOT_ALLOWED"),
        '"a.png" was not uploaded: only PNG, JPEG, GIF and WebP images are allowed.'
    );
    assert.match(message("TOO_MANY_UPLOADS", { retryAfterSeconds: 61 }), /Try again in 2 minutes\.$/);
    assert.match(message("TOO_MANY_UPLOADS"), /Try again later\.$/);
    assert.match(message("QUOTA"), /storage of this server is full/);
    assert.match(message("UNAUTHENTICATED"), /no longer logged in/);
    assert.doesNotMatch(message("NO_ANSWER"), /connection/);
    assert.match(uploadErrorMessage(["a", "b"], new AttachmentError("NETWORK"), null), /^2 files were not uploaded: /);
});

test("what is shown for images that cannot be loaded", () => {
    const problem = (code: AttachmentError["code"], details = {}) => displayProblem(new AttachmentError(code, details));
    // the server does not say which of the two it is
    assert.match(problem("NOT_FOUND").text, /does not exist, or you may not see it/);
    assert.equal(problem("NOT_FOUND").retry, false);
    assert.equal(problem("TOO_MANY_UPLOADS").retry, true);
    assert.deepEqual(problem("NO_CONTENT", { state: "PENDING" }), {
        text: "Image is not available yet",
        retry: true,
        sourceUrl: undefined
    });
    const missing = { state: "MISSING", reason: "TOO_LARGE", sourceUrl: "https://example.org/1" };
    assert.deepEqual(problem("NO_CONTENT", missing), {
        text: "Image is too large for Gropius",
        retry: false,
        sourceUrl: "https://example.org/1"
    });
    assert.equal(problem("NO_CONTENT", { state: "MISSING", reason: "NEW" }).text, "Image is missing");
    assert.equal(problem("STORAGE_UNAVAILABLE").retry, true);
});
