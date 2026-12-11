/**
 * The report reader against the example of the report schema (schema/sync-report.schema.json, copy of sync-rework
 * notes/cohort-sync/report-schema.json).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { validateJsonSchema } from "../jsonSchema";
import reportSchema from "../schema/sync-report.schema.json";
import { heldReasonDescription } from "../syncDisplay";
import { heldCount, readSyncReport, reportKeys } from "../syncReport";

const example = (reportSchema as any).examples[0];

test("the schema example is valid against the schema", () => {
    assert.deepEqual(validateJsonSchema(example, reportSchema as any), []);
    const broken = { ...example, summary: { ...example.summary, mode: "LIVELY" }, held: { fields: [{}] } };
    const paths = validateJsonSchema(broken, reportSchema as any).map((error) => error.path);
    assert.ok(paths.includes("/summary/mode"));
    assert.ok(paths.includes("/held/fields/0"));
});

test("the reader reads the example", () => {
    const report = readSyncReport(example)!;
    assert.equal(report.summary.mode, "DRY_RUN");
    assert.deepEqual(report.summary.budget, { maxWritesPerCycle: 100, used: 0, deferred: 0 });
    assert.equal(heldCount(report), 1);
    assert.equal(report.held!.fields[0].field, "state");
    assert.equal(report.plan!.items[1].targetIssueId, "iss-4");
    assert.equal(report.mapping!.warnings[0].code, "CAPABILITY_MISSING");
    assert.deepEqual(report.discovery!.scopeCandidates, ["cmp-new"]);
    assert.deepEqual(reportKeys(report), { "trackable:cmp-app": "app", "state:st-progress": "in-progress" });
    assert.equal(report.capabilities!.maxAssignees, 1);
});

test("the reader is lenient: summary-only, strings, unknown keys, wrong types", () => {
    const summaryOnly = readSyncReport(JSON.stringify({ schema: 1, summary: example.summary, future: { x: 1 } }))!;
    assert.equal(summaryOnly.held, null);
    assert.equal(summaryOnly.plan, null);
    const odd = readSyncReport({ schema: 1, summary: { mode: 3, counts: { heldFields: "2" } }, held: { fields: 5 } })!;
    assert.equal(odd.summary.mode, "3");
    assert.deepEqual(odd.summary.counts, {});
    assert.deepEqual(odd.held!.fields, []);
    assert.equal(readSyncReport(null), null);
    assert.equal(readSyncReport("not json"), null);
    assert.equal(readSyncReport([1]), null);
});

test("a held issue for a refused write (WRITE_REJECTED) validates and reads", () => {
    const report = {
        ...example,
        held: {
            ...example.held,
            issues: [
                {
                    issueId: "iss-9",
                    nativeNumber: "12",
                    reason: "WRITE_REJECTED",
                    since: "2026-12-11T10:00:00Z",
                    fields: ["state"],
                    status: 412,
                    retry: true
                }
            ]
        }
    };
    assert.deepEqual(validateJsonSchema(report, reportSchema as any), []);
    const read = readSyncReport(report)!;
    assert.deepEqual(read.held!.issues[0].fields, ["state"]);
    assert.equal(read.held!.issues[0].status, 412);
    assert.equal(read.held!.issues[0].retry, true);
    assert.equal(heldReasonDescription("WRITE_REJECTED"), "The IMS refused a write");
});
