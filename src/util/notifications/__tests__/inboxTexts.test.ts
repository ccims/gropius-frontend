import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { InboxPlaceInfoFragment } from "@/gql/graphql";
import type { InboxEntry } from "../inboxApi";
import { entryRoute, entryText, isOwnAccountProblem, unreadCountText, unreadText } from "../inboxTexts";

const syncCodes = [
    "AUTH_FAILED",
    "SYNC_FAILING",
    "SYNC_STALE",
    "SYNC_ACTION_FAILED",
    "CONFIG_INVALID",
    "MAPPING_INVALID",
    "PROJECT_MOVED",
    "PROJECT_IDENTITY_CHANGED",
    "INCOMING_CURSOR_REJECTED",
    "TRUSTED_ACCOUNT_CHANGED",
    "PROJECTION_LABEL_CHANGED",
    "PROJECTION_CONFLICT",
    "PROJECTION_INVALID",
    "SECTION_INVALID",
    "TEMPLATE_UNMAPPED",
    "CREATE_UNRESOLVED",
    "STATE_TRANSITION_REFUSED",
    "WRITE_REJECTED",
    "EDITS_DIVERGED",
    "NATIVE_DELETED"
];

const ada = { id: "u", displayName: "Ada" } as unknown as InboxEntry["actor"];
const place = (id: string, kind: InboxPlaceInfoFragment["kind"], name: string) =>
    ({ __typename: "NotificationPlace", id, kind, name }) as const;
const issue: NonNullable<InboxEntry["issue"]> = {
    __typename: "NotificationIssue",
    id: "i",
    title: "Login fails",
    isOpen: true,
    stateName: "Open",
    iconPath: "",
    trackable: place("c", "COMPONENT", "Shop")
};
const imsProject = {
    ...place("p", "IMS_PROJECT", "shop on GitHub"),
    parent: place("g", "IMS", "GitHub")
};

function entry(values: Partial<InboxEntry>): InboxEntry {
    return {
        __typename: "UserNotification",
        id: "n",
        kind: "COMMENT",
        reason: "WATCHING",
        state: "UNREAD",
        count: 1,
        updatedAt: "2026-12-28T10:00:00Z",
        actor: null,
        issue: null,
        commentId: null,
        syncCode: null,
        imsProjects: [],
        openProblems: null,
        resolvedAt: null,
        ...values
    };
}

function syncEntry(syncCode: string, values: Partial<InboxEntry> = {}): InboxEntry {
    return entry({ kind: "SYNC_PROBLEM", reason: "RESPONSIBLE", syncCode, imsProjects: [imsProject], ...values });
}

test("every sync code has its own text and says what to do", () => {
    const titles = syncCodes.map((code) => {
        const { title, hint } = entryText(syncEntry(code));
        assert.ok(hint, code);
        assert.ok(!title.includes("_") && title != "The sync has a problem", code);
        return title;
    });
    assert.equal(new Set(titles).size, syncCodes.length);
});

test("a code of a newer backend is shown as it is", () => {
    assert.deepEqual(entryText(syncEntry("NEW_CODE")), {
        title: "The sync has a problem",
        text: "shop on GitHub",
        hint: "NEW_CODE"
    });
});

test("a sync problem names the project and the number of issues, and what to do until it is solved", () => {
    const problem = syncEntry("WRITE_REJECTED", { openProblems: 12 });
    assert.equal(entryText(problem).text, "shop on GitHub · 12 issues");
    assert.equal(entryText({ ...problem, resolvedAt: "2026-12-28T11:00:00Z" }).hint, undefined);
});

test("the owner of an account learns what to do without the name of the project", () => {
    const own = syncEntry("AUTH_FAILED", { imsProjects: [] });
    assert.ok(isOwnAccountProblem(own));
    const { title, text, hint } = entryText(own);
    assert.equal(title, "The sync can no longer log in with one of your accounts");
    assert.equal(text, undefined);
    assert.match(hint!, /account page/);
    assert.equal(entryRoute(own), undefined);

    assert.ok(!isOwnAccountProblem(syncEntry("AUTH_FAILED")));
    assert.ok(!isOwnAccountProblem(syncEntry("SYNC_STALE", { imsProjects: [] })));
});

test("the text of an issue follows the name of who did it, if that is known", () => {
    assert.deepEqual(entryText(entry({ issue, actor: ada })), {
        title: "Login fails",
        text: "commented",
        hint: undefined
    });
    assert.equal(entryText(entry({ issue, kind: "STATE_CHANGE" })).text, "The state changed");
    assert.equal(entryText(syncEntry("NATIVE_DELETED", { issue })).text, "The issue was deleted in the IMS");
});

test("an issue opens at the first unread comment", () => {
    assert.deepEqual(entryRoute(entry({ issue, commentId: "k" })), {
        name: "component-issue",
        params: { trackable: "c", issue: "i" },
        query: { item: "k" }
    });
    const inProject = { ...issue, trackable: place("o", "PROJECT", "Web") };
    assert.deepEqual(entryRoute(entry({ issue: inProject })), {
        name: "project-issue",
        params: { trackable: "o", issue: "i" },
        query: {}
    });
});

test("a sync problem opens where it can be solved", () => {
    const params = { ims: "g", project: "p" };
    assert.deepEqual(entryRoute(syncEntry("SYNC_STALE")), { name: "ims-project-sync", params });
    assert.deepEqual(entryRoute(syncEntry("MAPPING_INVALID")), { name: "ims-project-sync-mapping", params });
    assert.deepEqual(entryRoute(syncEntry("SYNC_ACTION_FAILED")), { name: "ims-project-sync-actions", params });
});

test("without access to the IMS the sync of the component or project opens", () => {
    const below = (kind: "COMPONENT" | "PROJECT") =>
        syncEntry("SYNC_STALE", { imsProjects: [{ ...imsProject, parent: place("t", kind, "T") }] });
    assert.deepEqual(entryRoute(below("COMPONENT")), { name: "component-details-sync", params: { trackable: "t" } });
    assert.deepEqual(entryRoute(below("PROJECT")), { name: "project-details-sync", params: { trackable: "t" } });
    assert.equal(entryRoute(syncEntry("SYNC_STALE", { imsProjects: [{ ...imsProject, parent: null }] })), undefined);
});

test("100 unread ones stand for 100 or more", () => {
    assert.equal(unreadCountText(99), "99");
    assert.equal(unreadCountText(100), "99+");
    assert.equal(unreadText(100), "99+ unread notifications");
    assert.equal(unreadText(1), "1 unread notification");
});
