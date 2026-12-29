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
 *
 * Cohort sync (sync-rework notes/cohort-sync/api-public-contract.graphql, backend WP1b): report, scope, catalog and
 * actions of an IMSProject, and `IssueSyncLink.retiredFrom`. On an api-public without them the functions return
 * `available: false` (the Sync page hides the cohort tabs) and sync links are read without `retiredFrom`.
 */
import { graphql } from "@/gql";
import { requestThrow } from "@/gql/client";
import type {
    ImsProjectFilterInput,
    ImsProjectSyncStatusBaseInfoFragment,
    ImsProjectSyncStatusInfoFragment,
    IssueSyncLinkInfoFragment,
    SyncActionInfoFragment,
    SyncCatalogInfoFragment,
    SyncNotificationInfoFragment,
    SyncScopeInfoFragment
} from "@/gql/graphql";
import { SYNC_MAPPING_FIELD, type MappingCatalog } from "./syncMapping";
import { readSyncReport, type SyncReport } from "./syncReport";

export { requestErrorMessage as syncErrorMessage } from "@/util/requestError";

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
    /**
     * `<previous project> (<identity>)` if the link was retired because the IMSProject was re-pointed to another native
     * project (state TOMBSTONE); null otherwise or if unknown (older backend)
     */
    retiredFrom: string | null;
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

const getIssueSyncLinksCohortQuery = graphql(`
    query getIssueSyncLinksCohort($id: ID!) {
        node(id: $id) {
            id
            ... on Issue {
                syncLinks {
                    ...IssueSyncLinkCohortInfo
                }
            }
        }
    }
`);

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

function mapLink(link: IssueSyncLinkInfoFragment & { retiredFrom?: string | null }): SyncLinkView {
    return {
        ...link,
        imsProject: link.imsProject ?? null,
        lastSyncedAt: link.lastSyncedAt ?? null,
        retiredFrom: link.retiredFrom ?? null
    };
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
        const res = await requestThrow(getIssueSyncLinksCohortQuery, { id: issueId });
        const links = res.node != undefined && "syncLinks" in res.node ? res.node.syncLinks : [];
        return { available: true, source: "api", value: links.map(mapLink) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
    }
    try {
        // api-public before cohort sync: no retiredFrom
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
            lastSyncedAt: null,
            retiredFrom: null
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

// ------------------------------------------------------------------ cohort sync (api-public WP1b)

const getIMSProjectSyncReportQuery = graphql(`
    query getIMSProjectSyncReport($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncReport
            }
        }
    }
`);

const getIMSProjectSyncScopeQuery = graphql(`
    query getIMSProjectSyncScope($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                ...SyncScopeInfo
            }
        }
    }
`);

const getIMSProjectSyncCatalogQuery = graphql(`
    query getIMSProjectSyncCatalog($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncCatalog {
                    ...SyncCatalogInfo
                }
            }
        }
    }
`);

const getIMSProjectSyncActionsQuery = graphql(`
    query getIMSProjectSyncActions($id: ID!, $includeDone: Boolean, $first: Int) {
        node(id: $id) {
            id
            ... on IMSProject {
                syncActions(includeDone: $includeDone, first: $first) {
                    ...SyncActionInfo
                }
            }
        }
    }
`);

const addTrackableToSyncScopeMutation = graphql(`
    mutation addTrackableToSyncScope($imsProject: ID!, $trackable: ID!) {
        addTrackableToSyncScope(input: { imsProject: $imsProject, trackable: $trackable }) {
            imsProject {
                id
            }
        }
    }
`);

const removeTrackableFromSyncScopeMutation = graphql(`
    mutation removeTrackableFromSyncScope($imsProject: ID!, $trackable: ID!) {
        removeTrackableFromSyncScope(input: { imsProject: $imsProject, trackable: $trackable }) {
            imsProject {
                id
            }
        }
    }
`);

const requestSyncActionMutation = graphql(`
    mutation requestSyncAction($imsProject: ID!, $kind: String!, $issue: ID, $args: JSON) {
        requestSyncAction(input: { imsProject: $imsProject, kind: $kind, issue: $issue, args: $args }) {
            syncAction {
                ...SyncActionInfo
            }
        }
    }
`);

const cancelSyncActionMutation = graphql(`
    mutation cancelSyncAction($id: String!) {
        cancelSyncAction(input: { id: $id }) {
            syncAction {
                ...SyncActionInfo
            }
        }
    }
`);

const getIMSProjectSyncFieldsQuery = graphql(`
    query getIMSProjectSyncFields($id: ID!) {
        node(id: $id) {
            id
            ... on IMSProject {
                name
                templatedFields(names: ["sync-mapping", "sync-policy"]) {
                    name
                    value
                }
                template {
                    templateFieldSpecifications {
                        name
                        value
                    }
                }
                ims {
                    id
                    syncTrackables: hasPermission(permission: SYNC_TRACKABLES)
                    admin: hasPermission(permission: ADMIN)
                }
                trackable {
                    id
                    manageIMS: hasPermission(permission: MANAGE_IMS)
                }
            }
        }
    }
`);

const updateIMSProjectSyncFieldMutation = graphql(`
    mutation updateIMSProjectSyncField($id: ID!, $name: String!, $value: JSON) {
        updateIMSProject(input: { id: $id, templatedFields: [{ name: $name, value: $value }] }) {
            imsProject {
                id
            }
        }
    }
`);

const getIMSSyncMappingsQuery = graphql(`
    query getIMSSyncMappings($id: ID!, $count: Int!, $filter: IMSProjectFilterInput!) {
        node(id: $id) {
            id
            ... on IMS {
                projects(first: $count, filter: $filter, orderBy: { field: NAME }) {
                    nodes {
                        id
                        name
                        templatedFields(names: ["sync-mapping"]) {
                            name
                            value
                        }
                    }
                }
            }
        }
    }
`);

const getSyncIssueRefQuery = graphql(`
    query getSyncIssueRef($id: ID!) {
        node(id: $id) {
            id
            ... on Issue {
                title
                trackables(first: 1) {
                    nodes {
                        __typename
                        id
                    }
                }
            }
        }
    }
`);

/** Report of an IMSProject: null = no report written yet; `available: false` = the backend has no reports */
export async function fetchProjectSyncReport(imsProjectId: string): Promise<SyncResult<SyncReport | null>> {
    try {
        const res = await requestThrow(getIMSProjectSyncReportQuery, { id: imsProjectId });
        const raw = res.node != undefined && "syncReport" in res.node ? res.node.syncReport : null;
        return { available: true, source: "api", value: readSyncReport(raw) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
        return { available: false, reason: "This backend does not support cohort sync (no sync report)." };
    }
}

export interface SyncScopeTrackable {
    id: string;
    name: string;
    /** Project or Component */
    kind: string;
    /** The user has MANAGE_IMS on it */
    manageIMS: boolean;
}

export interface SyncScopeCandidate extends SyncScopeTrackable {
    /** The user has EXPORT_ISSUES on it (adding it needs MANAGE_IMS and EXPORT_ISSUES) */
    exportIssues: boolean;
}

export interface SyncScopeView {
    primary: SyncScopeTrackable;
    scope: SyncScopeTrackable[];
    /** Number of scope trackables, also those the user cannot read */
    scopeCount: number;
    /** Components of a Project primary that are not in scope (proposed, never added automatically) */
    candidates: SyncScopeCandidate[];
}

function mapScopeTrackable(trackable: {
    __typename?: string;
    id: string;
    name: string;
    manageIMS: boolean;
}): SyncScopeTrackable {
    return {
        id: trackable.id,
        name: trackable.name,
        kind: trackable.__typename ?? "Trackable",
        manageIMS: trackable.manageIMS
    };
}

function mapScope(project: SyncScopeInfoFragment): SyncScopeView {
    return {
        primary: mapScopeTrackable(project.trackable),
        scope: project.syncScope.nodes.map(mapScopeTrackable),
        scopeCount: project.syncScope.totalCount,
        candidates: project.syncScopeCandidates.map((candidate) => ({
            ...mapScopeTrackable(candidate),
            exportIssues: candidate.exportIssues
        }))
    };
}

/** Primary trackable, scope trackables and scope candidates of an IMSProject */
export async function fetchProjectSyncScope(imsProjectId: string): Promise<SyncResult<SyncScopeView>> {
    try {
        const res = await requestThrow(getIMSProjectSyncScopeQuery, { id: imsProjectId });
        if (res.node == undefined || !("syncScope" in res.node)) {
            return { available: false, reason: "IMS project not found." };
        }
        return { available: true, source: "api", value: mapScope(res.node) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
        return { available: false, reason: "This backend does not support a sync scope." };
    }
}

/** Adds a trackable to the sync scope (MANAGE_IMS on the IMSProject's trackable + MANAGE_IMS, EXPORT_ISSUES on it) */
export async function addTrackableToSyncScope(imsProjectId: string, trackableId: string): Promise<void> {
    await requestThrow(addTrackableToSyncScopeMutation, { imsProject: imsProjectId, trackable: trackableId });
}

/** Removes a trackable from the sync scope; its issues keep their links but are not synced any more (OUT_OF_SCOPE) */
export async function removeTrackableFromSyncScope(imsProjectId: string, trackableId: string): Promise<void> {
    await requestThrow(removeTrackableFromSyncScopeMutation, { imsProject: imsProjectId, trackable: trackableId });
}

export interface SyncCatalogView extends MappingCatalog {
    revision: string;
    scopeCandidates: { id: string; name: string }[];
}

function mapCatalog(catalog: SyncCatalogInfoFragment): SyncCatalogView {
    return {
        revision: catalog.revision,
        templates: catalog.templates.map((template) => ({
            ...template,
            fieldSpecs:
                template.fieldSpecs != null && typeof template.fieldSpecs === "object" ? template.fieldSpecs : {}
        })),
        trackables: catalog.trackables,
        scopeCandidates: catalog.scopeCandidates
    };
}

/**
 * The Gropius vocabulary the mapping may reference; `value` null if the user lacks MANAGE_IMS on the IMSProject's
 * trackable
 */
export async function fetchProjectSyncCatalog(imsProjectId: string): Promise<SyncResult<SyncCatalogView | null>> {
    try {
        const res = await requestThrow(getIMSProjectSyncCatalogQuery, { id: imsProjectId });
        const catalog = res.node != undefined && "syncCatalog" in res.node ? res.node.syncCatalog : null;
        return { available: true, source: "api", value: catalog == null ? null : mapCatalog(catalog) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
        return { available: false, reason: "This backend does not provide the sync catalog." };
    }
}

export interface SyncActionView {
    id: string;
    kind: string;
    issueId: string | null;
    args: Record<string, unknown>;
    requestedById: string | null;
    requestedAt: string;
    /** PENDING, DONE, FAILED, CANCELLED */
    state: string;
    result: unknown;
    completedAt: string | null;
}

function mapAction(action: SyncActionInfoFragment): SyncActionView {
    return {
        id: action.id,
        kind: action.kind,
        issueId: action.issueId ?? null,
        args: action.args != null && typeof action.args === "object" ? action.args : {},
        requestedById: action.requestedById ?? null,
        requestedAt: action.requestedAt,
        state: action.state,
        result: action.result ?? null,
        completedAt: action.completedAt ?? null
    };
}

/** Operator actions, newest first: only PENDING ones, or all with [includeDone]. Empty without MANAGE_IMS. */
export async function fetchProjectSyncActions(
    imsProjectId: string,
    includeDone = false,
    first = 50
): Promise<SyncResult<SyncActionView[]>> {
    try {
        const res = await requestThrow(getIMSProjectSyncActionsQuery, { id: imsProjectId, includeDone, first });
        const actions = res.node != undefined && "syncActions" in res.node ? res.node.syncActions : [];
        return { available: true, source: "api", value: actions.map(mapAction) };
    } catch (error) {
        if (!isSchemaMismatch(error)) {
            throw error;
        }
        return { available: false, reason: "This backend does not support sync actions." };
    }
}

/**
 * Requests an operator action; the engine executes it at the start of its next cycle (in DRY_RUN only REFRESH, the
 * others wait for LIVE). Kinds and args: sync-core `SyncActionKinds` (wp0-contract D14).
 */
export async function requestSyncAction(
    imsProjectId: string,
    kind: string,
    issueId?: string | null,
    args?: Record<string, unknown>
): Promise<SyncActionView> {
    const res = await requestThrow(requestSyncActionMutation, {
        imsProject: imsProjectId,
        kind,
        issue: issueId ?? null,
        args: args ?? {}
    });
    return mapAction(res.requestSyncAction.syncAction);
}

/** Cancels a PENDING action */
export async function cancelSyncAction(id: string): Promise<SyncActionView> {
    const res = await requestThrow(cancelSyncActionMutation, { id });
    return mapAction(res.cancelSyncAction.syncAction);
}

/** A templated field of the IMSProject: its value, and its JTD schema (null if the template does not have it) */
export interface SyncFieldView {
    value: unknown;
    schema: unknown;
}

export interface SyncFieldsView {
    name: string;
    imsId: string | null;
    mapping: SyncFieldView;
    policy: SyncFieldView;
    /** The user may edit the IMSProject (SYNC_TRACKABLES on the IMS, MANAGE_IMS on the trackable) */
    canEdit: boolean;
    /** The user has ADMIN on the IMS (needed to save a widening of the sync policy) */
    imsAdmin: boolean;
}

/** `sync-mapping` and `sync-policy` of an IMSProject with their schemas and the edit permissions */
export async function fetchProjectSyncFields(imsProjectId: string): Promise<SyncFieldsView | null> {
    const res = await requestThrow(getIMSProjectSyncFieldsQuery, { id: imsProjectId });
    const node = res.node;
    if (node == undefined || !("templatedFields" in node)) {
        return null;
    }
    const field = (name: string): SyncFieldView => {
        const spec = node.template.templateFieldSpecifications.find((entry) => entry.name == name);
        return {
            value: node.templatedFields.find((entry) => entry.name == name)?.value ?? null,
            schema: spec == undefined ? null : spec.value
        };
    };
    return {
        name: node.name,
        imsId: node.ims?.id ?? null,
        mapping: field("sync-mapping"),
        policy: field("sync-policy"),
        canEdit: !!node.ims?.syncTrackables && node.trackable.manageIMS,
        imsAdmin: !!node.ims?.admin
    };
}

/** Saves a templated field of an IMSProject (api-public validates it; a policy widening needs ADMIN on the IMS) */
export async function saveProjectSyncField(imsProjectId: string, name: string, value: unknown): Promise<void> {
    await requestThrow(updateIMSProjectSyncFieldMutation, { id: imsProjectId, name, value });
}

/** An IMSProject whose mapping can be copied */
export interface SyncMappingSource {
    id: string;
    name: string;
    mapping: unknown;
}

/** The first IMSProjects of an IMS that have a mapping and contain the text in their name, except of one */
export async function searchSyncMappings(
    imsId: string,
    text: string,
    count: number,
    except?: string
): Promise<SyncMappingSource[]> {
    const excluded: ImsProjectFilterInput[] = [{ templatedFields: [{ name: SYNC_MAPPING_FIELD, value: null }] }];
    if (except != undefined) {
        excluded.push({ id: { eq: except } });
    }
    const filter: ImsProjectFilterInput = { not: { or: excluded } };
    if (text.trim() != "") {
        // not the search index: it knows only whole words, and names of repositories consist of several
        filter.name = { matches: `(?i).*${text.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*` };
    }
    const { node } = await requestThrow(getIMSSyncMappingsQuery, { id: imsId, count, filter });
    if (node == undefined || !("projects" in node)) {
        return [];
    }
    return node.projects.nodes.map((project) => ({
        id: project.id,
        name: project.name,
        mapping: project.templatedFields.find((field) => field.name == SYNC_MAPPING_FIELD)?.value ?? null
    }));
}

/** Title and a route target of an Issue referenced by id (reports and actions carry ids only) */
export interface SyncIssueRef {
    id: string;
    title: string;
    trackableId: string | null;
    trackableType: string | null;
}

const issueRefCache = new Map<string, Promise<SyncIssueRef | null>>();

/** Resolves an issue id (cached per page load); null if it is not readable or does not exist */
export function resolveSyncIssue(id: string): Promise<SyncIssueRef | null> {
    let result = issueRefCache.get(id);
    if (result == undefined) {
        result = requestThrow(getSyncIssueRefQuery, { id })
            .then((res) => {
                const node = res.node;
                if (node == undefined || !("title" in node)) {
                    return null;
                }
                const trackable = node.trackables.nodes[0];
                return {
                    id,
                    title: node.title,
                    trackableId: trackable?.id ?? null,
                    trackableType: trackable?.__typename ?? null
                };
            })
            .catch((error) => {
                console.warn(error);
                issueRefCache.delete(id);
                return null;
            });
        issueRefCache.set(id, result);
    }
    return result;
}

const getSyncIssueAssignmentsQuery = graphql(`
    query getSyncIssueAssignments($id: ID!) {
        node(id: $id) {
            id
            ... on Issue {
                assignments(first: 100) {
                    nodes {
                        id
                        user {
                            id
                            displayName
                            username
                        }
                        type {
                            id
                            name
                        }
                    }
                }
            }
        }
    }
`);

/** The assignments of an Issue, for choosing the primary one (action SET_PRIMARY) */
export async function fetchSyncIssueAssignments(
    issueId: string
): Promise<{ id: string; user: string; type: string | null }[]> {
    const res = await requestThrow(getSyncIssueAssignmentsQuery, { id: issueId });
    const node = res.node;
    if (node == undefined || !("assignments" in node)) {
        return [];
    }
    return node.assignments.nodes.map((assignment) => ({
        id: assignment.id,
        user: assignment.user.displayName || assignment.user.username || assignment.user.id,
        type: assignment.type?.name ?? null
    }));
}
