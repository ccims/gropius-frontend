/**
 * Cohort keys of the sync policy: validation like `SyncPolicy.parse` and the widening rule, checked against the shared
 * vectors (fixtures/policy-widening-vectors.json, copy of gropius-sync
 * sync-core/src/test/resources/cohort-sync/policy-widening-vectors.json @ 8f4b907).
 */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
    effectiveSyncPolicy,
    isCohortPolicySchema,
    parseForeignIssueEdits,
    syncPolicyErrors,
    syncPolicyWideningKeys,
    withPolicyValue
} from "../syncPolicy";

const fixtures = process.env.SYNC_TEST_FIXTURES ?? "src/util/sync/__tests__/fixtures";

test("widening keys equal the shared vectors (same order)", () => {
    const { vectors } = JSON.parse(readFileSync(join(fixtures, "policy-widening-vectors.json"), "utf8"));
    assert.ok(vectors.length > 40);
    for (const vector of vectors) {
        assert.deepEqual(
            syncPolicyWideningKeys(vector.new, vector.old),
            vector.widened,
            `${JSON.stringify(vector.old)} -> ${JSON.stringify(vector.new)}`
        );
    }
});

test("cohort keys are validated like SyncPolicy.parse", () => {
    assert.deepEqual(syncPolicyErrors({ mode: "dry_run", maxWritesPerCycle: 0, foreignCommentEdits: "IGNORE" }), []);
    assert.deepEqual(
        syncPolicyErrors({ mode: "SOMETIMES", maxWritesPerCycle: -1, foreignCommentEdits: true }).map((e) => e.key),
        ["mode", "maxWritesPerCycle", "foreignCommentEdits"]
    );
    assert.deepEqual(syncPolicyErrors({ maxWritesPerCycle: "5" }).length, 1);
    for (const ok of [true, false, "FIELDS", "all", null]) {
        assert.deepEqual(syncPolicyErrors({ editForeignIssues: ok }), [], String(ok));
    }
    // D4: "NONE" is not accepted, use false
    for (const bad of ["NONE", "yes", 1]) {
        assert.equal(syncPolicyErrors({ editForeignIssues: bad }).length, 1, String(bad));
    }
});

test("editForeignIssues levels: read from every form, written as false / true / ALL", () => {
    assert.equal(parseForeignIssueEdits(undefined), "NONE");
    assert.equal(parseForeignIssueEdits(true), "FIELDS");
    assert.equal(parseForeignIssueEdits("fields"), "FIELDS");
    assert.equal(parseForeignIssueEdits("ALL"), "ALL");
    assert.equal(parseForeignIssueEdits("NONE"), undefined);
    assert.equal(effectiveSyncPolicy({ editForeignIssues: "all" }).editForeignIssues, "ALL");
    assert.deepEqual(withPolicyValue({}, "editForeignIssues", "NONE"), { editForeignIssues: false });
    assert.deepEqual(withPolicyValue({}, "editForeignIssues", "FIELDS"), { editForeignIssues: true });
    assert.deepEqual(withPolicyValue({ hopLimit: 3 }, "editForeignIssues", "ALL"), {
        hopLimit: 3,
        editForeignIssues: "ALL"
    });
    assert.equal(effectiveSyncPolicy(null).mode, "LIVE");
    assert.equal(effectiveSyncPolicy(null).maxWritesPerCycle, 200);
    assert.equal(effectiveSyncPolicy({ maxWritesPerCycle: -3 }).maxWritesPerCycle, 200);
});

test("cohort policy schema detection", () => {
    assert.equal(isCohortPolicySchema({ optionalProperties: { exportPolicy: { enum: ["ALL"] } } }), false);
    assert.equal(isCohortPolicySchema({ optionalProperties: { mode: { enum: ["LIVE"] } } }), true);
});
