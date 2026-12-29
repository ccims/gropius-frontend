import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
    createDrafts,
    isFinished,
    newRecord,
    openSteps,
    plannedRelations,
    type CreationApi,
    type CreationRecords,
    type IssueDraft,
    type PlannedRelation
} from "../creation";
import { propagateIssues } from "../engine";
import { component, config, graph, inter, issueOn, relation, schema } from "./testGraph";

const sameValue = (a: IssueDraft, b: IssueDraft, key: string) => a[key as "title"] == b[key as "title"];

/** A server that keeps what was created. Steps can fail before or after they had an effect. */
class FakeServer implements CreationApi {
    readonly issues: { id: string; draft: IssueDraft; affected: Set<string> }[] = [];
    readonly relations: string[] = [];
    readonly calls: string[] = [];
    fail: (call: string) => "before" | "after" | undefined = () => undefined;

    private async call<T>(name: string, action: () => T): Promise<T> {
        this.calls.push(name);
        const failure = this.fail(name);
        if (failure == "before") {
            throw new Error(`${name} refused`);
        }
        const result = action();
        if (failure == "after") {
            throw new Error("connection lost");
        }
        return result;
    }

    createIssue = (draft: IssueDraft) =>
        this.call(`create ${draft.title}`, () => {
            const id = `issue-${this.issues.length + 1}`;
            this.issues.push({ id, draft, affected: new Set() });
            return id;
        });
    findCreatedIssues = async (draft: IssueDraft) =>
        this.issues
            .filter((issue) =>
                ["title", "template", "type", "state"].every((key) => sameValue(issue.draft, draft, key))
            )
            .map((issue) => issue.id);
    addAffectedEntity = (issue: string, entity: string) =>
        this.call(`affect ${entity}`, () => {
            this.issues.find(({ id }) => id == issue)!.affected.add(entity);
        });
    createRelation = (from: string, to: string, type: string | null) =>
        this.call(`relate ${from} ${to}`, () => {
            this.relations.push(`${from} ${to} ${type}`);
        });
    hasRelation = async (from: string, to: string, type: string | null) =>
        this.relations.includes(`${from} ${to} ${type}`);
    describeError = (error: unknown) => (error as Error).message;
}

function draft(name: string, options: Partial<IssueDraft> = {}): IssueDraft {
    return {
        id: `["${name}"]`,
        componentId: `${name}-component`,
        template: "template",
        type: "type",
        state: "state",
        title: name,
        body: "",
        templatedFields: [],
        affected: [name, `${name}-interface`],
        relations: [{ source: "source", type: null, direction: "outgoing" }],
        ...options
    };
}

const errorsOf = (records: CreationRecords) => Object.values(records).flatMap((record) => record.errors);

test("creates the issue, what it affects and its relations in both directions", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    const first = draft("a");
    const second = draft("b", { relations: [{ source: first.id, type: "causes", direction: "incoming" }] });
    await createDrafts([first, second], records, server);
    assert.deepEqual(
        server.issues.map((issue) => [...issue.affected]),
        [
            ["a", "a-interface"],
            ["b", "b-interface"]
        ]
    );
    assert.deepEqual(server.relations, ["issue-1 source null", "issue-1 issue-2 causes"]);
    assert.ok(isFinished(first, records) && isFinished(second, records));
    // nothing is left to do
    await createDrafts([first, second], records, server);
    assert.equal(server.calls.length, 8);
});

test("a failure in every single step can be repaired without creating anything twice", async () => {
    const drafts = [draft("a"), draft("b", { relations: [{ source: '["a"]', type: "t", direction: "outgoing" }] })];
    const expected = new FakeServer();
    await createDrafts(drafts, {}, expected);
    const summary = (server: FakeServer) =>
        server.issues.map((issue) => [issue.draft.title, ...[...issue.affected].sort()].join()).sort();
    for (const call of [...expected.calls]) {
        for (const kind of ["before", "after"] as const) {
            const server = new FakeServer();
            const records: CreationRecords = {};
            server.fail = (name) => (name == call ? kind : undefined);
            await createDrafts(drafts, records, server);
            assert.equal(errorsOf(records).length, 1, `${call} ${kind}`);
            assert.ok(!drafts.every((entry) => isFinished(entry, records)), `${call} ${kind}`);
            server.fail = () => undefined;
            await createDrafts(drafts, records, server);
            assert.deepEqual(summary(server), summary(expected), `${call} ${kind}`);
            assert.equal(server.relations.length, 2, `${call} ${kind}`);
            assert.ok(drafts.every((entry) => isFinished(entry, records)));
            assert.deepEqual(errorsOf(records), []);
        }
    }
});

test("a failed issue does not stop the others, and the relation to it waits", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    const first = draft("a");
    const second = draft("b", { relations: [{ source: first.id, type: null, direction: "outgoing" }] });
    server.fail = (name) => (name == "create a" ? "before" : undefined);
    await createDrafts([first, second], records, server);
    assert.deepEqual(records[first.id].errors, ["The issue was not created: create a refused"]);
    assert.equal(server.issues.length, 1);
    assert.equal(openSteps(second, records).waiting.length, 1);
    assert.ok(isFinished(second, records));
    server.fail = () => undefined;
    await createDrafts([first, second], records, server);
    assert.deepEqual(server.relations, ["issue-2 source null", "issue-1 issue-2 null"]);
    assert.equal(openSteps(second, records).waiting.length, 0);
});

test("an issue that was found again is not used for two proposals", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    const drafts = [draft("a", { title: "same" }), draft("b", { title: "same" })];
    server.fail = (name) => (name == "create same" ? "after" : undefined);
    await createDrafts(drafts, records, server);
    assert.equal(server.issues.length, 2);
    server.fail = () => undefined;
    await createDrafts(drafts, records, server);
    assert.equal(server.issues.length, 2);
    assert.equal(new Set(Object.values(records).map((record) => record.issueId)).size, 2);
});

test("the relation is created directly after the issue, as the issue is recognised by it later", async () => {
    const server = new FakeServer();
    const first = draft("a", { relations: [{ source: '["b"]', type: null, direction: "outgoing" }] });
    const second = draft("b");
    await createDrafts([first, second], {}, server);
    assert.deepEqual(server.calls, [
        "create a",
        "affect a",
        "affect a-interface",
        "create b",
        // the first one waited for the second one
        "relate issue-1 issue-2",
        "relate issue-2 source",
        "affect b",
        "affect b-interface"
    ]);
});

test("a relation that fails is tried once in a run", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    server.fail = (name) => (name.startsWith("relate") ? "before" : undefined);
    await createDrafts([draft("a"), draft("b"), draft("c")], records, server);
    assert.equal(errorsOf(records).length, 3);
    assert.equal(server.calls.filter((call) => call.startsWith("relate")).length, 3);
});

test("after a lost answer the issue is found, also if the draft was changed before trying again", async () => {
    for (const change of [{ title: "Changed" }, { type: "other" }, { state: "other" }, { template: "other" }]) {
        const server = new FakeServer();
        const records: CreationRecords = {};
        const original = draft("a");
        server.fail = (name) => (name == "create a" ? "after" : undefined);
        await createDrafts([original], records, server);
        assert.equal(records[original.id].issueId, undefined);
        server.fail = () => undefined;
        // another template has other types of relations
        const type = "template" in change ? "other" : null;
        const relations: PlannedRelation[] = [{ source: "source", type, direction: "outgoing" }];
        await createDrafts([{ ...original, ...change, relations }], records, server);
        assert.equal(server.issues.length, 1);
        const record = records[original.id];
        assert.equal(record.issueId, "issue-1");
        assert.equal(record.changesLost, true);
        assert.deepEqual(record.createdAs, original);
        assert.deepEqual(server.relations, ["issue-1 source null"]);
    }
});

test("after a lost answer, only what is still wanted is added to the issue", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    const outgoing = (source: string, type: string | null = null): PlannedRelation => ({
        source,
        type,
        direction: "outgoing"
    });
    const original = draft("a", { relations: [outgoing("source"), outgoing("switched-off")] });
    server.fail = (name) => (name == "create a" ? "after" : undefined);
    await createDrafts([original], records, server);
    server.fail = () => undefined;
    const changed = {
        ...original,
        template: "other",
        affected: ["a"],
        relations: [outgoing("source", "other"), outgoing("new", "other")]
    };
    await createDrafts([changed], records, server);
    assert.equal(server.issues.length, 1);
    assert.deepEqual([...server.issues[0].affected], ["a"]);
    // the issue does not have the other template, so there is no such type
    assert.deepEqual(server.relations, ["issue-1 source null", "issue-1 new null"]);
    assert.ok(isFinished(records[original.id].createdAs!, records));
});

test("each earlier request is looked for, not only the first or the last one", async () => {
    const server = new FakeServer();
    const records: CreationRecords = {};
    const attempt = (title: string) => createDrafts([draft("a", { title })], records, server);
    server.fail = () => "before";
    await attempt("first");
    server.fail = () => "after";
    await attempt("second");
    server.fail = () => undefined;
    await attempt("third");
    assert.deepEqual(
        server.issues.map((issue) => issue.draft.title),
        ["second"]
    );
    assert.equal(records['["a"]'].createdAs!.title, "second");
});

test("a retry does not take an issue the user has rejected", async () => {
    const server = new FakeServer();
    const records: CreationRecords = { '["a"]': { ...newRecord(), rejected: ["issue-1"] } };
    server.issues.push({ id: "issue-1", draft: draft("a"), affected: new Set() });
    server.fail = () => "before";
    await createDrafts([draft("a")], records, server);
    server.fail = () => undefined;
    await createDrafts([draft("a")], records, server);
    assert.equal(records['["a"]'].issueId, "issue-2");
    assert.equal(records['["a"]'].changesLost, false);
});

function proposalsOfChain() {
    const schemas = {
        default: schema({ relationToSource: { type: "t", direction: "outgoing" }, title: "Affected" })
    };
    return propagateIssues(
        {
            graph: graph(
                [component("a"), component("b"), component("c")],
                [relation("b", "a"), relation("c", "b"), { ...relation("c", "b"), id: "second" }]
            ),
            issues: [issueOn("a")]
        },
        config([inter()], [], schemas)
    ).proposals;
}

test("each source is related once, also if several relations lead to it", () => {
    const [b, c] = proposalsOfChain();
    assert.equal(c.reasons.length, 2);
    assert.deepEqual(plannedRelations(b), [{ source: "issue", type: "t", direction: "outgoing" }]);
    assert.deepEqual(plannedRelations(c), [{ source: b.id, type: "t", direction: "outgoing" }]);
});
