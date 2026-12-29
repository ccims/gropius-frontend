import { strict as assert } from "node:assert";
import { test } from "node:test";
import { computed, createApp, watchEffect } from "vue";
import { createMemoryHistory, createRouter, matchedRouteKey } from "vue-router";
import { useRouteParam } from "../useRouteParam";

/** Opens the page and records the values of the parameter the page sees */
async function openPage(path: string, name: string) {
    const page = { template: "" };
    const other = { template: "" };
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            { path: "/projects/:trackable", component: page, children: [{ path: "boards/:board?", component: page }] },
            { path: "/projects/:trackable/details", component: page },
            { path: "/components/:trackable", component: other }
        ]
    });
    await router.push(path);
    const app = createApp({}).use(router);
    app.provide(
        matchedRouteKey,
        computed(() => router.currentRoute.value.matched[0])
    );
    const seen: (string | undefined)[] = [];
    app.runWithContext(() => {
        const value = useRouteParam<string | undefined>(name);
        watchEffect(() => seen.push(value.value), { flush: "sync" });
    });
    return { router, seen };
}

test("a page does not take the parameter of the next page for its own", async () => {
    const { router, seen } = await openPage("/projects/p1", "trackable");
    await router.push("/components/c1");
    assert.deepEqual(seen, ["p1"]);
});

test("a page that stays open follows the parameter", async () => {
    const { router, seen } = await openPage("/projects/p1", "trackable");
    await router.push("/projects/p1/boards/b1");
    await router.push("/projects/p2");
    assert.deepEqual(seen, ["p1", "p2"]);
});

test("an optional parameter becomes undefined when it is left out", async () => {
    const { router, seen } = await openPage("/projects/p1/boards/b1", "board");
    await router.push("/projects/p1/boards");
    assert.equal(seen[0], "b1");
    assert.ok(!seen.at(-1));
});

test("a page that stays open for another route follows the parameters", async () => {
    const trackable = await openPage("/projects/p1", "trackable");
    await trackable.router.push("/projects/p2/details");
    assert.deepEqual(trackable.seen, ["p1", "p2"]);
    const board = await openPage("/projects/p1/boards/b1", "board");
    await board.router.push("/projects/p1/details");
    assert.deepEqual(board.seen, ["b1", undefined]);
});
