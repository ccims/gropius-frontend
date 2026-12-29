import { strict as assert } from "node:assert";
import { test } from "node:test";
import { mapProject, mapSourceIssue } from "../graphMapping";

const nodes = (...entries: object[]) => ({ nodes: entries });
const relationTo = (id: string, end: string | null) => ({
    id,
    end: end != null ? { id: end } : null,
    template: { id: "uses", name: "Uses" },
    templatedFields: []
});

function version(name: string, number: string, overrides: object = {}, componentOverrides: object = {}) {
    return {
        id: `${name}-${number}`,
        version: number,
        templatedFields: [{ name: "level", value: number }],
        outgoingRelations: nodes(),
        affectEntities: true,
        component: {
            id: name,
            name,
            template: { id: "service" },
            templatedFields: [
                { name: "level", value: "component" },
                { name: "owner", value: "me" }
            ],
            createIssues: true,
            manageIssues: true,
            syncsTo: nodes({ id: `${name}-ims`, name: "Tracker", ims: { id: "ims", name: "GitHub" } }),
            ...componentOverrides
        },
        interfaceDefinitions: nodes(),
        intraComponentDependencySpecifications: nodes(),
        ...overrides
    };
}

const project = {
    id: "project",
    syncsTo: nodes({ id: "project-ims", name: "All", ims: null, syncScope: nodes({ id: "b" }) }),
    components: nodes(
        version("a", "1", { outgoingRelations: nodes(relationTo("r1", "b-api"), relationTo("r2", null)) }),
        version("a", "2", { affectEntities: false }),
        version(
            "b",
            "1",
            {
                interfaceDefinitions: nodes(
                    {
                        visibleInterface: { id: "b-api", outgoingRelations: nodes() },
                        interfaceSpecificationVersion: {
                            id: "api-1",
                            version: "1",
                            templatedFields: [],
                            interfaceSpecification: {
                                id: "api",
                                name: "API",
                                template: { id: "rest" },
                                templatedFields: []
                            }
                        }
                    },
                    {
                        visibleInterface: null,
                        interfaceSpecificationVersion: {
                            id: "hidden-1",
                            version: "1",
                            templatedFields: [],
                            interfaceSpecification: {
                                id: "hidden",
                                name: "Hidden",
                                template: { id: "rest" },
                                templatedFields: []
                            }
                        }
                    }
                )
            },
            { manageIssues: false }
        )
    )
} as any;

const issue = (affects: object[]) =>
    ({
        id: "issue",
        title: "Broken",
        template: { id: "issue-template" },
        type: { id: "bug" },
        state: { id: "open" },
        templatedFields: [],
        trackables: nodes({ id: "b" }),
        affects: nodes(...affects)
    }) as any;

test("versions are the nodes, issues belong to components", () => {
    const { graph } = mapProject(project);
    assert.deepEqual(
        graph.components.map(({ id, componentId }) => [id, componentId]),
        [
            ["a-1", "a"],
            ["a-2", "a"],
            ["b-1", "b"]
        ]
    );
    assert.deepEqual(graph.components[0].templatedFields, { level: "1", owner: "me" });
    assert.deepEqual(
        graph.components[2].interfaces.map(({ id }) => id),
        ["b-api"]
    );
    assert.deepEqual(
        graph.relations.map(({ id, start, end }) => [id, start, end]),
        [["r1", "a-1", "b-api"]]
    );
});

test("permissions and trackers", () => {
    const { components } = mapProject(project);
    assert.equal(components.get("a")!.canCreate, true);
    assert.equal(components.get("a")!.canAffect, false);
    assert.equal(components.get("b")!.canCreate, false);
    assert.deepEqual(
        components.get("b")!.syncTargets.map(({ id }) => id),
        ["b-ims", "project-ims"]
    );
    assert.deepEqual(
        components.get("a")!.syncTargets.map(({ id }) => id),
        ["a-ims"]
    );
});

test("an issue starts at everything it affects, or else where it was selected", () => {
    const data = mapProject(project);
    const start = (...affects: object[]) => mapSourceIssue(issue(affects), data, "b-1").nodes;
    assert.deepEqual(start(), ["b-1"]);
    assert.deepEqual(start({ id: "elsewhere" }), ["b-1"]);
    assert.deepEqual(start({ id: "a" }), ["a-1", "a-2"]);
    assert.deepEqual(start({ id: "api" }), ["b-api"]);
    assert.deepEqual(start({ id: "part", partOf: { id: "api-1" } }, { id: "a-2" }), ["a-2", "b-api"]);
});

test("the names of interfaces say the component only if they would be equal otherwise", () => {
    const offered = (id: string, name: string) => ({
        visibleInterface: { id, outgoingRelations: nodes() },
        interfaceSpecificationVersion: {
            id: `${name}-1`,
            version: "1",
            templatedFields: [],
            interfaceSpecification: { id: name, name, template: { id: "rest" }, templatedFields: [] }
        }
    });
    const { nodes: mapped } = mapProject({
        ...project,
        components: nodes(
            version("Payment", "1", { interfaceDefinitions: nodes(offered("i1", "API"), offered("i2", "Events")) }),
            version("Payment", "2", { interfaceDefinitions: nodes(offered("i3", "API")) })
        )
    });
    assert.deepEqual(
        ["i1", "i2", "i3", "Payment-1"].map((id) => mapped.get(id)!.name),
        ["API (1) of Payment (1)", "Events (1)", "API (1) of Payment (2)", "Payment (1)"]
    );
});
