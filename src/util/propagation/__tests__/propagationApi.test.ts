import { strict as assert } from "node:assert";
import { type TestContext, test } from "node:test";
import { createPinia, setActivePinia } from "pinia";
import { matchingApi, propagationApi } from "../propagationApi";

(globalThis as any).window = { location: { origin: "http://localhost" } };

/** Answers GraphQL requests, by name of the operation */
function answerWith({ mock }: TestContext, answers: Record<string, (variables: any) => unknown>) {
    setActivePinia(createPinia());
    const operations: string[] = [];
    mock.method(globalThis, "fetch", async (_url: unknown, { body }: { body: string }) => {
        const { query, variables } = JSON.parse(body);
        const operation = /(?:query|mutation) (\w+)/.exec(query)![1];
        operations.push(operation);
        return new Response(JSON.stringify({ data: answers[operation](variables) }), {
            headers: { "Content-Type": "application/json" }
        });
    });
    return operations;
}

const nodes = <T>(...entries: T[]) => ({ nodes: entries });

test("an issue only counts as deleted if its component can still be read", async (context) => {
    const operations = answerWith(context, {
        findKnownIssues: () => ({ components: nodes({ id: "readable", issues: nodes({ id: "there" }) }) }),
        findKnownIssue: ({ issue }) => ({ node: issue == "moved" ? { id: issue } : null })
    });
    const deleted = await propagationApi.findDeletedIssues([
        { id: "there", componentIds: ["readable"] },
        { id: "moved", componentIds: ["readable"] },
        { id: "deleted", componentIds: ["readable"] },
        { id: "unknown", componentIds: ["hidden"] }
    ]);
    assert.deepEqual(deleted, ["deleted"]);
    assert.deepEqual(operations, ["findKnownIssues", "findKnownIssue", "findKnownIssue"]);
});

test("a missing issue has no related issues, and does not stop the comparison", async (context) => {
    answerWith(context, { getPropagationRelatedIssues: () => ({ node: null }) });
    assert.deepEqual(await matchingApi.loadRelatedIssues("deleted"), []);
});
