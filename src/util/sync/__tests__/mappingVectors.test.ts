/**
 * Runs the mapping vectors shared with the engine: fixtures/mapping-vectors.json is a byte-identical copy of gropius-sync
 * sync-core/src/test/resources/cohort-sync/mapping-vectors.json (main 44b5e95; MappingVectorsTest runs the same file
 * there, its `conventions` field describes the format). The engine is the source of truth: the key table, the managed
 * label names and the validation findings (path, code, order) must be the same here. Profiles named by `example` are
 * read from fixtures/mapping-examples (copies of the engine's mapping-examples).
 */
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { sha256Hex } from "../sha256";
import {
    effectiveMapping,
    fillKeyTable,
    mappingAliases,
    mappingLabels,
    slugKey,
    syncMappingErrors,
    validateMapping,
    type CatalogTemplate,
    type MappingCapabilities,
    type MappingCatalog,
    type MappingIssue
} from "../syncMapping";

const fixtures = process.env.SYNC_TEST_FIXTURES ?? "src/util/sync/__tests__/fixtures";
const vectors = JSON.parse(readFileSync(join(fixtures, "mapping-vectors.json"), "utf8"));

/** Sections of the file; a new one fails here until this test decides whether the frontend runs it */
const SECTIONS = ["format", "conventions", "catalogs", "capabilities", "slug", "legacyKey", "cases"];
/** Expectations per case; same as above */
const EXPECTATIONS = ["keys", "labels", "errors", "warnings"];

test("the vector file has the format this test knows", () => {
    assert.equal(vectors.format, 1);
    assert.deepEqual(Object.keys(vectors).sort(), [...SECTIONS].sort());
    for (const entry of vectors.cases) {
        assert.deepEqual(Object.keys(entry.expect).sort(), [...EXPECTATIONS].sort(), entry.name);
    }
});

/** A catalog of the vectors (sync-core `SyncCatalog` JSON, defaults omitted) as the editor's catalog */
function catalogOf(json: any): MappingCatalog {
    const entries = (list: any[] | undefined) => (list ?? []).map((entry) => ({ ...entry }));
    return {
        trackables: entries(json.trackables),
        scopeCandidates: entries(json.scopeCandidates),
        templates: (json.templates ?? []).map((template: any): CatalogTemplate => ({
            id: template.id,
            name: template.name,
            deprecated: template.deprecated ?? false,
            abstract: template.abstract ?? false,
            inUse: template.inUse ?? false,
            fieldSpecs: template.fieldSpecs ?? {},
            states: entries(template.states),
            types: entries(template.types),
            priorities: entries(template.priorities),
            assignmentTypes: entries(template.assignmentTypes),
            relationTypes: entries(template.relationTypes)
        }))
    };
}

function issues(list: MappingIssue[]): [string, string][] {
    return list.map((issue) => [issue.path, issue.code]);
}

test("slug vectors", () => {
    for (const vector of vectors.slug) {
        assert.equal(slugKey(vector.name, vector.fallback), vector.expected, JSON.stringify(vector.name));
    }
});

test(
    "legacyKey vectors",
    {
        skip:
            "not implemented by the frontend: legacy iPraktikum keys are only computed by the migration (WP7); " +
            "the editor gets them through the key table (case 'example 4' covers imported legacy keys)"
    },
    () => {}
);

for (const vector of vectors.cases) {
    test(`case: ${vector.name}`, () => {
        const catalog = catalogOf(vectors.catalogs[vector.catalog ?? "default"]);
        const capabilities: MappingCapabilities = vectors.capabilities[vector.capabilities];
        assert.ok(capabilities != undefined, `capabilities ${vector.capabilities}`);
        const stored =
            vector.example != undefined
                ? JSON.parse(readFileSync(join(fixtures, "mapping-examples", vector.example), "utf8"))
                : vector.profile;
        // the engine parses every case's profile
        assert.deepEqual(syncMappingErrors(stored), []);
        const profile = effectiveMapping(stored)!;
        const existing: Record<string, string> = vector.keys ?? {};
        const context = { catalog, capabilities, keys: existing };

        assert.deepEqual(fillKeyTable(catalog, existing, mappingAliases(profile)), vector.expect.keys, "keys");
        assert.deepEqual(
            mappingLabels(profile, context).map((label) => label.label),
            vector.expect.labels,
            "labels"
        );
        const validation = validateMapping(profile, context);
        assert.deepEqual(issues(validation.errors), vector.expect.errors, "errors");
        assert.deepEqual(issues(validation.warnings), vector.expect.warnings, "warnings");
    });
}

test("sha256 (key suffixes) matches node:crypto", () => {
    for (const text of ["", "abc", "trackable:cmp-app-2", "x".repeat(55), "y".repeat(64), "é文档🚀".repeat(40)]) {
        assert.equal(sha256Hex(text), createHash("sha256").update(text).digest("hex"));
    }
});
