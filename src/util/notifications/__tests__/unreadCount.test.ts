import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createUnreadCount } from "../unreadCount";

/** Requests that are answered by the test */
function setup() {
    const requests: { resolve: (value: number) => void; reject: (error: unknown) => void }[] = [];
    const unread = createUnreadCount(
        () => new Promise<number>((resolve, reject) => requests.push({ resolve, reject })),
        (error) => error == "unsupported"
    );
    async function answer(value: number) {
        const refreshed = unread.refresh();
        requests.at(-1)!.resolve(value);
        await refreshed;
    }
    return { ...unread, requests, answer };
}

test("only the last request counts", async () => {
    const { count, refresh, requests } = setup();
    const first = refresh();
    const second = refresh();
    requests[1].resolve(2);
    requests[0].resolve(7);
    await Promise.all([first, second]);
    assert.equal(count.value, 2);
});

test("an own change counts more than a request that was sent before", async () => {
    const { count, refresh, set, requests } = setup();
    const refreshed = refresh();
    set(0);
    requests[0].resolve(3);
    await refreshed;
    assert.equal(count.value, 0);
});

test("a backend without notifications is asked once", async (context) => {
    const warn = context.mock.method(console, "warn", () => {});
    const { available, refresh, requests } = setup();
    const refreshed = refresh();
    requests[0].reject("unsupported");
    await refreshed;
    assert.equal(available.value, false);
    await refresh();
    assert.equal(requests.length, 1);
    assert.equal(warn.mock.callCount(), 0);
});

test("the number stays if there is no connection", async (context) => {
    context.mock.method(console, "warn", () => {});
    const { available, count, refresh, answer, requests } = setup();
    await answer(4);
    const refreshed = refresh();
    requests.at(-1)!.reject(new Error("offline"));
    await refreshed;
    assert.equal(count.value, 4);
    assert.equal(available.value, true);
});

test("more than before is an arrival, but not the first number and not an own change", async () => {
    const { arrivals, answer, set } = setup();
    await answer(3);
    assert.equal(arrivals.value, 0);
    set(5);
    await answer(5);
    await answer(2);
    assert.equal(arrivals.value, 0);
    await answer(3);
    assert.equal(arrivals.value, 1);
});

test("the next user starts without the number of the previous one", async () => {
    const { available, count, refresh, reset, answer, requests } = setup();
    await answer(3);
    const refreshed = refresh();
    reset();
    requests.at(-1)!.resolve(3);
    await refreshed;
    assert.equal(count.value, 0);
    assert.equal(available.value, undefined);
});
