import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { IssueSchema } from "../config";
import type { PlannedRelation } from "../creation";
import { type ExistingIssue, type ProposalToMatch, findMatches, fitsOtherSchema } from "../matching";
import { defaultSchema } from "../presets";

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

/** The sources of the relations that were found, by id of the issue */
async function relationsOf(proposals: ProposalToMatch[], issues: ExistingIssue[]) {
    const running = { now: 0, most: 0, calls: [] as string[] };
    const { same } = await findMatches(
        proposals,
        "source",
        {},
        {
            async loadRelatedIssues(source) {
                running.calls.push(source);
                running.most = Math.max(running.most, ++running.now);
                await new Promise((resolve) => setTimeout(resolve));
                running.now--;
                return issues.flatMap((issue) => {
                    const relations = issue.relations.filter((relation) => relation.source == source);
                    return relations.length > 0 ? [{ ...issue, relations }] : [];
                });
            },
            findIssuesLike: async () => []
        }
    );
    const found = Object.values(same).map(({ id, relations }) => [id, relations.map(({ source }) => source).sort()]);
    return { found: Object.fromEntries(found), ...running };
}

/** A proposal, and the issue `name-1` that is exactly this proposal */
function pair(name: string, ...sources: string[]): [ProposalToMatch, ExistingIssue] {
    const proposals = sources.map((source) => (source == "source" ? source : `["${source}"]`));
    const issues = sources.map((source) => (source == "source" ? source : `${source}-1`));
    return [
        proposal(name, "source", { sources: proposals, relations: proposals.map((source) => to(source)) }),
        existing(`${name}-1`, name, undefined, { relations: issues.map((source) => to(source)) })
    ];
}

test("all relations are known in a chain where everything is related to the original issue", async () => {
    const pairs = [pair("b", "source"), pair("c", "source", "b"), pair("d", "source", "c")];
    const { found, calls } = await relationsOf(
        pairs.map(([it]) => it),
        pairs.map(([, it]) => it)
    );
    assert.deepEqual(found, { "b-1": ["source"], "c-1": ["b-1", "source"], "d-1": ["c-1", "source"] });
    // nothing follows from the last one
    assert.deepEqual(calls, ["source", "b-1", "c-1"]);
});

test("all relations are known in a diamond, also with sides of different lengths", async () => {
    const diamonds = [
        [pair("b", "source"), pair("c", "source"), pair("d", "source", "b", "c")],
        [pair("b", "source"), pair("x", "source"), pair("c", "x"), pair("d", "b", "c")]
    ];
    for (const pairs of diamonds) {
        const issues = pairs.map(([, issue]) => issue);
        const { found } = await relationsOf(
            pairs.map(([it]) => it),
            issues
        );
        const expected = issues.map(({ id, relations }) => [id, relations.map(({ source }) => source).sort()]);
        assert.deepEqual(found, Object.fromEntries(expected));
    }
});

test("a relation that is really missing stays missing", async () => {
    const [[b, b1], [c, c1], [d, d1]] = [pair("b", "source"), pair("c", "source"), pair("d", "source", "b", "c")];
    d1.relations = [to("source"), to("b-1")];
    assert.deepEqual((await relationsOf([b, c, d], [b1, c1, d1])).found["d-1"], ["b-1", "source"]);
});

test("related issues are loaded once, and only a few at the same time", async () => {
    const names = Array.from({ length: 200 }, (_, index) => `n${index}`);
    const pairs = [...names.map((name) => pair(name, "source")), pair("last", "source", ...names)];
    const { found, calls, most } = await relationsOf(
        pairs.map(([it]) => it),
        pairs.map(([, it]) => it)
    );
    assert.equal(found["last-1"].length, 201);
    assert.equal(calls.length, 201);
    assert.ok(most <= 8, `${most} at the same time`);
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

test("an issue with another title and template is possible because of the planned relation, but comes last", async () => {
    const b = proposal("b", "source");
    const edited = { title: "Edited", template: "other" };
    const issues = [
        existing("typed", "b", "source", edited),
        existing("untyped", "b", undefined, { ...edited, relations: [to("source", { type: null })] }),
        existing("same-kind", "b", "source", { title: "Other" }),
        existing("not-related", "b", undefined),
        // these have another relation
        existing("other-type", "b", undefined, { ...edited, relations: [to("source", { type: "blocks" })] }),
        existing("incoming", "b", undefined, { ...edited, relations: [to("source", { direction: "incoming" })] }),
        existing("other-component", "c", "source", edited)
    ];
    const found = await match([b], issues);
    assert.deepEqual(found.same, {});
    assert.deepEqual(found.possible, { [b.id]: ["not-related", "same-kind", "typed", "untyped"] });
});

test("an issue is of another schema only if it does not fit an own one", () => {
    const schema = (options: Partial<IssueSchema>): IssueSchema => ({ ...defaultSchema("Schema"), ...options });
    const source = { template: "template", type: "type", title: "Title" };
    const schemas = {
        same: schema({}),
        fixed: schema({ template: "task", title: "Check" }),
        entered: schema({ template: "note", type: "memo", title: null })
    };
    const fits = (own: string, options: Partial<ExistingIssue>) =>
        fitsOtherSchema(existing("b-1", "b", "source", options), schemas, new Set([own]), [source]);
    assert.ok(fits("same", { template: "task", title: "Check" }));
    assert.ok(!fits("fixed", { template: "task", title: "Check" }));
    assert.ok(!fits("same", { template: "task", title: "Edited" }));
    assert.ok(!fits("same", { template: "task", type: "other", title: "Check" }));
    assert.ok(fits("same", { template: "note", type: "memo", title: "Anything" }));
    // the values that are the same as in the source issue
    assert.ok(fits("fixed", {}));
    assert.ok(!fits("fixed", { title: "Edited" }));
});
