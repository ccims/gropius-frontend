/**
 * Adapter for the sync read surface of api-public: sync links of an Issue, sync notifications and the sync status
 * of an IMSProject (sync-rework notes/api-sync.md §10.1).
 *
 * The components only use the view types and functions of this file, never the generated types of the read
 * surface, so a change of the backend names stays local to this file and `src/graphql/sync.graphql`.
 * The backend validates the documents at runtime, which lets the UI degrade on a backend without the read surface
 * (older api-public):
 * - sync links fall back to `Issue.imsIssues` (IMS project, url and number; no state, trust or ownership),
 * - notifications fall back to the templated field `last-notification` (only the newest one, not dismissable),
 * - the status is reported as unavailable; a backend without `lastSuccessAt` / `consecutiveFailures` / `failing`
 *   (before 2026-12) gets the base status, where a non-null `lastError` means "the last cycle failed".
 */
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type {
    ImsProjectSyncStatusBaseInfoFragment,
    ImsProjectSyncStatusInfoFragment,
    IssueSyncLinkInfoFragment,
    SyncNotificationInfoFragment
} from "@/gql/graphql";

/** Templated field the sync mirrors the newest notification into (IMSProject and IMSIssue) */
export const LAST_NOTIFICATION_FIELD = "last-notification";

export interface SyncProjectRef {
    id: string;
    name: string;
    ims?: { id: string; name: string } | null;
}

export interface SyncLinkView {
    id: string;
    /** ISSUE for the issue itself, COMMENT for one of its comments */
    kind: string;
    nodeId: string | null;
    imsProject: SyncProjectRef | null;
    nativeId: string | null;
    nativeNumber: string | null;
    nativeUrl: string | null;
    origin: string | null;
    /** ACTIVE, HELD, DUPLICATE, TOMBSTONE, PENDING, null if unknown (fallback) */
    state: string | null;
    /** TRUSTED, UNTRUSTED, null if unknown (fallback) */
    trust: string | null;
    /** True if this instance created the native item, null if unknown (fallback) */
    owned: boolean | null;
    decision: string | null;
    hops: number | null;
    lastSyncedAt: string | null;
}

export interface SyncNotificationView {
    id: string;
    /** INFO, WARNING, ERROR */
    severity: string;
    code: string;
    message: string;
    createdAt: string | null;
    imsProjectId: string | null;
    issueId: string | null;
    acknowledgedAt: string | null;
    /**
     * True if the notification was closed by the sync service because its condition is gone (`acknowledgedAt` set,
     * but no `acknowledgedById`, see `syncResolveNotifications`), false if a user dismissed it or it is open
     */
    resolvedBySync: boolean;
    /** False for the `last-notification` fallback, which has no identity */
    canAcknowledge: boolean;
}

/**
 * Health of the sync of an IMSProject:
 * - `unknown`: no cycle reported yet,
 * - `ok`: the last cycle succeeded and no cycle failed within [RECOVERED_WINDOW_MS],
 * - `recovered`: the last cycle succeeded, but a cycle failed within [RECOVERED_WINDOW_MS] (`lastError` /
 *   `lastErrorAt`); older errors stay visible as last error, but the health is `ok` again,
 * - `failing`: the last cycle failed.
 */
export type SyncHealth = "unknown" | "ok" | "recovered" | "failing";

export interface SyncStatusView {
    lastCycleAt: string | null;
    /** Last error, kept after recovery (see `health`) */
    lastError: string | null;
    lastErrorAt: string | null;
    /** Last successful cycle, null if unknown (older backend) or none so far */
    lastSuccessAt: string | null;
    /** Failed cycles since the last success, null if unknown (older backend) */
    consecutiveFailures: number | null;
    health: SyncHealth;
    /** Issue links per state */
    issueLinks: { state: string; count: number }[];
    commentLinks: number | null;
    openNotifications: number | null;
    lastNotificationAt: string | null;
}

/**
 * Result of an adapter call.
 * `source` tells whether the sync read surface answered (`api`) or a fallback (`fallback`).
 */
export type SyncResult<T> =
    { available: true; source: "api" | "fallback"; value: T } | { available: false; reason: string };

// ------------------------------------------------------------------ documents of the read surface

const getIssueSyncLinksQuery = graphql(`
    query getIssueSyncLinks($id: ID!) {
        node(id: $id) {
            id
            ... on Issue {
                syncLinks {
                    ...IssueSyncLinkInfo
                }
            }
        }
    }
`);

const getIssueSyncNotificationsQuery = graphql(`
    query getIssueSyncNotifications($id: ID!, $includeAcknowledged: Boolean, $first: Int) {
        node(id: $id) {
            id
            ... on Issue {
                syncNotifications(includeAcknowledged: $includeAcknowledged, first: $first) {
                    ...SyncNotificationInfo
                }
            }
        }
    }
`);

const getIMSProjectSyncNotificationsQuery = graphql(`
    query getIMSProjectSyncNotifications($id: ID!, $includeAcknowledged: Boolean, $first: Int) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncNotifications(includeAcknowledged: $includeAcknowledged, first: $first) {
                    ...SyncNotificationInfo
                }
            }
        }
    }
`);

const getIMSProjectSyncStatusQuery = graphql(`
    query getIMSProjectSyncStatus($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncStatus {
                    ...IMSProjectSyncStatusInfo
                }
            }
        }
    }
`);

const getIMSProjectSyncStatusBaseQuery = graphql(`
    query getIMSProjectSyncStatusBase($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncStatus {
                    ...IMSProjectSyncStatusBaseInfo
                }
            }
        }
    }
`);

const acknowledgeSyncNotificationMutation = graphql(`
    mutation acknowledgeSyncNotification($id: String!) {
        acknowledgeSyncNotification(input: { id: $id }) {
            syncNotification {
                ...SyncNotificationInfo
            }
        }
    }
`);

const getSyncNotificationProjectQuery = graphql(`
    query getSyncNotificationProject($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                name
                ims {
                    id
                }
            }
        }
    }
`);

// ------------------------------------------------------------------ fallback documents (older api-public)

const getIssueIMSIssuesForSyncQuery = graphql(`
    query getIssueIMSIssuesForSync($id: ID!) {
        node(id: $id) {
            id
            ... on Issue {
                imsIssues {
                    nodes {
                        id
                        imsProject {
                            ...SyncIMSProjectInfo
                        }
                        templatedFields(names: ["url", "number", "id", "last-notification"]) {
                            name
                            value
                        }
                    }
                }
            }
        }
    }
`);

const getIMSProjectLastNotificationQuery = graphql(`
    query getIMSProjectLastNotification($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                lastNotification: templatedField(name: "last-notification")
            }
        }
    }
`);

/**
 * True if the backend rejected the document because its schema does not have a field, argument or type,
 * i.e. an api-public without the sync read surface. Any other error (network, permission) is rethrown by the callers.
 */
export function isSchemaMismatch(error: unknown): boolean {
    const errors: any[] = (error as any)?.response?.errors ?? [];
    return errors.some((e) => {
        const classification = e?.extensions?.classification;
        if (classification === "ValidationError" || classification?.type === "ValidationError") {
            return true;
        }
        const message = String(e?.message ?? "");
        return /FieldUndefined|UnknownArgument|UnknownType|is undefined|Validation error/i.test(message);
    });
}

function str(value: unknown): string | null {
    return value == undefined ? null : String(value);
}

function mapLink(link: IssueSyncLinkInfoFragment): SyncLinkView {
    return { ...link, imsProject: link.imsProject ?? null, lastSyncedAt: link.lastSyncedAt ?? null };
}

function mapNotification(notification: SyncNotificationInfoFragment): SyncNotificationView {
    return {
        ...notification,
        issueId: notification.issueId ?? null,
        acknowledgedAt: notification.acknowledgedAt ?? null,
        resolvedBySync: notification.acknowledgedAt != undefined && notification.acknowledgedById == undefined,
        canAcknowledge: true
    };
}

/**
 * How long after the last failed cycle a successful project is shown as `recovered` instead of `ok`.
 * The sync service keeps `lastError` after recovery, so without a window one failed cycle would mark the project
 * forever.
 */
export const RECOVERED_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Health from the status fields; see [SyncHealth] */
export function syncHealth(
    status: {
        lastCycleAt: string | null;
        lastError: string | null;
        lastErrorAt: string | null;
        failing: boolean;
    },
    now: number = Date.now()
): SyncHealth {
    if (status.failing) {
        return "failing";
    }
    if (status.lastCycleAt == null) {
        return "unknown";
    }
    if (status.lastError == null) {
        return "ok";
    }
    const errorAt = status.lastErrorAt == null ? NaN : Date.parse(status.lastErrorAt);
    if (Number.isNaN(errorAt)) {
        // time of the error unknown: keep pointing at it
        return "recovered";
    }
    return now - errorAt < RECOVERED_WINDOW_MS ? "recovered" : "ok";
}

function mapBaseStatus(status: ImsProjectSyncStatusBaseInfoFragment) {
    return {
        lastCycleAt: status.lastCycleAt ?? null,
        lastError: status.lastError ?? null,
        lastErrorAt: status.lastErrorAt ?? null,
        issueLinks: status.issueLinks,
        commentLinks: status.commentLinks,
        openNotifications: status.openNotifications,
        lastNotificationAt: status.lastNotificationAt ?? null
    };
}

function mapStatus(status: ImsProjectSyncStatusInfoFragment): SyncStatusView {
    const base = mapBaseStatus(status);
    return {
        ...base,
        lastSuccessAt: status.lastSuccessAt ?? null,
        consecutiveFailures: status.consecutiveFailures,
        health: syncHealth({ ...base, failing: status.failing })
    };
}

/** Older backend: the sync service cleared `lastError` after a successful cycle, so it means "failing" */
function mapLegacyStatus(status: ImsProjectSyncStatusBaseInfoFragment): SyncStatusView {
    const base = mapBaseStatus(status);
    return {
        ...base,
        lastSuccessAt: null,
        consecutiveFailures: null,
        health: syncHealth({ ...base, failing: base.lastError != null })
    };
}

/**
 * Parses the `last-notification` templated field written by api-sync: `{ title: "<SEVERITY>: <CODE>", content }`.
 */
export function parseLastNotification(
    value: any,
    context: { imsProjectId?: string | null; issueId?: string | null; id: string }
): SyncNotificationView | null {
    if (value == undefined || typeof value !== "object") {
        return null;
    }
    const title = str(value.title) ?? "";
    const match = /^\s*(INFO|WARNING|ERROR)\s*:\s*(.*)$/.exec(title);
    return {
        id: context.id,
        severity: match?.[1] ?? "INFO",
        code: match?.[2]?.trim() ?? title,
        message: str(value.content) ?? "",
        createdAt: null,
        imsProjectId: context.imsProjectId ?? null,
        issueId: context.issueId ?? null,
        acknowledgedAt: null,
        resolvedBySync: false,
        canAcknowledge: false
    };
}

async function fetchIMSIssues(issueId: string) {
    const res = await requestThrow(getIssueIMSIssuesForSyncQuery, { id: issueId });
    const node = res.node;
    if (node == undefined || !("imsIssues" in node)) {
        return [];
    }
    return node.imsIssues.nodes.map((imsIssue) => {
        const fields = new Map(imsIssue.templatedFields.map((field) => [field.name, field.value]));
        return { imsIssue, fields };
    });
}

// ------------------------------------------------------------------ public functions

/**
 * Sync links of an Issue (kind ISSUE) and its comments (kind COMMENT), of IMSProjects the user can read.
 */
export async function fetchIssueSyncLinks(issueId: string): Promise<SyncResult<SyncLinkView[]>> {
    try {
        const res = await requestThrow(getIssueSyncLinksQuery, { id: issueId });
        const links = res.node != undefined && "syncLinks" in res.node ? res.node.syncLinks : [];
        return { available: true, source: "api", value: links.map(mapLink) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
    }
    const imsIssues = await fetchIMSIssues(issueId);
    return {
        available: true,
        source: "fallback",
        value: imsIssues.map(({ imsIssue, fields }) => ({
            id: imsIssue.id,
            kind: "ISSUE",
            nodeId: issueId,
            imsProject: imsIssue.imsProject ?? null,
            nativeId: str(fields.get("id")),
            nativeNumber: str(fields.get("number")),
            nativeUrl: str(fields.get("url")),
            origin: null,
            state: null,
            trust: null,
            owned: null,
            decision: null,
            hops: null,
            lastSyncedAt: null
        }))
    };
}

/**
 * Sync notifications about an Issue, newest first.
 */
export async function fetchIssueSyncNotifications(
    issueId: string,
    includeAcknowledged = false,
    first = 50
): Promise<SyncResult<SyncNotificationView[]>> {
    try {
        const res = await requestThrow(getIssueSyncNotificationsQuery, { id: issueId, includeAcknowledged, first });
        const notifications =
            res.node != undefined && "syncNotifications" in res.node ? res.node.syncNotifications : [];
        return { available: true, source: "api", value: notifications.map(mapNotification) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
    }
    const imsIssues = await fetchIMSIssues(issueId);
    const notifications = imsIssues
        .map(({ imsIssue, fields }) =>
            parseLastNotification(fields.get(LAST_NOTIFICATION_FIELD), {
                id: `last-notification-${imsIssue.id}`,
                imsProjectId: imsIssue.imsProject?.id,
                issueId
            })
        )
        .filter((notification): notification is SyncNotificationView => notification != null);
    return { available: true, source: "fallback", value: notifications };
}

/**
 * Sync notifications about an IMSProject (including those about its issues), newest first.
 */
export async function fetchProjectSyncNotifications(
    imsProjectId: string,
    includeAcknowledged = false,
    first = 50
): Promise<SyncResult<SyncNotificationView[]>> {
    try {
        const res = await requestThrow(getIMSProjectSyncNotificationsQuery, {
            id: imsProjectId,
            includeAcknowledged,
            first
        });
        const notifications =
            res.node != undefined && "syncNotifications" in res.node ? res.node.syncNotifications : [];
        return { available: true, source: "api", value: notifications.map(mapNotification) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
    }
    const res = await requestThrow(getIMSProjectLastNotificationQuery, { id: imsProjectId });
    const node = res.node;
    const last =
        node != undefined && "lastNotification" in node
            ? parseLastNotification(node.lastNotification, { id: `last-notification-${imsProjectId}`, imsProjectId })
            : null;
    return { available: true, source: "fallback", value: last ? [last] : [] };
}

/** Name (and IMS id, for routes) of an IMSProject referenced by id, e.g. in a provenance or a notification */
export interface SyncProjectName {
    name: string;
    ims: string | undefined;
}

const projectNameCache = new Map<string, Promise<SyncProjectName | null>>();

/**
 * Resolves the name of an IMSProject by id (cached per page load); null if it is not readable or does not exist.
 * Provenances and notifications only carry the IMSProject id.
 */
export function resolveSyncProject(id: string): Promise<SyncProjectName | null> {
    let result = projectNameCache.get(id);
    if (result == undefined) {
        result = requestThrow(getSyncNotificationProjectQuery, { id })
            .then((res) => {
                const node = res.node;
                return node != undefined && "name" in node ? { name: node.name, ims: node.ims?.id } : null;
            })
            .catch((error) => {
                // not readable or deleted projects simply have no name; retry on the next call
                console.warn(error);
                projectNameCache.delete(id);
                return null;
            });
        projectNameCache.set(id, result);
    }
    return result;
}

/**
 * Sync status of an IMSProject.
 */
export async function fetchProjectSyncStatus(imsProjectId: string): Promise<SyncResult<SyncStatusView>> {
    try {
        const res = await requestThrow(getIMSProjectSyncStatusQuery, { id: imsProjectId });
        if (res.node == undefined || !("syncStatus" in res.node)) {
            return { available: false, reason: "IMS project not found." };
        }
        return { available: true, source: "api", value: mapStatus(res.node.syncStatus) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
    }
    try {
        const res = await requestThrow(getIMSProjectSyncStatusBaseQuery, { id: imsProjectId });
        if (res.node == undefined || !("syncStatus" in res.node)) {
            return { available: false, reason: "IMS project not found." };
        }
        return { available: true, source: "fallback", value: mapLegacyStatus(res.node.syncStatus) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
        return { available: false, reason: "This backend does not report a sync status." };
    }
}

/**
 * Acknowledges (dismisses) a sync notification for all users. Requires MANAGE_IMS on its IMSProject.
 * Returns false if the backend does not support acknowledging notifications.
 */
export async function acknowledgeSyncNotification(id: string): Promise<boolean> {
    try {
        await requestThrow(acknowledgeSyncNotificationMutation, { id });
        return true;
    } catch (error) {
        if (isSchemaMismatch(error)) {
            return false;
        }
        throw error;
    }
}
