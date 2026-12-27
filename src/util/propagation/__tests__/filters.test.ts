import { strict as assert } from "node:assert";
import { test } from "node:test";
import { canonicalJson, matchesFieldCondition, matchesMetaFilter, matchesWildcard } from "../filters";

test("wildcards: whole text, case-insensitive, no regular expressions", () => {
    assert.ok(matchesWildcard("API", "api"));
    assert.ok(!matchesWildcard("api", "my-api"));
    assert.ok(matchesWildcard("*api", "my-API"));
    assert.ok(matchesWildcard("a*b*c", "a-b-b-c"));
    assert.ok(!matchesWildcard("a*b*c", "a-c-b"));
    assert.ok(matchesWildcard("*", ""));
    assert.ok(!matchesWildcard("ab*bc", "abc"));
    assert.ok(!matchesWildcard("a*b*b", "ab"));
    assert.ok(!matchesWildcard("a.c", "abc"));
    assert.ok(!matchesWildcard("(", "a"));
    assert.ok(matchesWildcard("", ""));
    // would take exponential time with backtracking
    assert.ok(!matchesWildcard("*a".repeat(5000) + "b", "a".repeat(20000)));
});

test("conditions on templated fields", () => {
    const check = (op: string, value: any, field: any) =>
        matchesFieldCondition((op == "exists" ? { op } : { op, value }) as any, field);
    assert.ok(check("equals", { a: 1, b: [2] }, { b: [2], a: 1 }));
    assert.ok(!check("equals", "1", 1));
    assert.ok(check("equals", null, null));
    assert.ok(check("notEquals", 1, null));
    assert.ok(check("in", ["a", "b"], "b"));
    assert.ok(check("less", 3, 2));
    assert.ok(!check("less", 2, 2));
    assert.ok(check("greater", "2025-01-01", "2026-01-01"));
    assert.ok(!check("greater", "1", 2));
    assert.ok(!check("less", 3, null));
    assert.ok(!check("less", "3", 2));
    assert.ok(check("exists", undefined, false));
    assert.ok(!check("exists", undefined, null));
});

test("a field that is missing only matches notEquals", () => {
    const conditions = [
        { op: "equals", value: null },
        { op: "in", value: [null] },
        { op: "less", value: 1 },
        { op: "greater", value: "" },
        { op: "exists" }
    ] as const;
    conditions.forEach((condition) => assert.ok(!matchesFieldCondition(condition as any, undefined), condition.op));
    assert.ok(matchesFieldCondition({ op: "notEquals", value: null }, undefined));
});

test("and, or and not", () => {
    const check = (filter: any) => matchesMetaFilter<{ is: boolean }>(filter, ({ is }) => is);
    const [yes, no] = [{ is: true }, { is: false }];
    assert.ok(check({ and: [] }));
    assert.ok(!check({ or: [] }));
    assert.ok(!check({ and: [yes, no] }));
    assert.ok(check({ or: [no, { not: no }] }));
    assert.ok(!check({ not: { and: [yes, { or: [no, yes] }] } }));
});

test("canonical JSON does not depend on the order of keys", () => {
    assert.equal(canonicalJson({ b: [1, { d: null, c: "x" }], a: true }), '{"a":true,"b":[1,{"c":"x","d":null}]}');
});
