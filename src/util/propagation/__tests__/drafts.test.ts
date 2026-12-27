import { strict as assert } from "node:assert";
import { test } from "node:test";
import { reactive } from "vue";
import { isFinished } from "../creation";
import { createDraft, initialFields, mergeDrafts, missingInput, recordOfExistingIssue, withTemplate } from "../drafts";
import { propagateIssues } from "../engine";
import type { ExistingIssue } from "../matching";
import { dependentsPreset } from "../presets";
import { component, graph, issueOn, relation } from "./testGraph";

const connection = (nodes: object[]) => ({ nodes }) as any;
const template = (id: string, relationTypes: string[], fields: object = {}) =>
    ({
        id,
        name: id,
        issueTypes: connection([{ id: "bug" }]),
        issueStates: connection([{ id: "open", isOpen: true }]),
        relationTypes: connection(relationTypes.map((type) => ({ id: type }))),
        templateFieldSpecifications: Object.entries(fields).map(([name, value]) => ({ name, value }))
    }) as any;

const templates = new Map([
    [
        "issue-template",
        template("issue-template", ["follows"], { cpu: { type: "int32" }, note: { type: "string", nullable: true } })
    ],
    ["other-template", template("other-template", [])]
]);

const config = dependentsPreset();
config.schemas.affected.relationToSource = { type: "follows", direction: "outgoing" };
const [proposal] = propagateIssues(
    {
        graph: graph([component("a"), component("b")], [relation("a", "b")]),
        issues: [issueOn("b", { templatedFields: { cpu: 5, unused: 1 } })]
    },
    config
).proposals;

const context = {
    canAffect: true,
    canRelateFrom: () => true,
    templateOf: () => "issue-template",
    templates
};

test("a draft takes over what the template of the issue has", () => {
    const fields = initialFields(proposal, templates);
    assert.equal(fields.title, "Source");
    assert.deepEqual(fields.templatedFields, [
        { name: "cpu", value: 5 },
        { name: "note", value: null }
    ]);
    assert.deepEqual(missingInput(fields, templates), []);
    const { draft, notes } = createDraft(proposal, fields, context);
    assert.deepEqual(notes, []);
    assert.deepEqual(draft.affected, ["a"]);
    assert.deepEqual(draft.relations, [{ source: "issue", type: "follows", direction: "outgoing" }]);
});

test("the template of a draft can be changed, also with lists in the fields of a form", () => {
    const list = template("list-template", [], { cpu: { elements: { type: "int32" } } });
    const fields = reactive({
        ...initialFields(proposal, templates),
        templatedFields: [{ name: "cpu", value: [1, 2] }]
    });
    const changed = withTemplate(fields, "list-template", list);
    assert.deepEqual(changed.templatedFields, [{ name: "cpu", value: [1, 2] }]);
    assert.deepEqual([changed.template, changed.type, changed.state], ["list-template", "", ""]);
    assert.equal(fields.template, "issue-template");
});

test("what is missing is named", () => {
    const fields = initialFields({ ...proposal, title: null, type: "gone", templatedFields: {} }, templates);
    assert.deepEqual(missingInput(fields, templates), ["title", "type", "cpu"]);
    assert.deepEqual(missingInput({ ...fields, template: "gone" }, templates), ["template"]);
});

test("what the user may not do is left out, and said", () => {
    const fields = initialFields(proposal, templates);
    const withoutAffects = createDraft(proposal, fields, { ...context, canAffect: false });
    assert.deepEqual(withoutAffects.draft.affected, []);
    assert.equal(withoutAffects.notes.length, 1);

    const incoming = structuredClone(proposal);
    incoming.reasons.forEach((reason) => {
        if (reason.kind == "relation") {
            reason.relationToSource = { type: "follows", direction: "incoming" };
        }
    });
    const withoutRelation = createDraft(incoming, fields, { ...context, canRelateFrom: () => false });
    assert.deepEqual(withoutRelation.draft.relations, []);
    assert.equal(withoutRelation.notes.length, 1);
    // it is still expected of an issue that exists already
    assert.deepEqual(withoutRelation.expectedRelations, [{ source: "issue", type: "follows", direction: "incoming" }]);
});

test("a relation type that the template does not have is not used", () => {
    const fields = { ...initialFields(proposal, templates), template: "other-template" };
    const { draft, notes } = createDraft(proposal, fields, context);
    assert.deepEqual(draft.relations, [{ source: "issue", type: null, direction: "outgoing" }]);
    assert.equal(notes.length, 1);
});

test("a created draft keeps what a later propagation does not reach", () => {
    const { draft } = createDraft(proposal, initialFields(proposal, templates), context);
    const merged = mergeDrafts({ ...draft, affected: ["c"], relations: [] }, draft);
    assert.deepEqual(merged.affected, ["a", "c"]);
    assert.equal(merged.relations.length, 1);
});

test("only what an existing issue does not have yet is open", () => {
    const { draft } = createDraft(proposal, initialFields(proposal, templates), context);
    const existing: ExistingIssue = {
        id: "earlier",
        title: "Source",
        template: "issue-template",
        type: "bug",
        componentIds: ["a-component"],
        affected: ["a"],
        relations: [{ source: "issue", type: "follows", direction: "outgoing" }]
    };
    const recordOf = (issue: ExistingIssue) => ({ [draft.id]: recordOfExistingIssue(issue, draft, (id) => id) });
    assert.ok(isFinished(draft, recordOf(existing)));
    assert.ok(!isFinished(draft, recordOf({ ...existing, affected: [] })));
    assert.ok(!isFinished(draft, recordOf({ ...existing, relations: [] })));
    const untyped = { source: "issue", type: null, direction: "outgoing" } as const;
    assert.ok(!isFinished(draft, recordOf({ ...existing, relations: [untyped] })));
});
