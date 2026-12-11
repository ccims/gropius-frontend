/**
 * Labels, colors and explanations of sync values, shared by the sync components.
 * Terminology follows the website docs (docs/sync/identity.md, policies.md).
 */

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
    EDITS_DIVERGED:
        "The title or body was edited in two places at about the same time. Gropius keeps the later edit, but an " +
        "issue the sync may not edit keeps the other value until someone edits one of them."
};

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
