/** Tests of the images of attachments in memory */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { AttachmentCache } from "../../attachments/attachmentCache";
import { AttachmentError } from "../../attachments/attachmentError";

function setup(options: { parallel?: number; maxIdleBytes?: number } = {}) {
    const loads: { id: string; resolve: (bytes: number) => Promise<void>; reject: (e: unknown) => Promise<void> }[] =
        [];
    const live = new Set<string>();
    let next = 0;
    const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
    const cache = new AttachmentCache({
        load: (id) =>
            new Promise((resolve, reject) =>
                loads.push({
                    id,
                    resolve: (bytes) => (resolve(new Blob([new Uint8Array(bytes)])), settle()),
                    reject: (error) => (reject(error), settle())
                })
            ),
        parallel: options.parallel ?? 4,
        idleMs: 1000,
        idleErrorMs: 100,
        maxIdleBytes: options.maxIdleBytes ?? 100,
        createUrl: () => {
            const url = `blob:${next++}`;
            live.add(url);
            return url;
        },
        revokeUrl: (url) => assert.ok(live.delete(url), `${url} revoked twice`)
    });
    return { cache, loads, live };
}

test("an image is loaded once and its address is released after the last use", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        const { cache, loads, live } = setup();
        let changes = 0;
        const a = cache.acquire("1", () => changes++);
        const b = cache.acquire("1", () => changes++);
        assert.equal(loads.length, 1);
        assert.deepEqual(a.image, {});
        await loads[0].resolve(10);
        assert.equal(changes, 2);
        assert.equal(a.image.url, "blob:0");
        assert.ok(cache.has("1"));
        a.release();
        a.release();
        mock.timers.tick(5000);
        assert.equal(live.size, 1);
        b.release();
        mock.timers.tick(999);
        // shown again in time
        const c = cache.acquire("1", () => {});
        assert.equal(c.image.url, "blob:0");
        mock.timers.tick(5000);
        assert.equal(live.size, 1);
        c.release();
        mock.timers.tick(1000);
        assert.equal(live.size, 0);
        assert.ok(!cache.has("1"));
        cache.acquire("1", () => {});
        assert.equal(loads.length, 2);
    } finally {
        mock.timers.reset();
    }
});

test("unused images are limited, the oldest go first, used ones stay", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        const { cache, loads, live } = setup({ maxIdleBytes: 100 });
        const handles = ["1", "2", "3"].map((id) => cache.acquire(id, () => {}));
        for (const load of loads) {
            await load.resolve(60);
        }
        handles[1].release();
        handles[0].release();
        assert.deepEqual([...live], ["blob:0", "blob:2"]);
        assert.ok(!cache.has("2"));
        assert.ok(cache.has("3"));
    } finally {
        mock.timers.reset();
    }
});

test("a failure is not repeated at once, but can be tried again", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        const { cache, loads } = setup();
        const states: string[] = [];
        const a = cache.acquire("1", () => states.push(a.image.error?.code ?? a.image.url ?? "loading"));
        await loads[0].reject(new AttachmentError("NETWORK"));
        cache.acquire("1", () => {}).release();
        assert.equal(loads.length, 1);
        a.retry();
        a.retry();
        assert.equal(loads.length, 2);
        await loads[1].resolve(1);
        a.retry();
        assert.equal(loads.length, 2);
        assert.deepEqual(states, ["NETWORK", "loading", "blob:0"]);
        // unexpected failures too
        const b = cache.acquire("2", () => {});
        await loads[2].reject(new TypeError("x"));
        assert.equal(b.image.error?.code, "UNKNOWN");
        b.release();
        mock.timers.tick(100);
        cache.acquire("2", () => {});
        assert.equal(loads.length, 4);
    } finally {
        mock.timers.reset();
    }
});

test("few loads at the same time, none for images nobody waits for", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        const { cache, loads, live } = setup({ parallel: 1 });
        const handles = ["1", "2", "3"].map((id) => cache.acquire(id, () => {}));
        assert.equal(loads.length, 1);
        handles[1].release();
        // released while it is loading: kept for a while like any other
        handles[0].release();
        await loads[0].resolve(1);
        assert.deepEqual(
            loads.map((load) => load.id),
            ["1", "3"]
        );
        assert.ok(cache.has("1"));
        mock.timers.tick(1000);
        assert.equal(live.size, 0);
    } finally {
        mock.timers.reset();
    }
});

test("an image the server lost is not shown from memory", async () => {
    const { cache, loads, live } = setup();
    let changes = 0;
    const a = cache.acquire("1", () => changes++);
    cache.fail("1", new AttachmentError("NOT_FOUND"));
    assert.equal(changes, 0, "still loading, the server will say it itself");
    await loads[0].resolve(1);
    cache.fail("1", new AttachmentError("NOT_FOUND"));
    cache.fail("1", new AttachmentError("NOT_FOUND"));
    assert.equal(a.image.error?.code, "NOT_FOUND");
    assert.equal(changes, 2);
    assert.equal(live.size, 0);
    a.release();
    // nobody shows it: asked again next time
    cache.acquire("2", () => {}).release();
    const b = cache.acquire("2", () => {});
    await loads[1].resolve(1);
    b.release();
    cache.fail("2", new AttachmentError("NOT_FOUND"));
    cache.fail("unknown", new AttachmentError("NOT_FOUND"));
    assert.equal(cache.has("2"), false);
    assert.equal(live.size, 0);
});

test("a removed image never comes back", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
        const { cache, loads, live } = setup({ parallel: 2 });
        const states: string[] = [];
        const show = (id: string) => {
            const handle = cache.acquire(id, () => states.push(`${id} ${handle.image.error?.details.state}`));
            return handle;
        };
        // shown, being loaded, waiting, not shown any more, and never shown
        const idle = show("idle");
        await loads[0].resolve(1);
        idle.release();
        const shown = show("shown");
        await loads[1].resolve(1);
        const loading = show("loading");
        const other = show("other");
        const waiting = show("waiting");
        states.length = 0;
        for (const id of ["shown", "loading", "waiting", "idle", "new"]) {
            cache.remove(id);
        }
        assert.deepEqual(states, ["shown REMOVED", "loading REMOVED", "waiting REMOVED"]);
        assert.equal(live.size, 0);
        // the content arrives after all
        await loads[2].resolve(1);
        await loads[3].resolve(1);
        assert.equal(loads.length, 4, "neither the waiting one nor any other is loaded");
        assert.equal(loading.image.error?.details.state, "REMOVED");
        assert.ok(other.image.url);
        for (const handle of [shown, loading, waiting]) {
            handle.retry();
            handle.release();
        }
        mock.timers.tick(5000);
        for (const id of ["shown", "loading", "waiting", "idle", "new"]) {
            assert.equal(show(id).image.error?.details.state, "REMOVED");
            assert.ok(!cache.has(id));
        }
        assert.equal(loads.length, 4);
        assert.equal(live.size, 1);
    } finally {
        mock.timers.reset();
    }
});
