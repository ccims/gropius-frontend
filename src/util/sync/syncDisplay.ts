/**
 * Labels, colors and explanations of sync values, shared by the sync components.
 * Terminology follows the website docs (docs/sync/identity.md, policies.md).
 */

import { STATE_HOLD_REASON, type ReportResync, type ReportStateHold } from "./syncReport";

export interface DisplayInfo {
    label: string;
    color: string;
    icon: string;
    description: string;
}

const unknownInfo = (value: string): DisplayInfo => ({
    label: value,
    color: "default",
    icon: "mdi-help-circle-outline",
    description: value
});

const linkStates: Record<string, DisplayInfo> = {
    ACTIVE: {
        label: "Active",
        color: "success",
        icon: "mdi-sync",
        description: "Synced in both directions as the policy allows."
    },
    HELD: {
        label: "Held",
        color: "warning",
        icon: "mdi-pause-circle-outline",
        description:
            "Held back by a circuit breaker or the hold-down of suspected copies: recognised, but not exported."
    },
    DUPLICATE: {
        label: "Duplicate",
        color: "secondary",
        icon: "mdi-content-duplicate",
        description: "A surplus copy of this issue in the project. Kept for recognition, not synced."
    },
    TOMBSTONE: {
        label: "Deleted",
        color: "error",
        icon: "mdi-grave-stone",
        description:
            "The native item or this issue was deleted, or the link was retired because the IMS project was " +
            "re-pointed to another project. Kept so that it is never re-imported or re-created."
    },
    PENDING: {
        label: "Pending",
        color: "info",
        icon: "mdi-progress-clock",
        description: "The sync is creating the native copy."
    }
};

export function linkStateInfo(state: string): DisplayInfo {
    return linkStates[state] ?? unknownInfo(state);
}

/**
 * State of a sync link for display: like [linkStateInfo], but a TOMBSTONE link with `retiredFrom` (the IMSProject was
 * re-pointed to another native project, link meta `retiredFrom` = `<previous project> (<identity>)`) reads "Retired"
 * and names the previous project instead of "Deleted".
 */
export function syncLinkStateInfo(link: { state: string | null; retiredFrom?: string | null }): DisplayInfo {
    if (link.retiredFrom != null && link.retiredFrom.length > 0) {
        return {
            label: "Retired",
            color: "secondary",
            icon: "mdi-archive-arrow-down-outline",
            description:
                `Retired: this copy belongs to ${link.retiredFrom}, the project the IMS project synced before it was ` +
                "re-pointed. It is no longer synced and kept so that it is never re-imported; it becomes active again " +
                "if the issue shows up in the configured project."
        };
    }
    return linkStateInfo(link.state ?? "UNKNOWN");
}

const syncHealths: Record<string, DisplayInfo> = {
    unknown: {
        label: "Not synced yet",
        color: "default",
        icon: "mdi-help-circle-outline",
        description: "The sync service has not reported a cycle for this IMS project yet."
    },
    ok: {
        label: "OK",
        color: "success",
        icon: "mdi-check-circle",
        description: "The last sync cycle succeeded and no cycle failed in the last 24 hours."
    },
    recovered: {
        label: "Recovered",
        color: "warning",
        icon: "mdi-backup-restore",
        description: "The last sync cycle succeeded, but a cycle failed in the last 24 hours (see the last error)."
    },
    failing: {
        label: "Failing",
        color: "error",
        icon: "mdi-alert-circle",
        description: "The last sync cycle failed. Changes are not synced until the error is resolved."
    }
};

export function syncHealthInfo(health: string): DisplayInfo {
    return syncHealths[health] ?? unknownInfo(health);
}

export function isUntrusted(trust: string | null | undefined): boolean {
    return trust === "UNTRUSTED";
}

export const untrustedDescription =
    "Untrusted: this copy was not written by a trusted sync account (it carries a marker of another author, or was " +
    "matched by content only). Its field edits are only reported, its comments are held unless the sync policy " +
    "imports them, and nothing from it is pushed to other projects.";

const severities: Record<string, DisplayInfo> = {
    ERROR: { label: "Error", color: "error", icon: "mdi-alert-circle", description: "Error" },
    WARNING: { label: "Warning", color: "warning", icon: "mdi-alert", description: "Warning" },
    INFO: { label: "Info", color: "info", icon: "mdi-information", description: "Info" }
};

export function severityInfo(severity: string): DisplayInfo {
    return severities[severity] ?? unknownInfo(severity);
}

/** Explanations of the notification codes the sync engine emits (sync-core engine) */
/** A native issue number as its tracker writes it: `#12`, but `SHOP-12` for trackers with keys (Jira) */
export function nativeNumberText(number: string): string {
    return /^\d+$/.test(number) ? `#${number}` : number;
}

const notificationCodes: Record<string, string> = {
    UNTRUSTED_MARKER: "An item carries a sync marker but was not written by a trusted sync account.",
    UNTRUSTED_EDIT: "An untrusted copy was edited. The edit is not imported and not pushed to other projects.",
    UNTRUSTED_COMMENTS_HELD:
        "Comments on an untrusted copy are not imported (sync policy untrustedComments: HOLD, the default).",
    UNTRUSTED_RACE:
        "An older copy of this issue is not trusted, so the trusted copy is kept and the older one is not used.",
    TRUSTED_ACCOUNT_CHANGED:
        "A trusted sync account name now belongs to another user id, so its markers are not trusted anymore.",
    CLAIMED_ORIGIN: "An item claims to be a copy of an issue of this instance, but was not written by this instance.",
    BREAKER_TRIPPED: "The circuit breaker for this issue tripped: too many copies, exporting it here is stopped.",
    PROJECT_BREAKER: "Too many issues were created in one cycle: outgoing sync for the project is paused.",
    HOP_LIMIT: "A copy would exceed the hop limit and was not created.",
    ECHO_AMBIGUOUS: "An unmarked item matched several issues, so it was not linked to any of them.",
    AUTH_FAILED: "The sync could not authenticate against the IMS.",
    WRITE_REJECTED: "The IMS rejected a write of the sync.",
    CONFIG_INVALID: "The configuration of the IMS project is invalid.",
    NATIVE_DELETED:
        "The linked issue (a copy or the original) was deleted in the IMS or is no longer accessible. It is not " +
        "re-created or updated anymore.",
    NATIVE_RESTORED: "A linked issue that was deleted or inaccessible is accessible again and synced as before.",
    LINKED_EXISTING:
        "An existing item that already carried this issue's marker was linked as its copy instead of a new one.",
    ITEM_QUARANTINED: "An item failed to sync several times and is skipped until it changes.",
    TITLE_NOT_FORWARDED: "Not exported: the title was imported from a project that does not forward imported issues.",
    PROJECT_IDENTITY_CHANGED:
        "The repository behind the IMS project changed identity (deleted and re-created, or transferred). Sync of the " +
        "project is stopped until the project field is updated.",
    PROJECT_MOVED:
        "The repository behind the IMS project was renamed or moved. The sync follows a move within the allowed " +
        "projects; a move outside them stops sync of the project until the project field is updated.",
    INCOMING_CURSOR_REJECTED:
        "The stored read position belongs to a different repository than the project field now names. Sync of the " +
        "project is stopped until the project field is updated.",
    ASSIGNEE_UNMAPPED:
        "An assignee has no account on this IMS (no linked IMS user), so the assignment was not written there.",
    ECHO_STANDS_IN:
        "This issue's copy in the project was made by another tool and is only linked by matching content. No copy of " +
        "its own is created there, and Gropius changes of the issue do not reach the project.",
    COPY_RESTRICTED:
        "The issue's copy is confidential (GitLab) or has a security level (Jira), and the settings of the IMS leave " +
        "such issues out. Changes in Gropius are not written there; they are once everybody sees the copy again.",
    EDITS_DIVERGED:
        "The title or body was edited in two places at about the same time. Gropius keeps the later edit, but an " +
        "issue the sync may not edit keeps the other value until someone edits one of them.",
    // cohort sync (sync-rework notes/cohort-sync/wp0-contract.md D20)
    MAPPING_INVALID:
        "The sync mapping of the IMS project is invalid (or the backend lacks cohort support). The project is not " +
        "synced until it is fixed; the Sync page lists the errors.",
    TEMPLATE_UNMAPPED:
        "The issue's template has no policy in the sync mapping, so the issue is held (not synced) until one is added.",
    SCOPE_CANDIDATE:
        "A component of the project is not in the sync scope of the IMS project. Add it on the Sync page to sync its " +
        "issues; it is never added automatically.",
    OUT_OF_SCOPE:
        "The issue left every trackable the IMS project syncs. Its copy is kept but no longer updated, and is synced " +
        "again if the issue comes back.",
    PROJECTION_CONFLICT:
        "Labels, native fields or the sync section of the native issue disagree about a value (e.g. two workflow " +
        "labels). The field is held, neither imported nor written, until they agree again or the conflict is " +
        "resolved on the Sync page.",
    PROJECTION_INVALID:
        "A label or native field of the issue does not stand for a known value. The field is held until it is fixed.",
    SECTION_INVALID:
        "The sync section in the native issue's description is broken (invalid YAML, duplicated or cut off). The " +
        "values it carries are held and the section is not rewritten until it is fixed.",
    PROJECTION_LABEL_CHANGED:
        "A label the sync manages was renamed or deleted in the IMS. The affected values are held until the label is " +
        'repaired ("Repair label" on the Sync page).',
    LABEL_RESERVED:
        "A Gropius label uses a prefix the sync mapping reserves for its own labels, so it is not exported.",
    RELATION_LINK_SHARED:
        "A native link that stands for several relations was removed; it was restored. Remove single relations in " +
        "Gropius or in the sync section instead.",
    STATE_TRANSITION_REFUSED:
        "The state of the issue could not be set in the IMS (e.g. its workflow offers no such step). The state waits, " +
        "and so do other changes if the IMS allows no edits in this status. Take over the tracker's state or try " +
        "again on the Sync page.",
    CREATE_UNRESOLVED:
        "The answer to a create was lost, and the sync cannot tell whether the issue exists in the IMS. " +
        "It is not created again, to avoid a duplicate. Check the IMS; if it is missing there, use " +
        '"Retry create" on the Sync page.',
    ATTACHMENT_NOT_EXPORTED:
        "The IMS did not take an image of this issue, so the copy has a link to the image in Gropius instead. " +
        "Usually the sync account may not upload files there, or the image is too large or of a type the IMS does not " +
        "allow. Correct that in the IMS, or replace the image in Gropius. The same image is not sent again by itself: " +
        'use "Retry images" on the Sync page, under Actions.'
};

/**
 * The issues with images the IMS did not take, from the open notifications of the IMS project. The sync closes them when
 * it tries again, and opens a new one if that fails
 */
export function imagesNotUploaded<T extends { code: string; issueId: string | null; acknowledgedAt: string | null }>(
    notifications: T[]
): (T & { issueId: string })[] {
    const issues = new Map<string, T & { issueId: string }>();
    for (const notification of notifications) {
        const { code, issueId, acknowledgedAt } = notification;
        if (code == "ATTACHMENT_NOT_EXPORTED" && issueId != null && acknowledgedAt == null && !issues.has(issueId)) {
            issues.set(issueId, { ...notification, issueId });
        }
    }
    return [...issues.values()];
}

export function notificationCodeDescription(code: string): string | undefined {
    return notificationCodes[code];
}

const severityRank: Record<string, number> = { ERROR: 0, WARNING: 1, INFO: 2 };

export function compareSeverity(a: string, b: string): number {
    return (severityRank[a] ?? 3) - (severityRank[b] ?? 3);
}

/** Explains the hop count of an imported item (0 = original) */
export function hopsDescription(hops: number): string {
    if (hops <= 0) {
        return "Original (0 hops): created by a person in the source IMS";
    } else if (hops == 1) {
        return "Copy (1 hop): the source item was itself written by a sync";
    } else {
        return `Copy (${hops} hops): the source item was written by a chain of syncs`;
    }
}

// ------------------------------------------------------------------ cohort sync: report and actions

const modes: Record<string, DisplayInfo> = {
    LIVE: { label: "Live", color: "success", icon: "mdi-sync", description: "The sync reads and writes normally." },
    DRY_RUN: {
        label: "Dry run",
        color: "info",
        icon: "mdi-eye-outline",
        description:
            "The sync reads both sides and computes what it would write (see Preview), but writes nothing except " +
            "its report."
    },
    PAUSED: {
        label: "Paused",
        color: "warning",
        icon: "mdi-pause-circle-outline",
        description: "The sync does not sync this IMS project. Requested actions wait."
    }
};

/** The mode the report was written in */
export function syncModeInfo(mode: string): DisplayInfo {
    return modes[mode] ?? unknownInfo(mode);
}

/** Readable name of a projection field key (sync-core ProjectionFields): `field:<name>` -> `field <name>` */
export function projectionFieldLabel(key: string): string {
    if (key.startsWith("field:")) {
        return `field "${key.slice("field:".length)}"`;
    }
    const names: Record<string, string> = {
        template: "template",
        type: "type",
        state: "state",
        priority: "priority",
        trackables: "components",
        assignments: "assignments",
        relations: "relations"
    };
    return names[key] ?? key;
}

const heldReasons: Record<string, string> = {
    // fields
    CONFLICT: "Carriers disagree (e.g. two workflow labels, or a label and the section)",
    INVALID: "A carrier holds no known value",
    SECTION_INVALID: "The sync section is broken",
    LABEL_CHANGED: "A managed label was renamed or deleted",
    CONFIG_CHANGED: "The mapping of this field changed; the Gropius value is written again",
    UNTRUSTED: "Untrusted copy: changes are only reported",
    TRANSITION_REFUSED: "The state could not be set in the IMS",
    // issues
    TEMPLATE_UNMAPPED: "The template has no policy in the mapping",
    DETACHED: "Detached by an operator",
    OUT_OF_SCOPE: "Not on a trackable the IMS project syncs",
    UNPUBLISHED: "Unpublished from this IMS project",
    QUARANTINED: "Failed several times; skipped until it changes",
    BREAKER: "Held by a circuit breaker",
    WRITE_REJECTED: "The IMS refused a write",
    // copies
    DUPLICATE: "A surplus copy of an issue that is already synced",
    CLAIMED_ORIGIN: "Claims to be a copy of an issue of this instance, but was not written by it",
    // labels
    RENAMED: "Renamed in the IMS",
    DELETED: "Deleted in the IMS"
};

/** Explanation of a reason in `report.held` (field holds, held issues, copies, changed labels) */
export function heldReasonDescription(reason: string): string {
    return heldReasons[reason] ?? reason;
}

/** What a held state means and what ends the hold */
export interface StateHoldText {
    /** Why the state is not set */
    cause: string;
    /** When the sync tries again, or what to do so that it can */
    retry: string;
    /** False if trying again cannot help before the mapping is changed */
    canRetry: boolean;
}

/** Explanation of a state hold (`report.held.fields[].stateHold`), [stateName] = name of the Gropius state if known */
export function stateHoldText(hold: ReportStateHold, stateName?: string): StateHoldText {
    // open / closed only (the state is not mapped to statuses), and the tracker has several statuses for it
    const ambiguous = hold.cause == "UNMAPPED" && hold.wanted != null;
    const causes: Record<string, string> = {
        REFUSED: "The tracker offers no step to this status",
        MISSING_FIELDS: "The tracker asks for values the mapping does not give",
        UNMAPPED: ambiguous
            ? `The tracker has several statuses for "${hold.wanted}", and the sync does not choose one`
            : `The mapping has no status for the state${stateName == undefined ? "" : ` "${stateName}"`}`,
        LOOP: "The state was set several times and changed back each time",
        MOVED_ON: "The tracker changed the state right after it was set, and this project only exports"
    };
    const unmapped = hold.cause == "UNMAPPED";
    let retry = "Tried again when the issue changes";
    if (hold.retry) {
        retry = "Tried again when the issue changes, and less and less often without a change";
    } else if (ambiguous) {
        retry =
            'Map the states to statuses on the Mapping tab (state carrier "Native status"), or set the status in the ' +
            "tracker";
    } else if (unmapped) {
        retry = "Written once the mapping has a status for it";
    } else if (hold.cause == "LOOP" || hold.cause == "MOVED_ON") {
        retry = "Tried again when the state changes in Gropius, the state mapping changes, or you choose to try again";
    }
    return { cause: causes[hold.cause] ?? heldReasonDescription(STATE_HOLD_REASON), retry, canRetry: !unmapped };
}

/**
 * The statuses the tracker offers for a held issue, as a sentence; undefined if they do not matter for the hold.
 * `reachable` has every status the issue can go to; for a state without a mapping, [closedValues] (native statuses that
 * count as closed, from the capabilities) picks those that stand for the wanted open / closed.
 */
export function stateHoldStatuses(hold: ReportStateHold, closedValues?: unknown[] | null): string | undefined {
    const reachable = hold.reachable.join(", ");
    if (hold.cause == "UNMAPPED" && hold.wanted != null && reachable) {
        const closed = hold.wanted == "closed";
        const possible =
            closedValues == undefined ? [] : hold.reachable.filter((s) => closedValues.includes(s) == closed);
        return possible.length > 0 ? `Possible statuses: ${possible.join(", ")}` : `Reachable from here: ${reachable}`;
    }
    if (hold.cause == "REFUSED") {
        return reachable ? `Reachable from here: ${reachable}` : "The tracker offers no other status from here";
    }
    return undefined;
}

const planOps: Record<string, string> = {
    IMPORT: "Import into Gropius",
    EXPORT: "Create in the IMS",
    UPDATE_NATIVE: "Update in the IMS",
    UPDATE_GROPIUS: "Update in Gropius",
    COMMENT: "Comment",
    CREATE_LABEL: "Create label",
    CREATE_LINK: "Create link",
    DELETE_LINK: "Delete link"
};

/** Readable name of an operation of the dry-run plan (`report.plan.items[].op`) */
export function planOpLabel(op: string): string {
    return planOps[op] ?? op;
}

const planCounts: Record<string, string> = {
    import: "imports",
    export: "exports",
    update: "updates",
    comment: "comments",
    createLabel: "labels to create",
    createLink: "links to create",
    deleteLink: "links to delete",
    gropiusWrite: "Gropius writes"
};

export function planCountLabel(key: string): string {
    return planCounts[key] ?? key;
}

/** Operator action kinds (sync-core SyncActionKinds, wp0-contract D14) */
const actionKinds: Record<string, { label: string; description: string }> = {
    DETACH: { label: "Detach", description: "Stop syncing this issue permanently (the link is held)." },
    ADOPT_AS_NEW: {
        label: "Adopt as new issue",
        description: "Import this native copy as an issue of its own instead of treating it as a copy."
    },
    RETRY_CREATE: {
        label: "Retry create",
        description: "Create the native copy again; the sync could not tell whether the earlier attempt succeeded."
    },
    REPAIR_LABEL: {
        label: "Repair label",
        description: "Recreate or rename the managed label in the IMS so that it matches the mapping again."
    },
    RESOLVE: {
        label: "Resolve",
        description:
            "Release a held field by taking the Gropius value or the native value. For a held state: try it again, " +
            "or take over the tracker's state."
    },
    SET_PRIMARY: {
        label: "Set primary assignment",
        description: "Choose which assignment becomes the native assignee (or automatic / none)."
    },
    RESYNC: {
        label: "Full compare",
        description:
            "Compare every field of this issue on the next cycle, and send images again that the IMS did not take."
    },
    REFRESH: {
        label: "Refresh report",
        description: "Run discovery and write the report now (also in dry run)."
    }
};

/** RESYNC without an issue */
const compareAll = {
    label: "Compare all issues",
    description:
        "Compare every synced issue again, e.g. after a change of the mapping, without waiting for a change of each " +
        "one. In a two-way sync, a field with different values on both sides is held, not overwritten."
};

export function actionKindInfo(kind: string, issueId?: string | null): { label: string; description: string } {
    return kind == "RESYNC" && issueId == undefined
        ? compareAll
        : (actionKinds[kind] ?? { label: kind, description: kind });
}

/** Progress of the resync of a whole project, e.g. "120 of 340 issues compared, waits for the request limit" */
export function resyncProgress(resync: ReportResync): string {
    const waiting =
        resync.waiting == "RATE_LIMIT"
            ? ", waits for the request limit of the IMS"
            : resync.waiting == "WRITE_BUDGET"
              ? ", goes on when there are writes left in a cycle"
              : "";
    return resync.total == null
        ? `starts with the next cycle${waiting}`
        : `${resync.done} of ${resync.total} issues compared${waiting}`;
}

const actionStates: Record<string, DisplayInfo> = {
    PENDING: {
        label: "Pending",
        color: "info",
        icon: "mdi-progress-clock",
        description: "Waits for the next cycle of the sync (in dry run only Refresh runs; the others wait for live)."
    },
    DONE: { label: "Done", color: "success", icon: "mdi-check-circle", description: "Executed by the sync." },
    FAILED: {
        label: "Failed",
        color: "error",
        icon: "mdi-alert-circle",
        description: "The sync could not execute it."
    },
    CANCELLED: {
        label: "Cancelled",
        color: "default",
        icon: "mdi-cancel",
        description: "Cancelled before the sync executed it."
    }
};

export function actionStateInfo(state: string): DisplayInfo {
    return actionStates[state] ?? unknownInfo(state);
}
