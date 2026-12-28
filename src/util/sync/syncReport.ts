/**
 * The sync report of an IMSProject (cohort sync): the engine writes it every LIVE / DRY_RUN cycle into the state key
 * `report`, api-public serves it as `IMSProject.syncReport` (JSON; the full value with MANAGE_IMS on the IMSProject's
 * trackable, else only `summary`). Shape: `schema/sync-report.schema.json` (copy of sync-rework
 * notes/cohort-sync/report-schema.json, schema 1).
 *
 * Readers must ignore unknown keys, and every section but `summary` may be absent (no mapping, LIVE without plan,
 * redacted). [readSyncReport] therefore reads leniently: wrong types become absent values instead of errors, so a newer
 * or partly broken report still shows what can be shown.
 */

export type ReportMode = "LIVE" | "DRY_RUN" | "PAUSED";

export interface ReportBudget {
    maxWritesPerCycle: number;
    used: number;
    deferred: number;
}

export interface ReportSummary {
    mode: ReportMode | string | null;
    mappingPresent: boolean | null;
    mappingValid: boolean | null;
    cohortSupported: boolean | null;
    catalogRevision: string | null;
    budget: ReportBudget | null;
    /** Exact counts (also when the lists are truncated); unknown counts are kept */
    counts: Record<string, number>;
    /** The resync of the whole project that is under way */
    resync: ReportResync | null;
}

export interface ReportResync {
    /** Issues compared so far */
    done: number;
    /** null until the engine counted the issues */
    total: number | null;
    since: string | null;
    /** Why it did not go on in the last cycle: RATE_LIMIT, WRITE_BUDGET */
    waiting: string | null;
}

export interface ReportMappingIssue {
    path: string;
    code: string;
    message: string;
}

export interface ReportVocabularyEntry {
    kind: string;
    nodeId: string | null;
    templateId: string | null;
    field: string | null;
    value: string | null;
    key: string | null;
    alias: string | null;
    label: string | null;
    nativeLabelId: string | null;
    nativeValue: unknown;
    renamedSince: string | null;
}

export interface ReportMapping {
    errors: ReportMappingIssue[];
    warnings: ReportMappingIssue[];
    vocabulary: ReportVocabularyEntry[];
    truncated: boolean;
}

/** Probed adapter capabilities (JSON form of sync-core `AdapterCapabilities`); all optional */
export interface ReportCapabilities {
    maxAssignees?: number | null;
    labelNameMaxLength?: number | null;
    labelForbiddenChars?: string | string[] | null;
    exclusiveLabelScopes?: string | null;
    labelCatalog?: boolean | null;
    linkKinds?: string[] | null;
    crossProjectLinks?: boolean | null;
    linkChangesListed?: boolean | null;
    nativeFields?:
        | {
              name: string;
              type?: string;
              values?: unknown[] | null;
              /** Status values that count as closed */
              closedValues?: string[] | null;
              writable?: boolean;
          }[]
        | null;
    structuredCarrier?: string | null;
    [key: string]: unknown;
}

export interface ReportDiscovery {
    trackables: { id: string; kind: string | null; primary: boolean }[];
    scopeCandidates: string[];
    templatesWithoutPolicy: string[];
    truncated: boolean;
}

/** Common part of the held items: the Gropius issue and the native issue they are about */
export interface ReportIssueRef {
    issueId: string | null;
    nativeId: string | null;
    nativeNumber: string | null;
}

export interface ReportHeldField extends ReportIssueRef {
    field: string;
    reason: string;
    since: string | null;
    candidates: number | null;
    /** TRANSITION_REFUSED only: the state is not written, everything else of the issue is synced */
    stateHold: ReportStateHold | null;
}

/** Why the native state stays behind the Gropius state, in configured names (statuses, or "open" / "closed") */
export interface ReportStateHold {
    /** REFUSED | MISSING_FIELDS | UNMAPPED | LOOP | MOVED_ON */
    cause: string;
    current: string | null;
    /** UNMAPPED: null if the mapping has no status for the state, open / closed if the tracker has several for it */
    wanted: string | null;
    /** Id of the wanted Gropius state; null if the project syncs open / closed only */
    state: string | null;
    reachable: string[];
    missingFields: string[];
    /** True if the engine also tries again without a change of the issue */
    retry: boolean;
    /** Other changes that wait with the state because the issue is read-only in its status ("title", "comment", ...) */
    waiting: string[];
}

export interface ReportHeldIssue extends ReportIssueRef {
    reason: string;
    since: string | null;
    /** WRITE_REJECTED: the refused write ("create", "comment" or field names) */
    fields: string[];
    /** WRITE_REJECTED: HTTP status of the refusal */
    status: number | null;
    /** WRITE_REJECTED: true when the engine retries with back-off, false when held until the issue changes */
    retry: boolean | null;
}

export interface ReportCopy extends ReportIssueRef {
    reason: string;
}

export interface ReportIntent {
    issueId: string;
    since: string | null;
}

export interface ReportLabel {
    name: string;
    nativeId: string | null;
    problem: string;
    currentName: string | null;
}

export interface ReportHeld {
    fields: ReportHeldField[];
    issues: ReportHeldIssue[];
    copies: ReportCopy[];
    intents: ReportIntent[];
    labels: ReportLabel[];
    truncated: boolean;
}

export interface ReportPlanItem extends ReportIssueRef {
    op: string;
    fields: string[];
    label: string | null;
    targetIssueId: string | null;
    kind: string | null;
}

export interface ReportPlan {
    counts: Record<string, number>;
    items: ReportPlanItem[];
    truncated: boolean;
}

export interface SyncReport {
    schema: number;
    generatedAt: string | null;
    cycle: number | null;
    summary: ReportSummary;
    mapping: ReportMapping | null;
    capabilities: ReportCapabilities | null;
    discovery: ReportDiscovery | null;
    held: ReportHeld | null;
    plan: ReportPlan | null;
}

/** The report schema this frontend reads; a report with another `schema` is shown as unsupported */
export const SUPPORTED_REPORT_SCHEMA = 1;

function isObject(value: unknown): value is Record<string, any> {
    return value != null && typeof value === "object" && !Array.isArray(value);
}

function str(value: unknown): string | null {
    return typeof value === "string" ? value : typeof value === "number" ? String(value) : null;
}

function num(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function bool(value: unknown): boolean | null {
    return typeof value === "boolean" ? value : null;
}

function list<T>(value: unknown, map: (entry: Record<string, any>) => T | null): T[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.filter(isObject).flatMap((entry) => {
        const mapped = map(entry);
        return mapped == null ? [] : [mapped];
    });
}

function counts(value: unknown): Record<string, number> {
    const result: Record<string, number> = {};
    if (isObject(value)) {
        for (const [key, entry] of Object.entries(value)) {
            const n = num(entry);
            if (n != null) {
                result[key] = n;
            }
        }
    }
    return result;
}

function strings(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((entry: unknown): entry is string => typeof entry === "string") : [];
}

/** Reason of a held field whose native state could not be set (engine `STATE_TRANSITION_REFUSED`) */
export const STATE_HOLD_REASON = "TRANSITION_REFUSED";

function readStateHold(entry: Record<string, any>): ReportStateHold | null {
    return entry.reason !== STATE_HOLD_REASON
        ? null
        : {
              cause: str(entry.cause) ?? "",
              current: str(entry.current),
              wanted: str(entry.wanted),
              state: str(entry.state),
              reachable: strings(entry.reachable),
              missingFields: strings(entry.missingFields),
              retry: bool(entry.retry) ?? false,
              waiting: strings(entry.waiting)
          };
}

function issueRef(entry: Record<string, any>): ReportIssueRef {
    return { issueId: str(entry.issueId), nativeId: str(entry.nativeId), nativeNumber: str(entry.nativeNumber) };
}

function readMappingIssue(entry: Record<string, any>): ReportMappingIssue {
    return { path: str(entry.path) ?? "", code: str(entry.code) ?? "", message: str(entry.message) ?? "" };
}

/**
 * Reads the value of `IMSProject.syncReport` (an object, or a string holding one); null if there is no report or it
 * is not an object. Lists missing in the report are empty; sections missing in the report are null.
 */
export function readSyncReport(value: unknown): SyncReport | null {
    let raw = value;
    if (typeof raw === "string") {
        try {
            raw = JSON.parse(raw);
        } catch {
            return null;
        }
    }
    if (!isObject(raw)) {
        return null;
    }
    const summary = isObject(raw.summary) ? raw.summary : {};
    const budget = isObject(summary.budget) ? summary.budget : undefined;
    const resync = isObject(summary.resync) ? summary.resync : undefined;
    const mapping = isObject(raw.mapping) ? raw.mapping : undefined;
    const discovery = isObject(raw.discovery) ? raw.discovery : undefined;
    const held = isObject(raw.held) ? raw.held : undefined;
    const plan = isObject(raw.plan) ? raw.plan : undefined;
    return {
        schema: num(raw.schema) ?? 0,
        generatedAt: str(raw.generatedAt),
        cycle: num(raw.cycle),
        summary: {
            mode: str(summary.mode),
            mappingPresent: bool(summary.mappingPresent),
            mappingValid: bool(summary.mappingValid),
            cohortSupported: bool(summary.cohortSupported),
            catalogRevision: str(summary.catalogRevision),
            budget:
                budget == undefined
                    ? null
                    : {
                          maxWritesPerCycle: num(budget.maxWritesPerCycle) ?? 0,
                          used: num(budget.used) ?? 0,
                          deferred: num(budget.deferred) ?? 0
                      },
            counts: counts(summary.counts),
            resync:
                resync == undefined
                    ? null
                    : {
                          done: num(resync.done) ?? 0,
                          total: num(resync.total),
                          since: str(resync.since),
                          waiting: str(resync.waiting)
                      }
        },
        mapping:
            mapping == undefined
                ? null
                : {
                      errors: list(mapping.errors, readMappingIssue),
                      warnings: list(mapping.warnings, readMappingIssue),
                      vocabulary: list(mapping.vocabulary, (entry) =>
                          str(entry.kind) == null
                              ? null
                              : {
                                    kind: str(entry.kind)!,
                                    nodeId: str(entry.nodeId),
                                    templateId: str(entry.templateId),
                                    field: str(entry.field),
                                    value: str(entry.value),
                                    key: str(entry.key),
                                    alias: str(entry.alias),
                                    label: str(entry.label),
                                    nativeLabelId: str(entry.nativeLabelId),
                                    nativeValue: entry.nativeValue,
                                    renamedSince: str(entry.renamedSince)
                                }
                      ),
                      truncated: bool(mapping.truncated) ?? false
                  },
        capabilities: isObject(raw.capabilities) ? (raw.capabilities as ReportCapabilities) : null,
        discovery:
            discovery == undefined
                ? null
                : {
                      trackables: list(discovery.trackables, (entry) =>
                          str(entry.id) == null
                              ? null
                              : { id: str(entry.id)!, kind: str(entry.kind), primary: bool(entry.primary) ?? false }
                      ),
                      scopeCandidates: Array.isArray(discovery.scopeCandidates)
                          ? discovery.scopeCandidates.filter((id: unknown) => typeof id === "string")
                          : [],
                      templatesWithoutPolicy: Array.isArray(discovery.templatesWithoutPolicy)
                          ? discovery.templatesWithoutPolicy.filter((id: unknown) => typeof id === "string")
                          : [],
                      truncated: bool(discovery.truncated) ?? false
                  },
        held:
            held == undefined
                ? null
                : {
                      fields: list(held.fields, (entry) =>
                          str(entry.field) == null
                              ? null
                              : {
                                    ...issueRef(entry),
                                    field: str(entry.field)!,
                                    reason: str(entry.reason) ?? "",
                                    since: str(entry.since),
                                    candidates: num(entry.candidates),
                                    stateHold: readStateHold(entry)
                                }
                      ),
                      issues: list(held.issues, (entry) => ({
                          ...issueRef(entry),
                          reason: str(entry.reason) ?? "",
                          since: str(entry.since),
                          fields: Array.isArray(entry.fields)
                              ? entry.fields.filter((f: unknown): f is string => typeof f == "string")
                              : [],
                          status: num(entry.status),
                          retry: bool(entry.retry)
                      })),
                      copies: list(held.copies, (entry) => ({ ...issueRef(entry), reason: str(entry.reason) ?? "" })),
                      intents: list(held.intents, (entry) =>
                          str(entry.issueId) == null ? null : { issueId: str(entry.issueId)!, since: str(entry.since) }
                      ),
                      labels: list(held.labels, (entry) =>
                          str(entry.name) == null
                              ? null
                              : {
                                    name: str(entry.name)!,
                                    nativeId: str(entry.nativeId),
                                    problem: str(entry.problem) ?? "",
                                    currentName: str(entry.currentName)
                                }
                      ),
                      truncated: bool(held.truncated) ?? false
                  },
        plan:
            plan == undefined
                ? null
                : {
                      counts: counts(plan.counts),
                      items: list(plan.items, (entry) =>
                          str(entry.op) == null
                              ? null
                              : {
                                    ...issueRef(entry),
                                    op: str(entry.op)!,
                                    fields: Array.isArray(entry.fields)
                                        ? entry.fields.filter((field: unknown) => typeof field === "string")
                                        : [],
                                    label: str(entry.label),
                                    targetIssueId: str(entry.targetIssueId),
                                    kind: str(entry.kind)
                                }
                      ),
                      truncated: bool(plan.truncated) ?? false
                  }
    };
}

/** Number of held items of a report (fields, issues, copies, intents, labels), from the exact summary counts */
export function heldCount(report: SyncReport): number {
    const c = report.summary.counts;
    return (
        (c.heldFields ?? 0) +
        (c.heldIssues ?? 0) +
        (c.copies ?? 0) +
        (c.unresolvedIntents ?? 0) +
        (c.changedLabels ?? 0)
    );
}

/**
 * Key table of a report (`"<kind>:<nodeId>"` -> key, like the engine's `mapping.keys`), from the resolved vocabulary.
 * Used for the label preview; entries without node id (buckets, enum values) are skipped.
 */
export function reportKeys(report: SyncReport | null | undefined): Record<string, string> {
    const keys: Record<string, string> = {};
    for (const entry of report?.mapping?.vocabulary ?? []) {
        if (entry.nodeId != null && entry.key != null) {
            keys[`${entry.kind}:${entry.nodeId}`] = entry.key;
        }
    }
    return keys;
}
