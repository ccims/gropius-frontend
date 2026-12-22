/** Tests of the URL fields of an IMS */
import assert from "node:assert/strict";
import { test } from "node:test";
import { imsUrlRule, isImsUrlFieldSchema, normalizeImsUrl } from "../imsUrl";

test("URL fields are recognised by their schema", () => {
    assert.ok(isImsUrlFieldSchema({ type: "string", metadata: { format: "uri" } }));
    assert.ok(isImsUrlFieldSchema({ nullable: true, type: "string", metadata: { format: "uri" } }));
    assert.ok(!isImsUrlFieldSchema({ type: "string" }));
    assert.ok(!isImsUrlFieldSchema({ type: "string", metadata: { "gropius-node": "IMSUser" } }));
});

test("trailing slashes and whitespace are removed, an empty optional URL is null", () => {
    assert.equal(normalizeImsUrl(" https://acme.atlassian.net// ", false), "https://acme.atlassian.net");
    assert.equal(normalizeImsUrl("https://example.org/jira/", false), "https://example.org/jira");
    assert.equal(normalizeImsUrl("", true), null);
    assert.equal(normalizeImsUrl(null, true), null);
    assert.equal(normalizeImsUrl(null, false), "");
});

test("the rule accepts what the sync accepts", () => {
    for (const url of ["https://acme.atlassian.net", "http://localhost:8080/jira/", "HTTPS://Example.org"]) {
        assert.equal(imsUrlRule(url, false), true, url);
    }
    for (const url of [
        "",
        " ",
        null,
        undefined,
        "acme.atlassian.net",
        "https:acme.atlassian.net",
        "https://",
        "ftp://example.org",
        "javascript:alert(1)",
        "https://user:secret@example.org",
        "https://example.org/?a=1",
        "https://example.org/?",
        "https://example.org/#top",
        "https://example.org/a b"
    ]) {
        assert.equal(typeof imsUrlRule(url, false), "string", String(url));
    }
    assert.equal(imsUrlRule("", true), true);
    assert.equal(imsUrlRule("nonsense", true), "Must be a URL like https://example.org");
});
