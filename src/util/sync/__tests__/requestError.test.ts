/** Tests of the messages for failed requests */
import { AxiosError } from "axios";
import { ClientError, GraphQLClient } from "graphql-request";
import assert from "node:assert/strict";
import { test } from "node:test";
import { requestErrorMessage } from "../../requestError";

const QUERY = "mutation save($input: String!) { save(input: $input) }";

/** The error of the client the frontend uses, for an answer of the server */
async function failWith(fetch: () => Promise<Response>): Promise<unknown> {
    const client = new GraphQLClient("http://localhost/api/graphql", { fetch });
    return await client.request(QUERY, { input: "secret text" }).then(
        () => assert.fail("The request did not fail"),
        (error) => error
    );
}

function answer(status: number, body: string, type = "text/html"): () => Promise<Response> {
    return async () => new Response(body, { status, headers: { "content-type": type } });
}

test("an answer that is not from the backend gives the status code, not the request", async () => {
    const error = await failWith(answer(502, "bad gateway"));
    // without this the test would not show anything
    assert.ok(error instanceof ClientError && error.message.includes("secret text"));
    assert.equal(requestErrorMessage(error), "The server did not answer properly (status code 502)");
    assert.equal(
        requestErrorMessage(await failWith(answer(504, "{}", "application/json"))),
        "The server did not answer properly (status code 504)"
    );
    assert.equal(
        requestErrorMessage(await failWith(answer(413, "<html>Too large</html>"))),
        "The server refused the request (status code 413)"
    );
    for (const type of ["text/html", "application/json"]) {
        const page = await failWith(answer(200, "<html>Maintenance</html>", type));
        assert.equal(requestErrorMessage(page), "The server did not answer properly");
    }
});

test("a request without an answer", async () => {
    for (const message of [
        "Failed to fetch",
        "NetworkError when attempting to fetch resource.",
        "Load failed",
        "The network connection was lost."
    ]) {
        const error = await failWith(() => Promise.reject(new TypeError(message)));
        assert.equal(requestErrorMessage(error), "There is no connection to the server");
    }
    assert.equal(
        requestErrorMessage(new AxiosError("Network Error", "ERR_NETWORK")),
        "There is no connection to the server"
    );
});

test("messages of the backend stay as they are, whatever the status is", async () => {
    const body = JSON.stringify({ errors: [{}, { message: "User does not have permission" }, { message: "Other" }] });
    for (const status of [200, 400, 500]) {
        const error = await failWith(answer(status, body, "application/json"));
        assert.equal(requestErrorMessage(error), "User does not have permission");
    }
});

test("errors that are not from a request keep their message", () => {
    assert.equal(requestErrorMessage(new Error("Node not found")), "Node not found");
    const mistake = "Cannot read properties of undefined";
    assert.equal(requestErrorMessage(new TypeError(mistake)), mistake);
    assert.equal(requestErrorMessage("text"), "text");
    assert.equal(requestErrorMessage(undefined), "undefined");
});
