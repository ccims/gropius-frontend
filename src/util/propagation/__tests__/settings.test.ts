import { strict as assert } from "node:assert";
import { test } from "node:test";
import { checkFieldName } from "../settings";

test("a field can only have one row in a form", () => {
    const rows = [{ name: "cpu" }, { name: "owner" }, { name: "cpu" }, { name: null }];
    assert.equal(checkFieldName("owner", rows), true);
    assert.equal(checkFieldName("cpu", rows), "There is another row for this field");
    assert.equal(checkFieldName(null, rows), "Field is a required field");
    assert.equal(checkFieldName("", rows), "Field is a required field");
});
