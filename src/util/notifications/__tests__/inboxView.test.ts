import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parseChoices, parseView, seenUntil } from "../inboxView";

test("an unknown part of the inbox is the inbox", () => {
    assert.equal(parseView("done"), "done");
    assert.equal(parseView("constructor"), "inbox");
    assert.equal(parseView(undefined), "inbox");
});

test("unknown choices are left out", () => {
    assert.deepEqual(parseChoices("b,x,a", ["a", "b", "c"]), ["a", "b"]);
    assert.deepEqual(parseChoices(undefined, ["a"]), []);
});

test("an entry that is shown was seen, also if the clock of the device is behind", () => {
    const loaded = new Date("2026-12-28T10:00:00Z");
    assert.deepEqual(seenUntil(loaded, []), loaded);
    assert.deepEqual(seenUntil(loaded, ["2026-12-28T09:00:00Z"]), loaded);
    assert.deepEqual(seenUntil(loaded, ["2026-12-28T10:05:00Z"]), new Date("2026-12-28T10:05:00Z"));
});
