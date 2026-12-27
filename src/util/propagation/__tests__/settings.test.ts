import { strict as assert } from "node:assert";
import { test } from "node:test";
import { checkFieldName, textAfterSave, textOfRules } from "../settings";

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
