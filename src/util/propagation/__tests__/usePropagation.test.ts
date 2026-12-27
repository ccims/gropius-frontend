import { type ProposalView, usePropagation } from "@/components/propagation/usePropagation";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ref } from "vue";
import type { PropagationConfig } from "../config";
import type { IssueDraft } from "../creation";
import type { ExistingIssue } from "../matching";
import { defaultSchema, dependentsPreset } from "../presets";
import type { PropagationApi } from "../propagationApi";

const nodes = <T>(...entries: T[]) => ({ nodes: entries });

const template = (id: string, relationTypes: string[]) => ({
    id,
    name: id,
    issueTypes: nodes({ id: "bug", name: "Bug", iconPath: "" }),
    issueStates: nodes({ id: "open", name: "Open", isOpen: true }),
    relationTypes: nodes(...relationTypes.map((type) => ({ id: type, name: type, inverseName: type }))),
    templateFieldSpecifications: []
});

/** C depends on B, and B on A */
function projectWith(propagationConfig: unknown) {
    const version = (id: string, end?: string) => ({
        id,
        version: "1",
        templatedFields: [],
        affectEntities: true,
        component: {
            id: `${id}-component`,
            name: id,
            template: { id: "component-template" },
            templatedFields: [],
            createIssues: true,
            manageIssues: true,
            syncsTo: nodes()
        },
        outgoingRelations: nodes(
            ...(end != undefined
                ? [
                      {
                          id: `${id}->${end}`,
                          template: { id: "uses", name: "uses" },
                          templatedFields: [],
                          end: { id: end }
                      }
                  ]
                : [])
        ),
        interfaceDefinitions: nodes(),
        intraComponentDependencySpecifications: nodes()
    });
    return {
        id: "project",
        propagationConfig,
        syncsTo: nodes(),
        components: nodes(version("A"), version("B", "A"), version("C", "B"))
    };
}

/** @param relationType false for no relation */
function rules(relationType: string | false = "follows"): PropagationConfig {
    const config = dependentsPreset();
    const { relationToSource: _, ...schema } = defaultSchema("Schema");
    config.schemas.affected =
        relationType === false
            ? schema
            : { ...schema, relationToSource: { type: relationType, direction: "outgoing" } };
    return config;
}

/** A server that remembers what is created */
class FakeServer {
    projects: Record<string, unknown> = { project: projectWith(rules()) };
    issues: ExistingIssue[] = [];
    log: string[] = [];
    /** Called before a step has an effect */
    before: (step: string) => unknown = () => undefined;

    private async step(name: string) {
        await this.before(name);
        this.log.push(name);
    }

    private issue(id: string): ExistingIssue {
        return this.issues.find((issue) => issue.id == id)!;
    }

    api = {
        loadPropagationProject: async (id: string) => this.projects[id],
        loadSourceIssue: async (id: string) => ({
            id,
            title: `Source ${id}`,
            template: template("template", ["follows"]),
            type: { id: "bug" },
            state: { id: "open" },
            templatedFields: [],
            manageIssues: true,
            trackables: nodes({ __typename: "Component", id: "A-component" }),
            affects: nodes({ __typename: "ComponentVersion", id: "A" })
        }),
        loadIssueTemplates: async (ids: string[]) => ids.map((id) => template(id, ["other"])),
        loadPropagationNames: async (ids: string[]) => {
            await this.before(`names of ${ids.join()}`);
            return { names: new Map(), issueTemplates: new Map() };
        },
        loadPropagationConfig: async (id: string) => (this.projects[id] as any).propagationConfig,
        savePropagationConfig: async (id: string, config: unknown) => {
            await this.step(`save ${id}`);
            this.projects[id] = projectWith(config);
            return config;
        },
        matching: {
            loadRelatedIssues: async (source: string) => {
                await this.before(`related to ${source}`);
                return this.issues.flatMap((issue) => {
                    const relations = issue.relations.filter((relation) => relation.source == source);
                    return relations.length > 0 ? [{ ...issue, relations }] : [];
                });
            },
            findIssuesLike: async (wanted: { title: string }[]) =>
                this.issues
                    .filter(({ title }) => wanted.some((proposal) => proposal.title == title))
                    .map((issue) => ({ ...issue, relations: [] }))
        },
        creation: {
            createIssue: async (draft: IssueDraft) => {
                await this.step(`create ${draft.title} on ${draft.componentId}`);
                const { title, type, componentId } = draft;
                const id = `new-${this.issues.length + 1}`;
                this.issues.push({
                    id,
                    title,
                    type,
                    template: draft.template,
                    componentIds: [componentId],
                    affected: [],
                    relations: []
                });
                return id;
            },
            findCreatedIssues: async () => [],
            addAffectedEntity: async (issue: string, entity: string) => {
                await this.step(`affect ${issue} ${entity}`);
                this.issue(issue).affected.push(entity);
            },
            createRelation: async (from: string, to: string, type: string | null) => {
                await this.step(`relate ${from} ${to} ${type}`);
                this.issue(from).relations.push({ source: to, type, direction: "outgoing" });
            },
            hasRelation: async () => false,
            describeError: (error: unknown) => (error as Error).message
        }
    } as unknown as PropagationApi;
}

/** Until nothing happens any more */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

function propagationOn(server: FakeServer) {
    const project = ref("project");
    let created = 0;
    const propagation = usePropagation(project, ref(null), { api: server.api, onCreated: () => created++ });
    return {
        project,
        propagation,
        created: () => created,
        statuses: () => propagation.proposals.value.map(({ status }) => status),
        view: (index: number): ProposalView => propagation.proposals.value[index],
        async show(issue = "issue") {
            await propagation.show(issue, "A");
            await settle();
        },
        async createAll() {
            await propagation.create(propagation.creatable.value.map(({ id }) => id));
            await settle();
        }
    };
}

const existingOnB = (options: Partial<ExistingIssue> = {}): ExistingIssue => ({
    id: "before",
    title: "Source issue",
    template: "template",
    type: "bug",
    componentIds: ["B-component"],
    affected: ["B"],
    relations: [{ source: "issue", type: "follows", direction: "outgoing" }],
    ...options
});

const refuse = () => {
    throw new Error("refused");
};

test("creates all proposals, and finds all of them after a reload", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    assert.deepEqual(first.statuses(), ["open", "open"]);
    await first.createAll();
    assert.deepEqual(first.statuses(), ["created", "created"]);
    assert.equal(first.created(), 1);
    assert.deepEqual(server.log, [
        "create Source issue on B-component",
        "relate new-1 issue follows",
        "affect new-1 B",
        "create Source issue on C-component",
        "relate new-2 new-1 follows",
        "affect new-2 C"
    ]);
    const second = propagationOn(server);
    await second.show();
    assert.deepEqual(second.statuses(), ["existing", "existing"]);
    assert.equal(second.propagation.creatable.value.length, 0);
});

test("point 1: a related issue about something else is not touched by creating all", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB({ title: "Something else", affected: [] }));
    const { propagation, statuses, view, show, createAll } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["undecided", "open"]);
    assert.deepEqual(
        view(0).matches.map(({ id }) => id),
        ["before"]
    );
    await createAll();
    assert.deepEqual(server.log, ["create Source issue on C-component", "affect new-2 C"]);
    // the user decides that it is the same one, then it is completed
    propagation.chooseIssue(view(0).id, view(0).matches[0]);
    await settle();
    assert.deepEqual(statuses(), ["partial", "partial"]);
    assert.equal(view(0).title, "Something else");
    await createAll();
    assert.deepEqual(statuses(), ["existing", "created"]);
    assert.deepEqual(server.log.slice(2), ["affect before B", "relate new-2 before follows"]);
});

test("point 1: also the issue that is the same is only completed if the user asks for it", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB({ affected: [] }));
    const { propagation, statuses, view, show, createAll } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["partial", "open"]);
    await createAll();
    assert.ok(server.log.every((step) => !step.startsWith("affect before")));
    await propagation.create([view(0).id]);
    assert.ok(server.log.includes("affect before B"));
});

test("point 1: a new one can be proposed instead, and the decision can be taken back", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB());
    const { propagation, statuses, view, show, createAll } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["existing", "open"]);
    propagation.chooseNew(view(0).id);
    await settle();
    assert.deepEqual(statuses(), ["open", "open"]);
    assert.ok(view(0).rejectedMatches);
    propagation.resetChoice(view(0).id);
    await settle();
    assert.deepEqual(statuses(), ["existing", "open"]);
    propagation.chooseNew(view(0).id);
    await settle();
    await createAll();
    assert.equal(server.issues.length, 3);
});

test("point 2: without a relation, issues are possible matches after a reload", async () => {
    const server = new FakeServer();
    server.projects.project = projectWith(rules(false));
    const first = propagationOn(server);
    await first.show();
    await first.createAll();
    assert.deepEqual(first.statuses(), ["created", "created"]);
    const second = propagationOn(server);
    await second.show();
    assert.deepEqual(second.statuses(), ["undecided", "undecided"]);
    assert.equal(second.propagation.creatable.value.length, 0);
});

test("point 2: a title that makes the proposal the same as an existing issue is noticed before creating it", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB({ title: "Mine", relations: [] }));
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["open", "open"]);
    const { id, fields } = view(0);
    propagation.setFields(id, { ...fields, title: "Mine" });
    await propagation.create([id]);
    assert.deepEqual(statuses(), ["undecided", "open"]);
    assert.deepEqual(server.log, []);
});

test("a: after a refused creation only the changed draft counts", async () => {
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    const { id } = view(0);
    server.before = (step) => step.startsWith("create") && refuse();
    await propagation.create([id]);
    assert.deepEqual(view(0).errors, ["The issue was not created: refused"]);
    await propagation.loadTemplate("other-template");
    propagation.setFields(id, { ...view(0).fields, title: "Edited", template: "other-template", notAffected: ["B"] });
    const { title, status, draft } = view(0);
    assert.deepEqual([title, status, draft.title, draft.affected], ["Edited", "open", "Edited", []]);
    // the other template does not have the type of the relation
    assert.deepEqual(draft.relations, [{ source: "issue", type: null, direction: "outgoing" }]);
    server.before = () => undefined;
    await propagation.create([id]);
    assert.equal(view(0).status, "created");
    assert.deepEqual(server.log, ["create Edited on B-component", "relate new-1 issue null"]);
});

test("b: showing another issue while creating changes nothing", async () => {
    const server = new FakeServer();
    const { propagation, statuses, show, created } = propagationOn(server);
    await show();
    const waiting: (() => void)[] = [];
    server.before = (step) =>
        step.startsWith("create") ? new Promise<void>((resolve) => waiting.push(resolve)) : undefined;
    const creation = propagation.create(propagation.creatable.value.map(({ id }) => id));
    await settle();
    propagation.close();
    await show("other");
    assert.equal(propagation.creating.value, false);
    assert.deepEqual(statuses(), ["open", "open"]);
    waiting.shift()!();
    await settle();
    propagation.close();
    await show();
    assert.equal(propagation.creating.value, true);
    waiting.shift()!();
    await creation;
    assert.deepEqual(statuses(), ["created", "created"]);
    // although the panel was closed in the meantime
    assert.equal(created(), 1);
    await propagation.create(propagation.creatable.value.map(({ id }) => id));
    assert.equal(server.issues.length, 2);
});

test("b: changes and switched-off relations are kept while another issue is shown", async () => {
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    propagation.setFields(view(0).id, { ...view(0).fields, title: "Edited" });
    propagation.toggleRelation("C->B");
    await show("other");
    assert.deepEqual([propagation.proposals.value.length, view(0).title], [2, "Source other"]);
    await show();
    assert.deepEqual([propagation.proposals.value.length, view(0).title], [1, "Edited"]);
});

test("d: opening the propagation again looks for existing issues again", async () => {
    const server = new FakeServer();
    const { propagation, statuses, show } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["open", "open"]);
    propagation.close();
    server.issues.push(existingOnB());
    await show();
    assert.deepEqual(statuses(), ["existing", "open"]);
});

test("d: a failed search is said, and does not forget what was found before", async ({ mock }) => {
    mock.method(console, "error", () => {});
    const server = new FakeServer();
    server.issues.push(existingOnB());
    const { propagation, statuses, show } = propagationOn(server);
    await show();
    server.before = (step) => step.startsWith("related") && refuse();
    await show();
    assert.ok(propagation.matchingFailed.value);
    assert.ok(!propagation.matching.value);
    assert.deepEqual(statuses(), ["existing", "open"]);
});

test("e: creating twice at the same time creates everything once", async () => {
    const server = new FakeServer();
    const { propagation, show } = propagationOn(server);
    await show();
    server.before = () => new Promise((resolve) => setTimeout(resolve, 2));
    const ids = propagation.creatable.value.map(({ id }) => id);
    await Promise.all([propagation.create(ids), propagation.create(ids)]);
    assert.equal(server.issues.length, 2);
});

test("h: the rules of one project do not show up in another one", async () => {
    const server = new FakeServer();
    server.projects.other = projectWith({ ...rules(), interComponentRules: [] });
    const { project, propagation, show } = propagationOn(server);
    let answer = () => {};
    server.before = (step) =>
        step.startsWith("names") ? new Promise<void>((resolve) => (answer = resolve)) : undefined;
    const first = propagation.show("issue", "A");
    await settle();
    project.value = "other";
    await settle();
    const late = answer;
    server.before = () => undefined;
    await show();
    assert.deepEqual(propagation.proposals.value, []);
    late();
    await first;
    await settle();
    assert.deepEqual(propagation.config.value!.interComponentRules, []);
});

test("h: the starter rule does not replace rules of somebody else, and stays in its project", async () => {
    const server = new FakeServer();
    server.projects = { project: projectWith(null), other: projectWith(null) };
    const { project, propagation, show } = propagationOn(server);
    await show();
    assert.equal(propagation.isConfigured.value, false);
    server.projects.project = projectWith(rules("theirs"));
    await propagation.useStarterRules();
    assert.deepEqual(server.log, []);
    assert.equal(propagation.config.value!.schemas.affected.relationToSource!.type, "theirs");

    server.projects.project = projectWith(null);
    let answer = () => {};
    server.before = (step) =>
        step.startsWith("save") ? new Promise<void>((resolve) => (answer = resolve)) : undefined;
    const saving = propagation.useStarterRules();
    await settle();
    project.value = "other";
    await settle();
    answer();
    await saving;
    assert.equal(propagation.isConfigured.value, false);
});

test("point 5: only characteristics that a rule asks for can be chosen", async () => {
    const server = new FakeServer();
    const config = rules();
    config.schemas.affected.characteristics = ["given"];
    config.interComponentRules[0].filterIssue = { or: [{ characteristics: ["asked"] }, {}] };
    server.projects.project = projectWith(config);
    const { propagation, show } = propagationOn(server);
    await show();
    assert.deepEqual(propagation.availableCharacteristics.value, ["asked"]);
    propagation.characteristics.value = ["asked"];
    assert.deepEqual(propagation.source.value!.characteristics, ["asked"]);
});
