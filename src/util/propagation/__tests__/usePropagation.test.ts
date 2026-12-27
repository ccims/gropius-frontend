import { type ProposalView, usePropagation } from "@/components/propagation/usePropagation";
import { useAppStore } from "@/store/app";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createPinia, setActivePinia } from "pinia";
import { effectScope, ref } from "vue";
import { runLogoutActions } from "../../onLogout";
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
    issueStates: nodes({ id: "open", name: "Open", isOpen: true }, { id: "closed", name: "Closed", isOpen: false }),
    relationTypes: nodes(...relationTypes.map((type) => ({ id: type, name: type, inverseName: type }))),
    templateFieldSpecifications: []
});

/** C depends on B, and B on A. With `isTriangle`, C also depends on A. */
function projectWith(propagationConfig: unknown, isTriangle = false) {
    const version = (id: string, ...ends: string[]) => ({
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
            ...ends.map((end) => ({
                id: `${id}->${end}`,
                template: { id: "uses", name: "uses" },
                templatedFields: [],
                end: { id: end }
            }))
        ),
        interfaceDefinitions: nodes(),
        intraComponentDependencySpecifications: nodes()
    });
    return {
        id: "project",
        propagationConfig,
        syncsTo: nodes(),
        components: nodes(version("A"), version("B", "A"), version("C", "B", ...(isTriangle ? ["A"] : [])))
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

const page = new EventTarget();
(globalThis as any).window = page;
setActivePinia(createPinia());

/** Nothing is left of what the page has kept */
const reloadPage = runLogoutActions;

/** Whether the browser would ask before the page is closed */
const asksBeforeUnload = () => !page.dispatchEvent(new Event("beforeunload", { cancelable: true }));

/** A server that remembers what is created */
class FakeServer {
    projects: Record<string, unknown> = { project: projectWith(rules()) };
    issues: ExistingIssue[] = [];
    deleted = 0;
    log: string[] = [];
    /** Called before a step has an effect */
    before: (step: string) => unknown = () => undefined;
    /** Called after a step had an effect */
    after: (step: string) => unknown = () => undefined;

    constructor() {
        reloadPage();
    }

    private async step(name: string) {
        await this.before(name);
        this.log.push(name);
    }

    delete(id: string) {
        this.issues = this.issues.filter((issue) => issue.id != id);
        this.issues.forEach((issue) => (issue.relations = issue.relations.filter(({ source }) => source != id)));
        this.deleted++;
    }

    private issue(id: string): ExistingIssue {
        return this.issues.find((issue) => issue.id == id)!;
    }

    api = {
        loadPropagationProject: async (id: string) => {
            await this.before(`project ${id}`);
            return this.projects[id];
        },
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
        loadIssueTemplates: async (ids: string[]) => {
            await this.before(`templates ${ids.join()}`);
            return ids.map((id) => template(id, ["other"]));
        },
        findDeletedIssues: async (issues: { id: string }[]) => {
            await this.before("deleted");
            return issues.map(({ id }) => id).filter((id) => this.issue(id) == undefined);
        },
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
            findIssuesLike: async (wanted: { title: string }[]) => {
                await this.before("like");
                return this.issues
                    .filter(({ title }) => wanted.some((proposal) => proposal.title == title))
                    .map((issue) => ({ ...issue, relations: [] }));
            }
        },
        creation: {
            createIssue: async (draft: IssueDraft) => {
                await this.step(`create ${draft.title} on ${draft.componentId}`);
                const { title, type, componentId } = draft;
                const id = `new-${this.issues.length + this.deleted + 1}`;
                this.issues.push({
                    id,
                    title,
                    type,
                    template: draft.template,
                    componentIds: [componentId],
                    affected: [],
                    relations: []
                });
                await this.after(`create ${draft.title} on ${draft.componentId}`);
                return id;
            },
            findCreatedIssues: async ({ title, componentId }: IssueDraft) =>
                this.issues
                    .filter((issue) => issue.title == title && issue.componentIds.includes(componentId))
                    .map(({ id }) => id)
                    // the others are of somebody else
                    .filter((id) => id.startsWith("new-")),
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
    const scope = effectScope();
    const propagation = scope.run(() =>
        usePropagation(project, ref(null), { api: server.api, onCreated: () => created++ })
    )!;
    return {
        project,
        leavePage: () => scope.stop(),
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
    reloadPage();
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
    await propagation.chooseIssue(view(0).id, view(0).matches[0]);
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
    reloadPage();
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

/** Lets the creations of issues wait until the function that is returned is called, at least once for each */
function holdCreations(server: FakeServer): () => Promise<unknown> {
    const waiting: (() => void)[] = [];
    server.before = (step) =>
        step.startsWith("create") ? new Promise<void>((resolve) => waiting.push(resolve)) : undefined;
    return () => {
        waiting.shift()?.();
        return settle();
    };
}

test("leaving the page while creating: it goes on, and is known on return", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    const next = holdCreations(server);
    const creation = first.createAll();
    await settle();
    first.leavePage();
    await next();

    const second = propagationOn(server);
    await second.show();
    assert.equal(second.propagation.creating.value, true);
    assert.deepEqual(second.statuses(), ["created", "open"]);
    // does nothing while it is running
    await second.createAll();
    await next();
    await creation;
    assert.equal(second.propagation.creating.value, false);
    assert.deepEqual(second.statuses(), ["created", "created"]);
    assert.equal(server.issues.length, 2);
    // only the page that is shown has to load the graph again
    assert.deepEqual([first.created(), second.created()], [0, 1]);
});

test("leaving the page directly after starting: the creation goes on", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB());
    const first = propagationOn(server);
    await first.show();
    first.propagation.setFields(first.view(1).id, { ...first.view(1).fields, title: "Mine" });
    const creation = first.createAll();
    await Promise.resolve();
    first.leavePage();
    await creation;
    assert.deepEqual(
        server.issues.map(({ title }) => title),
        ["Source issue", "Mine"]
    );
});

test("switching the project while creating: nothing is created twice", async () => {
    const server = new FakeServer();
    server.projects.other = projectWith(rules());
    const { project, propagation, statuses, show, createAll, created } = propagationOn(server);
    await show();
    const next = holdCreations(server);
    const creation = createAll();
    await settle();
    project.value = "other";
    await settle();
    await show();
    // the same issue, but another project
    assert.equal(propagation.creating.value, true);
    assert.deepEqual(statuses(), ["open", "open"]);
    await next();
    project.value = "project";
    await settle();
    await show();
    assert.equal(propagation.creating.value, true);
    assert.deepEqual(statuses(), ["created", "open"]);
    await next();
    await creation;
    assert.deepEqual(statuses(), ["created", "created"]);
    assert.equal(server.issues.length, 2);
    assert.equal(created(), 1);
});

test("the same issue in another project: waits for the creation, and finds what it created", async () => {
    const server = new FakeServer();
    server.projects.other = projectWith(rules());
    const { project, propagation, statuses, show, createAll } = propagationOn(server);
    await show();
    const next = holdCreations(server);
    const creation = createAll();
    await settle();
    project.value = "other";
    await settle();
    await show();
    const second = createAll();
    await settle();
    // more often than needed, for the case that both create something
    for (let i = 0; i < 4; i++) {
        await next();
    }
    await Promise.all([creation, second]);
    assert.equal(server.issues.length, 2);
    assert.equal(propagation.creating.value, false);
    assert.deepEqual(statuses(), ["existing", "existing"]);
});

test("on return the templates of what the user did are loaded again", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    await first.propagation.loadTemplate("other-template");
    const { id, fields } = first.view(0);
    first.propagation.setFields(id, { ...fields, title: "Mine", template: "other-template" });
    first.leavePage();
    const second = propagationOn(server);
    await second.show();
    assert.deepEqual([second.view(0).title, second.view(0).missing], ["Mine", []]);
});

test("logging out forgets everything", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    first.propagation.setFields(first.view(0).id, { ...first.view(0).fields, title: "Secret" });
    first.leavePage();
    runLogoutActions();
    const second = propagationOn(server);
    await second.show();
    assert.equal(second.view(0).title, "Source issue");
});

test("the browser asks before the page is closed while something is created", async () => {
    const server = new FakeServer();
    const { show, createAll } = propagationOn(server);
    await show();
    const next = holdCreations(server);
    assert.ok(!asksBeforeUnload());
    const creation = createAll();
    await settle();
    assert.ok(asksBeforeUnload());
    await next();
    await next();
    await creation;
    assert.ok(!asksBeforeUnload());
});

test("a chosen issue with a template that is not loaded yet does not get its relation twice", async () => {
    const server = new FakeServer();
    server.projects.project = projectWith(rules("other"));
    server.issues.push(
        existingOnB({
            template: "unknown-template",
            relations: [{ source: "issue", type: "other", direction: "outgoing" }]
        })
    );
    const { propagation, statuses, view, show, createAll } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["undecided", "open"]);
    let answer = () => {};
    server.before = (step) =>
        step.startsWith("templates") ? new Promise<void>((resolve) => (answer = resolve)) : undefined;
    const choice = propagation.chooseIssue(view(0).id, view(0).matches[0]);
    await settle();
    // not chosen as long as it is not known what is missing
    assert.deepEqual(statuses(), ["undecided", "open"]);
    answer();
    await choice;
    await settle();
    assert.deepEqual(statuses(), ["existing", "open"]);
    await createAll();
    assert.ok(server.log.every((step) => !step.startsWith("relate before")));
});

test("creating while everything is loaded again waits for it", async () => {
    const server = new FakeServer();
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    const { id } = view(0);
    let answer = () => {};
    server.before = (step) =>
        step.startsWith("project") ? new Promise<void>((resolve) => (answer = resolve)) : undefined;
    const loading = propagation.load();
    assert.ok(propagation.loading.value);
    // somebody else, or another tab
    server.issues.push(existingOnB());
    const creation = propagation.create([id]);
    await settle();
    assert.deepEqual(server.log, []);
    answer();
    await Promise.all([loading, creation]);
    await settle();
    assert.deepEqual(statuses(), ["existing", "open"]);
    assert.deepEqual(server.log, []);
});

test("nothing is created if it could not be checked what exists, unless the user has seen that", async ({ mock }) => {
    mock.method(console, "error", () => {});
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    const { id, fields } = view(0);
    server.before = (step) => step == "like" && refuse();
    propagation.setFields(id, { ...fields, title: "Mine" });
    await propagation.create([id]);
    assert.equal(server.issues.length, 0);
    assert.ok(propagation.matchingFailed.value);
    await propagation.create([id]);
    assert.equal(server.issues.length, 1);
});

test("after a lost answer, what was deselected in the meantime is not added", async () => {
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    const { id, fields } = view(0);
    server.after = () => refuse();
    await propagation.create([id]);
    assert.equal(view(0).errors.length, 1);
    server.after = () => undefined;
    propagation.setFields(id, { ...fields, notAffected: ["B"] });
    await propagation.create([id]);
    assert.deepEqual([view(0).status, view(0).changesLost], ["created", false]);
    assert.deepEqual(server.log, ["create Source issue on B-component", "relate new-1 issue follows"]);
});

test("after a refused creation it is noticed that somebody else created the issue", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    server.before = (step) => step.startsWith("create") && refuse();
    await first.createAll();
    assert.deepEqual(first.statuses(), ["open", "open"]);
    first.leavePage();
    server.before = () => undefined;
    server.issues.push(existingOnB());
    server.issues.push(existingOnB({ id: "similar", componentIds: ["C-component"], affected: [], relations: [] }));
    const { statuses, view, show, createAll, propagation } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["existing", "undecided"]);
    assert.deepEqual([view(0).errors, view(1).canPropose], [[], true]);
    await createAll();
    assert.deepEqual(server.log, []);
    // the decision counts for the next attempt
    propagation.chooseNew(view(1).id);
    await settle();
    await createAll();
    assert.deepEqual(statuses(), ["existing", "created"]);
    assert.deepEqual(server.log, [
        "create Source issue on C-component",
        "relate new-3 before follows",
        "affect new-3 C"
    ]);
});

test("after a lost answer the user is not asked about the own issue", async () => {
    const server = new FakeServer();
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    server.after = () => refuse();
    await propagation.create([view(0).id]);
    server.after = () => undefined;
    await show();
    assert.deepEqual(statuses(), ["open", "open"]);
    await propagation.create([view(0).id]);
    assert.deepEqual(statuses(), ["created", "open"]);
    assert.equal(server.issues.length, 1);
});

test("the proposal of a deleted issue can be created again, with its relations", async () => {
    const server = new FakeServer();
    const first = propagationOn(server);
    await first.show();
    await first.createAll();
    assert.deepEqual(first.statuses(), ["created", "created"]);
    first.leavePage();
    server.delete("new-1");
    const { statuses, view, show, createAll } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["open", "created"]);
    assert.ok(view(0).canPropose);
    server.log = [];
    await createAll();
    assert.deepEqual(statuses(), ["created", "created"]);
    assert.deepEqual(server.log, [
        "create Source issue on B-component",
        "relate new-3 issue follows",
        "affect new-3 B",
        "relate new-2 new-3 follows"
    ]);
});

test("the choice of a deleted issue is taken back", async () => {
    const server = new FakeServer();
    server.issues.push(existingOnB({ title: "Something else" }));
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    await propagation.chooseIssue(view(0).id, view(0).matches[0]);
    await settle();
    assert.deepEqual(statuses(), ["existing", "open"]);
    server.delete("before");
    await show();
    assert.deepEqual(statuses(), ["open", "open"]);
});

test("a created issue is kept if it could not be checked whether it was deleted", async ({ mock }) => {
    mock.method(console, "error", () => {});
    const server = new FakeServer();
    const { statuses, show, createAll } = propagationOn(server);
    await show();
    await createAll();
    server.before = (step) => step == "deleted" && refuse();
    await show();
    assert.deepEqual(statuses(), ["created", "created"]);
});

const existingOnC = (...sources: string[]) =>
    existingOnB({
        id: "before-c",
        componentIds: ["C-component"],
        affected: ["C"],
        relations: sources.map((source) => ({ source, type: "follows", direction: "outgoing" }))
    });

test("an issue with relations to several proposals is complete after a reload, unless one is missing", async () => {
    const server = new FakeServer();
    server.projects.project = projectWith(rules(), true);
    server.issues = [existingOnB(), existingOnC("issue", "before")];
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    assert.equal(view(1).draft.relations.length, 2);
    assert.deepEqual(statuses(), ["existing", "existing"]);
    // one is enough to recognise it
    server.issues = [existingOnB(), existingOnC("issue")];
    await show();
    assert.deepEqual(statuses(), ["existing", "partial"]);
    await propagation.create([view(1).id]);
    assert.deepEqual(server.log, ["relate before-c before follows"]);
    assert.deepEqual(statuses(), ["existing", "existing"]);
});

test("a chosen issue is complete if it is related to an issue that is chosen later", async () => {
    const server = new FakeServer();
    server.projects.project = projectWith(rules(), true);
    const title = "Something else";
    server.issues = [
        { ...existingOnB(), title },
        { ...existingOnC("issue", "before"), title }
    ];
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["undecided", "undecided"]);
    for (const index of [1, 0]) {
        await propagation.chooseIssue(view(index).id, view(index).matches[0]);
        await settle();
    }
    assert.deepEqual(statuses(), ["existing", "existing"]);
});

test("it is said that nothing was created, also if the user has left the page", async ({ mock }) => {
    mock.method(console, "error", () => {});
    setActivePinia(createPinia());
    const server = new FakeServer();
    const { propagation, view, show, leavePage } = propagationOn(server);
    await show();
    const { id, fields } = view(0);
    server.before = (step) => step == "like" && refuse();
    propagation.setFields(id, { ...fields, title: "Mine" });
    const creation = propagation.create([id]);
    leavePage();
    await creation;
    assert.deepEqual(server.log, []);
    assert.deepEqual(useAppStore().errors, [
        "Nothing was created: it could not be checked whether some of the issues exist already"
    ]);
});

test("it is said that nothing was created if the user shows another issue before everything is loaded", async () => {
    setActivePinia(createPinia());
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    const { id } = view(0);
    const answers: (() => void)[] = [];
    server.before = (step) =>
        step.startsWith("project") ? new Promise<void>((resolve) => answers.push(resolve)) : undefined;
    const loading = propagation.load();
    const creation = propagation.create([id]);
    const showing = propagation.show("other", "A");
    answers.forEach((answer) => answer());
    await Promise.all([loading, showing, creation]);
    await settle();
    assert.deepEqual(server.log, []);
    assert.deepEqual(useAppStore().errors, ["Nothing was created: the project was still being loaded"]);
});

test("after a lost answer and a changed template, type and state are the ones of the issue", async () => {
    const server = new FakeServer();
    const { propagation, view, show } = propagationOn(server);
    await show();
    const { id, fields } = view(0);
    server.after = () => refuse();
    await propagation.create([id]);
    server.after = () => undefined;
    await propagation.loadTemplate("other-template");
    propagation.setFields(id, { ...fields, template: "other-template", state: "closed" });
    await propagation.create([id]);
    assert.equal(server.issues.length, 1);
    const { template, type, state } = view(0).fields;
    assert.deepEqual([template, type, state], ["template", "bug", "open"]);
});

test("a step of a creation only changes the proposal it is about", async () => {
    const server = new FakeServer();
    const { propagation, statuses, show, createAll } = propagationOn(server);
    await show();
    const next = holdCreations(server);
    const creation = createAll();
    await settle();
    const [first, second] = propagation.proposals.value;
    await next();
    assert.deepEqual(statuses(), ["created", "open"]);
    assert.notEqual(propagation.proposals.value[0], first);
    // so it does not have to be rendered again
    assert.equal(propagation.proposals.value[1], second);
    await next();
    await creation;
    assert.deepEqual(statuses(), ["created", "created"]);
});

/** In addition to the usual rule: a review with the characteristic "security" */
function rulesWithReview(): PropagationConfig {
    const config = rules();
    config.schemas.review = {
        ...config.schemas.affected,
        template: "task-template",
        title: "Check the security"
    };
    config.interComponentRules.push({
        ...config.interComponentRules[0],
        name: "Review",
        filterIssue: { characteristics: ["security"] },
        schema: "review"
    });
    return config;
}

test("an issue that belongs to another rule does not hold a proposal back", async () => {
    const server = new FakeServer();
    server.projects.project = projectWith(rulesWithReview());
    const review = existingOnB({
        title: "Check the security",
        template: "task-template",
        // the template does not have the type of the relation
        relations: [{ source: "issue", type: null, direction: "outgoing" }]
    });
    server.issues.push(review);
    const { propagation, statuses, view, show } = propagationOn(server);
    await show();
    assert.deepEqual(statuses(), ["open", "open"]);
    assert.equal(propagation.creatable.value.length, 2);
    // nor is it lost where it belongs
    propagation.characteristics.value = ["security"];
    await settle();
    const own = propagation.proposals.value.find(({ title }) => title == "Check the security")!;
    assert.equal(own.matches[0]?.id ?? own.issueId, "before");

    // title and template of an edited proposal are not the ones of a schema
    propagation.characteristics.value = [];
    for (const edited of [{ title: "Edited" }, { template: "other-template" }]) {
        server.issues = [{ ...review, ...edited }];
        await show();
        assert.deepEqual(statuses(), ["undecided", "open"]);
        assert.equal(view(0).matches[0].id, "before");
    }
});
