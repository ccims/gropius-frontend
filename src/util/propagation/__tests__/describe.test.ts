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
    for (const value of ["text", "5", 5, true, "true", null, "null", ["a", 1], { a: 1 }, "", "a, b", '"quoted"']) {
        assert.deepEqual(parseValue(formatValue(value)), value);
    }
    assert.equal(formatValue("text"), "text");
    assert.equal(formatValue("5"), '"5"');
});
