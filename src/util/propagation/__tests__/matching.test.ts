import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { PlannedRelation } from "../creation";
import { type ExistingIssue, type ProposalToMatch, findMatches } from "../matching";

const to = (source: string, options: Partial<PlannedRelation> = {}): PlannedRelation => ({
    source,
    type: "follows",
    direction: "outgoing",
    ...options
});

/** A proposal on the component `name-component` */
function proposal(name: string, source: string, options: Partial<ProposalToMatch> = {}): ProposalToMatch {
    return {
        id: `["${name}"]`,
        componentId: `${name}-component`,
        title: "Title",
        template: "template",
        type: "type",
        relations: [to(source)],
        sources: [source],
        ...options
    };
}

/** An issue that is exactly the proposal of the same name, related to the source */
function existing(
    id: string,
    name: string,
    source: string | undefined,
    options: Partial<ExistingIssue> = {}
): ExistingIssue {
    return {
        id,
        title: "Title",
        template: "template",
        type: "type",
        componentIds: [`${name}-component`],
        affected: [],
        relations: source != undefined ? [to(source)] : [],
        ...options
    };
}

async function match(proposals: ProposalToMatch[], issues: ExistingIssue[], issueIds: Record<string, string> = {}) {
    const calls: string[] = [];
    const { same, possible } = await findMatches(proposals, "source", issueIds, {
        async loadRelatedIssues(source) {
            calls.push(source);
            return issues.flatMap((issue) => {
                const relations = issue.relations.filter((relation) => relation.source == source);
                return relations.length > 0 ? [{ ...issue, relations }] : [];
            });
        },
        async findIssuesLike(wanted) {
            const titles = wanted.map(({ title }) => title);
            return issues.filter(({ title }) => titles.includes(title)).map((issue) => ({ ...issue, relations: [] }));
        }
    });
    return {
        same: Object.fromEntries(Object.entries(same).map(([id, issue]) => [id, issue.id])),
        possible: Object.fromEntries(Object.entries(possible).map(([id, found]) => [id, found.map((it) => it.id)])),
        calls
    };
}

test("an issue with the same content and relation is the proposal, along the chain", async () => {
    const [b, c] = [proposal("b", "source"), proposal("c", '["b"]')];
    const issues = [existing("b-1", "b", "source"), existing("c-1", "c", "b-1")];
    const found = await match([b, c], issues);
    assert.deepEqual(found.same, { [b.id]: "b-1", [c.id]: "c-1" });
    assert.deepEqual(found.possible, {});
    // the same if the first one was created here, or chosen by the user
    assert.deepEqual((await match([c], issues, { [b.id]: "b-1" })).same, { [c.id]: "c-1" });
});

test("a related issue with another title, type, template or relation is only possible", async () => {
    const b = proposal("b", "source");
    const others: Partial<ExistingIssue>[] = [
        { title: "Something else" },
        { type: "other" },
        { template: "other" },
        { relations: [to("source", { type: null })] },
        { relations: [to("source", { direction: "incoming" })] }
    ];
    for (const options of others) {
        const found = await match([b], [existing("b-1", "b", "source", options)]);
        assert.deepEqual(found.same, {}, JSON.stringify(options));
        assert.deepEqual(found.possible, { [b.id]: ["b-1"] }, JSON.stringify(options));
    }
});

test("an issue without the relation is possible if title, template and type are the same", async () => {
    const b = proposal("b", "source");
    assert.deepEqual((await match([b], [existing("b-1", "b", undefined)])).possible, { [b.id]: ["b-1"] });
    for (const options of [{ title: "Something else" }, { type: "other" }, { template: "other" }]) {
        assert.deepEqual((await match([b], [existing("b-1", "b", undefined, options)])).possible, {});
    }
});

test("a rule without a relation never takes an issue without asking", async () => {
    const b = proposal("b", "source", { relations: [] });
    assert.deepEqual(await match([b], [existing("b-1", "b", undefined)]), {
        same: {},
        possible: { [b.id]: ["b-1"] },
        calls: ["source"]
    });
    assert.deepEqual((await match([b], [existing("b-1", "b", "source")])).possible, { [b.id]: ["b-1"] });
});

test("issues of other components, of other proposals and the original issue are not possible", async () => {
    const b = proposal("b", "source");
    const issues = [
        existing("x-1", "x", "source"),
        existing("used", "b", "source"),
        existing("source", "b", undefined)
    ];
    assert.deepEqual(await match([b], issues, { '["other"]': "used" }), { same: {}, possible: {}, calls: ["source"] });
    // one issue for two proposals with the same title
    const found = await match([b, { ...b, id: '["twin"]' }], [existing("b-1", "b", "source")]);
    assert.deepEqual(found.same, { [b.id]: "b-1" });
    assert.deepEqual(found.possible, {});
});

test("the closest issues come first, and a proposal without a title has only related ones", async () => {
    const issues = [
        existing("other-title", "b", "source", { title: "Other" }),
        existing("not-related", "b", undefined),
        existing("other-relation", "b", "source", { relations: [to("source", { type: null })] })
    ];
    const b = proposal("b", "source");
    assert.deepEqual((await match([b], issues)).possible, {
        [b.id]: ["other-relation", "not-related", "other-title"]
    });
    assert.deepEqual((await match([{ ...b, title: "" }], issues)).possible, {
        [b.id]: ["other-title", "other-relation"]
    });
});
