import { useAppStore } from "@/store/app";
import axios from "axios";
import { strict as assert } from "node:assert";
import { type TestContext, test } from "node:test";
import { createPinia, setActivePinia } from "pinia";

(globalThis as any).window = new EventTarget();

const seconds = () => Date.now() / 1000;
const tokenUntil = (exp: number) =>
    ["{}", JSON.stringify({ aud: ["backend"], iat: 0, exp })].map((part) => btoa(part)).join(".") + ".signature";

/** @param answers of the login service, a status, a body or "no answer"; the last one is repeated */
function storeWith({ mock }: TestContext, answers: (number | string | object)[], answerAfterMs = 0) {
    mock.method(console, "error", () => {});
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1e12 });
    setActivePinia(createPinia());
    const store = useAppStore();
    store.accessToken = tokenUntil(seconds() - 1);
    store.refreshToken = "refresh";
    const used: string[] = [];
    mock.method(axios, "post", async (_url: string, body: { refresh_token: string }) => {
        used.push(body.refresh_token);
        if (answerAfterMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, answerAfterMs));
        }
        const answer = answers.length > 1 ? answers.shift()! : answers[0];
        if (typeof answer == "number") {
            throw Object.assign(new Error("refused"), { response: { status: answer } });
        }
        if (answer == "no answer") {
            throw Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
        }
        return { data: answer };
    });
    /** Lets the time pass until everything is settled */
    const settled = async <T>(promise: Promise<T>): Promise<T> => {
        let isSettled = false;
        promise.finally(() => (isSettled = true)).catch(() => {});
        for (let i = 0; i < 1000 && !isSettled; i++) {
            await new Promise((resolve) => setImmediate(resolve));
            mock.timers.tick(100);
        }
        assert.ok(isSettled, "goes on without an end");
        return await promise;
    };
    return { store, used, settled };
}

const newTokens = { access_token: tokenUntil(2e9), refresh_token: "next" };

test("the tokens are renewed after answers that say nothing about them", async (context) => {
    const { store, used, settled } = storeWith(context, [502, "no answer", "<html>of a proxy</html>", newTokens]);
    assert.equal(await settled(store.getAccessToken()), newTokens.access_token);
    assert.deepEqual([store.refreshToken, used.length, store.errors], ["next", 4, []]);
});

test("the tokens are kept if the login service cannot be reached, and it is not asked without an end", async (context) => {
    for (const answer of [502, 429, "no answer"]) {
        const { store, used, settled } = storeWith(context, [answer]);
        const old = store.accessToken;
        // all of them wait for the same attempts
        const tokens = await settled(Promise.all([1, 2, 3].map(() => store.getAccessToken())));
        assert.deepEqual(tokens, [old, old, old]);
        assert.equal(await settled(store.isLoggedIn()), true);
        assert.deepEqual([store.refreshToken, used.length, store.errors.length], ["refresh", 4, 1]);
        context.mock.timers.tick(10_000);
        await settled(store.getAccessToken());
        assert.equal(used.length, 8);
        context.mock.reset();
    }
});

test("a refusal logs out at once", async (context) => {
    for (const answer of [400, 401]) {
        const { store, used, settled } = storeWith(context, [answer]);
        assert.ok(!(await settled(store.isLoggedIn())));
        assert.deepEqual([store.accessToken, store.refreshToken, used.length], ["", "", 1]);
        context.mock.reset();
    }
});

test("who logs out while the tokens are renewed stays logged out", async (context) => {
    const { store, used, settled } = storeWith(context, [502, newTokens]);
    const pending = store.getAccessToken();
    await new Promise((resolve) => setImmediate(resolve));
    store.logout();
    await settled(pending);
    assert.deepEqual([store.accessToken, store.refreshToken, used.length, store.errors], ["", "", 1, []]);
});

test("there is no further attempt if the first ones took long", async (context) => {
    // [how long an answer takes, attempts]
    for (const [duration, attempts] of [
        [60_000, 1],
        [8_000, 2],
        [1_000, 4]
    ]) {
        const { store, used, settled } = storeWith(context, [504], duration);
        await settled(store.getAccessToken());
        assert.deepEqual([store.refreshToken, used.length, store.errors.length], ["refresh", attempts, 1]);
        context.mock.reset();
    }
});

test("an answer that comes late is used", async (context) => {
    const { store, used, settled } = storeWith(context, [newTokens], 60_000);
    assert.equal(await settled(store.getAccessToken()), newTokens.access_token);
    assert.equal(used.length, 1);
});
