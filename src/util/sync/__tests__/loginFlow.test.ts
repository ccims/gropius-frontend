/** Tests of what happens after the login service has sent the user back */
import assert from "node:assert/strict";
import { test } from "node:test";
import { RESTART_STATE, finishLogin } from "../../loginFlow";

const refused = (status: number, data: unknown) => ({ message: "Request failed", response: { status, data } });
const login = { code: "code", state: "{}" };
const failWith = (error: unknown) => () => Promise.reject(error);

test("a login that works", async () => {
    const codes: string[] = [];
    const result = await finishLogin(login, async (code) => {
        codes.push(code);
        return true;
    });
    assert.equal(result, "done");
    assert.deepEqual(codes, ["code"]);
});

test("nothing is tried again without the user if the login service does not work", async () => {
    const errors: [unknown, string][] = [
        [refused(429, {}), "There were too many attempts to log in. Wait a minute before you try again"],
        [refused(502, "<html>"), "The server did not answer properly (status code 502)"],
        [refused(400, { error: "invalid_client" }), "The server refused the request (status code 400)"],
        [Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" }), "There is no connection to the server"]
    ];
    for (const [error, message] of errors) {
        for (const state of ["{}", RESTART_STATE]) {
            assert.deepEqual(await finishLogin({ code: "code", state }, failWith(error)), { error: message });
        }
    }
    // the tokens were given, but could not be renewed
    assert.deepEqual(await finishLogin(login, async () => false), {
        error: "The login service did not confirm the login"
    });
});

test("an expired code starts a new login, but only once", async () => {
    const expired = refused(400, { error: "invalid_grant" });
    assert.equal(await finishLogin(login, failWith(expired)), "restart");
    assert.equal(await finishLogin({ code: "code" }, failWith(expired)), "restart");
    assert.deepEqual(await finishLogin({ code: "code", state: RESTART_STATE }, failWith(expired)), {
        error: "The login is not valid any more"
    });
});

test("no code", async () => {
    const never = () => assert.fail("There is nothing to request");
    assert.deepEqual(await finishLogin({}, never), { error: "You are not logged in" });
    assert.deepEqual(await finishLogin({ code: "" }, never), { error: "You are not logged in" });
    assert.deepEqual(await finishLogin({ error: "invalid_request" }, never), {
        error: "The login service refused the login"
    });
});
