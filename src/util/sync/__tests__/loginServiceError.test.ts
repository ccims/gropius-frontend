/** Tests of the messages for refused login service requests */
import assert from "node:assert/strict";
import { test } from "node:test";
import { loginServiceErrorReason, withLoginServiceReason } from "../../loginServiceError";

const refused = (status: number, data: unknown) => ({ message: "Request failed", response: { status, data } });

test("the reason of a refused request is shown after the message", () => {
    const error = refused(400, { statusCode: 400, message: "baseUrl is not a valid URL" });
    assert.equal(withLoginServiceReason("Error creating X")(error), "Error creating X: baseUrl is not a valid URL");
    assert.equal(loginServiceErrorReason(refused(400, { message: ["a", 1, "b\n c"] })), "a; b c");
    // stays text, the snackbar does not render HTML
    assert.equal(loginServiceErrorReason(refused(400, { message: "<b>x</b>" })), "<b>x</b>");
    assert.equal(loginServiceErrorReason(refused(400, { message: "x".repeat(900) }))!.length, 501);
});

test("without a reason only the message is shown", () => {
    for (const error of [
        refused(500, { message: "Internal server error" }),
        refused(400, "<html>Bad gateway</html>"),
        refused(400, { message: { nested: true } }),
        refused(400, { message: " " }),
        refused(404, null),
        new Error("Network Error"),
        undefined
    ]) {
        assert.equal(withLoginServiceReason("Error")(error), "Error");
    }
});
