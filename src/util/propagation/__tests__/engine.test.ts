import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { JsonValue, MetaFilter, PartnerFilter, PropagationConfig } from "../config";
import { MAX_PROPOSALS, propagateIssues } from "../engine";
import { validatePropagationConfig } from "../validate";
import type { PropagationGraph, PropagationResult, SourceIssue } from "../model";
import { dependentsPreset } from "../presets";
import {
    component,
    componentInterface,
    config,
    graph,
    inter,
    interfaceInterface,
    issueOn,
    relation,
    schema
} from "./testGraph";

function run(
    propagationGraph: PropagationGraph,
    issue: SourceIssue,
    rules: PropagationConfig,
    disabledRelations: string[] = []
): PropagationResult {
    return propagateIssues({ graph: propagationGraph, issues: [issue], disabledRelations }, rules);
}

const componentsOf = (result: PropagationResult) => result.proposals.map((proposal) => proposal.componentId);

test("fault 1: rules inside of a component end, also with a cycle between component and interfaces", () => {
    const result = run(
        graph(
            [
                component("a", ["i", "j"], {
                    dependencies: [
                        { name: "x", incoming: ["i"], outgoing: ["j"] },
                        { name: "y", incoming: ["j"], outgoing: ["i"] }
                    ]
                })
            ],
            []
        ),
        issueOn("a"),
        config([], [componentInterface({ direction: "both" }), interfaceInterface({ direction: "both" })])
    );
    assert.deepEqual(result.proposals, []);
    assert.deepEqual(result.sourceNodes, { issue: ["i", "j"] });
    assert.deepEqual(result.nodes, ["i", "j"]);
});

test("fault 2: a dependency leads to the interfaces on its other side", () => {
    const dependencies = [{ name: "calls", incoming: ["in1", "in2"], outgoing: ["out1", "out2"] }];
    const parts = graph([component("a", ["in1", "in2", "out1", "out2"], { dependencies })], []);
    const reached = (node: string, direction: string) =>
        run(parts, issueOn("a", { nodes: [node] }), config([], [interfaceInterface({ direction })])).nodes.sort();
    assert.deepEqual(reached("in1", "forward"), ["out1", "out2"]);
    assert.deepEqual(reached("in1", "backward"), []);
    assert.deepEqual(reached("out1", "backward"), ["in1", "in2"]);
    assert.deepEqual(reached("out1", "forward"), []);
    assert.deepEqual(reached("in1", "both"), ["in2", "out1", "out2"]);
});

test("filters of a dependency: name of the dependency, both sides, component", () => {
    const dependencies = [
        { name: "Calls sync", incoming: ["i"], outgoing: ["o1"] },
        { name: "Reads", incoming: ["i"], outgoing: ["o2"] }
    ];
    const parts = graph([component("a", ["i", "o1", "o2"], { dependencies })], []);
    const reached = (options: object) =>
        run(parts, issueOn("a", { nodes: ["i"] }), config([], [interfaceInterface(options)])).nodes;
    assert.deepEqual(reached({ filterDependencyName: "calls*" }), ["o1"]);
    assert.deepEqual(reached({ filterOutgoing: { name: "o2" } }), ["o2"]);
    assert.deepEqual(reached({ filterIncoming: { name: "o*" } }), []);
    assert.deepEqual(reached({ filterComponent: { name: "b" } }), []);
});

test("fault 3: interface to component reaches the component, component to interface the interfaces", () => {
    const parts = graph([component("a", ["i", "j"])], []);
    const reached = (node: string, direction: string) =>
        run(parts, issueOn("a", { nodes: [node] }), config([], [componentInterface({ direction })])).nodes;
    assert.deepEqual(reached("i", "interface-component"), ["a"]);
    assert.deepEqual(reached("i", "component-interface"), []);
    assert.deepEqual(reached("a", "component-interface"), ["i", "j"]);
    assert.deepEqual(reached("a", "interface-component"), []);
});

test("fault 4: proposals are on the component, the nodes are component versions and interfaces", () => {
    const result = run(
        graph(
            [
                component("a"),
                component("b-v1", [], { componentId: "b" }),
                component("b-v2", ["b-i"], { componentId: "b" }),
                component("c")
            ],
            [relation("b-v1", "a"), relation("b-i", "a"), relation("c", "b-v2")]
        ),
        issueOn("a"),
        config([inter()], [componentInterface({ direction: "interface-component" })])
    );
    assert.deepEqual(componentsOf(result), ["b", "c-component"]);
    // both versions are affected by one issue on their component
    assert.deepEqual([...result.proposals[0].nodes].sort(), ["b-i", "b-v1", "b-v2"]);
    assert.deepEqual(result.proposals[1].nodes, ["c"]);
});

test("fault 5: the kind of a relation partner is checked", () => {
    const parts = graph(
        [component("a"), component("b"), component("c", ["ci"])],
        [relation("b", "a"), relation("ci", "a")]
    );
    const reached = (filterRelationStart: MetaFilter<PartnerFilter>) =>
        run(parts, issueOn("a"), config([inter({ filterRelationStart })])).nodes;
    assert.deepEqual(reached({ kind: "component" }), ["b"]);
    assert.deepEqual(reached({ kind: "interface" }), ["ci"]);
    assert.deepEqual(reached({ not: { kind: "interface" } }), ["b"]);
    assert.deepEqual(reached({ kind: "interface", component: { name: "c" } }), ["ci"]);
    assert.deepEqual(reached({ kind: "interface", component: { name: "b" } }), []);
    assert.deepEqual(reached({ component: { name: "b" } }), ["b"]);
});

test("fault 6: merged proposals keep all nodes, characteristics and sources with their relations", () => {
    const parts = graph(
        [component("a"), component("b"), component("c"), component("d", ["di"])],
        [relation("b", "a"), relation("c", "a"), relation("d", "b"), relation("di", "c", "calls")]
    );
    const fixed = { title: "Affected" };
    const result = run(
        parts,
        issueOn("a"),
        config(
            [
                inter({ name: "Uses", filterRelation: { template: ["uses"] }, schema: "one" }),
                inter({ name: "Calls", filterRelation: { template: ["calls"] }, schema: "two" })
            ],
            [],
            {
                one: schema({
                    ...fixed,
                    characteristics: ["x"],
                    relationToSource: { type: "caused-by", direction: "outgoing" }
                }),
                two: schema({
                    ...fixed,
                    characteristics: ["y"],
                    relationToSource: { type: null, direction: "incoming" }
                })
            }
        )
    );
    assert.deepEqual(componentsOf(result), ["b-component", "c-component", "d-component"]);
    const [b, c, d] = result.proposals;
    assert.deepEqual(d.nodes, ["d", "di"]);
    assert.deepEqual(d.characteristics, ["x", "y"]);
    assert.deepEqual(
        d.reasons.map((reason) => reason.kind == "relation" && [reason.source, reason.relation, reason.rule]),
        [
            [b.id, "d->b", "Uses"],
            [c.id, "di->c", "Calls"]
        ]
    );
    assert.deepEqual(
        d.reasons.map((reason) => reason.kind == "relation" && reason.relationToSource),
        [
            { type: "caused-by", direction: "outgoing" },
            { type: null, direction: "incoming" }
        ]
    );
    assert.deepEqual(b.reasons.length, 1);
});

test("proposals with another title, type, state, template or other fields are not merged", () => {
    const parts = graph([component("a"), component("b")], [relation("b", "a")]);
    const variants = {
        same1: schema(),
        same2: schema({ templatedFields: { severity: { value: 1 }, area: true } }),
        title: schema({ title: "Other" }),
        type: schema({ type: "feature" }),
        state: schema({ state: "closed" }),
        template: schema({ template: "other" }),
        fields: schema({ templatedFields: {} })
    };
    const result = run(
        parts,
        issueOn("a", { templatedFields: { area: "x", severity: 1 } }),
        config(
            Object.keys(variants).map((name) => inter({ name, schema: name })),
            [],
            variants
        )
    );
    assert.deepEqual(
        result.proposals.map((proposal) => proposal.reasons.map((reason) => reason.rule)),
        [["same1", "same2"], ["title"], ["type"], ["state"], ["template"], ["fields"]]
    );
});

test("cycles end, and an issue does not come back to its component as a copy of itself", () => {
    const parts = graph(
        [component("a"), component("b"), component("c")],
        [relation("a", "b"), relation("b", "c"), relation("c", "a")]
    );
    for (const direction of ["forward", "backward", "both"] as const) {
        const result = run(parts, issueOn("a"), config([inter({ direction })]));
        assert.deepEqual(componentsOf(result).sort(), ["b-component", "c-component"], direction);
        assert.equal(result.relations.length, 3);
        assert.deepEqual(result.sourceNodes, { issue: [] });
    }
});

test("an issue does not go back over the relation it came from by the same rule", () => {
    const parts = graph([component("a"), component("b")], [relation("b", "a")]);
    const schemas = { default: schema({ title: "Affected" }) };
    const both = run(parts, issueOn("a"), config([inter({ direction: "both" })], [], schemas));
    assert.deepEqual(componentsOf(both), ["b-component"]);
    // another rule may send it back
    const back = run(
        parts,
        issueOn("a"),
        config([inter(), inter({ name: "Back", direction: "forward" })], [], schemas)
    );
    assert.deepEqual(componentsOf(back), ["b-component", "a-component"]);
});

test("another version of the component of the source issue is an additional node of the source issue", () => {
    const result = run(
        graph(
            [component("v1", [], { componentId: "a" }), component("b"), component("v2", [], { componentId: "a" })],
            [relation("b", "v1"), relation("v2", "b")]
        ),
        issueOn("v1", { componentIds: ["a"] }),
        config([inter()])
    );
    assert.deepEqual(componentsOf(result), ["b-component"]);
    assert.deepEqual(result.sourceNodes, { issue: ["v2"] });
});

test("nothing is proposed on another component the source issue is already on", () => {
    const parts = graph([component("a"), component("b"), component("c")], [relation("b", "a"), relation("c", "b")]);
    const result = run(parts, issueOn("a", { componentIds: ["a-component", "b-component"] }), config([inter()]));
    assert.deepEqual(componentsOf(result), ["c-component"]);
    assert.deepEqual(result.sourceNodes, { issue: ["b"] });
});

test("the direction of a rule is relative to the relation, start and end filters are not", () => {
    const parts = graph([component("a"), component("b"), component("c")], [relation("a", "b"), relation("c", "a")]);
    const reached = (options: object) => run(parts, issueOn("a"), config([inter(options)])).nodes;
    assert.deepEqual(reached({ direction: "forward" }), ["b"]);
    assert.deepEqual(reached({ direction: "backward" }), ["c"]);
    assert.deepEqual(reached({ direction: "both" }), ["b", "c"]);
    assert.deepEqual(reached({ direction: "both", filterRelationStart: { name: "a" } }), ["b"]);
    assert.deepEqual(reached({ direction: "both", filterRelationEnd: { name: "a" } }), ["c"]);
});

test("filters for the relation and the issue, characteristics of proposals count for the next step", () => {
    const parts = graph(
        [component("a"), component("b"), component("c")],
        [relation("b", "a", "uses", { critical: true }), relation("c", "b", "calls")]
    );
    const rules = config(
        [
            inter({
                filterIssue: { characteristics: ["api"], type: ["bug"], state: ["open"], template: ["issue-template"] },
                filterRelation: { template: ["uses"], templatedFields: { critical: { op: "equals", value: true } } }
            }),
            inter({ filterIssue: { characteristics: ["second"] } })
        ],
        [],
        { default: schema({ characteristics: ["second"] }) }
    );
    assert.deepEqual(run(parts, issueOn("a"), rules).proposals, []);
    assert.deepEqual(run(parts, issueOn("a", { characteristics: ["api"], type: "feature" }), rules).proposals, []);
    const result = run(parts, issueOn("a", { characteristics: ["api"] }), rules);
    assert.deepEqual(componentsOf(result), ["b-component", "c-component"]);
});

test("a characteristic that is added by merging is taken into account, whatever the order", () => {
    // b is reached first without, then over c with the characteristic that the rule to d needs
    const parts = graph(
        [component("a"), component("b"), component("c"), component("d")],
        [relation("b", "a"), relation("c", "a"), relation("b", "c", "special"), relation("d", "b", "next")]
    );
    const result = run(
        parts,
        issueOn("a"),
        config(
            [
                inter({ filterRelation: { template: ["uses"] } }),
                inter({ filterRelation: { template: ["special"] }, schema: "special" }),
                inter({ filterRelation: { template: ["next"] }, filterIssue: { characteristics: ["special"] } })
            ],
            [],
            { default: schema(), special: schema({ characteristics: ["special"] }) }
        )
    );
    assert.deepEqual(componentsOf(result), ["b-component", "c-component", "d-component"]);
});

test("nothing propagates over relations that are switched off", () => {
    const parts = graph(
        [component("a"), component("b"), component("c"), component("d")],
        [relation("b", "a"), relation("c", "b"), relation("d", "a")]
    );
    const all = run(parts, issueOn("a"), config([inter()]));
    const some = run(parts, issueOn("a"), config([inter()]), ["b->a"]);
    assert.deepEqual(componentsOf(all), ["b-component", "d-component", "c-component"]);
    assert.deepEqual(componentsOf(some), ["d-component"]);
    assert.deepEqual(some.relations, ["d->a"]);
    // the same proposal keeps its id
    assert.equal(some.proposals[0].id, all.proposals[1].id);
});

test("the result does not depend on the order of the graph", () => {
    const components = [component("a", ["i"]), component("b", ["j"]), component("c"), component("d")];
    const relations = [
        relation("b", "i"),
        relation("c", "a"),
        relation("d", "j"),
        relation("d", "c"),
        relation("a", "d")
    ];
    const first = run(graph(components, relations), issueOn("a"), dependentsPreset());
    const second = run(graph([...components].reverse(), [...relations].reverse()), issueOn("a"), dependentsPreset());
    assert.deepEqual(second, first);
    assert.equal(first.proposals.length, 3);
});

test("the order of interfaces, dependencies and relations does not matter either", () => {
    // always the same pseudorandom numbers
    let seed = 1;
    const random = (below: number) => (seed = (seed * 16807) % 2147483647) % below;
    const shuffle = <T>(list: T[]) =>
        list
            .map((entry) => [random(1000000), entry] as const)
            .sort(([a], [b]) => a - b)
            .map(([, entry]) => entry);
    const rules = config(
        [
            inter({ direction: "both", schema: "a" }),
            inter({ direction: "backward", schema: "b", filterIssue: { characteristics: ["x"] } })
        ],
        [componentInterface({ direction: "both" }), interfaceInterface({ direction: "forward" })],
        { a: schema({ characteristics: ["x"] }), b: schema({ title: "B" }) }
    );
    for (let round = 0; round < 100; round++) {
        const components = Array.from({ length: 5 }, (_, index) =>
            component(`c${index}`, [`i${index}a`, `i${index}b`], {
                dependencies: [{ name: "d", incoming: [`i${index}a`], outgoing: [`i${index}b`] }]
            })
        );
        const ids = components.flatMap(({ id, interfaces }) => [id, ...interfaces.map((entry) => entry.id)]);
        const pairs = Array.from({ length: 7 }, () => relation(ids[random(15)], ids[random(15)]));
        const relations = [...new Map(pairs.map((entry) => [entry.id, entry])).values()];
        const shuffled = shuffle(components).map((entry) => ({ ...entry, interfaces: shuffle(entry.interfaces) }));
        assert.deepEqual(
            run(graph(shuffled, shuffle(relations)), issueOn("c0"), rules),
            run(graph(components, relations), issueOn("c0"), rules)
        );
    }
});

test("too much work is cut off, always at the same place", () => {
    const names = Array.from({ length: 60 }, (_, index) => `c${index}`);
    const ring = graph(
        names.map((name) => component(name, [`${name}-x`, `${name}-y`])),
        names.flatMap((name, index) => [1, 2, 3].map((step) => relation(name, names[(index + step) % names.length])))
    );
    const schemas = Object.fromEntries(
        Array.from({ length: 16 }, (_, index) => [
            `s${index}`,
            schema({ title: `${index}`, characteristics: [`${index}`] })
        ])
    );
    const rules = Object.keys(schemas).map((key) => inter({ schema: key, direction: "both" }));
    const expensive = { and: Array.from({ length: 1900 }, () => ({})) };
    const document = config(rules, [componentInterface({ direction: "both", filterIssue: expensive })], schemas);
    assert.deepEqual(validatePropagationConfig(document), []);
    const result = run(ring, issueOn("c0"), document);
    assert.equal(result.truncated, true);
    assert.ok(result.proposals.length > 0 && result.proposals.length < MAX_PROPOSALS);
    assert.deepEqual(run(ring, issueOn("c0"), document), result);
});

/** Each component depends on the next three */
function ringOf(size: number) {
    const names = Array.from({ length: size }, (_, index) => `c${index}`);
    return graph(
        names.map((name) => component(name)),
        names.flatMap((name, index) => [1, 2, 3].map((step) => relation(name, names[(index + step) % size])))
    );
}

test("many characteristics take no more time than their number", () => {
    const list = (prefix: string) => Array.from({ length: 14000 }, (_, index) => `${prefix}${index}`);
    const schemas = Object.fromEntries(
        ["a", "b"].map((key) => [key, schema({ title: "Same", characteristics: list(key) })])
    );
    const rules = Object.keys(schemas).map((key) => inter({ schema: key, direction: "both" }));
    const start = performance.now();
    const result = run(ringOf(10), issueOn("c0"), config(rules, [], schemas));
    // it was 18 seconds with a search in a list, and is less than 0.1 now
    assert.ok(performance.now() - start < 3000);
    assert.equal(result.truncated, false);
    assert.equal(result.proposals.length, 9);
    const all = [...list("a"), ...list("b")].sort().join();
    assert.ok(result.proposals.every(({ characteristics }) => characteristics.join() == all));
});

test("many fields count as work, the size of a value only once", () => {
    const resultWith = (templatedFields: Record<string, { value: JsonValue }>) =>
        run(
            ringOf(900),
            issueOn("c0"),
            config([inter({ direction: "both" })], [], { default: schema({ templatedFields }) })
        );
    const many = Object.fromEntries(Array.from({ length: 13000 }, (_, index) => [`f${index}`, { value: 1 }]));
    const cutOff = resultWith(many);
    assert.equal(cutOff.truncated, true);
    assert.ok(cutOff.proposals.length > 10 && cutOff.proposals.length < 100);
    for (const value of ["x".repeat(250000), Array.from({ length: 120000 }, () => 0)]) {
        const start = performance.now();
        const result = resultWith({ field: { value } });
        assert.ok(performance.now() - start < 1000);
        assert.equal(result.truncated, false);
        assert.equal(result.proposals.length, 899);
    }
});

test("a fixed value and the same value of the original issue lead to the same proposal", () => {
    for (const value of ["short", "x".repeat(300), { b: [1, "x".repeat(300)], a: null }]) {
        const schemas = {
            same: schema({ templatedFields: { field: true } }),
            fixed: schema({ templatedFields: { field: { value: JSON.parse(JSON.stringify(value)) } } })
        };
        const result = run(
            graph([component("a"), component("b")], [relation("b", "a")]),
            issueOn("a", { templatedFields: { field: value } }),
            config([inter({ schema: "same" }), inter({ schema: "fixed" })], [], schemas)
        );
        assert.equal(result.proposals.length, 1);
        assert.equal(result.proposals[0].reasons.length, 2);
    }
});

test("a large graph with usual rules is not cut off", () => {
    const names = Array.from({ length: 900 }, (_, index) => `c${index}`);
    const parts = graph(
        names.map((name) => component(name, [`${name}-x`, `${name}-y`])),
        names.flatMap((name, index) =>
            [1, 2, 3, 4, 5].map((step) => relation(name, `${names[(index + step) % 900]}-x`))
        )
    );
    const result = run(parts, issueOn("c0"), dependentsPreset());
    assert.equal(result.truncated, false);
    assert.equal(result.proposals.length, 899);
});

test("ids stay short, also with long titles and fields", () => {
    const long = "x".repeat(100000);
    const parts = graph([component("a"), component("b"), component("c")], [relation("b", "a"), relation("c", "b")]);
    const titled = (title: string) =>
        run(parts, issueOn("a", { title }), config([inter()])).proposals.map(({ id }) => id);
    assert.ok(titled(long).every((id) => id.length < 200));
    assert.deepEqual(titled(long), titled(long));
    assert.notDeepEqual(titled(long), titled(`y${long.slice(1)}`));
});

test("stops at the limit and says so", () => {
    const count = MAX_PROPOSALS + 5;
    const names = Array.from({ length: count + 1 }, (_, index) => `c${index}`);
    const chain = graph(
        names.map((name) => component(name)),
        names.slice(1).map((name, index) => relation(name, names[index]))
    );
    const result = run(chain, issueOn("c0"), config([inter()]));
    assert.equal(result.proposals.length, MAX_PROPOSALS);
    assert.equal(result.truncated, true);
    const exact = run(
        graph(chain.components.slice(0, MAX_PROPOSALS + 1), chain.relations),
        issueOn("c0"),
        config([inter()])
    );
    assert.equal(exact.proposals.length, MAX_PROPOSALS);
    assert.equal(exact.truncated, false);
});

test("a growing number of titles and characteristics does not run forever", () => {
    const names = ["a", "b", "c", "d", "e", "f"];
    const parts = graph(
        names.map((name) => component(name)),
        names.flatMap((start) => names.filter((end) => end != start).map((end) => relation(start, end)))
    );
    const schemas = Object.fromEntries(names.map((name) => [name, schema({ title: name, characteristics: [name] })]));
    const rules = names.map((name) => inter({ schema: name, direction: "both" }));
    const result = run(parts, issueOn("a"), config(rules, [], schemas));
    assert.equal(result.truncated, false);
    assert.equal(result.proposals.length, 36);
});

test("unknown ids in the rules and in the graph do no harm", () => {
    const parts = graph(
        [component("a", ["i"], { dependencies: [{ name: "x", incoming: ["i"], outgoing: ["gone"] }] }), component("b")],
        [relation("b", "a"), relation("gone", "a")]
    );
    const result = run(
        parts,
        issueOn("a", { nodes: ["a", "i", "gone"] }),
        config(
            [
                inter({ name: "Deleted template", filterRelation: { template: ["deleted"] } }),
                inter({ name: "Deleted type", filterIssue: { type: ["deleted"] } }),
                inter({ name: "No schema", schema: "deleted" }),
                inter({ name: "Inherited", schema: "toString" }),
                inter({ name: "Works", schema: "unknownType" })
            ],
            [interfaceInterface()],
            { default: schema(), unknownType: schema({ type: "deleted" }) }
        )
    );
    assert.deepEqual(
        result.proposals.map((proposal) => [proposal.componentId, proposal.type, proposal.reasons.map((r) => r.rule)]),
        [["b-component", "deleted", ["Works"]]]
    );
    assert.equal(result.problems.length, 2);
    assert.match(result.problems[0], /"No schema".*"deleted"/);
});

test("the schema decides what a proposal takes over", () => {
    const parts = graph([component("a"), component("b"), component("c")], [relation("b", "a"), relation("c", "b")]);
    const result = run(
        parts,
        issueOn("a", { templatedFields: { area: "x", other: 1 } }),
        config([inter()], [], {
            default: schema({
                template: "t",
                type: true,
                state: "s",
                title: null,
                templatedFields: { area: true, fixed: { value: [1] }, missing: true }
            })
        })
    );
    const [first, second] = result.proposals;
    assert.deepEqual(
        { ...first, id: "", reasons: [] },
        {
            id: "",
            componentId: "b-component",
            template: "t",
            type: "bug",
            state: "s",
            title: null,
            templatedFields: { area: "x", fixed: [1] },
            characteristics: [],
            nodes: ["b"],
            reasons: []
        }
    );
    assert.equal(second.title, null);
});

test("the preset affects the dependents over interfaces, and nothing else", () => {
    const parts = graph(
        [
            component("api", ["rest", "admin"]),
            component("web"),
            component("proxy", ["in", "out"], { dependencies: [{ name: "p", incoming: ["in"], outgoing: ["out"] }] }),
            component("app"),
            component("database")
        ],
        [relation("web", "rest"), relation("in", "admin"), relation("app", "out"), relation("api", "database")]
    );
    assert.deepEqual(componentsOf(run(parts, issueOn("api"), dependentsPreset())).sort(), [
        "app-component",
        "proxy-component",
        "web-component"
    ]);
    // interfaces are not told apart from their component
    assert.deepEqual(componentsOf(run(parts, issueOn("api", { nodes: ["rest"] }), dependentsPreset())).sort(), [
        "app-component",
        "proxy-component",
        "web-component"
    ]);
});
