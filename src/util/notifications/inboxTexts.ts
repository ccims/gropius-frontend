/** What an entry of the inbox says and where it leads to */
import type { NotificationKind, NotificationReason } from "@/gql/graphql";
import type { RouteLocationRaw } from "vue-router";
import type { InboxEntry } from "./inboxApi";

export const reasonTexts: Record<NotificationReason, string> = {
    MENTIONED: "You were mentioned",
    ASSIGNED: "You are assigned",
    AUTHOR: "You created the issue",
    PARTICIPATING: "You participate",
    REQUESTED: "You requested it",
    RESPONSIBLE: "You are responsible",
    WATCHING: "You watch it"
};

export const kindTexts: Record<NotificationKind, string> = {
    NEW_ISSUE: "New issue",
    COMMENT: "Comment",
    STATE_CHANGE: "Change of the state",
    ASSIGNMENT: "Assignment",
    MENTION: "Mention",
    SYNC_PROBLEM: "Sync problem"
};

/** The backend counts up to 100, which stands for 100 or more */
export function unreadCountText(count: number): string {
    return count > 99 ? "99+" : `${count}`;
}

export function unreadText(count: number): string {
    return `${unreadCountText(count)} unread notification${count == 1 ? "" : "s"}`;
}

interface SyncText {
    /** For the entry of one issue it stands below its title */
    text: string;
    hint: string;
    /** The page of the IMS project where it can be solved, the status if there is none */
    page?: "mapping" | "actions";
}

const syncTexts: Record<string, SyncText> = {
    AUTH_FAILED: {
        text: "The sync cannot log in to the IMS",
        hint: "Nothing is synced. Check the sync user and its linked account."
    },
    SYNC_FAILING: {
        text: "The sync has been failing for some time",
        hint: "The status shows the last error."
    },
    SYNC_STALE: {
        text: "The sync does not run",
        hint: "There was no cycle for some time. An administrator has to check the sync service."
    },
    CONFIG_INVALID: {
        text: "The configuration of the sync is invalid",
        hint: "Nothing is synced until it is fixed."
    },
    MAPPING_INVALID: {
        text: "The sync mapping is invalid",
        hint: "Nothing is synced until it is fixed.",
        page: "mapping"
    },
    PROJECT_MOVED: {
        text: "The project was renamed or moved in the IMS",
        hint: "Change the project in the IMS project to its new place."
    },
    PROJECT_IDENTITY_CHANGED: {
        text: "There is another project in the IMS now",
        hint: "Nothing is synced until the project in the IMS project is changed."
    },
    INCOMING_CURSOR_REJECTED: {
        text: "The sync cannot continue where it stopped",
        hint: "Changes in the IMS are not imported. Check the project in the IMS project."
    },
    TRUSTED_ACCOUNT_CHANGED: {
        text: "The name of a trusted account belongs to another account now",
        hint: "It is no longer trusted. Use the id of the account in the sync policy."
    },
    PROJECTION_LABEL_CHANGED: {
        text: "A label of the sync was renamed or deleted in the IMS",
        hint: "Its field is not synced until the label is repaired.",
        page: "actions"
    },
    PROJECTION_CONFLICT: {
        text: "Values in the IMS contradict each other",
        hint: "The fields are not synced until the values agree or you resolve the conflict.",
        page: "actions"
    },
    PROJECTION_INVALID: {
        text: "A value in the IMS is unknown",
        hint: "The fields are not synced until the value is corrected or added to the mapping.",
        page: "actions"
    },
    SECTION_INVALID: {
        text: "The sync section in the description is broken",
        hint: "Its values are not synced until it is repaired.",
        page: "actions"
    },
    TEMPLATE_UNMAPPED: {
        text: "The sync mapping does not cover the template",
        hint: "State, type, priority and fields are not synced until the mapping has a policy for it.",
        page: "mapping"
    },
    CREATE_UNRESOLVED: {
        text: "It is not known whether the issue was created in the IMS",
        hint: "Look for it there, and try again if it is missing.",
        page: "actions"
    },
    STATE_TRANSITION_REFUSED: {
        text: "The IMS does not allow the new state",
        hint: "Change the state in the IMS or in Gropius.",
        page: "actions"
    },
    WRITE_REJECTED: {
        text: "The IMS refused a change",
        hint: "The change is only in Gropius.",
        page: "actions"
    },
    EDITS_DIVERGED: {
        text: "Gropius and the IMS have different texts",
        hint: "The title or the text was edited in both. Edit one of them so that they match."
    },
    NATIVE_DELETED: {
        text: "The issue was deleted in the IMS",
        hint: "It is still in Gropius, but no longer synced."
    },
    SYNC_ACTION_FAILED: {
        text: "A sync action you requested has failed",
        hint: "Its result says why.",
        page: "actions"
    }
};

function syncTextOf(entry: InboxEntry): SyncText {
    return syncTexts[entry.syncCode ?? ""] ?? { text: "The sync has a problem", hint: entry.syncCode ?? "" };
}

/** The owner of an account the sync uses is told about it without the name of the project if they cannot read that */
export function isOwnAccountProblem(entry: InboxEntry): boolean {
    return entry.syncCode == "AUTH_FAILED" && entry.issue == undefined && entry.imsProjects.length == 0;
}

/** The page of the login service where linked accounts are renewed */
export const accountPage = "/auth/flow/account";

export interface EntryText {
    title: string;
    /** What happened. After the name of the actor if there is one. */
    text?: string;
    /** What to do */
    hint?: string;
}

function issueEventText(entry: InboxEntry): string {
    const known = entry.actor != undefined;
    switch (entry.kind) {
        case "NEW_ISSUE":
            return known ? "added the issue" : "New issue";
        case "COMMENT":
            return known ? "commented" : "New comment";
        case "STATE_CHANGE":
            return known ? "changed the state" : "The state changed";
        case "ASSIGNMENT":
            return known ? "assigned you" : "You were assigned";
        case "MENTION":
            return known ? "mentioned you" : "You were mentioned";
        case "SYNC_PROBLEM":
            return syncTextOf(entry).text;
    }
}

export function entryText(entry: InboxEntry): EntryText {
    const isOpenProblem = entry.kind == "SYNC_PROBLEM" && entry.resolvedAt == undefined;
    const hint = isOpenProblem ? syncTextOf(entry).hint : undefined;
    if (entry.issue != undefined) {
        return { title: entry.issue.title, text: issueEventText(entry), hint };
    }
    if (isOwnAccountProblem(entry)) {
        return {
            title: "The sync can no longer log in with one of your accounts",
            hint: isOpenProblem ? "Link the account again on your account page and allow the sync there." : undefined
        };
    }
    const count = entry.openProblems ?? 0;
    const names = entry.imsProjects.map(({ name }) => name).join(", ");
    return {
        title: syncTextOf(entry).text,
        text: [names, count > 1 ? `${count} issues` : ""].filter((part) => part != "").join(" · ") || undefined,
        hint
    };
}

/** Undefined if there is nothing the user can open */
export function entryRoute(entry: InboxEntry): RouteLocationRaw | undefined {
    const { issue } = entry;
    if (issue != undefined) {
        const trackable = issue.trackable;
        if (trackable == undefined) {
            return undefined;
        }
        return {
            name: trackable.kind == "COMPONENT" ? "component-issue" : "project-issue",
            params: { trackable: trackable.id, issue: issue.id },
            query: entry.commentId ? { item: entry.commentId } : {}
        };
    }
    // the first one is enough: they are of one IMS and have the same problem
    const project = entry.imsProjects.at(0);
    const parent = project?.parent;
    switch (parent?.kind) {
        case "IMS": {
            const page = syncTextOf(entry).page;
            return {
                name: page == undefined ? "ims-project-sync" : `ims-project-sync-${page}`,
                params: { ims: parent.id, project: project!.id }
            };
        }
        // the user cannot read the IMS
        case "COMPONENT":
            return { name: "component-details-sync", params: { trackable: parent.id } };
        case "PROJECT":
            return { name: "project-details-sync", params: { trackable: parent.id } };
        default:
            return undefined;
    }
}
