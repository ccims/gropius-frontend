import { strict as assert } from "node:assert";
import { test } from "node:test";
import { type TextPart, describeFilter, describeInterRule, describeSchema, formatValue, parseValue } from "../describe";
import { defaultInterRule, defaultSchema, dependentsPreset } from "../presets";

const names = new Map([
    ["1", "Service"],
    ["2", "Library"],
    ["3", "Bug"]
]);
const textOf = (parts: TextPart[]) => parts.map(({ text }) => text).join("");

test("filters are described with names", () => {
    const describe = (filter: any) => textOf(describeFilter(filter, names));
    assert.equal(describe({}), "any");
    assert.equal(
        describe({ template: ["1", "2"], name: "api*" }),
        "name matches “api*”, template is Service or Library"
    );
    assert.equal(
        describe({ kind: "interface", component: { template: ["1"] } }),
        "is an interface, component: template is Service"
    );
    assert.equal(
        describe({ or: [{ type: ["3"] }, { not: { characteristics: ["urgent"] } }] }),
        "(type is Bug) or (not (characteristic is urgent))"
    );
    assert.equal(
        describe({ templatedFields: { cpu: { op: "greater", value: 3 }, owner: { op: "exists" } } }),
        "field “cpu” is greater than 3, field “owner” is set"
    );
    assert.equal(describe({ and: [] }), "any");
    assert.equal(describe({ or: [] }), "none");
    assert.equal(describe({ template: [] }), "no template");
});

test("the description of a long filter is cut off, and says how much is missing", () => {
    const describe = (filter: any) => describeFilter(filter, names);
    const combination = describe({ and: Array.from({ length: 1999 }, () => ({})) });
    assert.ok(combination.length < 200);
    assert.match(textOf(combination), /^\(any\) and .* and \(any\), and 1,950 more$/);
    const list = describe({ or: [{ template: Array.from({ length: 100 }, () => "1") }, { type: ["3"] }] });
    // 1 for the combination, 1 for the condition, 48 entries; then 52 entries and the other condition with its entry
    assert.match(textOf(list), /, and 54 more$/);
    const fields = { a: { op: "in", value: Array.from({ length: 60 }, () => 1) }, b: { op: "exists" } };
    assert.match(textOf(describe({ templatedFields: fields })), /^field “a” is one of \[1,.*1\], .*, and 13 more$/);
    assert.ok(!textOf(describe({ template: Array.from({ length: 49 }, () => "1") })).includes("more"));
    assert.ok(textOf(describe({ template: ["x".repeat(100000)] })).length < 300);
});

test("unknown ids are marked", () => {
    const parts = describeFilter({ template: ["1", "gone"] }, names);
    assert.deepEqual(
        parts.filter(({ unknown }) => unknown),
        [{ text: "unknown (gone)", unknown: true }]
    );
    const rule = describeInterRule(defaultInterRule("Rule", "gone"), dependentsPreset(), names);
    assert.deepEqual(rule.at(-1)!.text, [{ text: "gone", unknown: true }]);
    const schema = describeSchema({ ...defaultSchema("Schema"), type: "gone" }, names);
    assert.ok(schema.some(({ text }) => text.some(({ unknown }) => unknown)));
});

test("values keep their kind when they are edited as text", () => {
    for (const value of [
        "text",
        "5",
        5,
        "1.10",
        "1.1",
        1.1,
        -3,
        1e30,
        "007",
        true,
        "true",
        null,
        "null",
        ["a", 1],
        { a: 1 },
        "",
        "a, b",
        '"quoted"'
    ]) {
        assert.deepEqual(parseValue(formatValue(value)), value);
    }
    assert.equal(formatValue("text"), "text");
    assert.equal(formatValue("5"), '"5"');
    // a version is not a number
    assert.equal(parseValue("1.10"), "1.10");
    assert.equal(parseValue("1e3"), "1e3");
    assert.equal(parseValue("1.1"), 1.1);
});
