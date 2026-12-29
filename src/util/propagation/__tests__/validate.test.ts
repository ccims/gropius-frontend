import { strict as assert } from "node:assert";
import { test } from "node:test";
import { askedCharacteristicsOf, characteristicsOf, referencedIds } from "../config";
import { dependentsPreset, emptyConfig } from "../presets";
import {
    MAX_FILTER_DEPTH,
    MAX_FILTER_PARTS,
    MAX_CHARACTERISTICS,
    MAX_FIELDS,
    MAX_NAME_LENGTH,
    MAX_RULES,
    MAX_SCHEMAS,
    MAX_TITLE_LENGTH,
    parsePropagationConfig,
    validatePropagationConfig
} from "../validate";
import { componentInterface, config, inter, interfaceInterface, schema } from "./testGraph";

/** The problems of the document as `path: message` */
const problemsOf = (document: unknown) =>
    validatePropagationConfig(document).map(({ path, message }) => `${path}: ${message}`);

test("the preset, an empty document and a document with everything are valid", () => {
    assert.deepEqual(problemsOf(dependentsPreset()), []);
    assert.deepEqual(problemsOf(emptyConfig()), []);
    assert.deepEqual(
        problemsOf(
            config(
                [
                    inter({
                        filterIssue: {
                            and: [{ template: ["a"], type: [], state: ["b"], characteristics: ["c"] }, { or: [{}] }]
                        },
                        filterRelation: { not: { templatedFields: { "a b": { op: "in", value: [1] } } } },
                        filterRelationStart: { kind: "interface", name: "x*", component: { not: { name: "y" } } }
                    })
                ],
                [
                    componentInterface({ direction: "both" }),
                    interfaceInterface({ filterDependencyName: "d", direction: "both" })
                ],
                {
                    default: schema({
                        title: null,
                        template: "t",
                        templatedFields: { a: true, b: { value: null } },
                        relationToSource: { type: "r", direction: "incoming" }
                    })
                }
            )
        ),
        []
    );
});

test("problems name the path", () => {
    assert.deepEqual(problemsOf(null), [": must be an object"]);
    assert.deepEqual(problemsOf({ ...emptyConfig(), version: 2, other: 1 }), ["version: must be 1"]);
    assert.deepEqual(problemsOf({}), ["version: is missing"]);
    assert.deepEqual(problemsOf({ version: 1, more: 1, schemas: [], interComponentRules: {} }), [
        "more: unknown key",
        "intraComponentRules: is missing",
        "schemas: must be an object",
        "interComponentRules: must be an array"
    ]);
    assert.deepEqual(
        problemsOf(
            config(
                [inter({ schema: "none", direction: "up" as any, filterRelation: { name: "x" } as any })],
                [{ kind: "other" } as any, componentInterface({ direction: "forward" })],
                { "a b": schema({ title: 1 as any, templatedFields: { x: 1 } as any, characteristics: [2] as any }) }
            )
        ),
        [
            'schemas["a b"].title: must be a string, true or null',
            'schemas["a b"].templatedFields.x: must be true or an object with the key value',
            'schemas["a b"].characteristics[0]: must be a string',
            "interComponentRules[0].filterRelation.name: unknown key",
            "interComponentRules[0].direction: must be one of forward, backward, both",
            'interComponentRules[0].schema: there is no schema "none"',
            "intraComponentRules[0].kind: must be one of component-interface, interface-interface",
            "intraComponentRules[1].direction: must be one of component-interface, interface-component, both"
        ]
    );
    assert.deepEqual(problemsOf(config([inter({ filterIssue: { and: [{ not: [] }, 1], or: [] } as any })])), [
        'interComponentRules[0].filterIssue: "and" must be the only key'
    ]);
    assert.deepEqual(problemsOf(config([inter({ filterIssue: { and: [{ not: [] }, 1] } as any })])), [
        "interComponentRules[0].filterIssue.and[0].not: must be an object",
        "interComponentRules[0].filterIssue.and[1]: must be an object"
    ]);
    assert.deepEqual(
        problemsOf(
            config([
                inter({ filterRelationEnd: { component: { kind: "component" }, templatedFields: { a: {} } } as any })
            ])
        ),
        [
            "interComponentRules[0].filterRelationEnd.component.kind: unknown key",
            "interComponentRules[0].filterRelationEnd.templatedFields.a.op: is missing"
        ]
    );
    assert.deepEqual(problemsOf(config([inter({ schema: "toString" })])), [
        'interComponentRules[0].schema: there is no schema "toString"'
    ]);
});

test("the value of a condition fits its operator, like in the backend", () => {
    const values = [undefined, null, true, 1, 1.5, "text", [], [1, null], {}];
    const numberOrText = [1, 1.5, "text"];
    const cases: [string, unknown[], string | undefined][] = [
        ["equals", values.slice(1), undefined],
        ["notEquals", values.slice(1), undefined],
        ["in", values.slice(6, 8), "must be an array"],
        ["less", numberOrText, "must be a number or a string"],
        ["greater", numberOrText, "must be a number or a string"],
        ["exists", [undefined], "is not allowed for exists"]
    ];
    for (const [op, allowed, message] of cases) {
        for (const value of values) {
            const condition: any = value === undefined ? { op } : { op, value };
            assert.deepEqual(
                problemsOf(config([inter({ filterRelation: { templatedFields: { a: condition } } })])),
                allowed.includes(value)
                    ? []
                    : [
                          `interComponentRules[0].filterRelation.templatedFields.a.value: ${value === undefined ? "is missing" : message}`
                      ]
            );
        }
    }
});

test("optional keys are left out, not null", () => {
    assert.deepEqual(
        problemsOf(
            config(
                [inter({ filterIssue: { type: null } as any, filterRelationStart: { kind: null, name: null } as any })],
                [interfaceInterface({ filterDependencyName: null })],
                { default: schema({ relationToSource: null as any }) }
            )
        ),
        [
            "schemas.default.relationToSource: must be an object",
            "interComponentRules[0].filterIssue.type: must be an array",
            "interComponentRules[0].filterRelationStart.name: must be a string",
            "interComponentRules[0].filterRelationStart.kind: must be one of component, interface",
            "intraComponentRules[0].filterDependencyName: must be a string"
        ]
    );
});

test("the component of a partner filter counts on from the filter around it", () => {
    const nested = (depth: number, leaf: any): any => (depth == 0 ? leaf : { or: [nested(depth - 1, leaf)] });
    const check = (inner: number) =>
        problemsOf(config([inter({ filterRelationStart: nested(4, { component: nested(inner, {}) }) })]));
    assert.deepEqual(check(6), []);
    assert.equal(check(7).length, 1);
});

test("limits: rules, schemas, depth of filters, nesting and size", () => {
    const rules = (count: number) => Array.from({ length: count }, () => inter());
    assert.deepEqual(problemsOf(config(rules(MAX_RULES))), []);
    assert.deepEqual(problemsOf(config(rules(MAX_RULES), [componentInterface()])), [": more than 200 rules"]);
    const schemas = (count: number) =>
        Object.fromEntries(Array.from({ length: count }, (_, index) => [`s${index}`, schema()]));
    assert.deepEqual(problemsOf(config([], [], schemas(MAX_SCHEMAS))), []);
    assert.deepEqual(problemsOf(config([], [], schemas(MAX_SCHEMAS + 1))), ["schemas: more than 100 schemas"]);
    const nested = (depth: number): any => (depth == 0 ? {} : { not: nested(depth - 1) });
    assert.deepEqual(problemsOf(config([inter({ filterIssue: nested(MAX_FILTER_DEPTH) })])), []);
    assert.match(
        problemsOf(config([inter({ filterIssue: nested(MAX_FILTER_DEPTH + 1) })]))[0],
        /\.not: filters are nested more than 10 deep$/
    );
    const withValue = (value: any) => config([], [], { default: schema({ templatedFields: { field: { value } } }) });
    let deep: any = 1;
    for (let index = 0; index < 100000; index++) {
        deep = [deep];
    }
    assert.deepEqual(problemsOf(withValue(deep)), [": nested more than 64 deep"]);
    assert.deepEqual(problemsOf(withValue("ä".repeat(140 * 1024))), [": larger than 256 KiB"]);
    assert.deepEqual(problemsOf(withValue("a".repeat(140 * 1024))), []);
    assert.equal(parsePropagationConfig(withValue(deep)), undefined);
});

test("limit: parts of the filters in the whole document", () => {
    /** How many parts the document has, found by filling it up to the limit */
    const partsOf = (rules: Parameters<typeof config>[0], intra: Parameters<typeof config>[1] = []) => {
        const accepts = (more: number) =>
            problemsOf(
                config([...rules, inter({ filterIssue: { type: Array.from({ length: more }, () => "t") } })], intra)
            ).length == 0;
        const more = Array.from({ length: MAX_FILTER_PARTS }, (_, index) => index).findLast(accepts)!;
        assert.deepEqual(
            problemsOf(
                config([...rules, inter({ filterIssue: { type: Array.from({ length: more + 1 }, () => "t") } })], intra)
            ).map((problem) => problem.replace(/^.*: /, "")),
            ["more than 2000 filter parts in the document"]
        );
        // the rule that fills up has four filters
        return MAX_FILTER_PARTS - more - 4;
    };
    assert.equal(partsOf([]), 0);
    assert.equal(partsOf([inter()]), 4);
    assert.equal(partsOf([], [componentInterface()]), 3);
    assert.equal(partsOf([], [interfaceInterface({ filterDependencyName: "x" })]), 4);
    assert.equal(partsOf([inter({ filterIssue: { and: [{}, { template: ["a", "b"] }] } })]), 5 + 3);
    assert.equal(partsOf([inter({ filterIssue: { not: { state: ["a"], characteristics: ["b", "c"] } } })]), 5 + 3);
    assert.equal(
        partsOf([inter({ filterRelationStart: { kind: "interface", name: "x", component: { name: "y" } } })]),
        2 + 3
    );
    const templatedFields = {
        a: { op: "in", value: [1, [2, 3]] },
        b: { op: "equals", value: [1, 2, 3] },
        c: { op: "exists" }
    } as const;
    assert.equal(partsOf([inter({ filterRelation: { templatedFields } as any })]), 1 + 3 + 2 + 3);
});

test("limit: length of texts with wildcards", () => {
    const document = (length: number) =>
        config(
            [inter({ filterRelationEnd: { component: { name: "x".repeat(length) } } })],
            [interfaceInterface({ filterDependencyName: "x".repeat(length) })]
        );
    assert.deepEqual(problemsOf(document(MAX_NAME_LENGTH)), []);
    assert.deepEqual(problemsOf(document(MAX_NAME_LENGTH + 1)), [
        "interComponentRules[0].filterRelationEnd.component.name: longer than 200 characters",
        "intraComponentRules[0].filterDependencyName: longer than 200 characters"
    ]);
});

test("limit: length of names, characteristics and titles", () => {
    const document = (length: number, titleLength: number) => {
        const text = "x".repeat(length);
        return config(
            [inter({ name: text, filterIssue: { not: { characteristics: ["a", text] } } })],
            [componentInterface({ name: text }), interfaceInterface({ name: text })],
            { default: schema({ name: text, title: "x".repeat(titleLength), characteristics: ["a", text] }) }
        );
    };
    assert.deepEqual(problemsOf(document(MAX_NAME_LENGTH, MAX_TITLE_LENGTH)), []);
    assert.deepEqual(problemsOf(document(MAX_NAME_LENGTH + 1, MAX_TITLE_LENGTH + 1)).sort(), [
        "interComponentRules[0].filterIssue.not.characteristics[1]: longer than 200 characters",
        "interComponentRules[0].name: longer than 200 characters",
        "intraComponentRules[0].name: longer than 200 characters",
        "intraComponentRules[1].name: longer than 200 characters",
        "schemas.default.characteristics[1]: longer than 200 characters",
        "schemas.default.name: longer than 200 characters",
        "schemas.default.title: longer than 1000 characters"
    ]);
});

test("limit: characteristics and fields of each schema", () => {
    const names = (count: number) => Array.from({ length: count }, (_, index) => `n${index}`);
    const full = (more: number) =>
        schema({
            characteristics: names(MAX_CHARACTERISTICS + more),
            templatedFields: Object.fromEntries(names(MAX_FIELDS + more).map((name) => [name, true as const]))
        });
    assert.deepEqual(problemsOf(config([], [], { a: full(0), b: full(0) })), []);
    assert.deepEqual(problemsOf(config([], [], { a: full(0), b: full(1) })), [
        "schemas.b.templatedFields: more than 200 templated fields",
        "schemas.b.characteristics: more than 100 characteristics"
    ]);
    // a filter may ask for more, up to the limit of the parts
    assert.deepEqual(problemsOf(config([inter({ filterIssue: { characteristics: names(500) } })])), []);
});

test("characteristics and ids of a document", () => {
    const document = config(
        [
            inter({
                filterIssue: { or: [{ characteristics: ["b"], type: ["type"] }, { not: { characteristics: ["a"] } }] },
                filterRelation: { template: ["relation"] },
                filterRelationStart: { component: { template: ["component"] } }
            })
        ],
        [componentInterface({ filterInterface: { template: ["interface"] } })],
        { default: schema({ characteristics: ["c", "a"], relationToSource: { type: "link", direction: "outgoing" } }) }
    );
    assert.deepEqual(characteristicsOf(document), ["a", "b", "c"]);
    // "c" is only given to proposed issues, so there is no use in choosing it
    assert.deepEqual(askedCharacteristicsOf(document), ["a", "b"]);
    assert.deepEqual(referencedIds(document), ["component", "interface", "link", "relation", "type"]);
    assert.deepEqual(referencedIds(dependentsPreset()), []);
});

test("numbers that are too large are refused where they are, instead of being saved as null", () => {
    const document = JSON.stringify(
        config([inter({ filterIssue: { templatedFields: { size: { op: "in", value: [1, 2] } } } })], [], {
            default: schema({ templatedFields: { "max size": { value: 3 } } })
        })
    );
    assert.deepEqual(problemsOf(JSON.parse(document)), []);
    const tooLarge = document.replace("[1,2]", "[1,-1e400]").replace(":3}", ":1e400}");
    assert.deepEqual(problemsOf(JSON.parse(tooLarge)), [
        'schemas.default.templatedFields["max size"].value: the number is too large',
        "interComponentRules[0].filterIssue.templatedFields.size.value[1]: the number is too large"
    ]);
});
