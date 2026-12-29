/**
 * The report reader against the example of the report schema (schema/sync-report.schema.json, copy of sync-rework
 * notes/cohort-sync/report-schema.json).
 */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { validateJsonSchema } from "../jsonSchema";
import reportSchema from "../schema/sync-report.schema.json";
import {
    actionKindInfo,
    heldReasonDescription,
    nativeNumberText,
    imagesNotUploaded,
    notificationCodeDescription,
    resyncProgress,
    stateHoldStatuses,
    stateHoldText
} from "../syncDisplay";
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

test("the progress of a resync of the whole project", () => {
    const read = (resync: unknown) => {
        const raw = { ...example, summary: { ...example.summary, resync } };
        return { errors: validateJsonSchema(raw, reportSchema as any), resync: readSyncReport(raw)!.summary.resync };
    };
    assert.equal(readSyncReport(example)!.summary.resync, null);
    const since = "2026-12-28T06:00:00Z";
    const running = read({ done: 120, total: 340, since });
    assert.deepEqual(running, { errors: [], resync: { done: 120, total: 340, since, waiting: null } });
    assert.equal(resyncProgress(running.resync!), "120 of 340 issues compared");
    const waiting = read({ done: 120, total: 340, since, waiting: "RATE_LIMIT" });
    assert.deepEqual(waiting.errors, []);
    assert.match(resyncProgress(waiting.resync!), /^120 of 340 issues compared, waits for the request limit/);
    assert.match(resyncProgress({ ...waiting.resync!, waiting: "WRITE_BUDGET" }), /writes left/);
    // a reason of a newer engine
    assert.equal(resyncProgress({ ...waiting.resync!, waiting: "OTHER" }), "120 of 340 issues compared");
    const counting = read({ done: 0, total: null, since });
    assert.deepEqual(counting.errors, []);
    assert.equal(resyncProgress(counting.resync!), "starts with the next cycle");
    assert.equal(read("soon").resync, null);
});

test("a full compare without an issue is about the whole project", () => {
    assert.equal(actionKindInfo("RESYNC", null).label, "Compare all issues");
    assert.equal(actionKindInfo("RESYNC", "iss-1").label, "Full compare");
    assert.equal(actionKindInfo("REFRESH", null).label, "Refresh report");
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

/** As the engine writes it (sync-core Report.kt, StateHolds.kt) */
const stateHold = {
    issueId: "iss-9",
    nativeId: "10042",
    nativeNumber: "SHOP-12",
    field: "state",
    reason: "TRANSITION_REFUSED",
    since: "2026-12-22T10:00:00Z",
    cause: "REFUSED",
    current: "To Do",
    wanted: "Done",
    state: "st-done",
    reachable: ["In Progress"],
    missingFields: [],
    retry: true
};

test("a held state (TRANSITION_REFUSED) validates and reads", () => {
    const unmapped = { ...stateHold, cause: "UNMAPPED", wanted: null, reachable: [], retry: false, waiting: ["title"] };
    const report = { ...example, held: { ...example.held, fields: [...example.held.fields, stateHold, unmapped] } };
    assert.deepEqual(validateJsonSchema(report, reportSchema as any), []);
    const fields = readSyncReport(report)!.held!.fields;
    assert.equal(fields[0].stateHold, null);
    assert.deepEqual(fields[1].stateHold, {
        cause: "REFUSED",
        current: "To Do",
        wanted: "Done",
        state: "st-done",
        reachable: ["In Progress"],
        missingFields: [],
        retry: true,
        waiting: []
    });
    assert.deepEqual(fields[2].stateHold!.waiting, ["title"]);
    assert.equal(fields[2].stateHold!.wanted, null);
    assert.ok(notificationCodeDescription("STATE_TRANSITION_REFUSED"));
});

test("a held state with missing or unknown details still reads", () => {
    const report = {
        schema: 1,
        held: { fields: [{ field: "state", reason: "TRANSITION_REFUSED", reachable: [1, "A"] }] }
    };
    const hold = readSyncReport(report)!.held!.fields[0].stateHold!;
    assert.deepEqual(hold.reachable, ["A"]);
    assert.equal(hold.retry, false);
    assert.equal(stateHoldText({ ...hold, cause: "NEW_CAUSE" }).cause, heldReasonDescription("TRANSITION_REFUSED"));
});

test("the text of a held state says when it is tried again", () => {
    const hold = readSyncReport({ schema: 1, held: { fields: [stateHold] } })!.held!.fields[0].stateHold!;
    assert.equal(stateHoldText(hold).canRetry, true);
    assert.match(stateHoldText(hold).retry, /without a change/);
    const unmapped = stateHoldText({ ...hold, cause: "UNMAPPED", wanted: null, retry: false }, "Blocked");
    assert.equal(unmapped.canRetry, false);
    assert.match(unmapped.cause, /"Blocked"/);
    assert.match(stateHoldText({ ...hold, cause: "LOOP", retry: false }).retry, /changes in Gropius/);
});

test("native numbers: # only before plain numbers", () => {
    assert.equal(nativeNumberText("12"), "#12");
    assert.equal(nativeNumberText("SHOP-12"), "SHOP-12");
});

test("a held open / closed without a state mapping names the possible statuses and what to do", () => {
    const entry = { ...stateHold, cause: "UNMAPPED", current: "open", wanted: "closed", state: null, retry: false };
    const reachable = ["Closed", "In Progress", "Resolved"];
    const report = { ...example, held: { ...example.held, fields: [{ ...entry, reachable }] } };
    assert.deepEqual(validateJsonSchema(report, reportSchema as any), []);
    const hold = readSyncReport(report)!.held!.fields[0].stateHold!;
    const text = stateHoldText(hold);
    assert.match(text.cause, /several statuses for "closed"/);
    assert.match(text.retry, /Map the states to statuses.*or set the status in the tracker/);
    assert.equal(text.canRetry, false);
    const closed = ["Closed", "Resolved", "Done"];
    assert.equal(stateHoldStatuses(hold, closed), "Possible statuses: Closed, Resolved");
    assert.equal(stateHoldStatuses({ ...hold, wanted: "open" }, closed), "Possible statuses: In Progress");
    // which ones count as closed is not known: all, but not as the possible ones
    assert.equal(stateHoldStatuses(hold, null), "Reachable from here: Closed, In Progress, Resolved");
    // a mapping without a status for the state: the tracker was not asked
    assert.equal(stateHoldStatuses({ ...hold, wanted: null, reachable: [] }, closed), undefined);
});

test("issues with images the IMS did not take", () => {
    assert.match(notificationCodeDescription("ATTACHMENT_NOT_EXPORTED")!, /"Retry images" on the Sync page/);
    const notification = (id: string, issueId: string | null, code = "ATTACHMENT_NOT_EXPORTED", at?: string) => ({
        id,
        code,
        issueId,
        acknowledgedAt: at ?? null
    });
    const found = imagesNotUploaded([
        notification("1", "a"),
        notification("2", "b", "HOP_LIMIT"),
        notification("3", "a"),
        notification("4", null),
        notification("5", "c", undefined, "2026-12-24T00:00:00Z"),
        notification("6", "d")
    ]);
    assert.deepEqual(
        found.map(({ id, issueId }) => [id, issueId]),
        [
            ["1", "a"],
            ["6", "d"]
        ]
    );
});
