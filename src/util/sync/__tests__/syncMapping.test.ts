/**
 * Tests of the sync mapping model against the mapping examples of sync-rework notes/cohort-sync/examples.md (copies in
 * fixtures/mapping-examples, from gropius-sync sync-core/src/test/resources/cohort-sync/mapping-examples @ 8f4b907).
 * Run with `npm run test:sync` (scripts/test-sync.mjs bundles and runs these files with node:test).
 */
import { strict as assert } from "node:assert";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
    buildPreset,
    effectiveMapping,
    fillKeyTable,
    labelName,
    mappingLabels,
    mappingPresets,
    nativeFieldValues,
    pairByName,
    sharedStatuses,
    slugKey,
    suitableNativeFields,
    syncMappingErrors,
    syncMappingTextErrors,
    textFieldSchema,
    validateMapping,
    withMappingValue,
    withoutMappingValue,
    withStateCarrier,
    withStateStatus,
    type MappingCapabilities,
    type MappingCatalog,
    type MappingContext,
    mappingFindingText,
    mappingIssuePlace,
    unmappedNativeValues
} from "../syncMapping";
import { sha256Hex } from "../sha256";

const fixtures = process.env.SYNC_TEST_FIXTURES ?? "src/util/sync/__tests__/fixtures";

function example(name: string): any {
    const text = readFileSync(join(fixtures, "mapping-examples", name), "utf8");
    if (name.endsWith(".jsonc")) {
        // like MappingProfileTest: strip // line comments (no string in the reference contains //)
        return JSON.parse(
            text
                .split("\n")
                .map((line) => line.replace(/\s*\/\/.*$/, ""))
                .join("\n")
        );
    }
    return JSON.parse(text);
}

/** The Gropius side of examples.md §2: cohort Project with three components, task and bug templates */
const cohortCatalog: MappingCatalog = {
    trackables: [
        { id: "cohort-2027", name: "Cohort 2027", kind: "PROJECT", primary: true },
        { id: "cmp-app", name: "App", kind: "COMPONENT", primary: false },
        { id: "cmp-server", name: "Server", kind: "COMPONENT", primary: false },
        { id: "cmp-docs", name: "Docs", kind: "COMPONENT", primary: false }
    ],
    templates: [
        {
            id: "tpl-task",
            name: "Task",
            inUse: true,
            fieldSpecs: { "Effort estimate": { enum: ["XS", "S", "M", "L", "XL"], nullable: true }, Notes: {} },
            states: [
                { id: "st-todo", name: "To do", open: true },
                { id: "st-progress", name: "In progress", open: true },
                { id: "st-review", name: "In review", open: true },
                { id: "st-done", name: "Done", open: false }
            ],
            types: [{ id: "ty-task", name: "Task" }],
            priorities: [
                { id: "pr-high", name: "High" },
                { id: "pr-low", name: "Low" }
            ],
            assignmentTypes: [{ id: "role-implementer", name: "Implementer" }],
            relationTypes: [{ id: "rel-depends-on", name: "depends on", inverseName: "is dependency of" }]
        },
        {
            id: "tpl-bug",
            name: "Bug",
            inUse: true,
            fieldSpecs: {},
            states: [
                { id: "st-b-open", name: "Open", open: true },
                { id: "st-b-fixed", name: "Fixed", open: false }
            ],
            types: [{ id: "ty-bug", name: "Bug" }],
            priorities: [],
            assignmentTypes: [{ id: "role-implementer", name: "Implementer" }],
            relationTypes: []
        }
    ]
};

const gitlabFree: MappingCapabilities = {
    maxAssignees: 1,
    labelNameMaxLength: 255,
    labelForbiddenChars: ",",
    exclusiveLabelScopes: "NONE",
    linkKinds: ["RELATES"],
    crossProjectLinks: true,
    nativeFields: [{ name: "issue_type", type: "enum", values: ["issue", "incident", "task"], writable: true }],
    structuredCarrier: "BODY_SECTION"
};

const gitlabPremium: MappingCapabilities = {
    ...gitlabFree,
    maxAssignees: 100,
    exclusiveLabelScopes: "DOUBLE_COLON",
    linkKinds: ["RELATES", "BLOCKS"],
    nativeFields: [...gitlabFree.nativeFields!, { name: "weight", type: "int", writable: true }]
};

const gitea: MappingCapabilities = {
    labelNameMaxLength: 50,
    exclusiveLabelScopes: "EXCLUSIVE_FLAG",
    linkKinds: ["BLOCKS"],
    nativeFields: [],
    structuredCarrier: "BODY_SECTION"
};

function codes(issues: { code: string; path: string }[]): string[] {
    return issues.map((issue) => `${issue.code} ${issue.path}`);
}

function check(stored: any, context: MappingContext) {
    assert.deepEqual(syncMappingErrors(stored), []);
    const profile = effectiveMapping(stored);
    assert.ok(profile);
    return { profile, ...validateMapping(profile, context) };
}

test("examples are structurally valid, also in their string form", () => {
    for (const name of [
        "1-reference.jsonc",
        "2-gitlab-monorepo.json",
        "2b-gitlab-monorepo-premium.json",
        "3-gitea-multi-repo.json",
        "5-plain.json"
    ]) {
        const value = example(name);
        assert.deepEqual(syncMappingErrors(value), [], name);
        assert.deepEqual(syncMappingErrors(JSON.stringify(value)), [], `${name} as string`);
    }
    assert.deepEqual(syncMappingErrors(null), []);
    assert.equal(effectiveMapping(null), null);
});

test("examples.md §3 as written and a legacy sync-profile are invalid (D16)", () => {
    const asWritten = syncMappingErrors(example("3-gitea-multi-repo.as-written.json"));
    assert.ok(
        asWritten.some((issue) => issue.message.includes("…")),
        JSON.stringify(asWritten)
    );
    assert.deepEqual(codes(syncMappingErrors(example("4-legacy-sync-profile.json"))), ["VERSION /version"]);
});

test("structural errors fail closed like MappingProfile.parse", () => {
    const bad: [string, string?][] = [
        ["{}", "version"],
        ['{"version":2}', "version"],
        ['{"version":"1"}', "version"],
        ['{"version":1,"routing":{"keepOnPrimay":false}}', "keepOnPrimay"],
        ['{"version":1,"extra":true}', "extra"],
        ['{"version":1,"routing":{"components":{"carrier":"Label"}}}', "Label"],
        ['{"version":1,"routing":{"components":{"carrier":"native-project"}}}', "native-project"],
        ['{"version":1,"vocabulary":{"type":{"carrier":"native-priority"}}}', "native-priority"],
        ['{"version":1,"relations":{"mode":"ALL_AS_LINK","link":"SUBTASK"}}', "SUBTASK"],
        ['{"version":1,"relations":{"byType":[{"type":"t"}]}}', "native"],
        ['{"version":1,"routing":{"components":{"aliases":null}}}'],
        ['{"version":1,"templates":{"policies":{"t":{"autoStates":"yes"}}}}'],
        [
            '{"version":1,"templates":{"policies":{"t":{"enumFields":{"f":{"native":{"field":"weight","values":{"a":[1]}}}}}}}}'
        ],
        ['{"version":1,"section":{"mode":"on"}}', "on"],
        ["[1]"]
    ];
    for (const [json, fragment] of bad) {
        const errors = syncMappingErrors(JSON.parse(json));
        assert.ok(errors.length > 0, json);
        if (fragment != undefined) {
            const text = errors.map((error) => `${error.path} ${error.message}`).join("; ");
            assert.ok(text.includes(fragment), `${text} should mention ${fragment}`);
        }
    }
    assert.ok(syncMappingErrors("not json").length > 0);
    assert.ok(syncMappingErrors(3).length > 0);
    // explicit nulls where the schema allows them
    assert.deepEqual(
        syncMappingErrors({ version: 1, templates: { default: null, policies: { t: { defaultType: null } } } }),
        []
    );
});

test("GitLab monorepo (§2) is valid against its catalog and produces the iPraktikum labels", () => {
    const { profile, errors, warnings } = check(example("2-gitlab-monorepo.json"), {
        catalog: cohortCatalog,
        capabilities: gitlabFree
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
    const labels = new Set(
        mappingLabels(profile, { catalog: cohortCatalog, capabilities: gitlabFree }).map((l) => l.label)
    );
    for (const label of [
        "component/app",
        "component/server",
        "component/docs",
        "workflow/todo",
        "workflow/doing",
        "workflow/done",
        "workflow/open",
        "workflow/fixed",
        "type/task",
        "type/bug",
        "priority/high",
        "effort/M"
    ]) {
        assert.ok(labels.has(label), `${label} in ${[...labels].join(", ")}`);
    }
});

test("keys from the report replace the expected keys in the preview", () => {
    const profile = effectiveMapping(example("2-gitlab-monorepo.json"))!;
    const labels = mappingLabels(profile, {
        catalog: cohortCatalog,
        keys: { "state:st-b-open": "open-3f2a9c", "priority:pr-high": "high-0a1b2c" }
    });
    const bugOpen = labels.find((l) => l.nodeId == "st-b-open")!;
    assert.equal(bugOpen.label, "workflow/open-3f2a9c");
    assert.equal(bugOpen.suffixSource, "key");
    assert.equal(labels.find((l) => l.nodeId == "pr-high")!.label, "priority/high-0a1b2c");
    assert.equal(labels.find((l) => l.nodeId == "pr-low")!.suffixSource, "expected-key");
});

test("GitLab Premium variant: weight and scoped labels need the capabilities", () => {
    const stored = example("2b-gitlab-monorepo-premium.json");
    const premium = check(stored, { catalog: cohortCatalog, capabilities: gitlabPremium });
    assert.deepEqual(premium.errors, []);
    const labels = mappingLabels(premium.profile, { catalog: cohortCatalog, capabilities: gitlabPremium });
    assert.ok(labels.some((l) => l.label == "workflow::doing"));
    const free = check(stored, { catalog: cohortCatalog, capabilities: gitlabFree });
    assert.deepEqual(codes(free.errors), [
        "CARRIER_UNSUPPORTED /templates/policies/tpl-task/enumFields/Effort estimate/native",
        "CARRIER_UNSUPPORTED /vocabulary/state/labelStyle"
    ]);
    assert.deepEqual(codes(free.warnings), []);
});

test("Gitea multi-repo (§3, expanded) is valid; RELATES-only rules degrade with a warning", () => {
    const stored = example("3-gitea-multi-repo.json");
    const result = check(stored, {
        catalog: { ...cohortCatalog, trackables: [{ id: "cmp-app", name: "App", primary: true }] },
        capabilities: gitea
    });
    assert.deepEqual(result.errors, []);
    // the bug template is in use but has no policy in §3
    assert.deepEqual(codes(result.warnings), ["TEMPLATE_UNMAPPED /templates/policies"]);
    const labels = mappingLabels(result.profile, { catalog: cohortCatalog, capabilities: gitea }).map((l) => l.label);
    assert.ok(labels.includes("status/doing"));
    assert.ok(labels.includes("kind/task"));
    const relates = withMappingValue(stored, ["relations", "byType", "0", "native"], "RELATES");
    // a path segment "0" on an array replaces the entry like an object key would
    assert.equal(relates.relations.byType[0].native, "RELATES");
    const degraded = check(relates, { catalog: cohortCatalog, capabilities: gitea });
    assert.deepEqual(codes(degraded.warnings), [
        "TEMPLATE_UNMAPPED /templates/policies",
        "RELATIONS_DEGRADED /relations/byType/0/native",
        "RELATION_RULE_INVALID /relations/byType/0/reverse"
    ]);
});

test("workflow rules (BUCKET_INVALID): mixed buckets, missing defaults, open/closed defaults", () => {
    const base = example("2-gitlab-monorepo.json");
    const mixed = withMappingValue(base, ["templates", "policies", "tpl-task", "stateBuckets", "st-done"], "doing");
    const mixedResult = check(mixed, { catalog: cohortCatalog });
    assert.ok(codes(mixedResult.errors).includes("BUCKET_INVALID /templates/policies/tpl-task/stateBuckets"));

    const noDefault = withoutMappingValue(base, ["templates", "policies", "tpl-task", "bucketDefaults", "doing"]);
    assert.ok(
        codes(check(noDefault, { catalog: cohortCatalog }).errors).includes(
            "BUCKET_INVALID /templates/policies/tpl-task/bucketDefaults"
        )
    );

    const unmapped = withoutMappingValue(base, ["templates", "policies", "tpl-task", "stateBuckets", "st-review"]);
    assert.ok(
        codes(check(unmapped, { catalog: cohortCatalog }).errors).includes(
            "BUCKET_INVALID /templates/policies/tpl-task/stateBuckets"
        )
    );

    const closedOpen = withMappingValue(base, ["templates", "policies", "tpl-bug", "closedState"], "st-b-open");
    assert.ok(
        codes(check(closedOpen, { catalog: cohortCatalog }).errors).includes(
            "BUCKET_INVALID /templates/policies/tpl-bug/closedState"
        )
    );
});

test("prefixes, aliases and label limits", () => {
    const base = example("2-gitlab-monorepo.json");
    const overlap = withMappingValue(base, ["vocabulary", "type", "prefix"], "workflow/t");
    assert.ok(codes(check(overlap, {}).errors).includes("PREFIX_OVERLAP /vocabulary/type/prefix"));

    const duplicate = withMappingValue(base, ["routing", "components", "aliases", "cmp-docs"], "app");
    assert.deepEqual(codes(check(duplicate, { catalog: cohortCatalog }).errors), [
        "ALIAS_COLLISION /routing/components/aliases",
        "LABEL_COLLISION /routing/components/aliases/cmp-docs"
    ]);

    const collision = withMappingValue(base, ["vocabulary", "type", "aliases", "ty-task"], "defect");
    assert.ok(
        codes(check(collision, { keys: { "type:ty-other": "defect" } }).errors).includes(
            "ALIAS_COLLISION /vocabulary/type/aliases/ty-task"
        )
    );

    const long = withMappingValue(base, ["routing", "components", "aliases", "cmp-app"], "a".repeat(60));
    assert.ok(
        codes(check(long, { catalog: cohortCatalog }).errors).includes(
            "LABEL_TOO_LONG /routing/components/aliases/cmp-app"
        )
    );
    // GitLab allows 255 characters, but no comma
    assert.deepEqual(check(long, { catalog: cohortCatalog, capabilities: gitlabFree }).errors, []);
    const comma = withMappingValue(base, ["routing", "components", "aliases", "cmp-app"], "a,b");
    assert.ok(
        codes(check(comma, { catalog: cohortCatalog, capabilities: gitlabFree }).errors).includes(
            "LABEL_INVALID /routing/components/aliases/cmp-app"
        )
    );
});

test("label names and keys", () => {
    assert.equal(slugKey("In Progress"), "in-progress");
    assert.equal(slugKey("  Ünit / Tests!! "), "unit-tests");
    assert.equal(slugKey("***"), "x");
    assert.equal(slugKey("***", "state"), "state");
    assert.equal(slugKey("a--b"), "a--b");
    assert.equal(slugKey("a".repeat(50)).length, 40);
    assert.equal(labelName("workflow/", "doing"), "workflow/doing");
    assert.equal(labelName("workflow/", "doing", "SCOPED", "DOUBLE_COLON"), "workflow::doing");
    assert.equal(labelName("workflow::", "doing", "SCOPED", "DOUBLE_COLON"), "workflow::doing");
    assert.equal(labelName("workflow", "doing", "SCOPED", "DOUBLE_COLON"), "workflow::doing");
    assert.equal(labelName("status/", "doing", "SCOPED", "EXCLUSIVE_FLAG"), "status/doing");
    assert.equal(labelName(null, "x"), "x");
});

test("version 1.0 is told apart in the JSON text, as MappingProfile.parse does (kotlinx intOrNull)", () => {
    // accepted by the engine: integer literals, also with an integral exponent
    for (const version of ["1", "1e0", "1E+0", "10e-1", "100e-2"]) {
        const text = `{"templates": {"policies": {"t": {"requiredFields": {"version": 2.0}}}}, "version": ${version}}`;
        assert.deepEqual(syncMappingTextErrors(text), [], version);
        assert.deepEqual(syncMappingErrors(text), [], version);
    }
    // rejected by the engine although JSON.parse reads 1
    for (const version of ["1.0", "1.00", "0.1e1", "1.0e0", "100000000000000000000e-20"]) {
        const text = `{\n  "version" : ${version} ,\n  "labels": {"ignorePrefixes": ["}\\""]}\n}`;
        assert.equal(JSON.parse(text).version, 1, version);
        assert.deepEqual(codes(syncMappingTextErrors(text)), ["VERSION /version"], version);
        assert.deepEqual(codes(syncMappingErrors(text)), ["VERSION /version"], version);
    }
    // the last member wins, like JSON.parse
    assert.deepEqual(codes(syncMappingTextErrors('{"version": 1, "version": 1.0}')), ["VERSION /version"]);
    assert.deepEqual(syncMappingTextErrors('{"version": 1.0, "version": 1}'), []);
    // other values are reported by syncMappingErrors' version check, not as text errors
    assert.deepEqual(syncMappingTextErrors('{"version": 2.0}'), []);
    assert.deepEqual(syncMappingTextErrors("not json"), []);
    assert.deepEqual(syncMappingTextErrors("[1.0]"), []);
});

test("collision keys get a hash suffix and fill the preview; without a catalog the profile's own labels are shown", () => {
    const catalog: MappingCatalog = {
        trackables: [
            { id: "prj", name: "Project", primary: true },
            { id: "cmp-a", name: "Größe", primary: false },
            { id: "cmp-b", name: "GRÖ-E", primary: false }
        ],
        templates: [],
        scopeCandidates: [{ id: "cmp-0", name: "gro-e" }]
    };
    // the scope candidate cmp-0 comes first in id order and takes the plain slug
    const keys = fillKeyTable(catalog);
    assert.equal(keys["trackable:cmp-0"], "gro-e");
    assert.equal(keys["trackable:cmp-a"], `gro-e-${sha256Hex("trackable:cmp-a").slice(0, 6)}`);
    assert.equal(keys["trackable:cmp-b"], `gro-e-${sha256Hex("trackable:cmp-b").slice(0, 6)}`);
    const profile = effectiveMapping({
        version: 1,
        routing: { components: { carrier: "label", prefix: "component/", aliases: { "cmp-b": "b" } } }
    })!;
    assert.deepEqual(
        mappingLabels(profile, { catalog }).map((label) => `${label.label} ${label.suffixSource}`),
        [`component/${keys["trackable:cmp-a"]} expected-key`, "component/b alias"]
    );
    assert.deepEqual(
        mappingLabels(profile, {}).map((label) => label.label),
        ["component/b"]
    );
    // an alias spelling of another node's key is taken: the key avoids it
    assert.equal(fillKeyTable(catalog, {}, { trackable: { "cmp-x": "GRO-E" } })["trackable:cmp-0"].length, 12);
});

const jira: MappingCapabilities = {
    maxAssignees: 1,
    linkKinds: ["RELATES", "BLOCKS", "PARENT_CHILD"],
    structuredCarrier: "NONE",
    nativeFields: [
        {
            name: "status",
            type: "enum",
            values: ["To Do", "In Progress", "In Review", "Done"],
            closedValues: ["Done"],
            writable: true
        },
        { name: "issuetype", type: "enum", values: ["Task", "Bug", "Epic"], writable: true },
        { name: "priority", type: "enum", values: ["High", "Low"], writable: true },
        { name: "Environment", type: "string", writable: true }
    ]
};

/** A Jira mapping of the task template with [state] as `vocabulary.state` (besides carrier and field) */
function jiraMapping(state: Record<string, unknown>, policy: Record<string, unknown> = {}): Record<string, any> {
    return {
        version: 1,
        templates: {
            policies: {
                "tpl-task": {
                    defaultType: "ty-task",
                    initialState: "st-todo",
                    closedState: "st-done",
                    reopenState: "st-todo",
                    nativeAssignee: { mode: "PRIMARY" },
                    ...policy
                }
            }
        },
        vocabulary: { state: { carrier: "native-status", field: "status", ...state } }
    };
}

const taskCatalog: MappingCatalog = { ...cohortCatalog, templates: [cohortCatalog.templates[0]] };
const allStatuses = {
    "st-todo": "To Do",
    "st-progress": "In Progress",
    "st-review": "In Review",
    "st-done": "Done"
};

function jiraCodes(stored: Record<string, any>, capabilities: MappingCapabilities | null = jira): string[] {
    assert.deepEqual(syncMappingErrors(stored), []);
    const result = validateMapping(effectiveMapping(stored)!, { catalog: taskCatalog, capabilities });
    return codes([...result.errors, ...result.warnings]);
}

test("native status: several states share a status with a default state", () => {
    assert.deepEqual(jiraCodes(jiraMapping({ values: allStatuses })), []);
    const shared = { ...allStatuses, "st-review": "In Progress" };
    assert.deepEqual(jiraCodes(jiraMapping({ values: shared })), [
        "BUCKET_INVALID /templates/policies/tpl-task/bucketDefaults"
    ]);
    const withDefault = (id: string) => jiraMapping({ values: shared }, { bucketDefaults: { "In Progress": id } });
    assert.deepEqual(jiraCodes(withDefault("st-review")), []);
    assert.deepEqual(jiraCodes(withDefault("st-done")), [
        "BUCKET_INVALID /templates/policies/tpl-task/bucketDefaults/In Progress"
    ]);
    assert.deepEqual(
        [...sharedStatuses(taskCatalog.templates[0], shared)].map(([status, states]) => [status, states.length]),
        [["In Progress", 2]]
    );
    // an unmapped state is only a warning (its issues keep the native status)
    assert.deepEqual(jiraCodes(jiraMapping({ values: { "st-todo": "To Do" } })), [
        "NATIVE_VALUE_MISSING /vocabulary/state/values"
    ]);
});

test("native status: open / closed must match the status", () => {
    const wrong = { ...allStatuses, "st-review": "Done" };
    assert.ok(
        jiraCodes(jiraMapping({ values: wrong })).includes("STATUS_OPEN_MISMATCH /vocabulary/state/values/st-review")
    );
    // closed values unknown: only a status with open and closed states is wrong
    assert.ok(
        jiraCodes(jiraMapping({ values: wrong }), null).includes("STATUS_OPEN_MISMATCH /vocabulary/state/values")
    );
});

test("transition rules: steps, fields, unused rules and other carriers", () => {
    const rules = (transitions: unknown) => jiraCodes(jiraMapping({ values: allStatuses, transitions }));
    const path = "/vocabulary/state/transitions";
    assert.deepEqual(rules({ Done: { via: ["In Progress", "In Review"], fields: { resolution: "Done" } } }), []);
    assert.deepEqual(rules({ Done: { via: ["Done", "In Review", "In Review", "Nope"] } }), [
        `TRANSITION_INVALID ${path}/Done/via/0`,
        `TRANSITION_INVALID ${path}/Done/via/2`,
        `TRANSITION_INVALID ${path}/Done/via/3`
    ]);
    assert.deepEqual(rules({ Done: { fields: { resolution: null } } }), [
        `TRANSITION_INVALID ${path}/Done/fields/resolution`
    ]);
    assert.deepEqual(rules({ Closed: {} }), [`TRANSITION_INVALID ${path}/Closed`]);
    const label = withMappingValue(
        jiraMapping({ values: allStatuses, transitions: { Done: {} } }),
        ["vocabulary", "state", "carrier"],
        "none"
    );
    assert.deepEqual(jiraCodes(label), [`TRANSITION_INVALID ${path}`]);
});

test("switching the state carrier or a status leaves no invalid leftovers", () => {
    const stored = jiraMapping(
        { values: { ...allStatuses, "st-review": "In Progress" }, transitions: { Done: { via: ["In Review"] } } },
        { bucketDefaults: { "In Progress": "st-review" } }
    );
    assert.deepEqual(jiraCodes(withStateCarrier(stored, "none") as any), []);
    assert.deepEqual(withStateCarrier(stored, "native-status"), stored);
    // the default state moves away: its default entry goes with it
    const moved = withStateStatus(stored, "st-review", "In Review") as any;
    assert.equal(moved.templates.policies["tpl-task"].bucketDefaults, undefined);
    assert.deepEqual(jiraCodes(moved), []);
    // another state moves away: the default stays
    const other = withStateStatus(stored, "st-progress", null) as any;
    assert.deepEqual(other.templates.policies["tpl-task"].bucketDefaults, { "In Progress": "st-review" });
});

test("pairing equal names ignores case and never overwrites", () => {
    const states = taskCatalog.templates[0].states;
    const statuses = nativeFieldValues(jira, "status")!;
    assert.deepEqual(pairByName(states, statuses, {}), allStatuses);
    assert.deepEqual(pairByName(states, statuses, { "st-todo": "Done", "st-done": "Done" }), {
        "st-progress": "In Progress",
        "st-review": "In Review"
    });
    assert.deepEqual(pairByName([{ id: "a", name: "done" }], ["DONE", "done"], {}), { a: "done" });
    // a type or priority value stands for one entry only
    const twice = [
        { id: "a", name: "Bug" },
        { id: "b", name: "bug" }
    ];
    assert.deepEqual(pairByName(twice, ["Bug"], {}, true), { a: "Bug" });
    assert.deepEqual(pairByName(twice, ["Bug"], {}), { a: "Bug", b: "Bug" });
});

test("native fields are offered for the carrier they fit", () => {
    const names = (capabilities: MappingCapabilities | undefined, kind: "state" | "type" | "priority") =>
        suitableNativeFields(capabilities, kind).map((field) => field.name);
    assert.deepEqual(names(jira, "state"), ["status"]);
    assert.deepEqual(names(jira, "type"), ["issuetype"]);
    assert.deepEqual(names(jira, "priority"), ["priority"]);
    assert.deepEqual(names(gitlabPremium, "state"), []);
    assert.deepEqual(names(gitlabPremium, "type"), ["issue_type"]);
    assert.deepEqual(names(undefined, "state"), []);
    const readOnly = { nativeFields: [{ name: "status", type: "enum", writable: false }] };
    assert.deepEqual(names(readOnly, "state"), []);
    const odd = { nativeFields: [{ name: "Etat", type: "enum", closedValues: ["Fini"] }] };
    assert.deepEqual(names(odd, "state"), ["Etat"]);
});

test("text fields: only root string and timestamp schemas", () => {
    assert.deepEqual(textFieldSchema({ type: "string" }), { nullable: false, timestamp: false });
    assert.deepEqual(textFieldSchema({ type: "timestamp", nullable: true, metadata: {} }), {
        nullable: true,
        timestamp: true
    });
    for (const schema of [{ enum: ["a"] }, { type: "int32" }, { type: "string", definitions: {} }, {}, null]) {
        assert.equal(textFieldSchema(schema), null, JSON.stringify(schema));
    }
});

test("edits keep unknown keys of the raw JSON (they are reported, not dropped)", () => {
    const stored = jiraMapping(
        { values: allStatuses, transitions: { Done: { via: ["In Review"], later: 1 } }, future: { a: [1] } },
        { textFields: { Notes: { native: "Environment", later: true } } }
    );
    let edited: any = withStateStatus(stored, "st-review", "In Progress");
    edited = withMappingValue(edited, ["vocabulary", "state", "transitions", "Done", "fields", "resolution"], "Done");
    edited = withMappingValue(edited, ["templates", "policies", "tpl-task", "textFields", "Notes", "native"], "Steps");
    edited = withoutMappingValue(edited, ["vocabulary", "state", "transitions", "Done", "via"]);
    assert.deepEqual(edited.vocabulary.state.transitions.Done, { later: 1, fields: { resolution: "Done" } });
    assert.deepEqual(edited.vocabulary.state.future, { a: [1] });
    assert.deepEqual(edited.templates.policies["tpl-task"].textFields.Notes, { native: "Steps", later: true });
    assert.deepEqual(
        syncMappingErrors(edited)
            .map((issue) => issue.path)
            .sort(),
        [
            "/templates/policies/tpl-task/textFields/Notes/later",
            "/vocabulary/state/future",
            "/vocabulary/state/transitions/Done/later"
        ]
    );
});

test("editing helpers keep untouched keys and prune empty objects", () => {
    const base = { version: 1, labels: { ordinary: false } };
    const set = withMappingValue(base, ["vocabulary", "state", "prefix"], "workflow/");
    assert.deepEqual(set, { version: 1, labels: { ordinary: false }, vocabulary: { state: { prefix: "workflow/" } } });
    assert.deepEqual(base, { version: 1, labels: { ordinary: false } }, "input not mutated");
    assert.deepEqual(withoutMappingValue(set, ["vocabulary", "state", "prefix"]), base);
    assert.deepEqual(withMappingValue(null, ["section", "mode"], "ON"), { version: 1, section: { mode: "ON" } });
    assert.deepEqual(withMappingValue("[]", ["section", "mode"], "ON"), { version: 1, section: { mode: "ON" } });
});

test("presets produce structurally valid profiles without semantic errors", () => {
    const contexts: [string, MappingContext][] = [
        ["unknown", {}],
        ["gitlab-free", { catalog: cohortCatalog, capabilities: gitlabFree }],
        ["gitlab-premium", { catalog: cohortCatalog, capabilities: gitlabPremium }],
        ["gitea", { catalog: cohortCatalog, capabilities: gitea }],
        ["jira", { catalog: cohortCatalog, capabilities: jira }]
    ];
    const produced: Record<string, unknown> = {};
    for (const preset of mappingPresets) {
        for (const [name, context] of contexts) {
            const stored = buildPreset(preset.id, context);
            produced[`${preset.id}/${name}`] = stored;
            const result = check(stored, context);
            assert.deepEqual(result.errors, [], `${preset.id} / ${name}`);
            if (name == "gitea") {
                assert.notEqual(result.profile.relations.mode, "ALL_AS_LINK", "Gitea has no RELATES links");
            }
        }
    }
    const monorepo = effectiveMapping(buildPreset("cohort-monorepo", contexts[1][1]))!;
    assert.equal(monorepo.routing.components.carrier, "label");
    assert.deepEqual(Object.keys(monorepo.templates.policies), ["tpl-task", "tpl-bug"]);
    assert.equal(monorepo.templates.policies["tpl-task"].closedState, "st-done");
    assert.equal(monorepo.templates.policies["tpl-task"].nativeAssignee.mode, "PRIMARY");
    assert.deepEqual(effectiveMapping(buildPreset("plain"))!.routing.components.carrier, "none");
    // written for scripts/test-sync.mjs, which validates them with an independent JSON Schema validator if available
    if (process.env.SYNC_TEST_OUT) {
        mkdirSync(process.env.SYNC_TEST_OUT, { recursive: true });
        writeFileSync(join(process.env.SYNC_TEST_OUT, "presets.json"), JSON.stringify(produced, null, 1));
    }
});

test("findings say where they are with names instead of ids", () => {
    const place = (path: string) => mappingIssuePlace(path, taskCatalog);
    assert.equal(place("/vocabulary/state/values/st-review"), 'State › "In review"');
    assert.equal(place("/vocabulary/state/carrier"), "State › carrier");
    assert.equal(place("/vocabulary/state/transitions/Done/via/0"), 'State › way to "Done" › step 1');
    assert.equal(place("/templates/policies"), "Templates");
    assert.equal(place("/templates/policies/tpl-task/nativeAssignee/mode"), 'Template "Task" › native assignee › mode');
    assert.equal(
        place("/templates/policies/tpl-task/bucketDefaults/In Progress"),
        'Template "Task" › default state for "In Progress"'
    );
    // a name of the user is never taken for a key, and pointers are unescaped
    assert.equal(
        place("/templates/policies/tpl-task/enumFields/values~1x/native"),
        'Template "Task" › field "values/x" › native'
    );
    assert.equal(place("/relations/byType/0/native"), "Relations › rule 1 › native");
    assert.equal(place(""), "");
    // unknown ids and missing catalogs keep the id
    assert.equal(place("/vocabulary/state/values/gone"), 'State › "gone"');
    assert.equal(mappingIssuePlace("/templates/policies/tpl-task"), 'Template "tpl-task"');
    assert.equal(mappingFindingText({ path: "", message: "broken" }, taskCatalog), "broken");
    const [task] = taskCatalog.templates;
    const twice = {
        ...taskCatalog,
        templates: [task, { ...task, id: "t2", name: "Bug", states: [{ ...task.states[0], id: "s2" }] }]
    };
    assert.equal(mappingIssuePlace("/vocabulary/state/values/s2", twice), `State › "${task.states[0].name} (Bug)"`);
});

test("values of the IMS without a counterpart in Gropius", () => {
    assert.deepEqual(unmappedNativeValues(["High", "Medium", "Low"], { a: "High", b: "Low" }), ["Medium"]);
    assert.deepEqual(unmappedNativeValues(null, { a: "High" }), []);
});

test("the warning about entries without native value is in the right number", () => {
    const warnings = (values: Record<string, string>) =>
        validateMapping(effectiveMapping(jiraMapping({ values }))!, { catalog: taskCatalog, capabilities: jira })
            .warnings;
    const { "st-review": _, ...one } = allStatuses;
    assert.match(warnings(one)[0].message, /^1 state without native value is never written/);
    assert.match(warnings({ "st-todo": "To Do" })[0].message, /^3 states without native value are never written/);
});
