import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
    createDrafts,
    findEarlierIssues,
    isFinished,
    openSteps,
    plannedRelations,
    type CreationApi,
    type CreationRecords,
    type IssueDraft,
    type RelatedIssue
} from "../creation";
import { propagateIssues } from "../engine";
import { component, config, graph, inter, issueOn, relation, schema } from "./testGraph";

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
        this.issues.filter((issue) => issue.draft.title == draft.title).map((issue) => issue.id);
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

test("finds issues that were created for the proposals earlier, along the chain", () => {
    const [b, c] = proposalsOfChain();
    const related: RelatedIssue = {
        id: "earlier-b",
        title: "Changed",
        template: "issue-template",
        type: "bug",
        componentIds: ["b-component"],
        affected: [],
        relatedTo: "issue",
        relation: { type: "t", direction: "outgoing" }
    };
    const relatedToB = { ...related, id: "earlier-c", componentIds: ["c-component"], relatedTo: "earlier-b" };
    assert.deepEqual(findEarlierIssues([b, c], [related, relatedToB], {}), { [b.id]: related });
    assert.deepEqual(findEarlierIssues([b, c], [related, relatedToB], { [b.id]: "earlier-b" }), {
        [c.id]: relatedToB
    });
    assert.deepEqual(findEarlierIssues([b], [{ ...related, componentIds: ["x"] }], {}), {});
    assert.deepEqual(findEarlierIssues([b], [{ ...related, relatedTo: "other" }], {}), {});
    assert.deepEqual(findEarlierIssues([b], [{ ...related, type: "other" }], {}), {});
    // the title is more important than the order
    const sameTitle = { ...related, id: "same-title", type: "other", title: "Affected" };
    assert.deepEqual(findEarlierIssues([b], [related, sameTitle], {}), { [b.id]: sameTitle });
});
