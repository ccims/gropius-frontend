/** Tests of the conversion of a search text to a Lucene query */
import assert from "node:assert/strict";
import { test } from "node:test";
import { transformSearchQuery } from "../../searchQueryTransformer";

test("a slash separates words", () => {
    assert.equal(transformSearchQuery("acme/mob"), "acme mob*");
    assert.equal(transformSearchQuery("acme/"), "acme*");
    assert.equal(transformSearchQuery("/"), undefined);
    assert.equal(transformSearchQuery('"acme/mob"'), '"acme/mob"');
});

test("special characters are escaped", () => {
    assert.equal(transformSearchQuery("a[0]"), "a\\[0\\]*");
    assert.equal(transformSearchQuery("f(x) {y}"), "f\\(x\\) \\{y\\}*");
});
