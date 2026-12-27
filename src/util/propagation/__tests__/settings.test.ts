import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
    type ConflictDecision,
    checkCharacteristics,
    checkFieldName,
    checkLength,
    checkValue,
    saveRules,
    textAfterSave,
    textOfRules
} from "../settings";

test("a field can only have one row in a form", () => {
    const rows = [{ name: "cpu" }, { name: "owner" }, { name: "cpu" }, { name: null }];
    assert.equal(checkFieldName("owner", rows), true);
    assert.equal(checkFieldName("cpu", rows), "There is another row for this field");
    assert.equal(checkFieldName(null, rows), "Field is a required field");
    assert.equal(checkFieldName("", rows), "Field is a required field");
});

test("point k: changes in the JSON editor are kept if a rule is saved elsewhere on the page", () => {
    const [before, after] = [
        { version: 1, a: 1 },
        { version: 1, a: 2 }
    ];
    const saved = textOfRules(before);
    assert.equal(textAfterSave(saved, saved, after), textOfRules(after));
    assert.equal(textAfterSave('{ "version": 1, "a": 3 }', saved, after), '{ "version": 1, "a": 3 }');
    assert.equal(textAfterSave("{ not finished", saved, after), "{ not finished");
    // the editor itself saved: the text is no change any more, although the server sorted the keys
    assert.equal(
        textAfterSave('{ "version": 1, "a": 2 }', saved, { a: 2, version: 1 }),
        textOfRules({ a: 2, version: 1 })
    );
});

test("point l: rules that were changed by somebody else are not overwritten without asking", async () => {
    async function run(stored: unknown, decision: ConflictDecision) {
        const log: unknown[] = [];
        const result = await saveRules({ a: 1, b: 2 }, "mine", {
            load: async () => stored,
            save: async (config) => (log.push(config), "saved"),
            decide: async () => (log.push("asked"), decision)
        });
        return { result, log };
    }
    assert.deepEqual(await run({ b: 2, a: 1 }, "cancel"), { result: "saved", log: ["mine"] });
    assert.deepEqual(await run("theirs", "cancel"), { result: undefined, log: ["asked"] });
    assert.deepEqual(await run("theirs", "load"), { result: "theirs", log: ["asked"] });
    assert.deepEqual(await run(null, "load"), { result: null, log: ["asked"] });
    assert.deepEqual(await run("theirs", "overwrite"), { result: "saved", log: ["asked", "mine"] });
    // an earlier attempt has saved them, only the answer was lost
    assert.deepEqual(await run("mine", "cancel"), { result: "mine", log: [] });
});

test("the forms have the same limits as the validator", () => {
    assert.equal(checkLength(undefined), true);
    assert.equal(checkLength("x".repeat(200)), true);
    assert.equal(checkLength("x".repeat(201)), "At most 200 characters");
    assert.equal(checkLength("x".repeat(201), 1000), true);
    const characteristics = (count: number) => Array.from({ length: count }, (_, index) => `${index}`);
    assert.equal(checkCharacteristics(characteristics(100)), true);
    assert.equal(checkCharacteristics(characteristics(101)), "At most 100 characteristics");
    assert.equal(checkCharacteristics(characteristics(101), Infinity), true);
    assert.equal(checkCharacteristics(["a", "x".repeat(201)]), "At most 200 characters");
});

test("a value with a number that is too large is refused, a text that looks like one is not", () => {
    assert.equal(checkValue("[1, 1e400]"), "A number is too large");
    for (const text of ["1e400", "[1, 1e300]", "", null]) {
        assert.equal(checkValue(text), true);
    }
});
